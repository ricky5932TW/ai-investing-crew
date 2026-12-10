import { generateText, streamText } from 'ai';
import type { JSONValue, LanguageModel } from 'ai';
import type { CallSamplingSettings } from '@/lib/llm';
import { systemTimeLine } from '@/lib/prompts';
import {
  buildResearchKeywordPrompt,
  EMPTY_MODEL_RESPONSE_MESSAGE,
  extractFallbackKeywords,
  FORCED_RESEARCH_BRIEF_PROMPT,
  parseKeywords,
} from '@/lib/research';
import { fetchPageText, isFetchableArticleUrl, searchWeb } from '@/lib/web-tools';
import type { SearchResult } from '@/lib/web-tools';

export interface ForcedResearchResult {
  text: string;
  webSearchCalls: number;
  webFetchCalls: number;
  toolErrors: number;
  queries: string[];
  sources: Array<{ title: string; url: string }>;
  failureReason?: string;
}

function buildDeterministicFailureBrief(keywords: string[], failures: string[]): string {
  const tried = keywords.length > 0 ? keywords.map((k) => `- ${k}`).join('\n') : '- （無可用關鍵字）';
  const reasons = failures.length > 0 ? failures.slice(0, 4).map((f) => `- ${f}`).join('\n') : '- 搜尋來源均回傳 0 筆結果';
  return [
    '聯網搜尋失敗',
    '',
    '## 一、核心事實',
    '- 本輪伺服器強制聯網搜尋未取得可用結果，依規定不使用模型記憶填補數據、日期或來源。',
    '',
    '## 二、已嘗試關鍵字',
    tried,
    '',
    '## 三、失敗原因',
    reasons,
    '',
    '## 四、建議查核點',
    '- 請改用更精確的公司簡稱、股票代號或英文關鍵字重新提問，或檢查本機對外網路／搜尋端點連線狀態。',
  ].join('\n');
}

