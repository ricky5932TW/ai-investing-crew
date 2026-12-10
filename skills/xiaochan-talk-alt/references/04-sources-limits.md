# 04 · 來源、限制與免責（小Chan說）

> 依 Phase 2 命名契約（`.planning/phases/02-skill/02-CONTEXT.md`）與本 quick task 的 T-vds-04：**真實名稱、頻道連結與業配資訊只允許出現在本檔**；`SKILL.md`、`01`、`02`、`03` 一律只用錯位別名「小Chan說」。
> 資料來源：`data/channels/xiaochan-talk-alt/report.json`（產生時間 2026-12-06T20:27:34Z）、`data/channels/xiaochan-talk-alt/batches/manifest.json`、`output/xiaochan-talk-alt-raw/references/video_*.md`。

## 1. 真實身份與來源對照

| 項目 | 內容 |
|---|---|
| Skill slug / frontmatter name | `xiaochan-talk-alt` |
| 對外別名 | 小Chan說 |
| 真實頻道名稱 | 小Lin说 |
| 真實頻道 URL | https://www.youtube.com/@xiao_lin_shuo/videos |
| 頻道影片總數（catalog） | 162 |
| 時間窗 | 2026-09-06（含）～2026-12-06 |

## 2. 語料範圍與覆蓋率（數字直接引自 report.json）

| 指標 | 數值 |
|---|---|
| 時間窗內影片數 `in_window_count` | 5 |
| 成功抓取 `succeeded` | 5 |
| 失敗 `failed_count` | 0 |
| 未決日期排除 `unresolved_date_count` | 0 |
| 逐字稿來源分布 `source_breakdown` | `whisper`: 5 |
| Whisper 部數 / 比例 | 5 / 5 = **100%** |
| 總片長 `total_duration_seconds` | 5354 秒（1 小時 29 分 14 秒） |
| 總時間分段數 `total_segments` | 29 |
| 覆蓋率（窗內成功 / 頻道總數） | 5 / 162 ≈ 3.1% |
| 語料時間跨度 | 2026-09-09 ～ 2026-12-04 |

**逐片明細（video_id / 日期 / 標題 / 片長 / ASR 信心度）**

| # | video_id | 上架 | 標題（原始） | 片長 | 逐字稿來源 | ASR 信心度 | 觀看數／讚數（抓取時） |
|---|---|---|---|---|---|---|---|
| 1 | T7z71yENz94 | 2026-09-09 | 特朗普关税被判违法，这一整年白忙了? 现在关税什么情况? | 10:31 | whisper | 83% | 1,387,695 / 12,046 |
| 2 | R1-j8TFlqCo | 2026-09-22 | 【硬核】俄乌打了四年多，到底谁在买单？ | 29:57 | whisper | 86% | 3,577,707 / 27,806 |
| 3 | wu0zS1AuI_E | 2026-10-09 | 史上最大现金收购案 富二代如何正确拼爹 | 13:54 | whisper | 83% | 1,668,997 / 14,801 |
| 4 | BHQEtI_JZhg | 2026-11-19 | GTA背后的千亿豪赌 | 12:44 | whisper | 82% | 2,152,746 / 14,670 |
| 5 | p5bC9gIP3hQ | 2026-12-04 | 全球怎么同时陷入国债危机了？ | 22:08 | whisper | 85% | 1,878,762 / 20,442 |

- 原始 Whisper 逐字稿（含片段時間戳）位於 `output/xiaochan-talk-alt-raw/references/video_*.md`（此路徑不進 git，僅本機留存）。
- 切批產物位於 `data/channels/xiaochan-talk-alt/batches/batch_01.md`（5 部、33,076 字）。
- 逐片 checkpoint 位於 `data/channels/xiaochan-talk-alt/videos/<video_id>.json`。

## 3. 非投資建議聲明

- 本 Skill 僅供學習與內容方法論參考，**不構成投資建議、市場預測或個股推薦**。
- 語料內容涵蓋關稅、戰爭經濟、跨境併購、遊戲公司資本結構與主權債務，屬制度與歷史敘事，不是任何資產的買賣訊號。
- 影片中提及的企業、國家、政策與數字均為播出時點的陳述，未經本 Skill 獨立查核，亦不代表現在或未來的狀況。
- 任何依據本內容所做的決策，風險與後果由決策者自行承擔。

## 4. 利益衝突揭露

| 類型 | 說明 |
|---|---|
| 業配 | `R1-j8TFlqCo`（2026-09-22）片頭有明確業配口播：感謝 Saily eSIM 支持本期影片，推廣連結 `https://saily.com/xiaolin`，並提供優惠碼（「xiaolin」）享 85 折獨家優惠。該段內容與本篇經濟分析主題無關，評價其內容中立性時須計入。 |
| 課程／書籍／會員 | 本次 5 部語料內未見書籍、課程、會員或收費推廣；不排除時間窗外其他影片曾有相關推廣，本 Skill 未予查證。 |
| 投顧／業績 | 無。本頻道為免費公開內容，語料內未出現投顧牌照、代操或績效宣傳。 |
| 立場 | 全部內容為免費公開的機制解釋，無金流關係可直接查證；但主播對所屬產業與過往任職背景的潛在偏好，未在本次語料內可查證。 |
| 立場限制 | 「立場」只描述公開可觀察的方法論、敘事角度與限制，不做人身評價或政治立場推測。 |

