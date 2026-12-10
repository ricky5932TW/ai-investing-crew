'use client';

import { memo, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, ExternalLink, Globe, Info } from 'lucide-react';
import type { ResearchOutput, ResearchToolStats } from '@/types/chat';
import { Markdown } from '@/components/Markdown';
import { PixelAvatar } from '@/components/PixelAvatar';
import type { AvatarMood } from '@/components/PixelAvatar';
import { ThinkingDrawer } from '@/components/ThinkingDrawer';
import { RESEARCH_ROLE } from '@/lib/research';
import { playSfx, unlockSfx } from '@/lib/sfx';

const STATUS_LABEL: Record<ResearchOutput['status'], string> = {
  idle: '等待中',
  running: '聯網研究中',
  done: '完成',
  error: '失敗',
  skipped: '已跳過',
};

const STATUS_TEXT: Record<ResearchOutput['status'], string> = {
  idle: 'text-[var(--aw-text-muted)]',
  running: 'text-[var(--aw-accent-sky)]',
  done: 'text-[var(--aw-accent-jade-text)]',
  error: 'text-[var(--aw-accent-crimson-text)]',
  skipped: 'text-[var(--aw-text-muted)]',
};

interface ExtractedSource {
  label: string;
  url: string;
}

function moodOf(research: ResearchOutput, searchFailedInText: boolean): AvatarMood {
  if (research.status === 'error' || searchFailedInText) return 'error';
  if (research.status === 'done') return 'done';
  if (research.status === 'running') return research.content.length > 0 ? 'speaking' : 'thinking';
  return 'idle';
}

function getBadgeMeta(stats: ResearchToolStats) {
  const extraParts = [
    stats.queries && stats.queries.length > 0 ? `關鍵字：${stats.queries.join('、')}` : '',
    stats.failureReason ? `原因：${stats.failureReason}` : '',
  ].filter(Boolean);
  const extraSuffix = extraParts.length > 0 ? `｜${extraParts.join('｜')}` : '';

  if (stats.webSearchCalls > 0 && !stats.forced) {
    return {
      dot: '🟢',
      label: `已連網 · 搜尋×${stats.webSearchCalls}`,
      modeText: '模型主動呼叫工具連網',
      cls: 'border-[var(--aw-accent-jade)]/50 bg-[var(--aw-accent-jade)]/10 text-[var(--aw-accent-jade-text)]',
      title: `模型主動連網｜webSearch ${stats.webSearchCalls} 次・webFetch ${stats.webFetchCalls} 次${
        stats.toolErrors > 0 ? `・工具失敗 ${stats.toolErrors} 次` : ''
      }${extraSuffix}`,
    };
  }
  if (stats.webSearchCalls > 0 && stats.forced) {
    return {
      dot: '🟡',
      label: `強制連網 · 搜尋×${stats.webSearchCalls}`,
      modeText: '模型未主動搜尋，由伺服器強制連網補救',
      cls: 'border-[var(--aw-accent-gold)]/55 bg-[var(--aw-accent-gold)]/12 text-[var(--aw-accent-gold-hi)]',
      title: `強制連網補救｜webSearch ${stats.webSearchCalls} 次・webFetch ${stats.webFetchCalls} 次${
        stats.toolErrors > 0 ? `・搜尋失敗 ${stats.toolErrors} 次` : ''
      }${extraSuffix}`,
    };
  }
  return {
    dot: '🔴',
    label: '未連網',
    modeText: stats.forced
      ? '模型未主動呼叫工具，伺服器強制搜尋亦未取得有效結果'
      : '模型未呼叫任何搜尋工具',
    cls: 'border-[var(--aw-accent-crimson)]/50 bg-[var(--aw-accent-crimson)]/10 text-[var(--aw-accent-crimson-text)]',
    title: `未連網｜webSearch ${stats.webSearchCalls} 次・webFetch ${stats.webFetchCalls} 次・失敗 ${stats.toolErrors} 次${
      stats.forced ? '（已嘗試強制補救但無結果）' : ''
    }${extraSuffix}`,
  };
}

