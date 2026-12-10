# 六路財經方法論羅盤 · 來源登記（02）

## 0. 本檔定位

- 本檔是 Hub 中唯一保留**真實來源資訊職能**的地方：依據 Phase 2 命名契約「別名與出處分離」，本檔記錄每路語料的抓取統計、逐片清單、真實頻道來源表與二手來源列；`SKILL.md`、`01`、`03`、`04` 一律只使用錯位別名。
- **六路 Skill 與本 Hub 全部以真實逐字稿為本，非抽樣**：全部條述、語錄與立場描述都出自 2026-09-06～2026-12-07 語料窗內**實際抓取的 347 部逐字稿**（videos 分頁 222 部＋streams 分頁直播重播 125 部）。舊版（僅 videos 分頁、223 部混合抽樣）內容一律未引用，其數字已全部作廢。
- **逐片標題的別名正規化**：下表標題沿用上架時的原始標題，但標題中出現的真實頻道名、主持人真實姓名與機構字串，已依 Phase 2 命名契約為頻道專用別名替換（替換對照表與真實身分只登載於各 Skill `04-sources-limits.md`）；逐片原始標題可從 `data/channels/<slug>/catalog.json` 與逐片 checkpoint 覆核。
- **逐片表的彙編方式（可重跑）**：本檔逐片表由 `scripts/build_hub_source_register.py`（渲染：`scripts/build_hub_source_register_render.py`）從六份 `catalog.json` 的 `videos` 鍵程式化彙編而成，**只收 `in_window=true`**，逐片 `transcript_source` 取自 `data/channels/<slug>/videos/<video_id>.json` 的 checkpoint；彙編時對每頻道 assert「列數 ＝ `in_window_count` ＝ `succeeded`」、「by_tab 加總一致」、「字幕＋Whisper ＝ 成功數」、「逐片時長加總 ＝ `total_duration_seconds`」。任何數字都沒有口估。

## 1. 六頻道語料總覽（數字引自各頻道 `report.json`）

| 錯位別名 | slug | 窗內／成功 | by_tab（videos + streams） | 字幕 | Whisper（比例） | 總時長 | 抓取時間（report.json `generated_at`） |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 郭折融 | `guo-zherong-alt` | **121 / 121** | videos 62 + streams 59 | 49 | **72（59.5%）** | 352,529 秒 ≈ 97.9 小時 | 2026-12-07T09:40:48.445117+00:00 |
| 郝哥的財經晧角 | `haoge-finance-alt` | **64 / 64** | videos 3 + streams 61 | 0 | **64（100.0%）** | 128,460 秒 ≈ 35.7 小時 | 2026-12-07T09:07:55.956975+00:00 |
| 曲搏科技教室 Dr. K Class | `qubo-dr-k-class-alt` | **18 / 18** | videos 13 + streams 5 | 0 | **18（100.0%）** | 27,897 秒 ≈ 7.7 小時 | 2026-12-07T10:58:44.845726+00:00 |
| 財鼠兄弟 ZRBros | `zrbros-alt` | **7 / 7** | videos 7 | 0 | **7（100.0%）** | 6,720 秒 ≈ 1.9 小時 | 2026-12-07T10:23:53.638255+00:00 |
| 陳鯤仁 | `chen-kunren-alt` | **132 / 132** | videos 132 | 0 | **132（100.0%）** | 235,262 秒 ≈ 65.4 小時 | 2026-12-07T09:42:33.206934+00:00 |
| 小Chan說 | `xiaochan-talk-alt` | **5 / 5** | videos 5 | 0 | **5（100.0%）** | 5,354 秒 ≈ 1.5 小時 | 2026-12-06T20:27:34.345853+00:00 |
| **合計** | 6 路 | **347 / 347** | videos 222 + streams 125 | **49** | **298（85.9%）** | **756,222 秒 ≈ 210.1 小時** | 逐片 checkpoint 2026-12-06～12-07（UTC） |

- **語料窗**：2026-09-06（含）～2026-12-07；只抓窗內上架項目，窗前舊片一律不補抓（`since = 2026-09-06`）。
- **成功 / 失敗**：合計 **347 部成功 / 0 部失敗**（各頻道 `failed` 清單皆為空）；會員專屬等無法匿名存取的項目記 `unresolved-date` 排除，不假裝成功。
- **直播共 125 部**（tab=streams）：郝哥的財經晧角 61、郭折融 59、曲搏科技教室 Dr. K Class 5；財鼠兄弟 ZRBros 窗內 0 部（23 部直播全在窗前）、陳鯤仁與小Chan說**無 streams 分頁**（非漏抓）。
- **字幕層總計 49 部（14.1%）**：官方手動字幕 48 部＋字幕檔 1 部，**全部來自郭折融一路**；其餘五路字幕層皆不可得。
- **本機 Whisper 總計 298 部（85.9%）**：faster-whisper small、CUDA int8_float16（含 CPU int8 降級鏈）。
- **總時長**：756,222 秒 ≈ 210.1 小時；**逐字稿分段數** 4,772 段（各頻道 `total_segments` 合計）；頻道總目錄合計 9,156 筆。
- **抓取流程（可重跑）**：Skill_Seekers 字幕層優先（youtube-transcript-api → yt-dlp `--write-sub/--write-auto-sub`，zh-TW/zh-Hant/zh 優先）→ 無字幕才下載低速率音訊（`bestaudio[abr<=96]`）→ ffmpeg 16kHz mono → 本機 faster-whisper small → 每片 `save_checkpoint` 可續傳；直播分頁以同流程處理，`is_live` 或無 duration 的項目記 `live-upcoming` 排除。

## 2. 各頻道來源登記

### 2.0 頻道層級（對外表記）

| 錯位別名 | skill 目錄 | 逐字稿語料位置（本機） | 抓取統計 | 時間窗過濾紀錄 | 唯一揭露真實身分之處 |
| --- | --- | --- | --- | --- | --- |
| 郭折融 | `output/guo-zherong-alt/` | `output/guo-zherong-alt-raw/references/video_*.md` | `data/channels/guo-zherong-alt/report.json` | `data/channels/guo-zherong-alt/catalog.json` | `output/guo-zherong-alt/references/04-sources-limits.md` |
| 郝哥的財經晧角 | `output/haoge-finance-alt/` | `output/haoge-finance-alt-raw/references/video_*.md` | `data/channels/haoge-finance-alt/report.json` | `data/channels/haoge-finance-alt/catalog.json` | `output/haoge-finance-alt/references/04-sources-limits.md` |
| 曲搏科技教室 Dr. K Class | `output/qubo-dr-k-class-alt/` | `output/qubo-dr-k-class-alt-raw/references/video_*.md` | `data/channels/qubo-dr-k-class-alt/report.json` | `data/channels/qubo-dr-k-class-alt/catalog.json` | `output/qubo-dr-k-class-alt/references/04-sources-limits.md` |
| 財鼠兄弟 ZRBros | `output/zrbros-alt/` | `output/zrbros-alt-raw/references/video_*.md` | `data/channels/zrbros-alt/report.json` | `data/channels/zrbros-alt/catalog.json` | `output/zrbros-alt/references/04-sources-limits.md` |
| 陳鯤仁 | `output/chen-kunren-alt/` | `output/chen-kunren-alt-raw/references/video_*.md` | `data/channels/chen-kunren-alt/report.json` | `data/channels/chen-kunren-alt/catalog.json` | `output/chen-kunren-alt/references/04-sources-limits.md` |
| 小Chan說 | `output/xiaochan-talk-alt/` | `output/xiaochan-talk-alt-raw/references/video_*.md` | `data/channels/xiaochan-talk-alt/report.json` | `data/channels/xiaochan-talk-alt/catalog.json` | `output/xiaochan-talk-alt/references/04-sources-limits.md` |

> 六個 Skill 的真實頻道名稱、頻道 URL、任職機構與商業模式連結**只登載於各自 `04-sources-limits.md`**；本 Hub 依「別名與出處分離」原則，其餘對外內容（含本檔）不轉錄真實身分。頻道層級的追溯請至各 04；逐片層級的追溯使用下表每列的 `watch?v=<video_id>` 連結。

### 2.1 郭折融（slug：`guo-zherong-alt`）

台股每日解盤教育＋進出場紀律＋預期管理；頻道真實身分只登載於各 Skill 04-sources-limits.md。

**抓取與語料統計**

| 指標 | 數值 |
| --- | --- |
| 抓取日期 | 2026-12-07T09:40:48.445117+00:00（UTC；report.json 產生時間） |
| 語料窗（`since`） | 2026-09-06 ～ 2026-12-07 |
| 頻道總目錄（`total_catalog`） | 3,787 筆 |
| 窗內項目數（`in_window_count`） | **121 部** |
| 成功抓取（`succeeded`） | **121 部** |
| 失敗（`failed_count`） | **0 部** |
| by_tab | videos 分頁 62 部 + streams 分頁 59 部 |
| 字幕層逐字稿 | **49 部** |
| 本機 Whisper 逐字稿（`whisper_count`） | **72 部** |
| Whisper 比例（`whisper_ratio`） | **0.595（72/121 ＝ 59.5%）** |
| 總時長（`total_duration_seconds`） | 352,529 秒（97 小時 55 分 29 秒） |
| 逐字稿分段數（`total_segments`） | 2,002 段 |
| 日期無法解析而未納入（`unresolved_date_count`） | 1 筆 |
| streams 分頁總數 / 窗內 | 1,662 / 59 |
| 上架日期範圍（窗內） | 2026-09-07 ～ 2026-12-04（新→舊共 121 部） |

- **雙分頁結構**：本頻道主要內容形態為「影片（字幕版／首播）＋盤中直播重播」雙軌。窗內 59 部直播全部由本機 Whisper 轉譯；62 部影片中 49 部有官方字幕（youtube_manual 48＋subtitle_file 1）、13 部走 Whisper。
- **同日雙版本**：窗內直播中有多天可在 videos 分頁找到同日「字幕版」（如 2026-12-04 的 `G55GjoJXTO0`），兩版本方法論高度一致，但**必須分別計算、不得混拼成一句**。
- **ASR 誤識樣本**：直播語句可見同音錯字（「瘋→豐」「傷身→三生」「台灣50→台灣股市」）與整段重複，引用前回 raw 逐字稿複查。

**逐片表（121 列；只收 `in_window=true` 項目；逐字稿來源以逐片 checkpoint 為準）**

