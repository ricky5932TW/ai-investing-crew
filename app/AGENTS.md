# Multi-Agent BYOK Chat — 給 AI Agent 的工作守則

本專案是「平行人設 Subagents → 主持人彙整」的 BYOK 多代理對話網頁 MVP。
完整計畫與驗收標準見：專案內 `HANDOVER.md`（原計畫檔未隨專案發布）。

## 技術棧（白名單，不得擴充）

Next.js 15（App Router + TypeScript）、Tailwind CSS、Vercel AI SDK（`ai` + `@ai-sdk/openai` + `@ai-sdk/anthropic` + `@ai-sdk/google`）、`zod`、`lucide-react`、`react-markdown`、瀏覽器 `localStorage`。

## 常用指令

```bash
npm install          # 安裝依賴
npm run dev          # 開發伺服器（http://localhost:3000）
npx tsc --noEmit     # 型別檢查（必須零錯誤）
npm run lint         # ESLint
npm run build        # 生產建置（必須 exit code 0）
```

## 檔案地圖

```text
src/types/chat.ts                  # 前後端共用型別契約（唯一真相來源）
src/lib/defaults.ts                # 預設 Skills / 主持人 / Provider 顯示名 / localStorage keys
src/lib/storage.ts                 # localStorage 讀寫（含 SSR 防護）
src/lib/llm.ts                     # BYOK 模型工廠 + Zod Schemas
src/lib/sse.ts                     # SSE 編碼（伺服器）與解析（瀏覽器）
src/app/api/chat/round/route.ts    # 核心編排 API（Fan-out -> Fan-in，SSE 串流）
src/app/api/test-key/route.ts      # API Key 連線測試
src/app/api/list-models/route.ts   # 模型清單自動探測（伺服器端轉發 Provider models 端點）
src/app/api/skill-folder/preview/route.ts # Skill 資料夾預覽（檔案清單，不含全文）
src/app/api/uploads/route.ts       # 對話圖片上傳（multipart -> .data/uploads/）
src/app/api/files/route.ts         # 圖片讀取（GET ?id=<uuid>，嚴格 UUID + MIME 白名單）
src/lib/skill-folder.ts            # Skill 資料夾讀取（副檔名白名單 + 檔數/字元上限）
src/lib/uploads.ts                 # 圖片存取（格式/大小/張數上限，僅伺服器端）
src/lib/web-tools.ts               # 聯網工具（webSearch/webFetch，僅伺服器端，webEnabled 每輪開關）
src/components/*                   # Sidebar / SkillSelectorBar / ChatTurnView / SubagentCard / SettingsDialog / Markdown
src/app/page.tsx                   # 主頁面狀態與流程編排（client component）
```

## 硬性禁令（違反即回報，不得自行變通）