/** 從研究簡報內容萃取出實際提到的外部連結與關鍵字線索（無需改動後端契約即可呈現來源）。 */
function extractSourcesAndHints(content: string): {
  sources: ExtractedSource[];
  keywordsHint: string | null;
  searchFailedInText: boolean;
} {
  const seen = new Set<string>();
  const sources: ExtractedSource[] = [];

  const mdLinkRegex = /\[([^\]]{1,80})\]\((https?:\/\/[^\s)]+)\)/g;
  for (const match of content.matchAll(mdLinkRegex)) {
    const url = match[2].replace(/[),.;]+$/, '');
    if (seen.has(url)) continue;
    seen.add(url);
    sources.push({ label: match[1].trim() || url, url });
    if (sources.length >= 6) break;
  }

  if (sources.length < 6) {
    const bareUrlRegex = /https?:\/\/[^\s)\]>"'）]+/g;
    for (const match of content.matchAll(bareUrlRegex)) {
      const url = match[0].replace(/[),.;。，、]+$/, '');
      if (seen.has(url)) continue;
      seen.add(url);
      let label = url;
      try {
        label = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        // fallback to raw url
      }
      sources.push({ label, url });
      if (sources.length >= 6) break;
    }
  }

  const kwMatch = /【搜尋關鍵字】([^\n]+)/.exec(content);
  const trimmed = content.trim();
  const searchFailedInText =
    /^聯網搜尋失敗/.test(trimmed) ||
    trimmed.includes('所有搜尋都失敗') ||
    trimmed.includes('查無相關公開資料');

  return {
    sources,
    keywordsHint: kwMatch ? kwMatch[1].trim() : null,
    searchFailedInText,
  };
}

/**
 * 固定角色「研究員」：在平行分析開始前聯網蒐集資料。
 * 顯示連網狀態燈號（🟢已連網 / 🟡強制連網 / 🔴未連網）、懸停/點擊明細、來源連結與推理過程。
 */
