'use client';

import { Globe, KeyRound, Layers, Sparkles, Users } from 'lucide-react';
import type { SettingsTab } from '@/components/SettingsDialog';
import { playSfx, unlockSfx } from '@/lib/sfx';

interface Props {
  missingKeyCount: number;
  activeProviderLabel: string;
  activeModel: string;
  chosenCount: number;
  enabledCount: number;
  webEnabled: boolean;
  onOpenSettings: (tab: SettingsTab) => void;
  onSelectAllSkills: () => void;
  onSelectStarterPrompt: (text: string) => void;
}

const STARTER_EXAMPLES = [
  {
    title: '台積電法說會多空評估',
    tag: '四層面歸票',
    prompt: '請從價格、價值、操作、情緒四個層面，評估近期半導體龍頭法說會後的多空分歧與風險控管重點。',
  },
  {
    title: '新產品 MVP 架構審查',
    tag: '跨角色對照',
    prompt: '我們準備開發一個面向中小企業的 AI 報表工具，請從技術架構、MVP 範圍取捨與潛在失敗情境給出建議。',
  },
  {
    title: '投資組合壓力測試',
    tag: '盲點與風控',
    prompt: '假設未來一季出現高利率維持且成長放緩的情境，請檢視高股息 ETF 與成長股配置的主要盲點。',
  },
] as const;

export function GuildBriefing({
  missingKeyCount,
  activeProviderLabel,
  activeModel,
  chosenCount,
  enabledCount,
  webEnabled,
  onOpenSettings,
  onSelectAllSkills,
  onSelectStarterPrompt,
}: Props) {
  const keyReady = missingKeyCount === 0;

  return (
    <div className="mx-auto max-w-4xl space-y-4 py-4">
      <section className="rpg-frame-gold px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="tabular-nums-mono text-[11px] font-semibold tracking-wider text-[var(--aw-accent-gold)]">
              MULTI-AGENT TERMINAL
            </p>
            <h2 className="mt-1 text-base font-bold text-[var(--aw-accent-gold-hi)]">
              多角色投研分析終端
            </h2>
            <p className="mt-1 text-xs text-[var(--aw-text-secondary)]">
              平行人設分析（Fan-out）→ 主持人總結（Fan-in）· 純瀏覽器 BYOK
            </p>
          </div>
          <span
            className={`tabular-nums-mono rounded-none border px-2.5 py-1 text-xs font-semibold ${
              keyReady && chosenCount > 0
                ? 'border-[var(--aw-accent-jade)] bg-[var(--aw-accent-jade)]/10 text-[var(--aw-accent-jade-text)]'
                : 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/10 text-[var(--aw-accent-gold)]'
            }`}
          >
            {keyReady && chosenCount > 0 ? '就緒' : '待設定'}
          </span>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <div className="rpg-frame flex flex-col justify-between gap-3 p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--aw-text-primary)]">
                <KeyRound className="h-3.5 w-3.5 text-[var(--aw-accent-gold)]" />
                01 金鑰連線
              </span>
              <span
                className={`tabular-nums-mono text-xs font-semibold ${
                  keyReady
                    ? 'text-[var(--aw-accent-jade-text)]'
                    : 'text-[var(--aw-accent-crimson-text)]'
                }`}
              >
                {keyReady ? '[就緒]' : '[未設定]'}
              </span>
            </div>
            <div className="space-y-1 text-xs text-[var(--aw-text-secondary)]">
              <p className="truncate">Provider：{activeProviderLabel}</p>
              <p className="tabular-nums-mono truncate text-[var(--aw-text-muted)]">
                模型：{activeModel || '尚未指定（將用 Provider 預設）'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenSettings('keys')}
              className={`rpg-btn rounded-none px-2.5 py-1 text-xs font-medium ${
                keyReady
                  ? 'bg-[var(--aw-bg-elevated)] text-[var(--aw-text-primary)] hover:bg-[var(--aw-bg-hover)]'
                  : 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)]'
              }`}
            >
              {keyReady ? '調整金鑰與模型' : '前往設定金鑰與模型'}
            </button>
          </div>
        </div>

        <div className="rpg-frame flex flex-col justify-between gap-3 p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--aw-text-primary)]">
                <Users className="h-3.5 w-3.5 text-[var(--aw-accent-sky)]" />
                02 分析角色
              </span>
              <span
                className={`tabular-nums-mono text-xs font-semibold ${
                  chosenCount > 0
                    ? 'text-[var(--aw-accent-jade-text)]'
                    : 'text-[var(--aw-accent-gold)]'
                }`}
              >
                {chosenCount} / {enabledCount} 位已選
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--aw-text-secondary)]">
              下方勾選多位分析角色平行分析，由主持人彙整四層面歸票與分歧對照。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {chosenCount === 0 && enabledCount > 0 && (
              <button
                type="button"
                onClick={onSelectAllSkills}
                className="rpg-btn rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] px-2.5 py-1 text-xs font-semibold text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)]"
              >
                全選角色
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenSettings('skills')}
              className="rpg-btn rounded-none bg-[var(--aw-bg-elevated)] px-2.5 py-1 text-xs text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)]"
            >
              調整角色
            </button>
          </div>
        </div>

        <div className="rpg-frame flex flex-col justify-between gap-3 p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--aw-text-primary)]">
                <Layers className="h-3.5 w-3.5 text-[var(--aw-accent-jade)]" />
                03 分析流程
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-none border px-1.5 py-0.5 text-[11px] font-medium ${
                  webEnabled
                    ? 'border-[var(--aw-accent-jade)] bg-[var(--aw-accent-jade)]/10 text-[var(--aw-accent-jade-text)]'
                    : 'border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)] text-[var(--aw-text-muted)]'
                }`}
              >
                <Globe className="h-3 w-3" />
                即時聯網：{webEnabled ? '開啟' : '關閉'}
              </span>
            </div>
            <p className="tabular-nums-mono rounded-none border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--aw-text-secondary)]">
              {webEnabled
                ? '01 提問 → 研究員聯網 → 02 平行分析 → 03 主持人總結'
                : '01 提問 → 02 平行分析 → 03 主持人總結 → 04 完成'}
            </p>
          </div>
          <p className="text-[11px] text-[var(--aw-text-muted)]">
            所有 Subagents 與主持人共用同一組金鑰與模型；只需在「API 金鑰與模型」分頁設定一次。
          </p>
        </div>
      </section>

      <section className="rpg-frame space-y-3 p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--aw-accent-gold)]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>分析範例（點擊填入輸入框，不會自動送出）</span>
        </div>
        <div className="grid gap-2.5 md:grid-cols-3">
          {STARTER_EXAMPLES.map((example) => (
            <button
              key={example.title}
              type="button"
              onClick={() => {
                unlockSfx();
                playSfx('ui_click');
                onSelectStarterPrompt(example.prompt);
              }}
              className="rpg-btn flex flex-col items-start gap-1.5 rounded-none bg-[var(--aw-bg-elevated)] p-3 text-left hover:border-[var(--aw-accent-gold)] hover:bg-[var(--aw-bg-hover)]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--aw-text-primary)]">{example.title}</span>
                <span className="tabular-nums-mono shrink-0 rounded-none border border-[var(--aw-border-strong)] bg-[var(--aw-bg-void)] px-1.5 py-0.5 text-[10px] text-[var(--aw-accent-gold)]">
                  {example.tag}
                </span>
              </div>
              <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--aw-text-secondary)]">
                {example.prompt}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
