// 前後端共用型別契約（唯一真相來源）。
// 修改此檔必須同步更新所有引用處並通過 `npx tsc --noEmit`（見計畫第八節禁令 9）。

export type ProviderType = 'openai' | 'anthropic' | 'google' | 'openai-compatible';

export interface ProviderKeyConfig {
  provider: ProviderType;
  apiKey: string;
  baseUrl?: string;
  defaultModel: string;
}

export interface SkillPersona {
  id: string;
  name: string;
  roleSummary: string;
  systemPrompt: string;
  /**
   * 選填：掛載本機資料夾（絕對路徑）。伺服器端會完整讀取其中的文字檔
   * （.md/.markdown/.txt/.json/.csv/.yml/.yaml，深度 5）
   * 附加在該 Subagent 的 system prompt 後方。僅伺服器端讀取，前端不碰檔案系統。
   */
  folderPath?: string;
  // 注意：所有 Agent（Subagents 與主持人）一律共用「全域模型 / 主持人」設定的同一個
  // Provider + 模型（見 OrchestratorConfig）；Skill 不再各自選模型（2026-12-07 需求變更）。
  temperature: number;
  color: string;
  enabled: boolean;
}

export type ReasoningLevel = 'default' | 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type TemplateThinkingMode = 'default' | 'false' | 'true';
export type TemperatureMode = 'default' | 'unified' | 'per-role';

/**
 * 全域 LLM 推論與採樣參數（全由 UI 控制，不在後端隱藏覆寫）。
 * 未填寫的欄位代表「不主動傳送該參數，交給模型／端點預設」。
 */
export interface LlmTuningConfig {
  /** 思考／推理層級（default = 不主動傳送，依端點預設） */
  reasoningLevel?: ReasoningLevel;
  /** 是否在 UI 顯示思考過程（Google includeThoughts / OpenAI reasoningSummary / Anthropic display / OpenAI-Compatible reasoning_content） */
  includeThoughts?: boolean;
  /** 思考 Token 預算（選填；Google thinkingBudget / Anthropic thinking.budgetTokens） */
  thinkingBudgetTokens?: number;
  /** OpenAI-Compatible chat_template_kwargs.thinking 開關（default = 不注入） */
  chatTemplateThinking?: TemplateThinkingMode;
  /** Temperature 模式：default = 不傳送、unified = 全域單一溫度、per-role = 依角色微調 */
  temperatureMode?: TemperatureMode;
  /** temperatureMode === 'unified' 時使用的全域統一溫度 */
  unifiedTemperature?: number;
  /** 相容舊欄位：是否傳送自訂 temperature（false 等同 temperatureMode === 'default'） */
  sendTemperature?: boolean;
  /** 固定角色「研究員」的 temperature（未填預設 0.2） */
  researchTemperature?: number;
  /** 輸出 Token 上限（選填；留空不限制） */
  maxOutputTokens?: number;
  /** Top-P（0–1，選填） */
  topP?: number;
  /** Top-K（正整數，選填） */
  topK?: number;
  /** Presence Penalty（-2–2，選填） */
  presencePenalty?: number;
  /** Frequency Penalty（-2–2，選填） */
  frequencyPenalty?: number;
  /** Seed（整數，選填） */
  seed?: number;
  /** OpenAI-Compatible 額外 JSON 請求欄位（選填，需為合法 JSON 物件） */
  extraBodyJson?: string;
}

export interface OrchestratorConfig {
  name: string;
  systemPrompt: string;
  /** 全域 Provider：所有 Subagents 與主持人都使用此 Provider + model */
  provider: ProviderType;
  /** 全域模型（留空用該 Provider 的 defaultModel） */
  model: string;
  temperature: number;
  /** Subagent 執行逾時秒數；0 = 不逾時。未設定時用預設（聯網 300 / 一般 180） */
  subagentTimeoutSec?: number;
  /** 主持人彙整逾時秒數；0 = 不逾時。預設 300 */
  orchestratorTimeoutSec?: number;
  /** 全域 LLM 參數（思考層級、採樣參數、端點選項） */
  llm?: LlmTuningConfig;
}

export type SubagentStatus = 'pending' | 'running' | 'done' | 'error';
export type OrchestratorStatus = 'idle' | 'running' | 'done' | 'error';
export type ResearchStatus = 'idle' | 'running' | 'done' | 'error' | 'skipped';

