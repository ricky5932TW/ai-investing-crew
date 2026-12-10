import { ALLOWED_IMAGE_MIME, resolveUploadedImage } from '@/lib/uploads';

export const runtime = 'nodejs';

/** 取得已上傳圖片：GET /api/files?id=<uuid>（嚴格 UUID 驗證，防路徑攻擊）。 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  try {
    const image = await resolveUploadedImage(id);
    if (!ALLOWED_IMAGE_MIME.has(image.mimeType)) {
      throw new Error('不支援的檔案類型。');
    }
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        'Content-Type': image.mimeType,
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '圖片讀取失敗。';
    return Response.json({ error: message.slice(0, 500) }, { status: 404 });
  }
}