1. **禁止擅自引入重型架構或未要求套件**：嚴禁安裝 LangChain、LangGraph、CrewAI、AutoGen、Prisma、SQLite/PostgreSQL、Redis、NextAuth/登入驗證、Docker。一律使用 Vercel AI SDK + `localStorage`。
2. **禁止循序跑 Subagents 或使用 `Promise.all`**：嚴禁 `for...of await` 逐一等待；嚴禁 `Promise.all`。**必須使用 `Promise.allSettled`**，且每個呼叫必須掛 timeout（`withTimeout`）。
3. **禁止實作 Agent 間自動對話迴圈**：架構固定為單層 `User -> Parallel Subagents -> Orchestrator`，禁止多輪自動辯論或遞迴呼叫。
4. **歷史回送界線**：`history` 可含每輪 `userMessage`、`orchestratorContent` 與各 Subagent **自己**的歷史回覆（以 `skillId` 標記）。伺服器端必須依 `skillId` 過濾：每位 Subagent 只能看到「使用者輸入 + 主持人彙整 + 自己先前的回覆」，**不得看到其他 Subagent 的內容**；主持人只看 user / orchestrator。
5. **禁止把 API Key 寫死、存進 Git 或印到 Console**：不得留下任何測試用 Key；不得 `console.log` 含 `apiKey` 的 request body。
6. **禁止在前端直接 `fetch` 第三方 LLM API**：所有 LLM 呼叫一律經 `/api/*` Route Handler 轉發。
7. **禁止擅自加料（Scope Creep）**：不做檔案上傳/RAG、語音輸入、生圖、多語系切換、主題商店、後端資料庫同步。
8. **禁止用假資料或靜默吞錯交差**：不得回傳 Mock 字串充數；不得空 `catch {}` 吞錯（所有錯誤須轉成 `subagent_error` / `orchestrator_error` 或明確 UI 提示）。
9. **禁止隨意改動 `src/types/chat.ts` 遷就單一元件**：型別是前後端契約；修改須同步更新所有引用處並通過 `npx tsc --noEmit`。
10. **資料夾掛載界線**：Skill 資料夾讀取一律走 `src/lib/skill-folder.ts`（伺服器端）；維持副檔名白名單（.md/.markdown/.txt/.json/.csv/.yml/.yaml）與 symlink 循環防護，不人為截斷檔數與字元數；禁止讀取掛載資料夾以外的任意路徑。
11. **模型清單探測**：一律走 `POST /api/list-models`（伺服器端轉發 Provider models 端點）；禁止在前端直連 Provider。清單取得失敗必須顯示錯誤並保留手動輸入模型。
12. **圖片上傳界線**：圖片一律經 `POST /api/uploads` 存到 `.data/uploads/`（PNG/JPEG/WebP/GIF、單張 5 MB、每輪 4 張）；對話紀錄只存 `AttachmentMeta`（meta，不含 base64），禁止把圖片本體塞進 localStorage；**歷史輪次不回送圖片**；**主持人不收原始圖片**（只收 Subagents 文字回覆）；`GET /api/files` 必須維持嚴格 UUID 驗證與 MIME 白名單。
13. **單一全域模型**：所有 Subagents 與主持人共用「全域模型 / 主持人」分頁設定的同一個 Provider + 模型（`orchestrator.provider` / `orchestrator.model`）；Skill 只保留各自的 temperature／人設，**禁止重新加入 per-skill 模型選擇**（2026-12-07 使用者明確要求移除）。
14. **聯網工具界線**：web 工具（webSearch/webFetch）只在伺服器端 `src/lib/web-tools.ts`；由每輪請求的 `webEnabled` 開關控制，主持人不用工具；webSearch 免金鑰、webFetch 只回傳純文字（不截斷字元）；工具失效須顯示明確錯誤，不得靜默換其他服務。
15. **效能約定**：`saveSessions` 保持 debounce（400ms）；`ChatTurnView` / `SubagentCard` 保持 memo；捲動用 `behavior:'auto'`——不得改回每個 SSE delta 同步寫 localStorage 或 smooth 捲動。
16. **逾時、Thinking 與透明 LLM 參數界線**：所有 LLM 推論與採樣參數（思考層級、Thinking Budget、OpenAI-Compatible `chat_template_kwargs.thinking`、Temperature 模式、Top-P/K、Penalties、Max Output Tokens、Seed、額外 JSON）與逾時（**0 = 不逾時**）統一由 `orchestrator.llm` 與「LLM 參數與思考」分頁顯式控制，**禁止在後端隱藏寫死模型覆寫或人為上限**（不設預設 `maxOutputTokens`，工具模式維持 `stopWhen: () => false`）；OpenAI-Compatible 串流須透過 `llm.ts` 橋接 `delta.reasoning_content` / `delta.reasoning` 至思考抽屜；OpenAI 推理模型或 Anthropic 開啟 Thinking 時自動省略 `temperature` 並在 UI 明確提示。
17. **設定介面單一真相來源（UX 禁令）**：設定分頁職責不得重疊（API 金鑰與模型／LLM 參數與思考／分析角色／主持人指令）；**禁止在多個分頁重複放置 Temperature、逾時或模型控制項**。搬移或集中設定時必須同輪清除舊分頁與 tooltip 中的重複項目。


## 已核准例外（2026-12-07 使用者明確要求）

- **規則 7（禁止後端資料庫同步）例外**：核准「前端個人化設定 + API Key 自動同步到後端單一 JSON 檔」=".data/settings.json"。僅使用 node `fs`（無 DB 套件、無新套件），獨立成一個檔案、不混進 app 結構，方便使用者發布。對話 `sessions` 仍只存本機（屬資料非個人化，維持規則 15 debounce）。
- **規則 5（API Key 不得寫死 / 進 Git / 印 Console）例外**：API Key 會隨設定同步到 `.data/settings.json`；`.data/` 已在 `.gitignore` 內故不進 Git，且不得 `console.log` 含 apiKey 的內容。此為本機（localhost）單一使用者取捨，使用者已知並要求。
- 實作位置：`src/lib/settings-sync.ts`（前端 debounce 同步 + 還原閘門）、`src/lib/settings-store.ts`（伺服器原子讀寫）、`src/app/api/settings/route.ts`（GET/PUT 端點）；`storage.ts` 各 `save*` 為唯一同步觸發點。


## 完工作的定義

`npx tsc --noEmit`、`npm run lint`、`npm run build` 全部通過（exit code 0），且行為符合計畫第七節對應的驗收條目。