/**
 * 固定角色「研究員」的前置研究結果：在平行分析開始前，
 * 根據使用者問題聯網蒐集資料，提供給所有角色與主持人參考。
 */
export interface ResearchOutput {
  status: ResearchStatus;
  content: string;
  /** 模型回傳的推理（thinking）過程，串流累加；僅推理模型會有內容 */
  thinking?: string;
  errorMessage?: string;
  durationMs?: number;
  /** 連網統計：證明研究員「真的有連網」，以及是否啟用強制模式 */
  toolStats?: ResearchToolStats;
}

/** 研究員連網統計（伺服器端監控結果，隨 research_done / research_error 事件回傳） */
export interface ResearchToolStats {
  webSearchCalls: number;
  webFetchCalls: number;
  toolErrors: number;
  /** true = 模型未主動成功搜尋，由伺服器強制連網補救 */
  forced: boolean;
  /** 實際嘗試搜尋的關鍵字清單 */
  queries?: string[];
  /** 實際取得的來源清單（最多 8 筆） */
  sources?: Array<{ title: string; url: string }>;
  /** 搜尋或工具失敗的簡短原因 */
  failureReason?: string;
}

export interface SubagentOutput {
  skillId: string;
  skillName: string;
  status: SubagentStatus;
  content: string;
  /** 模型回傳的推理（thinking）過程，串流累加；僅推理模型會有內容 */
  thinking?: string;
  errorMessage?: string;
  durationMs?: number;
  /** 此角色自己的連網結果；每位角色獨立追蹤，不共用研究員的統計 */
  toolStats?: ResearchToolStats;
}

/**
 * 送往下一輪的歷史。user / orchestrator 對所有 Agent 共用；
 * subagent 帶 skillId，伺服器端只回給同一位角色，避免角色互相汙染。
 */
export type HistoryItem =
  | { role: 'user'; content: string }
  | { role: 'orchestrator'; content: string }
  | { role: 'subagent'; skillId: string; content: string };

/** 對話圖片附件：只存 metadata（實體檔案在伺服器 .data/uploads/，經 /api/files 取用） */
export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  url: string;
}

export interface ChatTurn {
  id: string;
  userMessage: string;
  selectedSkillIds: string[];
  attachments: AttachmentMeta[];
  /** 固定角色「研究員」的前置研究（舊資料可能沒有此欄位） */
  research?: ResearchOutput;
  subagentOutputs: SubagentOutput[];
  orchestratorContent: string;
  /** 主持人的推理（thinking）過程，串流累加；僅推理模型會有內容 */
  orchestratorThinking?: string;
  orchestratorStatus: OrchestratorStatus;
  orchestratorError?: string;
  createdAt: number;
}

export interface ChatSession {
  id: string;
  title: string;
  turns: ChatTurn[];
  updatedAt: number;
}

/** 前端 -> 後端：單輪編排請求（attachments 僅含當輪圖片，歷史輪次不回送圖片） */
export interface RoundRequest {
  userMessage: string;
  history: HistoryItem[];
  attachments?: AttachmentMeta[];
  skills: SkillPersona[];
  orchestrator: OrchestratorConfig;
  apiKeys: ProviderKeyConfig[];
  /** 開啟後本輪 Subagents 可使用 webSearch / webFetch 工具（伺服器端執行） */
  webEnabled?: boolean;
}

/** 後端 -> 前端：SSE 事件契約 */
export type RoundEvent =
  | { type: 'research_start'; reason?: string }
  | { type: 'research_delta'; delta: string }
  | { type: 'research_thinking'; delta: string }
  | { type: 'research_done'; content: string; durationMs: number; toolStats?: ResearchToolStats }
  | { type: 'research_error'; errorMessage: string; durationMs: number; toolStats?: ResearchToolStats }
  | { type: 'research_skipped'; reason: string }
  | { type: 'subagent_start'; skillId: string }
  | { type: 'subagent_delta'; skillId: string; delta: string }
  | { type: 'subagent_thinking'; skillId: string; delta: string }
  | { type: 'subagent_done'; skillId: string; content: string; durationMs: number; toolStats?: ResearchToolStats }
  | { type: 'subagent_error'; skillId: string; errorMessage: string; durationMs: number }
  | { type: 'orchestrator_start' }
  | { type: 'orchestrator_delta'; delta: string }
  | { type: 'orchestrator_thinking'; delta: string }
  | { type: 'orchestrator_error'; errorMessage: string }
  | { type: 'round_done' };
