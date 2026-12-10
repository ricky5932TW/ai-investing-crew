/**
 * 伺服器端「單一 JSON 設定檔」讀寫（2026-12-07 使用者明確要求）。
 *
 * - 全部個人化設定 + API Key 集中存在 .data/settings.json 一個檔案，不混進 app 結構。
 * - 純 node fs，不引入任何 DB 套件（AGENTS.md 規則 1）。
 * - 原子寫入（先寫 .tmp 再 rename），並以 promise 鏈序列化，避免多個 PUT 交錯。
 * - .data/ 已在 .gitignore 內，API Key 不會進 Git（規則 5）。
 */
import { promises as fs } from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), '.data');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');

export interface StoredSettings {
  data: unknown;
  updatedAt: number;
}

export async function readSettingsFile(): Promise<StoredSettings | null> {
  try {
    const raw = await fs.readFile(SETTINGS_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { data?: unknown; updatedAt?: number };
    if (!parsed || typeof parsed !== 'object' || parsed.data === undefined) return null;
    return {
      data: parsed.data,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    console.error('[settings-store] 讀取 settings.json 失敗', err);
    return null;
  }
}

let writeChain: Promise<void> = Promise.resolve();

export async function writeSettingsFile(data: unknown): Promise<number> {
  const updatedAt = Date.now();
  const payload = JSON.stringify({ version: 1, updatedAt, data }, null, 2);
  const run = async (): Promise<void> => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${SETTINGS_PATH}.${process.pid}.${updatedAt}.tmp`;
    await fs.writeFile(tmp, payload, 'utf8');
    await fs.rename(tmp, SETTINGS_PATH);
  };
  // 序列化：任何時刻只有一個寫入在跑
  writeChain = writeChain.then(run, run);
  await writeChain;
  return updatedAt;
}