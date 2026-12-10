'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  LlmTuningConfig,
  OrchestratorConfig,
  ProviderKeyConfig,
  ProviderType,
  ReasoningLevel,
  SkillPersona,
  TemperatureMode,
  TemplateThinkingMode,
} from '@/types/chat';
import { PROVIDER_LABELS } from '@/lib/defaults';
import {
  buildCallSamplingSettings,
  getReasoningProviderOptions,
  isTemperatureBlockedByReasoning,
  parseExtraBodyJson,
  resolveTemperatureMode,
} from '@/lib/llm-params';
import { playSfx, unlockSfx } from '@/lib/sfx';
import { PixelAvatar } from '@/components/PixelAvatar';

export type SettingsTab = 'keys' | 'llm' | 'skills' | 'orchestrator';

interface Props {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  apiKeys: ProviderKeyConfig[];
  onApiKeysChange: (value: ProviderKeyConfig[]) => void;
  skills: SkillPersona[];
  onSkillsChange: (value: SkillPersona[]) => void;
  orchestrator: OrchestratorConfig;
  onOrchestratorChange: (value: OrchestratorConfig) => void;
}

type Tab = SettingsTab;

const MODEL_PLACEHOLDERS: Record<ProviderType, string> = {
  openai: '例：gpt-4o-mini',
  anthropic: '例：claude-3-5-sonnet-latest',
  google: '例：gemini-2.5-flash',
  'openai-compatible': '例：meta/llama-3.1-70b-instruct',
};

const inputCls =
  'w-full rounded-none border border-[var(--aw-border-strong)] bg-[var(--aw-bg-void)] px-2.5 py-1.5 text-sm text-[var(--aw-text-primary)] outline-none focus:border-[var(--aw-accent-gold)]';

function LabeledField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-medium text-[var(--aw-text-secondary)]">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[var(--aw-text-muted)]">{hint}</span>}
    </label>
  );
}

function SectionCard({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)]">
      <div className="bb-pane-head flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
        <h3 className="tabular-nums-mono text-xs font-bold tracking-wider text-[var(--aw-accent-gold)]">
          {title}
        </h3>
        {right}
      </div>
      <div className="space-y-3 p-3.5">{children}</div>
    </section>
  );
}

/**
 * 終端風模型選擇器：原生 datalist 會彈出脫離視窗的巨大系統選單，
 * 這裡改成貼齊欄寬的內嵌清單，保留手動輸入。
 * 清單永遠顯示「全部模型」，不依輸入內容過濾；開啟設定或展開清單時自動載入。
 */
