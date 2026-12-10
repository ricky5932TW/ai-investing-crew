# Multi-Agent BYOK Chat

「平行人設 Subagents → 主持人彙整」的 BYOK（Bring Your Own Key）多代理對話網頁 MVP。

- 每輪對話可勾選多位「人設 Skill」，系統以 `Promise.allSettled` **平行**派出獨立 Subagents（彼此隔離、各自掛 45 秒 timeout）。
- 全部結束後，主持人（Orchestrator）自動接手，整合各方觀點並以 SSE 打字機串流輸出。
- API Key 只存瀏覽器 `localStorage`，由本機 Route Handler 轉發給對應 Provider。
- 一鍵「載入模型清單」：自動向 Provider 探測可用模型，模型欄位可下拉選擇。
- Skill 可掛載本機資料夾（如含 `SKILL.md` 的 Skill 套件）：伺服器端讀取其中的 `.md/.txt` 等文字檔作為該角色的參考資料（上限 50 檔 / 60,000 字元，可先「預覽」確認）。
- 接續對話：每位角色只會收到「自己的歷史回覆 + 主持人彙整 + 使用者輸入」，角色之間不會互相看到內容；主持人只收 user / orchestrator 歷史。
- 對話可附加圖片（PNG/JPEG/WebP/GIF、單張 5 MB、每輪 4 張）：存本機 `.data/uploads/`，當輪 Subagents 以視覺輸入接收（需支援圖片的模型）；歷史輪次不回送圖片。
- 所有 Agent 共用「全域模型 / 主持人」設定的同一個模型；Skill 只保留各自的人設與 temperature。
- 「🌐 聯網」開關：開啟後當輪 Subagents 可用 `webSearch`（DuckDuckGo，免金鑰）與 `webFetch` 工具查詢網路（模型需支援工具呼叫）。
- Subagents 與主持人皆即時串流：卡片打字機輸出，推理模型的「💭 思考過程」即時顯示。
- 逾時可調：全域模型分頁設定 Subagent / 主持人逾時秒數（預設 180 / 300 秒，**0 = 不逾時**）。

## 快速開始

```bash
npm install
npm run dev   # 開啟 http://localhost:3000
```

1. 左下角「設定 → API Keys」填入金鑰（可用「測試連線」驗證）。
2. 「設定 → 人設 Skills」調整或新增角色（內建：架構師、產品經理、魔鬼代言人）。
3. 在輸入框上方勾選本輪要派出的角色，輸入訊息後 Enter 送出。

## 架構

```text
瀏覽器（page.tsx）
  │  POST /api/chat/round { userMessage, history, skills, orchestrator, apiKeys }
  ▼
Route Handler（SSE 串流）
  ├─ Phase A  Fan-out：Promise.allSettled 平行 generateText（每個 Subagent 獨立 system prompt + 45s timeout）
  └─ Phase B  Fan-in ：streamText 主持人彙整 → orchestrator_delta 逐段推送 → round_done
```

事件契約：`subagent_start / subagent_done / subagent_error / orchestrator_start / orchestrator_delta / orchestrator_error / round_done`（見 `src/types/chat.ts`）。

## 給 AI Agent

修改本專案前必讀 `AGENTS.md`（技術棧白名單、9 條硬性禁令、完工作定義）。
完整實作計畫與驗收條目：見專案內 `AGENTS.md` 與 `HANDOVER.md`（原計畫檔未隨專案發布）。
