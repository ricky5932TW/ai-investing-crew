'use client';

import { Settings2 } from 'lucide-react';
import type { SkillPersona } from '@/types/chat';
import { PixelAvatar } from '@/components/PixelAvatar';

interface Props {
  skills: SkillPersona[];
  selectedIds: string[];
  onToggle: (skillId: string) => void;
  onSelectAll?: () => void;
  onClearAll?: () => void;
  onCollapse?: () => void;
  onOpenSkillsSettings?: () => void;
  disabled: boolean;
}

/** 內嵌於 Composer 上方的本輪分析角色選擇面板。 */
export function SkillSelectorBar({
  skills,
  selectedIds,
  onToggle,
  onSelectAll,
  onClearAll,
  onCollapse,
  onOpenSkillsSettings,
  disabled,
}: Props) {
  if (skills.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--aw-border-strong)] bg-[var(--aw-bg-panel)] px-3 py-2">
        <p className="text-[11px] text-[var(--aw-text-muted)]">
          尚無啟用的分析角色，請先到「設定 → 分析角色」新增或啟用。
        </p>
        {onOpenSkillsSettings && (
          <button
            type="button"
            onClick={onOpenSkillsSettings}
            className="rpg-btn flex items-center gap-1 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--aw-accent-gold-hi)] hover:bg-[var(--aw-accent-gold)]/25"
          >
            <Settings2 className="h-3 w-3" /> 前往啟用角色
          </button>
        )}
      </div>
    );
  }

  const allSelected = selectedIds.length >= skills.length;
  const noneSelected = selectedIds.length === 0;

  return (
    <div className="border border-[var(--aw-border-strong)] bg-[var(--aw-bg-panel)] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--aw-border-dim)] pb-2">
        <div className="flex items-center gap-2">
          <span
            className="h-3.5 w-[3px] shrink-0 bg-[var(--aw-accent-gold)]"
            aria-hidden="true"
          />
          <span className="text-xs font-bold tracking-wider text-[var(--aw-text-primary)]">
            本輪分析角色選擇
          </span>
          <span
            className={`tabular-nums-mono text-[11px] ${
              noneSelected
                ? 'font-semibold text-[var(--aw-accent-gold)]'
                : 'text-[var(--aw-text-secondary)]'
            }`}
          >
            ({selectedIds.length}/{skills.length})
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onSelectAll && (
            <button
              type="button"
              onClick={onSelectAll}
              disabled={disabled || allSelected}
              className={`rpg-btn rounded-none px-2 py-0.5 text-[11px] disabled:opacity-40 ${
                noneSelected
                  ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] font-semibold text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)]'
                  : 'bg-[var(--aw-bg-elevated)] text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)]'
              }`}
            >
              全選
            </button>
          )}
          {onClearAll && (
            <button
              type="button"
              onClick={onClearAll}
              disabled={disabled || noneSelected}
              className="rpg-btn rounded-none bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)] disabled:opacity-40"
            >
              清空
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="收合角色選擇面板"
              className="rpg-btn rounded-none bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--aw-text-muted)] hover:border-[var(--aw-accent-gold)] hover:text-[var(--aw-text-primary)]"
            >
              收合 ✕
            </button>
          )}
        </div>
      </div>

      <div className="chat-scrollbar grid max-h-48 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-4">
        {skills.map((skill) => {
          const active = selectedIds.includes(skill.id);
          const hasFolder = Boolean(skill.folderPath?.trim());
          return (
            <button
              key={skill.id}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onToggle(skill.id)}
              title={`${skill.name}｜${skill.roleSummary || '未填寫角色簡述'}`}
              className={`flex items-center gap-2.5 rounded-none border px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${
                active
                  ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/10'
                  : 'border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)]/40 opacity-80 hover:border-[var(--aw-border-strong)] hover:opacity-100'
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-none border text-[10px] font-bold leading-none ${
                  active
                    ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] text-[var(--aw-accent-contrast)]'
                    : 'border-[var(--aw-border-strong)] bg-[var(--aw-bg-panel)] text-transparent'
                }`}
              >
                ✓
              </span>
              <PixelAvatar seed={skill.id} color={skill.color} size={16} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-[var(--aw-text-primary)]">
                  {skill.name}
                </span>
                <span className="block truncate text-[11px] text-[var(--aw-text-muted)]">
                  {skill.roleSummary || '未填寫角色簡述'}
                </span>
              </span>
              {hasFolder && (
                <span
                  className="shrink-0 text-[11px] text-[var(--aw-accent-gold)]"
                  title={skill.folderPath}
                >
                  📁
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
