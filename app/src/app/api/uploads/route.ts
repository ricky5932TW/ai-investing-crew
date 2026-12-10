import { MAX_ATTACHMENTS, saveUploadedImage } from '@/lib/uploads';
import type { AttachmentMeta } from '@/types/chat';

export const runtime = 'nodejs';

/** 對話圖片上傳：multipart/form-data，欄位名 files（可多張，上限 4）。 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: '無法解析上傳內容（必須是 multipart/form-data）。' }, { status: 400 });
  }
  const files = form.getAll('files').filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return Response.json({ error: '沒有收到任何檔案。' }, { status: 400 });
  }
  if (files.length > MAX_ATTACHMENTS) {
    return Response.json({ error: `一次最多 ${MAX_ATTACHMENTS} 張圖片。` }, { status: 400 });
  }
  try {
    const attachments: AttachmentMeta[] = [];
    for (const file of files) {
      const stored = await saveUploadedImage(file);
      attachments.push({ ...stored, url: `/api/files?id=${stored.id}` });
    }
    return Response.json({ ok: true, attachments });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message.slice(0, 500) }, { status: 400 });
  }
}
