import type { JSONValue } from 'ai';
import type { LlmTuningConfig, ProviderType, ReasoningLevel, TemperatureMode } from '@/types/chat';

export interface CallSamplingSettings {
  temperature?: number;
  maxOutputTokens?: number;
  topP?: number;
  topK?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
  seed?: number;
}

export function isOpenAIReasoningModelId(provider: ProviderType, modelId: string): boolean {
  return provider === 'openai' && /^(o\d|gpt-5)/i.test(modelId);
}

const GEMINI_BUDGET_BY_LEVEL: Record<Exclude<ReasoningLevel, 'default' | 'off'>, number> = {
  minimal: 512,
  low: 1024,
  medium: 8192,
  high: 16384,
  xhigh: 24576,
  max: 32768,
};

const ANTHROPIC_BUDGET_BY_LEVEL: Record<Exclude<ReasoningLevel, 'default' | 'off'>, number> = {
  minimal: 1024,
  low: 2048,
  medium: 8192,
  high: 16384,
  xhigh: 24576,
  max: 32768,
};

/**
 * 依 UI 設定與目標 Provider／Model 組出推理／思考參數（零隱藏覆寫）。
 */
export function getReasoningProviderOptions(
  provider: ProviderType,
  modelId: string,
  llm?: LlmTuningConfig,
): Record<string, Record<string, JSONValue>> | undefined {
  const level: ReasoningLevel = llm?.reasoningLevel ?? 'default';
  const includeThoughts = llm?.includeThoughts ?? true;
  const budget = llm?.thinkingBudgetTokens;

  if (provider === 'google') {
    const isGemini3Plus = /^gemini-[3-9]/i.test(modelId);
    const isGemini25 = /gemini-2\.5/i.test(modelId);
    if (level === 'off') {
      if (isGemini3Plus) {
        return {
          google: {
            thinkingConfig: {
              thinkingLevel: 'minimal',
              includeThoughts: false,
              ...(budget !== undefined ? { thinkingBudget: budget } : {}),
            },
          },
        };
      }
      return {
        google: {
          thinkingConfig: {
            thinkingBudget: budget ?? 0,
            includeThoughts: false,
          },
        },
      };
    }
    if (level !== 'default') {
      if (isGemini3Plus) {
        const thinkingLevel = level === 'xhigh' || level === 'max' ? 'high' : level;
        return {
          google: {
            thinkingConfig: {
              thinkingLevel,
              includeThoughts,
              ...(budget !== undefined ? { thinkingBudget: budget } : {}),
            },
          },
        };
      }
      return {
        google: {
          thinkingConfig: {
            thinkingBudget: budget ?? GEMINI_BUDGET_BY_LEVEL[level],
            includeThoughts,
          },
        },
      };
    }
    if (isGemini25 || isGemini3Plus || budget !== undefined || llm?.includeThoughts !== undefined) {
      return {
        google: {
          thinkingConfig: {
            includeThoughts,
            ...(budget !== undefined ? { thinkingBudget: budget } : {}),
          },
        },
      };
    }
    return undefined;
  }

  if (provider === 'openai') {
    const isReasoning = isOpenAIReasoningModelId(provider, modelId);
    if (level === 'off') {
      return { openai: { reasoningEffort: 'none' } };
    }
    if (level !== 'default') {
      return {
        openai: {
          reasoningEffort: level,
          ...(includeThoughts ? { reasoningSummary: 'auto' } : {}),
        },
      };
    }
    if (isReasoning && includeThoughts) {
      return { openai: { reasoningSummary: 'auto' } };
    }
    return undefined;
  }

  if (provider === 'openai-compatible') {
    if (level === 'off') {
      return { openai: { reasoningEffort: 'none' } };
    }
    if (level !== 'default') {
      return { openai: { reasoningEffort: level } };
    }
    return undefined;
  }

  if (provider === 'anthropic') {
    if (level === 'off') {
      return { anthropic: { thinking: { type: 'disabled' } } };
    }
    if (level !== 'default' || budget !== undefined) {
      const effort = level === 'default' ? undefined : level === 'minimal' ? 'low' : level;
      const budgetTokens = budget ?? (level !== 'default' ? ANTHROPIC_BUDGET_BY_LEVEL[level] : 8192);
      return {
        anthropic: {
          thinking: {
            type: 'enabled',
            budgetTokens,
            display: includeThoughts ? 'summarized' : 'omitted',
          },
          ...(effort ? { effort } : {}),
        },
      };
    }
    return undefined;
  }

  return undefined;
}

/**
 * 判斷目前 Provider／Model／Thinking 設定是否會使自訂 temperature 被 API 拒絕或忽略。
 */
export function isTemperatureBlockedByReasoning(
  provider: ProviderType,
  modelId: string,
  llm?: LlmTuningConfig,
): boolean {
  const level = llm?.reasoningLevel ?? 'default';
  if (isOpenAIReasoningModelId(provider, modelId) && level !== 'off') {
    return true;
  }
  if (provider === 'anthropic' && ((level !== 'default' && level !== 'off') || llm?.thinkingBudgetTokens !== undefined)) {
    return true;
  }
  return false;
}

/**
 * 解析實際的 Temperature 模式（相容早期 sendTemperature === false）。
 */
export function resolveTemperatureMode(llm?: LlmTuningConfig): TemperatureMode {
  if (llm?.temperatureMode) return llm.temperatureMode;
  if (llm?.sendTemperature === false) return 'default';
  return 'per-role';
}

/**
 * 組裝實際送往 streamText / generateText 的採樣與輸出參數。
 * 未填的欄位完全省略，不主動注入任何隱藏預設上限。
 */
export function buildCallSamplingSettings(
  provider: ProviderType,
  modelId: string,
  llm: LlmTuningConfig | undefined,
  roleTemperature: number,
): CallSamplingSettings {
  const out: CallSamplingSettings = {};
  const tempMode = resolveTemperatureMode(llm);
  if (tempMode !== 'default' && !isTemperatureBlockedByReasoning(provider, modelId, llm)) {
    out.temperature =
      tempMode === 'unified' ? (llm?.unifiedTemperature ?? roleTemperature) : roleTemperature;
  }
  if (llm?.maxOutputTokens !== undefined) out.maxOutputTokens = llm.maxOutputTokens;
  if (llm?.topP !== undefined) out.topP = llm.topP;
  if (llm?.topK !== undefined) out.topK = llm.topK;
  if (llm?.presencePenalty !== undefined) out.presencePenalty = llm.presencePenalty;
  if (llm?.frequencyPenalty !== undefined) out.frequencyPenalty = llm.frequencyPenalty;
  if (llm?.seed !== undefined) out.seed = llm.seed;
  return out;
}

/**
 * 解析進階 extraBodyJson 字串；非合法 JSON 物件時擲出明確錯誤。
 */
export function parseExtraBodyJson(raw: string | undefined): Record<string, unknown> | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(`額外 JSON 參數語法錯誤：${err instanceof Error ? err.message : String(err)}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('額外 JSON 參數必須是 JSON 物件（例如 {"chat_template_kwargs":{"thinking":false}}）。');
  }
  return parsed as Record<string, unknown>;
}
