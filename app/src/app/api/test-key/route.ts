import { generateText } from 'ai';
import { buildModel, testKeyRequestSchema } from '@/lib/llm';
import type { ProviderType } from '@/types/chat';

export const runtime = 'nodejs';

/** 各 Provider 的極短測試請求預設模型（使用者未填模型時使用） */
const FALLBACK_TEST_MODELS: Record<ProviderType, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  google: 'gemini-2.0-flash',
  'openai-compatible': '',
};

export async function POST(req: Request) {
  let parsed: ReturnType<typeof testKeyRequestSchema.parse>;
  try {
    parsed = testKeyRequestSchema.parse(await req.json());
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 300) : '未知錯誤';
    return Response.json({ ok: false, error: `請求格式錯誤：${detail}` }, { status: 400 });
  }

  const modelId = parsed.model.trim() || FALLBACK_TEST_MODELS[parsed.provider];
  if (!modelId) {
    return Response.json({ ok: false, error: '請先填寫要測試的模型名稱。' });
  }

  try {
    const model = buildModel(parsed.provider, parsed.apiKey, parsed.baseUrl, modelId);
    const { text } = await generateText({ model, prompt: 'Hi' });
    return Response.json({ ok: true, sample: text.trim().slice(0, 50) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message.slice(0, 500) });
  }
}