| video_id | 上架日期 | 標題（別名化） | tab | transcript_source | watch URL |
| --- | --- | --- | --- | --- | --- |
| `boziILyJozw` | 2026-12-04 | 【黃仁勳做偽證 台股V轉變ㄣ轉】2026/12/4(直播) | streams | whisper | https://www.youtube.com/watch?v=boziILyJozw |
| `G55GjoJXTO0` | 2026-12-04 | 【Jensen Huang Perjures Himself, Taiwan Stocks Shift from V-Shape to N-Shape】12/4/2026 (Subtitled ... | videos | youtube_manual | https://www.youtube.com/watch?v=G55GjoJXTO0 |
| `oNpC3izYmOE` | 2026-12-03 | [Is Jensen Huang’s Congressional Report the Start of a Collapse?] 12/3/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=oNpC3izYmOE |
| `LsNjQydHQNo` | 2026-12-03 | [Is the Crash Starting After Jensen Huang's Congressional Report?] 12/3/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=LsNjQydHQNo |
| `WN97rjKJnLk` | 2026-12-02 | [Taiwan Stock Market V-Shaped Turnaround?] 2026/12/2 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=WN97rjKJnLk |
| `Kvm94Fl4544` | 2026-12-02 | [Taiwan Stock Market: V-Shape Reversal or N-Shape Correction?] 12/2/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=Kvm94Fl4544 |
| `KWuXazZ2nVM` | 2026-12-01 | [Is the 6,800-Point V-Shaped Rebound Real?] 12/01/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=KWuXazZ2nVM |
| `JOFPiildKrs` | 2026-12-01 | [Is the 6,800-Point V-Shaped Rebound Real?] 12/01/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=JOFPiildKrs |
| `OXVR_I_wEu4` | 2026-11-30 | [Is 50,000 points by year-end possible?] 11/30/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=OXVR_I_wEu4 |
| `8hVsuvz6jMc` | 2026-11-30 | 【Will we hit 50,000 points by the end of the year?】11/30/2026 (Live Stream) | streams | whisper | https://www.youtube.com/watch?v=8hVsuvz6jMc |
| `sWsTslM4jto` | 2026-11-27 | [After the Election, the Big Move for Taiwan Stocks is Here] 11/27/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=sWsTslM4jto |
| `LshHQUSjPwk` | 2026-11-27 | 【選舉過後 台股大的來了】2026/11/27(字幕版) | videos | youtube_manual | https://www.youtube.com/watch?v=LshHQUSjPwk |
| `cZrjD6RVpD0` | 2026-11-26 | [A Massive 3,700-Point Swing in One Day: Has the Taiwan Stock Market Bottomed Out?] 11/26/2026 (S... | videos | youtube_manual | https://www.youtube.com/watch?v=cZrjD6RVpD0 |
| `BrrRu1NVq6g` | 2026-11-26 | 【A Wild 3700-Point Swing in One Day: Has the Taiwan Stock Market Bottomed Out? 】11/26/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=BrrRu1NVq6g |
| `m1tW52S_FeU` | 2026-11-25 | [Is NVIDIA's Golden Child About to Default?] 11/25/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=m1tW52S_FeU |
| `EtDs9IQPjN4` | 2026-11-25 | 【輝達親兒子 要違約了?】2026/11/25(字幕版) | videos | youtube_manual | https://www.youtube.com/watch?v=EtDs9IQPjN4 |
| `mZQuEmzzwuE` | 2026-11-24 | [Taiwan Stocks Hit Daily Limit, Yet See Lowest Volume of the Year] 11/24/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=mZQuEmzzwuE |
| `Yd93bR3j2IA` | 2026-11-24 | [Taiwan Stocks Hit Limit Up, Yet Record Lowest Volume of the Year] 11/24/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=Yd93bR3j2IA |
| `tRv78vXGfgI` | 2026-11-23 | [Jensen Huang is coming back, Taiwan stocks are saved!] 11/23/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=tRv78vXGfgI |
| `hr_izioutdU` | 2026-11-23 | [Huang Renxun is coming back! Taiwan stock market is saved!] 2026/11/23 (Live) | streams | whisper | https://www.youtube.com/watch?v=hr_izioutdU |
| `KfyoVBZr4s8` | 2026-11-22 | Monday's Taiwan Stock Market Is the Final Opportunity | videos | youtube_manual | https://www.youtube.com/watch?v=KfyoVBZr4s8 |
| `gZBteFzI9_Y` | 2026-11-20 | [Will TSMC reach $600?] 11/20/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=gZBteFzI9_Y |
| `RDYhloUUGnM` | 2026-11-20 | [Will TSMC reach $600?] 11/20/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=RDYhloUUGnM |
| `LQR50flWzok` | 2026-11-19 | [Is Holding Stocks a Mistake?] 11/19/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=LQR50flWzok |
| `4WOgjByyURM` | 2026-11-19 | 【Is It a Mistake to Hold Stocks?】11/19/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=4WOgjByyURM |
| `vw3wQo90tMM` | 2026-11-18 | 【Jensen Huang Wants to Return, Bulls Reassemble on 11/21】11/18/2026 (ENG SUB) | videos | youtube_manual | https://www.youtube.com/watch?v=vw3wQo90tMM |
| `XIV_mwSsCgc` | 2026-11-18 | [Jensen Huang Wants to Return, Bulls Rejoin 11/21] 11/18/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=XIV_mwSsCgc |
| `UjHQyizOy_4` | 2026-11-17 | [Below 40,000 Again: Should You Still Hold Your Stocks?] 11/17/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=UjHQyizOy_4 |
| `THU50rx0aKY` | 2026-11-17 | [Another Drop Below 40,000 Points: Should You Still Hold Your Stocks?] 11/17/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=THU50rx0aKY |
| `Zz8SCI09b6o` | 2026-11-16 | [Another Market Crash: Will It Break 37,000?] 11/16/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=Zz8SCI09b6o |
| `I5uJ4TXtgQA` | 2026-11-16 | 【Another Crash: Breaking 37,000?】11/16/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=I5uJ4TXtgQA |
| `W_GLdvEw9QQ` | 2026-11-13 | [No Jensen Huang, Taiwan Stocks Soar Even Higher?] 11/13/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=W_GLdvEw9QQ |
| `CC1WIr7oRho` | 2026-11-13 | 【Jensen Huang gone, yet Taiwan stocks soar?】11/13/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=CC1WIr7oRho |
| `k9J_FYOs0AY` | 2026-11-12 | Jensen Huang's Second Affair? Taiwan Stocks Plunge 1,000 Points ／ 11/12/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=k9J_FYOs0AY |
| `AmQAw0CYdF4` | 2026-11-12 | Jensen Huang Caught Cheating Again, Taiwan Stocks Plunge Over 1,000 Points (Subtitled) 11/12/2026 | videos | youtube_manual | https://www.youtube.com/watch?v=AmQAw0CYdF4 |
| `ygPdzFg_LJs` | 2026-11-11 | 【6400 Points in 4 Days: Why Haven't Stocks Rallied Much?】11/11/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=ygPdzFg_LJs |
| `gzR3VSbOdTw` | 2026-11-11 | [6,400 Points in 4 Days: Why Are Stocks Lagging?] 11/11/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=gzR3VSbOdTw |
| `NqFEOYSU7AA` | 2026-11-10 | [A 5,200-Point Surge in Three Days: Will It Keep Climbing?] 11/10/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=NqFEOYSU7AA |
| `5jNmn3X0g5o` | 2026-11-10 | 【A 5,200-Point Surge in Three Days: Will It Keep Climbing?】11/10/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=5jNmn3X0g5o |
| `e1UHtH6bExo` | 2026-11-09 | [National Stabilization Fund Enters the Market: Is the Taiwan Stock Rally a Head Fake?] 11/9/2026... | streams | whisper | https://www.youtube.com/watch?v=e1UHtH6bExo |
| `Otf110k-VDg` | 2026-11-09 | [National Stabilization Fund Steps In: Is the Taiwan Stock Market Rally a Fake-out?] 11/9/2026 (S... | videos | youtube_manual | https://www.youtube.com/watch?v=Otf110k-VDg |
| `C-8VPk-ymOE` | 2026-11-06 | 【National Stabilization Fund is In! Next Week is Saved!】11/6/2026 (Live Stream) | streams | whisper | https://www.youtube.com/watch?v=C-8VPk-ymOE |
| `--ZPa97D3QE` | 2026-11-06 | 【The National Stabilization Fund has stepped in, there's hope for next week!】11/6/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=--ZPa97D3QE |
| `qhbLmXJd23w` | 2026-11-05 | [Will the National Stabilization Fund Only Intervene at 32,000 Points for the TAIEX?] 11/5/2026 (... | streams | whisper | https://www.youtube.com/watch?v=qhbLmXJd23w |
| `pKK56HaMfm0` | 2026-11-05 | [Will the National Stabilization Fund Only Step In When the Taiwan Stock Market Hits 32,000?] 11/... | videos | youtube_manual | https://www.youtube.com/watch?v=pKK56HaMfm0 |
| `ye3-02Jt8Qo` | 2026-11-04 | [150 Million in 0050, I’m Dropping Another 50 Million!] 11/4/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=ye3-02Jt8Qo |
| `Pl9XXyV2WuA` | 2026-11-04 | 【I'm Dropping Another 50 Million into 0050!】11/4/2026 (Live Stream) | streams | whisper | https://www.youtube.com/watch?v=Pl9XXyV2WuA |
| `duzq1FLCWOc` | 2026-11-03 | 【Taiwan Stocks Crash Harder: The Bear Market Is Here】11/3/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=duzq1FLCWOc |
| `_6WSydj2tN4` | 2026-11-03 | [Taiwan Stocks Crash Harder: The Bear Market Is Here] 11/3/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=_6WSydj2tN4 |
| `vhfYOwdfPQs` | 2026-11-02 | 【Korean Stocks Surge, Is the Taiwan Market Beyond Saving?】11/2/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=vhfYOwdfPQs |
| `TM-KGxL_yKo` | 2026-11-02 | [Korean Stocks Rally Big, Are Taiwan Stocks Hopeless?] 11/02/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=TM-KGxL_yKo |
| `kOsLOiK4Ks0` | 2026-10-30 | [Dropping Below 40,000, Time to Dump Another 100 Million into 0050?] 10/30/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=kOsLOiK4Ks0 |
| `cB7OLAtxk3E` | 2026-10-30 | 【Dropping Below 40,000 Points: Another 100 Million into 0050?】10/30/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=cB7OLAtxk3E |
| `9u5Vd9sSFno` | 2026-10-29 | 【AI Earnings Blowout: Is the Taiwan Stock Market Doomed?】10/29/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=9u5Vd9sSFno |
| `1xY7ZvtuoG4` | 2026-10-29 | [AI Earnings Blowout: Is the Taiwan Stock Market Doomed?] 10/29/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=1xY7ZvtuoG4 |
| `qlaWv1dsqoY` | 2026-10-28 | 【Taiwan Stocks Surge 939 Points: Is This for Real?】10/28/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=qlaWv1dsqoY |
| `3W9rdBeuMkk` | 2026-10-28 | [Taiwan Stocks Surge 939 Points: Is This for Real?] 10/28/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=3W9rdBeuMkk |
| `P6JEWrzCFz0` | 2026-10-27 | [Is the Post-Holiday Pullback a Warning Sign?] 10/27/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=P6JEWrzCFz0 |
| `-t4ow5TdIlg` | 2026-10-27 | [Why Did the Market Open High and End Low After the Holiday? A Warning Sign?] 10/27/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=-t4ow5TdIlg |
| `wUzygxh80RU` | 2026-10-22 | [Typhoon Day Tomorrow: A Sell-off for Taiwan Stocks Next Week?] 10/22/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=wUzygxh80RU |
| `uLRZ19G0BbI` | 2026-10-22 | [Typhoon Day Tomorrow: A Sell-off for Taiwan Stocks Next Week?] 10/22/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=uLRZ19G0BbI |
| `fQfW-zw_z-4` | 2026-10-21 | 【Last Buying Opportunity: Only Two Days Left!】10/21/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=fQfW-zw_z-4 |
| `9oiFGQr2KhI` | 2026-10-21 | [Last Buying Opportunity: Only 2 Days Left!] 10/21/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=9oiFGQr2KhI |
| `Az93GA8iki4` | 2026-10-20 | [Korean Stocks Plummeting Daily, Is the Taiwan Market Doomed?] 10/20/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=Az93GA8iki4 |
| `4KIGZP7BdE8` | 2026-10-20 | 【Korean Stocks Falling Every Day: Is the Taiwan Market Doomed?】10/20/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=4KIGZP7BdE8 |
| `bUrbq5ACmOM` | 2026-10-19 | 【The October Buying Opportunity is This Week】10/19/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=bUrbq5ACmOM |
| `bC1pAPr279Y` | 2026-10-19 | [October Buying Opportunity Is This Week] 10/19/2026 (Live Stream) | streams | whisper | https://www.youtube.com/watch?v=bC1pAPr279Y |
| `hZzH-cvX4gM` | 2026-10-16 | [Taiwan Stocks Rebound, But the NT Dollar Faces a Massive Sell-off!] 10/16/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=hZzH-cvX4gM |
| `UKjv57Bn-iQ` | 2026-10-16 | [Taiwan Stocks Rebound, but the NTD is in Freefall!] 10/16/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=UKjv57Bn-iQ |
| `vPVWmdMm2sg` | 2026-10-15 | [KOREAN MARKET CRASHES TO TAIWAN’S 39,000 LEVEL; TSMC EARNINGS CALL IS USELESS!] 10/15/2026 (SUBT... | videos | youtube_manual | https://www.youtube.com/watch?v=vPVWmdMm2sg |
| `CHUsq-amTSk` | 2026-10-15 | [Korean Stocks Plummet to Taiwan's 39,000 Level; TSMC's Earnings Call is Useless!] 10/15/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=CHUsq-amTSk |
| `x1i0ZAafUCA` | 2026-10-14 | [Taiwan Stocks Surge and Plunge: October is About to Explode!] 10/14/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=x1i0ZAafUCA |
| `0IMCKdeX1o8` | 2026-10-14 | 【Taiwan Stock Market Volatility: October Is About to Blow Up!】10/14/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=0IMCKdeX1o8 |
| `sYbYEmjS8K8` | 2026-10-13 | 【Is This Market Crash Just the Beginning?】10/13/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=sYbYEmjS8K8 |
| `RSCHXdNcDec` | 2026-10-13 | 【Is This Market Crash Just the Beginning?】10/13/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=RSCHXdNcDec |
| `Th_15FFcIYE` | 2026-10-12 | [Are Korean Stocks Hitting Rock Bottom? Is Taiwan Next?] 10/12/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=Th_15FFcIYE |
| `48_ZmI6yIYk` | 2026-10-12 | [Korean Stocks Hit New Lows, Is Taiwan Next?] 10/12/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=48_ZmI6yIYk |
| `o_M4s4DLBAY` | 2026-10-08 | [Is a Market Crash Coming After the Double Tenth Long Weekend?] 10/8/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=o_M4s4DLBAY |
| `aMjxslF6Q7I` | 2026-10-08 | [Is the Market Crash Real After the Double Tenth Holiday?] 10/8/2026 (ENG SUB) | videos | youtube_manual | https://www.youtube.com/watch?v=aMjxslF6Q7I |
| `WPMTZzeijHo` | 2026-10-07 | [Market Crash Before Reaching 50,000 Points?] 10/7/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=WPMTZzeijHo |
| `QR_UZG1D-lo` | 2026-10-07 | [Market Crash Before Reaching 50,000 Points?] 10/7/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=QR_UZG1D-lo |
| `kSNGw0qlCl8` | 2026-10-06 | [50,000 Points—So Close, Yet So Far; Will We Ever See It?] 10/6/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=kSNGw0qlCl8 |
| `itTPmPLkQt8` | 2026-10-06 | [So Close to 50,000 Points Again—Will It Ever Happen in Our Lifetime?] 10/6/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=itTPmPLkQt8 |
| `naudV8QFj7g` | 2026-10-05 | [We've Hit 50,000 Points! Should I Sell My $125M 0050 Tomorrow?] 10/5/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=naudV8QFj7g |
| `Ut9XagjrYIk` | 2026-10-05 | [50,000 points! I have 125 million 0050. Should I sell tomorrow?] 2026/10/5 (Subtitled version) | videos | youtube_manual | https://www.youtube.com/watch?v=Ut9XagjrYIk |
| `epemzSNOXTU` | 2026-10-02 | [When will Yageo 1000, Walsin Technology 600, GlobalWafers 2000, and Sino-American Crystal 300 be... | videos | youtube_manual | https://www.youtube.com/watch?v=epemzSNOXTU |
| `ABxlVqbZcKM` | 2026-10-02 | [Yageo 1000, Walsin 600, GlobalWafers 2000, Sino-American Silicon 300: When?] 10/2/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=ABxlVqbZcKM |
| `IcVJY2b3BkU` | 2026-10-01 | [October: 50,000 or 52,000?] 10/01/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=IcVJY2b3BkU |
| `BWjW1ORDpIs` | 2026-10-01 | [October: 50,000 or 52,000?] 10/1/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=BWjW1ORDpIs |
| `Pmmtrwfj1PY` | 2026-09-30 | [Will I Liquidate My $120 Million 0050 Position in October?] 09/30/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=Pmmtrwfj1PY |
| `En8htZuSRuo` | 2026-09-30 | 【Should I Sell My $120 Million Position in 0050 in October?】9/30/2026 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=En8htZuSRuo |
| `S7FlQ5cgbN4` | 2026-09-29 | [US-Iran Talks Farewell: 50,000 Hopes Failing?] 2026/9/29 (Subtitled Version) | videos | youtube_manual | https://www.youtube.com/watch?v=S7FlQ5cgbN4 |
| `1RPDfOtcrbE` | 2026-09-29 | [US-Iran talks stall, is a $50,000 target unlikely?] 2026/9/29 (Live) | streams | whisper | https://www.youtube.com/watch?v=1RPDfOtcrbE |
| `I1Uy9Mm7b9Y` | 2026-09-28 | [A 1,000-Point Drop After the Holiday? Everything Starts Tomorrow] 9/28/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=I1Uy9Mm7b9Y |
| `YrETY62xPfs` | 2026-09-24 | [Taiwan Stock Market Mid-Autumn Trend Reversal: A Great Escape!?] 9/24/2026 (Subtitled) | videos | youtube_manual | https://www.youtube.com/watch?v=YrETY62xPfs |
| `8iJ92mppGDI` | 2026-09-24 | 【台股中秋變盤 大逃殺!?】2026/9/24(首播) | videos | whisper | https://www.youtube.com/watch?v=8iJ92mppGDI |
| `DTNL2Yb2ebs` | 2026-09-23 | [AI Is a Mirage! The Inside Story Behind the Taiwan Stock Market Surge] 9/23/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=DTNL2Yb2ebs |
| `4cTzXezpPho` | 2026-09-23 | [AI Is a Mirage! The Inside Story Behind the Taiwan Stock Market Surge] 09/23/2026 (Subtitled) | videos | subtitle_file | https://www.youtube.com/watch?v=4cTzXezpPho |
| `ZOkHY6HmPIM` | 2026-09-22 | [Taiwan Stocks Hit Record High! Should I Liquidate My $120 Million 0050 Position Tomorrow?] 9/22/... | streams | whisper | https://www.youtube.com/watch?v=ZOkHY6HmPIM |
| `82d1g-uE5wM` | 2026-09-22 | [Taiwan Stocks Hit Record Highs! Should I Liquidate My $120 Million 0050 Position Tomorrow?] 09/2... | videos | whisper | https://www.youtube.com/watch?v=82d1g-uE5wM |
| `qOMyjpJzQzk` | 2026-09-21 | [I Made $20 Million on My $100 Million 0050 Investment! This Will Push Taiwan Stocks to 50,000!] ... | streams | whisper | https://www.youtube.com/watch?v=qOMyjpJzQzk |
| `lC2r2EoYAFk` | 2026-09-21 | I Made 20 Million on My 100 Million 0050 Investment! This Is How Taiwan Stocks Hit 50,000! (Subti... | videos | whisper | https://www.youtube.com/watch?v=lC2r2EoYAFk |
| `gAk40gZuZgA` | 2026-09-18 | [47,000 Again, Is It a False Alarm This Time?] 9/18/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=gAk40gZuZgA |
| `40aO6Y0npf8` | 2026-09-18 | [Back to 47,000—Is It "The Boy Who Cried Wolf" This Time?] 9/18/2026 (Subtitled) | videos | whisper | https://www.youtube.com/watch?v=40aO6Y0npf8 |
| `uEx0is7tXMk` | 2026-09-17 | [Taiwan Stocks Open High but Close Low: Will Year-End Rate Hikes Cause a Crash?] 9/17/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=uEx0is7tXMk |
| `Oh7Wjk5SPyA` | 2026-09-17 | [Taiwan Stocks Open High but Close Low: Will Year-End Rate Hikes Trigger a Crash?] 9/17/2026 (Sub... | videos | whisper | https://www.youtube.com/watch?v=Oh7Wjk5SPyA |
| `zHZmDhNgHa4` | 2026-09-16 | 【The Rate Hike Nuke Tonight: Is This the End of the Taiwan Stock Market?】9/16/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=zHZmDhNgHa4 |
| `MN9chUUQl8M` | 2026-09-16 | [Tonight's Interest Rate Hike: A Ticking Time Bomb for the Taiwan Stock Market?] 9/16/2026 (Subti... | videos | whisper | https://www.youtube.com/watch?v=MN9chUUQl8M |
| `qy6l5idbg7A` | 2026-09-15 | [800 Billion Draining the Taiwan Stock Market!] 9/15/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=qy6l5idbg7A |
| `Hl5hs7hqX_g` | 2026-09-15 | [800 Billion Drained from Taiwan Stocks!] 9/15/2026 (Subtitled) | videos | whisper | https://www.youtube.com/watch?v=Hl5hs7hqX_g |
| `hr7gU5_Y1wM` | 2026-09-14 | [Is AI destroying humanity the main reason for the Taiwan stock market crash?] 09/14/2026 (Subtit... | videos | whisper | https://www.youtube.com/watch?v=hr7gU5_Y1wM |
| `7hdIch1oPjE` | 2026-09-14 | 【AI滅人類 台股崩盤主因?】2026/9/14(直播) | streams | whisper | https://www.youtube.com/watch?v=7hdIch1oPjE |
| `w94-mvWsBTM` | 2026-09-11 | [Tonight’s CPI: September Will Make or Break the Taiwan Stock Market!] 9/11/2026 (Subtitled Edition) | videos | whisper | https://www.youtube.com/watch?v=w94-mvWsBTM |
| `CRZGgo5PGh8` | 2026-09-11 | [Tonight’s CPI: September Will Make or Break the Taiwan Stock Market!] 9/11/2026 (Premiere) | videos | whisper | https://www.youtube.com/watch?v=CRZGgo5PGh8 |
| `jYRlnceC7F0` | 2026-09-10 | [TSMC's Insane Revenue: Will the Taiwan Stock Market Hit 50,000 or 40,000 Points?] 09/10/2026 (Su... | videos | whisper | https://www.youtube.com/watch?v=jYRlnceC7F0 |
| `a6890sZej8k` | 2026-09-10 | 【台積鬼營收 台股五萬或四萬?】2026/9/10(直播) | streams | whisper | https://www.youtube.com/watch?v=a6890sZej8k |
| `r_4IZcVVpC4` | 2026-09-09 | 【Can Apple's Foldable Phone Save the Taiwan Stock Market Tomorrow?】9/9/2026 (Live) | streams | whisper | https://www.youtube.com/watch?v=r_4IZcVVpC4 |
| `EAsprn8__ws` | 2026-09-08 | 【9月最崩潰的事來了!】2026/9/8(直播) | streams | whisper | https://www.youtube.com/watch?v=EAsprn8__ws |
| `6YVdmyses44` | 2026-09-08 | 【The most devastating thing in September is here!】9/8/2026 (Subtitled Version) | videos | whisper | https://www.youtube.com/watch?v=6YVdmyses44 |
| `Tcfu79H2oQo` | 2026-09-07 | 【超級AI來了 台股十萬點不是夢!】2026/9/7(直播) | streams | whisper | https://www.youtube.com/watch?v=Tcfu79H2oQo |
| `PpNF8G8RBqk` | 2026-09-07 | 【超級AI來了 台股十萬點不是夢!】2026/9/7(字幕版) | videos | whisper | https://www.youtube.com/watch?v=PpNF8G8RBqk |

> 複核：本表 **121 列 ＝ `in_window_count` ＝ `succeeded`**；逐片 `transcript_source` 加總 ＝ subtitle_file 1；whisper 72；youtube_manual 48 ＝ 121；逐片時長加總 352,529 秒 ≈ `total_duration_seconds` 352,529 秒。

### 2.2 郝哥的財經晧角（slug：`haoge-finance-alt`）

總體經濟判讀＋人話比喻＋制度框架＋政策專訪；內容主體是每日早晨盤前直播。

**抓取與語料統計**

| 指標 | 數值 |
| --- | --- |
| 抓取日期 | 2026-12-07T09:07:55.956975+00:00（UTC；report.json 產生時間） |
| 語料窗（`since`） | 2026-09-06 ～ 2026-12-07 |
| 頻道總目錄（`total_catalog`） | 1,294 筆 |
| 窗內項目數（`in_window_count`） | **64 部** |
| 成功抓取（`succeeded`） | **64 部** |
| 失敗（`failed_count`） | **0 部** |
| by_tab | videos 分頁 3 部 + streams 分頁 61 部 |
| 字幕層逐字稿 | **0 部** |
| 本機 Whisper 逐字稿（`whisper_count`） | **64 部** |
| Whisper 比例（`whisper_ratio`） | **1.0（64/64 ＝ 100.0%）** |
| 總時長（`total_duration_seconds`） | 128,460 秒（35 小時 41 分 0 秒） |
| 逐字稿分段數（`total_segments`） | 758 段 |
| 日期無法解析而未納入（`unresolved_date_count`） | 84 筆 |
| streams 分頁總數 / 窗內 | 1,151 / 61 |
| 上架日期範圍（窗內） | 2026-09-07 ～ 2026-12-07（新→舊共 64 部） |

- **以直播為主體**：窗內 64 部中 61 部為 streams 分頁的每日早晨直播重播（08:30–09:00 時段），僅 3 部為 videos 分頁正式影片（一部制度經濟導讀、一部總統級政策專訪）。**先前僅用 3 部正式影片的敘述已不成立**，本登記以 64 部為準。
- **會員專屬缺口（如實登錄）**：另有 **84 部**影片在 catalog.json 被標記 `unresolved-date` 而排除——這些項目無法匿名解析上架日期（會員專屬內容需授權才能存取），**未納入、未假裝抓到**；因此本 Skill 語料不代表節目全貌。
- **全數 Whisper**：字幕層 0 部，64 部 100% 為本機 ASR 轉譯，主持人姓名、指數名與公司名均有誤識風險。

**逐片表（64 列；只收 `in_window=true` 項目；逐字稿來源以逐片 checkpoint 為準）**

| video_id | 上架日期 | 標題（別名化） | tab | transcript_source | watch URL |
| --- | --- | --- | --- | --- | --- |
| `QKbaAihYQMQ` | 2026-12-07 | 12/7/2026: Is NVIDIA’s Drop a Value Opportunity or a Crisis? Market Rally Hits a Wall—Is There St... | streams | whisper | https://www.youtube.com/watch?v=QKbaAihYQMQ |
| `7FXOUkCMzDQ` | 2026-12-04 | 12/04/2026 (Fri) Jensen Huang's Congressional Test: Are US Stocks Out of the Woods? Crypto Plunge... | streams | whisper | https://www.youtube.com/watch?v=7FXOUkCMzDQ |
| `OAMCHF-82e8` | 2026-12-03 | 12/3/2026 (Thu) Four Years into the AI Revolution: Who Will Survive to the End? Panic Receding, I... | streams | whisper | https://www.youtube.com/watch?v=OAMCHF-82e8 |
| `H41ltS9C5_0` | 2026-12-02 | 12/2/2026 (Wed) Buffett Passes Away, A New Beginning for Jensen Huang? The End of an Era for the ... | streams | whisper | https://www.youtube.com/watch?v=H41ltS9C5_0 |
| `acf1fFhWSkQ` | 2026-12-01 | 12/1/2026 (Tue) US Stocks Stop the Bleed! Can We Break Even in December? Jensen Huang Faces Congr... | streams | whisper | https://www.youtube.com/watch?v=acf1fFhWSkQ |
| `YykbXSl_7A0` | 2026-11-30 | 11/30/2026 (Mon) Taiwan & Korea State Funds Step In: Who Can Stop Foreign Capital? Panic Subsidin... | streams | whisper | https://www.youtube.com/watch?v=YykbXSl_7A0 |
| `s2maZNnHEvg` | 2026-11-27 | 11/27/2026 (Fri) Foreign Investors Sell Off $3.4 Trillion: Can the Market Hold Up After the Elect... | streams | whisper | https://www.youtube.com/watch?v=s2maZNnHEvg |
| `7-V-NWQpF7I` | 2026-11-26 | November 26, 2026 (Thursday): Sharp rises and falls! A massacre between bulls and bears? Foreign ... | streams | whisper | https://www.youtube.com/watch?v=7-V-NWQpF7I |
| `BdGySn52EHU` | 2026-11-25 | 11/25/2026 (Wed) Weak Rebound: Is the Tariff King Back? An Era of Market Volatility! Bull Market ... | streams | whisper | https://www.youtube.com/watch?v=BdGySn52EHU |
| `BoizSUJ-z-s` | 2026-11-24 | 11/24/2026 (Tue) Jensen Huang makes a lightning return! NVIDIA soars 31%—is it too late to buy? [... | streams | whisper | https://www.youtube.com/watch?v=BoizSUJ-z-s |
| `wUTABzLMekc` | 2026-11-23 | 11/23/2026 (Mon) Margin Call Bloodbath: Government Intervention! Who Can Solve the Liquidity Cris... | streams | whisper | https://www.youtube.com/watch?v=wUTABzLMekc |
| `vBIWf_ne83Q` | 2026-11-20 | 11/20/2026 (Fri) Four Major Indices Fall Below Yearly Support, ANT Soaks Up Liquidity—Are US Stoc... | streams | whisper | https://www.youtube.com/watch?v=vBIWf_ne83Q |
| `1zFM-c93KCY` | 2026-11-19 | 11/19/2026 (Thu) AI Sell-off Meets Biggest IPO Ever? Nvidia's Pivot on China Policy, Are US Stock... | streams | whisper | https://www.youtube.com/watch?v=1zFM-c93KCY |
| `Bku5I3LcgSY` | 2026-11-18 | 11/18/2026 (Wed) NVIDIA Earnings Blowout: Is Jensen Huang’s Return Just a Dream? How Will the New... | streams | whisper | https://www.youtube.com/watch?v=Bku5I3LcgSY |
| `zl_0SAhU3YU` | 2026-11-17 | 11/17/2026 (Tue) SOX Plummets 5.2%: How Much More Bad News for US Stocks? SITC Selling Off, Are I... | streams | whisper | https://www.youtube.com/watch?v=zl_0SAhU3YU |
| `_h0gpc8s5jM` | 2026-11-16 | 11/16/2026 (Mon) NVIDIA Plunges: Retail Investors Buying the Dip—Who Wins? Silicon Valley vs. Was... | streams | whisper | https://www.youtube.com/watch?v=_h0gpc8s5jM |
| `Vgi26nHgnpM` | 2026-11-13 | 11/13/2026 (Fri) Jensen Huang Steps Down: What's Next for NVIDIA? Has the Worst Passed for NVIDIA... | streams | whisper | https://www.youtube.com/watch?v=Vgi26nHgnpM |
| `ODGD_qHlkPM` | 2026-11-12 | 11/12/2026 (Thu) Bad News Piles Up: Nvidia Plunges 7% After-Hours as Jensen Huang Faces Another S... | streams | whisper | https://www.youtube.com/watch?v=ODGD_qHlkPM |
| `FjcRUxUZ290` | 2026-11-11 | 11/11/2026 (Wed) NVIDIA's Endless Slide: Will It Drag Down the U.S. Market? Inflation Explodes! I... | streams | whisper | https://www.youtube.com/watch?v=FjcRUxUZ290 |
| `FDZ_qvI3qDU` | 2026-11-10 | 11/10/2026 (Tue) US Stocks Rebound! Time to Add to Positions or Cut Losses? Is NVIDIA's 'M' Patte... | streams | whisper | https://www.youtube.com/watch?v=FDZ_qvI3qDU |
| `eet_LPUY8Q0` | 2026-11-09 | Double 11 Member Discounts Begin!! 2026/11/9 (Mon) Black Swan? Nvidia Espionage Case: National Se... | streams | whisper | https://www.youtube.com/watch?v=eet_LPUY8Q0 |
| `jm9T-NgW0pY` | 2026-11-06 | 11/6/2026 (Fri) AI Regulatory Storm: SOX Plunges 12%—Brakes Failed? Taiwan Stock Margin Calls & L... | streams | whisper | https://www.youtube.com/watch?v=jm9T-NgW0pY |
| `aI_-iYx_-Hk` | 2026-11-05 | 11/5/2026 (Thu) Trump's Crushing Defeat, The Blue Wave Strikes Back! Why Are Philly Semi Stocks S... | streams | whisper | https://www.youtube.com/watch?v=aI_-iYx_-Hk |
| `jh9CCNUy0XY` | 2026-11-04 | November 4, 2026 (Wednesday): Has this round of financing been enough? Chip stocks are rebounding... | streams | whisper | https://www.youtube.com/watch?v=jh9CCNUy0XY |
| `0ekTT_culAY` | 2026-11-03 | 11/3/2026 (Tue) Apple Reclaims Top Market Cap; Is the AI Productivity Revolution Real or Hype? Ar... | streams | whisper | https://www.youtube.com/watch?v=0ekTT_culAY |
| `adzWDkxEWMU` | 2026-11-02 | 11/2/2026 (Mon) SOX Plunges 7%: Is Taiwan's Stock Market the Next Domino to Fall? Fire Sale—Time ... | streams | whisper | https://www.youtube.com/watch?v=adzWDkxEWMU |
| `uo6c3YNtEY8` | 2026-10-30 | 10/30/2026 (Fri) Alphabet Plunges 12%, Marvell Dives Over 13%, Intel Crashes 20%: Is the U.S. Sto... | streams | whisper | https://www.youtube.com/watch?v=uo6c3YNtEY8 |
| `jP2PllUUXrI` | 2026-10-29 | 10/29/2026 (Thu) Microsoft Soars, Google Crashes: Can Big Tech Hold Up? The Fed Shows Its Hand: A... | streams | whisper | https://www.youtube.com/watch?v=jP2PllUUXrI |
| `WScGZDz5Kno` | 2026-10-28 | 10/28/2026 (Wed) Trump's Campaign in Crisis! Will US Stocks Face Political Turmoil? Anthropic IPO... | streams | whisper | https://www.youtube.com/watch?v=WScGZDz5Kno |
| `fXo4kKJjQ5E` | 2026-10-27 | 10/27/2026 (Tue) Have US Stocks Bottomed Out? Buy the Dip or Wait and See? Anthropic IPO Countdow... | streams | whisper | https://www.youtube.com/watch?v=fXo4kKJjQ5E |
| `kA5f2hc9FW0` | 2026-10-23 | 10/23/2026 (Fri) Typhoon Jinx! Trouble for the US Market? SOX Plunges Nearly 7%, TSMC ADR Drops O... | streams | whisper | https://www.youtube.com/watch?v=kA5f2hc9FW0 |
| `3qS11YVouFQ` | 2026-10-22 | 2026/10/22(四)美股財報反攻 誰最值得買?巨頭狂燒錢 誰來買單?【早晨財經速解讀】 | streams | whisper | https://www.youtube.com/watch?v=3qS11YVouFQ |
| `qaDEKdaJTto` | 2026-10-21 | 10/21/2026 (Wed) Taiwan is Flush with Capital, So Why the Cash Crunch? The Great Stock-Forex Para... | streams | whisper | https://www.youtube.com/watch?v=qaDEKdaJTto |
| `Q4THm8kBXSI` | 2026-10-20 | 2026/10/20(二)美股跌完了嗎?年底反攻行情啟動?大賣空貝瑞卻警告:真正熊市剛開始？【早晨財經速解讀】 | streams | whisper | https://www.youtube.com/watch?v=Q4THm8kBXSI |
| `b6e_2a_A5Is` | 2026-10-19 | 10/19/2026 (Mon) SOX Enters Bear Market Again! Is It Time to Buy? Is the AI Rally Over? Or Is Thi... | streams | whisper | https://www.youtube.com/watch?v=b6e_2a_A5Is |
| `nniTzekRB5A` | 2026-10-16 | [Finance Horn Exclusive Interview] President Lai Ching-te Discusses Taiwan's Economy | videos | whisper | https://www.youtube.com/watch?v=nniTzekRB5A |
| `JiP3avKjocg` | 2026-10-16 | 10/16/2026 (Fri) President Lai Ching-te on Taiwan’s Economy ／ Morning Financial Quick Take | streams | whisper | https://www.youtube.com/watch?v=JiP3avKjocg |
| `Q9jWUV1F2WE` | 2026-10-15 | 10/15/2026 (Thu) SOX Plummets, Rate Cut Dreams Shattered! Inflation Unstoppable—Will the October ... | streams | whisper | https://www.youtube.com/watch?v=Q9jWUV1F2WE |
| `1Tygxzj3E1M` | 2026-10-14 | 10/14/2026 (Wed) Foreign Investors Dump 160 Billion: Why Is the Market Crashing Again? South Kore... | streams | whisper | https://www.youtube.com/watch?v=1Tygxzj3E1M |
| `zfU6oHbS8s8` | 2026-10-13 | 10/13/2026 (Tue) Memory Stocks Plunge: Is Now the Time to Buy? US Treasury Yields Top 5% — Are AI... | streams | whisper | https://www.youtube.com/watch?v=zfU6oHbS8s8 |
| `gtxpFAVDySE` | 2026-10-12 | 10/12/2026 (Mon) Can the US-Russia Agreement Keep Oil Prices Down? Middle East Conflicts Can't Br... | streams | whisper | https://www.youtube.com/watch?v=gtxpFAVDySE |
| `_dfkO0oKRvg` | 2026-10-08 | 10/8/2026 (Thu) Global Governments Are Broke! Who Foots the Bill in This High-Interest Era? In th... | streams | whisper | https://www.youtube.com/watch?v=_dfkO0oKRvg |
| `wM7uDRpaC-g` | 2026-10-07 | 10/7/2026 (Wed) Nvidia Hits $6 Trillion Market Cap: Is Valuation Cheaper? AI Burn Rate Rises: Whe... | streams | whisper | https://www.youtube.com/watch?v=wM7uDRpaC-g |
| `tlXP3xUPZLI` | 2026-10-06 | 10/6/2026 (Tue) TAIEX Hits 50,000—Who's Buying? US Treasury Yields Hitting 6%: Why Does the Stock... | streams | whisper | https://www.youtube.com/watch?v=tlXP3xUPZLI |
| `sHnrkgDMHqE` | 2026-10-05 | 10/5/2026 (Mon) Will Cooling Non-Farm Payrolls Save U.S. Treasuries? The Great Global Bond Sell-O... | streams | whisper | https://www.youtube.com/watch?v=sHnrkgDMHqE |
| `BTBH4-RZZXg` | 2026-10-02 | 10/2/2026 (Fri) Taiwan Stocks Hit New Highs: Who's Next? Are Bad News Impacts Fading? "The Big Sh... | streams | whisper | https://www.youtube.com/watch?v=BTBH4-RZZXg |
| `FsIraI_ezPI` | 2026-10-01 | 10/1/2026 (Thu) Strange U.S. Stock Market Trends! Bond Market Alarm vs. Upward Fundamental Revisi... | streams | whisper | https://www.youtube.com/watch?v=FsIraI_ezPI |
| `eHz1_TGAo4I` | 2026-09-30 | 9/30/2026 (Wed) As Interest Rates Climb, Why Won’t the Market Fall? A Trillion-Dollar Gamble: Is ... | streams | whisper | https://www.youtube.com/watch?v=eHz1_TGAo4I |
| `wBb7G4Ifd34` | 2026-09-29 | 9/29/2026 (Tue) 10-Year Treasury Yield Breaks 5.2%! Will the Bond Market Drag Down Stocks?【Mornin... | streams | whisper | https://www.youtube.com/watch?v=wBb7G4Ifd34 |
| `dknQKeMAkvU` | 2026-09-28 | 2026/9/28(一) 導讀 國家為什麼會失敗/自由的窄廊 | videos | whisper | https://www.youtube.com/watch?v=dknQKeMAkvU |
| `TVKacGhmAm4` | 2026-09-24 | September 24, 2026 (Thursday) Taiwan is incredibly wealthy! Why are people complaining about bein... | videos | whisper | https://www.youtube.com/watch?v=TVKacGhmAm4 |
| `Xlj2cBFC7_s` | 2026-09-23 | 09/23/2026 (Wed) Can’t Even Stop the FOMO with a 5% Yield? AI Craze Drives Nasdaq to New Highs [M... | streams | whisper | https://www.youtube.com/watch?v=Xlj2cBFC7_s |
| `U4RH_CPe3GQ` | 2026-09-22 | 9/22/2026 (Tue) Nasdaq Hits New High! Individual Stocks Lagging? U.S. Stocks Bet on AI Again, Ign... | streams | whisper | https://www.youtube.com/watch?v=U4RH_CPe3GQ |
| `EJdsmRgakkU` | 2026-09-21 | 2026/9/21(一)美股最危險組合:油價100美元+美債5% 川習會登場 利多還有戲?【早晨財經速解讀】 | streams | whisper | https://www.youtube.com/watch?v=EJdsmRgakkU |
| `Ulz539c38mw` | 2026-09-18 | 09/18/2026 (Fri) Why Didn't Taiwan's Central Bank Raise Rates? 70% LTV Back for 2nd Homes—Has the... | streams | whisper | https://www.youtube.com/watch?v=Ulz539c38mw |
| `TQ_oEc9vnB8` | 2026-09-17 | 09/17/2026 (Thu) First Rate Hike in 3 Years! Is This Just the Beginning? The Rate Hike Cycle Begi... | streams | whisper | https://www.youtube.com/watch?v=TQ_oEc9vnB8 |
| `wmu1GS07BMo` | 2026-09-16 | 09/16/2026 (Wed) Stock Market Holding Up, Bond Market Crashing First? 2026's Toughest Game: Who F... | streams | whisper | https://www.youtube.com/watch?v=wmu1GS07BMo |
| `KNWS5tp0HYc` | 2026-09-15 | 09/15/2026 (Tue) Has AI Hit the Brakes and Crushed Chip Stocks? 10-Year Treasury Yield Tops 5%—Is... | streams | whisper | https://www.youtube.com/watch?v=KNWS5tp0HYc |
| `FtPa8H718To` | 2026-09-14 | 9/14/2026(Mon) Oil Prices Break $100! Rate Hike Imminent? Midterm Elections Approaching, Can US T... | streams | whisper | https://www.youtube.com/watch?v=FtPa8H718To |
| `mhVVuuWUhCw` | 2026-09-11 | 9/11/2026 (Fri) Oil Hits $100, Bond Market Crisis! Is It Time to Buy Stocks on the Dip? ／ Morning... | streams | whisper | https://www.youtube.com/watch?v=mhVVuuWUhCw |
| `cOTLqoaHBxE` | 2026-09-10 | 9/10/2026 Foldable Phone Debut: Can Apple Save the US Market? Market Saturation, Can Apple Trigge... | streams | whisper | https://www.youtube.com/watch?v=cOTLqoaHBxE |
| `b2MbRUsIaU8` | 2026-09-09 | 9/9/2026 (Wed) Oil Nears $100: Midterm Election Alarm Bells? Dow Down, SOX Up! Market Rotation? 【... | streams | whisper | https://www.youtube.com/watch?v=b2MbRUsIaU8 |
| `O0JBTLUGnQ0` | 2026-09-08 | 9/8/2026 (Tue) Asian Currencies Surge: Is Capital Flowing into Asia and Triggering a Foreign Buyb... | streams | whisper | https://www.youtube.com/watch?v=O0JBTLUGnQ0 |
| `c4IT1Mwb_Pg` | 2026-09-07 | 9/7/2026 (Mon) Blockbuster Non-farm Payrolls, Treasury Yields Spike, Yet AI Stocks Turn Bullish? ... | streams | whisper | https://www.youtube.com/watch?v=c4IT1Mwb_Pg |

> 複核：本表 **64 列 ＝ `in_window_count` ＝ `succeeded`**；逐片 `transcript_source` 加總 ＝ whisper 64 ＝ 64；逐片時長加總 128,460 秒 ≈ `total_duration_seconds` 128,460 秒。

### 2.3 曲搏科技教室 Dr. K Class（slug：`qubo-dr-k-class-alt`）

科技科普＋半導體／先進封裝／AIDC／光電／生醫供應鏈判讀；單一品牌，不另立第二頻道條目。

**抓取與語料統計**

| 指標 | 數值 |
| --- | --- |
| 抓取日期 | 2026-12-07T10:58:44.845726+00:00（UTC；report.json 產生時間） |
| 語料窗（`since`） | 2026-09-06 ～ 2026-12-07 |
| 頻道總目錄（`total_catalog`） | 2,150 筆 |
| 窗內項目數（`in_window_count`） | **18 部** |
| 成功抓取（`succeeded`） | **18 部** |
| 失敗（`failed_count`） | **0 部** |
| by_tab | videos 分頁 13 部 + streams 分頁 5 部 |
| 字幕層逐字稿 | **0 部** |
| 本機 Whisper 逐字稿（`whisper_count`） | **18 部** |
| Whisper 比例（`whisper_ratio`） | **1.0（18/18 ＝ 100.0%）** |
| 總時長（`total_duration_seconds`） | 27,897 秒（7 小時 44 分 57 秒） |
| 逐字稿分段數（`total_segments`） | 178 段 |
| 日期無法解析而未納入（`unresolved_date_count`） | 604 筆 |
| streams 分頁總數 / 窗內 | 1,099 / 5 |
| 上架日期範圍（窗內） | 2026-09-10 ～ 2026-12-03（新→舊共 18 部） |

- **EP 系列直播（streams 5 部）**：窗內直播為固定節目序號的觀眾問答系列 EP323（2026-09-18）～EP327（2026-11-27），每集觸及十多檔個股，屬資訊整理而非推薦。
- **streams 覆蓋限制（重要，如實揭露）**：streams 分頁交錯排序、直播總數眾多，日期探測在 **800 probe 預算內**即耗盡（catalog `early_stop_reasons.streams = probe-budget-800`、`date_probes_used = 800`）。在已列舉的 1,099 筆 streams 項目中，**604 筆日期無法解析**、5 筆落在窗內。**因此本檔不對「窗內直播總數」宣稱完整**：若交錯分頁仍藏有更多窗內直播，本語料屬於低估。
- **全數 Whisper**：18 部 100% 本機 ASR 轉譯，逐片信心水準約 45%–91%，專有名詞誤識普遍（揮達＝輝達、音飛鈴＝英飛凌）。

**逐片表（18 列；只收 `in_window=true` 項目；逐字稿來源以逐片 checkpoint 為準）**

| video_id | 上架日期 | 標題（別名化） | tab | transcript_source | watch URL |
| --- | --- | --- | --- | --- | --- |
| `7KI577RcaU0` | 2026-12-03 | Jensen Huang’s Big Return! Where Will Data Centers Get Their Power? The Next Hurdle for AIDC: Can... | videos | whisper | https://www.youtube.com/watch?v=7KI577RcaU0 |
| `YEhNgfqFUB4` | 2026-12-02 | TSMC’s New "Black Tech" Breakthrough: Why Advanced Manufacturing Fears a Single Speck of Dust? EU... | videos | whisper | https://www.youtube.com/watch?v=YEhNgfqFUB4 |
| `OyVfIASfB44` | 2026-11-27 | 【曲搏科技問答 EP327】波若威、輝達、億而得、上詮、大量、印能、華為、三星、倉和、SpaceX、群聯、山太士、英特爾、聯發科、微軟、鴻海、雙鴻、健策、零壹 | streams | whisper | https://www.youtube.com/watch?v=OyVfIASfB44 |
| `m13gociYgMQ` | 2026-11-17 | Dr. K Explains! The World’s First 8-Inch Single-Crystal Diamond Wafer Is Here! How Are Diamond Tr... | videos | whisper | https://www.youtube.com/watch?v=m13gociYgMQ |
| `2YjnDsKWV-s` | 2026-11-12 | 【QuBo Tech Class EP326】NVIDIA, CXMT, AMD, Binance, MPI, GIS, ITC | streams | whisper | https://www.youtube.com/watch?v=2YjnDsKWV-s |
| `NX8KMsJFpf4` | 2026-11-03 | Can the Immune System Really Be "Reset"? Gene Editing and Cell Therapy Will Revolutionize Future ... | videos | whisper | https://www.youtube.com/watch?v=NX8KMsJFpf4 |
| `dG67eKzo2To` | 2026-10-27 | Dr. K breaks it down! Is Largan Precision right to be bearish on Micro LED for CPO? Is it reall... | videos | whisper | https://www.youtube.com/watch?v=dG67eKzo2To |
| `cic8rFzVNkc` | 2026-10-23 | 【曲搏科技教室 EP325】英特爾、晶呈、創新服務、AMD、力成、Toppan、南電、景碩、欣興、宜鼎、晶化、東佑達、漢辰、營邦、天虹、康寧、崇越、補丁、台灣電鏡、牧德、聯一、聯友金屬、雍智、美光 | streams | whisper | https://www.youtube.com/watch?v=cic8rFzVNkc |
| `6uucvpMGxAQ` | 2026-10-21 | Musk made sports cars fly! 0-100 km/h in 0.8 seconds! What cutting-edge technology does the Tesla... | videos | whisper | https://www.youtube.com/watch?v=6uucvpMGxAQ |
| `eN_tkpy7OeA` | 2026-10-20 | Sony's "True RGB" Black Magic! RGB Backlighting Is Just the Beginning! How Does the Sony BRAVIA 9... | videos | whisper | https://www.youtube.com/watch?v=eN_tkpy7OeA |
| `crvZhB5RoRA` | 2026-10-13 | A Cure for Cancer Recurrence? Moderna’s mRNA Cancer Vaccine Hits Phase 3 Milestone! How Do "Neoan... | videos | whisper | https://www.youtube.com/watch?v=crvZhB5RoRA |
| `JkMWjp5AXhM` | 2026-10-09 | [Dr. K's Tech Classroom EP324]川湖、鋒霈、Intel、友達、Lumentum、Coherent、群創、昱鐳應材、兆通光電、Corning、大立光 | streams | whisper | https://www.youtube.com/watch?v=JkMWjp5AXhM |
| `oAIIOPWogWg` | 2026-10-06 | Too Much Power Consumption! Why Not Send AI to Space? Are Orbital Data Centers Feasible? | videos | whisper | https://www.youtube.com/watch?v=oAIIOPWogWg |
| `io8uwhodGLc` | 2026-10-01 | 人工智慧不能出錯還能自動化嗎？AI Agent落地的致命難題 | videos | whisper | https://www.youtube.com/watch?v=io8uwhodGLc |
| `8Mh41wFBUNw` | 2026-09-23 | More Crucial Than GAA? TSMC's Real 2nm Ace! Will Backside Power Delivery (BSPDN) Decide the Futur... | videos | whisper | https://www.youtube.com/watch?v=8Mh41wFBUNw |
| `TYW4vMPFJVo` | 2026-09-18 | 【曲搏科技教室 EP323】巨有、華鉬、威世波、先進光電、采鈺、群聯、友達、群創、輝達、雅特力、華邦、英飛凌、鈺邦、IBM、聯電、台積電、訊芯、台虹、Moderna、AXTI、揚博、勤凱、恆勁、勤誠 | streams | whisper | https://www.youtube.com/watch?v=TYW4vMPFJVo |
| `RXGtXzWYZsY` | 2026-09-15 | ZEISS! The Giant Behind AI Chips! | videos | whisper | https://www.youtube.com/watch?v=RXGtXzWYZsY |
| `MFdImUiCNPE` | 2026-09-10 | 不能只看台積電先進製程了！AI晶片下個關鍵戰場？先進封裝！載板！PCB印刷電路板！ | videos | whisper | https://www.youtube.com/watch?v=MFdImUiCNPE |

> 複核：本表 **18 列 ＝ `in_window_count` ＝ `succeeded`**；逐片 `transcript_source` 加總 ＝ whisper 18 ＝ 18；逐片時長加總 27,897 秒 ≈ `total_duration_seconds` 27,897 秒。

### 2.4 財鼠兄弟 ZRBros（slug：`zrbros-alt`）

理財教育＋ETF 基本功＋公開數據查證；雙人搭檔的月度常態追蹤型節目。

**抓取與語料統計**

| 指標 | 數值 |
| --- | --- |
| 抓取日期 | 2026-12-07T10:23:53.638255+00:00（UTC；report.json 產生時間） |
| 語料窗（`since`） | 2026-09-06 ～ 2026-12-07 |
| 頻道總目錄（`total_catalog`） | 798 筆 |
| 窗內項目數（`in_window_count`） | **7 部** |
| 成功抓取（`succeeded`） | **7 部** |
| 失敗（`failed_count`） | **0 部** |
| by_tab | videos 分頁 7 部 |
| 字幕層逐字稿 | **0 部** |
| 本機 Whisper 逐字稿（`whisper_count`） | **7 部** |
| Whisper 比例（`whisper_ratio`） | **1.0（7/7 ＝ 100.0%）** |
| 總時長（`total_duration_seconds`） | 6,720 秒（1 小時 52 分 0 秒） |
| 逐字稿分段數（`total_segments`） | 36 段 |
| 日期無法解析而未納入（`unresolved_date_count`） | 0 筆 |
| streams 分頁總數 / 窗內 | 23 / 0 |
| 上架日期範圍（窗內） | 2026-09-16 ～ 2026-12-06（新→舊共 7 部） |

- **窗內直播 0 部（非漏抓）**：streams 分頁共 23 部直播，全部早於語料窗（catalog `tab_counts.streams.total = 23`、`in_window = 0`），因此窗內語料全部來自 videos 分頁。
- **全數 Whisper**：7 部 100% 本機 ASR 轉譯，ETF 尾碼與投信名需對畫面確認。

**逐片表（7 列；只收 `in_window=true` 項目；逐字稿來源以逐片 checkpoint 為準）**

| video_id | 上架日期 | 標題（別名化） | tab | transcript_source | watch URL |
| --- | --- | --- | --- | --- | --- |
| `BCY1YAd-Bvc` | 2026-12-06 | 恐慌之月0050卻破400萬人 二大訊號看極端情境😲 千億ETF在AI利空扮演什麼角色？[國民ETF人氣榜2026年12月號] | videos | whisper | https://www.youtube.com/watch?v=BCY1YAd-Bvc |
| `ohLPXZDyEX4` | 2026-12-02 | 國泰00881+00830台美科技雙核心最佳組合！台灣科技龍頭+美國半導體霸主 掌握全球AI驅動力 ／ 財鼠ETF好同學 | videos | whisper | https://www.youtube.com/watch?v=ohLPXZDyEX4 |
| `ieMwKn0GcLY` | 2026-11-06 | 破紀錄暴跌時是誰接住你？406A逆勢竄紅原因分析 三大台灣50費用戰0050贏麻了[國民ETF人氣榜2026年11月號] | videos | whisper | https://www.youtube.com/watch?v=ieMwKn0GcLY |
| `7h4yOebVVII` | 2026-11-03 | 只有AI才代表成長？其實你錯過了很多隱形冠軍！台灣首次出現日本與歐洲的股票型月配主動式ETF到底有什麼驚豔之處？ ／ 財鼠ETF新同學 | videos | whisper | https://www.youtube.com/watch?v=7h4yOebVVII |
| `gFNZwGRlKc4` | 2026-10-08 | 股票投資賺太多？LINE Bank狂推3000萬內1.5%活存 樂天銀行取消Pi錢包PChome消費任務｜財鼠數位高利活儲2026Q4 FQ&A130 | videos | whisper | https://www.youtube.com/watch?v=gFNZwGRlKc4 |
| `olg_JkfFUDU` | 2026-10-06 | 超高配息很開心💰但三件事情不能忘記 00913績效破百趴的關鍵 當高含積遇上神山休眠 [國民ETF人氣榜2026年10月號] | videos | whisper | https://www.youtube.com/watch?v=olg_JkfFUDU |
| `pkE7nj9Ck4w` | 2026-09-16 | 2027減稅可以少繳多少？薪水越高買配息ETF反而越不利？竹科新貴的ETF投資與買房策略｜財鼠兄弟×昌益鉑翡 | videos | whisper | https://www.youtube.com/watch?v=pkE7nj9Ck4w |

> 複核：本表 **7 列 ＝ `in_window_count` ＝ `succeeded`**；逐片 `transcript_source` 加總 ＝ whisper 7 ＝ 7；逐片時長加總 6,720 秒 ≈ `total_duration_seconds` 6,720 秒。

### 2.5 陳鯤仁（slug：`chen-kunren-alt`）

投顧趨勢教育＋風控流程＋籌碼判讀；自居「法人／主力思維」翻譯者。

**抓取與語料統計**

| 指標 | 數值 |
| --- | --- |
| 抓取日期 | 2026-12-07T09:42:33.206934+00:00（UTC；report.json 產生時間） |
| 語料窗（`since`） | 2026-09-06 ～ 2026-12-07 |
| 頻道總目錄（`total_catalog`） | 965 筆 |
| 窗內項目數（`in_window_count`） | **132 部** |
| 成功抓取（`succeeded`） | **132 部** |
| 失敗（`failed_count`） | **0 部** |
| by_tab | videos 分頁 132 部 |
| 字幕層逐字稿 | **0 部** |
| 本機 Whisper 逐字稿（`whisper_count`） | **132 部** |
| Whisper 比例（`whisper_ratio`） | **1.0（132/132 ＝ 100.0%）** |
| 總時長（`total_duration_seconds`） | 235,262 秒（65 小時 21 分 2 秒） |
| 逐字稿分段數（`total_segments`） | 1,769 段 |
| 日期無法解析而未納入（`unresolved_date_count`） | 1 筆 |
| streams 分頁總數 / 窗內 | 0 / 0 |
| 上架日期範圍（窗內） | 2026-09-07 ～ 2026-12-07（新→舊共 132 部） |

- **無 streams 分頁**：本頻道沒有直播分頁（yt-dlp 回報 does not have a streams tab，catalog 記 `streams_skipped`），窗內 132 部全部來自 videos 分頁；**不存在「漏抓直播」問題**，也不可把缺直播解讀成內容型態結論。
- **全數 Whisper**：132 部 100% 本機 ASR 轉譯，無官方字幕可交叉驗證。

**逐片表（132 列；只收 `in_window=true` 項目；逐字稿來源以逐片 checkpoint 為準）**

| video_id | 上架日期 | 標題（別名化） | tab | transcript_source | watch URL |
| --- | --- | --- | --- | --- | --- |
| `C4kGOf5-RUo` | 2026-12-07 | 【大怒神警報】輝達財報驚傳遲繳，台積營收前，這事必做！(字幕版) 2026.12.07 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=C4kGOf5-RUo |
| `d5I3piPQi-A` | 2026-12-05 | 【輝達財報，驚傳遲交】台積電ADR暴跌，下週一這事必做！(字幕版) 2026.12.05 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=d5I3piPQi-A |
| `zfKaT7pO4Qc` | 2026-12-04 | 【慘跌千點】今晚非農魔王！升息恐再殺，下週一這事必做！(字幕版) 2026.12.04 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=zfKaT7pO4Qc |
| `FoVTp5qv4gQ` | 2026-12-04 | 【變盤警告】今晚非農魔王數據，下週升息這事必做！(字幕版) 2026.12.04 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=FoVTp5qv4gQ |
| `h3hqhPvRtGs` | 2026-12-03 | 【黃仁勳今晚聽證】飆千點拉高逃命？作帳行情這事必做！(字幕版) 2026.12.03 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=h3hqhPvRtGs |
| `giyZja721ps` | 2026-12-03 | 【誘多再殺？】黃仁勳今晚11點參院聽證，開盤這事必做！(字幕版) 2026.12.03 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=giyZja721ps |
| `xnHqnY7ANiw` | 2026-12-02 | 【變盤警告】開高狂殺1771點！明晚黃仁勳聽證，這事必做！(字幕版) 2026.12.02 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=xnHqnY7ANiw |
| `gV3WwSI_3tw` | 2026-12-02 | 【追高警報！】黃仁勳過關，夜盤再漲700點，持股這事必做！(字幕版) 2026.12.02 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=gV3WwSI_3tw |
| `eYGndjJ5vMQ` | 2026-12-01 | 【誘多陷阱】外資轉買、空單卻飆近11萬口！這事必做！(字幕版) 2026.12.01 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=eYGndjJ5vMQ |
| `2o_K9vNXKYE` | 2026-12-01 | 【外資空單11萬口】狂漲1172點又殺！變盤警報，這事必做！2026.12.01 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=2o_K9vNXKYE |
| `jWgK42jK6yE` | 2026-11-30 | 【反彈逃命!?】台股狂漲1811點！本週還有2炸彈，這事必做！(字幕版) 2026.11.30 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=jWgK42jK6yE |
| `5rcCe4TL9Mw` | 2026-11-30 | 【選後軋空外資？】MSCI調整爆量，台股大怒神這事必做！(字幕版) 2026.11.30 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=5rcCe4TL9Mw |
| `N-HRRiCmiRY` | 2026-11-28 | 【選後不護盤!?】國安基金真相！下週一恐大怒神！這事必做！(字幕版) 2026.11.28 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=N-HRRiCmiRY |
| `f979ZPWDsm4` | 2026-11-27 | 【變盤警告】國家隊4千億護盤、外資狂賣破兆！這訊號必看！(字幕版) 2026.11.27 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=f979ZPWDsm4 |
| `YPiy0UCPE_Y` | 2026-11-27 | 【週一變盤！】千檔下跌，量能急凍！外資再殺，這事必做！(字幕版) 2026.11.27 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=YPiy0UCPE_Y |
| `Q-3L1pr7WCY` | 2026-11-26 | 【護盤陷阱？】國家隊能擋外資千億賣壓？套牢這事必做！(字幕版) 2026.11.26 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=Q-3L1pr7WCY |
| `6jtpKqc1Rbo` | 2026-11-26 | 【反彈陷阱!?】大漲956點是假的？外資回來再殺？這事必做！(字幕版) 2026.11.26 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=6jtpKqc1Rbo |
| `Kp1k1WCAOXo` | 2026-11-25 | 【狂崩3441點】昨天漲停、今天跌停，逃命警報，這事必做！(字幕版) 2026.11.25 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=Kp1k1WCAOXo |
| `9nN_YB52Gpg` | 2026-11-25 | 【關稅警告】費半跌近8%，台指大跌1800點，拉高出貨快逃？(字幕版) 2026.11.25 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=9nN_YB52Gpg |
| `k2qQ-erAq0c` | 2026-11-24 | 【600檔漲停】台股狂漲3300點，明天這事必做！(字幕版) 2026.11.24 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=k2qQ-erAq0c |
| `fSGIrBzp0T8` | 2026-11-24 | 【追高警告】台指噴3000點，台積ADR漲14%，開盤這事必做！(字幕版) 2026.11.24 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=fSGIrBzp0T8 |
| `FZFjiMJRuyo` | 2026-11-23 | 【黃仁勳回任？】狂震1666點底部到了？台股反彈這事必做！(字幕版) 2026.11.23 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=FZFjiMJRuyo |
| `CtzeRTCK2wk` | 2026-11-23 | 【逃命陷阱】限空令救市、輝達盤後漲，反彈別接刀這事必做！(字幕版) 2026.11.23 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=CtzeRTCK2wk |
| `X8Eumq3Jkqc` | 2026-11-21 | 【輝達崩14%】融資斷頭大逃殺！週一開盤這事必做！(字幕版) 2026.11.21 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=X8Eumq3Jkqc |
| `z8VjeEtwTtc` | 2026-11-20 | 【斷頭賣壓】國安基金、限空令擋不住！套牢股這事必做！(字幕版) 2026.11.20 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=z8VjeEtwTtc |
| `5JqXJIXx5Xs` | 2026-11-20 | 【史上第三慘】崩2393點！台股台積破底，下週必做！(文字版) 2026.11.20 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=5JqXJIXx5Xs |
| `ls98t2MWb24` | 2026-11-19 | 【輝達利多出盡】聯準會預告再升息2碼，別接刀這事必做！(字幕版) 2026.11.19 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=ls98t2MWb24 |
| `4q-J2cfv19o` | 2026-11-19 | 【明天還會跌？】慘崩1768點！投信多殺多，套牢這事必做！(字幕版) 2026.11.19 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=4q-J2cfv19o |
| `q47Wmn7jaEw` | 2026-11-18 | 【輝達財報風暴】拒絕黃仁勳回任執行長，台股AI誰來救？(字幕版) 2026.11.18 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=q47Wmn7jaEw |
| `coOUXrnG19w` | 2026-11-18 | 【輝達財爆】狂震1678點！主動ETF殺盤，套牢股這事必做！(字幕版) 2026.11.18 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=coOUXrnG19w |
| `PbimVzJFwaM` | 2026-11-17 | 【千點大怒神】國安基金不護盤？1400檔好壞通殺，這事必做！(字幕版) 2026.11.17 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=PbimVzJFwaM |
| `FE8OL69LuuE` | 2026-11-17 | 【止跌關鍵】輝達再跌4%、台積ADR再崩6%，國安基金去哪了？(字幕版) 2026.11.17 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=FE8OL69LuuE |
| `YHbZLqpy-ZQ` | 2026-11-16 | 【狂殺1694檔】台股史上第2大跌點，主力逃命？這事必做！(字幕版) 2026.11.16 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=YHbZLqpy-ZQ |
| `DnXcSO4vrbU` | 2026-11-16 | 【逃命警告】3大未爆彈，週三同日引爆！避免斷頭這事必看！(字幕版) 2026.11.16 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=DnXcSO4vrbU |
| `7VniOTgEEgI` | 2026-11-14 | 【大怒神警告】外資空單10萬口！週三3未爆彈？週一必做！(字幕版) 2026.11.14 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=7VniOTgEEgI |
| `naF-GH3fp0E` | 2026-11-13 | 【斷頭危機】輝達崩4%再破底、台股警報？拉高逃命這事必做！(字幕版) 2026.11.13 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=naF-GH3fp0E |
| `6bfDFdPWw8E` | 2026-11-13 | 【黃仁勳辭職】狂漲1398點！下週一變盤警告，這事必做！(字幕版) 2026.11.13 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=6bfDFdPWw8E |
| `hLa90Wxh0Es` | 2026-11-12 | 【V轉騙局!?】台股暴殺1165點！黃仁勳恐下台，這事必做！(字幕版) 2026.11.12 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=hLa90Wxh0Es |
| `g-c63Ahb19I` | 2026-11-12 | 【輝達重挫9%】黃仁勳陷風暴！AI拉警報，台股這事必做！(字幕版) 2026.11.12 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=g-c63Ahb19I |
| `MxNL7mU00ts` | 2026-11-11 | 【拉高再殺？】台股狂漲6000點，續抱？逃命？(字幕版) 2026.11.11 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=MxNL7mU00ts |
| `kYHz-e8I3UM` | 2026-11-10 | 【報復V轉】台指盤後飆漲千點，輝達卻崩4%，開盤這事必做！(字幕版) 2026.11.10 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=kYHz-e8I3UM |
| `7_SGtct3sUc` | 2026-11-10 | 【拉高逃命？】台積飆高、外資狂倒貨！這事必做！(字幕版) 2026.11.10 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=7_SGtct3sUc |
| `xICriIbzoWk` | 2026-11-09 | 【反彈陷阱】國安護盤狂漲1960點！報復V轉，看3訊號！(字幕版) 2026.11.09 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=xICriIbzoWk |
| `E_GUc3cTtFw` | 2026-11-09 | 【國安基金護盤必買8檔】底部到了？先拉再殺？這事必做！(字幕版) 2026.11.09 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=E_GUc3cTtFw |
| `bUY6RHPmwqY` | 2026-11-07 | 【國安基金進場】台積漲6%，外資卻連21賣，週一開高別追？(字幕版) 2026.11.07 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=bUY6RHPmwqY |
| `hFxB_zu8r3Q` | 2026-11-06 | 【史上最大崩盤】國安基金進場護盤!?下週有救這事必做！(字幕版) 2026.11.06 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=hFxB_zu8r3Q |
| `If3_gWuwfWA` | 2026-11-06 | 【台積跌停警告】夜盤大跌3千點，AI大逃殺，回穩盯這2訊號！(字幕版) 2026.11.06 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=If3_gWuwfWA |
| `XOWszojQRBg` | 2026-11-05 | 【監管風暴】AI禁令、千檔大跌！融資斷頭警告，這事必做！(字幕版) 2026.11.05 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=XOWszojQRBg |
| `W10fUP22dP4` | 2026-11-05 | 【反彈逃命？】外資狂賣1499億，台積再破底，別接刀這事必做！(字幕版) 2026.11.05 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=W10fUP22dP4 |
| `orI9bO6Xer4` | 2026-11-04 | 【融資斷頭】AMD飆9%、台積反彈，AI止血盯這訊號！(字幕版) 2026.11.04 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=orI9bO6Xer4 |
| `MKvg4KRoWoI` | 2026-11-04 | 【變盤警告】爆量千點下影線！融資斷頭，止跌還是誘多？(字幕版) 2026.11.04 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=MKvg4KRoWoI |
| `_FcQ6Rgr4rA` | 2026-11-03 | 【斷頭警告】夜盤大跌917點、台積電破底，別接刀這事必做！(字幕版) 2026.11.03 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=_FcQ6Rgr4rA |
| `13435hj4IV4` | 2026-11-03 | 【破底危機】台股殺1600點、1700檔倒地！回穩關鍵這事必看！(字幕版) 2026.11.03 台股盤後 #仁者無敵 #陳鯤仁 | videos | whisper | https://www.youtube.com/watch?v=13435hj4IV4 |
| `XZbtCjNfoe4` | 2026-11-02 | 【股災警報】費半大跌7.2%，夜盤慘崩867點，開盤這事必做！(字幕版) 2026.11.02 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=XZbtCjNfoe4 |
| `S-nXu61empY` | 2026-11-02 | 【接刀警告】美國期中選舉倒數！台股量縮反彈這事必做！(字幕版) 2026.11.02 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=S-nXu61empY |
| `wccHCtrXg48` | 2026-10-31 | 【暴跌警告】台積ADR重挫6%，費半崩7%、週一這事別做！(字幕版) 2026.10.31 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=wccHCtrXg48 |
| `EBWzF2u8mAU` | 2026-10-30 | 【大逃殺】外資狂賣9千億！台股崩5千點，週一這事必做！(字幕版) 2026.10.30 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=EBWzF2u8mAU |
| `8SZX9qep4LE` | 2026-10-30 | 【AI財報爆雷】亞馬遜崩7%，台股慘跌千點，別接刀這事必做！(字幕版) 2026.10.30 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=8SZX9qep4LE |
| `KgRQJRl238k` | 2026-10-29 | 【AI財報風暴】千點重挫、1300檔跌！賣股前這事必看！(字幕版) 2026.10.29 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=KgRQJRl238k |
| `CJjN-dhbhOc` | 2026-10-29 | 【大怒神警告】谷歌崩10%，台積盤後跌2%，開盤這事必做！(字幕版) 2026.10.29 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=CJjN-dhbhOc |
| `SkDYIXJLoyg` | 2026-10-28 | 【假拉高、真殺盤？】Fed決戰、科技財報！明天變盤這事必做！(字幕版) 2026.10.28 台股盤後 #仁者無敵 #陳鯤仁 | videos | whisper | https://www.youtube.com/watch?v=SkDYIXJLoyg |
| `GZ8mcielSrI` | 2026-10-28 | 【開高警告】Anthropic上市，台積ADR飆3%，最大風險是他！(字幕版) 2026.10.28 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=GZ8mcielSrI |
| `zLuFMUFFnHQ` | 2026-10-27 | 【大怒神警報】Fed會議、CSP財報、美伊戰火！本週這事必做！(字幕版) 2026.10.27 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=zLuFMUFFnHQ |
| `OS0EMRDGlNY` | 2026-10-27 | 【開盤警報】補跌或反攻？台股台積先看這價，別接刀這事必做！(字幕版) 2026.10.27 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=OS0EMRDGlNY |
| `Ez6XqUO5jL0` | 2026-10-24 | 【暴跌警告】費半崩6%台積跌3%，台股補跌千點？這事必做！(字幕版) 2026.10.24 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=Ez6XqUO5jL0 |
| `ywDbS05RMVc` | 2026-10-22 | 【颱風警報】1400檔下跌！主力狂洗，好壞通殺這事必做！(字幕版) 2026.10.22 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=ywDbS05RMVc |
| `CEtAtKaO60Q` | 2026-10-22 | 【變盤警告】外資僅買22億、融資暴增63億！反彈誰在倒貨？(字幕版) 2026.10.22 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=CEtAtKaO60Q |
| `SrHUfm3KFss` | 2026-10-21 | 【變盤警告】夜盤噴634點、外資連10砍！結算開高這事必做！(字幕版) 2026.10.21 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=SrHUfm3KFss |
| `55p4bn1LV0s` | 2026-10-21 | 【現追現套】狂漲962點、再殺600點！主力誘多，這事必做！(字幕版) 2026.10.21 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=55p4bn1LV0s |
| `mO2KnTjG8hc` | 2026-10-20 | 【破線警報】台股台積同步失守？外資連賣，多殺多這事必做！(字幕版) 2026.10.20 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=mO2KnTjG8hc |
| `WxAVnJUH4OE` | 2026-10-20 | 【多殺多警告】外資連9賣，台積連9砍！下影線誘多，別接刀！(字幕版) 2026.10.20 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=WxAVnJUH4OE |
| `v5WL3Y1fdqs` | 2026-10-19 | 【逃命警告】外資狂賣5862億！破季線多殺多，3訊號才止跌！(字幕版) 2026.10.19 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=v5WL3Y1fdqs |
| `mrkk2UJ83To` | 2026-10-19 | 【多殺多警報】1500檔全嚇跌！季線洗盤，別接刀這事必做！(字幕版) 2026.10.19 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=mrkk2UJ83To |
| `qGVsIU_Id90` | 2026-10-17 | 【股災警報】油價狂飆費半8連黑！下週一開盤暴跌別亂殺低！(字幕版) 2026.10.17 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=qGVsIU_Id90 |
| `qlJw1hCO1XU` | 2026-10-16 | 【外資逃殺】狂賣3025億！台積利多出盡？別接刀這事必做！(字幕版) 2026.10.16 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=qlJw1hCO1XU |
| `M3LdZbR36HU` | 2026-10-16 | 【主力換股】台積不漲、聯發科反攻！下週又有爆雷？這檔必看 (字幕版) 2026.10.16 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=M3LdZbR36HU |
| `SzcoMH5pWyI` | 2026-10-15 | 【暴跌警告】台股殺1600點！台積法說能救多頭？這事必做！(字幕版) 2026.10.15 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=SzcoMH5pWyI |
| `PDMZsWau3bw` | 2026-10-15 | 【通膨引爆】CPI超預期、費半崩4%！台積法說這事必做！(字幕版) 2026.10.15 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=PDMZsWau3bw |
| `qs0xlnc_YGg` | 2026-10-14 | 【反彈陷阱】夜盤彈363點、今晚CPI通膨引爆！開盤這事必做！(字幕版)  2026.10.14 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=qs0xlnc_YGg |
| `_xe5FQ_Yedc` | 2026-10-14 | 【誘多警告】台股衝高殺尾只漲284點！台積法說前別亂追！(字幕版) 2026.10.14 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=_xe5FQ_Yedc |
| `uq44GAck-Zk` | 2026-10-13 | 【誘多陷阱】夜盤跌399點、台積ADR連5跌！別接刀這事必做！(字幕版) 2026.10.13 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=uq44GAck-Zk |
| `KRxHtGcBPEY` | 2026-10-13 | 【暴跌警告】狂殺1200點、千檔下跌！台積法說前這事必做！(字幕版) 2026.10.13 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=KRxHtGcBPEY |
| `WVMOci6Stqw` | 2026-10-12 | 【變盤警告】CPI、台積法說2大未爆彈！主力陷阱這事必做！(字幕版) 2026.10.12 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=WVMOci6Stqw |
| `G94E-CgSDCc` | 2026-10-12 | 【開盤警報】美股台積雙殺、油價飆破百！主力陷阱這事別做！2026.10.12 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=G94E-CgSDCc |
| `Cd3ooEr9ySw` | 2026-10-11 | 【暴跌警告】台積ADR跌4%、油價狂飆！週一開盤這事必做！(字幕版) 2026.10.11 週日緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=Cd3ooEr9ySw |
| `kV6_j2il-2A` | 2026-10-08 | 【五萬失守】台積跌2%、通膨飆破警戒！3天連假這事必做！2026.10.08 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=kV6_j2il-2A |
| `dhWh-FGa3CI` | 2026-10-08 | 【變盤警告】台積營收爆意外！5萬魔咒抓交替，這事別做！(字幕版) 2026.10.08 台股盤後 #仁者無敵 #陳鯤仁 | videos | whisper | https://www.youtube.com/watch?v=dhWh-FGa3CI |
| `M-o8pXZjDzk` | 2026-10-07 | 【變盤警告】台積壓盤！國巨、南亞上攻！5萬點前這事別做！(字幕版) 2026.10.07 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=M-o8pXZjDzk |
| `0XhsnD8NZek` | 2026-10-07 | 【變盤警告】美股創高、夜盤翻黑！主力倒貨，開盤這事別做！2026.10.07 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=0XhsnD8NZek |
| `deKS6AwfO3c` | 2026-10-06 | 【誘多陷阱】台積創高，聯電、聯發科、國巨通殺！別亂接刀！2026.10.06 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=deKS6AwfO3c |
| `B2NXQWdQTL8` | 2026-10-06 | 【變盤警報】夜盤破五萬！拉台積出個股，開盤這事別做！2026.10.06  台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=B2NXQWdQTL8 |
| `hCL3F9VIM-o` | 2026-10-05 | 【誘多陷阱】台積創高、千檔下跌！主力出貨？這事必做！(字幕版) 2026.10.05 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=hCL3F9VIM-o |
| `WNbJKwYrhNM` | 2026-10-05 | 【誘多陷阱】台指夜盤飆677點，三大未爆彈！開高這事必做！2026.10.05 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=WNbJKwYrhNM |
| `hBKuogWXUxs` | 2026-10-03 | 【變盤警告!?】升息機率剩23%！台股衝5萬，週一這事別做！(字幕版) 2026.10.03 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=hBKuogWXUxs |
| `T_UtoS0I_Fc` | 2026-10-02 | 【主力洗盤】台積聯發科不漲、國巨狂噴！下週變盤這事必做！(字幕版) 2026.10.02 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=T_UtoS0I_Fc |
| `RbigNr-j6bM` | 2026-10-02 | 【主力陷阱】美股翻紅，夜盤反跌268點！油價破百開盤別追高！2026.10.02   台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=RbigNr-j6bM |
| `fgWY5EQIRmY` | 2026-10-01 | 【誘多陷阱】PCE降溫、美光財報爆表！台股追高警告這事別做！2026.10.01 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=fgWY5EQIRmY |
| `_1UbZ6C8WUU` | 2026-10-01 | 【主力陷阱】被動元件、ABF狂飆！記憶體為何不漲？別買錯！2026.10.01 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=_1UbZ6C8WUU |
| `eOG77SHD8aY` | 2026-09-30 | 【誘多陷阱】台積殺尾盤，友達群創漲停，主力洗盤這事必做！(字幕版) 2026.09.30 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=eOG77SHD8aY |
| `TziR9FezW74` | 2026-09-30 | 【誘多陷阱】狂漲700點！外資倒貨聯發科崩7%，開盤這事別做！2026.09.30 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=TziR9FezW74 |
| `ta_ptO-AL0U` | 2026-09-29 | 【主力陷阱】7大利多齊發台股反跌！別亂追這事必做！(字幕版) 2026.09.29 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=ta_ptO-AL0U |
| `8tkahwJmUCk` | 2026-09-29 | 【五萬警報】七大利多齊發卻遇美股全跌！台股開盤這事必做！】2026.09.29 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=8tkahwJmUCk |
| `iOe8GfSCDP8` | 2026-09-24 | 【中秋警告】油價飆破百元！夜盤崩400點，4天連假這事必做！2026.09.24 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=iOe8GfSCDP8 |
| `PbhwjahE8OY` | 2026-09-24 | 【變盤警告】中秋節前最後洗盤，下週噴出？套牢股這事必做！(字幕版) 2026.09.24 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=PbhwjahE8OY |
| `fOurSHpAF7w` | 2026-09-23 | 【中秋警報】拉台積撐盤、中小型股出貨？別追高，這事必做！(字幕版) 2026.09.23 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=fOurSHpAF7w |
| `anZ5qT8zNck` | 2026-09-23 | 【誘多警告】五大利多齊發！提防主力偷出貨，台股開盤別追！2026.09.23 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=anZ5qT8zNck |
| `pgxsPZOXZ2Q` | 2026-09-22 | 【高檔陷阱】台股創史高卻殺千檔！主力偷出貨？這事必做！(字幕版) 2026.09.22 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=pgxsPZOXZ2Q |
| `gtrg5D3dNwQ` | 2026-09-22 | 【變盤警告】夜盤狂飆700、台股新高！台積利多，這事必做！2026.09.22 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=gtrg5D3dNwQ |
| `3gGdTNePrqU` | 2026-09-21 | 【誘多陷阱】台積領軍，8利多齊發？追高套牢，開盤這事別做！2026.09.21 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=3gGdTNePrqU |
| `2hR3r1CX8E0` | 2026-09-21 | 【中秋變盤】4天漲2200點！主力誘多？別亂追高這事必做！(字幕版) 2026.09.21 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=2hR3r1CX8E0 |
| `_2VSH_82hZ4` | 2026-09-19 | 【3大未爆彈】川習會、美伊戰火、中秋變盤！週一這事別做！(字幕版) 2026.09.19 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=_2VSH_82hZ4 |
| `hIjdegFcWL4` | 2026-09-18 | 【誘多陷阱】台積電傳漲價、夜盤飆700點！先別買這事必做！2026.09.18 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=hIjdegFcWL4 |
| `Nw6JK7SBrwk` | 2026-09-18 | 【誘多警報】3天飆1600點別追高！主力陷阱，下週這事必做！(字幕版) 2026.09.18 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=Nw6JK7SBrwk |
| `LzNuaB3B1AQ` | 2026-09-17 | 【升息風暴】華許升1碼還要再升！台股大怒神，開盤這事必做 2026.09.17 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=LzNuaB3B1AQ |
| `FKhXO7fqQiw` | 2026-09-17 | 【主力陷阱】升息1碼台股反漲！2天噴千點，別亂追這事必做！(字幕版) 2026.09.17 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=FKhXO7fqQiw |
| `Wn3Ra0BzJ_Y` | 2026-09-16 | 【升息警告】台積2710元是假利多？別追高，套牢這事必做！(字幕版) 2026.09.16 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=Wn3Ra0BzJ_Y |
| `9kuDSVlSBh0` | 2026-09-16 | 【升息倒數】油價108、五利空壓頂！台股窒息量，這事必做！2026.09.16 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=9kuDSVlSBh0 |
| `f8dWTEgAM2Y` | 2026-09-15 | 【崩盤陷阱】費半暴跌近6%，ＡＩ接管世界？賣股前這事必做！2026.09.15 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=f8dWTEgAM2Y |
| `4JAmB0xSbuM` | 2026-09-15 | 【變盤倒數】窒息量要破底？明天買點浮現，這事必做！(字幕版) 2026.09.15 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=4JAmB0xSbuM |
| `ouCRj4aQ0j0` | 2026-09-14 | 【誘多陷阱】週四升息87%！AI三巨頭急踩煞車！開盤這事必做！ 2026.09.14 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=ouCRj4aQ0j0 |
| `X5rgxklRV4U` | 2026-09-14 | 【空襲警報】AI踩煞車！升息油價利空齊發，這事一定要做！(字幕版) 2026.09.14 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=X5rgxklRV4U |
| `_fwyQNLnFKw` | 2026-09-12 | 【通膨引爆】升息機率飆87%，台股拉高快逃？週一這事必做！(字幕版) 2026.09.12 週六緊急加錄 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=_fwyQNLnFKw |
| `odFk6Pmpz98` | 2026-09-11 | 【崩跌警告】夜盤崩800、油價逼110！升息風暴開盤這事別做！2026.09.11 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=odFk6Pmpz98 |
| `aaAlLkRfA8U` | 2026-09-11 | 【空襲警報】CPI引爆升息，暴跌千點1300檔通殺，這事必做！(字幕版) 2026.09.11 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=aaAlLkRfA8U |
| `OYS4JxymVY0` | 2026-09-10 | 【主力陷阱】台積營收爆好！台股卻大跌，升息風暴這事別做！2026.09.10 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=OYS4JxymVY0 |
| `5yrdTq5W3M8` | 2026-09-10 | 【崩盤警報】油價破百、通膨再起！升息風暴，開盤這事別做！2026.09.10 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=5yrdTq5W3M8 |
| `QZU3yHYjS30` | 2026-09-09 | 【誘多陷阱】油價逼100美元！主力拉台積掩護出貨，這事別做！2026.09.09 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=QZU3yHYjS30 |
| `BYeBruxGAF0` | 2026-09-09 | 【升息風暴】通膨CPI恐爆表，主力量縮陷阱，套牢這事別做！(字幕版) 2026.09.09 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=BYeBruxGAF0 |
| `x5_D0VGPqZU` | 2026-09-08 | 【逃命倒數】緯創廣達、1200檔慘跌，主力拉高出貨這事別做！(字幕版) 2026.09.08 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=x5_D0VGPqZU |
| `f6fxnLEQ-Do` | 2026-09-08 | 【逃命警告】油價恐飆120美元！外資拉高出貨，開盤這事別做！2026.09.08 台股盤前 #財經早點名 | videos | whisper | https://www.youtube.com/watch?v=f6fxnLEQ-Do |
| `Z17pP7ceILk` | 2026-09-07 | 【升息警報】聯電、聯發科漲停，主力陷阱！這動作千萬別做！(字幕版) 2026.09.07 台股盤後 #仁者無敵 | videos | whisper | https://www.youtube.com/watch?v=Z17pP7ceILk |
| `MaLd2kMAAk8` | 2026-09-07 | 【誘多陷阱】升息機率飆高，主力拉高倒貨！開盤這事別做！2026.09.07 台股盤前 #財經早點名 #陳鯤仁 | videos | whisper | https://www.youtube.com/watch?v=MaLd2kMAAk8 |

> 複核：本表 **132 列 ＝ `in_window_count` ＝ `succeeded`**；逐片 `transcript_source` 加總 ＝ whisper 132 ＝ 132；逐片時長加總 235,262 秒 ≈ `total_duration_seconds` 235,262 秒。

### 2.6 小Chan說（slug：`xiaochan-talk-alt`）

財經科普＋世界經濟史＋制度解釋；「解釋機制，不給訊號」。

**抓取與語料統計**

| 指標 | 數值 |
| --- | --- |
| 抓取日期 | 2026-12-06T20:27:34.345853+00:00（UTC；report.json 產生時間） |
| 語料窗（`since`） | 2026-09-06 ～ 2026-12-07 |
| 頻道總目錄（`total_catalog`） | 162 筆 |
| 窗內項目數（`in_window_count`） | **5 部** |
| 成功抓取（`succeeded`） | **5 部** |
| 失敗（`failed_count`） | **0 部** |
| by_tab | videos 分頁 5 部 |
| 字幕層逐字稿 | **0 部** |
| 本機 Whisper 逐字稿（`whisper_count`） | **5 部** |
| Whisper 比例（`whisper_ratio`） | **1.0（5/5 ＝ 100.0%）** |
| 總時長（`total_duration_seconds`） | 5,354 秒（1 小時 29 分 14 秒） |
| 逐字稿分段數（`total_segments`） | 29 段 |
| 日期無法解析而未納入（`unresolved_date_count`） | 0 筆 |
| streams 分頁總數 / 窗內 | 0 / 0 |
| 上架日期範圍（窗內） | 2026-09-09 ～ 2026-12-04（新→舊共 5 部） |

- **無 streams 分頁**：同陳鯤仁一路，本頻道沒有直播分頁（catalog 記 `streams_skipped`），窗內 5 部全部來自 videos 分頁。
- **全數 Whisper**：5 部 100% 本機 ASR 轉譯；語料極小（約 89 分鐘），只能就「窗內可觀察的做法」陳述。

**逐片表（5 列；只收 `in_window=true` 項目；逐字稿來源以逐片 checkpoint 為準）**

| video_id | 上架日期 | 標題（別名化） | tab | transcript_source | watch URL |
| --- | --- | --- | --- | --- | --- |
| `p5bC9gIP3hQ` | 2026-12-04 | 全球怎么同时陷入国债危机了？ | videos | whisper | https://www.youtube.com/watch?v=p5bC9gIP3hQ |
| `BHQEtI_JZhg` | 2026-11-19 | GTA背后的千亿豪赌 | videos | whisper | https://www.youtube.com/watch?v=BHQEtI_JZhg |
| `wu0zS1AuI_E` | 2026-10-09 | 史上最大现金收购案 富二代如何正确拼爹 | videos | whisper | https://www.youtube.com/watch?v=wu0zS1AuI_E |
| `R1-j8TFlqCo` | 2026-09-22 | 【硬核】俄乌打了四年多，到底谁在买单？ | videos | whisper | https://www.youtube.com/watch?v=R1-j8TFlqCo |
| `T7z71yENz94` | 2026-09-09 | 特朗普关税被判违法，这一整年白忙了? 现在关税什么情况? | videos | whisper | https://www.youtube.com/watch?v=T7z71yENz94 |

> 複核：本表 **5 列 ＝ `in_window_count` ＝ `succeeded`**；逐片 `transcript_source` 加總 ＝ whisper 5 ＝ 5；逐片時長加總 5,354 秒 ≈ `total_duration_seconds` 5,354 秒。

## 3. 二手來源列（secondary，非逐字稿）

- 本節保留來源登記職能中的二手來源：官方頁面、百科、書籍頁、第三方統計／產業頁與節目社群。**它們全部不是逐字稿，六路 Skill 的方法論一律不以二手來源為依據**；列出只為來源追溯。
- 本節連結為 Phase 2 沿用至今的第二手來源列，本次合併語料重建未逐筆重新驗證連結有效性；引用前請自行確認。

| 錯位別名 | 來源類型 | 標題／平台 | 日期／狀態 | 連結 |
| --- | --- | --- | --- | --- |
| 郭折融 | official | 投顧公司分析師頁（真實姓名） | 官方網站，需另行查證 | https://www.morerich.com.tw/teacher-profile-GuoZherong.html |
| 郭折融 | official | 逐字稿片頭公告的 LINE 社團連結 | 逐字稿片頭連結區 | https://lin.ee/5uLbdoG |
| 郭折融 | official | 逐字稿片頭公告的 Telegram 頻道連結 | 逐字稿片頭連結區 | https://t.me/a178178 |
| 郝哥的財經晧角 | secondary | 維基百科條目（真實節目名） | 百科，二手 | https://zh.wikipedia.org/zh-hant/%E6%B8%B8%E5%BA%AD%E7%9A%93 |
| 小Chan說 | secondary | OP 投資理財學院講師頁（第三方） | 第三方，二手 | https://opop.tw/xiao_lin_shuo/ |
| 小Chan說 | secondary | 博客來書籍《時勢》（書籍頁，非逐字稿） | 書籍，二手 | https://www.books.com.tw/products/0010984269 |
| 小Chan說 | sponsor（業配） | 影片內業配推廣連結（見 R1-j8TFlqCo 片頭口播） | 逐字稿可查，二手 | https://saily.com/xiaolin |
| 陳鯤仁 | official | 逐字稿說明欄的 LINE 官方帳號 | 23/132 部說明欄 | https://lin.ee/Z8OJTJY |
| 陳鯤仁 | cross-media | 電視節目時段（節目名稱與時段見逐字稿自述） | 120/132 部提及 | 逐字稿自述，不另附行銷頁 |
| 財鼠兄弟 ZRBros | official | Facebook 官方社群（羅馬拼音節目名） | 官方社群，二手 | https://www.facebook.com/zrbros/ |
| 財鼠兄弟 ZRBros | secondary | 維基百科條目（真實節目名） | 百科，二手 | https://zh.wikipedia.org/zh-hant/%E6%9F%B4%E9%BC%A0%E5%85%84%E5%BC%9F |
| 財鼠兄弟 ZRBros | secondary | 博客來書籍頁（非逐字稿） | 書籍，二手 | https://www.books.com.tw/products/0010852671 |
| 曲搏科技教室 Dr. K Class | secondary | 影片內轉述的二手資料（研究機構文章、白皮書、車媒報導） | 2026-09～2026-12 影片內引用，未逐篇驗證 | 見該 Skill 01／02 的引用段落 |
| 曲搏科技教室 Dr. K Class | secondary | Podcast 節目頁（真實英文副品牌） | Podcast，二手 | https://podcasts.apple.com/tw/podcast/id1531742702 |

## 4. 缺口與待補（如實登錄）

| 缺口 | 事實 | 影響 |
| --- | --- | --- |
| 郝哥的財經晧角會員專屬語料 | 另有 **84 部**影片因無法匿名解析上架日期，在 `catalog.json` 被標記 `unresolved-date` 而排除，未納入、未假裝抓到 | 該 Skill 語料為 64 部（61 直播＋3 影片），仍不代表節目全貌；推論時視為低估 |
| 曲搏 streams 覆蓋限制 | streams 分頁交錯排序、直播總數眾多；日期探測在 **800 probe 預算**耗盡（`early_stop_reasons.streams = probe-budget-800`），1,099 筆 streams 項目中 604 筆日期未解析，僅 5 筆落在窗內 | **不對窗內直播總數宣稱完整**；直播語料可能低估，跨頻道比較時不可當同量級 |
| 財鼠兄弟窗內直播為 0 | streams 分頁 23 部直播全部早於語料窗（`tab_counts.streams.in_window = 0`） | 窗內語料只有 videos 分頁 7 部；不可把「無窗內直播」解讀成內容型態結論 |
| 陳鯤仁、小Chan說無 streams 分頁 | 兩頻道沒有直播分頁（yt-dlp：does not have a streams tab；catalog 記 `streams_skipped`） | 不存在漏抓直播問題，但也無法評論其直播型內容 |
| 同日字幕版／直播版重複 | 郭折融同日節目常同時存在「字幕版／首播」（videos）與「直播重播」（streams）兩個版本 | 同一句可能出現兩次，**視為兩個獨立語料會高估證據量**；引用須註明 tab，禁止混拚 |
| 五路無官方字幕 | 郝哥的財經晧角、陳鯤仁、曲搏、財鼠兄弟、小Chan說五路字幕層皆不可得，逐字稿 100% 為本機 ASR（合計 226 部） | ASR 誤識無從交叉驗證，引用單句前必須回原影片 |
| 自有框架名詞未出現 | 陳鯤仁的「股市溫度計／多空溫冷線／趨勢操盤七式／創高守穩破壓」在本窗 132 部逐字稿中未出現 | 不可由口號反推任何公式或買賣條件 |
| 時點不齊 | 六路上架日橫跨 2026-09-07～2026-12-06，抓取於 2026-12-06～12-07（UTC） | 跨路比較須先對齊時點 |
| 長期立場變遷 | 語料只覆蓋近三個月，未做歷史立場追蹤 | 不推論任何一路的長期一致性 |
| 二手連結未重驗 | 本檔第 3 節連結沿用 Phase 2 來源列，本次未逐筆驗證 | 使用前自行確認 |
| 績效未驗證 | 六路的所有賽績、報酬、規模、人數敘事皆為當事人自述，無第三方交叉驗證 | 一律不得視為績效保證 |

## 5. 複核方式（任何數字都可回到原始資料）

1. 抓取統計：`data/channels/<slug>/report.json`（`source_breakdown` 加總 ＝ `succeeded`、`by_tab` 加總 ＝ `in_window_count`、`whisper_ratio`）
2. 時間窗過濾：`data/channels/<slug>/catalog.json` 的 `videos` 鍵，每筆的 `in_window`／`date`／`date_source`／`excluded_reason`／`tab`
3. 逐片 checkpoint：`data/channels/<slug>/videos/<video_id>.json` 的 `status` 與 `transcript_source`
4. 逐字稿原文：`output/<slug>-raw/references/video_{YYYYMMDD}_{video_id}.md`（含片段時間戳）
5. 切批與蒸餾依據：`data/channels/<slug>/batches/batch_XX.md` + `manifest.json`（manifest 含 tab 欄位）
6. 自動驗收：`.venv\Scripts\python.exe scripts\verify_rebuild.py --channel all --mode data`
7. 逐片表重彙編：`.venv\Scripts\python.exe scripts\build_hub_source_register.py`（斷言全部數字與 report.json 一致）

## 6. 免責

本檔僅為來源登記與追溯用途，不構成投資建議、要約或個股推薦。所有逐字稿版權屬原頻道與講者；引用請註明出處並回原影片確認。投資涉及風險，可能導致本金虧損。
