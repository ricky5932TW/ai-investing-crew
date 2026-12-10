'use client';

import { memo, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import type { ChatTurn, SubagentOutput } from '@/types/chat';
import { getSubagentMood, SubagentCard } from '@/components/SubagentCard';
import { AgentWebBadge } from '@/components/AgentWebBadge';
import { Markdown } from '@/components/Markdown';
import { PixelAvatar } from '@/components/PixelAvatar';
import type { AvatarMood } from '@/components/PixelAvatar';
import { ThinkingDrawer } from '@/components/ThinkingDrawer';
import { playSfx, unlockSfx } from '@/lib/sfx';

const HOST_ID = 'orchestrator';
const HOST_COLOR = '#ff9e00';
const HOST_RETRY_TARGET = 'host';

const MOOD_LABEL: Record<AvatarMood, string> = {
  idle: '等待中',
  thinking: '思考中',
  speaking: '分析中',
  done: '完成',
  error: '失敗',
};

const MOOD_TEXT: Record<AvatarMood, string> = {
  idle: 'text-[var(--aw-text-muted)]',
  thinking: 'text-[var(--aw-accent-gold)]',
  speaking: 'text-[var(--aw-accent-sky)]',
  done: 'text-[var(--aw-accent-jade-text)]',
  error: 'text-[var(--aw-accent-crimson-text)]',
};

function getHostMood(turn: ChatTurn): AvatarMood {
  if (turn.orchestratorStatus === 'error') return 'error';
  if (turn.orchestratorStatus === 'done') return 'done';
  if (turn.orchestratorStatus === 'running') {
    return turn.orchestratorContent.length > 0 ? 'speaking' : 'thinking';
  }
  return 'idle';
}

/** 將第一段 Markdown 轉成單行純文字重點預覽 */
function extractFirstParagraphPlain(content: string): string {
  const chunks = content
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);
  let firstChunk = chunks[0] ?? '';
  if (firstChunk && /^#{1,4}\s+/.test(firstChunk) && !firstChunk.includes('\n') && chunks[1]) {
    firstChunk = `${firstChunk} ${chunks[1]}`;
  }
  const plain = firstChunk
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[>*-]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  return plain.length > 130 ? `${plain.slice(0, 130)}…` : plain;
}

function getHighlight(output: SubagentOutput, roleSummary: string): string {
  if (output.status === 'error') return output.errorMessage ?? '執行失敗';
  const plain = extractFirstParagraphPlain(output.content);
  if (plain) return plain;
  if (output.status === 'running') return '正在整理重點…';
  if (output.status === 'pending') return '等待分析…';
  return roleSummary || '尚無分析內容';
}

function getHostHighlight(turn: ChatTurn): string {
  if (turn.orchestratorStatus === 'error') return turn.orchestratorError ?? '彙整失敗';
  const plain = extractFirstParagraphPlain(turn.orchestratorContent);
  if (plain) return plain;
  if (turn.orchestratorStatus === 'running') return '正在彙整各角色觀點…';
  return '等待各角色完成分析後彙整…';
}

interface Props {
  turn: ChatTurn;
  skillColorOf: (skillId: string) => string;
  skillSummaryOf: (skillId: string) => string;
  onRetrySubagent?: (turnId: string, skillId: string) => void;
  onRetryHost?: (turnId: string) => void;
  /** 本輪正在重送的目標（角色 id 或 'host'） */
  retryingTarget?: string | null;
  retryDisabled?: boolean;
}

