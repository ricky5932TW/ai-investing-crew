'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  MessageSquarePlus,
  Moon,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Settings as SettingsIcon,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AttachmentMeta,
  ChatSession,
  ChatTurn,
  HistoryItem,
  OrchestratorConfig,
  ProviderKeyConfig,
  RoundEvent,
  SkillPersona,
} from '@/types/chat';
import { DEFAULT_ORCHESTRATOR, DEFAULT_SKILLS, PROVIDER_LABELS } from '@/lib/defaults';
import {
  DEFAULT_BGM_SETTINGS,
  DEFAULT_SFX_SETTINGS,
  loadActiveSessionId,
  loadApiKeys,
  loadBgmSettings,
  loadColorMode,
  loadOrchestrator,
  loadSessions,
  loadSfxSettings,
  loadSkills,
  newSession,
  saveActiveSessionId,
  saveApiKeys,
  saveBgmSettings,
  saveColorMode,
  saveOrchestrator,
  saveSessions,
  saveSfxSettings,
  saveSkills,
} from '@/lib/storage';
import type { BgmCartridgeId, BgmSettings, BgmTrackMode, ColorMode, SfxSettings } from '@/lib/storage';
import { playSfx, setSfxSettings as applySfxSettings, unlockSfx } from '@/lib/sfx';
import {
  setBgmCartridge,
  setBgmIntensity,
  setBgmSettings as applyBgmSettings,
  setBgmTrack,
  startBgm,
  stopBgm,
  triggerBgmCadence,
} from '@/lib/bgm';
import type { BgmIntensity, BgmTrackId } from '@/lib/bgm';
import { readSseStream } from '@/lib/sse';
import {
  fetchRemoteSettings,
  markRemoteReady,
  scheduleSettingsSync,
} from '@/lib/settings-sync';
import { ChatTurnView } from '@/components/ChatTurnView';
import { ComposerBar } from '@/components/ComposerBar';
import { GuildBriefing } from '@/components/GuildBriefing';
import { SettingsDialog } from '@/components/SettingsDialog';
import type { SettingsTab } from '@/components/SettingsDialog';
import { Sidebar } from '@/components/Sidebar';
import { useChatScroll } from '@/hooks/useChatScroll';

const MAX_ATTACHMENTS = 4;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_AUTO_RECONNECT = 2;

interface PendingImage {
  file: File;
  previewUrl: string;
}

interface RetryState {
  turnId: string;
  /** 角色 id 或 'host' */
  target: string;
}

type RetryableError = Error & { retryable?: boolean };

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function buildHistoryForTurn(session: ChatSession, turnIndex: number): HistoryItem[] {
  return session.turns.slice(0, turnIndex).flatMap((turn): HistoryItem[] => {
    const items: HistoryItem[] = [{ role: 'user', content: turn.userMessage }];
    // 每位角色自己的舊回覆：伺服器端會依 skillId 過濾，其他角色看不到
    for (const output of turn.subagentOutputs) {
      if (output.status === 'done' && output.content.trim()) {
        items.push({ role: 'subagent', skillId: output.skillId, content: output.content });
      }
    }
    if (turn.orchestratorContent.trim()) {
      items.push({ role: 'orchestrator', content: turn.orchestratorContent });
    }
    return items;
  });
}

/**
 * API 金鑰分頁是唯一的連線設定入口。
 * 目前 Provider 沒有金鑰時，自動採用第一個已設定的 Provider；
 * 模型優先使用該 Provider 的「預設模型」，不必再到其他分頁重設。
 */
function resolveRuntimeOrchestrator(
  config: OrchestratorConfig,
  apiKeys: ProviderKeyConfig[],
): OrchestratorConfig {
  const activeKey =
    apiKeys.find((k) => k.provider === config.provider && k.apiKey.trim().length > 0) ??
    apiKeys.find((k) => k.apiKey.trim().length > 0);
  if (!activeKey) return config;
  const model =
    activeKey.defaultModel.trim() ||
    (activeKey.provider === config.provider ? config.model.trim() : '');
  if (activeKey.provider === config.provider && model === config.model.trim()) return config;
  return { ...config, provider: activeKey.provider, model };
}

