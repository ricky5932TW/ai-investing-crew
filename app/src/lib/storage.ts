import type { ChatSession, OrchestratorConfig, ProviderKeyConfig, ProviderType, SkillPersona } from '@/types/chat';
import { DEFAULT_ORCHESTRATOR, DEFAULT_SKILLS, STORAGE_KEYS } from '@/lib/defaults';
import { scheduleSettingsSync } from '@/lib/settings-sync';

const PROVIDER_TYPES: ProviderType[] = ['openai', 'anthropic', 'google', 'openai-compatible'];

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback; // SSR 防護
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    // 資料損毀時退回預設值，避免整頁崩潰
    console.error(`[storage] 讀取 ${key} 失敗，使用預設值。`, err);
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return; // SSR 防護
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // 儲存空間不足（QuotaExceededError）等情況：提示但不中斷操作
    console.error(`[storage] 寫入 ${key} 失敗。`, err);
  }
}

export function loadApiKeys(): ProviderKeyConfig[] {
  const stored = readJson<ProviderKeyConfig[]>(STORAGE_KEYS.apiKeys, []);
  return PROVIDER_TYPES.map(
    (provider) => stored.find((k) => k.provider === provider) ?? { provider, apiKey: '', defaultModel: '' },
  );
}

export function saveApiKeys(value: ProviderKeyConfig[]): void {
  writeJson(STORAGE_KEYS.apiKeys, value);
  scheduleSettingsSync();
}

export function loadSkills(): SkillPersona[] {
  return readJson<SkillPersona[]>(STORAGE_KEYS.skills, DEFAULT_SKILLS);
}

export function saveSkills(value: SkillPersona[]): void {
  writeJson(STORAGE_KEYS.skills, value);
  scheduleSettingsSync();
}

export function loadOrchestrator(): OrchestratorConfig {
  return readJson<OrchestratorConfig>(STORAGE_KEYS.orchestrator, DEFAULT_ORCHESTRATOR);
}

export function saveOrchestrator(value: OrchestratorConfig): void {
  writeJson(STORAGE_KEYS.orchestrator, value);
  scheduleSettingsSync();
}

export function loadSessions(): ChatSession[] {
  return readJson<ChatSession[]>(STORAGE_KEYS.sessions, []);
}

export function saveSessions(value: ChatSession[]): void {
  writeJson(STORAGE_KEYS.sessions, value);
}

export function loadActiveSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(STORAGE_KEYS.activeSessionId);
}

export function saveActiveSessionId(id: string | null): void {
  if (typeof window === 'undefined') return;
  if (id === null) window.localStorage.removeItem(STORAGE_KEYS.activeSessionId);
  else window.localStorage.setItem(STORAGE_KEYS.activeSessionId, id);
}

export function newSession(): ChatSession {
  return { id: crypto.randomUUID(), title: '新對話', turns: [], updatedAt: Date.now() };
}

export interface SfxSettings {
  muted: boolean;
  volume: number; // 0.0 to 1.0, default 0.35
}

export const DEFAULT_SFX_SETTINGS: SfxSettings = { muted: false, volume: 0.35 };

export function loadSfxSettings(): SfxSettings {
  const raw = readJson<Partial<SfxSettings>>(STORAGE_KEYS.sfxSettings, DEFAULT_SFX_SETTINGS);
  const volume =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.min(1, Math.max(0, raw.volume))
      : DEFAULT_SFX_SETTINGS.volume;
  return {
    muted: typeof raw.muted === 'boolean' ? raw.muted : DEFAULT_SFX_SETTINGS.muted,
    volume,
  };
}

export function saveSfxSettings(value: SfxSettings): void {
  writeJson(STORAGE_KEYS.sfxSettings, {
    muted: Boolean(value.muted),
    volume: Math.min(1, Math.max(0, Number.isFinite(value.volume) ? value.volume : DEFAULT_SFX_SETTINGS.volume)),
  });
  scheduleSettingsSync();
}

export type ColorMode = 'dark' | 'light';

export function loadColorMode(): ColorMode {
  if (typeof window === 'undefined') return 'dark';
  const raw = window.localStorage.getItem(STORAGE_KEYS.colorMode);
  return raw === 'light' ? 'light' : 'dark';
}

export function saveColorMode(mode: ColorMode): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEYS.colorMode, mode);
  scheduleSettingsSync();
}

export type BgmCartridgeId = 'noon_hwy' | 'wall_st' | 'ace_court' | 'midnight_lofi';
export type BgmTrackMode = 'auto' | 'desk' | 'research' | 'debate' | 'summary';

export interface BgmSettings {
  enabled: boolean;
  volume: number; // 0.0 to 1.0, default 0.28
  trackMode: BgmTrackMode;
  cartridge: BgmCartridgeId;
}

export const DEFAULT_BGM_SETTINGS: BgmSettings = {
  enabled: false,
  volume: 0.28,
  trackMode: 'auto',
  cartridge: 'noon_hwy',
};

function isBgmCartridgeId(value: unknown): value is BgmCartridgeId {
  return value === 'noon_hwy' || value === 'wall_st' || value === 'ace_court' || value === 'midnight_lofi';
}

function isBgmTrackMode(value: unknown): value is BgmTrackMode {
  return (
    value === 'auto' ||
    value === 'desk' ||
    value === 'research' ||
    value === 'debate' ||
    value === 'summary'
  );
}

export function loadBgmSettings(): BgmSettings {
  const raw = readJson<Partial<BgmSettings>>(STORAGE_KEYS.bgmSettings, DEFAULT_BGM_SETTINGS);
  const volume =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.min(1, Math.max(0, raw.volume))
      : DEFAULT_BGM_SETTINGS.volume;
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_BGM_SETTINGS.enabled,
    volume,
    trackMode: isBgmTrackMode(raw.trackMode) ? raw.trackMode : DEFAULT_BGM_SETTINGS.trackMode,
    cartridge: isBgmCartridgeId(raw.cartridge) ? raw.cartridge : DEFAULT_BGM_SETTINGS.cartridge,
  };
}

export function saveBgmSettings(value: BgmSettings): void {
  writeJson(STORAGE_KEYS.bgmSettings, {
    enabled: Boolean(value.enabled),
    volume: Math.min(
      1,
      Math.max(0, Number.isFinite(value.volume) ? value.volume : DEFAULT_BGM_SETTINGS.volume),
    ),
    trackMode: isBgmTrackMode(value.trackMode) ? value.trackMode : DEFAULT_BGM_SETTINGS.trackMode,
    cartridge: isBgmCartridgeId(value.cartridge) ? value.cartridge : DEFAULT_BGM_SETTINGS.cartridge,
  });
  scheduleSettingsSync();
}
