import { promises as fs } from 'fs';
import path from 'path';

/**
 * Skill 資料夾讀取（僅伺服器端使用）。
 * 僅保留副檔名白名單與 symlink 循環防護，不人為截斷檔數或字元數。
 */

const ALLOWED_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.json', '.csv', '.yml', '.yaml']);
const MAX_DEPTH = 5; // 防止過深巢狀目錄；含 visited realpath 防止符號連結循環

export interface SkillFileInfo {
  /** 相對路徑（以 / 分隔） */
  name: string;
  chars: number;
}

export interface SkillFolderContent {
  root: string;
  files: SkillFileInfo[];
  /** 組裝好的參考資料全文（含檔案分段標題） */
  text: string;
  totalChars: number;
  truncated: boolean;
}

async function walk(dir: string, depth: number, visited: Set<string>, out: string[]): Promise<void> {
  if (depth > MAX_DEPTH) return;
  const realDir = await fs.realpath(dir).catch(() => dir);
  if (visited.has(realDir)) return;
  visited.add(realDir);

  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, depth + 1, visited, out);
    } else if (ALLOWED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
}

export async function readSkillFolder(rawPath: string): Promise<SkillFolderContent> {
  const root = rawPath.trim();
  if (!root) throw new Error('未指定資料夾路徑。');
  if (!path.isAbsolute(root)) throw new Error('請填寫絕對路徑（例如 C:\\path\\to\\my-skill 或 /path/to/my-skill）。');

  const stat = await fs.stat(root).catch(() => {
    throw new Error(`資料夾不存在或無法讀取：${root}`);
  });
  if (!stat.isDirectory()) throw new Error(`路徑不是資料夾：${root}`);

  const found: string[] = [];
  await walk(root, 0, new Set<string>(), found);
  // SKILL.md 最優先，其餘依相對路徑排序
  found.sort((a, b) => {
    const aSkill = path.basename(a).toLowerCase() === 'skill.md' ? 0 : 1;
    const bSkill = path.basename(b).toLowerCase() === 'skill.md' ? 0 : 1;
    if (aSkill !== bSkill) return aSkill - bSkill;
    return a.localeCompare(b);
  });

  const files: SkillFileInfo[] = [];
  const parts: string[] = [];
  let totalChars = 0;

  for (const full of found) {
    const content = await fs.readFile(full, 'utf8');
    totalChars += content.length;
    const rel = path.relative(root, full).split(path.sep).join('/');
    files.push({ name: rel, chars: content.length });
    parts.push(`----- 檔案：${rel} -----\n${content}`);
  }

  return { root, files, text: parts.join('\n\n'), totalChars, truncated: false };
}
