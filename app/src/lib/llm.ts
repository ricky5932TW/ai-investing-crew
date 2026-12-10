import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { extractReasoningMiddleware, wrapLanguageModel } from 'ai';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import type { LlmTuningConfig, ProviderKeyConfig, ProviderType } from '@/types/chat';
import { PROVIDER_LABELS } from '@/lib/defaults';
import { parseExtraBodyJson } from '@/lib/llm-params';

export {
  buildCallSamplingSettings,
  getReasoningProviderOptions,
  isOpenAIReasoningModelId,
  isTemperatureBlockedByReasoning,
  parseExtraBodyJson,
} from '@/lib/llm-params';
export type { CallSamplingSettings } from '@/lib/llm-params';

// ---------- Zod Schemas（API 輸入驗證） ----------

export const providerTypeSchema = z.enum(['openai', 'anthropic', 'google', 'openai-compatible']);

export const reasoningLevelSchema = z.enum([
  'default',
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);

export const templateThinkingModeSchema = z.enum(['default', 'false', 'true']);
export const temperatureModeSchema = z.enum(['default', 'unified', 'per-role']);

export const llmTuningConfigSchema = z.object({
  reasoningLevel: reasoningLevelSchema.optional(),
  includeThoughts: z.boolean().optional(),
  thinkingBudgetTokens: z.number().int().min(0).optional(),
  chatTemplateThinking: templateThinkingModeSchema.optional(),
  temperatureMode: temperatureModeSchema.optional(),
  unifiedTemperature: z.number().min(0).max(2).optional(),
  sendTemperature: z.boolean().optional(),
  researchTemperature: z.number().min(0).max(2).optional(),
  maxOutputTokens: z.number().int().min(1).optional(),
  topP: z.number().min(0).max(1).optional(),
  topK: z.number().int().min(1).optional(),
  presencePenalty: z.number().min(-2).max(2).optional(),
  frequencyPenalty: z.number().min(-2).max(2).optional(),
  seed: z.number().int().optional(),
  extraBodyJson: z.string().optional(),
});

export const apiKeyConfigSchema = z.object({
  provider: providerTypeSchema,
  apiKey: z.string().default(''),
  baseUrl: z.string().optional(),
  defaultModel: z.string().default(''),
});

export const skillPersonaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  roleSummary: z.string().default(''),
  systemPrompt: z.string().min(1),
  folderPath: z.string().optional(),
  temperature: z.number().min(0).max(2),
  color: z.string().default('#3b82f6'),
  enabled: z.boolean().default(true),
});

export const orchestratorConfigSchema = z.object({
  name: z.string().min(1),
  systemPrompt: z.string().min(1),
  provider: providerTypeSchema,
  model: z.string().default(''),
  temperature: z.number().min(0).max(2),
  subagentTimeoutSec: z.number().int().min(0).optional(),
  orchestratorTimeoutSec: z.number().int().min(0).optional(),
  llm: llmTuningConfigSchema.optional(),
});

export const historyItemSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), content: z.string() }),
  z.object({ role: z.literal('orchestrator'), content: z.string() }),
  z.object({ role: z.literal('subagent'), skillId: z.string().min(1), content: z.string() }),
]);

export const roundRequestSchema = z.object({
  userMessage: z.string().min(1),
  history: z.array(historyItemSchema).default([]),
  attachments: z
    .array(
      z.object({
        id: z.string().min(1),
        fileName: z.string().default(''),
        mimeType: z.string().min(1),
        url: z.string().default(''),
      }),
    )
    .max(4)
    .default([]),
  webEnabled: z.boolean().default(false),
  skills: z.array(skillPersonaSchema).min(1),
  orchestrator: orchestratorConfigSchema,
  apiKeys: z.array(apiKeyConfigSchema).default([]),
});

export const testKeyRequestSchema = z.object({
  provider: providerTypeSchema,
  apiKey: z.string().min(1, '請先填入 API Key'),
  baseUrl: z.string().optional(),
  model: z.string().default(''),
});

// ---------- BYOK 模型工廠 ----------

