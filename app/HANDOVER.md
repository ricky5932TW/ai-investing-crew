# 交接文件 — Multi-Agent BYOK Chat

> 給接手的 AI Agent：先讀完這份 → 再讀 `AGENTS.md`（16 條硬性禁令）→ 需求沿革對照計畫檔第九節附錄 1–7。

## 專案在哪

- **程式碼**：`app/`（本專案根目錄，clone 後進入此資料夾即可）
- **計畫與需求沿革**：本專案未附原計畫檔，需求沿革見本文件與 `AGENTS.md`。
  （第一～八節為 MVP 原始計畫；第九節附錄 1–7 為 2026-12-07 之後使用者追加的需求）
- 本專案與 `戲說虎婆_陳倩` repo **無從屬關係**，只是同一使用者的另一個專案；該 repo 的 `output/*`（SKILL.md 套件資料夾，如 `output/guo-zherong-alt/`）可被掛載為本 App 的人設 Skill 資料夾。

## 這是什麼

Next.js 15（App Router + TypeScript）的 BYOK 多代理對話網頁：

- 使用者在瀏覽器設定各家 Provider 的 API Key（只存 localStorage，伺服器端轉發）。
- **所有 Agent（Subagents 與主持人）共用「全域模型 / 主持人」分頁設定的同一個 Provider + Model**（Skill 不再各自選模型）。
- 每輪勾選多位人設 Skill → `Promise.allSettled` 平行派出 Subagents，SSE 串流：`subagent_start / subagent_delta / subagent_thinking / subagent_done / subagent_error`。
- 全部結束後主持人接手彙整（`orchestrator_thinking / orchestrator_delta`），輸出架構：金句摘要 → 四層面（價格／價值／操作／情緒）×（多／中性／空）歸票表 → 逐層分析 → 共識區＋分歧對照 → 總結。
- **免責聲明只允許出現在總結最後一行**：「僅供參考，不構成建議。」；全文禁止推責語句、禁止「crew 回傳」字眼、禁止出現檔名／路徑（如 `references/…`）。
- 附加功能：Skill 掛載本機資料夾（`.md` 等文字檔完整注入 system prompt，無檔數／字元截斷，回答中不得列檔名）、對話圖片上傳（`.data/uploads/`，4 張／單張 5 MB，僅當輪送模型）、🌐聯網（`webSearch`=Bing/Google News RSS + DDG 免金鑰 + `webFetch` 全文無截斷，每輪開關）、逾時可設定（**0 = 不逾時**；未設定預設 Subagent 180／聯網 300／主持人 300 秒）。
- 型別與 SSE 事件契約唯一真相：`src/types/chat.ts`（改它要全案同步 + 過 `npx tsc --noEmit`）。

## 常用指令

```powershell
cd app
npm start          # 生產模式（改過程式要先 npm run build）；日常使用，http://localhost:3000
npm run dev        # 開發模式（首次載入有 Turbopack 編譯延遲數秒，屬正常，不是 bug）
npm run build      # 建置
npx tsc --noEmit   # 型別檢查（必須零錯誤）
npm run lint       # ESLint（必須零錯誤）
```

## 現況（2026-12-07 交接時）

- `tsc` / `lint` / `build` 全綠（exit 0）。
- 已做過的執行期驗證：缺 Key → 400 中文錯誤、圖片上傳/讀取/路徑攻擊防護、Skill 資料夾預覽、模型清單端點、逾時 0 值接受、首頁 200、生產模式首次載入 138ms。
- **未驗證（需要使用者本人的 API Key）**：真實對話的 AC-3～AC-6（平行執行、主持人彙整串流、單點容錯、多輪記憶）。使用者尚未回報結果。
- 使用者瀏覽器 localStorage 內仍是**舊版主持人 prompt**：新版已寫進 `src/lib/defaults.ts`，但程式改不到瀏覽器資料，需使用者在「設定 → 全域模型 / 主持人 → System Prompt」自行貼上新版（HANDOVER 對話中已提供全文）。
- 伺服器目前以「分離式」啟動於 port 3000（隱藏 cmd，log 在 `.data/start.log`），**不會隨 Agent 會話結束而停止**。停止方式：`Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`；重啟一律用上面的 `npm start`（或相同 Start-Process 方式）。

## 接手注意（違反 = 破壞）

1. 一切禁令見 `AGENTS.md` 16 條。最容易踩的：不得新增套件、不得用 `Promise.all`（必須 `Promise.allSettled`）、不得重新加入 per-skill 模型選擇、不得把圖片/base64 塞進 localStorage、歷史輪不回送圖片、主持人不收原始圖片、回答不得出現檔名路徑、免責只在最後一行。
2. **PowerShell 5.1 對中文不可靠**：改檔一律用檔案編輯工具（write/edit），嚴禁用 shell 的 `-replace` / `Add-Content` 寫中文內容（會把檔案編碼弄壞——已踩過兩次坑）。
3. localStorage 舊資料含已廢棄欄位（Skill 的 `provider` / `model`），zod 會自動剝除，屬正常，不要為此改 schema 加回欄位。
4. 串流事件欄位：這個 AI SDK 版本的 `text-delta` / `reasoning-delta` part 的內文欄位是 **`part.text`**（不是 `part.delta`），編譯器會擋，別憑舊版文件改回來。
5. **nemotron 預設 thinking 的坑 + 移除人工限制（2026-12-07 修復）**：`openai-compatible` 端點的 nemotron 系列模型（NVIDIA NIM 預設開啟）會把全部輸出放進 `reasoning_content`、`content` 為空。`src/lib/llm.ts` 的 OpenAI-Compatible fetch 包裝會對 model 符合 `/nemotron/i` 的請求注入 `chat_template_kwargs: { thinking: false }`（與既有值合併）；主持人另在 `src/lib/orchestrator-stream.ts` 有「完全空白 → 附直接輸出提醒重試一次」的保底。同時已移除全專案所有 `maxOutputTokens` 硬上限、工具步驟上限（`stopWhen: () => false`）、Skill 資料夾檔數/字元截斷、`webFetch` 8,000 字截斷、對話歷史 5 輪上限，以及 `userMessage`/`history`/`skills`/`research` 等人工大小上限。