export const DialogueStage = memo(function DialogueStage({
  turn,
  skillColorOf,
  skillSummaryOf,
  onRetrySubagent,
  onRetryHost,
  retryingTarget,
  retryDisabled,
}: Props) {
  const [manualFocusId, setManualFocusId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'stage' | 'grid'>('stage');

  const speakerIds = [HOST_ID, ...turn.subagentOutputs.map((output) => output.skillId)];

  // 不在平行角色間跳動；主持人開始輸出時自動切至主持人，手動點選則鎖定焦點
  const autoFocusId =
    turn.orchestratorStatus !== 'idle'
      ? HOST_ID
      : turn.subagentOutputs[0]?.skillId ?? HOST_ID;
  const focusedId = manualFocusId && speakerIds.includes(manualFocusId) ? manualFocusId : autoFocusId;
  const isHost = focusedId === HOST_ID;
  const focusedSub = isHost
    ? null
    : turn.subagentOutputs.find((output) => output.skillId === focusedId) ?? null;
  const hostMood = getHostMood(turn);
  const speakerMood: AvatarMood = isHost
    ? hostMood
    : focusedSub
      ? getSubagentMood(focusedSub)
      : 'idle';
  const speakerColor = isHost ? HOST_COLOR : skillColorOf(focusedId);

  const speechContent = isHost ? turn.orchestratorContent : focusedSub?.content ?? '';
  const speechError = isHost ? turn.orchestratorError : focusedSub?.errorMessage;
  const thinkingText = isHost ? turn.orchestratorThinking : focusedSub?.thinking;
  const speechStatus = isHost ? turn.orchestratorStatus : focusedSub?.status ?? 'pending';
  const speechRunning = speechStatus === 'running';
  const focusedSummary = isHost ? '' : skillSummaryOf(focusedId);

  const highlightsBySkillId = useMemo(() => {
    const map = new Map<string, string>();
    for (const output of turn.subagentOutputs) {
      map.set(output.skillId, getHighlight(output, skillSummaryOf(output.skillId)));
    }
    return map;
  }, [turn.subagentOutputs, skillSummaryOf]);

  const hostHighlight = useMemo(() => getHostHighlight(turn), [turn]);

  const selectSpeaker = (id: string) => {
    unlockSfx();
    playSfx('ui_click');
    setManualFocusId(id);
  };

  const toggleViewMode = () => {
    unlockSfx();
    playSfx('ui_click');
    setViewMode((value) => (value === 'stage' ? 'grid' : 'stage'));
  };

  const speakerName = isHost ? '主持人' : focusedSub?.skillName ?? '主持人';
  const canRetryHost = turn.subagentOutputs.some(
    (output) => output.status === 'done' || output.status === 'error',
  );

  const triggerRetryHost = () => {
    if (!onRetryHost) return;
    unlockSfx();
    playSfx('ui_click');
    onRetryHost(turn.id);
  };

  const triggerRetrySubagent = () => {
    if (!onRetrySubagent || isHost) return;
    unlockSfx();
    playSfx('ui_click');
    onRetrySubagent(turn.id, focusedId);
  };

  if (viewMode === 'grid') {
    return (
      <div className="space-y-3 p-3.5">
        <div className="bb-pane-head flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
          <span className="tabular-nums-mono text-[11px] font-bold tracking-wider text-[var(--aw-accent-gold)]">
            全部角色分析
          </span>
          <button
            type="button"
            onClick={toggleViewMode}
            className="rpg-btn rounded-none bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)]"
          >
            切回分頁閱讀
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {turn.subagentOutputs.map((output) => (
            <SubagentCard
              key={output.skillId}
              output={output}
              color={skillColorOf(output.skillId)}
              roleSummary={skillSummaryOf(output.skillId)}
              onRetry={
                onRetrySubagent ? () => onRetrySubagent(turn.id, output.skillId) : undefined
              }
              retrying={retryingTarget === output.skillId}
              retryDisabled={retryDisabled}
            />
          ))}
        </div>
        <div className="rpg-dialogue-box-amber p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="h-3.5 w-[3px] shrink-0 bg-[var(--aw-accent-gold)]" aria-hidden="true" />
            <span className="tabular-nums-mono text-xs font-bold text-[var(--aw-text-primary)]">
              主持人總結
            </span>
            <span className={`tabular-nums-mono text-[11px] font-semibold ${MOOD_TEXT[hostMood]}`}>
              {MOOD_LABEL[hostMood]}
            </span>
            {onRetryHost && (
              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={triggerRetryHost}
                  disabled={
                    retryDisabled ||
                    retryingTarget === HOST_RETRY_TARGET ||
                    turn.orchestratorStatus === 'running' ||
                    !canRetryHost
                  }
                  className="rpg-btn flex items-center gap-1 rounded-none bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)] disabled:opacity-40"
                >
                  {retryingTarget === HOST_RETRY_TARGET ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  重新彙整
                </button>
              </div>
            )}
          </div>
          <ThinkingDrawer
            thinking={turn.orchestratorThinking}
            isStreaming={turn.orchestratorStatus === 'running'}
            hasAnswerStarted={turn.orchestratorContent.length > 0}
            resetKey={`${turn.id}-grid-host`}
            label="推理過程"
            maxHeightClass="max-h-48"
          />
          {turn.orchestratorError ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border border-[var(--aw-accent-crimson)]/50 bg-[var(--aw-accent-crimson)]/10 px-2.5 py-2 text-xs text-[var(--aw-accent-crimson-text)]">
              <p className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="break-words">{turn.orchestratorError}</span>
              </p>
              {onRetryHost && canRetryHost && (
                <button
                  type="button"
                  onClick={triggerRetryHost}
                  disabled={retryDisabled || retryingTarget === HOST_RETRY_TARGET}
                  className="rpg-btn flex items-center gap-1 rounded-none border-[var(--aw-accent-crimson)]/60 bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] text-[var(--aw-accent-crimson-text)] hover:bg-[var(--aw-bg-hover)] disabled:opacity-40"
                >
                  <RefreshCw className="h-3 w-3" /> 重新彙整
                </button>
              )}
            </div>
          ) : turn.orchestratorContent ? (
            <div className="mt-2">
              <Markdown content={turn.orchestratorContent} />
              {turn.orchestratorStatus === 'running' && (
                <span className="rpg-cursor inline-block text-xs text-[var(--aw-accent-gold)]">▌</span>
              )}
            </div>
          ) : (
            <p className="mt-2 tabular-nums-mono text-xs text-[var(--aw-text-muted)]">
              等待各角色完成分析後彙整…
            </p>
          )}
        </div>
      </div>
    );
  }

  const coreTakeaway = !isHost ? highlightsBySkillId.get(focusedId) ?? '' : '';

  return (
    <div className="flex flex-col md:flex-row">
      {/* 左側角色目錄（md 以上 240px 垂直列表；md 以下為水平捲動分頁） */}
      <aside
        aria-label="角色目錄"
        className="chat-scrollbar flex w-full shrink-0 overflow-x-auto border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)]/40 md:w-[240px] md:flex-col md:overflow-x-visible md:border-b-0 md:border-r"
      >
        {/* 主持人總結置頂 */}
        <button
          type="button"
          onClick={() => selectSpeaker(HOST_ID)}
          aria-pressed={isHost}
          title={hostHighlight}
          className={`flex w-[200px] shrink-0 items-start gap-2.5 border-r border-[var(--aw-border-dim)] px-3 py-2.5 text-left transition-colors md:w-full md:shrink md:border-b md:border-r-0 ${
            isHost
              ? 'border-b-2 border-b-[var(--aw-accent-gold)] bg-[var(--aw-bg-panel)] md:border-b-[var(--aw-border-dim)] md:border-l-[3px] md:border-l-[var(--aw-accent-gold)]'
              : 'hover:bg-[var(--aw-bg-hover)]/50'
          }`}
        >
          <PixelAvatar seed={HOST_ID} color={HOST_COLOR} size={20} mood={hostMood} framed />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-1.5">
              <span className="truncate text-xs font-bold text-[var(--aw-text-primary)]">
                主持人總結
              </span>
              <span className={`tabular-nums-mono shrink-0 text-[10px] ${MOOD_TEXT[hostMood]}`}>
                {MOOD_LABEL[hostMood]}
              </span>
            </span>
            <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--aw-text-muted)]">
              {hostHighlight}
            </span>
          </span>
        </button>

        {/* 各參與分析角色 */}
        {turn.subagentOutputs.map((output) => {
          const mood = getSubagentMood(output);
          const active = focusedId === output.skillId;
          const highlight = highlightsBySkillId.get(output.skillId) ?? '';
          return (
            <button
              key={output.skillId}
              type="button"
              onClick={() => selectSpeaker(output.skillId)}
              aria-pressed={active}
              title={highlight || output.skillName}
              className={`flex w-[200px] shrink-0 items-start gap-2.5 border-r border-[var(--aw-border-dim)] px-3 py-2.5 text-left transition-colors md:w-full md:shrink md:border-b md:border-r-0 ${
                active
                  ? 'border-b-2 border-b-[var(--aw-accent-gold)] bg-[var(--aw-bg-panel)] md:border-b-[var(--aw-border-dim)] md:border-l-[3px] md:border-l-[var(--aw-accent-gold)]'
                  : 'hover:bg-[var(--aw-bg-hover)]/50'
              }`}
            >
              <PixelAvatar
                seed={output.skillId}
                color={skillColorOf(output.skillId)}
                size={20}
                mood={mood}
                framed
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-bold text-[var(--aw-text-primary)]">
                    {output.skillName}
                  </span>
                  <span className={`tabular-nums-mono shrink-0 text-[10px] ${MOOD_TEXT[mood]}`}>
                    {MOOD_LABEL[mood]}
                    {typeof output.durationMs === 'number'
                      ? ` · ${(output.durationMs / 1000).toFixed(1)}s`
                      : ''}
                  </span>
                </span>
                <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--aw-text-muted)]">
                  {highlight}
                </span>
              </span>
            </button>
          );
        })}
      </aside>

      {/* 右側 100% 全寬閱讀區 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 精簡單一閱讀標頭 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] px-3.5 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <PixelAvatar
              seed={isHost ? HOST_ID : focusedId}
              color={speakerColor}
              size={24}
              mood={speakerMood}
              framed
            />
            <span className="tabular-nums-mono truncate text-xs font-bold text-[var(--aw-text-primary)]">
              {isHost ? '主持人總結' : speakerName}
            </span>
            {(isHost || focusedSummary) && (
              <span className="max-w-[16rem] truncate text-[11px] text-[var(--aw-text-muted)]" title={isHost ? '主持人' : focusedSummary}>
                {isHost ? '主持人' : focusedSummary}
              </span>
            )}
            <span
              className={`tabular-nums-mono border border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold ${MOOD_TEXT[speakerMood]}`}
            >
              {MOOD_LABEL[speakerMood]}
              {!isHost && typeof focusedSub?.durationMs === 'number'
                ? ` · ${(focusedSub.durationMs / 1000).toFixed(1)}s`
                : ''}
            </span>
            {!isHost && focusedSub?.toolStats && <AgentWebBadge stats={focusedSub.toolStats} />}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={toggleViewMode}
              className="rpg-btn rounded-none bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)]"
            >
              全部展開比較
            </button>
            {isHost && onRetryHost && (
              <button
                type="button"
                onClick={triggerRetryHost}
                disabled={
                  retryDisabled ||
                  retryingTarget === HOST_RETRY_TARGET ||
                  turn.orchestratorStatus === 'running' ||
                  !canRetryHost
                }
                title="以目前各角色內容重新彙整"
                className="rpg-btn flex items-center gap-1 rounded-none bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)] disabled:opacity-40"
              >
                {retryingTarget === HOST_RETRY_TARGET ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                重新彙整
              </button>
            )}
            {!isHost && onRetrySubagent && (
              <button
                type="button"
                onClick={triggerRetrySubagent}
                disabled={retryDisabled || retryingTarget === focusedId}
                title="以相同提問與設定重新執行這位角色"
                className="rpg-btn flex items-center gap-1 rounded-none bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)] disabled:opacity-40"
              >
                {retryingTarget === focusedId ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                重新送出
              </button>
            )}
          </div>
        </div>

        {speechError && (
          <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 border border-[var(--aw-accent-crimson)]/50 bg-[var(--aw-accent-crimson)]/10 px-2.5 py-2 text-xs text-[var(--aw-accent-crimson-text)] sm:mx-5">
            <p className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="break-words">{speechError}</span>
            </p>
            {!isHost && onRetrySubagent && (
              <button
                type="button"
                onClick={triggerRetrySubagent}
                disabled={retryDisabled || retryingTarget === focusedId}
                className="rpg-btn flex items-center gap-1 rounded-none border-[var(--aw-accent-crimson)]/60 bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] text-[var(--aw-accent-crimson-text)] hover:bg-[var(--aw-bg-hover)] disabled:opacity-40"
              >
                <RefreshCw className="h-3 w-3" /> 重試此角色
              </button>
            )}
            {isHost && onRetryHost && canRetryHost && (
              <button
                type="button"
                onClick={triggerRetryHost}
                disabled={retryDisabled || retryingTarget === HOST_RETRY_TARGET}
                className="rpg-btn flex items-center gap-1 rounded-none border-[var(--aw-accent-crimson)]/60 bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] text-[var(--aw-accent-crimson-text)] hover:bg-[var(--aw-bg-hover)] disabled:opacity-40"
              >
                <RefreshCw className="h-3 w-3" /> 重新彙整
              </button>
            )}
          </div>
        )}

        <div className="px-4 pt-3 sm:px-5">
          <ThinkingDrawer
            thinking={thinkingText}
            isStreaming={speechRunning}
            hasAnswerStarted={speechContent.length > 0}
            resetKey={focusedId}
            label="推理過程"
            maxHeightClass="max-h-48"
          />
        </div>

        {/* 全寬內文閱讀區 */}
        <div className="px-4 py-4 sm:px-5 sm:py-5">
          {speechContent ? (
            <>
              {!isHost && coreTakeaway && speechContent.includes('\n') && (
                <div className="mb-3 border-l-[3px] border-[var(--aw-accent-gold)] bg-[var(--aw-bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--aw-text-primary)]">
                  <span className="text-[var(--aw-accent-gold)]">核心一句話：</span>
                  {coreTakeaway}
                </div>
              )}
              <Markdown content={speechContent} />
              {speechRunning && (
                <span className="rpg-cursor inline-block text-xs text-[var(--aw-accent-gold)]">
                  ▌
                </span>
              )}
            </>
          ) : speechRunning ? (
            <p className="flex items-center gap-2 text-xs text-[var(--aw-text-muted)]">
              <span className="rpg-cursor inline-block text-xs text-[var(--aw-accent-gold)]">▌</span>
              <span>{isHost ? '主持人正在整理各角色觀點…' : '正在生成分析內容…'}</span>
            </p>
          ) : !speechError && speechStatus !== 'error' ? (
            <p className="tabular-nums-mono text-xs text-[var(--aw-text-muted)]">
              {isHost ? '等待各角色完成分析後彙整…' : '等待分析開始…'}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
});