export class MissingApiKeyError extends Error {
  constructor(provider: ProviderType) {
    super(`缺少 ${PROVIDER_LABELS[provider]} 的 API Key，請先到「設定 → API Keys」填寫。`);
    this.name = 'MissingApiKeyError';
  }
}

/**
 * 共用推理參數判斷（round / retry / research-runner 一致使用）。
 */
export function isToolUnsupportedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /tool|function_call|tool_choice|enable-auto-tool-choice|structured|stream_options|invalid.*chunk|schema/i.test(
    msg,
  );
}

/**
 * 依 UI 設定組裝 OpenAI-Compatible 請求 body 附加欄位（不自行偷改未設定的請求）。
 */
function patchOpenAICompatibleInit(
  init: RequestInit | undefined,
  llm: LlmTuningConfig | undefined,
): RequestInit | undefined {
  const body = init?.body;
  if (typeof body !== 'string' || body.length === 0) return init;
  const tplMode = llm?.chatTemplateThinking ?? 'default';
  const extra = parseExtraBodyJson(llm?.extraBodyJson);
  if (tplMode === 'default' && !extra) return init;

  let patched: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return init;
    patched = { ...(parsed as Record<string, unknown>) };
  } catch {
    return init;
  }

  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (
        k === 'chat_template_kwargs' &&
        v &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        patched.chat_template_kwargs &&
        typeof patched.chat_template_kwargs === 'object'
      ) {
        patched.chat_template_kwargs = {
          ...(patched.chat_template_kwargs as Record<string, unknown>),
          ...(v as Record<string, unknown>),
        };
      } else {
        patched[k] = v;
      }
    }
  }

  if (tplMode === 'false' || tplMode === 'true') {
    const existing =
      patched.chat_template_kwargs && typeof patched.chat_template_kwargs === 'object'
        ? (patched.chat_template_kwargs as Record<string, unknown>)
        : {};
    patched.chat_template_kwargs = {
      ...existing,
      thinking: tplMode === 'true',
    };
  }

  return { ...init, body: JSON.stringify(patched) };
}

/**
 * 修補部分 OpenAI-Compatible 端點（NVIDIA NIM / vLLM / SGLang / OpenRouter）在 SSE 串流中的非標準欄位，
 * 並將 delta.reasoning_content / delta.reasoning 橋接為 <think>...</think> 交由 extractReasoningMiddleware 轉成思考事件。
 */
function normalizeSseDataLine(
  line: string,
  state: { inThink: boolean },
  bridgeReasoning: boolean,
): string {
  if (!line.startsWith('data:')) return line;
  const payload = line.slice(5).trim();
  if (!payload) return line;
  if (payload === '[DONE]') {
    if (state.inThink) {
      state.inThink = false;
      const closeFrame = JSON.stringify({
        choices: [{ index: 0, delta: { content: '</think>' } }],
      });
      return `data: ${closeFrame}\n\ndata: [DONE]`;
    }
    return line;
  }
  try {
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    if (parsed.choices === null || parsed.choices === undefined) {
      parsed.choices = [];
    }
    if (Array.isArray(parsed.choices)) {
      for (const choice of parsed.choices as Array<Record<string, unknown>>) {
        if (typeof choice.index !== 'number') choice.index = 0;
        const delta = choice.delta as Record<string, unknown> | undefined;
        if (delta) {
          if (Array.isArray(delta.tool_calls)) {
            delta.tool_calls = (delta.tool_calls as Array<Record<string, unknown>>).map((tc, idx) => {
              const next: Record<string, unknown> = { ...tc };
              if (typeof next.index !== 'number') next.index = idx;
              if (next.type !== 'function') delete next.type;
              if (!next.function || typeof next.function !== 'object') {
                next.function = {};
              }
              return next;
            });
          }
          if (bridgeReasoning) {
            const reasoningChunk =
              typeof delta.reasoning_content === 'string'
                ? delta.reasoning_content
                : typeof delta.reasoning === 'string'
                  ? delta.reasoning
                  : '';
            const contentChunk = typeof delta.content === 'string' ? delta.content : '';
            if (reasoningChunk.length > 0) {
              let bridged = '';
              if (!state.inThink) {
                bridged += '<think>';
                state.inThink = true;
              }
              bridged += reasoningChunk;
              if (contentChunk.length > 0) {
                bridged += `</think>${contentChunk}`;
                state.inThink = false;
              }
              delta.content = bridged;
            } else if (contentChunk.length > 0 && state.inThink) {
              delta.content = `</think>${contentChunk}`;
              state.inThink = false;
            } else if (choice.finish_reason != null && state.inThink) {
              delta.content = `${contentChunk}</think>`;
              state.inThink = false;
            }
          }
        } else if (choice.finish_reason != null && state.inThink) {
          choice.delta = { content: '</think>' };
          state.inThink = false;
        }
      }
    }
    return `data: ${JSON.stringify(parsed)}`;
  } catch {
    return line;
  }
}

