# 財鼠兄弟 ZRBros · 來源、限制與免責

> 本檔是五份對外文件中**唯一**記載真實身分與真實連結的地方；其餘 SKILL.md 與 01/02/03 一律只用錯位別名「財鼠兄弟 ZRBros」。

## 1. 非投資建議聲明

- 本 Skill 僅供學習公開的理財教育方法論，**不構成投資建議、目標價或個股推薦**。
- 逐字稿中出現的一切數字（配息、績效、規模、人數、費用率、預估投資金額）都是 2026 年 9–12 月的**月度快照**，且部分為 ASR 轉錄結果，引用前必須回原影片與官方公告核對。
- 任何 ETF、存款、稅務或購屋決策都應評估自身財務狀況、風險承受度與流動性需求，並以公開說明書、投信/銀行官方公告與稅務專業意見為準。逐字稿本身也提醒：「投資一定有風險，基金投資有賺有賠，申購前請詳閱公開說明書或投資人須知」（7h4yOebVVII, 09:00–10:41）。

## 2. 利益衝突揭露

| 影片 | 衝突類型 | 逐字稿證據 |
| --- | --- | --- |
| 7h4yOebVVII（2026-11-03） | 投信業配：摩根投信贊助播出，內容介紹 00421A／00422A 募集 | 「這集影片是由摩根投信贊助播出」（00:00–03:00） |
| ohLPXZDyEX4（2026-12-02） | 投信業配：國泰投信贊助播出，內容介紹 00881／00830 | 「這集影片是由國泰投信贊助播出」（00:00–03:00） |
| pkE7nj9Ck4w（2026-09-16） | 建商合作：預售案開箱（昌益鉑翡，總價 2,200–2,600 萬、低首付結構工程零付款方案） | 銷售專員訪談段（03:00–08:41） |
| olg_JkfFUDU（2026-10-06） | 服飾贊助：「特別感謝 Under Armour 提供我們這一集穿的」（20:05–22:35） | 贊助口播 |
| gFNZwGRlKc4（2026-10-08） | 服飾/帽子贊助：ASR 呈現「安德安帽」「Bao CT」，品牌名需回原片確認（03:00–06:00） | 贊助口播 |
| olg_JkfFUDU／gFNZwGRlKc4／ieMwKn0GcLY／BCY1YAd-Bvc | 流量與導流：免費榜單大圖連結置於影片說明欄、導向投信官網；明示「無條件無料」並請求按讚擴散 | 各集收尾段 |

- 兩部投信業配片的商品介紹與「國民ETF人氣榜」常態追蹤片混排於同一頻道；引用該頻道觀點時必須先分辨該片是否有贊助。
- 免責：贊助片的方法論仍可參考，但商品選擇、競爭對手比較與時程資訊可能帶有行銷立場。

## 3. 時間背景

- 語料窗：**2026-09-06（含）之後至上架/抓取日 2026-12-06**；本 Skill 只用窗內 7 部。
- 依計畫 D-03，**未補抓 2026-09-06 以前的舊片**；頻道總影片數 775 部，其中窗內只有 7 部。
- 內容反映的是 2026 年 9–12 月的台股與利率環境（如 0050 規模、台積電權重、數位活存利率、日本/歐洲利率水準），**不代表現況**；商品條款、費率、配息時程與法規（如二代健保、海外所得）隨時可能變動。

## 4. 可信度限制（數字引自 `data/channels/zrbros-alt/report.json`）

| 項目 | 數值 |
| --- | --- |
| 抓取時間（report generated_at） | 2026-12-06T20:18:23Z |
| 時間窗（since） | 2026-09-06 |
| 頻道總影片數（total_catalog） | 775 |
| 窗內影片數（in_window_count） | **7** |
| 成功（succeeded） | 7 |
| 失敗（failed_count） | **0** |
| 來源分布（source_breakdown） | whisper 7（**100%**，無 youtube_manual／auto_generated／subtitle_file） |
| Whisper 比例（whisper_ratio） | 1.0（7/7） |
| 總時長（total_duration_seconds） | 6,720 秒（112 分鐘） |
| 分段數（total_segments） | 36 |
| 日期無法解析（unresolved_date_count） | 0 |
| complete | true |

可信度評估：