## 5. 時間背景

- **語料時間窗**：僅 2026-09-06 至 2026-12-06 之間上架的影片，共 5 部（2026-09-09、09-22、10-09、11-19、12-04）。
- **不代表現況**：影片內的政策（關稅結構、利率、援助金額、公司交易狀態）皆以播出時點為準；例如 `T7z71yENz94` 明確說後續官司仍在上訴中，`wu0zS1AuI_E` 的併購案當時仍在監管審核階段，`p5bC9gIP3hQ` 的國債危機本身是進行式。
- **低更新頻率**：本頻道在窗內僅 5 部（約每 2–4 週一部），且為中長片（10–30 分鐘），單片資訊密度高但總樣本小。
- **未補抓舊片**：依本 quick task 的 D-03，2026-09-06 之前的 157 部影片一律不抓、不用來補足語料。

## 6. 可信度限制（請連同引用一起閱讀）

| 限制 | 具體內容 |
|---|---|
| 樣本極小 | 近三個月僅 **5 部**、共約 89 分鐘語料，覆蓋率約 3.1%；不足以推論其完整方法論或世界觀。 |
| 全部 Whisper 轉譯 | 5/5 = **100%** 採本地 faster-whisper small 轉譯（無任何可用字幕），ASR 信心度區間 82%–86%（平均約 83.8%）。同音誤識、漏字、重複、專有名詞錯寫（如 Take-Two 被轉為 TAKETU、Chronic 譯為慢行兵）相當常見。 |
| 無官方字幕 quote | 因此本 Skill **沒有任何 `quote/subtitle` 條目**；全部逐字語錄標 `quote/whisper`，引用時必須連同 ASR 註記。 |
| 時間戳是分段區間 | 無句級字幕時間軸；除 `R1-j8TFlqCo` 有章節時間戳外，`mm:ss` 為 3 分鐘分段區間，不能當精確句級定位。 |
| 主題跳躍 | 5 部分別是美國關稅、俄烏戰爭經濟、好萊塢併購、遊戲公司資本、全球國債危機，彼此不相關，不可互相推論。 |
| 數字未經複核 | 所有宏觀數字、公司交易金額、傷亡區間均為影片內陳述，未與官方統計或財報交叉驗證。 |
| 失敗片 | 0 部失敗；不代表品質保證，只代表技術流程完成。 |

## 7. 真實來源連結表

| 類型 | 標題／平台／日期 | 連結 |
|---|---|---|
| channel（一手） | YouTube 頻道 @xiao_lin_shuo（真實名稱 小Lin说）／影片列表 | https://www.youtube.com/watch?v=T7z71yENz94 |
| channel（一手） | 特朗普关税被判违法，这一整年白忙了? 现在关税什么情况?／2026-09-09 | https://www.youtube.com/watch?v=T7z71yENz94 |
| channel（一手） | 【硬核】俄乌打了四年多，到底谁在买单？／2026-09-22 | https://www.youtube.com/watch?v=R1-j8TFlqCo |
| channel（一手） | 史上最大现金收购案 富二代如何正确拼爹／2026-10-09 | https://www.youtube.com/watch?v=wu0zS1AuI_E |
| channel（一手） | GTA背后的千亿豪赌／2026-11-19 | https://www.youtube.com/watch?v=BHQEtI_JZhg |
| channel（一手） | 全球怎么同时陷入国债危机了？／2026-12-04 | https://www.youtube.com/watch?v=p5bC9gIP3hQ |
| channel（一手） | 頻道主頁 | https://www.youtube.com/@xiao_lin_shuo/videos |
| sponsor（業配） | Saily eSIM 推廣連結（見於 R1-j8TFlqCo 片頭） | https://saily.com/xiaolin |
| 本機語料 | 原始 Whisper 逐字稿（5 片，含時間戳） | `output/xiaochan-talk-alt-raw/references/video_*.md` |
| 本機語料 | 抓取統計報告 | `data/channels/xiaochan-talk-alt/report.json` |
| 本機語料 | 窗內影片清單與切批結果 | `data/channels/xiaochan-talk-alt/batches/manifest.json` |

> 第三方二手來源（書籍頁、媒體專訪、筆記站）在本 quick task 中**未被採用**：本 Skill 全部內容以時間窗內真實逐字稿為本，不引用舊抽樣資料。

## 8. 免責總結

本 Skill 由內容蒸餾流程自動產生，目的是整理「知識型財經科普」的方法論與敘事方式。語料稀少（近三個月 5 部）、100% 本地 ASR 轉譯、時間戳為分段區間，且內容不代表現況。**本 Skill 不作為投資建議、市場預測或個股推薦依據**；引用語錄時請連同 ASR 註記與 watch URL 一併標示。