export default function Home() {
  const [hydrated, setHydrated] = useState(false);
  const [apiKeys, setApiKeys] = useState<ProviderKeyConfig[]>([]);
  const [skills, setSkills] = useState<SkillPersona[]>(DEFAULT_SKILLS);
  const [orchestrator, setOrchestrator] = useState<OrchestratorConfig>(DEFAULT_ORCHESTRATOR);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [webEnabled, setWebEnabled] = useState(true);
  const [input, setInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [retryState, setRetryState] = useState<RetryState | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('keys');
  const [sfxSettings, setSfxSettingsState] = useState<SfxSettings>(DEFAULT_SFX_SETTINGS);
  const [bgmSettings, setBgmSettingsState] = useState<BgmSettings>(DEFAULT_BGM_SETTINGS);
  const [colorMode, setColorMode] = useState<ColorMode>('dark');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [composerExpanded, setComposerExpanded] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const hadOrchestratorErrorRef = useRef(false);
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // BGM：頁面載入時若上次為開啟，等首次使用者手勢再啟動（瀏覽器會擋未經手勢的 AudioContext）
  const bgmPendingStartRef = useRef<BgmSettings | null>(null);
  const bgmTrackRef = useRef<BgmTrackId>('desk');

  // 事件回呼需要讀取最新資料，但不應因每次串流更新而重新建立
  const sessionsRef = useRef(sessions);
  const activeSessionIdRef = useRef(activeSessionId);
  const skillsRef = useRef(skills);
  const orchestratorRef = useRef(orchestrator);
  const apiKeysRef = useRef(apiKeys);
  const webEnabledRef = useRef(webEnabled);
  sessionsRef.current = sessions;
  activeSessionIdRef.current = activeSessionId;
  skillsRef.current = skills;
  orchestratorRef.current = orchestrator;
  apiKeysRef.current = apiKeys;
  webEnabledRef.current = webEnabled;

  // ---- 初始化（讀取 localStorage）----
  useEffect(() => {
    setApiKeys(loadApiKeys());
    setSkills(loadSkills());
    setOrchestrator(loadOrchestrator());
    const loadedSfx = loadSfxSettings();
    setSfxSettingsState(loadedSfx);
    applySfxSettings(loadedSfx);
    const loadedBgm = loadBgmSettings();
    setBgmSettingsState(loadedBgm);
    // 不自動播放：先只套用音量 / 曲目設定；若上次為開啟，等首次使用者手勢再啟動
    applyBgmSettings({ ...loadedBgm, enabled: false });
    if (loadedBgm.enabled) bgmPendingStartRef.current = loadedBgm;
    setColorMode(loadColorMode());
    let loaded = loadSessions();
    if (loaded.length === 0) {
      loaded = [newSession()];
      saveSessions(loaded);
    }
    setSessions(loaded);
    const initialId = loadActiveSessionId() ?? loaded[0].id;
    setActiveSessionId(initialId);
    const initialSession = loaded.find((s) => s.id === initialId) ?? loaded[0];
    const hasTurns = initialSession.turns.length > 0;
    setSidebarOpen(!hasTurns);
    setComposerExpanded(!hasTurns);
    setHydrated(true);

    // ---- 後端還原：以伺服器單一 JSON（.data/settings.json）為準，做到「下次打開馬上復原」----
    // localStorage 先供即時上色，後端資料到來後再覆蓋為最新（含 API Key）。
    void fetchRemoteSettings().then((remote) => {
      if (remote) {
        if (remote.apiKeys) {
          setApiKeys(remote.apiKeys);
          saveApiKeys(remote.apiKeys);
        }
        if (remote.skills) {
          setSkills(remote.skills);
          saveSkills(remote.skills);
        }
        if (remote.orchestrator) {
          setOrchestrator(remote.orchestrator);
          saveOrchestrator(remote.orchestrator);
        }
        if (remote.sfxSettings) {
          setSfxSettingsState(remote.sfxSettings);
          applySfxSettings(remote.sfxSettings);
          saveSfxSettings(remote.sfxSettings);
        }
        if (remote.bgmSettings) {
          setBgmSettingsState(remote.bgmSettings);
          // 不自動播放：先套用設定；若上次為開啟，等首次使用者手勢再啟動
          applyBgmSettings({ ...remote.bgmSettings, enabled: false });
          if (remote.bgmSettings.enabled) bgmPendingStartRef.current = remote.bgmSettings;
          saveBgmSettings(remote.bgmSettings);
        }
        if (remote.colorMode) {
          setColorMode(remote.colorMode);
          saveColorMode(remote.colorMode);
        }
      }
      markRemoteReady();
      // 首次使用（後端尚無檔）或還原後，立即把目前狀態推到後端建立 / 更新 settings.json
      scheduleSettingsSync();
    });
  }, []);

  // ---- 全域手勢解鎖 Web Audio（含：上次 BGM 為開啟時，於首次手勢啟動）----
  useEffect(() => {
    const unlock = () => {
      unlockSfx();
      const pending = bgmPendingStartRef.current;
      if (pending) {
        bgmPendingStartRef.current = null;
        startBgm(bgmTrackRef.current, pending);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // ---- 卸載時停止 BGM 排程器 ----
  useEffect(
    () => () => {
      stopBgm();
    },
    [],
  );

  // ---- 黑 / 白主題同步到 <html data-mode> ----
  useEffect(() => {
    document.documentElement.dataset.mode = colorMode;
  }, [colorMode]);

  // 輸入框隨內容長高，但最多三行，避免送出區忽高忽低
  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    if (!input) {
      el.style.height = '36px';
      return;
    }
    el.style.height = '0px';
    el.style.height = `${Math.max(36, Math.min(el.scrollHeight, 96))}px`;
  }, [input, hydrated]);

  // ---- 持久化 ----
  useEffect(() => {
    if (hydrated) saveApiKeys(apiKeys);
  }, [apiKeys, hydrated]);
  useEffect(() => {
    if (hydrated) saveSkills(skills);
  }, [skills, hydrated]);
  useEffect(() => {
    if (hydrated) saveOrchestrator(orchestrator);
  }, [orchestrator, hydrated]);
  useEffect(() => {
    if (!hydrated) return;
    saveSfxSettings(sfxSettings);
    applySfxSettings(sfxSettings);
  }, [sfxSettings, hydrated]);
  // 對話資料較大且串流時高頻更新：debounce 400ms，避免每個 token 就整包寫入 localStorage
  //（這是長對話下初始化與串流卡頓的主要來源）
  const sessionsSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    if (sessionsSaveTimer.current) clearTimeout(sessionsSaveTimer.current);
    sessionsSaveTimer.current = setTimeout(() => saveSessions(sessions), 400);
    return () => {
      if (sessionsSaveTimer.current) clearTimeout(sessionsSaveTimer.current);
    };
  }, [sessions, hydrated]);
  useEffect(() => {
    if (hydrated) saveActiveSessionId(activeSessionId);
  }, [activeSessionId, hydrated]);
  useEffect(
    () => () => {
      if (collapseTimer.current) clearTimeout(collapseTimer.current);
    },
    [],
  );

  // ---- 選取狀態清掃：Skill 被刪除或停用時移出選取 ----
  useEffect(() => {
    setSelectedSkillIds((prev) => prev.filter((id) => skills.some((s) => s.id === id && s.enabled)));
  }, [skills]);

  // ---- API Key 分頁即為連線設定：目前 Provider 沒金鑰時自動切到有金鑰的 Provider ----
  useEffect(() => {
    if (!hydrated) return;
    const runtime = resolveRuntimeOrchestrator(orchestrator, apiKeys);
    if (runtime !== orchestrator) setOrchestrator(runtime);
  }, [apiKeys, orchestrator, hydrated]);

  // ---- 舊版只有 orchestrator.model：補寫回目前 Provider 的「預設模型」欄位 ----
  useEffect(() => {
    if (!hydrated) return;
    const model = orchestrator.model.trim();
    if (!model) return;
    setApiKeys((prev) => {
      const active = prev.find((k) => k.provider === orchestrator.provider && k.apiKey.trim());
      if (!active || active.defaultModel.trim()) return prev;
      return prev.map((k) => (k.provider === active.provider ? { ...k, defaultModel: model } : k));
    });
  }, [hydrated, orchestrator.model, orchestrator.provider]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  const enabledSkills = skills.filter((s) => s.enabled);
  const chosenSkills = enabledSkills.filter((s) => selectedSkillIds.includes(s.id));
  // 所有 Agent 共用同一組連線；以 API Key 分頁的設定為準（含自動選擇有金鑰的 Provider）
  const runtimeOrchestrator = resolveRuntimeOrchestrator(orchestrator, apiKeys);
  const missingKeyProviders = [runtimeOrchestrator.provider].filter(
    (p) => !apiKeys.some((k) => k.provider === p && k.apiKey.trim().length > 0),
  );
  const canSubmit = !isRunning && input.trim().length > 0 && chosenSkills.length > 0 && missingKeyProviders.length === 0;

  const skillColorOf = useCallback(
    (skillId: string) => skills.find((s) => s.id === skillId)?.color ?? '#71717a',
    [skills],
  );

  // ---- BGM 自動選曲與推進檔位：待機 desk → 研究員 research → 平行分析 debate (LV.1–3) → 主持人 summary ----
  const latestTurn = activeSession?.turns[activeSession.turns.length - 1];

  const sortedSessions = useMemo(
    () => [...sessions].sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions],
  );

  const streamSignature = useMemo(() => {
    if (!latestTurn) return 0;
    const researchLen =
      (latestTurn.research?.content.length ?? 0) + (latestTurn.research?.thinking?.length ?? 0);
    const subLen = latestTurn.subagentOutputs.reduce(
      (sum, o) => sum + o.content.length + (o.thinking?.length ?? 0),
      0,
    );
    const hostLen =
      latestTurn.orchestratorContent.length + (latestTurn.orchestratorThinking?.length ?? 0);
    return researchLen + subLen + hostLen;
  }, [latestTurn]);

  const {
    scrollContainerRef,
    showJumpToLatest,
    hasUnreadBelow,
    onScroll: handleFeedScroll,
    onWheel: handleFeedWheel,
    onTouchStart: handleFeedTouchStart,
    jumpToLatest,
    pinTurnToTop,
  } = useChatScroll({
    activeSessionId,
    turnCount: activeSession?.turns.length ?? 0,
    latestTurnId: latestTurn?.id ?? null,
    isRunning,
    streamSignature,
    hydrated,
  });

  const hasAnySubagentActivity = Boolean(
    latestTurn?.subagentOutputs.some((o) => o.status === 'running' || o.status === 'done'),
  );
  const autoTrack: BgmTrackId = !isRunning
    ? 'desk'
    : latestTurn?.orchestratorStatus === 'running'
      ? 'summary'
      : latestTurn?.research?.status === 'running' && !hasAnySubagentActivity
        ? 'research'
        : 'debate';
  const effectiveBgmTrack: BgmTrackId = bgmSettings.trackMode === 'auto' ? autoTrack : bgmSettings.trackMode;
  bgmTrackRef.current = effectiveBgmTrack;

  const bgmIntensity: BgmIntensity = useMemo(() => {
    if (!isRunning || !latestTurn) return 1;
    if (latestTurn.orchestratorStatus === 'running') {
      return latestTurn.orchestratorContent.length > 240 ? 3 : 2;
    }
    const outputs = latestTurn.subagentOutputs;
    const total = outputs.length;
    if (total === 0) return 1;
    const finished = outputs.filter((o) => o.status === 'done' || o.status === 'error').length;
    const ratio = finished / total;
    const streamingChars = outputs.reduce((acc, o) => acc + o.content.length, 0);
    if (
      ratio >= 0.7 ||
      (ratio >= 0.45 && streamingChars > 1800) ||
      (total === 1 && streamingChars > 1100)
    ) {
      return 3;
    }
    if (ratio >= 0.3 || streamingChars > 450) {
      return 2;
    }
    return 1;
  }, [isRunning, latestTurn]);

  useEffect(() => {
    setBgmTrack(effectiveBgmTrack);
  }, [effectiveBgmTrack]);

  useEffect(() => {
    setBgmIntensity(bgmIntensity);
  }, [bgmIntensity]);

  const skillSummaryOf = useCallback(
    (skillId: string) => skills.find((s) => s.id === skillId)?.roleSummary ?? '',
    [skills],
  );

  const openSettings = useCallback((tab: SettingsTab = 'keys') => {
    unlockSfx();
    playSfx('settings_open');
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const handleSelectSession = useCallback(
    (id: string) => {
      if (isRunning) return;
      unlockSfx();
      playSfx('ui_click');
      setActiveSessionId(id);
      const target = sessions.find((s) => s.id === id);
      const hasTurns = (target?.turns.length ?? 0) > 0;
      setSidebarOpen(!hasTurns);
      setComposerExpanded(!hasTurns);
    },
    [isRunning, sessions],
  );

  const handleToggleMute = useCallback(() => {
    unlockSfx();
    setSfxSettingsState((prev) => {
      const next: SfxSettings = {
        muted: !prev.muted,
        volume: prev.muted && prev.volume <= 0 ? DEFAULT_SFX_SETTINGS.volume : prev.volume,
      };
      applySfxSettings(next);
      if (!next.muted) {
        playSfx('ui_click');
      }
      return next;
    });
  }, []);

  const handleVolumeChange = useCallback((volume: number) => {
    unlockSfx();
    const clamped = Math.min(1, Math.max(0, volume));
    setSfxSettingsState(() => {
      const next: SfxSettings = {
        muted: clamped <= 0,
        volume: clamped,
      };
      applySfxSettings(next);
      return next;
    });
  }, []);

  const handleToggleBgm = useCallback(() => {
    unlockSfx();
    playSfx('ui_click');
    const next: BgmSettings = { ...bgmSettings, enabled: !bgmSettings.enabled };
    saveBgmSettings(next);
    setBgmSettingsState(next);
    if (next.enabled) startBgm(effectiveBgmTrack, next);
    else stopBgm();
  }, [bgmSettings, effectiveBgmTrack]);

  const handleBgmVolumeChange = useCallback(
    (volume: number) => {
      const clamped = Math.min(1, Math.max(0, volume));
      const next: BgmSettings = { ...bgmSettings, volume: clamped };
      saveBgmSettings(next);
      setBgmSettingsState(next);
      applyBgmSettings(next);
      if (next.enabled) startBgm(effectiveBgmTrack, next);
    },
    [bgmSettings, effectiveBgmTrack],
  );

  const handleBgmTrackModeChange = useCallback(
    (trackMode: BgmTrackMode) => {
      unlockSfx();
      playSfx('ui_click');
      const next: BgmSettings = { ...bgmSettings, trackMode };
      saveBgmSettings(next);
      setBgmSettingsState(next);
      applyBgmSettings(next);
    },
    [bgmSettings],
  );

  const handleBgmCartridgeChange = useCallback(
    (cartridge: BgmCartridgeId) => {
      unlockSfx();
      playSfx('ui_click');
      const next: BgmSettings = { ...bgmSettings, cartridge };
      saveBgmSettings(next);
      setBgmSettingsState(next);
      setBgmCartridge(cartridge);
    },
    [bgmSettings],
  );

  const toggleSkill = useCallback((skillId: string) => {
    unlockSfx();
    setSelectedSkillIds((prev) => {
      const exists = prev.includes(skillId);
      playSfx(exists ? 'ui_toggle_off' : 'ui_toggle_on');
      return exists ? prev.filter((id) => id !== skillId) : [...prev, skillId];
    });
  }, []);

  const selectAllSkills = useCallback(() => {
    unlockSfx();
    playSfx('ui_toggle_on');
    setSelectedSkillIds(skills.filter((s) => s.enabled).map((s) => s.id));
  }, [skills]);

  const clearAllSkills = useCallback(() => {
    unlockSfx();
    playSfx('ui_toggle_off');
    setSelectedSkillIds([]);
  }, []);

  const toggleColorMode = useCallback(() => {
    unlockSfx();
    playSfx('ui_click');
    const next: ColorMode = colorMode === 'dark' ? 'light' : 'dark';
    saveColorMode(next);
    setColorMode(next);
  }, [colorMode]);

  const toggleSidebar = useCallback(() => {
    unlockSfx();
    playSfx('ui_click');
    setSidebarOpen((value) => !value);
  }, []);

  const expandComposer = useCallback(() => {
    unlockSfx();
    playSfx('ui_click');
    setComposerExpanded(true);
  }, []);

  const collapseComposer = useCallback(() => {
    unlockSfx();
    playSfx('ui_click');
    setComposerExpanded(false);
  }, []);

  // ---- 圖片附加 ----
  const addImages = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const room = MAX_ATTACHMENTS - pendingImages.length;
    if (room <= 0) {
      setUploadError(`一次最多 ${MAX_ATTACHMENTS} 張圖片。`);
      return;
    }
    const accepted: PendingImage[] = [];
    let rejected = '';
    for (const file of Array.from(files).slice(0, room)) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        rejected = '僅支援 PNG / JPEG / WebP / GIF 圖片。';
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        rejected = `圖片「${file.name}」超過 5 MB 上限。`;
        continue;
      }
      accepted.push({ file, previewUrl: URL.createObjectURL(file) });
    }
    if (accepted.length > 0) {
      unlockSfx();
      playSfx('ui_click');
    }
    setPendingImages((prev) => [...prev, ...accepted]);
    setUploadError(rejected || null);
  };

  const removeImage = (index: number) => {
    unlockSfx();
    playSfx('ui_toggle_off');
    const target = pendingImages[index];
    if (target) URL.revokeObjectURL(target.previewUrl);
    setPendingImages((prev) => prev.filter((_, i) => i !== index));
    setUploadError(null);
  };

  const uploadImages = async (): Promise<AttachmentMeta[]> => {
    if (pendingImages.length === 0) return [];
    const form = new FormData();
    for (const p of pendingImages) form.append('files', p.file);
    const res = await fetch('/api/uploads', { method: 'POST', body: form });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; attachments?: AttachmentMeta[]; error?: string }
      | null;
    if (!res.ok || !data?.ok || !data.attachments) {
      throw new Error(data?.error ?? `圖片上傳失敗（HTTP ${res.status}）`);
    }
    return data.attachments;
  };

  const patchTurn = useCallback((sessionId: string, turnId: string, fn: (turn: ChatTurn) => ChatTurn) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, turns: s.turns.map((t) => (t.id === turnId ? fn(t) : t)), updatedAt: Date.now() }
          : s,
      ),
    );
  }, []);

  interface PendingTurnDeltas {
    sessionId: string;
    turnId: string;
    researchDelta: string;
    researchThinking: string;
    subagentDelta: Record<string, string>;
    subagentThinking: Record<string, string>;
    orchestratorDelta: string;
    orchestratorThinking: string;
  }

  const pendingDeltasRef = useRef(new Map<string, PendingTurnDeltas>());
  const deltaRafRef = useRef<number | null>(null);

  const flushPendingDeltas = useCallback(() => {
    if (deltaRafRef.current !== null) {
      cancelAnimationFrame(deltaRafRef.current);
      deltaRafRef.current = null;
    }
    if (pendingDeltasRef.current.size === 0) return;
    const batches = Array.from(pendingDeltasRef.current.values());
    pendingDeltasRef.current.clear();

    setSessions((prev) =>
      prev.map((session) => {
        const matching = batches.filter((b) => b.sessionId === session.id);
        if (matching.length === 0) return session;
        const byTurn = new Map(matching.map((b) => [b.turnId, b]));
        return {
          ...session,
          turns: session.turns.map((turn) => {
            const batch = byTurn.get(turn.id);
            if (!batch) return turn;
            const nextResearch =
              batch.researchDelta || batch.researchThinking
                ? {
                    status: 'running' as const,
                    content: (turn.research?.content ?? '') + batch.researchDelta,
                    thinking:
                      batch.researchThinking
                        ? (turn.research?.thinking ?? '') + batch.researchThinking
                        : turn.research?.thinking,
                    errorMessage: turn.research?.errorMessage,
                  }
                : turn.research;
            const hasSubChanges =
              Object.keys(batch.subagentDelta).length > 0 ||
              Object.keys(batch.subagentThinking).length > 0;
            const nextSubagentOutputs = hasSubChanges
              ? turn.subagentOutputs.map((o) => {
                  const d = batch.subagentDelta[o.skillId] ?? '';
                  const th = batch.subagentThinking[o.skillId] ?? '';
                  if (!d && !th) return o;
                  return {
                    ...o,
                    status: d ? ('running' as const) : o.status,
                    content: d ? o.content + d : o.content,
                    thinking: th ? (o.thinking ?? '') + th : o.thinking,
                  };
                })
              : turn.subagentOutputs;
            return {
              ...turn,
              research: nextResearch,
              subagentOutputs: nextSubagentOutputs,
              orchestratorStatus: batch.orchestratorDelta ? 'running' : turn.orchestratorStatus,
              orchestratorContent: batch.orchestratorDelta
                ? turn.orchestratorContent + batch.orchestratorDelta
                : turn.orchestratorContent,
              orchestratorThinking: batch.orchestratorThinking
                ? (turn.orchestratorThinking ?? '') + batch.orchestratorThinking
                : turn.orchestratorThinking,
            };
          }),
          updatedAt: Date.now(),
        };
      }),
    );
  }, []);

  const queueDelta = useCallback(
    (sessionId: string, turnId: string, mutate: (entry: PendingTurnDeltas) => void) => {
      const key = `${sessionId}::${turnId}`;
      let entry = pendingDeltasRef.current.get(key);
      if (!entry) {
        entry = {
          sessionId,
          turnId,
          researchDelta: '',
          researchThinking: '',
          subagentDelta: {},
          subagentThinking: {},
          orchestratorDelta: '',
          orchestratorThinking: '',
        };
        pendingDeltasRef.current.set(key, entry);
      }
      mutate(entry);
      if (deltaRafRef.current === null) {
        deltaRafRef.current = requestAnimationFrame(() => {
          deltaRafRef.current = null;
          flushPendingDeltas();
        });
      }
    },
    [flushPendingDeltas],
  );

  useEffect(() => {
    return () => {
      if (deltaRafRef.current !== null) cancelAnimationFrame(deltaRafRef.current);
    };
  }, []);

  const applyRoundEvent = useCallback(
    (sessionId: string, turnId: string, event: RoundEvent) => {
      switch (event.type) {
        case 'research_start':
          playSfx('subagent_start', 'fixed-researcher');
          break;
        case 'research_delta':
          playSfx('subagent_blip', 'fixed-researcher');
          break;
        case 'research_thinking':
          playSfx('thinking_blip', 'fixed-researcher');
          break;
        case 'research_done':
          playSfx('subagent_done', 'fixed-researcher');
          break;
        case 'research_error':
          playSfx('subagent_error', 'fixed-researcher');
          break;
        case 'subagent_start':
          playSfx('subagent_start', event.skillId);
          break;
        case 'subagent_thinking':
          playSfx('thinking_blip', event.skillId);
          break;
        case 'subagent_delta':
          playSfx('subagent_blip', event.skillId);
          break;
        case 'subagent_done':
          playSfx('subagent_done', event.skillId);
          break;
        case 'subagent_error':
          playSfx('subagent_error', event.skillId);
          break;
        case 'orchestrator_start':
          playSfx('orchestrator_start');
          break;
        case 'orchestrator_thinking':
          playSfx('thinking_blip', 'orchestrator');
          break;
        case 'orchestrator_delta':
          playSfx('orchestrator_blip');
          break;
        case 'orchestrator_error':
          hadOrchestratorErrorRef.current = true;
          playSfx('round_abort');
          break;
        case 'round_done':
          if (!hadOrchestratorErrorRef.current) {
            playSfx('round_done');
            triggerBgmCadence();
          }
          break;
      }

      if (event.type === 'research_delta') {
        queueDelta(sessionId, turnId, (b) => {
          b.researchDelta += event.delta;
        });
        return;
      }
      if (event.type === 'research_thinking') {
        queueDelta(sessionId, turnId, (b) => {
          b.researchThinking += event.delta;
        });
        return;
      }
      if (event.type === 'subagent_delta') {
        queueDelta(sessionId, turnId, (b) => {
          b.subagentDelta[event.skillId] = (b.subagentDelta[event.skillId] ?? '') + event.delta;
        });
        return;
      }
      if (event.type === 'subagent_thinking') {
        queueDelta(sessionId, turnId, (b) => {
          b.subagentThinking[event.skillId] =
            (b.subagentThinking[event.skillId] ?? '') + event.delta;
        });
        return;
      }
      if (event.type === 'orchestrator_delta') {
        queueDelta(sessionId, turnId, (b) => {
          b.orchestratorDelta += event.delta;
        });
        return;
      }
      if (event.type === 'orchestrator_thinking') {
        queueDelta(sessionId, turnId, (b) => {
          b.orchestratorThinking += event.delta;
        });
        return;
      }

      flushPendingDeltas();
      patchTurn(sessionId, turnId, (turn) => {
        switch (event.type) {
          case 'research_start':
            return {
              ...turn,
              research: { status: 'running', content: '', thinking: undefined, errorMessage: event.reason },
            };
          case 'research_done':
            return {
              ...turn,
              research: {
                status: 'done',
                content: event.content,
                thinking: turn.research?.thinking,
                errorMessage: undefined,
                durationMs: event.durationMs,
                toolStats: event.toolStats,
              },
            };
          case 'research_error':
            return {
              ...turn,
              research: {
                status: 'error',
                content: turn.research?.content ?? '',
                thinking: turn.research?.thinking,
                errorMessage: event.errorMessage,
                durationMs: event.durationMs,
                toolStats: event.toolStats,
              },
            };
          case 'research_skipped':
            return {
              ...turn,
              research: {
                status: 'skipped',
                content: '',
                errorMessage: event.reason,
              },
            };
          case 'subagent_start':
            return {
              ...turn,
              subagentOutputs: turn.subagentOutputs.map((o) =>
                o.skillId === event.skillId ? { ...o, status: 'running' } : o,
              ),
            };
          case 'subagent_done':
            return {
              ...turn,
              subagentOutputs: turn.subagentOutputs.map((o) =>
                o.skillId === event.skillId
                  ? { ...o, status: 'done', content: event.content, durationMs: event.durationMs, toolStats: event.toolStats }
                  : o,
              ),
            };
          case 'subagent_error':
            return {
              ...turn,
              subagentOutputs: turn.subagentOutputs.map((o) =>
                o.skillId === event.skillId
                  ? { ...o, status: 'error', errorMessage: event.errorMessage, durationMs: event.durationMs }
                  : o,
              ),
            };
          case 'orchestrator_start':
            return { ...turn, orchestratorStatus: 'running' };
          case 'orchestrator_error':
            return { ...turn, orchestratorStatus: 'error', orchestratorError: event.errorMessage };
          case 'round_done':
            return { ...turn, orchestratorStatus: turn.orchestratorStatus === 'running' ? 'done' : turn.orchestratorStatus };
          default:
            return turn;
        }
      });
    },
    [flushPendingDeltas, patchTurn, queueDelta],
  );

  const markInterrupted = (sessionId: string, turnId: string) => {
    patchTurn(sessionId, turnId, (turn) => ({
      ...turn,
      subagentOutputs: turn.subagentOutputs.map((o) =>
        o.status === 'pending' || o.status === 'running' ? { ...o, status: 'error', errorMessage: '已由使用者中斷。' } : o,
      ),
      orchestratorStatus: turn.orchestratorStatus === 'done' ? 'done' : 'error',
      orchestratorError: turn.orchestratorStatus === 'done' ? undefined : '已由使用者中斷。',
    }));
  };

  const setTurnError = (sessionId: string, turnId: string, message: string) => {
    patchTurn(sessionId, turnId, (turn) => ({
      ...turn,
      subagentOutputs: turn.subagentOutputs.map((o) =>
        o.status === 'pending' || o.status === 'running'
          ? { ...o, status: 'error', errorMessage: message }
          : o,
      ),
      orchestratorStatus: 'error',
      orchestratorError: message,
    }));
  };

  const resetTurnForReconnect = useCallback(
    (sessionId: string, turnId: string) => {
      patchTurn(sessionId, turnId, (turn) => ({
        ...turn,
        research: { status: 'running', content: '' },
        subagentOutputs: turn.subagentOutputs.map((o) => ({
          ...o,
          status: 'pending',
          content: '',
          thinking: undefined,
          errorMessage: undefined,
          durationMs: undefined,
          toolStats: undefined,
        })),
        orchestratorContent: '',
        orchestratorThinking: undefined,
        orchestratorStatus: 'idle',
        orchestratorError: undefined,
      }));
    },
    [patchTurn],
  );

  const resetSubagentOutput = useCallback(
    (sessionId: string, turnId: string, skillId: string) => {
      patchTurn(sessionId, turnId, (turn) => ({
        ...turn,
        subagentOutputs: turn.subagentOutputs.map((o) =>
          o.skillId === skillId
            ? {
                ...o,
                status: 'running',
                content: '',
                thinking: undefined,
                errorMessage: undefined,
                durationMs: undefined,
          toolStats: undefined,
              }
            : o,
        ),
      }));
    },
    [patchTurn],
  );

  const resetHostOutput = useCallback(
    (sessionId: string, turnId: string) => {
      patchTurn(sessionId, turnId, (turn) => ({
        ...turn,
        orchestratorContent: '',
        orchestratorThinking: undefined,
        orchestratorStatus: 'running',
        orchestratorError: undefined,
      }));
    },
    [patchTurn],
  );

  const markSubagentError = useCallback(
    (sessionId: string, turnId: string, skillId: string, message: string) => {
      patchTurn(sessionId, turnId, (turn) => ({
        ...turn,
        subagentOutputs: turn.subagentOutputs.map((o) =>
          o.skillId === skillId
            ? { ...o, status: 'error', errorMessage: message, durationMs: undefined }
            : o,
        ),
      }));
    },
    [patchTurn],
  );

  const handleSubmit = async () => {
    if (!canSubmit || !activeSession) return;
    const sessionId = activeSession.id;
    const userMessage = input.trim();

    // 先上傳圖片（失敗則停在輸入區顯示錯誤，不建立 turn）
    let attachments: AttachmentMeta[] = [];
    if (pendingImages.length > 0) {
      try {
        attachments = await uploadImages();
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : '圖片上傳失敗');
        return;
      }
      for (const p of pendingImages) URL.revokeObjectURL(p.previewUrl);
      setPendingImages([]);
      setUploadError(null);
    }

    // 歷史：user / orchestrator 共用，各角色舊回覆以 skillId 標記；圖片不回送
    const history = buildHistoryForTurn(activeSession, activeSession.turns.length);

    const turnId = crypto.randomUUID();
    const turn: ChatTurn = {
      id: turnId,
      userMessage,
      selectedSkillIds: selectedSkillIds,
      attachments,
      research: { status: 'running', content: '' },
      subagentOutputs: chosenSkills.map((s) => ({ skillId: s.id, skillName: s.name, status: 'pending', content: '' })),
      orchestratorContent: '',
      orchestratorStatus: 'idle',
      createdAt: Date.now(),
    };
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              title: s.turns.length === 0 ? userMessage.slice(0, 20) : s.title,
              turns: [...s.turns, turn],
              updatedAt: Date.now(),
            }
          : s,
      ),
    );
    pinTurnToTop(turnId);
    setInput('');
    setIsRunning(true);
    setRetryState(null);
    setReconnectAttempt(null);
    hadOrchestratorErrorRef.current = false;
    unlockSfx();
    playSfx('mission_launch');
    // 漸進收合：先收鍵盤區，再把側欄讓給對話舞台
    setComposerExpanded(false);
    if (collapseTimer.current) clearTimeout(collapseTimer.current);
    collapseTimer.current = setTimeout(() => setSidebarOpen(false), 120);
    const controller = new AbortController();
    abortRef.current = controller;
    const payload = {
      userMessage,
      history,
      attachments,
      webEnabled,
      skills: chosenSkills,
      orchestrator: runtimeOrchestrator,
      apiKeys,
    };

    try {
      for (let attempt = 0; attempt <= MAX_AUTO_RECONNECT; attempt += 1) {
        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        if (attempt > 0) {
          setReconnectAttempt(attempt);
          resetTurnForReconnect(sessionId, turnId);
          hadOrchestratorErrorRef.current = false;
          await wait(attempt === 1 ? 800 : 1600);
          if (controller.signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
        }

        try {
          const res = await fetch('/api/chat/round', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          if (!res.ok) {
            const data = (await res.json().catch(() => null)) as { error?: string } | null;
            const error = new Error(data?.error ?? `HTTP ${res.status}`) as RetryableError;
            error.retryable = res.status >= 500 || res.status === 408;
            throw error;
          }

          let sawRoundDone = false;
          await readSseStream(res, (event) => {
            if (event.type === 'round_done') sawRoundDone = true;
            applyRoundEvent(sessionId, turnId, event);
          });
          if (!sawRoundDone) {
            const error = new Error('連線中斷：未收到本輪完成訊號。') as RetryableError;
            error.retryable = true;
            throw error;
          }
          break;
        } catch (err) {
          if (controller.signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          const retryable = (err as RetryableError).retryable !== false;
          if (attempt < MAX_AUTO_RECONNECT && retryable) continue;
          throw err;
        }
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        markInterrupted(sessionId, turnId);
      } else {
        playSfx('round_abort');
        setTurnError(sessionId, turnId, err instanceof Error ? err.message : String(err));
      }
    } finally {
      flushPendingDeltas();
      setIsRunning(false);
      setReconnectAttempt(null);
      abortRef.current = null;
    }
  };

  /** 單一角色重新送出：沿用同一輪提問、歷史與圖片，只重跑指定 Subagent。 */
  const handleRetrySubagent = useCallback(
    async (turnId: string, skillId: string) => {
      if (isRunning) return;
      const session = sessionsRef.current.find((s) => s.id === activeSessionIdRef.current);
      if (!session) return;
      const turnIndex = session.turns.findIndex((t) => t.id === turnId);
      const turn = session.turns[turnIndex];
      const skill = skillsRef.current.find((s) => s.id === skillId);
      if (!turn || !skill) return;

      const history = buildHistoryForTurn(session, turnIndex);
      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);
      setRetryState({ turnId, target: skillId });
      setReconnectAttempt(null);
      hadOrchestratorErrorRef.current = false;

      try {
        for (let attempt = 0; attempt <= MAX_AUTO_RECONNECT; attempt += 1) {
          if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          if (attempt > 0) {
            setReconnectAttempt(attempt);
            await wait(attempt === 1 ? 800 : 1600);
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          }
          resetSubagentOutput(session.id, turnId, skillId);

          try {
            const res = await fetch('/api/chat/retry', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                target: { kind: 'subagent', skill },
                userMessage: turn.userMessage,
                history,
                attachments: turn.attachments,
                webEnabled: webEnabledRef.current,
                orchestrator: resolveRuntimeOrchestrator(orchestratorRef.current, apiKeysRef.current),
                apiKeys: apiKeysRef.current,
                research:
                  turn.research?.status === 'done' && turn.research.content.trim()
                    ? turn.research.content
                    : undefined,
              }),
              signal: controller.signal,
            });
            if (!res.ok) {
              const data = (await res.json().catch(() => null)) as { error?: string } | null;
              const error = new Error(data?.error ?? `HTTP ${res.status}`) as RetryableError;
              error.retryable = res.status >= 500 || res.status === 408;
              throw error;
            }

            let settled = false;
            await readSseStream(res, (event) => {
              if (event.type === 'subagent_done' || event.type === 'subagent_error') settled = true;
              applyRoundEvent(session.id, turnId, event);
            });
            if (!settled) {
              const error = new Error('連線中斷：未收到角色完成訊號。') as RetryableError;
              error.retryable = true;
              throw error;
            }
            break;
          } catch (err) {
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            const retryable = (err as RetryableError).retryable !== false;
            if (attempt < MAX_AUTO_RECONNECT && retryable) continue;
            throw err;
          }
        }
      } catch (err) {
        const message =
          controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')
            ? '已由使用者中斷。'
            : err instanceof Error
              ? err.message
              : String(err);
        if (!controller.signal.aborted) playSfx('subagent_error');
        markSubagentError(session.id, turnId, skillId, message);
      } finally {
        flushPendingDeltas();
        setIsRunning(false);
        setRetryState(null);
        setReconnectAttempt(null);
        abortRef.current = null;
      }
    },
    [applyRoundEvent, flushPendingDeltas, isRunning, markSubagentError, resetSubagentOutput],
  );

  /** 主持人重新彙整：以目前畫面上各角色內容重跑 Fan-in，不重跑 Subagents。 */
  const handleRetryHost = useCallback(
    async (turnId: string) => {
      if (isRunning) return;
      const session = sessionsRef.current.find((s) => s.id === activeSessionIdRef.current);
      if (!session) return;
      const turnIndex = session.turns.findIndex((t) => t.id === turnId);
      const turn = session.turns[turnIndex];
      if (!turn) return;
      const subagentResults = turn.subagentOutputs.map((output) => ({
        skillName: output.skillName,
        ok: output.status === 'done' && output.content.trim().length > 0,
        text: output.content,
        error: output.errorMessage ?? (output.status === 'error' ? '執行失敗' : undefined),
      }));
      if (!subagentResults.some((result) => result.ok || result.error)) return;

      const history = buildHistoryForTurn(session, turnIndex);
      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunning(true);
      setRetryState({ turnId, target: 'host' });
      setReconnectAttempt(null);
      hadOrchestratorErrorRef.current = false;

      try {
        for (let attempt = 0; attempt <= MAX_AUTO_RECONNECT; attempt += 1) {
          if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          if (attempt > 0) {
            setReconnectAttempt(attempt);
            await wait(attempt === 1 ? 800 : 1600);
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          }
          resetHostOutput(session.id, turnId);
          hadOrchestratorErrorRef.current = false;

          try {
            const res = await fetch('/api/chat/retry', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                target: { kind: 'orchestrator' },
                userMessage: turn.userMessage,
                history,
                attachments: [],
                webEnabled: webEnabledRef.current,
                orchestrator: resolveRuntimeOrchestrator(orchestratorRef.current, apiKeysRef.current),
                apiKeys: apiKeysRef.current,
                subagentResults,
                research:
                  turn.research?.status === 'done' && turn.research.content.trim()
                    ? turn.research.content
                    : undefined,
              }),
              signal: controller.signal,
            });
            if (!res.ok) {
              const data = (await res.json().catch(() => null)) as { error?: string } | null;
              const error = new Error(data?.error ?? `HTTP ${res.status}`) as RetryableError;
              error.retryable = res.status >= 500 || res.status === 408;
              throw error;
            }

            let sawRoundDone = false;
            await readSseStream(res, (event) => {
              if (event.type === 'round_done') sawRoundDone = true;
              applyRoundEvent(session.id, turnId, event);
            });
            if (!sawRoundDone) {
              const error = new Error('連線中斷：未收到主持人完成訊號。') as RetryableError;
              error.retryable = true;
              throw error;
            }
            break;
          } catch (err) {
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            const retryable = (err as RetryableError).retryable !== false;
            if (attempt < MAX_AUTO_RECONNECT && retryable) continue;
            throw err;
          }
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          patchTurn(session.id, turnId, (current) => ({
            ...current,
            orchestratorStatus: 'error',
            orchestratorError: '已由使用者中斷。',
          }));
        } else {
          playSfx('round_abort');
          patchTurn(session.id, turnId, (current) => ({
            ...current,
            orchestratorStatus: 'error',
            orchestratorError: err instanceof Error ? err.message : String(err),
          }));
        }
      } finally {
        flushPendingDeltas();
        setIsRunning(false);
        setRetryState(null);
        setReconnectAttempt(null);
        abortRef.current = null;
      }
    },
    [applyRoundEvent, flushPendingDeltas, isRunning, patchTurn, resetHostOutput],
  );

  const handleStop = () => {
    unlockSfx();
    playSfx('round_abort');
    abortRef.current?.abort();
  };

  const handleNewSession = () => {
    if (isRunning) return;
    unlockSfx();
    playSfx('ui_click');
    const session = newSession();
    setSessions((prev) => [...prev, session]);
    setActiveSessionId(session.id);
    setSidebarOpen(true);
    setComposerExpanded(true);
  };

  const handleDeleteSession = (sessionId: string) => {
    if (isRunning) return;
    unlockSfx();
    playSfx('ui_toggle_off');
    const next = sessions.filter((s) => s.id !== sessionId);
    if (next.length === 0) {
      const session = newSession();
      setSessions([session]);
      setActiveSessionId(session.id);
      setSidebarOpen(true);
      setComposerExpanded(true);
      return;
    }
    setSessions(next);
    if (sessionId === activeSessionId) {
      setActiveSessionId(next[0].id);
      const hasTurns = next[0].turns.length > 0;
      setSidebarOpen(!hasTurns);
      setComposerExpanded(!hasTurns);
    }
  };

  const handleUndoLastTurn = () => {
    if (isRunning || !activeSession || activeSession.turns.length === 0) return;
    const lastTurn = activeSession.turns[activeSession.turns.length - 1];
    unlockSfx();
    playSfx('ui_toggle_off');
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSession.id) return s;
        const nextTurns = s.turns.slice(0, -1);
        return {
          ...s,
          turns: nextTurns,
          title: nextTurns.length === 0 ? '新對話' : s.title,
          updatedAt: Date.now(),
        };
      }),
    );
    setInput(lastTurn.userMessage);
    const enabledIdSet = new Set(enabledSkills.map((s) => s.id));
    setSelectedSkillIds(lastTurn.selectedSkillIds.filter((id) => enabledIdSet.has(id)));
    const hasTurns = activeSession.turns.length > 1;
    setSidebarOpen(!hasTurns);
    setComposerExpanded(!hasTurns);
    requestAnimationFrame(() => composerInputRef.current?.focus());
  };

  if (!hydrated || !activeSession) {
    return (
      <main className="flex h-screen items-center justify-center bg-[var(--aw-bg-void)] text-sm text-[var(--aw-text-secondary)]">
        <div className="rpg-frame tabular-nums-mono px-4 py-2.5 text-xs font-semibold text-[var(--aw-accent-gold)]">
          載入分析終端…
        </div>
      </main>
    );
  }

  const keyReady = missingKeyProviders.length === 0;
  const isMuted = sfxSettings.muted || sfxSettings.volume <= 0;
  const canUndo = !isRunning && activeSession.turns.length > 0;
  const statusLabel =
    reconnectAttempt !== null
      ? `重連中 ${reconnectAttempt}/${MAX_AUTO_RECONNECT}`
      : retryState
        ? retryState.target === 'host'
          ? '重新彙整'
          : '角色重送'
        : isRunning
          ? '分析中'
          : '就緒';

  return (
    <main className="flex h-dvh overflow-hidden bg-[var(--aw-bg-void)] text-[var(--aw-text-primary)]">
      <div
        className={`shrink-0 overflow-hidden transition-[width,opacity] duration-250 ease-out ${
          sidebarOpen ? 'w-60 opacity-100' : 'pointer-events-none w-0 border-r-0 opacity-0'
        }`}
      >
        <Sidebar
          sessions={sortedSessions}
          activeId={activeSession.id}
          isRunning={isRunning}
          sfxSettings={sfxSettings}
          onToggleMute={handleToggleMute}
          onVolumeChange={handleVolumeChange}
          bgmSettings={bgmSettings}
          effectiveBgmTrack={effectiveBgmTrack}
          onToggleBgm={handleToggleBgm}
          onBgmVolumeChange={handleBgmVolumeChange}
          onBgmTrackModeChange={handleBgmTrackModeChange}
          onBgmCartridgeChange={handleBgmCartridgeChange}
          onSelect={handleSelectSession}
          onNew={handleNewSession}
          onDelete={handleDeleteSession}
          onOpenSettings={() => openSettings('keys')}
        />
      </div>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="bb-topbar flex flex-wrap items-center justify-between gap-3 px-5 py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarOpen ? '收合側欄' : '展開側欄'}
              title={sidebarOpen ? '收合側欄' : '展開側欄'}
              className="flex h-7 w-7 items-center justify-center text-[var(--aw-text-muted)] hover:text-[var(--aw-accent-gold)]"
            >
              {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
            <span className="tabular-nums-mono text-[11px] font-bold tracking-wider text-[var(--aw-accent-gold)]">
              QUORUM
            </span>
            <span className="h-3.5 w-px bg-[var(--aw-border-strong)]" aria-hidden="true" />
            <h1 className="max-w-[240px] truncate text-sm font-semibold text-[var(--aw-text-primary)]">
              {activeSession.title}
            </h1>
            <span
              className={`tabular-nums-mono border px-1.5 py-0.5 text-[10px] font-semibold ${
                reconnectAttempt !== null
                  ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/10 text-[var(--aw-accent-gold-hi)]'
                  : isRunning
                    ? 'border-[var(--aw-accent-sky)] bg-[var(--aw-accent-sky)]/10 text-[var(--aw-accent-sky)]'
                    : 'border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] text-[var(--aw-text-muted)]'
              }`}
              title={statusLabel}
            >
              {statusLabel}
            </span>
            {!sidebarOpen && (
              <>
                <button
                  type="button"
                  onClick={handleNewSession}
                  disabled={isRunning}
                  aria-label="新對話"
                  title="新對話"
                  className="flex h-7 w-7 items-center justify-center text-[var(--aw-text-muted)] hover:text-[var(--aw-accent-gold)] disabled:opacity-40"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openSettings('keys')}
                  aria-label="設定"
                  title="設定"
                  className="flex h-7 w-7 items-center justify-center text-[var(--aw-text-muted)] hover:text-[var(--aw-accent-gold)]"
                >
                  <SettingsIcon className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums-mono text-[11px] text-[var(--aw-text-muted)]">
              NET:{' '}
              <span className={webEnabled ? 'text-[var(--aw-accent-jade-text)]' : 'text-[var(--aw-text-muted)]'}>
                {webEnabled ? 'ON' : 'OFF'}
              </span>
            </span>
            <span className="tabular-nums-mono text-[11px] text-[var(--aw-text-muted)]">
              角色: {chosenSkills.length}/{enabledSkills.length}
            </span>
            <button
              type="button"
              onClick={() => openSettings('keys')}
              title="API 金鑰與模型設定"
              className="rpg-btn flex items-center gap-2 rounded-none bg-[var(--aw-bg-panel)] px-2.5 py-1 text-xs text-[var(--aw-text-secondary)] hover:border-[var(--aw-accent-gold)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)]"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-none ${
                  keyReady ? 'bg-[var(--aw-accent-jade)]' : 'bg-[var(--aw-accent-crimson)]'
                }`}
              />
              <span className="tabular-nums-mono max-w-[260px] truncate">
                {PROVIDER_LABELS[runtimeOrchestrator.provider]} · {runtimeOrchestrator.model || '未指定模型'}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleColorMode}
              aria-label="切換黑 / 白主題"
              title="黑 / 白主題切換"
              className="rpg-btn flex h-8 w-8 items-center justify-center rounded-none bg-[var(--aw-bg-panel)] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)]"
            >
              {colorMode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleToggleBgm}
              aria-label="切換 8-bit 背景音樂"
              title={bgmSettings.enabled ? '關閉 8-bit 背景音樂' : '開啟 8-bit 背景音樂'}
              className={`rpg-btn flex h-8 items-center gap-1 rounded-none px-2 text-[11px] font-semibold ${
                bgmSettings.enabled
                  ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/15 text-[var(--aw-accent-gold-hi)]'
                  : 'bg-[var(--aw-bg-panel)] text-[var(--aw-text-muted)] hover:text-[var(--aw-text-primary)]'
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              <span className="tabular-nums-mono">BGM</span>
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label="切換 8-bit 音效"
              title={isMuted ? '開啟 8-bit 音效' : '靜音 8-bit 音效'}
              className={`rpg-btn flex h-8 w-8 items-center justify-center rounded-none ${
                isMuted
                  ? 'bg-[var(--aw-bg-panel)] text-[var(--aw-text-muted)] hover:text-[var(--aw-text-primary)]'
                  : 'border-[var(--aw-accent-jade)] bg-[var(--aw-accent-jade)]/15 text-[var(--aw-accent-jade-text)]'
              }`}
            >
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <div className="relative min-h-0 flex-1">
          <div
            ref={scrollContainerRef}
            onScroll={handleFeedScroll}
            onWheel={handleFeedWheel}
            onTouchStart={handleFeedTouchStart}
            className="chat-scrollbar h-full overflow-y-auto overscroll-y-contain [overflow-anchor:none] px-3 py-6 sm:px-4"
          >
            <div className="mx-auto max-w-6xl space-y-6">
              {activeSession.turns.length === 0 && (
                <GuildBriefing
                  missingKeyCount={missingKeyProviders.length}
                  activeProviderLabel={PROVIDER_LABELS[runtimeOrchestrator.provider]}
                  activeModel={runtimeOrchestrator.model}
                  chosenCount={chosenSkills.length}
                  enabledCount={enabledSkills.length}
                  webEnabled={webEnabled}
                  onOpenSettings={openSettings}
                  onSelectAllSkills={selectAllSkills}
                  onSelectStarterPrompt={setInput}
                />
              )}
              {activeSession.turns.map((turn) => (
                <ChatTurnView
                  key={turn.id}
                  turn={turn}
                  skillColorOf={skillColorOf}
                  skillSummaryOf={skillSummaryOf}
                  onRetrySubagent={handleRetrySubagent}
                  onRetryHost={handleRetryHost}
                  retryingTarget={retryState?.turnId === turn.id ? retryState.target : null}
                  retryDisabled={isRunning}
                />
              ))}
            </div>
          </div>
          {showJumpToLatest && (
            <button
              type="button"
              onClick={() => {
                unlockSfx();
                playSfx('ui_click');
                jumpToLatest();
              }}
              className="rpg-btn absolute bottom-4 right-5 z-20 flex items-center gap-1.5 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-bg-elevated)]/95 px-3 py-1.5 text-xs font-semibold text-[var(--aw-accent-gold-hi)] shadow-lg backdrop-blur-xs hover:bg-[var(--aw-bg-hover)]"
            >
              {isRunning && hasUnreadBelow && (
                <span
                  className="h-2 w-2 rounded-none bg-[var(--aw-accent-sky)] rpg-led-pulse"
                  aria-hidden="true"
                />
              )}
              <span>{isRunning && hasUnreadBelow ? '有新內容・跳至最新' : '跳至最新'}</span>
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <ComposerBar
          input={input}
          onInputChange={setInput}
          composerInputRef={composerInputRef}
          isRunning={isRunning}
          canSubmit={canSubmit}
          missingKeyCount={missingKeyProviders.length}
          activeProviderLabel={PROVIDER_LABELS[runtimeOrchestrator.provider]}
          webEnabled={webEnabled}
          onToggleWeb={() => {
            unlockSfx();
            setWebEnabled((v) => {
              const next = !v;
              playSfx(next ? 'ui_toggle_on' : 'ui_toggle_off');
              return next;
            });
          }}
          composerExpanded={composerExpanded}
          onExpandComposer={expandComposer}
          onCollapseComposer={collapseComposer}
          enabledSkills={enabledSkills}
          selectedSkillIds={selectedSkillIds}
          chosenSkills={chosenSkills}
          onToggleSkill={toggleSkill}
          onSelectAllSkills={selectAllSkills}
          onClearAllSkills={clearAllSkills}
          pendingImages={pendingImages}
          maxAttachments={MAX_ATTACHMENTS}
          uploadError={uploadError}
          onAddImages={addImages}
          onRemoveImage={removeImage}
          reconnectAttempt={reconnectAttempt}
          maxAutoReconnect={MAX_AUTO_RECONNECT}
          canUndo={canUndo}
          lastTurnPreview={activeSession.turns[activeSession.turns.length - 1]?.userMessage}
          onUndoLastTurn={handleUndoLastTurn}
          onSubmit={() => void handleSubmit()}
          onStop={handleStop}
          onOpenSettings={openSettings}
        />
      </section>

      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        apiKeys={apiKeys}
        onApiKeysChange={setApiKeys}
        skills={skills}
        onSkillsChange={setSkills}
        orchestrator={orchestrator}
        onOrchestratorChange={setOrchestrator}
      />
    </main>
  );
}