function createOpenAICompatibleFetch(llm?: LlmTuningConfig): typeof fetch {
  const bridgeReasoning = llm?.includeThoughts !== false;
  return async (input, init) => {
    const res = await fetch(input, patchOpenAICompatibleInit(init, llm));
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
      return res;
    }
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = '';
    const state = { inThink: false };
    const transformed = res.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          buffer += decoder.decode(chunk, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          const out = lines.map((l) => normalizeSseDataLine(l.replace(/\r$/, ''), state, bridgeReasoning)).join('\n');
          if (out.length > 0) controller.enqueue(encoder.encode(`${out}\n`));
        },
        flush(controller) {
          let tail = buffer.length > 0 ? normalizeSseDataLine(buffer.replace(/\r$/, ''), state, bridgeReasoning) : '';
          if (state.inThink) {
            state.inThink = false;
            const closeLine = `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: '</think>' } }] })}`;
            tail = tail ? `${tail}\n${closeLine}\n` : `${closeLine}\n`;
          }
          if (tail.length > 0) controller.enqueue(encoder.encode(tail));
        },
      }),
    );
    return new Response(transformed, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };
}

export function buildModel(
  provider: ProviderType,
  apiKey: string,
  baseUrl: string | undefined,
  model: string,
  llm?: LlmTuningConfig,
): LanguageModel {
  const options = { apiKey, ...(baseUrl && baseUrl.trim() ? { baseURL: baseUrl.trim() } : {}) };
  switch (provider) {
    case 'openai': {
      // OpenAI 官方走 Responses API：支援推理摘要（thinking）與工具呼叫
      return createOpenAI(options).responses(model);
    }
    case 'openai-compatible': {
      if (!baseUrl?.trim()) {
        throw new Error('OpenAI-Compatible 必須填寫 baseUrl（例如 https://your-endpoint/v1）。');
      }
      // 自訂端點走 Chat Completions + SSE 容錯與 reasoning_content 橋接
      const baseModel = createOpenAI({ ...options, fetch: createOpenAICompatibleFetch(llm) }).chat(model);
      if (llm?.includeThoughts === false) return baseModel;
      return wrapLanguageModel({
        model: baseModel,
        middleware: extractReasoningMiddleware({ tagName: 'think' }),
      });
    }
    case 'anthropic':
      return createAnthropic(options)(model);
    case 'google':
      return createGoogleGenerativeAI(options)(model);
  }
}

export function resolveModel(
  provider: ProviderType,
  model: string,
  apiKeys: ProviderKeyConfig[],
  llm?: LlmTuningConfig,
): { model: LanguageModel; modelId: string } {
  const config = apiKeys.find((k) => k.provider === provider && k.apiKey.trim().length > 0);
  if (!config) throw new MissingApiKeyError(provider);
  const modelId = model.trim() || config.defaultModel.trim();
  if (!modelId) throw new Error(`${PROVIDER_LABELS[provider]} 尚未指定模型名稱。`);
  return { model: buildModel(provider, config.apiKey, config.baseUrl, modelId, llm), modelId };
}
