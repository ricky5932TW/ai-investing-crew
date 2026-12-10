'use client';

import { memo, useState } from 'react';
import { ExternalLink, Globe, Info } from 'lucide-react';
import type { ResearchToolStats } from '@/types/chat';
import { playSfx, unlockSfx } from '@/lib/sfx';

/** 各角色自己的實際工具紀錄，不能從回答文字推測「已連網」。 */
export const AgentWebBadge = memo(function AgentWebBadge({ stats }: { stats: ResearchToolStats }) {
  const [expanded, setExpanded] = useState(false);
  const connected = stats.webSearchCalls > 0;
  const fallback = stats.webSearchCalls === 0 && Boolean(stats.failureReason);
  const label = connected
    ? `已連網 · 搜尋×${stats.webSearchCalls}`
    : fallback
      ? '工具降級 · 未連網'
      : '未連網';
  const color = connected
    ? 'border-[var(--aw-accent-jade)]/50 bg-[var(--aw-accent-jade)]/10 text-[var(--aw-accent-jade-text)]'
    : fallback
      ? 'border-[var(--aw-accent-gold)]/55 bg-[var(--aw-accent-gold)]/12 text-[var(--aw-accent-gold-hi)]'
      : 'border-[var(--aw-accent-crimson)]/50 bg-[var(--aw-accent-crimson)]/10 text-[var(--aw-accent-crimson-text)]';
  const detail = `此角色獨立聯網｜webSearch ${stats.webSearchCalls} 次・webFetch ${stats.webFetchCalls} 次・失敗 ${stats.toolErrors} 次`;

  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={() => {
          unlockSfx();
          playSfx('ui_click');
          setExpanded((value) => !value);
        }}
        aria-expanded={expanded}
        title={stats.failureReason ? `${detail}｜${stats.failureReason}` : detail}
        className={`tabular-nums-mono inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-semibold ${color}`}
      >
        <Globe className="h-2.5 w-2.5" aria-hidden="true" />
        <span className="flex items-center gap-1"><span aria-hidden="true">{connected ? '🟢' : fallback ? '🟡' : '🔴'}</span>{label}</span>
        <Info className="h-2.5 w-2.5 opacity-75" aria-hidden="true" />
      </button>
      {expanded && (
        <div className="mt-1.5 space-y-1 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] p-2 text-[10px] text-[var(--aw-text-secondary)]">
          <p>{connected ? '此角色已主動搜尋外部資料。' : fallback ? '此角色的工具模式失敗，已退回純文字回答；這不代表已取得網路資料。' : '此角色沒有取得有效的搜尋結果。'}</p>
          <p className="tabular-nums-mono text-[var(--aw-text-muted)]">搜尋 {stats.webSearchCalls} 次 ｜ 讀頁 {stats.webFetchCalls} 次 ｜ 失敗 {stats.toolErrors} 次</p>
          {stats.queries && stats.queries.length > 0 && <p>關鍵字：{stats.queries.join('、')}</p>}
          {stats.sources && stats.sources.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {stats.sources.map((source) => (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  title={source.url}
                  className="inline-flex max-w-full items-center gap-1 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] px-1.5 py-0.5 text-[var(--aw-accent-sky)] hover:border-[var(--aw-accent-sky)]"
                >
                  <span className="max-w-[15rem] truncate">{source.title || source.url}</span>
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                </a>
              ))}
            </div>
          )}
          {stats.failureReason && <p className="text-[var(--aw-accent-crimson-text)]">原因：{stats.failureReason}</p>}
        </div>
      )}
    </div>
  );
});
