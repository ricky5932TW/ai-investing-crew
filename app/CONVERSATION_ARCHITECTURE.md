# 對話架構與多輪上下文資料流整理（Conversation Architecture & Context Flow）

本文件整理 `multi-agent-byok-chat` 目前實際的對話接線架構，重點說明：
1. 單輪提問後，資料如何在瀏覽器與後端各階段（研究員 → 平行 Subagents → 主持人）之間串接。
2. 跑完一輪、使用者繼續問**下一輪新問題**時，每個角色實際會吃到哪些歷史資料、會被過濾掉哪些資料。

> 依據實作原始碼整理：`src/app/page.tsx`、`src/app/api/chat/round/route.ts`、`src/app/api/chat/retry/route.ts`、`src/lib/prompts.ts`、`src/lib/research.ts`、`src/lib/research-runner.ts`、`src/lib/agent-web.ts`、`src/lib/orchestrator-stream.ts`、`src/lib/skill-folder.ts`、`src/types/chat.ts`。

---

## 1. 整體對話架構圖（單輪請求與串流）

```mermaid
flowchart TD
    U["使用者送出提問 (page.tsx handleSubmit)"] -->|"1. 若有附圖先上傳 POST /api/uploads"| UP["取得 AttachmentMeta (不含圖片 base64)"]
    U -->|"2. buildHistoryForTurn(session, turnIndex)"| H["組裝 history: user + 已完成 subagent(含 skillId) + orchestrator"]
    UP --> REQ["POST /api/chat/round (SSE 長連線)"]
    H --> REQ

    REQ -->|"webEnabled = true"| P0["Phase 0: 固定研究員 (研究員)"]
    REQ -->|"webEnabled = false"| SK["research_skipped -> researchText 為空"]

    P0 -->|"優先工具模式: streamText + webSearch/webFetch"| P0OK{"工具模式成功且有搜尋?"}
    P0OK -->|"是"| RT["產出 researchText + research_done"]
    P0OK -->|"否 / 0 筆 / 失敗"| P0F["runForcedResearch (抽詞 -> 強制搜尋 -> 抓頁 -> 生成簡報)"]
    P0F --> RT

    RT -->|"buildResearchPrefix(researchText) 接在 userMessage 前"| PA
    SK --> PA

    PA["Phase A: Fan-out 平行執行 (Promise.allSettled)"] --> S1["Subagent 1 (各自 skill.id / temperature / folderPath)"]
    PA --> S2["Subagent 2 (各自 skill.id / temperature / folderPath)"]
    PA --> SN["Subagent N (彼此完全隔離，互看不到當輪回覆)"]

    S1 -->|"subagent_done / subagent_error"| PB
    S2 -->|"subagent_done / subagent_error"| PB
    SN -->|"subagent_done / subagent_error"| PB

    PB["Phase B: Fan-in 主持人彙整 (buildAggregationPrompt)"] -->|"streamOrchestrator (空白時附提醒重試 1 次)"| OD["orchestrator_delta -> round_done"]
    OD --> UI["瀏覽器更新 ChatTurn 並以 400ms debounce 存入 localStorage"]
```

---

## 2. 追問新問題時（Turn N+1）：資料如何過濾與傳遞

當你在同一個對話（`ChatSession`）送出**第 2 輪或第 N+1 輪新問題**時，前端與後端會做兩次資料組裝與隔離過濾：

```mermaid
sequenceDiagram
    autonumber
    participant UI as 前端瀏覽器 (page.tsx)
    participant API as /api/chat/round (route.ts)
    participant RES as Phase 0 研究員
    participant SUB as Phase A 各 Subagent
    participant ORC as Phase B 主持人

    UI->>UI: buildHistoryForTurn() 取出前幾輪<br/>(user + 各角色 done 的 content + orchestratorContent)
    UI->>API: 送出 userMessage + history + 當輪 attachments + skills + orchestrator

    rect rgb(245, 246, 248)
    Note over API,RES: 若 webEnabled = true
    API->>RES: system + toModelMessages(history, null)<br/>+ 當輪 userMessage + 當輪圖片
    Note right of RES: 吃不到過去任何 Subagent 回覆與過去研究簡報<br/>(若觸發 forced 模式則僅吃當輪 userMessage)
    RES-->>API: 回傳當輪 researchText
    end

    API->>API: currentUserText = researchPrefix + userMessage

    par Fan-out 平行呼叫
        API->>SUB: system(含該角色 folderPath 資料)<br/>+ toModelMessages(history, skill.id)<br/>+ 當輪 (researchPrefix + userMessage) + 當輪圖片
        Note right of SUB: 吃得到: 過去所有 user 提問<br/>+ 過去「自己」的回覆<br/>+ 過去「主持人」總結<br/>吃不到: 別的角色過去回覆 / 過去研究簡報 / 過去圖片 / thinking
        SUB-->>API: 回傳該角色當輪 text
    end

    API->>ORC: system(orchestrator.systemPrompt)<br/>+ toModelMessages(history, null)<br/>+ buildAggregationPrompt(當輪 userMessage + 當輪所有 Subagent 結果 + 當輪 researchText)
    Note right of ORC: 吃得到: 過去 user 提問 + 過去主持人總結<br/>+ 當輪全部角色回覆 + 當輪研究簡報<br/>吃不到: 過去 Subagent 原始全文 / 圖片(含當輪與歷史) / thinking
    ORC-->>UI: SSE 串流最終彙整 (round_done)
```

---

## 3. 關鍵機制：為什麼各角色「看得到過去的自己與主持人，但看不到別的角色」？

