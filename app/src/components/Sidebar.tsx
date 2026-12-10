'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Bot, MessageSquarePlus, Music, Settings, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { ChatSession } from '@/types/chat';
import type { BgmCartridgeId, BgmSettings, BgmTrackMode, SfxSettings } from '@/lib/storage';
import {
  BGM_CHANNELS,
  getBgmTelemetry,
  SERVER_BGM_TELEMETRY,
  subscribeBgmTelemetry,
  type BgmTrackId,
} from '@/lib/bgm';

interface Props {
  sessions: ChatSession[];
  activeId: string;
  isRunning?: boolean;
  sfxSettings: SfxSettings;
  onToggleMute: () => void;
  onVolumeChange: (volume: number) => void;
  bgmSettings: BgmSettings;
  effectiveBgmTrack: BgmTrackId;
  onToggleBgm: () => void;
  onBgmVolumeChange: (volume: number) => void;
  onBgmTrackModeChange: (trackMode: BgmTrackMode) => void;
  onBgmCartridgeChange: (cartridge: BgmCartridgeId) => void;
  onSelect: (sessionId: string) => void;
  onNew: () => void;
  onDelete: (sessionId: string) => void;
  onOpenSettings: () => void;
}

const BGM_TRACK_LABEL: Record<BgmTrackId, string> = {
  desk: '待機',
  research: '研究',
  debate: '分析',
  summary: '總結',
};

const BGM_MODE_CHIPS: Array<{ mode: BgmTrackMode; label: string }> = [
  { mode: 'auto', label: 'AUTO' },
  { mode: 'desk', label: '待機' },
  { mode: 'research', label: '研究' },
  { mode: 'debate', label: '分析' },
  { mode: 'summary', label: '總結' },
];

const BGM_CARTRIDGE_CHIPS: Array<{ id: BgmCartridgeId; label: string; hint: string }> = [
  { id: 'noon_hwy', label: "灣岸 '84", hint: 'City Pop × Synthwave × Cobra 銅管' },
  { id: 'wall_st', label: '華爾街', hint: 'Daft Punk 法式合成 × 金融冷調' },
  { id: 'ace_court', label: '詰問席', hint: '巴洛克雙聲部對位 × 50Hz 顫音' },
  { id: 'midnight_lofi', label: '深夜桌', hint: 'PC-98 爵士晶片 × 慵懶 Swing' },
];

const noopUnsubscribe = () => () => {};
const getIdleSnapshot = () => SERVER_BGM_TELEMETRY;

