'use client';

import { useRef } from 'react';
import type { RefObject } from 'react';
import { KeyRound, Paperclip, RotateCcw, Send, Square, X } from 'lucide-react';
import type { SkillPersona } from '@/types/chat';
import type { SettingsTab } from '@/components/SettingsDialog';
import { SkillSelectorBar } from '@/components/SkillSelectorBar';
import { playSfx, unlockSfx } from '@/lib/sfx';

export interface PendingImageItem {
  file: File;
  previewUrl: string;
}

interface Props {
  input: string;
  onInputChange: (value: string) => void;
  composerInputRef: RefObject<HTMLTextAreaElement | null>;
  isRunning: boolean;
  canSubmit: boolean;
  missingKeyCount: number;
  activeProviderLabel: string;
  webEnabled: boolean;
  onToggleWeb: () => void;
  composerExpanded: boolean;
  onExpandComposer: () => void;
  onCollapseComposer?: () => void;
  enabledSkills: SkillPersona[];
  selectedSkillIds: string[];
  chosenSkills: SkillPersona[];
  onToggleSkill: (skillId: string) => void;
  onSelectAllSkills: () => void;
  onClearAllSkills: () => void;
  pendingImages: PendingImageItem[];
  maxAttachments: number;
  uploadError: string | null;
  onAddImages: (files: FileList | null) => void;
  onRemoveImage: (index: number) => void;
  reconnectAttempt: number | null;
  maxAutoReconnect: number;
  canUndo: boolean;
  lastTurnPreview?: string;
  onUndoLastTurn: () => void;
  onSubmit: () => void;
  onStop: () => void;
  onOpenSettings: (tab: SettingsTab) => void;
}

