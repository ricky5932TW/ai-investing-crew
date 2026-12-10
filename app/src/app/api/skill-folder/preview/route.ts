import { z } from 'zod';
import { readSkillFolder } from '@/lib/skill-folder';

export const runtime = 'nodejs';

const previewSchema = z.object({
  folderPath: z.string().min(1, '請填寫資料夾路徑'),
});

/** 預覽 Skill 資料夾：回傳檔案清單與字元數（不含全文），供設定面板確認掛載內容。 */
export async function POST(req: Request) {
  let parsed: ReturnType<typeof previewSchema.parse>;
  try {
    parsed = previewSchema.parse(await req.json());
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 300) : '未知錯誤';
    return Response.json({ ok: false, error: `請求格式錯誤：${detail}` }, { status: 400 });
  }

  try {
    const folder = await readSkillFolder(parsed.folderPath);
    return Response.json({
      ok: true,
      root: folder.root,
      files: folder.files,
      totalChars: folder.totalChars,
      truncated: folder.truncated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message.slice(0, 500) });
  }
}
