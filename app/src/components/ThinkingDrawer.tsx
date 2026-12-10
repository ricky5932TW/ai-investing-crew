'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSfx, unlockSfx } from '@/lib/sfx';

export interface ThinkingDrawerProps {
  thinking?: string;
  /** 目前這個角色是否仍在串流（running） */
  isStreaming: boolean;
  /** 正文是否已開始吐字（content.trim().length > 0） */
  hasAnswerStarted: boolean;
  /** 切換角色時傳入 focusedId，自動將展開狀態重置為預設收合 */
  resetKey?: string;
  /** 顯示標題，預設「推理過程」 */
  label?: string;
  /** 展開後內層 <pre> 最大高度 class，預設 max-h-36 */
  maxHeightClass?: string;
  /** 點擊時是否播放音效，預設 true */
  withSfx?: boolean;
}

function getLastThinkingLine(text: string): string {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const trimmed = lines[i].trim();
    if (trimmed.length > 0) {
      return trimmed.length > 90 ? `${trimmed.slice(0, 90)}…` : trimmed;
    }
  }
  return '';
}

export const ThinkingDrawer = memo(function ThinkingDrawer({
  thinking,
  isStreaming,
  hasAnswerStarted,
  resetKey,
  label = '推理過程',
  maxHeightClass = 'max-h-36',
  withSfx = true,
}: ThinkingDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  const preRef = useRef<HTMLPreElement | null>(null);
  const nearBottomRef = useRef(true);

  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    setIsOpen(false);
  }

  const isThinkingActive = isStreaming && !hasAnswerStarted;

  const tailPreview = useMemo(
    () => (thinking && !isOpen ? getLastThinkingLine(thinking) : ''),
    [thinking, isOpen],
  );

  const handlePreScroll = useCallback(() => {
    const node = preRef.current;
    if (!node) return;
    nearBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight <= 24;
  }, []);

  useEffect(() => {
    if (!isOpen || !isStreaming || !nearBottomRef.current) return;
    const rafId = requestAnimationFrame(() => {
      const node = preRef.current;
      if (node && nearBottomRef.current) {
        node.scrollTop = node.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [thinking, isOpen, isStreaming]);

  if (!thinking) return null;

  const toggleOpen = () => {
    if (withSfx) {
      unlockSfx();
      playSfx('ui_click');
    }
    const nextOpen = !isOpen;
    if (nextOpen) {
      nearBottomRef.current = true;
    }
    setIsOpen(nextOpen);
  };

  return (
    <div className="border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)]/70">
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={isOpen}
        className="flex min-h-[28px] w-full items-center gap-2 px-2.5 py-1 text-left text-[11px] hover:bg-[var(--aw-bg-hover)]/40"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-none ${
            isThinkingActive
              ? 'bg-[var(--aw-accent-gold)] rpg-led-pulse'
              : 'bg-[var(--aw-accent-gold)]/55'
          }`}
          aria-hidden="true"
        />
        <span className="tabular-nums-mono shrink-0 font-semibold text-[var(--aw-accent-gold)]/95">
          {label}
        </span>
        <span className="tabular-nums-mono shrink-0 text-[10px] text-[var(--aw-text-muted)]">
          {thinking.length.toLocaleString()} 字
        </span>
        {!isOpen && tailPreview && (
          <span className="min-w-0 flex-1 truncate text-[10px] text-[var(--aw-text-muted)]">
            {tailPreview}
          </span>
        )}
        <span className="tabular-nums-mono ml-auto shrink-0 text-[10px] text-[var(--aw-accent-gold)]/90">
          {isOpen ? '▾ 收合' : '▸ 展開'}
        </span>
      </button>
      {isOpen && (
        <pre
          ref={preRef}
          onScroll={handlePreScroll}
          className={`chat-scrollbar ${maxHeightClass} overflow-y-auto overscroll-contain [overflow-anchor:none] whitespace-pre-wrap break-words border-t border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] p-2 text-[11px] leading-relaxed text-[var(--aw-text-secondary)] tabular-nums-mono`}
        >
          {thinking}
        </pre>
      )}
    </div>
  );
});