export function ComposerBar({
  input,
  onInputChange,
  composerInputRef,
  isRunning,
  canSubmit,
  missingKeyCount,
  activeProviderLabel,
  webEnabled,
  onToggleWeb,
  composerExpanded,
  onExpandComposer,
  onCollapseComposer,
  enabledSkills,
  selectedSkillIds,
  chosenSkills,
  onToggleSkill,
  onSelectAllSkills,
  onClearAllSkills,
  pendingImages,
  maxAttachments,
  uploadError,
  onAddImages,
  onRemoveImage,
  reconnectAttempt,
  maxAutoReconnect,
  canUndo,
  lastTurnPreview,
  onUndoLastTurn,
  onSubmit,
  onStop,
  onOpenSettings,
}: Props) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const missingKey = missingKeyCount > 0;
  const noSkillsSelected = chosenSkills.length === 0;
  const handleToggleRolePopover = () => {
    if (composerExpanded) {
      (onCollapseComposer ?? onExpandComposer)();
    } else {
      onExpandComposer();
    }
  };

  return (
    <div className="border-t border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] px-3 py-2.5 sm:px-4">
      <div className="mx-auto max-w-6xl">
        {composerExpanded && (
          <div className="mb-2">
            <SkillSelectorBar
              skills={enabledSkills}
              selectedIds={selectedSkillIds}
              onToggle={onToggleSkill}
              onSelectAll={onSelectAllSkills}
              onClearAll={onClearAllSkills}
              onCollapse={onCollapseComposer}
              onOpenSkillsSettings={() => onOpenSettings('skills')}
              disabled={isRunning}
            />
          </div>
        )}

        <div className="border border-[var(--aw-border-strong)] bg-[var(--aw-bg-panel)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)]/70 px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {enabledSkills.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onOpenSettings('skills')}
                  className="rpg-btn shrink-0 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--aw-accent-gold)] hover:bg-[var(--aw-accent-gold)]/20"
                >
                  ⚠ 尚無啟用角色
                </button>
              ) : noSkillsSelected ? (
                <>
                  <button
                    type="button"
                    onClick={handleToggleRolePopover}
                    aria-expanded={composerExpanded}
                    className="rpg-btn shrink-0 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--aw-accent-gold)] hover:bg-[var(--aw-accent-gold)]/20"
                  >
                    ⚠ 請先選擇角色 {composerExpanded ? '▴' : '▾'}
                  </button>
                  <button
                    type="button"
                    onClick={onSelectAllSkills}
                    disabled={isRunning}
                    className="rpg-btn shrink-0 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] px-2 py-0.5 text-[11px] font-bold text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)] disabled:opacity-40"
                  >
                    一鍵全選 ({enabledSkills.length})
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleToggleRolePopover}
                  aria-expanded={composerExpanded}
                  title={chosenSkills.map((s) => s.name).join('、')}
                  className="rpg-btn tabular-nums-mono shrink-0 rounded-none border-[var(--aw-border-strong)] bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] font-medium text-[var(--aw-text-primary)] hover:border-[var(--aw-accent-gold)]"
                >
                  角色 {chosenSkills.length}/{enabledSkills.length} {composerExpanded ? '▴' : '▾'}
                </button>
              )}

              <button
                type="button"
                onClick={onToggleWeb}
                disabled={isRunning}
                title="讓前置研究員與本輪 Subagents 可搜尋網路與讀取網頁"
                className={`rpg-btn shrink-0 rounded-none px-2 py-0.5 text-[11px] font-medium disabled:opacity-40 ${
                  webEnabled
                    ? 'border-[var(--aw-accent-jade)] bg-[var(--aw-accent-jade)]/15 text-[var(--aw-accent-jade-text)]'
                    : 'bg-[var(--aw-bg-panel)] text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)]'
                }`}
              >
                🌐 聯網：{webEnabled ? '開' : '關'}
              </button>

              {!isRunning && missingKey && (
                <button
                  type="button"
                  onClick={() => onOpenSettings('keys')}
                  className="rpg-btn shrink-0 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--aw-accent-gold)] hover:bg-[var(--aw-accent-gold)]/20"
                >
                  ⚠ 未設 {activeProviderLabel} Key
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {reconnectAttempt !== null && (
                <span className="tabular-nums-mono text-[11px] text-[var(--aw-accent-gold)]">
                  自動重連 {reconnectAttempt}/{maxAutoReconnect}
                </span>
              )}
              {pendingImages.length > 0 && (
                <span className="tabular-nums-mono text-[11px] text-[var(--aw-accent-sky)]">
                  📎 {pendingImages.length}/{maxAttachments} 張
                </span>
              )}
              {canUndo && (
                <button
                  type="button"
                  onClick={onUndoLastTurn}
                  aria-label="撤回上一輪"
                  title={
                    lastTurnPreview
                      ? `移除最後一輪並還原提問：「${lastTurnPreview.slice(0, 40)}${lastTurnPreview.length > 40 ? '…' : ''}」`
                      : '撤回上一輪並帶回原本的提問與角色'
                  }
                  className="rpg-btn flex items-center gap-1 rounded-none bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] font-medium text-[var(--aw-text-secondary)] hover:border-[var(--aw-accent-gold)] hover:text-[var(--aw-accent-gold-hi)]"
                >
                  <RotateCcw className="h-3 w-3" /> 撤回上一輪
                </button>
              )}
            </div>
          </div>

          {(pendingImages.length > 0 || uploadError) && (
            <div className="space-y-1.5 border-b border-[var(--aw-border-dim)] px-3 py-2">
              {pendingImages.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {pendingImages.map((image, index) => (
                    <div key={image.previewUrl} className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={image.previewUrl}
                        alt={image.file.name}
                        className="h-12 w-12 rounded-none border border-[var(--aw-border-strong)] object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveImage(index)}
                        aria-label="移除圖片"
                        title="移除圖片"
                        className="absolute -right-1.5 -top-1.5 rounded-none bg-[var(--aw-bg-elevated)] p-0.5 text-[var(--aw-text-secondary)] hover:text-[var(--aw-accent-crimson)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {uploadError && (
                <p className="text-[11px] text-[var(--aw-accent-crimson-text)]">{uploadError}</p>
              )}
            </div>
          )}

          <div className="flex items-end gap-2 p-2.5">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={(e) => {
                onAddImages(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => {
                unlockSfx();
                playSfx('ui_click');
                imageInputRef.current?.click();
              }}
              disabled={isRunning}
              aria-label="附加圖片"
              title={`附加圖片（最多 ${maxAttachments} 張，單張 5 MB，需支援視覺的模型）`}
              className="rpg-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-[var(--aw-bg-elevated)] text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)] disabled:opacity-40"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <textarea
              ref={composerInputRef}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (canSubmit) onSubmit();
                }
              }}
              rows={1}
              placeholder={
                missingKey
                  ? '可先草擬問題；送出前請先設定 API Key…'
                  : noSkillsSelected
                    ? '請先勾選分析角色後送出提問…'
                    : '輸入訊息… Enter 送出（Shift + Enter 換行）'
              }
              disabled={isRunning}
              className="max-h-28 min-h-9 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-1 py-1 text-sm text-[var(--aw-text-primary)] placeholder:text-[var(--aw-text-muted)] focus:outline-none disabled:opacity-60"
            />
            {isRunning ? (
              <button
                type="button"
                onClick={onStop}
                className="rpg-btn flex h-9 shrink-0 items-center gap-1.5 rounded-none border-[var(--aw-accent-crimson)] bg-[var(--aw-accent-crimson)] px-3 text-xs font-semibold text-[var(--aw-accent-contrast)] hover:opacity-90"
              >
                <Square className="h-3.5 w-3.5" /> 停止
              </button>
            ) : missingKey ? (
              <button
                type="button"
                onClick={() => onOpenSettings('keys')}
                className="rpg-btn flex h-9 shrink-0 items-center gap-1.5 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] px-3 text-xs font-semibold text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)]"
              >
                <KeyRound className="h-3.5 w-3.5" /> 設定金鑰
              </button>
            ) : (
              <button
                type="button"
                onClick={onSubmit}
                disabled={!canSubmit}
                title={noSkillsSelected ? '請先勾選至少一位分析角色' : undefined}
                className="rpg-btn flex h-9 shrink-0 items-center gap-1.5 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] px-3 text-xs font-semibold text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" /> 送出
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
