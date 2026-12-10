# AI Investing Crew

[English](README.md) | [繁體中文](README.zh-TW.md)

具備 BYOK（自備金鑰）多代理聊天本體，搭配台股財經人設 Skill 蒸餾庫 — 填入你自己的金鑰，勾選多位人設代理，即可看它們平行討論。

## 功能總覽

- **多代理討論（BYOK）**：勾選多個名人設 Skill，以你自己的模型金鑰（OpenAI、Anthropic、Google，或自訂 base URL 的 OpenAI-compatible 端點）平行執行多位子代理，再由主持人彙整串流回覆；全域共用單一模型設定。
- **可掛載人設 Skill**：在設定中指向本機 `skills/<name>/` 資料夾，App 即載入其中的 Markdown 作為該代理的人設。
- **內建預設角色**：架構師 / 產品經理 / 魔鬼代言人（`app/src/lib/defaults.ts`）。
- **其他功能**：圖片上傳（PNG/JPEG/WebP/GIF、每檔 5MB、每輪最多 4 張）、免金鑰聯網搜尋/抓取工具、研究員階段、思考抽屜、BGM/SFX。請注意：設定與金鑰會同步至本機 `.data/settings.json`，該目錄絕對不可提交版控（見 `.gitignore`）。
- **`skills/` 共 9 個**台股財經名人設 Skill（見下方目錄），由公開來源蒸餾而成。

## 快速開始

### App 本體

需求：Node.js 20+。

```bash
cd app
npm install
npm run dev        # 開發伺服器（Turbopack）
```

開啟 http://localhost:3000（port 3000）。正式環境：

```bash
npm run build
npm start
```

其他指令：`npm run lint`、`npx tsc --noEmit`。Windows 也可用 `app/start.bat`（自 port 3000 起自動尋找可用埠；`--prod` 會先 build）。

**不需要伺服器環境變數。** 本 App 沒有 `.env`；`app/.env.example` 僅為說明註解。自備金鑰（BYOK）請在 App 內的設定介面填寫 — 金鑰存於瀏覽器 localStorage，透過請求送至本 App 的 API 路由。切勿提交金鑰或 `.data/`。

### Skills 使用方式

- **在 App 內**：前往設定 → Skill 資料夾，選擇 `skills/<name>/` 資料夾（例如 `skills/leon888-pangan/`），即可成為可勾選的人設代理。
- **獨立使用**：任何能讀 `SKILL.md` 的 Agent 都可直接載入 — 開啟 `skills/<name>/SKILL.md`，依其指示與 `references/` 執行。

## Repository 目錄結構

| 目錄 | 說明 |
| --- | --- |
| `app/` | 本體主 App — Next.js 15 + React 19 + Tailwind 4 + Vercel AI SDK 5 的多代理 BYOK 聊天。細節見 `app/AGENTS.md` 與 `app/HANDOVER.md`。 |
| `skills/` | 九個蒸餾名人設 Skill，各一資料夾（`SKILL.md` + `references/`），App 內與獨立使用皆可。 |
| `pipeline/` | 重建工具 — 將原始素材蒸餾成 `skills/` 的 Python 腳本。非開箱即跑（見下）。 |

## Skills 目錄

| 資料夾 | 顯示名稱 | 重點 |
| --- | --- | --- |
| `leon888-pangan` | 李永年@leon888 盤感 | 台股「盤感」決策系統：價量 K 線、外資期現貨、跨市場聯動、If-Then 劇本、每日訓練 SOP（208 片蒸餾）。 |
| `guo-zherong-alt` | 郭折融 | 每日直播解盤、進出場紀律、0050 長線定存、風控與投顧行銷界線。 |
| `haoge-finance-alt` | 郝哥的財經晧角 | 每日盤前直播總經判讀：利率、匯率、貨幣環境，人話比喻。 |
| `xiaochan-talk-alt` | 小Chan說 | 世界經濟史／金融制度科普與擬人化敘事（窗內僅 5 片，語料稀少）。 |
| `chen-kunren-alt` | 陳鯤仁 | 風險第一、不開槓桿、三種跌法、紅黃綠燈持股 SOP。 |
| `zrbros-alt` | 財鼠兄弟 ZRBros | ETF 配息、主動式 ETF、費用率比較與理財教育（窗內 7 片）。 |
| `qubo-dr-k-class-alt` | 曲搏科技教室 Dr. K Class | 半導體製程／先進封裝／AI 算力電力科普判讀。 |
| `finance-compass-hub` | 六路財經方法論羅盤 | 方法論定位比較、逐片來源登記、誤用警示（347 片索引）。 |
| `li-zhenyu-macro-alt` | 李鎮宇首席經濟學家視角 | 景氣循環、利率流動性、AI 產業總量（新聞＋貼文語料，不用影片）。 |

英文版 README 的顯示名稱為譯名；各 Skill 自己的 `SKILL.md` 為權威名稱與範圍。

## Skills 是如何建置的

每個 Skill 都由公開素材 — 影片逐字稿與新聞／貼文文字 — 蒸餾成 `SKILL.md` 加 `references/`（方法論、來源登記、來源與限制），逐項標示來源出處。`pipeline/` 的 Python 管線負責產出：頻道爬蟲（字幕／Whisper 轉錄＋checkpoint 續跑）、批次前處理、主題合併、來源登記表建置與驗收腳本。

誠實標示：`pipeline/` 是重建工具，非開箱即跑。相依 Skill_Seekers、yt-dlp、ffmpeg、faster-whisper，以及未發布的 `data/` 原始逐字稿目錄 — 這些都不在本 repo 內。

## 免責聲明

非投資建議，僅供教育學習。名人設 Skill 模擬公開評論者的思考框架供討論與學習 — 引述均於各 Skill 的 `sources-limits` 參考檔標示來源；本 repo 內容不構成任何買賣個股或商品的建議。

維護者：[ricky5932TW](https://github.com/ricky5932TW)。
