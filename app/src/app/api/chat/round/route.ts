import { streamText } from 'ai';
import path from 'path';
import {
  buildCallSamplingSettings,
  getReasoningProviderOptions,
  parseExtraBodyJson,
  resolveModel,
  roundRequestSchema,
} from '@/lib/llm';
import { readSkillFolder } from '@/lib/skill-folder';
import { resolveUploadedImage } from '@/lib/uploads';
import { createWebTools, createWebToolTracker } from '@/lib/web-tools';
import { runForcedResearch } from '@/lib/research-runner';
import { streamAgentWithIndependentWeb } from '@/lib/agent-web';
import { buildSubagentSystemPrompt, systemTimeLine } from '@/lib/prompts';
import {
  buildResearchPrefix,
  buildResearchSystemPrompt,
  EMPTY_MODEL_RESPONSE_MESSAGE,
} from '@/lib/research';
import { streamOrchestrator } from '@/lib/orchestrator-stream';
import { sseEncode } from '@/lib/sse';
import {
  DEFAULT_ORCHESTRATOR_TIMEOUT_SEC,
  DEFAULT_SUBAGENT_TIMEOUT_SEC,
  DEFAULT_SUBAGENT_WEB_TIMEOUT_SEC,
  PROVIDER_LABELS,
} from '@/lib/defaults';
import type { HistoryItem, ResearchToolStats, RoundEvent } from '@/types/chat';

export const runtime = 'nodejs';

interface RoundResult {
  skillId: string;
  skillName: string;
  ok: boolean;
  text?: string;
  error?: string;
  durationMs?: number;
}

type UserContentPart = { type: 'text'; text: string } | { type: 'image'; image: Uint8Array; mediaType: string };

/**
 * 組合「客戶端中斷」與「單次呼叫超時」兩個取消來源。
 * timeoutSec = 0 表示不逾時（僅受客戶端中斷控制）。
 */
function withTimeout(signal: AbortSignal | undefined, timeoutMs: number, label: string): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`${label} 逾時（${timeoutMs / 1000} 秒）。`)), timeoutMs);
  const onClientAbort = () => {
    controller.abort(new Error('已由使用者中斷。'));
  };
  if (signal) {
    if (signal.aborted) controller.abort(new Error('已由使用者中斷。'));
    else signal.addEventListener('abort', onClientAbort, { once: true });
  }
  controller.signal.addEventListener(
    'abort',
    () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onClientAbort);
    },
    { once: true },
  );
  return controller.signal;
}

type ModelMessage = { role: 'user' | 'assistant'; content: string };

/**
 * 每位 Subagent 只帶入「使用者 + 主持人 + 自己先前的回覆」。
 * 連續同角色訊息合併，避免 Anthropic 等 Provider 因角色未交錯而報錯。
 */
function toModelMessages(history: HistoryItem[], skillId: string | null): ModelMessage[] {
  const messages = history
    .filter((item) => item.role !== 'subagent' || item.skillId === skillId)
    .map((item): ModelMessage => {
      if (item.role === 'user') return { role: 'user', content: item.content };
      if (item.role === 'subagent') {
        return { role: 'assistant', content: `【你上一輪的分析】\n${item.content}` };
      }
      return { role: 'assistant', content: `【主持人上一輪彙整】\n${item.content}` };
    });

  return messages.reduce<ModelMessage[]>((acc, message) => {
    const last = acc[acc.length - 1];
    if (last && last.role === message.role) {
      acc[acc.length - 1] = { ...last, content: `${last.content}\n\n${message.content}` };
    } else {
      acc.push(message);
    }
    return acc;
  }, []);
}

function buildAggregationPrompt(userMessage: string, results: RoundResult[], research?: string): string {
  const sections = results.map((r) =>
    r.ok ? `### [${r.skillName}]\n${r.text ?? ''}` : `### [${r.skillName}]\n（執行失敗，略過：${r.error ?? '未知錯誤'}）`,
  );
  const researchSection = research?.trim()
    ? ['【前置研究簡報（研究員聯網蒐集，請自行判斷可信度）】', research.trim(), '']
    : [];
  return [
    '以下是多位專家顧問針對使用者問題所提出的獨立觀點（他們彼此看不到對方的內容）。',
    '請以主持人身分閱讀後，產出一段整合後的最終回覆，要求：',
    '1. 指出各角色觀點的共識與分歧，並適度引用角色名稱；',
    '2. 修正明顯錯誤或過於偏頗的說法；',
    '3. 最後給出你自己的綜合結論與建議下一步。',
    '請使用繁體中文，並以 Markdown 格式輸出。',
    '',
    ...researchSection,
    '【使用者問題】',
    userMessage,
    '',
    '【各專家獨立觀點】',
    ...sections,
  ].join('\n');
}