function ModelCombobox({
  value,
  onChange,
  options,
  placeholder,
  loading = false,
  onOpen,
  emptyHint,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  loading?: boolean;
  onOpen?: () => void;
  emptyHint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const listId = useId();
  const trimmedValue = value.trim();

  const choose = (model: string) => {
    onChange(model);
    setOpen(false);
    setHighlight(-1);
  };

  const openList = () => {
    setOpen(true);
    onOpen?.();
  };

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setHighlight(-1);
        }
      }}
    >
      <div className="flex">
        <div className="relative min-w-0 flex-1">
          <input
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
              setOpen(true);
              setHighlight(-1);
            }}
            onFocus={openList}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                openList();
                setHighlight((index) => Math.min(index + 1, Math.max(0, options.length - 1)));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                openList();
                setHighlight((index) => Math.max(index - 1, 0));
              } else if (event.key === 'Enter') {
                if (open && highlight >= 0 && options[highlight]) {
                  event.preventDefault();
                  choose(options[highlight]);
                }
              } else if (event.key === 'Escape') {
                setOpen(false);
                setHighlight(-1);
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
            role="combobox"
            aria-controls={listId}
            aria-expanded={open}
            aria-autocomplete="list"
            className={`${inputCls} pr-7`}
          />
          {value.length > 0 && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange('');
                openList();
              }}
              aria-label="清空模型輸入"
              title="清空輸入並瀏覽全部模型"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--aw-text-muted)] hover:text-[var(--aw-text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              openList();
            }
            setHighlight(-1);
          }}
          aria-label={open ? '收合模型清單' : '展開模型清單'}
          title={open ? '收合模型清單' : '展開模型清單'}
          className="rpg-btn ml-1 flex w-8 shrink-0 items-center justify-center rounded-none bg-[var(--aw-bg-panel)] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)]"
        >
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <div
          id={listId}
          role="listbox"
          className="mt-1 max-h-56 overflow-y-auto border border-[var(--aw-border-strong)] bg-[var(--aw-bg-void)]"
        >
          {loading ? (
            <p className="flex items-center gap-1.5 px-2.5 py-2 text-[11px] leading-relaxed text-[var(--aw-text-muted)]">
              <Loader2 className="h-3 w-3 animate-spin" />
              正在載入全部模型清單…
            </p>
          ) : options.length === 0 ? (
            <p className="px-2.5 py-2 text-[11px] leading-relaxed text-[var(--aw-text-muted)]">
              {emptyHint ?? '尚無模型清單，可直接輸入模型名稱。'}
            </p>
          ) : (
            <>
              <p className="border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)]/60 px-2.5 py-1 text-[10px] text-[var(--aw-text-muted)]">
                顯示全部 {options.length} 個模型（不依目前輸入篩選）
              </p>
              {options.map((model, index) => {
                const selected = model === trimmedValue;
                return (
                  <button
                    key={model}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(model)}
                    title={model}
                    className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs ${
                      index === highlight || selected
                        ? 'bg-[var(--aw-bg-elevated)] text-[var(--aw-accent-gold-hi)]'
                        : 'text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)]'
                    }`}
                  >
                    <span className="truncate">{model}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--aw-accent-gold)]" />}
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface KeyTestResult {
  ok: boolean;
  message: string;
}

function KeyRow({
  config,
  onChange,
  result,
  models,
  modelError,
  onLoadModels,
  loadingModels,
}: {
  config: ProviderKeyConfig;
  onChange: (patch: Partial<ProviderKeyConfig>) => void;
  result?: KeyTestResult;
  models: string[];
  modelError?: string;
  onLoadModels: () => void;
  loadingModels: boolean;
}) {
  const [show, setShow] = useState(false);

  return (
    <>
      <LabeledField label="API Key" hint="僅儲存在此瀏覽器；對話時由本機伺服器端轉發。">
        <div className="relative">
          <input
            type={show ? 'text' : 'password'}
            value={config.apiKey}
            onChange={(e) => onChange({ apiKey: e.target.value })}
            placeholder={
              config.provider === 'openai-compatible'
                ? '填入端點 API Key（例如 nvapi-...）'
                : 'sk-...'
            }
            autoComplete="off"
            className={`${inputCls} pr-9`}
          />
          <button
            type="button"
            onClick={() => {
              unlockSfx();
              playSfx('ui_click');
              setShow((value) => !value);
            }}
            aria-label={show ? '隱藏 API Key' : '顯示 API Key'}
            title={show ? '隱藏 API Key' : '顯示 API Key'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--aw-text-muted)] hover:text-[var(--aw-text-primary)]"
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </LabeledField>

      <div className="grid gap-3 sm:grid-cols-2">
        <LabeledField label="模型（可展開全部清單或手填）">
          <ModelCombobox
            value={config.defaultModel}
            onChange={(value) => onChange({ defaultModel: value })}
            options={models}
            placeholder={MODEL_PLACEHOLDERS[config.provider]}
            loading={loadingModels}
            onOpen={() => {
              if (
                config.apiKey.trim() &&
                (config.provider !== 'openai-compatible' || Boolean(config.baseUrl?.trim())) &&
                models.length === 0 &&
                !loadingModels
              ) {
                onLoadModels();
              }
            }}
            emptyHint={
              config.apiKey.trim()
                ? config.provider === 'openai-compatible' && !config.baseUrl?.trim()
                  ? '請先填寫右側 Base URL，再點擊「載入模型清單」。'
                  : '尚未載入模型清單；開啟設定或展開清單會自動載入，也可按上方「載入模型清單」。'
                : '請先填入 API Key；填入後可自動載入全部可用模型。'
            }
          />
        </LabeledField>
        <LabeledField
          label={config.provider === 'openai-compatible' ? 'Base URL（必填）' : 'Base URL（選填）'}
          hint={
            config.provider === 'openai-compatible'
              ? '例：https://integrate.api.nvidia.com/v1 或 http://localhost:11434/v1'
              : undefined
          }
        >
          <input
            value={config.baseUrl ?? ''}
            onChange={(e) => onChange({ baseUrl: e.target.value })}
            placeholder={
              config.provider === 'openai-compatible'
                ? 'https://your-endpoint/v1（必填）'
                : 'https://…（選填，留空用官方端點）'
            }
            className={inputCls}
          />
        </LabeledField>
      </div>

      <div className="space-y-1 border-t border-[var(--aw-border-dim)] pt-2 text-[11px]">
        {loadingModels && (
          <p className="flex items-center gap-1.5 text-[var(--aw-accent-sky)]">
            <Loader2 className="h-3 w-3 animate-spin" />
            正在自動載入可用模型清單…
          </p>
        )}
        {!loadingModels && models.length > 0 && (
          <p className="tabular-nums-mono text-[var(--aw-accent-jade-text)]">
            已載入 {models.length} 個模型，點擊「模型」欄位即可查看全部清單並切換。
          </p>
        )}
        {modelError && <p className="break-words text-[var(--aw-accent-crimson-text)]">{modelError}</p>}
        {result ? (
          <p
            className={`break-words ${
              result.ok ? 'text-[var(--aw-accent-jade-text)]' : 'text-[var(--aw-accent-crimson-text)]'
            }`}
          >
            {result.ok ? `✓ ${result.message}` : `✗ ${result.message}`}
          </p>
        ) : (
          <p className="text-[var(--aw-text-muted)]">尚未測試連線。</p>
        )}
      </div>
    </>
  );
}

interface FolderPreview {
  files: Array<{ name: string; chars: number }>;
  totalChars: number;
  truncated: boolean;
}

function SkillDetailEditor({
  skill,
  onChange,
  onDelete,
}: {
  skill: SkillPersona;
  onChange: (patch: Partial<SkillPersona>) => void;
  onDelete: () => void;
}) {
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FolderPreview | null>(null);

  const previewFolder = async () => {
    const folderPath = skill.folderPath?.trim();
    if (!folderPath) {
      setPreviewError('請先填寫資料夾路徑');
      return;
    }
    setPreviewing(true);
    try {
      const res = await fetch('/api/skill-folder/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        files?: FolderPreview['files'];
        totalChars?: number;
        truncated?: boolean;
        error?: string;
      };
      playSfx(data.ok ? 'subagent_done' : 'subagent_error');
      if (data.ok && data.files) {
        setPreview({
          files: data.files,
          totalChars: data.totalChars ?? 0,
          truncated: data.truncated ?? false,
        });
        setPreviewError(null);
      } else {
        setPreviewError(data.error ?? '預覽失敗');
      }
    } catch (err) {
      playSfx('subagent_error');
      setPreviewError(err instanceof Error ? err.message : '預覽失敗');
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="space-y-3">
      <SectionCard title="A · 基本設定">
        <div className="grid gap-3 sm:grid-cols-2">
          <LabeledField label="名稱">
            <input
              className={inputCls}
              value={skill.name}
              onChange={(e) => onChange({ name: e.target.value })}
            />
          </LabeledField>
          <LabeledField label="角色簡述">
            <input
              className={inputCls}
              value={skill.roleSummary}
              onChange={(e) => onChange({ roleSummary: e.target.value })}
            />
          </LabeledField>
        </div>
        <LabeledField label="識別色">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={skill.color}
              onChange={(e) => onChange({ color: e.target.value })}
              className="h-8 w-14 rounded-none border border-[var(--aw-border-strong)] bg-transparent"
            />
            <span className="tabular-nums-mono text-xs text-[var(--aw-text-secondary)]">{skill.color}</span>
          </div>
        </LabeledField>
        <p className="text-[11px] text-[var(--aw-text-muted)]">
          模型與 Temperature 統一於「API 金鑰與模型」及「LLM 參數與思考」分頁管理。
        </p>
      </SectionCard>

      <SectionCard title="B · 人設指令（System Prompt）">
        <textarea
          className={`${inputCls} min-h-36`}
          value={skill.systemPrompt}
          onChange={(e) => onChange({ systemPrompt: e.target.value })}
        />
      </SectionCard>

      <SectionCard title="C · 知識資料夾掛載（選填）">
        <LabeledField
          label="本機絕對路徑"
          hint=".md / .txt 等文字檔會完整讀取作為此角色的參考資料。"
        >
          <div className="flex gap-2">
            <input
              className={inputCls}
              value={skill.folderPath ?? ''}
              onChange={(e) => {
                onChange({ folderPath: e.target.value });
                setPreview(null);
              }}
              placeholder="例：C:\\path\\to\\my-skill 或 /path/to/my-skill"
            />
            <button
              type="button"
              onClick={() => void previewFolder()}
              disabled={previewing}
              className="rpg-btn flex shrink-0 items-center gap-1 rounded-none bg-[var(--aw-bg-panel)] px-2.5 py-1 text-xs text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)] disabled:opacity-50"
            >
              {previewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              預覽
            </button>
          </div>
        </LabeledField>
        {previewError && <p className="break-words text-xs text-[var(--aw-accent-crimson-text)]">{previewError}</p>}
        {preview && (
          <div className="border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] p-2 text-xs text-[var(--aw-text-secondary)]">
            <p className="tabular-nums-mono">
              共 {preview.files.length} 個檔案、{preview.totalChars} 字元
              {preview.truncated ? '（超過上限，已截斷）' : ''}
            </p>
            <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
              {preview.files.map((file) => (
                <li key={file.name} className="tabular-nums-mono truncate">
                  {file.name}（{file.chars} 字元）
                </li>
              ))}
            </ul>
          </div>
        )}
      </SectionCard>

      <div className="flex justify-end border-t border-[var(--aw-border-dim)] pt-2">
        <button
          type="button"
          onClick={onDelete}
          className="flex items-center gap-1 text-xs text-[var(--aw-accent-crimson-text)] hover:opacity-80"
        >
          <Trash2 className="h-3.5 w-3.5" /> 刪除此角色
        </button>
      </div>
    </div>
  );
}

export function SettingsDialog(props: Props) {
  const { open, onClose, apiKeys, onApiKeysChange, skills, onSkillsChange, orchestrator, onOrchestratorChange } =
    props;
  const [tab, setTab] = useState<Tab>('keys');
  const [activeProvider, setActiveProvider] = useState<ProviderType>(orchestrator.provider);
  const [selectedSkillId, setSelectedSkillId] = useState<string>(skills[0]?.id ?? '');
  const [testing, setTesting] = useState<ProviderType | null>(null);
  const [testResults, setTestResults] = useState<Partial<Record<ProviderType, KeyTestResult>>>({});
  const [modelLists, setModelLists] = useState<Partial<Record<ProviderType, string[]>>>({});
  const [loadingModels, setLoadingModels] = useState<ProviderType | null>(null);
  const [modelErrors, setModelErrors] = useState<Partial<Record<ProviderType, string>>>({});
  const [importNotice, setImportNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const autoLoadedProvidersRef = useRef<Set<ProviderType>>(new Set());

  // 僅在「關閉 → 開啟」時重置分頁與編輯中的 Provider，並清空當次自動載入紀錄以便重新開窗時自動抓清單
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setTab(props.initialTab ?? 'keys');
      setActiveProvider(orchestrator.provider);
      setImportNotice(null);
      autoLoadedProvidersRef.current.clear();
    }
    wasOpenRef.current = open;
  }, [open, props.initialTab, orchestrator.provider]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        unlockSfx();
        playSfx('settings_close');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const loadModels = useCallback(
    async (provider: ProviderType) => {
      const config = apiKeys.find((k) => k.provider === provider);
      if (!config?.apiKey.trim()) {
        setModelErrors((r) => ({ ...r, [provider]: '請先填入 API Key' }));
        return;
      }
      if (provider === 'openai-compatible' && !config.baseUrl?.trim()) {
        setModelErrors((r) => ({ ...r, [provider]: 'OpenAI-Compatible 必須填寫 Base URL 才能載入模型清單' }));
        return;
      }
      setLoadingModels(provider);
      try {
        const res = await fetch('/api/list-models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider, apiKey: config.apiKey, baseUrl: config.baseUrl || undefined }),
        });
        const data = (await res.json()) as { ok: boolean; models?: string[]; error?: string };
        if (data.ok && data.models) {
          setModelLists((r) => ({ ...r, [provider]: data.models ?? [] }));
          setModelErrors((r) => ({ ...r, [provider]: undefined }));
        } else {
          setModelErrors((r) => ({ ...r, [provider]: data.error ?? '無法取得模型清單' }));
        }
      } catch (err) {
        setModelErrors((r) => ({
          ...r,
          [provider]: err instanceof Error ? err.message : '無法取得模型清單',
        }));
      } finally {
        setLoadingModels(null);
      }
    },
    [apiKeys],
  );

  // 開啟設定（或切換到已填金鑰的 Provider）時，自動載入該 Provider 的模型清單
  useEffect(() => {
    if (!open || tab !== 'keys') return;
    const config = apiKeys.find((k) => k.provider === activeProvider);
    if (!config?.apiKey.trim()) return;
    if (activeProvider === 'openai-compatible' && !config.baseUrl?.trim()) return;
    if ((modelLists[activeProvider]?.length ?? 0) > 0) return;
    if (loadingModels === activeProvider) return;
    if (autoLoadedProvidersRef.current.has(activeProvider)) return;
    autoLoadedProvidersRef.current.add(activeProvider);
    void loadModels(activeProvider);
  }, [open, tab, activeProvider, apiKeys, modelLists, loadingModels, loadModels]);

  if (!open) return null;

  const closeDialog = () => {
    unlockSfx();
    playSfx('settings_close');
    onClose();
  };

  const switchTab = (next: Tab) => {
    unlockSfx();
    playSfx('ui_click');
    if (next === 'keys' && tab !== 'keys') {
      setActiveProvider(orchestrator.provider);
    }
    setTab(next);
  };

  const updateKey = (provider: ProviderType, patch: Partial<ProviderKeyConfig>) => {
    onApiKeysChange(apiKeys.map((k) => (k.provider === provider ? { ...k, ...patch } : k)));
    if (patch.apiKey !== undefined || patch.baseUrl !== undefined) {
      autoLoadedProvidersRef.current.delete(provider);
      setModelErrors((r) => ({ ...r, [provider]: undefined }));
    }
    // 使用中的 Provider：模型欄位就是全域模型，修改後立即同步，避免兩處設定不同步。
    if (provider === orchestrator.provider && patch.defaultModel !== undefined) {
      onOrchestratorChange({ ...orchestrator, model: patch.defaultModel.trim() });
    }
  };

  const activateProvider = (provider: ProviderType) => {
    const config = apiKeys.find((k) => k.provider === provider);
    onOrchestratorChange({
      ...orchestrator,
      provider,
      model: config?.defaultModel.trim() ?? '',
    });
    setActiveProvider(provider);
    setTab('keys');
    unlockSfx();
    playSfx('ui_toggle_on');
  };

  const testKey = async (provider: ProviderType) => {
    const config = apiKeys.find((k) => k.provider === provider);
    if (!config?.apiKey.trim()) {
      setTestResults((r) => ({ ...r, [provider]: { ok: false, message: '請先填入 API Key' } }));
      return;
    }
    if (provider === 'openai-compatible' && !config.baseUrl?.trim()) {
      setTestResults((r) => ({
        ...r,
        [provider]: { ok: false, message: 'OpenAI-Compatible 必須填寫 Base URL 才能測試連線' },
      }));
      return;
    }
    setTesting(provider);
    try {
      const res = await fetch('/api/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: config.apiKey,
          baseUrl: config.baseUrl || undefined,
          model: config.defaultModel,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string; sample?: string };
      playSfx(data.ok ? 'subagent_done' : 'subagent_error');
      setTestResults((r) => ({
        ...r,
        [provider]: data.ok
          ? { ok: true, message: `連線成功${data.sample ? `：${data.sample}` : ''}` }
          : { ok: false, message: data.error ?? '測試失敗' },
      }));
    } catch (err) {
      playSfx('subagent_error');
      setTestResults((r) => ({
        ...r,
        [provider]: { ok: false, message: err instanceof Error ? err.message : '測試失敗' },
      }));
    } finally {
      setTesting(null);
    }
  };

  const updateSkill = (id: string, patch: Partial<SkillPersona>) =>
    onSkillsChange(skills.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const toggleSkillEnabled = (skill: SkillPersona, enabled: boolean) => {
    unlockSfx();
    playSfx(enabled ? 'ui_toggle_on' : 'ui_toggle_off');
    updateSkill(skill.id, { enabled });
  };

  const addSkill = () => {
    const id = crypto.randomUUID();
    onSkillsChange([
      ...skills,
      {
        id,
        name: '新分析角色',
        roleSummary: '',
        systemPrompt: '你是一位…（請填寫人設指令，並指定輸出語言與格式）',
        temperature: 0.7,
        color: '#a855f7',
        enabled: true,
      },
    ]);
    setSelectedSkillId(id);
    unlockSfx();
    playSfx('ui_toggle_on');
  };

  const deleteSkill = (id: string) => {
    const remaining = skills.filter((s) => s.id !== id);
    onSkillsChange(remaining);
    if (selectedSkillId === id) setSelectedSkillId(remaining[0]?.id ?? '');
    playSfx('ui_toggle_off');
  };

  const updateOrchestrator = (patch: Partial<OrchestratorConfig>) =>
    onOrchestratorChange({ ...orchestrator, ...patch });

  const updateLlm = (patch: Partial<LlmTuningConfig>) => {
    const nextLlm: LlmTuningConfig = { ...(orchestrator.llm ?? {}), ...patch };
    for (const key of Object.keys(nextLlm) as Array<keyof LlmTuningConfig>) {
      if (nextLlm[key] === undefined) delete nextLlm[key];
    }
    onOrchestratorChange({
      ...orchestrator,
      llm: Object.keys(nextLlm).length > 0 ? nextLlm : undefined,
    });
  };

  const resetLlmDefaults = () => {
    unlockSfx();
    playSfx('ui_click');
    onOrchestratorChange({ ...orchestrator, llm: undefined });
  };

  const exportConfig = () => {
    const payload = JSON.stringify({ skills, orchestrator }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'multi-agent-config.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setImportNotice({ ok: true, text: '已匯出設定檔 multi-agent-config.json' });
  };

  const handleImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result)) as {
          skills?: SkillPersona[];
          orchestrator?: OrchestratorConfig;
        };
        if (!Array.isArray(data.skills) || !data.orchestrator) {
          throw new Error('缺少 skills 或 orchestrator 欄位');
        }
        onSkillsChange(data.skills);
        onOrchestratorChange(data.orchestrator);
        setSelectedSkillId(data.skills[0]?.id ?? '');
        setImportNotice({ ok: true, text: `已匯入 ${data.skills.length} 位角色與主持人設定` });
      } catch (err) {
        setImportNotice({
          ok: false,
          text: `匯入失敗：${err instanceof Error ? err.message : 'JSON 格式不正確'}`,
        });
      }
    };
    reader.readAsText(file);
    event.target.value = ''; // 允許連續匯入同一檔案
  };

  const selectedSkill = skills.find((s) => s.id === selectedSkillId) ?? skills[0] ?? null;
  const activeKeyConfig =
    apiKeys.find((config) => config.provider === activeProvider) ?? {
      provider: activeProvider,
      apiKey: '',
      defaultModel: '',
    };
  const globalKeyConfig = apiKeys.find((config) => config.provider === orchestrator.provider);
  const globalKeyReady = Boolean(globalKeyConfig?.apiKey.trim());
  const globalModel = globalKeyConfig?.defaultModel.trim() || orchestrator.model.trim();
  const configuredKeysCount = apiKeys.filter((k) => k.apiKey.trim().length > 0).length;
  const enabledSkillsCount = skills.filter((s) => s.enabled).length;
  const llm = orchestrator.llm;
  const reasoningLevel: ReasoningLevel = llm?.reasoningLevel ?? 'default';
  const templateThinkingMode: TemplateThinkingMode = llm?.chatTemplateThinking ?? 'default';
  const tempMode: TemperatureMode = resolveTemperatureMode(llm);
  const unifiedTemp = llm?.unifiedTemperature ?? orchestrator.temperature;
  const researchTemp = llm?.researchTemperature ?? 0.2;
  const includeThoughts = llm?.includeThoughts !== false;
  const tempBlocked = isTemperatureBlockedByReasoning(orchestrator.provider, globalModel, llm);
  let extraBodyError: string | null = null;
  let parsedExtraBody: Record<string, unknown> | undefined;
  try {
    parsedExtraBody = parseExtraBodyJson(llm?.extraBodyJson);
  } catch (err) {
    extraBodyError = err instanceof Error ? err.message : String(err);
  }
  const effectivePreview = {
    provider: orchestrator.provider,
    model: globalModel || '(未指定)',
    providerOptions: getReasoningProviderOptions(orchestrator.provider, globalModel, llm) ?? '(無)',
    sampling: {
      researcher: buildCallSamplingSettings(orchestrator.provider, globalModel, llm, researchTemp),
      subagentExample: buildCallSamplingSettings(
        orchestrator.provider,
        globalModel,
        llm,
        selectedSkill?.temperature ?? 0.7,
      ),
      orchestrator: buildCallSamplingSettings(
        orchestrator.provider,
        globalModel,
        llm,
        orchestrator.temperature,
      ),
    },
    ...(orchestrator.provider === 'openai-compatible'
      ? {
          openAICompatibleBodyPatch: {
            ...(templateThinkingMode !== 'default'
              ? { chat_template_kwargs: { thinking: templateThinkingMode === 'true' } }
              : {}),
            ...(parsedExtraBody ?? {}),
          },
        }
      : {}),
  };

  const llmBadge =
    reasoningLevel !== 'default'
      ? reasoningLevel
      : templateThinkingMode !== 'default'
        ? `tpl:${templateThinkingMode}`
        : '預設';

  const navItems: Array<{ id: Tab; label: string; badge: string }> = [
    { id: 'keys', label: 'API 金鑰與模型', badge: `${configuredKeysCount}/4` },
    { id: 'llm', label: 'LLM 參數與思考', badge: llmBadge },
    { id: 'skills', label: '分析角色', badge: `${enabledSkillsCount}/${skills.length}` },
    {
      id: 'orchestrator',
      label: '主持人指令',
      badge: orchestrator.name.trim() || '主持人',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeDialog();
      }}
    >
      <div className="rpg-frame-gold flex h-[min(86vh,760px)] w-full max-w-4xl flex-col overflow-hidden rounded-none bg-[var(--aw-bg-panel)]">
        {/* Sticky topbar */}
        <div className="bb-topbar flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <span className="tabular-nums-mono text-sm font-bold text-[var(--aw-accent-gold-hi)]">
            系統設定
          </span>
          <div className="flex items-center gap-2">
            <span className="tabular-nums-mono inline-flex max-w-[320px] items-center gap-1.5 truncate border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-2 py-0.5 text-[11px] text-[var(--aw-accent-sky)]">
              <span
                className={`h-2 w-2 shrink-0 ${
                  globalKeyReady ? 'bg-[var(--aw-accent-jade)]' : 'bg-[var(--aw-accent-crimson)]'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">
                {PROVIDER_LABELS[orchestrator.provider]} · {globalModel || '未指定模型'}
              </span>
            </span>
            <button
              type="button"
              onClick={closeDialog}
              aria-label="關閉設定"
              title="關閉設定（ESC）"
              className="flex items-center gap-1 text-[var(--aw-text-muted)] hover:text-[var(--aw-text-primary)]"
            >
              <span className="tabular-nums-mono hidden text-[10px] sm:inline">ESC</span>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left navigation rail */}
          <div className="flex shrink-0 flex-col border-b border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] md:w-52 md:border-b-0 md:border-r">
            <nav className="flex flex-wrap gap-1 p-2 md:flex-col md:flex-nowrap">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-l-2 px-2.5 py-1.5 text-left text-xs transition-colors md:w-full ${
                    tab === item.id
                      ? 'border-l-[var(--aw-accent-gold)] bg-[var(--aw-bg-elevated)] text-[var(--aw-accent-gold-hi)]'
                      : 'border-l-transparent text-[var(--aw-text-muted)] hover:bg-[var(--aw-bg-hover)]/60 hover:text-[var(--aw-text-primary)]'
                  }`}
                >
                  <span className="shrink-0 whitespace-nowrap font-medium leading-snug">
                    {item.label}
                  </span>
                  <span
                    title={item.badge}
                    className="tabular-nums-mono min-w-0 max-w-full truncate border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-1.5 py-0.5 text-[10px] text-[var(--aw-text-secondary)]"
                  >
                    {item.badge}
                  </span>
                </button>
              ))}
            </nav>
            <div className="mt-auto border-t border-[var(--aw-border-dim)] p-3">
              <div className="flex flex-wrap gap-2 md:flex-col">
                <button
                  type="button"
                  onClick={exportConfig}
                  className="rpg-btn flex items-center justify-center gap-1 rounded-none bg-[var(--aw-bg-elevated)] px-2.5 py-1 text-xs text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)]"
                >
                  <Download className="h-3.5 w-3.5" /> 匯出 JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rpg-btn flex items-center justify-center gap-1 rounded-none bg-[var(--aw-bg-elevated)] px-2.5 py-1 text-xs text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)]"
                >
                  <Upload className="h-3.5 w-3.5" /> 匯入 JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>
              {importNotice && (
                <p
                  className={`mt-2 break-words text-[10px] leading-snug ${
                    importNotice.ok
                      ? 'text-[var(--aw-accent-jade-text)]'
                      : 'text-[var(--aw-accent-crimson-text)]'
                  }`}
                >
                  {importNotice.text}
                </p>
              )}
              <p className="mt-2 hidden text-[10px] leading-relaxed text-[var(--aw-text-muted)] md:block">
                備份 Skills 與主持人（不含 Key）
              </p>
            </div>
          </div>

          {/* Right scrollable content */}
          <div className="min-w-0 flex-1 overflow-y-auto bg-[var(--aw-bg-void)] p-4 sm:p-5">
            {tab === 'keys' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] px-3 py-2 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[var(--aw-text-secondary)]">
                      目前對話使用：
                      <span className="ml-1 font-bold text-[var(--aw-accent-gold-hi)]">
                        {PROVIDER_LABELS[orchestrator.provider]}
                      </span>
                      <span className="tabular-nums-mono ml-1.5 text-[var(--aw-accent-sky)]">
                        · {globalModel || '未指定模型'}
                      </span>
                    </p>
                    <p className="text-[11px] text-[var(--aw-text-muted)]">
                      所有 Subagents 與主持人共用此處連線設定；API Key 會自動同步到本機伺服器 .data/settings.json（單一檔案，方便發布）。
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => switchTab('llm')}
                      className="rpg-btn shrink-0 rounded-none border-[var(--aw-accent-gold)]/50 bg-[var(--aw-bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--aw-accent-gold-hi)] hover:border-[var(--aw-accent-gold)]"
                    >
                      思考層級 / LLM 參數 →
                    </button>
                    <span
                      className={`tabular-nums-mono shrink-0 border px-2 py-0.5 text-[10px] font-semibold ${
                        globalKeyReady
                          ? 'border-[var(--aw-accent-jade)] bg-[var(--aw-accent-jade)]/10 text-[var(--aw-accent-jade-text)]'
                          : 'border-[var(--aw-accent-crimson)] bg-[var(--aw-accent-crimson)]/10 text-[var(--aw-accent-crimson-text)]'
                      }`}
                    >
                      {globalKeyReady ? '金鑰已就緒' : '未設定金鑰'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(Object.keys(PROVIDER_LABELS) as ProviderType[]).map((provider) => {
                    const config = apiKeys.find((k) => k.provider === provider);
                    const configured = (config?.apiKey.trim().length ?? 0) > 0;
                    const active = activeProvider === provider;
                    const isCurrentGlobal = provider === orchestrator.provider;
                    return (
                      <button
                        key={provider}
                        type="button"
                        onClick={() => {
                          unlockSfx();
                          playSfx('ui_click');
                          setActiveProvider(provider);
                        }}
                        className={`flex flex-col gap-1 border px-2.5 py-2 text-left text-[11px] transition-colors ${
                          active
                            ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-bg-elevated)] text-[var(--aw-text-primary)]'
                            : 'border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)] text-[var(--aw-text-secondary)] hover:border-[var(--aw-border-strong)]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 ${
                              configured ? 'bg-[var(--aw-accent-jade)]' : 'bg-[var(--aw-text-muted)] opacity-40'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium">{PROVIDER_LABELS[provider]}</span>
                        </span>
                        <span className="flex flex-wrap items-center gap-1">
                          {isCurrentGlobal && (
                            <span className="tabular-nums-mono border border-[var(--aw-accent-gold)]/50 bg-[var(--aw-accent-gold)]/10 px-1 text-[9px] font-semibold text-[var(--aw-accent-gold-hi)]">
                              使用中
                            </span>
                          )}
                          <span className="tabular-nums-mono text-[10px] text-[var(--aw-text-muted)]">
                            {configured ? '已填金鑰' : '未設定'}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <SectionCard
                  title={`連線設定 · ${PROVIDER_LABELS[activeProvider]}`}
                  right={
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {activeProvider !== orchestrator.provider && activeKeyConfig.apiKey.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => activateProvider(activeProvider)}
                          className="rpg-btn flex items-center gap-1 rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] px-2.5 py-1 text-xs font-semibold text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)]"
                        >
                          切換使用此 Provider
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void loadModels(activeProvider)}
                        disabled={loadingModels === activeProvider}
                        className="rpg-btn flex items-center gap-1 rounded-none bg-[var(--aw-bg-panel)] px-2 py-1 text-xs text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)] disabled:opacity-50"
                      >
                        {loadingModels === activeProvider ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        載入模型清單
                      </button>
                      <button
                        type="button"
                        onClick={() => void testKey(activeProvider)}
                        disabled={testing === activeProvider}
                        className="rpg-btn flex items-center gap-1 rounded-none bg-[var(--aw-bg-panel)] px-2 py-1 text-xs text-[var(--aw-text-secondary)] hover:bg-[var(--aw-bg-hover)] hover:text-[var(--aw-text-primary)] disabled:opacity-50"
                      >
                        {testing === activeProvider ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <PlugZap className="h-3 w-3" />
                        )}
                        測試連線
                      </button>
                    </div>
                  }
                >
                  {activeProvider !== orchestrator.provider && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--aw-accent-gold)]/40 bg-[var(--aw-accent-gold)]/10 px-2.5 py-1.5 text-[11px]">
                      <span className="text-[var(--aw-text-secondary)]">
                        {activeKeyConfig.apiKey.trim()
                          ? `目前對話仍使用「${PROVIDER_LABELS[orchestrator.provider]}」。若要改用 ${PROVIDER_LABELS[activeProvider]}，請按右方「切換使用此 Provider」。`
                          : `目前編輯中的是「${PROVIDER_LABELS[activeProvider]}」；填入 API Key 後即可切換使用。`}
                      </span>
                    </div>
                  )}
                  <KeyRow
                    key={activeProvider}
                    config={activeKeyConfig}
                    onChange={(patch) => updateKey(activeProvider, patch)}
                    result={testResults[activeProvider]}
                    models={modelLists[activeProvider] ?? []}
                    modelError={modelErrors[activeProvider]}
                    onLoadModels={() => void loadModels(activeProvider)}
                    loadingModels={loadingModels === activeProvider}
                  />
                </SectionCard>
              </div>
            )}

            {tab === 'llm' && (
              <div className="space-y-3">
                <SectionCard
                  title="01 思考／推理層級（Thinking / Reasoning）"
                  right={
                    <button
                      type="button"
                      onClick={resetLlmDefaults}
                      className="rpg-btn rounded-none bg-[var(--aw-bg-panel)] px-2 py-0.5 text-[11px] text-[var(--aw-text-secondary)] hover:text-[var(--aw-text-primary)]"
                    >
                      恢復預設（不主動覆寫）
                    </button>
                  }
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <LabeledField
                      label="思考強度 / 層級（Reasoning Level）"
                      hint="OpenAI → reasoningEffort｜Google → thinkingLevel / budget｜Anthropic → thinking + effort｜OpenAI-Compatible → reasoning_effort"
                    >
                      <select
                        className={inputCls}
                        value={reasoningLevel}
                        onChange={(e) => {
                          const val = e.target.value as ReasoningLevel;
                          updateLlm({ reasoningLevel: val === 'default' ? undefined : val });
                        }}
                      >
                        <option value="default">模型／端點預設（不主動覆寫）</option>
                        <option value="off">關閉推理（off / none）</option>
                        <option value="minimal">極輕量（minimal）</option>
                        <option value="low">低（low）</option>
                        <option value="medium">中（medium）</option>
                        <option value="high">高（high）</option>
                        <option value="xhigh">極高（xhigh）</option>
                        <option value="max">最高（max）</option>
                      </select>
                    </LabeledField>

                    <LabeledField
                      label="思考 Token 預算（Thinking Budget，選填）"
                      hint="留空＝不設限；適用於 Google Gemini 2.5（0=關閉）與 Anthropic budgetTokens（通常 ≥1024）"
                    >
                      <input
                        type="number"
                        min={0}
                        step={256}
                        className={`${inputCls} tabular-nums-mono`}
                        value={llm?.thinkingBudgetTokens ?? ''}
                        placeholder="留空＝依層級或模型預設"
                        onChange={(e) => {
                          const v = e.target.value;
                          updateLlm({
                            thinkingBudgetTokens:
                              v === '' ? undefined : Math.max(0, Math.floor(Number(v))),
                          });
                        }}
                      />
                    </LabeledField>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <LabeledField
                      label="OpenAI-Compatible 模板 Thinking 開關"
                      hint="對應請求 body 的 chat_template_kwargs.thinking（NVIDIA NIM 的 nemotron 預設為 true，設 false 可免除長思考直接輸出）"
                    >
                      <select
                        className={inputCls}
                        value={templateThinkingMode}
                        onChange={(e) => {
                          const val = e.target.value as TemplateThinkingMode;
                          updateLlm({ chatTemplateThinking: val === 'default' ? undefined : val });
                        }}
                      >
                        <option value="default">不送出（依端點預設）</option>
                        <option value="false">明確關閉（thinking: false）</option>
                        <option value="true">明確開啟（thinking: true）</option>
                      </select>
                    </LabeledField>

                    <div className="flex flex-col justify-center space-y-1.5 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-3 py-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--aw-text-primary)]">
                        <input
                          type="checkbox"
                          checked={includeThoughts}
                          onChange={(e) =>
                            updateLlm({ includeThoughts: e.target.checked ? undefined : false })
                          }
                          className="accent-[var(--aw-accent-gold)]"
                        />
                        <span>在介面顯示「推理過程」抽屜</span>
                      </label>
                      <span className="text-[11px] leading-snug text-[var(--aw-text-muted)]">
                        同時控制 Google includeThoughts、OpenAI reasoningSummary、Anthropic display，以及 OpenAI-Compatible 的 reasoning_content / &lt;think&gt; 擷取。
                      </span>
                    </div>
                  </div>
                </SectionCard>

                <SectionCard title="02 Temperature（全系統唯一設定入口）">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'default', label: '模型預設（不傳）' },
                        { id: 'unified', label: '全域統一溫度' },
                        { id: 'per-role', label: '依角色微調' },
                      ] as Array<{ id: TemperatureMode; label: string }>
                    ).map((opt) => {
                      const active = tempMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            unlockSfx();
                            playSfx('ui_click');
                            updateLlm({
                              temperatureMode: opt.id,
                              sendTemperature: opt.id === 'default' ? false : undefined,
                            });
                          }}
                          className={`border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[var(--aw-accent-gold)] bg-[var(--aw-bg-elevated)] text-[var(--aw-accent-gold-hi)]'
                              : 'border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] text-[var(--aw-text-secondary)] hover:border-[var(--aw-border-strong)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {tempMode === 'default' ? (
                    <p className="border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] px-3 py-2 text-[11px] text-[var(--aw-text-muted)]">
                      目前省略 temperature 欄位，完全交由模型與端點決定預設值。
                    </p>
                  ) : tempBlocked ? (
                    <p className="border border-[var(--aw-accent-gold)]/50 bg-[var(--aw-accent-gold)]/10 px-3 py-2 text-[11px] text-[var(--aw-accent-gold-hi)]">
                      注意：目前的模型／思考設定（OpenAI o*/gpt-5 啟用推理，或 Anthropic 啟用 Thinking）不允許自訂 temperature，請求時會自動省略以避免 400 錯誤。
                    </p>
                  ) : tempMode === 'unified' ? (
                    <div className="border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] p-3">
                      <label className="block space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--aw-text-secondary)]">
                            全域 Temperature（研究員、全體角色、主持人共用）
                          </span>
                          <span className="tabular-nums-mono font-bold text-[var(--aw-accent-gold-hi)]">
                            {unifiedTemp.toFixed(1)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={0.1}
                          value={unifiedTemp}
                          onChange={(e) => updateLlm({ unifiedTemperature: Number(e.target.value) })}
                          className="w-full accent-[var(--aw-accent-gold)]"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-2 border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] p-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="tabular-nums-mono text-xs font-medium text-[var(--aw-text-secondary)]">
                            研究員：{researchTemp.toFixed(1)}
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.1}
                            value={researchTemp}
                            onChange={(e) => updateLlm({ researchTemperature: Number(e.target.value) })}
                            className="w-full accent-[var(--aw-accent-gold)]"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="tabular-nums-mono text-xs font-medium text-[var(--aw-text-secondary)]">
                            {orchestrator.name || '主持人'}：{orchestrator.temperature.toFixed(1)}
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.1}
                            value={orchestrator.temperature}
                            onChange={(e) => updateOrchestrator({ temperature: Number(e.target.value) })}
                            className="w-full accent-[var(--aw-accent-gold)]"
                          />
                        </label>
                        {skills.map((skill) => (
                          <label key={skill.id} className="block space-y-1">
                            <span className="tabular-nums-mono flex items-center gap-1.5 text-xs font-medium text-[var(--aw-text-secondary)]">
                              <span
                                className="inline-block h-2 w-2 shrink-0"
                                style={{ backgroundColor: skill.color }}
                              />
                              <span className="truncate">{skill.name || '未命名角色'}</span>
                              {!skill.enabled && (
                                <span className="text-[10px] text-[var(--aw-text-muted)]">（停用）</span>
                              )}
                              <span>：{skill.temperature.toFixed(1)}</span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={2}
                              step={0.1}
                              value={skill.temperature}
                              onChange={(e) => updateSkill(skill.id, { temperature: Number(e.target.value) })}
                              className="w-full accent-[var(--aw-accent-gold)]"
                            />
                          </label>
                        ))}
                      </div>
                      <p className="text-[11px] text-[var(--aw-text-muted)]">
                        實際有效：一般模型 0.0 偏穩定、0.7–1.0 較多元；Anthropic 上限為 1.0。
                      </p>
                    </div>
                  )}
                </SectionCard>

                <SectionCard title="03 輸出上限與進階採樣參數">

                  <div className="grid gap-3 sm:grid-cols-3">
                    <LabeledField label="Top-P（0–1，選填）" hint="留空＝端點預設">
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.05}
                        className={`${inputCls} tabular-nums-mono`}
                        value={llm?.topP ?? ''}
                        placeholder="端點預設"
                        onChange={(e) => {
                          const v = e.target.value;
                          updateLlm({
                            topP: v === '' ? undefined : Math.min(1, Math.max(0, Number(v))),
                          });
                        }}
                      />
                    </LabeledField>
                    <LabeledField label="Top-K（≥1，選填）" hint="主要適用 Google / Anthropic / 相容端點">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        className={`${inputCls} tabular-nums-mono`}
                        value={llm?.topK ?? ''}
                        placeholder="端點預設"
                        onChange={(e) => {
                          const v = e.target.value;
                          updateLlm({
                            topK: v === '' ? undefined : Math.max(1, Math.floor(Number(v))),
                          });
                        }}
                      />
                    </LabeledField>
                    <LabeledField label="Max Output Tokens（選填）" hint="留空＝完全不限制">
                      <input
                        type="number"
                        min={1}
                        step={256}
                        className={`${inputCls} tabular-nums-mono`}
                        value={llm?.maxOutputTokens ?? ''}
                        placeholder="不限制"
                        onChange={(e) => {
                          const v = e.target.value;
                          updateLlm({
                            maxOutputTokens: v === '' ? undefined : Math.max(1, Math.floor(Number(v))),
                          });
                        }}
                      />
                    </LabeledField>
                    <LabeledField label="Presence Penalty（-2–2）" hint="留空＝端點預設">
                      <input
                        type="number"
                        min={-2}
                        max={2}
                        step={0.1}
                        className={`${inputCls} tabular-nums-mono`}
                        value={llm?.presencePenalty ?? ''}
                        placeholder="端點預設"
                        onChange={(e) => {
                          const v = e.target.value;
                          updateLlm({
                            presencePenalty: v === '' ? undefined : Math.min(2, Math.max(-2, Number(v))),
                          });
                        }}
                      />
                    </LabeledField>
                    <LabeledField label="Frequency Penalty（-2–2）" hint="留空＝端點預設">
                      <input
                        type="number"
                        min={-2}
                        max={2}
                        step={0.1}
                        className={`${inputCls} tabular-nums-mono`}
                        value={llm?.frequencyPenalty ?? ''}
                        placeholder="端點預設"
                        onChange={(e) => {
                          const v = e.target.value;
                          updateLlm({
                            frequencyPenalty: v === '' ? undefined : Math.min(2, Math.max(-2, Number(v))),
                          });
                        }}
                      />
                    </LabeledField>
                    <LabeledField label="Seed（整數，選填）" hint="留空＝隨機">
                      <input
                        type="number"
                        step={1}
                        className={`${inputCls} tabular-nums-mono`}
                        value={llm?.seed ?? ''}
                        placeholder="隨機"
                        onChange={(e) => {
                          const v = e.target.value;
                          updateLlm({
                            seed: v === '' ? undefined : Math.trunc(Number(v)),
                          });
                        }}
                      />
                    </LabeledField>
                  </div>
                </SectionCard>

                <SectionCard title="04 執行逾時（秒，0 = 不逾時）">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <LabeledField
                      label="研究員 / Subagent 逾時（秒，0=不逾時）"
                      hint="留空：一般 180 秒 / 聯網 300 秒"
                    >
                      <input
                        type="number"
                        min={0}
                        className={`${inputCls} tabular-nums-mono`}
                        value={orchestrator.subagentTimeoutSec ?? ''}
                        placeholder="180 / 300"
                        onChange={(e) =>
                          updateOrchestrator({
                            subagentTimeoutSec:
                              e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                    </LabeledField>
                    <LabeledField label="主持人逾時（秒，0=不逾時）" hint="留空：預設 300 秒">
                      <input
                        type="number"
                        min={0}
                        className={`${inputCls} tabular-nums-mono`}
                        value={orchestrator.orchestratorTimeoutSec ?? ''}
                        placeholder="300"
                        onChange={(e) =>
                          updateOrchestrator({
                            orchestratorTimeoutSec:
                              e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                          })
                        }
                      />
                    </LabeledField>
                  </div>
                </SectionCard>

                <details className="border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)]">
                  <summary className="bb-pane-head tabular-nums-mono cursor-pointer select-none px-3.5 py-2 text-xs font-bold tracking-wider text-[var(--aw-accent-gold)]">
                    05 進階：OpenAI-Compatible 額外 JSON 與實際送出預覽
                  </summary>
                  <div className="space-y-3 p-3.5">
                    <LabeledField
                      label="附加請求 Body JSON（僅 OpenAI-Compatible 生效，會合併進 JSON body）"
                      hint='例：{"chat_template_kwargs":{"enable_thinking":false},"min_p":0.05}'
                    >
                      <textarea
                        className={`${inputCls} tabular-nums-mono min-h-20 text-xs`}
                        value={llm?.extraBodyJson ?? ''}
                        placeholder='{"chat_template_kwargs": {"thinking": false}}'
                        onChange={(e) =>
                          updateLlm({ extraBodyJson: e.target.value === '' ? undefined : e.target.value })
                        }
                      />
                    </LabeledField>
                    {extraBodyError && (
                      <p className="text-xs text-[var(--aw-accent-crimson-text)]">{extraBodyError}</p>
                    )}
                    <div className="space-y-1">
                      <span className="block text-xs font-medium text-[var(--aw-text-secondary)]">
                        目前實際送出參數預覽
                      </span>
                      <pre className="tabular-nums-mono max-h-60 overflow-auto border border-[var(--aw-border-dim)] bg-[var(--aw-bg-void)] p-2.5 text-[11px] leading-relaxed text-[var(--aw-text-secondary)]">
                        {JSON.stringify(effectivePreview, null, 2)}
                      </pre>
                    </div>
                  </div>
                </details>
              </div>
            )}

            {tab === 'skills' && (
              <div className="grid gap-4 md:grid-cols-[220px_1fr]">
                <div className="flex flex-col border border-[var(--aw-border-dim)] bg-[var(--aw-bg-panel)]">
                  <div className="bb-pane-head flex items-center justify-between gap-2 p-2.5">
                    <span className="tabular-nums-mono text-[11px] font-bold text-[var(--aw-accent-gold)]">
                      角色清單 ({skills.length})
                    </span>
                    <button
                      type="button"
                      onClick={addSkill}
                      className="flex items-center gap-0.5 text-[11px] font-semibold text-[var(--aw-accent-gold)] hover:text-[var(--aw-accent-gold-hi)]"
                    >
                      <Plus className="h-3 w-3" /> 新增
                    </button>
                  </div>
                  <div className="max-h-60 divide-y divide-[var(--aw-border-dim)] overflow-y-auto md:max-h-[460px]">
                    {skills.map((skill) => {
                      const active = selectedSkill?.id === skill.id;
                      return (
                        <div
                          key={skill.id}
                          className={`flex items-center gap-2 px-2.5 py-1.5 ${
                            active ? 'bg-[var(--aw-bg-elevated)]' : 'hover:bg-[var(--aw-bg-hover)]/60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={skill.enabled}
                            onChange={(e) => toggleSkillEnabled(skill, e.target.checked)}
                            aria-label={`啟用 ${skill.name}`}
                            className="accent-[var(--aw-accent-gold)]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              unlockSfx();
                              playSfx('ui_click');
                              setSelectedSkillId(skill.id);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <PixelAvatar seed={skill.id} color={skill.color} size={16} />
                            <span
                              className={`truncate text-xs ${
                                active
                                  ? 'font-semibold text-[var(--aw-accent-gold-hi)]'
                                  : 'text-[var(--aw-text-primary)]'
                              }`}
                            >
                              {skill.name || '未命名角色'}
                            </span>
                            {skill.folderPath?.trim() && (
                              <span title="已掛載資料夾" className="shrink-0 text-[10px] text-[var(--aw-accent-gold)]">
                                📁
                              </span>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="min-w-0">
                  {selectedSkill ? (
                    <SkillDetailEditor
                      key={selectedSkill.id}
                      skill={selectedSkill}
                      onChange={(patch) => updateSkill(selectedSkill.id, patch)}
                      onDelete={() => deleteSkill(selectedSkill.id)}
                    />
                  ) : (
                    <div className="border border-dashed border-[var(--aw-border-dim)] px-4 py-8 text-center text-xs text-[var(--aw-text-muted)]">
                      請點選左側角色或新增分析角色。
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'orchestrator' && (
              <div className="space-y-3">
                <SectionCard title="主持人身分與彙整指令">
                  <LabeledField label="主持人名稱">
                    <input
                      className={inputCls}
                      value={orchestrator.name}
                      onChange={(e) => updateOrchestrator({ name: e.target.value })}
                    />
                  </LabeledField>
                  <LabeledField label="System Prompt（主持人指令）">
                    <textarea
                      className={`${inputCls} min-h-80`}
                      value={orchestrator.systemPrompt}
                      onChange={(e) => updateOrchestrator({ systemPrompt: e.target.value })}
                    />
                  </LabeledField>
                </SectionCard>
              </div>
            )}
          </div>
        </div>

        {/* Sticky footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--aw-border-dim)] bg-[var(--aw-bg-elevated)] px-5 py-2.5">
          <span className="text-xs text-[var(--aw-text-muted)]">
            所有變更即時儲存並自動同步到後端 .data/settings.json
          </span>
          <button
            type="button"
            onClick={closeDialog}
            className="rpg-btn rounded-none border-[var(--aw-accent-gold)] bg-[var(--aw-accent-gold)] px-4 py-1.5 text-xs font-bold text-[var(--aw-accent-contrast)] hover:bg-[var(--aw-accent-gold-hi)]"
          >
            完成並關閉
          </button>
        </div>
      </div>
    </div>
  );
}
