'use client';

import { memo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ChatTurn } from '@/types/chat';
import { DialogueStage } from '@/components/DialogueStage';
import { ResearchPanel } from '@/components/ResearchPanel';
import { playSfx, unlockSfx } from '@/lib/sfx';

interface Props {
  turn: ChatTurn;
  skillColorOf: (skillId: string) => string;
  skillSummaryOf: (skillId: string) => string;
  onRetrySubagent?: (turnId: string, skillId: string) => void;
  onRetryHost?: (turnId: string) => void;
  retryingTarget?: string | null;
  retryDisabled?: boolean;
}

// memo：串流更新時只重繪「正在變動的那一輪」，舊回合直接跳過（改善長對話的卡頓）
export const ChatTurnView = memo(function ChatTurnView({
  turn,
  skillColorOf,
  skillSummaryOf,
  onRetrySubagent,
  onRetryHost,
  retryingTarget,
  retryDisabled,
}: Props) {
  const [turnCollapsed, setTurnCollapsed] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const isLongPrompt = turn.userMessage.length > 160 || turn.userMessage.split('\n').length > 3;

  const totalAgents = turn.subagentOutputs.length;
  const settledAgents = turn.subagentOutputs.filter(
    (o) => o.status === 'done' || o.status === 'error',
  ).length;
  const runningAgents = turn.subagentOutputs.filter((o) => o.status === 'running').length;
  const fanOutDone = totalAgents > 0 && settledAgents === totalAgents;
  const fanOutActive = turn.orchestratorStatus === 'idle' && (runningAgents > 0 || !fanOutDone);
  const fanOutComplete = fanOutDone || turn.orchestratorStatus !== 'idle';

  const hostDone = turn.orchestratorStatus === 'done';
  const hostError = turn.orchestratorStatus === 'error';
  const hostLabel = hostDone
    ? '完成'
    : hostError
      ? '失敗'
      : turn.orchestratorStatus === 'running'
        ? '總結中'
        : '等待中';

  const research = turn.research;
  const researchRunning = research?.status === 'running';
  const researchDone = research?.status === 'done';
  const researchError = research?.status === 'error';
  const researchSkipped = research?.status === 'skipped';
  const researchLabel = researchDone
    ? '完成'
    : researchError
      ? '失敗'
      : researchRunning
        ? '聯網中'
        : researchSkipped
          ? '已跳過'
          : '未執行';

  const toggleCollapsed = () => {
    unlockSfx();
    playSfx('ui_click');
    setTurnCollapsed((value) => !value);
  };

  return (
    <div data-turn-id={turn.id}>
      {turnCollapsed ? (
        /* 收合後只留一列摘要：整個回合（含提問、流程、對話）都不再佔高度 */
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] px-3 py-2 text-[11px]">
          <span className="tabular-nums-mono shrink-0 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--aw-text-muted)]">
            已收合
          </span>
          <span className="min-w-0 flex-1 truncate text-[var(--aw-text-primary)]" title={turn.userMessage}>
            {turn.userMessage}
          </span>
          {turn.attachments.length > 0 && (
            <span className="tabular-nums-mono shrink-0 text-[var(--aw-text-muted)]">
              📎 {turn.attachments.length}
            </span>
          )}
          {research && (
            <span
              className={`tabular-nums-mono shrink-0 ${
                researchDone
                  ? 'text-[var(--aw-accent-jade-text)]'
                  : researchError
                    ? 'text-[var(--aw-accent-crimson-text)]'
                    : researchRunning
                      ? 'text-[var(--aw-accent-sky)]'
                      : 'text-[var(--aw-text-muted)]'
              }`}
            >
              研究 {researchLabel}
            </span>
          )}
          <span className="tabular-nums-mono shrink-0 text-[var(--aw-text-muted)]">
            角色 {settledAgents}/{totalAgents}
          </span>
          <span
            className={`tabular-nums-mono shrink-0 font-semibold ${
              hostDone
                ? 'text-[var(--aw-accent-jade-text)]'
                : hostError
                  ? 'text-[var(--aw-accent-crimson-text)]'
                  : turn.orchestratorStatus === 'running'
                    ? 'text-[var(--aw-accent-gold)]'
                    : 'text-[var(--aw-text-muted)]'
            }`}
          >
            主持人 {hostLabel}
          </span>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={false}
            className="rpg-btn flex shrink-0 items-center gap-0.5 rounded-none bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--aw-text-secondary)] hover:border-[var(--aw-accent-gold)] hover:text-[var(--aw-text-primary)]"
          >
            展開整輪 <ChevronDown className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div className="border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)]">
          {/* Full-Width Left-Aligned Turn Header Bar */}
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)] px-3.5 py-2.5">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <span className="tabular-nums-mono shrink-0 border border-[var(--aw-accent-sky)] bg-[var(--aw-accent-sky)]/10 px-1.5 py-0.5 text-[11px] font-bold text-[var(--aw-accent-sky)]">
                提問
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`whitespace-pre-wrap break-words text-sm font-semibold text-[var(--aw-text-primary)] ${
                    !promptExpanded && isLongPrompt ? 'line-clamp-3' : ''
                  }`}
                >
                  {turn.userMessage}
                </p>
                {isLongPrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockSfx();
                      playSfx('ui_click');
                      setPromptExpanded((v) => !v);
                    }}
                    className="tabular-nums-mono mt-1 text-[10px] text-[var(--aw-accent-gold)] hover:text-[var(--aw-accent-gold-hi)]"
                  >
                    {promptExpanded ? '收合提問 ▴' : '展開全文 ▾'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
              {research && (
                <span
                  className={`tabular-nums-mono font-semibold ${
                    researchRunning
                      ? 'text-[var(--aw-accent-sky)]'
                      : researchDone
                        ? 'text-[var(--aw-accent-jade-text)]'
                        : researchError
                          ? 'text-[var(--aw-accent-crimson-text)]'
                          : 'text-[var(--aw-text-muted)]'
                  }`}
                >
                  前置研究 {researchLabel}
                </span>
              )}

              <div className="flex items-center gap-1.5">
                <span
                  className={`tabular-nums-mono font-semibold ${
                    fanOutActive
                      ? 'text-[var(--aw-accent-sky)]'
                      : fanOutComplete
                        ? 'text-[var(--aw-accent-jade-text)]'
                        : 'text-[var(--aw-text-muted)]'
                  }`}
                >
                  角色 {settledAgents}/{totalAgents}
                </span>
                {turn.subagentOutputs.length > 0 && (
                  <span className="flex items-center gap-1" aria-label="各角色進度">
                    {turn.subagentOutputs.map((o) => {
                      if (o.status === 'error') {
                        return (
                          <span
                            key={o.skillId}
                            title={`${o.skillName}：失敗`}
                            className="h-2 w-2 rounded-none bg-[var(--aw-accent-crimson)]"
                          />
                        );
                      }
                      if (o.status === 'running') {
                        return (
                          <span
                            key={o.skillId}
                            title={`${o.skillName}：分析中`}
                            className="h-2 w-2 rounded-none rpg-led-pulse"
                            style={{ backgroundColor: skillColorOf(o.skillId) }}
                          />
                        );
                      }
                      return (
                        <span
                          key={o.skillId}
                          title={`${o.skillName}：${o.status === 'done' ? '完成' : '等待中'}`}
                          className="h-2 w-2 rounded-none"
                          style={{
                            backgroundColor: skillColorOf(o.skillId),
                            opacity: o.status === 'done' ? 1 : 0.3,
                          }}
                        />
                      );
                    })}
                  </span>
                )}
              </div>

              <span
                className={`tabular-nums-mono font-semibold ${
                  turn.orchestratorStatus === 'running'
                    ? 'text-[var(--aw-accent-gold)]'
                    : hostDone
                      ? 'text-[var(--aw-accent-jade-text)]'
                      : hostError
                        ? 'text-[var(--aw-accent-crimson-text)]'
                        : 'text-[var(--aw-text-muted)]'
                }`}
              >
                主持人 {hostLabel}
              </span>

              <button
                type="button"
                onClick={toggleCollapsed}
                aria-expanded
                title="收合整輪對話，節省畫面空間"
                className="rpg-btn flex shrink-0 items-center gap-0.5 rounded-none bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[10px] text-[var(--aw-text-secondary)] hover:border-[var(--aw-accent-gold)] hover:text-[var(--aw-text-primary)]"
              >
                收合整輪 <ChevronUp className="h-3 w-3" />
              </button>
            </div>
          </div>

          {turn.attachments.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] px-3.5 py-2">
              {turn.attachments.map((attachment) => (
                <a
                  key={attachment.id}
                  href={attachment.url}
                  target="_blank"
                  rel="noreferrer"
                  title={attachment.fileName}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={attachment.url}
                    alt={attachment.fileName}
                    className="h-20 rounded-none border border-[var(--aw-border-strong)] object-cover transition-opacity hover:opacity-80"
                  />
                </a>
              ))}
            </div>
          )}

          {research && (
            <div className="border-b border-[var(--aw-border-dim)]">
              <ResearchPanel research={research} />
            </div>
          )}

          <DialogueStage
            turn={turn}
            skillColorOf={skillColorOf}
            skillSummaryOf={skillSummaryOf}
            onRetrySubagent={onRetrySubagent}
            onRetryHost={onRetryHost}
            retryingTarget={retryingTarget}
            retryDisabled={retryDisabled}
          />
        </div>
      )}
    </div>
  );
});