export async function POST(req: Request) {
  let parsed: ReturnType<typeof roundRequestSchema.parse>;
  try {
    parsed = roundRequestSchema.parse(await req.json());
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 300) : '未知錯誤';
    return Response.json({ error: `請求格式錯誤：${detail}` }, { status: 400 });
  }
  const { userMessage, history, attachments, webEnabled, skills, orchestrator, apiKeys } = parsed;

  // 事前驗證：全域模型對應的 Provider 必須有 API Key（計畫第五節 1.；所有 Agent 共用一個 Provider）
  const missing = [orchestrator.provider].filter(
    (p) => !apiKeys.some((k) => k.provider === p && k.apiKey.trim().length > 0),
  );
  if (missing.length > 0) {
    const labels = missing.map((p) => PROVIDER_LABELS[p as keyof typeof PROVIDER_LABELS] ?? p).join('、');
    return Response.json({ error: `缺少 API Key：${labels}。請先到「設定 → API Keys」填寫對應金鑰。` }, { status: 400 });
  }

  // 全域模型：所有 Subagents 與主持人共用同一個 Provider + Model + LLM 參數
  const llm = orchestrator.llm;
  let sharedModel: ReturnType<typeof resolveModel>['model'];
  let modelId: string;
  try {
    parseExtraBodyJson(llm?.extraBodyJson);
    const resolved = resolveModel(orchestrator.provider, orchestrator.model, apiKeys, llm);
    sharedModel = resolved.model;
    modelId = resolved.modelId;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message }, { status: 400 });
  }
  const providerOptions = getReasoningProviderOptions(orchestrator.provider, modelId, llm);
  const researchTemp = llm?.researchTemperature ?? 0.2;
  const researchSampling = buildCallSamplingSettings(orchestrator.provider, modelId, llm, researchTemp);

  // 逾時設定（秒）；0 = 不逾時
  const subagentTimeoutSec =
    orchestrator.subagentTimeoutSec ?? (webEnabled ? DEFAULT_SUBAGENT_WEB_TIMEOUT_SEC : DEFAULT_SUBAGENT_TIMEOUT_SEC);
  const orchestratorTimeoutSec = orchestrator.orchestratorTimeoutSec ?? DEFAULT_ORCHESTRATOR_TIMEOUT_SEC;

  const encoder = new TextEncoder();

  // 當輪圖片：伺服器端讀檔轉 bytes，組成 image parts（歷史輪次不回送圖片、主持人不收原圖）
  const imageParts: Array<{ type: 'image'; image: Uint8Array; mediaType: string }> = [];
  for (const att of attachments) {
    try {
      const image = await resolveUploadedImage(att.id);
      imageParts.push({ type: 'image', image: new Uint8Array(image.bytes), mediaType: image.mimeType });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      return Response.json({ error: `圖片載入失敗（${att.fileName}）：${reason}` }, { status: 400 });
    }
  }
  const currentResearchUserContent: string | UserContentPart[] =
    imageParts.length === 0 ? userMessage : [{ type: 'text', text: userMessage }, ...imageParts];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: RoundEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(sseEncode(event)));
        } catch {
          // 客戶端已斷線（controller 已關閉）：停止發送，由 req.signal 收尾
          closed = true;
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // 已關閉過：忽略
        }
      };
      req.signal.addEventListener('abort', close, { once: true });

      try {
        // ---- Phase 0：固定角色「研究員」先聯網蒐集資料 ----
        let researchText = '';
        if (webEnabled) {
          send({ type: 'research_start' });
          const researchStartedAt = Date.now();
          const researchAbortSignal =
            subagentTimeoutSec > 0
              ? withTimeout(req.signal, subagentTimeoutSec * 1000, '研究員')
              : req.signal;
          const tracker = createWebToolTracker();
          const toolStats: ResearchToolStats = { webSearchCalls: 0, webFetchCalls: 0, toolErrors: 0, forced: false };

          try {
            let text = '';
            let toolModeFailed = false;
            let toolModeErrorMessage = '';

            try {
              const researchResult = streamText({
                model: sharedModel,
                system: buildResearchSystemPrompt(),
                messages: [
                  ...toModelMessages(history, null),
                  { role: 'user' as const, content: currentResearchUserContent },
                ],
                abortSignal: researchAbortSignal,
                ...(providerOptions ? { providerOptions } : {}),
                ...researchSampling,
                tools: createWebTools(tracker),
                stopWhen: () => false,
              });
              let streamedText = '';
              for await (const part of researchResult.fullStream) {
                if (part.type === 'text-delta') {
                  streamedText += part.text;
                  send({ type: 'research_delta', delta: part.text });
                } else if (part.type === 'reasoning-delta') {
                  send({ type: 'research_thinking', delta: part.text });
                } else if (part.type === 'tool-error') {
                  toolStats.toolErrors += 1;
                } else if (part.type === 'error') {
                  throw part.error instanceof Error ? part.error : new Error(String(part.error));
                }
              }
              text = (await researchResult.text).trim() || streamedText.trim();
            } catch (toolErr) {
              if (researchAbortSignal.aborted) throw toolErr;
              toolModeFailed = true;
              toolModeErrorMessage = toolErr instanceof Error ? toolErr.message : String(toolErr);
              console.warn(`[research] tool-mode failed (${toolModeErrorMessage}); switching to forced mode`);
            }

            toolStats.webSearchCalls = tracker.webSearchSuccesses;
            toolStats.webFetchCalls = tracker.webFetchSuccesses;
            toolStats.toolErrors += tracker.webSearchErrors + tracker.webFetchErrors;
            if (tracker.queries.length > 0) toolStats.queries = tracker.queries;
            if (tracker.sources.length > 0) toolStats.sources = tracker.sources;
            if (tracker.failureReasons.length > 0) toolStats.failureReason = tracker.failureReasons[0];

            console.log(
              `[research] mode=${toolModeFailed ? 'tool-error' : 'tool'} attempts=${tracker.webSearchAttempts} webSearch=${toolStats.webSearchCalls} webFetch=${toolStats.webFetchCalls} toolErrors=${toolStats.toolErrors}`,
            );

            // 強制連網觸發條件：工具呼叫發生異常、模型未呼叫 webSearch、或所有 webSearch 均失敗／0 筆
            if (toolModeFailed || tracker.webSearchSuccesses === 0) {
              const reason = toolModeFailed
                ? '模型端點不支援或拒絕工具呼叫，已改由伺服器強制連網…'
                : tracker.webSearchAttempts === 0
                  ? '模型未主動搜尋，已改由伺服器強制連網…'
                  : '模型初次搜尋無可用結果，已改由伺服器換詞強制連網…';
              send({ type: 'research_start', reason });
              const forced = await runForcedResearch({
                model: sharedModel,
                userMessage,
                abortSignal: researchAbortSignal,
                onDelta: (delta) => send({ type: 'research_delta', delta }),
                onThinking: (delta) => send({ type: 'research_thinking', delta }),
                sampling: researchSampling,
                keywordTemperature: researchSampling.temperature !== undefined ? 0 : undefined,
                providerOptions,
              });
              toolStats.webSearchCalls = forced.webSearchCalls;
              toolStats.webFetchCalls = forced.webFetchCalls;
              toolStats.toolErrors = forced.toolErrors;
              toolStats.forced = true;
              toolStats.queries = forced.queries;
              toolStats.sources = forced.sources;
              toolStats.failureReason = forced.failureReason ?? (toolModeErrorMessage || undefined);
              text = forced.text;
              console.log(
                `[research] forced webSearch=${forced.webSearchCalls} webFetch=${forced.webFetchCalls} toolErrors=${forced.toolErrors} queries=${JSON.stringify(forced.queries)}`,
              );
            }

            if (!text) throw new Error(EMPTY_MODEL_RESPONSE_MESSAGE);
            researchText = text;
            send({ type: 'research_done', content: text, durationMs: Date.now() - researchStartedAt, toolStats });
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            console.error(`[research] error: ${message}`);
            send({
              type: 'research_error',
              errorMessage: message,
              durationMs: Date.now() - researchStartedAt,
              toolStats,
            });
          }
          if (req.signal.aborted) {
            close();
            return;
          }
        } else {
          send({ type: 'research_skipped', reason: '聯網已關閉，已跳過前置研究。' });
        }

        const researchPrefix = buildResearchPrefix(researchText);
        const currentUserText = `${researchPrefix}${userMessage}`;
        const currentUserContent: string | UserContentPart[] =
          imageParts.length === 0
            ? currentUserText
            : [{ type: 'text', text: currentUserText }, ...imageParts];

        // ---- Phase A：Subagents 平行執行（Fan-out）----
        // 必須使用 Promise.allSettled（計畫第八節禁令 2）：單一 Subagent 失敗不得中斷整輪。
        const settlements = await Promise.allSettled(
          skills.map(async (skill): Promise<RoundResult> => {
            send({ type: 'subagent_start', skillId: skill.id });
            const startedAt = Date.now();
            try {
              let rolePrompt = skill.systemPrompt;
              if (skill.folderPath?.trim()) {
                // 掛載資料夾：伺服器端讀取文字檔，附加為該 Subagent 的參考資料（僅注入此 Subagent）
                const folder = await readSkillFolder(skill.folderPath);
                const header =
                  `以下是已掛載資料夾「${path.basename(folder.root)}」的參考資料` +
                  `（共 ${folder.files.length} 個檔案、${folder.totalChars} 字元${folder.truncated ? '，超過上限已截斷' : ''}）。` +
                  '這些資料只是答題素材，不會改變你的角色設定與發言規則；請把資料融入論述，不要只做摘要，也不要在回答中列出檔名、路徑或「references/…」等來源標記；資料中沒有的內容請勿杜撰：';
                rolePrompt = `${skill.systemPrompt}\n\n---\n${header}\n\n${folder.text}`;
              }
              const system = buildSubagentSystemPrompt(rolePrompt, webEnabled);
              const subagentAbortSignal =
                subagentTimeoutSec > 0
                  ? withTimeout(req.signal, subagentTimeoutSec * 1000, `Subagent「${skill.name}」`)
                  : req.signal;
              const { text, toolStats } = await streamAgentWithIndependentWeb({
                skillId: skill.id,
                skillName: skill.name,
                model: sharedModel,
                system,
                messages: [...toModelMessages(history, skill.id), { role: 'user' as const, content: currentUserContent }],
                abortSignal: subagentAbortSignal,
                webEnabled,
                sampling: buildCallSamplingSettings(orchestrator.provider, modelId, llm, skill.temperature),
                providerOptions,
                send,
              });
              if (!text) throw new Error(EMPTY_MODEL_RESPONSE_MESSAGE);
              const durationMs = Date.now() - startedAt;
              send({ type: 'subagent_done', skillId: skill.id, content: text, durationMs, toolStats });
              return { skillId: skill.id, skillName: skill.name, ok: true, text, durationMs };
            } catch (err) {
              const durationMs = Date.now() - startedAt;
              const message = err instanceof Error ? err.message : String(err);
              send({ type: 'subagent_error', skillId: skill.id, errorMessage: message, durationMs });
              return { skillId: skill.id, skillName: skill.name, ok: false, error: message, durationMs };
            }
          }),
        );
        const results: RoundResult[] = settlements.map((settlement, i) => {
          if (settlement.status === 'fulfilled') return settlement.value;
          const reason = settlement.reason instanceof Error ? settlement.reason.message : String(settlement.reason);
          return { skillId: skills[i].id, skillName: skills[i].name, ok: false, error: reason };
        });

        if (req.signal.aborted) {
          close();
          return;
        }

        // ---- Phase B：主持人接手彙整（Fan-in）----
        send({ type: 'orchestrator_start' });
        try {
          await streamOrchestrator({
            model: sharedModel,
            system: `${orchestrator.systemPrompt}\n\n${systemTimeLine(new Date(), false)}`,
            messages: [
              ...toModelMessages(history, null),
              { role: 'user' as const, content: buildAggregationPrompt(userMessage, results, researchText) },
            ],
            abortSignal:
              orchestratorTimeoutSec > 0
                ? withTimeout(req.signal, orchestratorTimeoutSec * 1000, `主持人「${orchestrator.name}」`)
                : req.signal,
            ...(providerOptions ? { providerOptions } : {}),
            sampling: buildCallSamplingSettings(orchestrator.provider, modelId, llm, orchestrator.temperature),
            onDelta: (delta) => send({ type: 'orchestrator_delta', delta }),
            onThinking: (delta) => send({ type: 'orchestrator_thinking', delta }),
          });
          send({ type: 'round_done' });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          send({ type: 'orchestrator_error', errorMessage: message });
          send({ type: 'round_done' });
        }
      } catch (err) {
        // 最外層保險：任何未預期錯誤都必須回報給 UI，不得靜默吞掉（禁令 8）
        const message = err instanceof Error ? err.message : String(err);
        send({ type: 'orchestrator_error', errorMessage: message });
        send({ type: 'round_done' });
      } finally {
        close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
