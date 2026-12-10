'use client';

import { memo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Loader2, RefreshCw } from 'lucide-react';
import type { SubagentOutput } from '@/types/chat';
import { AgentWebBadge } from '@/components/AgentWebBadge';
import { Markdown } from '@/components/Markdown';
import { PixelAvatar } from '@/components/PixelAvatar';
import type { AvatarMood } from '@/components/PixelAvatar';
import { ThinkingDrawer } from '@/components/ThinkingDrawer';

const STATUS_META: Record<SubagentOutput['status'], { label: string; text: string; dotCls: string }> = {
  pending: {
    label: '等待中',
    text: 'text-[var(--aw-text-muted)]',
    dotCls: 'bg-[var(--aw-text-muted)] opacity-40',
  },
  running: {
    label: '分析中',
    text: 'text-[var(--aw-accent-sky)]',
    dotCls: 'bg-[var(--aw-accent-sky)] rpg-led-pulse',
  },
  done: {
    label: '完成',
    text: 'text-[var(--aw-accent-jade-text)]',
    dotCls: 'bg-[var(--aw-accent-jade)]',
  },
  error: {
    label: '失敗',
    text: 'text-[var(--aw-accent-crimson-text)]',
    dotCls: 'bg-[var(--aw-accent-crimson)]',
  },
};

export function getSubagentMood(output: SubagentOutput): AvatarMood {
  if (output.status === 'error') return 'error';
  if (output.status === 'done') return 'done';
  if (output.status === 'running') return output.content.length > 0 ? 'speaking' : 'thinking';
  return 'idle';
}

export const SubagentCard = memo(function SubagentCard({
  output,
  color,
  roleSummary,
  onRetry,
  retrying,
  retryDisabled,
}: {
  output: SubagentOutput;
  color: string;
  roleSummary?: string;
  onRetry?: () => void;
  retrying?: boolean;
  retryDisabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = STATUS_META[output.status];
  const hasBody = output.content.trim().length > 0;

  return (
    <div className="rpg-frame overflow-hidden">
      <div className="h-[3px] w-full" style={{ backgroundColor: color }} />
      <div className="p-3">
        <div className="flex w-full items-center gap-1.5">
          <button
            type="button"
            onClick={() => hasBody && setExpanded((v) => !v)}
            aria-expanded={hasBody ? expanded : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default"
            disabled={!hasBody}
          >
            <PixelAvatar seed={output.skillId} color={color} size={16} mood={getSubagentMood(output)} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--aw-text-primary)]">
              {output.skillName}
            </span>
            <span className={`h-2 w-2 shrink-0 rounded-none ${meta.dotCls}`} aria-hidden="true" />
            {output.status === 'running' && (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--aw-accent-sky)]" />
            )}
            {output.status === 'done' && (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--aw-accent-jade-text)]" />
            )}
            {output.status === 'error' && (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--aw-accent-crimson-text)]" />
            )}
            {typeof output.durationMs === 'number' && (
              <span className="tabular-nums-mono shrink-0 text-xs text-[var(--aw-text-muted)]">
                {(output.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            <span className={`shrink-0 text-xs font-medium ${meta.text}`}>{meta.label}</span>
            {hasBody &&
              (expanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--aw-text-muted)]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--aw-text-muted)]" />
              ))}
          </button>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={retrying || retryDisabled}
              title="以相同提問與設定重新送出這位角色"
              aria-label={`重新送出 ${output.skillName}`}
              className="flex h-6 w-6 shrink-0 items-center justify-center border border-transparent text-[var(--aw-text-muted)] hover:border-[var(--aw-accent-gold)] hover:text-[var(--aw-accent-gold)] disabled:opacity-40"
            >
              {retrying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
        {roleSummary && (
          <p
            className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-[var(--aw-text-muted)]"
            title={roleSummary}
          >
            {roleSummary}
          </p>
        )}
        {output.toolStats && <AgentWebBadge stats={output.toolStats} />}
        {output.errorMessage && (
          <div className="mt-2 space-y-1.5 rounded-none border border-[var(--aw-accent-crimson)]/40 bg-[var(--aw-accent-crimson)]/10 px-2.5 py-1.5 text-xs text-[var(--aw-accent-crimson-text)]">
            <p className="break-words">{output.errorMessage}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                disabled={retrying || retryDisabled}
                className="rpg-btn inline-flex items-center gap-1 rounded-none border-[var(--aw-accent-crimson)]/60 bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] font-medium text-[var(--aw-accent-crimson-text)] hover:bg-[var(--aw-bg-hover)] disabled:opacity-40"
              >
                {retrying ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                重新送出此角色
              </button>
            )}
          </div>
        )}
        {output.thinking && (
          <div className="mt-2">
            <ThinkingDrawer
              thinking={output.thinking}
              isStreaming={output.status === 'running'}
              hasAnswerStarted={hasBody}
              resetKey={output.skillId}
              label="推理過程"
              maxHeightClass="max-h-36"
              withSfx={false}
            />
          </div>
        )}
        {/* 執行中即時顯示串流內容（不需手動展開） */}
        {output.status === 'running' && hasBody && (
          <div className="chat-scrollbar mt-2 max-h-44 overflow-y-auto overscroll-contain [overflow-anchor:none] border-t-2 border-dashed border-[var(--aw-border-dim)] pt-2">
            <Markdown content={output.content} />
            <span className="rpg-cursor inline-block text-xs text-[var(--aw-accent-gold)]">▌</span>
          </div>
        )}
        {output.status === 'running' && !hasBody && !output.errorMessage && (
          <p className="mt-2 flex items-center gap-1.5 border-t border-dashed border-[var(--aw-border-dim)] pt-2 text-[11px] text-[var(--aw-text-muted)]">
            <span className="h-1.5 w-1.5 bg-[var(--aw-accent-sky)] rpg-led-pulse" aria-hidden="true" />
            正在等候模型回應…
          </p>
        )}
        {output.status === 'pending' && !hasBody && !output.errorMessage && (
          <p className="mt-2 border-t border-dashed border-[var(--aw-border-dim)] pt-2 text-[11px] text-[var(--aw-text-muted)]">
            等待分析開始…
          </p>
        )}
        {expanded && hasBody && output.status !== 'running' && (
          <div className="mt-2 border-t-2 border-dashed border-[var(--aw-border-dim)] pt-2">
            <Markdown content={output.content} />
          </div>
        )}
        {!expanded && hasBody && output.status !== 'running' && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="mt-2 flex w-full items-center justify-between border-t border-dashed border-[var(--aw-border-dim)] pt-1.5 text-left text-[11px] text-[var(--aw-text-muted)] hover:text-[var(--aw-accent-gold)]"
          >
            <span>點擊展開完整分析</span>
            <ChevronDown className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
});