function BgmDeckMonitor({ enabled }: { enabled: boolean }) {
  const telemetry = useSyncExternalStore(
    enabled ? subscribeBgmTelemetry : noopUnsubscribe,
    enabled ? getBgmTelemetry : getIdleSnapshot,
    getIdleSnapshot,
  );
  if (!enabled) return null;

  const activeSet = new Set(telemetry.activeChannels);
  return (
    <div className="mt-2 border-t border-[var(--aw-border-dim)] pt-1.5">
      <div className="flex items-center justify-between gap-1">
        <span className="tabular-nums-mono text-[9px] font-semibold text-[var(--aw-accent-gold-hi)]">
          {BGM_TRACK_LABEL[telemetry.track]} · {telemetry.fillActive ? 'FILL' : `LV.${telemetry.intensity}`} ·{' '}
          {telemetry.section}
        </span>
        <div className="flex items-center gap-1" aria-hidden="true">
          {[0, 1, 2, 3].map((dot) => {
            const lit = telemetry.playing && telemetry.beat === dot;
            return (
              <span
                key={dot}
                className={`h-1.5 w-1.5 rounded-none ${
                  lit ? 'bg-[var(--aw-accent-gold)]' : 'bg-[var(--aw-border-dim)]'
                }`}
              />
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 grid grid-cols-8 gap-0.5">
        {BGM_CHANNELS.map((ch) => {
          const on = telemetry.playing && activeSet.has(ch);
          return (
            <span
              key={ch}
              className={`tabular-nums-mono border py-0.5 text-center text-[8px] leading-none ${
                on
                  ? 'border-[var(--aw-accent-sky)]/70 bg-[var(--aw-accent-sky)]/15 text-[var(--aw-accent-sky)]'
                  : 'border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] text-[var(--aw-text-muted)]/50'
              }`}
            >
              {ch}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function Sidebar({
  sessions,
  activeId,
  isRunning = false,
  sfxSettings,
  onToggleMute,
  onVolumeChange,
  bgmSettings,
  effectiveBgmTrack,
  onToggleBgm,
  onBgmVolumeChange,
  onBgmTrackModeChange,
  onBgmCartridgeChange,
  onSelect,
  onNew,
  onDelete,
  onOpenSettings,
}: Props) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const volumePct = Math.round(sfxSettings.volume * 100);
  const isMuted = sfxSettings.muted || volumePct === 0;
  const bgmVolumePct = Math.round(bgmSettings.volume * 100);
  const bgmOn = bgmSettings.enabled && bgmVolumePct > 0;

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => clearTimeout(timer);
  }, [confirmDeleteId]);

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)]">
      <div className="bb-pane-head flex items-center gap-2 border-l-[3px] border-l-[var(--aw-accent-gold)] px-4 py-3.5">
        <Bot className="h-5 w-5 text-[var(--aw-accent-gold)]" />
        <div className="min-w-0">
          <p className="tabular-nums-mono truncate text-sm font-bold tracking-wider text-[var(--aw-accent-gold-hi)]">
            Quorum
          </p>
          <p className="truncate text-[10px] text-[var(--aw-text-muted)]">多角色投研終端</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onNew}
        disabled={isRunning}
        className="rpg-btn mx-3 my-3 flex items-center justify-center gap-2 rounded-none bg-[var(--aw-bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--aw-text-primary)] hover:border-[var(--aw-accent-gold)] hover:bg-[var(--aw-bg-hover)] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <MessageSquarePlus className="h-4 w-4 text-[var(--aw-accent-gold)]" /> 新對話
      </button>
      <nav className="flex-1 space-y-1 overflow-y-auto px-2" aria-label="對話列表">
        {sessions.map((session) => {
          const isActive = session.id === activeId;
          const confirming = confirmDeleteId === session.id;
          return (
            <div
              key={session.id}
              className={`group flex items-center gap-1 rounded-none px-2 transition-colors ${
                isActive
                  ? 'border border-[var(--aw-accent-gold)]/60 bg-[var(--aw-bg-elevated)]'
                  : 'border border-transparent hover:bg-[var(--aw-bg-hover)]/60'
              }`}
            >
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  if (!isRunning) {
                    setConfirmDeleteId(null);
                    onSelect(session.id);
                  }
                }}
                className="flex min-w-0 flex-1 items-center justify-between gap-1.5 py-2 text-left text-xs text-[var(--aw-text-primary)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="truncate">{session.title}</span>
                {session.turns.length > 0 && !confirming && (
                  <span className="tabular-nums-mono shrink-0 text-[10px] text-[var(--aw-text-muted)]">
                    {session.turns.length}
                  </span>
                )}
              </button>
              {confirming ? (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    if (isRunning) return;
                    setConfirmDeleteId(null);
                    onDelete(session.id);
                  }}
                  aria-label="確認刪除對話"
                  className="shrink-0 border border-[var(--aw-accent-crimson)] bg-[var(--aw-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--aw-accent-crimson-text)] hover:bg-[var(--aw-accent-crimson)]/25"
                >
                  刪除?
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    if (isRunning) return;
                    if (session.turns.length === 0) {
                      onDelete(session.id);
                    } else {
                      setConfirmDeleteId(session.id);
                    }
                  }}
                  aria-label="刪除對話"
                  title={session.turns.length > 0 ? '點擊兩次以刪除對話' : '刪除空白對話'}
                  className="shrink-0 p-1 opacity-40 transition-opacity hover:text-[var(--aw-accent-crimson)] focus-visible:opacity-100 group-hover:opacity-100 disabled:pointer-events-none disabled:opacity-0"
                >
                  <Trash2 className="h-3.5 w-3.5 text-[var(--aw-text-muted)] hover:text-[var(--aw-accent-crimson)]" />
                </button>
              )}
            </div>
          );
        })}
      </nav>
      <div className="rpg-pixel-bar mx-3 mt-2 pt-3">
        <div className="rounded-none border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label="切換 8-bit 音效"
              title={isMuted ? '取消靜音' : '靜音'}
              className={`rpg-btn flex items-center gap-1.5 rounded-none px-1.5 py-0.5 text-[11px] font-semibold ${
                isMuted
                  ? 'bg-[var(--aw-bg-panel)] text-[var(--aw-text-muted)]'
                  : 'border-[var(--aw-accent-jade)] bg-[var(--aw-accent-jade)]/15 text-[var(--aw-accent-jade-text)]'
              }`}
            >
              {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span className="tabular-nums-mono">SFX 8-BIT</span>
            </button>
            <span className="tabular-nums-mono text-[11px] text-[var(--aw-text-secondary)]">
              {isMuted ? 'MUTE' : `${volumePct}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={volumePct}
            aria-label="8-bit 音效音量"
            onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
            className="mt-2 h-1.5 w-full cursor-pointer accent-[var(--aw-accent-gold)]"
          />
        </div>
        <div className="mt-2 rounded-none border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleBgm}
              aria-label="切換 8-bit 背景音樂"
              title={bgmOn ? '關閉 8-bit 背景音樂' : '開啟 8-bit 背景音樂'}
              className={`rpg-btn flex items-center gap-1.5 rounded-none px-1.5 py-0.5 text-[11px] font-semibold ${
                bgmOn
                  ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/15 text-[var(--aw-accent-gold-hi)]'
                  : 'bg-[var(--aw-bg-panel)] text-[var(--aw-text-muted)]'
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              <span className="tabular-nums-mono">BGM 8-BIT</span>
              <span className="tabular-nums-mono">{bgmOn ? 'ON' : 'OFF'}</span>
            </button>
            <span className="tabular-nums-mono text-[11px] text-[var(--aw-text-secondary)]">
              {bgmVolumePct}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={bgmVolumePct}
            aria-label="8-bit 背景音樂音量"
            onChange={(e) => onBgmVolumeChange(Number(e.target.value) / 100)}
            className="mt-2 h-1.5 w-full cursor-pointer accent-[var(--aw-accent-gold)]"
          />
          <div className="mt-2 grid grid-cols-2 gap-1">
            {BGM_CARTRIDGE_CHIPS.map((c) => {
              const active = bgmSettings.cartridge === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onBgmCartridgeChange(c.id)}
                  aria-pressed={active}
                  title={c.hint}
                  className={`rpg-btn rounded-none px-1 py-1 text-[10px] font-semibold ${
                    active
                      ? 'border-[var(--aw-accent-sky)] bg-[var(--aw-accent-sky)]/15 text-[var(--aw-accent-sky)]'
                      : 'bg-[var(--aw-bg-panel)] text-[var(--aw-text-muted)] hover:text-[var(--aw-text-primary)]'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 grid grid-cols-5 gap-1">
            {BGM_MODE_CHIPS.map((chip) => {
              const active = bgmSettings.trackMode === chip.mode;
              return (
                <button
                  key={chip.mode}
                  type="button"
                  onClick={() => onBgmTrackModeChange(chip.mode)}
                  aria-pressed={active}
                  title={chip.mode === 'auto' ? `自動選曲（目前：${BGM_TRACK_LABEL[effectiveBgmTrack]}）` : chip.label}
                  className={`rpg-btn rounded-none px-1 py-0.5 text-[10px] font-semibold ${
                    active
                      ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/15 text-[var(--aw-accent-gold-hi)]'
                      : 'bg-[var(--aw-bg-panel)] text-[var(--aw-text-muted)] hover:text-[var(--aw-text-primary)]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          {bgmSettings.trackMode === 'auto' && (
            <p className="tabular-nums-mono mt-1.5 text-[9px] text-[var(--aw-text-muted)]">
              AUTO → {BGM_TRACK_LABEL[effectiveBgmTrack]}
            </p>
          )}
          <BgmDeckMonitor enabled={bgmOn} />
        </div>
      </div>
      <button
        type="button"
        onClick={onOpenSettings}
        className="rpg-btn m-3 flex items-center justify-center gap-2 rounded-none bg-[var(--aw-bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--aw-text-primary)] hover:border-[var(--aw-accent-gold)] hover:bg-[var(--aw-bg-hover)]"
      >
        <Settings className="h-4 w-4 text-[var(--aw-accent-gold)]" /> 設定
      </button>
    </aside>
  );
}
