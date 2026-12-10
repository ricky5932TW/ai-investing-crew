import { streamText } from 'ai';
import type { JSONValue, LanguageModel } from 'ai';
import type { CallSamplingSettings } from '@/lib/llm';
import { EMPTY_MODEL_RESPONSE_MESSAGE } from '@/lib/research';

export type OrchestratorMessage = { role: 'user' | 'assistant'; content: string };

/** 空白回覆保底重試時附加的提醒：要求模型直接輸出最終回覆本身。 */
const DIRECT_OUTPUT_NUDGE = [
  '【系統提醒】',
  '請直接輸出你要呈現給使用者的最終回覆內容本身。',
  '若你正在進行推理，請在推理結束後接著輸出完整答案；不得只給出思考過程。',
].join('\n');

export interface StreamOrchestratorOptions {
  model: LanguageModel;
  system: string;
  messages: OrchestratorMessage[];
  abortSignal: AbortSignal;
  sampling?: CallSamplingSettings;
  providerOptions?: Record<string, Record<string, JSONValue>>;
  onDelta: (delta: string) => void;
  onThinking: (delta: string) => void;
}

/** 單次嘗試：回傳最終文字（result.text 為空時退回串流累積值）。拋出代表呼叫本身失敗。 */
async function runOnce(opts: StreamOrchestratorOptions, useNudge: boolean): Promise<string> {
  const result = streamText({
    model: opts.model,
    system: useNudge ? `${opts.system}\n\n${DIRECT_OUTPUT_NUDGE}` : opts.system,
    messages: opts.messages,
    abortSignal: opts.abortSignal,
    ...(opts.providerOptions ? { providerOptions: opts.providerOptions } : {}),
    ...(opts.sampling ?? {}),
  });
  let streamedText = '';
  for await (const part of result.fullStream) {
    if (part.type === 'text-delta') {
      streamedText += part.text;
      opts.onDelta(part.text);
    } else if (part.type === 'reasoning-delta') {
      opts.onThinking(part.text);
    } else if (part.type === 'error') {
      throw part.error instanceof Error ? part.error : new Error(String(part.error));
    }
  }
  const finalText = (await result.text).trim() || streamedText.trim();
  if (finalText && !streamedText.trim()) {
    // 少數 Provider 只在最終結果提供文字：補送一次，避免畫面停在等待狀態。
    opts.onDelta(finalText);
  }
  return finalText;
}

/**
 * 主持人彙整串流（round / retry 兩條路由共用）。
 * 完全空白時保底重試一次（附加「直接輸出最終回覆」提醒），不限制 maxOutputTokens；
 * 仍空白才擲出 EMPTY_MODEL_RESPONSE_MESSAGE，不靜默吞錯（AGENTS 禁令 8）。
 */
export async function streamOrchestrator(opts: StreamOrchestratorOptions): Promise<string> {
  const first = await runOnce(opts, false);
  if (first) return first;
  console.warn('[orchestrator] 模型回傳空白，以直接輸出提醒保底重試一次');
  const second = await runOnce(opts, true);
  if (!second) throw new Error(EMPTY_MODEL_RESPONSE_MESSAGE);
  return second;
}