### 3.1 前端組裝：`buildHistoryForTurn`（`src/app/page.tsx`）
送出新問題時，前端只會把**先前已完成輪次**的以下欄位打成 `HistoryItem[]`：
1. `turn.userMessage` → `{ role: 'user', content }`
2. `turn.subagentOutputs` 中 **`status === 'done'` 且非空白** 的項目 → `{ role: 'subagent', skillId, content }`
3. `turn.orchestratorContent`（非空白）→ `{ role: 'orchestrator', content }`

### 3.2 後端過濾：`toModelMessages(history, skillId)`（`src/app/api/chat/round/route.ts` & `retry/route.ts`）
後端在呼叫任何模型之前，會用 `toModelMessages(history, skillId)` 依角色過濾並合併相鄰同角色訊息：
- **傳入 `skillId`（Subagent 呼叫）**：
  - 只保留 `item.role === 'user'`、`item.role === 'orchestrator'`，以及 `item.role === 'subagent' && item.skillId === skillId`。
  - `subagent` 舊回覆會標為 `assistant` 訊息：`【你上一輪的分析】\n...`。
  - `orchestrator` 舊回覆會標為 `assistant` 訊息：`【主持人上一輪彙整】\n...`。
  - 同輪連續的 `subagent` + `orchestrator` 都是 `assistant`，函式會自動用 `\n\n` 合併成單一 `assistant` turn，避免 Anthropic 等嚴格要求 `user/assistant` 交替的端點報錯。
- **傳入 `null`（研究員工具模式、主持人呼叫）**：
  - `item.role === 'subagent'` 全部被濾掉，只保留 `user` 與 `orchestrator`。

---

## 4. 新問題（Turn N+1）各角色「吃得到 vs 吃不到」總表

| 資料來源 | 研究員（Tool 模式） | 研究員（Forced 保底模式） | 各 Subagent（平行角色） | 主持人（Orchestrator） |
|---|---|---|---|---|
| **當輪** `userMessage`（新問題） | ✅ 吃得到 | ✅ 吃得到 | ✅ 吃得到（附在研究簡報後方） | ✅ 吃得到（包在彙整 Prompt 內） |
| **當輪** `researchText`（前置研究簡報） | （自己是產出者） | （自己是產出者） | ✅ 吃得到（接在問題前，僅供參考） | ✅ 吃得到（包在彙整 Prompt 內） |
| **當輪** Subagents 彼此的回覆 | ❌ 無 | ❌ 無 | ❌ 互看不到 | ✅ 全部吃得到（含失敗原因） |
| **當輪** 上傳圖片（`attachments`） | ✅ 吃得到 | ❌ 不傳圖片 | ✅ 吃得到 | ❌ **不收原圖**（只收文字） |
| **當輪** 掛載資料夾（`skill.folderPath`） | ❌ 無 | ❌ 無 | ✅ 各自讀取自己掛載的資料夾 | ❌ 無 |
| **歷史** 前幾輪的 `userMessage` | ✅ 吃得到 | ❌ 不吃 `history` | ✅ 吃得到 | ✅ 吃得到 |
| **歷史** 前幾輪「自己」的 Subagent 回覆 | ❌ 吃不到 | ❌ 不吃 `history` | ✅ 吃得到（僅 `done` 且同 `skillId`） | ❌ 吃不到原始全文 |
| **歷史** 前幾輪「其他角色」的 Subagent 回覆 | ❌ 吃不到 | ❌ 不吃 `history` | ❌ 吃不到（只能從主持人舊總結間接看到） | ❌ 吃不到原始全文 |
| **歷史** 前幾輪「主持人」總結 | ✅ 吃得到 | ❌ 不吃 `history` | ✅ 吃得到 | ✅ 吃得到 |
| **歷史** 前幾輪的研究簡報（`research`） | ❌ 不回送 | ❌ 不回送 | ❌ 不回送 | ❌ 不回送 |
| **歷史** 前幾輪的圖片（`attachments`） | ❌ 不回送 | ❌ 不回送 | ❌ 不回送 | ❌ 不回送 |
| **歷史 / 當輪** 模型的推理過程（`thinking`） | ❌ 不在 `history` | ❌ 不在 `history` | ❌ 不在 `history` | ❌ 不在 `history` |

---

## 5. 其他重要補充（設計邊界）

1. **單點重送（`/api/chat/retry`）**：
   - 重送單一 Subagent 時，沿用該輪的 `history`（即 `buildHistoryForTurn(session, turnIndex)`，只包含該輪之前的歷史）、當輪圖片，以及該輪已完成的 `research`（不重新聯網）。
   - 重送主持人時，同樣帶入 `toModelMessages(history, null)`，並用前端目前畫面上的各角色結果與研究簡報重新呼叫 `buildAggregationPrompt`。
2. **無人工輪數截斷**：
   - `buildHistoryForTurn` 會帶入該 session 當前輪次之前的**全部**歷史回合，後端沒有設定 5 輪上限或字元截斷（僅受限於所用模型的 Context Window）。
3. **掛載資料夾（`src/lib/skill-folder.ts`）**：
   - 每輪（包含重送 Subagent）執行該 Subagent 時，伺服器端都會即時讀取 `skill.folderPath` 內白名單副檔名（`.md`, `.markdown`, `.txt`, `.json`, `.csv`, `.yml`, `.yaml`，最大深度 5 層）的檔案全文，直接拼進該 Subagent 的 `systemPrompt`。
4. **System Prompt 注入內容（`src/lib/prompts.ts`）**：
   - **Subagent**：`systemTimeLine`（Asia/Taipei 目前時間）→ `DIALOGUE_LEAD_HINT`（通用發言格式建議）→（若 `webEnabled`）`WEB_TOOLS_HINT` → 角色設定（`skill.systemPrompt` + 資料夾素材）→ 最終最高優先權提醒。
   - **主持人**：`${orchestrator.systemPrompt}\n\n${systemTimeLine(now, false)}`。
