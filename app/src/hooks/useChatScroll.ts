'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject, WheelEvent } from 'react';

export type ScrollMode = 'pinned_prompt' | 'follow' | 'detached';

export interface UseChatScrollOptions {
  activeSessionId: string | null;
  turnCount: number;
  latestTurnId: string | null;
  isRunning: boolean;
  /** Triggers jump-to-latest / unread badge updates during streaming without forcing bottom-lock. */
  streamSignature: number;
  hydrated: boolean;
}

export interface UseChatScrollReturn {
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  scrollMode: ScrollMode;
  showJumpToLatest: boolean;
  hasUnreadBelow: boolean;
  onScroll: () => void;
  onWheel: (event: WheelEvent<HTMLDivElement>) => void;
  onTouchStart: () => void;
  jumpToLatest: () => void;
  pinTurnToTop: (turnId: string) => void;
}

const NEAR_BOTTOM_PX = 48;
const PROMPT_TOP_OFFSET_PX = 12;

function distanceFromBottom(el: HTMLElement): number {
  return Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
}

export function useChatScroll({
  activeSessionId,
  turnCount,
  latestTurnId,
  isRunning,
  streamSignature,
  hydrated,
}: UseChatScrollOptions): UseChatScrollReturn {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<ScrollMode>('follow');
  const isProgrammaticRef = useRef(false);
  const programmaticRafRef = useRef<number | null>(null);
  const followRafRef = useRef<number | null>(null);
  const prevSessionIdRef = useRef<string | null>(null);
  const prevTurnCountRef = useRef<number>(0);
  const pendingPinTurnIdRef = useRef<string | null>(null);
  const prevScrollTopRef = useRef<number>(0);
  const isRunningRef = useRef<boolean>(isRunning);

  useEffect(() => {
    isRunningRef.current = isRunning;
  }, [isRunning]);

  const [scrollMode, setScrollMode] = useState<ScrollMode>('follow');
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [hasUnreadBelow, setHasUnreadBelow] = useState(false);

  const setMode = useCallback((next: ScrollMode) => {
    if (modeRef.current === next) return;
    modeRef.current = next;
    setScrollMode(next);
  }, []);

  const cancelFollowRaf = useCallback(() => {
    if (followRafRef.current !== null) {
      cancelAnimationFrame(followRafRef.current);
      followRafRef.current = null;
    }
  }, []);

  const runProgrammaticScroll = useCallback((fn: (container: HTMLDivElement) => void) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    isProgrammaticRef.current = true;
    fn(container);
    prevScrollTopRef.current = container.scrollTop;
    if (programmaticRafRef.current !== null) {
      cancelAnimationFrame(programmaticRafRef.current);
    }
    programmaticRafRef.current = requestAnimationFrame(() => {
      programmaticRafRef.current = null;
      isProgrammaticRef.current = false;
      prevScrollTopRef.current = container.scrollTop;
    });
  }, []);

  const scrollTurnToTop = useCallback(
    (turnId: string) => {
      runProgrammaticScroll((container) => {
        const target = container.querySelector<HTMLElement>(`[data-turn-id="${turnId}"]`);
        if (!target) return;
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const nextTop = Math.max(
          0,
          targetRect.top - containerRect.top + container.scrollTop - PROMPT_TOP_OFFSET_PX,
        );
        container.scrollTop = nextTop;
      });
    },
    [runProgrammaticScroll],
  );

  const pinTurnToTop = useCallback(
    (turnId: string) => {
      pendingPinTurnIdRef.current = turnId;
      setMode('pinned_prompt');
      setHasUnreadBelow(false);
      requestAnimationFrame(() => {
        if (pendingPinTurnIdRef.current !== turnId) return;
        scrollTurnToTop(turnId);
        pendingPinTurnIdRef.current = null;
      });
    },
    [scrollTurnToTop, setMode],
  );

  const jumpToLatest = useCallback(() => {
    pendingPinTurnIdRef.current = null;
    cancelFollowRaf();
    setMode(isRunningRef.current ? 'detached' : 'follow');
    setHasUnreadBelow(false);
    setShowJumpToLatest(false);
    runProgrammaticScroll((container) => {
      container.scrollTop = container.scrollHeight;
    });
  }, [cancelFollowRaf, setMode, runProgrammaticScroll]);

  const onWheel = useCallback(
    (event: WheelEvent<HTMLDivElement>) => {
      if (event.deltaY < 0) {
        cancelFollowRaf();
        pendingPinTurnIdRef.current = null;
        setMode('detached');
        const container = scrollContainerRef.current;
        if (container && distanceFromBottom(container) > NEAR_BOTTOM_PX) {
          setShowJumpToLatest(true);
        }
      }
    },
    [cancelFollowRaf, setMode],
  );

  const onTouchStart = useCallback(() => {
    cancelFollowRaf();
    pendingPinTurnIdRef.current = null;
    if (modeRef.current === 'follow') {
      setMode('detached');
    }
  }, [cancelFollowRaf, setMode]);

  const onScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const currentTop = container.scrollTop;
    const prevTop = prevScrollTopRef.current;
    prevScrollTopRef.current = currentTop;
    const dist = distanceFromBottom(container);

    if (isProgrammaticRef.current) {
      setShowJumpToLatest(modeRef.current !== 'follow' && dist > NEAR_BOTTOM_PX);
      return;
    }

    // Upward scroll (wheel / touch / keyboard / scrollbar drag): immediately detach, cancel followRaf
    if (currentTop < prevTop) {
      cancelFollowRaf();
      pendingPinTurnIdRef.current = null;
      setMode('detached');
      setShowJumpToLatest(dist > NEAR_BOTTOM_PX);
      return;
    }

    // Within 48px of bottom: only engage follow when not actively streaming
    if (dist <= NEAR_BOTTOM_PX) {
      setHasUnreadBelow(false);
      setShowJumpToLatest(false);
      if (!isRunningRef.current) {
        setMode('follow');
      } else if (modeRef.current === 'follow') {
        cancelFollowRaf();
        setMode('detached');
      }
      return;
    }

    // Far from bottom: if currently follow, detach and show jump-to-latest
    if (modeRef.current === 'follow') {
      cancelFollowRaf();
      setMode('detached');
    }
    setShowJumpToLatest(true);
  }, [setMode, cancelFollowRaf]);

  // Switch conversation or initial load: scroll to bottom once if history exists; empty conversation stays at top
  useEffect(() => {
    if (!hydrated) return;
    if (prevSessionIdRef.current === activeSessionId) return;
    prevSessionIdRef.current = activeSessionId;
    prevTurnCountRef.current = turnCount;

    if (turnCount === 0) {
      setMode('follow');
      setShowJumpToLatest(false);
      setHasUnreadBelow(false);
      return;
    }

    setMode('follow');
    setShowJumpToLatest(false);
    setHasUnreadBelow(false);
    const raf = requestAnimationFrame(() => {
      runProgrammaticScroll((container) => {
        container.scrollTop = container.scrollHeight;
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [activeSessionId, hydrated, runProgrammaticScroll, setMode, turnCount]);

  // New question submitted (same session, turnCount increased): pin latest prompt at top, don't steal scroll
  useEffect(() => {
    if (!hydrated) return;
    if (prevSessionIdRef.current !== activeSessionId) return;
    if (turnCount > prevTurnCountRef.current && latestTurnId) {
      prevTurnCountRef.current = turnCount;
      setMode('pinned_prompt');
      setHasUnreadBelow(false);
      const raf = requestAnimationFrame(() => {
        scrollTurnToTop(latestTurnId);
        const container = scrollContainerRef.current;
        if (container) {
          setShowJumpToLatest(distanceFromBottom(container) > NEAR_BOTTOM_PX);
        }
      });
      return () => cancelAnimationFrame(raf);
    }
    prevTurnCountRef.current = turnCount;
  }, [activeSessionId, hydrated, latestTurnId, scrollTurnToTop, setMode, turnCount]);

  // Streaming content ticks: only update jump-to-latest / unread badge without forcing scroll to bottom
  useEffect(() => {
    if (!hydrated || turnCount === 0 || streamSignature < 0) return;

    // If streaming starts while in follow mode, switch to detached to avoid sticky bottom-lock
    if (isRunning && modeRef.current === 'follow') {
      cancelFollowRaf();
      setMode('detached');
    }

    const container = scrollContainerRef.current;
    if (!container) return;
    const dist = distanceFromBottom(container);
    if (dist > NEAR_BOTTOM_PX) {
      setShowJumpToLatest(true);
      if (isRunning) {
        setHasUnreadBelow(true);
      }
    } else {
      setHasUnreadBelow(false);
      setShowJumpToLatest(false);
    }
  }, [hydrated, isRunning, streamSignature, turnCount, cancelFollowRaf, setMode]);

  useEffect(() => {
    return () => {
      if (programmaticRafRef.current !== null) cancelAnimationFrame(programmaticRafRef.current);
      if (followRafRef.current !== null) cancelAnimationFrame(followRafRef.current);
    };
  }, []);

  return {
    scrollContainerRef,
    scrollMode,
    showJumpToLatest,
    hasUnreadBelow,
    onScroll,
    onWheel,
    onTouchStart,
    jumpToLatest,
    pinTurnToTop,
  };
}