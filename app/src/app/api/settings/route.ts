/**
 * /api/settings — 前端個人化設定 + API Key 的後端單一 JSON 同步端點。
 * GET  → 讀回 .data/settings.json（無檔回 { data: null }）。
 * PUT  → 寫入（原子、序列化）；body 為 { data: SettingsSnapshot }。
 * 僅供本機（localhost）單一使用者使用，無登入驗證。
 */
import { z } from 'zod';
import { readSettingsFile, writeSettingsFile } from '@/lib/settings-store';

export const runtime = 'nodejs';

const snapshotSchema = z
  .object({
    apiKeys: z.array(z.record(z.string(), z.unknown())).optional(),
    skills: z.array(z.record(z.string(), z.unknown())).optional(),
    orchestrator: z.record(z.string(), z.unknown()).optional(),
    sfxSettings: z.record(z.string(), z.unknown()).optional(),
    colorMode: z.enum(['dark', 'light']).optional(),
    bgmSettings: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export async function GET() {
  const stored = await readSettingsFile();
  return Response.json(
    { data: stored?.data ?? null, updatedAt: stored?.updatedAt ?? null },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function PUT(req: Request) {
  let raw: string;
  try {
    raw = await req.text();
  } catch (err) {
    return Response.json(
      { error: `讀取請求內容失敗：${err instanceof Error ? err.message : String(err)}` },
      { status: 400 },
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'JSON 格式錯誤。' }, { status: 400 });
  }

  const parsed = snapshotSchema.safeParse((json as { data?: unknown })?.data);
  if (!parsed.success) {
    const detail = parsed.error.issues[0]?.message ?? '未知錯誤';
    return Response.json({ error: `設定格式錯誤：${detail}` }, { status: 400 });
  }

  try {
    const updatedAt = await writeSettingsFile(parsed.data);
    return Response.json({ ok: true, updatedAt });
  } catch (err) {
    return Response.json(
      { error: `寫入設定失敗：${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    );
  }
}