export const ResearchPanel = memo(function ResearchPanel({ research }: { research: ResearchOutput }) {
  const [expanded, setExpanded] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const hasContent = research.content.trim().length > 0;
  const { sources: extractedSources, keywordsHint, searchFailedInText } = useMemo(
    () => extractSourcesAndHints(research.content),
    [research.content],
  );
  const sources = useMemo<ExtractedSource[]>(() => {
    const merged: ExtractedSource[] = [];
    const seen = new Set<string>();
    for (const src of research.toolStats?.sources ?? []) {
      if (!src.url || seen.has(src.url)) continue;
      seen.add(src.url);
      merged.push({ label: src.title.trim() || src.url, url: src.url });
      if (merged.length >= 8) return merged;
    }
    for (const src of extractedSources) {
      if (!src.url || seen.has(src.url)) continue;
      seen.add(src.url);
      merged.push(src);
      if (merged.length >= 8) break;
    }
    return merged;
  }, [research.toolStats?.sources, extractedSources]);
  const queriesText =
    research.toolStats?.queries && research.toolStats.queries.length > 0
      ? research.toolStats.queries.join('、')
      : keywordsHint;
  const failureReason = research.toolStats?.failureReason;
  const effectiveSearchFailure =
    research.status === 'error' ||
    (research.status === 'done' &&
      (searchFailedInText || research.toolStats?.webSearchCalls === 0));

  const mood = moodOf(research, research.status === 'done' && searchFailedInText);
  const statusLabel =
    research.status === 'done' && searchFailedInText
      ? '搜尋無果'
      : research.status === 'done' && research.toolStats?.webSearchCalls === 0
        ? '完成（未連網）'
        : STATUS_LABEL[research.status];
  const statusCls =
    research.status === 'done' && (searchFailedInText || research.toolStats?.webSearchCalls === 0)
      ? 'text-[var(--aw-accent-gold)]'
      : STATUS_TEXT[research.status];

  const badge = research.toolStats ? getBadgeMeta(research.toolStats) : null;

  const toggleExpanded = () => {
    unlockSfx();
    playSfx('ui_click');
    setExpanded((value) => !value);
  };

  const toggleDetails = () => {
    unlockSfx();
    playSfx('ui_click');
    setShowDetails((value) => !value);
  };

  return (
    <div className="border border-[var(--aw-accent-sky)]/40 bg-[var(--aw-bg-panel)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--aw-border-dim)] px-3 py-1.5">
        <PixelAvatar seed={RESEARCH_ROLE.id} color={RESEARCH_ROLE.color} size={20} mood={mood} framed />
        <span className="truncate text-xs font-bold text-[var(--aw-text-primary)]">{RESEARCH_ROLE.name}</span>
        <span className="tabular-nums-mono border border-[var(--aw-accent-sky)]/50 bg-[var(--aw-accent-sky)]/10 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--aw-accent-sky)]">
          固定角色
        </span>
        {badge && (
          <div className="group relative inline-flex">
            <button
              type="button"
              onClick={toggleDetails}
              aria-expanded={showDetails}
              title={badge.title}
              className={`tabular-nums-mono inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-semibold transition-colors hover:brightness-110 ${badge.cls}`}
            >
              <span aria-hidden="true">{badge.dot}</span>
              <span>{badge.label}</span>
              <Info className="h-2.5 w-2.5 opacity-75" />
            </button>
            {/* 桌面懸停即時預覽明細 */}
            <div className="pointer-events-none absolute left-0 top-full z-20 mt-1 hidden w-72 border border-[var(--aw-border-strong)] bg-[var(--aw-bg-void)] p-2.5 text-[11px] text-[var(--aw-text-secondary)] shadow-lg group-hover:block">
              <p className="font-semibold text-[var(--aw-text-primary)]">{badge.modeText}</p>
              <p className="tabular-nums-mono mt-1 text-[10px] text-[var(--aw-text-muted)]">
                webSearch {research.toolStats?.webSearchCalls ?? 0} 次 ・ webFetch{' '}
                {research.toolStats?.webFetchCalls ?? 0} 次 ・ 錯誤 {research.toolStats?.toolErrors ?? 0} 次
              </p>
              {queriesText && (
                <p className="mt-1 text-[10px] text-[var(--aw-text-secondary)]">
                  關鍵字：{queriesText}
                </p>
              )}
              {sources.length > 0 && (
                <p className="mt-1 text-[10px] text-[var(--aw-accent-sky)]">
                  偵測到 {sources.length} 個引用來源（點擊徽章可展開清單）
                </p>
              )}
              {failureReason && (
                <p className="mt-1 text-[10px] text-[var(--aw-accent-crimson-text)]">
                  原因：{failureReason}
                </p>
              )}
              {effectiveSearchFailure && !failureReason && (
                <p className="mt-1 text-[10px] text-[var(--aw-accent-crimson-text)]">
                  本次未取得外部網頁證據，點擊徽章查看明細與排除建議。
                </p>
              )}
            </div>
          </div>
        )}
        <span className={`tabular-nums-mono text-[11px] font-semibold ${statusCls}`}>
          {statusLabel}
        </span>
        {typeof research.durationMs === 'number' && (
          <span className="tabular-nums-mono text-[10px] text-[var(--aw-text-muted)]">
            {(research.durationMs / 1000).toFixed(1)}s
          </span>
        )}
        <span className="ml-auto hidden items-center gap-1 text-[10px] text-[var(--aw-text-muted)] sm:flex">
          <Globe className="h-3 w-3" />
          {RESEARCH_ROLE.roleSummary}
        </span>
        {hasContent && research.status !== 'running' && (
          <button
            type="button"
            onClick={toggleExpanded}
            aria-expanded={expanded}
            className="rpg-btn flex items-center gap-0.5 rounded-none bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--aw-text-secondary)] hover:border-[var(--aw-accent-gold)] hover:text-[var(--aw-text-primary)]"
          >
            {expanded ? (
              <>
                收合簡報 <ChevronUp className="h-3 w-3" />
              </>
            ) : (
              <>
                展開簡報 <ChevronDown className="h-3 w-3" />
              </>
            )}
          </button>
        )}
      </div>

      {/* 點擊連網徽章後展開的明細面板（行動版 / 需點開連結與失敗原因時使用） */}
      {showDetails && badge && research.toolStats && (
        <div className="space-y-1.5 border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--aw-text-primary)]">{badge.modeText}</span>
            <span className="tabular-nums-mono text-[10px] text-[var(--aw-text-muted)]">
              搜尋 {research.toolStats.webSearchCalls} 次 ｜ 讀頁 {research.toolStats.webFetchCalls} 次 ｜ 失敗{' '}
              {research.toolStats.toolErrors} 次
            </span>
          </div>
          {queriesText && (
            <p className="text-[10px] text-[var(--aw-text-secondary)]">搜尋關鍵字：{queriesText}</p>
          )}
          {sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] text-[var(--aw-text-muted)]">來源：</span>
              {sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex max-w-[200px] items-center gap-1 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] px-1.5 py-0.5 text-[10px] text-[var(--aw-accent-sky)] hover:border-[var(--aw-accent-sky)]"
                  title={src.url}
                >
                  <span className="truncate">{src.label}</span>
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                </a>
              ))}
            </div>
          )}
          {failureReason && (
            <p className="text-[10px] text-[var(--aw-accent-crimson-text)]">
              失敗原因：{failureReason}
            </p>
          )}
          {effectiveSearchFailure && (
            <p className="text-[10px] text-[var(--aw-accent-crimson-text)]">
              可能原因：搜尋引擎暫時阻擋、無符合結果，或模型不支援工具呼叫且強制搜尋未命中。可稍後重試或改用較具體關鍵字。
            </p>
          )}
        </div>
      )}

      {research.thinking && (
        <div className="border-b border-[var(--aw-border-dim)] px-3 py-1.5">
          <ThinkingDrawer
            thinking={research.thinking}
            isStreaming={research.status === 'running'}
            hasAnswerStarted={hasContent}
            label="研究員推理過程"
            maxHeightClass="max-h-32"
          />
        </div>
      )}

      {research.status === 'error' ? (
        <div className="space-y-1 px-3 py-2 text-xs text-[var(--aw-accent-crimson-text)]">
          <p className="flex items-start gap-1.5 break-words">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{research.errorMessage ?? '前置研究失敗。'}</span>
          </p>
          <p className="text-[11px] text-[var(--aw-text-muted)]">
            平行分析已繼續進行（本次不含前置研究簡報）。
          </p>
        </div>
      ) : research.status === 'skipped' ? (
        <p className="px-3 py-2 text-xs text-[var(--aw-text-muted)]">
          {research.errorMessage ?? '聯網已關閉，已跳過前置研究。'}
        </p>
      ) : research.status === 'running' ? (
        <div className="chat-scrollbar max-h-36 overflow-y-auto overscroll-contain [overflow-anchor:none] px-3 py-2">
          {research.errorMessage && hasContent && (
            <p className="mb-1.5 text-[11px] text-[var(--aw-accent-gold)]">{research.errorMessage}</p>
          )}
          {hasContent ? (
            <>
              <Markdown content={research.content} />
              <span className="rpg-cursor inline-block text-xs text-[var(--aw-accent-sky)]">▌</span>
            </>
          ) : (
            <p className="flex items-center gap-2 text-xs text-[var(--aw-text-muted)]">
              <span className="h-2 w-2 rounded-none bg-[var(--aw-accent-sky)] rpg-led-pulse" aria-hidden="true" />
              {research.errorMessage || '正在連網搜尋相關資料並整理簡報（若模型未呼叫工具將自動轉為強制搜尋）…'}
            </p>
          )}
        </div>
      ) : hasContent ? (
        <div>
          <div
            className={
              expanded
                ? 'px-3 py-2'
                : 'chat-scrollbar max-h-28 overflow-y-auto overscroll-contain [overflow-anchor:none] border-t border-dashed border-[var(--aw-border-dim)] px-3 py-2'
            }
          >
            <Markdown content={research.content} />
          </div>
          {!expanded && (sources.length > 0 || research.content.length > 180) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)]/40 px-3 py-1 text-[10px]">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {sources.slice(0, 3).map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-[160px] items-center gap-0.5 text-[var(--aw-accent-sky)] hover:underline"
                    title={src.url}
                  >
                    <span className="truncate">{src.label}</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </a>
                ))}
                {sources.length > 3 && (
                  <span className="text-[var(--aw-text-muted)]">+{sources.length - 3} 來源</span>
                )}
              </div>
              {research.content.length > 180 && (
                <button
                  type="button"
                  onClick={toggleExpanded}
                  className="ml-auto text-[var(--aw-accent-gold)] hover:text-[var(--aw-accent-gold-hi)]"
                >
                  展開完整簡報 ▾
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="px-3 py-2 text-xs text-[var(--aw-text-muted)]">等待研究開始…</p>
      )}
    </div>
  );
});
