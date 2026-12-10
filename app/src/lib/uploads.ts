import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

/**
 * 對話圖片上傳（僅伺服器端使用）。
 * 安全界線（見 AGENTS.md 禁令 12）：格式白名單、大小與張數上限不得放寬。
 */

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ATTACHMENTS = 4;
export const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StoredImage {
  id: string;
  fileName: string;
  mimeType: string;
}

function uploadsDir(): string {
  return path.join(process.cwd(), '.data', 'uploads');
}

export async function saveUploadedImage(file: File): Promise<StoredImage> {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    throw new Error(`不支援的圖片格式：${file.type || '未知'}（僅支援 PNG / JPEG / WebP / GIF）。`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`圖片太大（${(file.size / 1024 / 1024).toFixed(1)} MB），上限 5 MB。`);
  }
  const id = randomUUID();
  const dir = uploadsDir();
  await fs.mkdir(dir, { recursive: true });
  const meta = { fileName: file.name || 'image', mimeType: file.type };
  await fs.writeFile(path.join(dir, `${id}.bin`), Buffer.from(await file.arrayBuffer()));
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(meta), 'utf8');
  return { id, ...meta };
}

export async function resolveUploadedImage(
  id: string,
): Promise<{ bytes: Buffer; fileName: string; mimeType: string }> {
  if (!UUID_PATTERN.test(id)) throw new Error('無效的圖片 ID。');
  const dir = uploadsDir();
  const metaRaw = await fs.readFile(path.join(dir, `${id}.json`), 'utf8').catch(() => {
    throw new Error('圖片不存在或已被清理。');
  });
  let meta: { fileName?: string; mimeType?: string };
  try {
    meta = JSON.parse(metaRaw) as { fileName?: string; mimeType?: string };
  } catch {
    throw new Error('圖片 metadata 損毀。');
  }
  const bytes = await fs.readFile(path.join(dir, `${id}.bin`)).catch(() => {
    throw new Error('圖片不存在或已被清理。');
  });
  return { bytes, fileName: meta.fileName ?? 'image', mimeType: meta.mimeType ?? 'application/octet-stream' };
}
