import { streamText } from 'ai';
import type { JSONValue, LanguageModel, ModelMessage } from 'ai';
import { isToolUnsupportedError } from '@/lib/llm';
import type { CallSamplingSettings } from '@/lib/llm';
import { createWebTools, createWebToolTracker } from '@/lib/web-tools';
import type { ResearchToolStats, RoundEvent } from '@/types/chat';
/** 這個函式只處理單一角色的模型串流；round 與 retry 共用，但每位角色有獨立工具與追蹤器。 */
export async function streamAgentWithIndependentWeb(opts: {
  skillId: string;
  skillName: string;
  model: LanguageModel;
  system: string;
  messages: ModelMessage[];
  abortSignal: AbortSignal;
  webEnabled: boolean;
  sampling: CallSamplingSettings;
  providerOptions?: Record<string, Record<string, JSONValue>>;
  send: (event: RoundEvent) => void;
}): Promise<{ text: string; toolStats?: ResearchToolStats }> {
  const { skillId, skillName, model, system, messages, abortSignal, webEnabled, sampling, providerOptions, send } = opts;
  const tracker = createWebToolTracker();
  let toolModeFailed = false;
  let failureReason = '';

  const run = async (useTools: boolean): Promise<string> => {
    const result = useTools
      ? streamText({
          model,
          system,
          messages,
          abortSignal,
          ...(providerOptions ? { providerOptions } : {}),
          ...sampling,
          tools: createWebTools(tracker),
          stopWhen: () => false,
        })
      : streamText({
          model,
          system,
          messages,
          abortSignal,
          ...(providerOptions ? { providerOptions } : {}),
          ...sampling,
        });
    let streamedText = '';
    try {
      for await (const part of result.fullStream) {
        if (part.type === 'text-delta') {
          streamedText += part.text;
          send({ type: 'subagent_delta', skillId, delta: part.text });
        } else if (part.type === 'reasoning-delta') {
          send({ type: 'subagent_thinking', skillId, delta: part.text });
        } else if (part.type === 'error') {
          throw part.error instanceof Error ? part.error : new Error(String(part.error));
        }
      }
      return (await result.text).trim() || streamedText.trim();
    } catch (err) {
      if (useTools && !streamedText && !abortSignal.aborted && isToolUnsupportedError(err)) {
        failureReason = err instanceof Error ? err.message : String(err);
        console.warn(`[subagent:${skillName}] tool-mode failed, retrying without tools`);
        toolModeFailed = true;
        return run(false);
      }
      throw err;
    }
  };

  const text = await run(webEnabled);
  if (!webEnabled) return { text };
  return {
    text,
    toolStats: {
      webSearchCalls: tracker.webSearchSuccesses,
      webFetchCalls: tracker.webFetchSuccesses,
      toolErrors: tracker.webSearchErrors + tracker.webFetchErrors + (toolModeFailed ? 1 : 0),
      forced: false,
      ...(tracker.queries.length > 0 ? { queries: tracker.queries } : {}),
      ...(tracker.sources.length > 0 ? { sources: tracker.sources } : {}),
      ...(failureReason || tracker.failureReasons.length > 0
        ? { failureReason: failureReason || tracker.failureReasons[0] }
        : {}),
    },
  };
}