function buildDeterministicFallbackBrief(
  keywords: string[],
  snippets: Array<{ keyword: string; items: SearchResult[] }>,
  fetchedArticle?: { url: string; text: string },
): string {
  const bulletLines: string[] = [];
  for (const group of snippets) {
    for (const item of group.items.slice(0, 3)) {
      bulletLines.push(`- **${item.title}**（${item.url}）${item.snippet ? `：${item.snippet}` : ''}`);
    }
  }
  const extra = fetchedArticle
    ? `\n\n## 二、重點來源摘要\n來源：${fetchedArticle.url}\n\n${fetchedArticle.text.slice(0, 800)}…`
    : '';
  return [
    `## 一、核心事實（搜尋關鍵字：${keywords.join('、')}）`,
    ...(bulletLines.length > 0 ? bulletLines : ['- 未取得可用條目。']),
    extra,
    '',
    '## 三、風險與資料缺口',
    '- 模型整理簡報時未輸出完整文字，以上為伺服器實際搜尋取得的原始證據摘要。',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 強制連網研究（小模型不叫工具或端點不支援工具呼叫時的補救）。
 * 1. 純文字呼叫抽出簡短搜尋關鍵字（失敗／空白自動退回決定性抽詞）。
 * 2. 伺服器直接平行呼叫 searchWeb（Bing News RSS → Google News RSS → DDG）。
 * 3. 依序嘗試最多 3 個可抓取文章網址執行 fetchPageText（跳過 Google News JS 轉址頁與 PDF）。
 * 4. 若全部搜尋失敗，直接輸出「聯網搜尋失敗」；否則串流生成簡報（空白時自動補輸出證據摘要）。
 */
export async function runForcedResearch(opts: {
  model: LanguageModel;
  userMessage: string;
  abortSignal: AbortSignal;
  onDelta: (delta: string) => void;
  onThinking?: (delta: string) => void;
  sampling?: CallSamplingSettings;
  keywordTemperature?: number;
  providerOptions?: Record<string, Record<string, JSONValue>>;
}): Promise<ForcedResearchResult> {
  const {
    model,
    userMessage,
    abortSignal,
    onDelta,
    onThinking,
    sampling,
    keywordTemperature,
    providerOptions,
  } = opts;

  // 1) 關鍵字抽取（容錯：模型失敗或只輸出 reasoning 時退回決定性抽詞）
  let keywords: string[] = [];
  try {
    const keywordSampling: CallSamplingSettings = {
      ...(sampling ?? {}),
      ...(keywordTemperature !== undefined ? { temperature: keywordTemperature } : {}),
    };
    const keywordResult = await generateText({
      model,
      system: `${buildResearchKeywordPrompt()}\n\n${systemTimeLine()}`,
      prompt: userMessage,
      abortSignal,
      ...(providerOptions ? { providerOptions } : {}),
      ...keywordSampling,
    });
    keywords = parseKeywords(keywordResult.text, userMessage).slice(0, 4);
  } catch (err) {
    if (abortSignal.aborted) throw err;
    keywords = extractFallbackKeywords(userMessage);
  }
  if (keywords.length === 0) {
    keywords = extractFallbackKeywords(userMessage);
  }

  // 2) 伺服器直接連網搜尋（並行的是 HTTP，不是模型）
  const settled = await Promise.allSettled(keywords.map((kw) => searchWeb(kw)));
  const seenUrls = new Set<string>();
  const lines: string[] = [];
  const parts: string[] = [`【搜尋關鍵字】${keywords.join('、')}`];
  const candidateUrls: string[] = [];
  const sources: Array<{ title: string; url: string }> = [];
  const failureReasons: string[] = [];
  const snippetGroups: Array<{ keyword: string; items: SearchResult[] }> = [];
  let webSearchCalls = 0;
  let toolErrors = 0;

  for (let i = 0; i < settled.length; i += 1) {
    const settlement = settled[i];
    const keyword = keywords[i];
    if (settlement.status === 'fulfilled' && settlement.value.length > 0) {
      webSearchCalls += 1;
      snippetGroups.push({ keyword, items: settlement.value });
      for (const result of settlement.value.slice(0, 3)) {
        if (seenUrls.has(result.url)) continue;
        seenUrls.add(result.url);
        if (sources.length < 8) sources.push({ title: result.title, url: result.url });
        if (isFetchableArticleUrl(result.url) && candidateUrls.length < 3) {
          candidateUrls.push(result.url);
        }
        lines.push(`- ${result.title}（${result.url}）\n  ${result.snippet}`);
      }
    } else {
      toolErrors += 1;
      const reason =
        settlement.status === 'rejected'
          ? settlement.reason instanceof Error
            ? settlement.reason.message
            : String(settlement.reason)
          : '0 筆結果';
      failureReasons.push(`${keyword}: ${reason}`);
      lines.push(`- 【搜尋失敗】關鍵字「${keyword}」：${reason}`);
    }
  }
  if (lines.length > 0) parts.push(`【搜尋結果】\n${lines.join('\n')}`);

  // 若所有搜尋都失敗或 0 筆結果，直接確定性回報「聯網搜尋失敗」，不讓小模型憑記憶硬編
  if (webSearchCalls === 0) {
    const failureText = buildDeterministicFailureBrief(keywords, failureReasons);
    onDelta(failureText);
    return {
      text: failureText,
      webSearchCalls: 0,
      webFetchCalls: 0,
      toolErrors,
      queries: keywords,
      sources: [],
      failureReason: failureReasons[0] ?? '所有搜尋關鍵字均無結果',
    };
  }

  // 3) 依序補讀最多 3 個候選來源（跳過不支援抓取的連結；第一個成功即停）
  let webFetchCalls = 0;
  let fetchedArticle: { url: string; text: string } | undefined;
  for (const candidateUrl of candidateUrls) {
    if (abortSignal.aborted) break;
    try {
      const page = await fetchPageText(candidateUrl);
      webFetchCalls += 1;
      fetchedArticle = { url: candidateUrl, text: page };
      parts.push(`【重點來源全文】${candidateUrl}\n${page}`);
      break;
    } catch (err) {
      toolErrors += 1;
      const reason = err instanceof Error ? err.message : String(err);
      failureReasons.push(`讀取來源失敗: ${reason}`);
    }
  }
  const evidence = parts.join('\n\n');

  // 4) 依證據寫簡報（串流；若模型因推理/相容性回傳空白則退回決定性證據摘要）
  let text = '';
  try {
    const result = streamText({
      model,
      system: `${FORCED_RESEARCH_BRIEF_PROMPT}\n\n${systemTimeLine()}`,
      prompt: `【使用者問題】\n${userMessage}\n\n${evidence}`,
      abortSignal,
      ...(providerOptions ? { providerOptions } : {}),
      ...(sampling ?? {}),
    });
    for await (const part of result.fullStream) {
      if (part.type === 'text-delta') {
        text += part.text;
        onDelta(part.text);
      } else if (part.type === 'reasoning-delta') {
        onThinking?.(part.text);
      } else if (part.type === 'error') {
        throw part.error instanceof Error ? part.error : new Error(String(part.error));
      }
    }
    const finalText = (await result.text).trim() || text.trim();
    if (finalText) {
      return {
        text: finalText,
        webSearchCalls,
        webFetchCalls,
        toolErrors,
        queries: keywords,
        sources,
        ...(failureReasons.length > 0 ? { failureReason: failureReasons[0] } : {}),
      };
    }
  } catch (err) {
    if (abortSignal.aborted) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    failureReasons.push(`簡報生成異常: ${msg}`);
  }

  const fallbackText = buildDeterministicFallbackBrief(keywords, snippetGroups, fetchedArticle);
  if (!fallbackText.trim()) throw new Error(EMPTY_MODEL_RESPONSE_MESSAGE);
  onDelta(fallbackText);
  return {
    text: fallbackText,
    webSearchCalls,
    webFetchCalls,
    toolErrors,
    queries: keywords,
    sources,
    ...(failureReasons.length > 0 ? { failureReason: failureReasons[0] } : {}),
  };
}