- **語料稀少**：近三個月窗內僅 7 部，屬「1–5 部」更低可信度規則的上一級但仍遠低於全頻道語料；任何「頻道一貫立場」的推論都只建立在 7 部之上。
- **Whisper 100% 的誤識風險**：7 部全部由本機 ASR（faster-whisper small、語言 zh）轉譯，逐片 confidence 介於 76%–84%（平均約 79.6%）。實測明顯誤識包含：頻道自稱（財屬/財數/財鼠）、系列名、ETF 代號尾碼（981A／98EA、628/6208）、公司與投信名（造風＝兆豐、富華＝富邦、加拿大銀行＝將來銀行）、以及「任命/認明」「配席/配息」「以訛傳訛」等同音詞。**所有數字與代號都需對畫面確認後才可引用**。
- **抽樣偏差**：窗內 3 部為「國民ETF人氣榜」、2 部為業配片、1 部為建案合作、1 部為數位高利活儲比價；未涵蓋 FIRE、儲蓄率、保險、房地產總論等主題。
- **量化指標不可外推**：所有績效、配息、規模、人數都是當月快照，且部分為頻道自算（如暴力年化假設）。
- 本 Skill 未使用的資料：`output/zrbros-alt-raw/` 的 Skill_Seekers 自動摘要（轉換器生成，非逐字稿）不作為語錄來源；語錄只取自逐字稿本文。

## 5. 真實來源（僅此檔可查）

| 類型 | 標題/平台 | 日期 | 連結 |
| --- | --- | --- | --- |
| channel（真實名稱：柴鼠兄弟 ZRBros） | YouTube 頻道 @zrbro | 平台頁面 | https://www.youtube.com/@zrbro/videos |
| video | 2027減稅可以少繳多少？薪水越高買配息ETF反而越不利？竹科新貴的ETF投資與買房策略｜柴鼠兄弟×昌益鉑翡 | 2026-09-16 | https://www.youtube.com/watch?v=pkE7nj9Ck4w |
| video | 超高配息很開心💰但三件事情不能忘記 00913績效破百趴的關鍵 當高含積遇上神山休眠 [國民ETF人氣榜2026年10月號] | 2026-10-06 | https://www.youtube.com/watch?v=olg_JkfFUDU |
| video | 股票投資賺太多？LINE Bank狂推3000萬內1.5%活存 樂天銀行取消Pi錢包PChome消費任務｜柴鼠數位高利活儲2026Q4 FQ&A130 | 2026-10-08 | https://www.youtube.com/watch?v=gFNZwGRlKc4 |
| video | 只有AI才代表成長？其實你錯過了很多隱形冠軍！台灣首次出現日本與歐洲的股票型月配主動式ETF到底有什麼驚豔之處？｜柴鼠ETF新同學 | 2026-11-03 | https://www.youtube.com/watch?v=7h4yOebVVII |
| video | 破紀錄暴跌時是誰接住你？406A逆勢竄紅原因分析 三大台灣50費用戰0050贏麻了[國民ETF人氣榜2026年11月號] | 2026-11-06 | https://www.youtube.com/watch?v=ieMwKn0GcLY |
| video | 國泰00881+00830台美科技雙核心最佳組合！台灣科技龍頭+美國半導體霸主 掌握全球AI驅動力｜柴鼠ETF好同學 | 2026-12-02 | https://www.youtube.com/watch?v=ohLPXZDyEX4 |
| video | 恐慌之月0050卻破400萬人 二大訊號看極端情境😲 千億ETF在AI利空扮演什麼角色？[國民ETF人氣榜2026年12月號] | 2026-12-06 | https://www.youtube.com/watch?v=BCY1YAd-Bvc |

逐片規格（時長、觀看/讚數為 2026-12-06 抓取時快照）：

| video_id | 日期 | 時長 | 來源 | Views / Likes |
| --- | --- | --- | --- | --- |
| pkE7nj9Ck4w | 2026-09-16 | 08:41 | whisper | 98,303 / 823 |
| olg_JkfFUDU | 2026-10-06 | 22:35 | whisper | 230,988 / 2,533 |
| gFNZwGRlKc4 | 2026-10-08 | 06:51 | whisper | 52,926 / 431 |
| 7h4yOebVVII | 2026-11-03 | 10:41 | whisper | 15,848 / 222 |
| ieMwKn0GcLY | 2026-11-06 | 25:44 | whisper | 239,440 / 2,708 |
| ohLPXZDyEX4 | 2026-12-02 | 11:44 | whisper | 82,736 / 319 |
| BCY1YAd-Bvc | 2026-12-06 | 25:44 | whisper | 128,393 / 1,524 |

稽核路徑（repo-root 相對）：

- 抓取統計：`data/channels/zrbros-alt/report.json`
- 窗內清單與切批：`data/channels/zrbros-alt/catalog.json`、`data/channels/zrbros-alt/batches/manifest.json`、`batch_01.md`
- 逐片 checkpoint：`data/channels/zrbros-alt/videos/<video_id>.json`（status=ok、transcript_source=whisper）
- 帶時間戳逐字稿：`output/zrbros-alt-raw/references/video_<YYYYMMDD>_<video_id>.md`