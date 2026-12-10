import { z } from 'zod';
import { providerTypeSchema } from '@/lib/llm';
import type { ProviderType } from '@/types/chat';

export const runtime = 'nodejs';

const TIMEOUT_MS = 15_000;

const listModelsSchema = z.object({
  provider: providerTypeSchema,
  apiKey: z.string().min(1, '請先填入 API Key'),
  baseUrl: z.string().optional(),
});

function cleanTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function fetchModels(provider: ProviderType, apiKey: string, baseUrl?: string): Promise<string[]> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);

  if (provider === 'openai') {
    const url = baseUrl?.trim() ? `${cleanTrailingSlash(baseUrl)}/models` : 'https://api.openai.com/v1/models';
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal });
    if (!res.ok) throw new Error(`OpenAI 回應 ${res.status}：${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    return (json.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === 'string');
  }

  if (provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/models?limit=1000', {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      signal,
    });
    if (!res.ok) throw new Error(`Anthropic 回應 ${res.status}：${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    return (json.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === 'string');
  }

  if (provider === 'google') {
    const models: string[] = [];
    let pageToken: string | undefined;
    do {
      const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
      url.searchParams.set('pageSize', '1000');
      url.searchParams.set('key', apiKey);
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`Google 回應 ${res.status}：${(await res.text()).slice(0, 200)}`);
      const json = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
        nextPageToken?: string;
      };
      for (const m of json.models ?? []) {
        if (!m.name) continue;
        // 只保留真的能對話的模型
        if (m.supportedGenerationMethods && !m.supportedGenerationMethods.includes('generateContent')) continue;
        models.push(m.name.replace(/^models\//, ''));
      }
      pageToken = json.nextPageToken;
    } while (pageToken);
    return models;
  }

  // openai-compatible
  const base = baseUrl?.trim() ? cleanTrailingSlash(baseUrl) : '';
  if (!base) throw new Error('OpenAI-Compatible 必須填寫 baseUrl 才能列出模型。');
  const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, signal });
  if (!res.ok) throw new Error(`自訂端點回應 ${res.status}：${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { data?: Array<{ id?: string }> };
  return (json.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === 'string');
}

export async function POST(req: Request) {
  let parsed: ReturnType<typeof listModelsSchema.parse>;
  try {
    parsed = listModelsSchema.parse(await req.json());
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 300) : '未知錯誤';
    return Response.json({ ok: false, error: `請求格式錯誤：${detail}` }, { status: 400 });
  }

  try {
    const models = [...new Set(await fetchModels(parsed.provider, parsed.apiKey, parsed.baseUrl))].sort((a, b) =>
      a.localeCompare(b),
    );
    return Response.json({ ok: true, models });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message.slice(0, 500) });
  }
}
