/**
 * 前端設定「後端同步」（2026-12-07 使用者明確要求）。
 *
 * 設計要點：
 * - 所有個人化設定 + API Key 會自動同步到伺服器單一 JSON 檔（.data/settings.json），
 *   下次開啟時先由後端還原，做到「馬上復原」；localStorage 退居為即時快取。
 * - 獨立成一個檔案、不混進 app 結構，方便使用者直接取用 / 發布。
 * - 同步採 debounce（800ms），不影響串流效能（AGENTS.md 規則 15）。
 * - 以 ready 閘門避免初始化階段用「舊的本地值」覆蓋掉後端較新的設定。
 */
import type { BgmSettings, ColorMode, SfxSettings } from '@/lib/storage';
import type { OrchestratorConfig, ProviderKeyConfig, SkillPersona } from '@/types/chat';
import { STORAGE_KEYS } from '@/lib/defaults';

export interface SettingsSnapshot {
  apiKeys?: ProviderKeyConfig[];
  skills?: SkillPersona[];
  orchestrator?: OrchestratorConfig;
  sfxSettings?: SfxSettings;
  colorMode?: ColorMode;
  bgmSettings?: BgmSettings;
}

const ENDPOINT = '/api/settings';
const DEBOUNCE_MS = 800;

let ready = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let pending: SettingsSnapshot | null = null;

function readJsonLocal(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

/** 從 localStorage 目前內容組出完整快照（不含對話 sessions，那屬資料非個人化）。 */
export function buildSnapshot(): SettingsSnapshot {
  return {
    apiKeys: readJsonLocal(STORAGE_KEYS.apiKeys) as ProviderKeyConfig[] | undefined,
    skills: readJsonLocal(STORAGE_KEYS.skills) as SkillPersona[] | undefined,
    orchestrator: readJsonLocal(STORAGE_KEYS.orchestrator) as OrchestratorConfig | undefined,
    sfxSettings: readJsonLocal(STORAGE_KEYS.sfxSettings) as SfxSettings | undefined,
    colorMode: (window.localStorage.getItem(STORAGE_KEYS.colorMode) === 'light'
      ? 'light'
      : 'dark') as ColorMode,
    bgmSettings: readJsonLocal(STORAGE_KEYS.bgmSettings) as BgmSettings | undefined,
  };
}

/** 後端還原完成後呼叫，解除同步閘門。 */
export function markRemoteReady(): void {
  ready = true;
}

/** 設定變更後呼叫：debounce 同步到後端（ready 前不動作，避免覆蓋後端）。 */
export function scheduleSettingsSync(): void {
  if (typeof window === 'undefined' || !ready) return;
  pending = buildSnapshot();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flushSettingsSync();
  }, DEBOUNCE_MS);
}

async function flushSettingsSync(): Promise<void> {
  const payload = pending;
  pending = null;
  if (!payload) return;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: payload }),
    });
    if (!res.ok) {
      console.error(`[settings-sync] 同步失敗（HTTP ${res.status}）`);
    }
  } catch (err) {
    console.error('[settings-sync] 同步失敗', err);
  }
}

/** 開啟時由後端讀回設定；無後端檔（首次使用）時回傳 null。 */
export async function fetchRemoteSettings(): Promise<SettingsSnapshot | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch(ENDPOINT, { method: 'GET', cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: SettingsSnapshot | null };
    return json?.data ?? null;
  } catch (err) {
    console.error('[settings-sync] 讀取後端設定失敗', err);
    return null;
  }
}