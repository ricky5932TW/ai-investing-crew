# 郝哥的財經晧角 · 來源、限制與免責（04）

> 本檔是五份對外文件中**唯一**可出現真實頻道名稱、真實連結與完整統計數字的檔案（別名隔離規則）。其餘四檔一律只使用別名「郝哥的財經晧角」。
> 所有數字以 `data/channels/haoge-finance-alt/report.json`（產生時間 2026-12-07T09:07:55Z）為**唯一來源**。

## 1. 真實身分與來源

- **對外別名**：郝哥的財經晧角（skill name `haoge-finance-alt`）
- **真實頻道名稱**：游庭皓的財經皓角
- **真實頻道連結**：
  - 影片分頁：https://www.youtube.com/channel/UC0lbAQVpenvfA2QqzsRtL_g/videos
  - 直播重播分頁：https://www.youtube.com/channel/UC0lbAQVpenvfA2QqzsRtL_g/streams
  - 本 Skill 引用之逐字稿對應 watch URL（節錄）：
    - https://www.youtube.com/watch?v=c4IT1Mwb_Pg（2026-09-07 直播重播）
    - https://www.youtube.com/watch?v=O0JBTLUGnQ0（2026-09-08 直播重播）
    - https://www.youtube.com/watch?v=U4RH_CPe3GQ（2026-09-22 直播重播）
    - https://www.youtube.com/watch?v=EJdsmRgakkU（2026-09-21 直播重播）
    - https://www.youtube.com/watch?v=wM7uDRpaC-g（2026-10-07 直播重播）
    - https://www.youtube.com/watch?v=_dfkO0oKRvg（2026-10-08 直播重播）
    - https://www.youtube.com/watch?v=qaDEKdaJTto（2026-10-21 直播重播）
    - https://www.youtube.com/watch?v=kA5f2hc9FW0（2026-10-23 直播重播）
    - https://www.youtube.com/watch?v=aI_-iYx_-Hk（2026-11-05 直播重播）
    - https://www.youtube.com/watch?v=jm9T-NgW0pY（2026-11-06 直播重播）
    - https://www.youtube.com/watch?v=1zFM-c93KCY（2026-11-19 直播重播）
    - https://www.youtube.com/watch?v=vBIWf_ne83Q（2026-11-20 直播重播）
    - https://www.youtube.com/watch?v=OAMCHF-82e8（2026-12-03 直播重播）
    - https://www.youtube.com/watch?v=QKbaAihYQMQ（2026-12-07 直播重播）
    - https://www.youtube.com/watch?v=TVKacGhmAm4（2026-09-24 正式影片）
    - https://www.youtube.com/watch?v=dknQKeMAkvU（2026-09-28 正式影片）
    - https://www.youtube.com/watch?v=nniTzekRB5A（2026-10-16 正式影片，總統專訪）
- **本地語料**：
  - 逐字稿：`output/haoge-finance-alt-raw/references/video_<YYYYMMDD>_<video_id>.md`（64 份，含章節時間戳）
  - 合併目錄與統計：`data/channels/haoge-finance-alt/catalog.json`、`report.json`
  - 切批語料：`data/channels/haoge-finance-alt/batches/batch_01..07.md`（manifest.json 記錄 tab=videos|streams）

## 2. 非投資建議聲明

- 本 Skill 僅供**學習公開可觀察的方法論、敘事界線與語言風格**，不構成任何投資建議、要約、推薦或招攬。
- 逐字稿中的市場看法均為**節目主持人／受訪者在特定時點的公開陳述**，非針對任何讀者的客製建議。
- 任何引述都應連同時間背景（第 3 節）一併理解；事後回看「說中」或「說錯」都不代表可複製性。
- 如需投資決策，請諮詢合格專業人士，並自行核對原始影片與最新數據。

## 3. 時間背景

- **抓取視窗**：2026-09-06（含）至 2026-12-07；本 Skill 的所有引述都來自這 93 天。
- **窗內重大事件脈絡**（用於理解引述的時點性）：2026 年 Q3 財報季、Fed 進入升息循環（三年首度升息）、10 年期美債殖利率站上 5%、油價與柴油創高、美國期中選舉（民主黨奪回參眾兩院）、晶片股大幅修正與斷頭潮、輝達領導層更迭與國會聽證、Anthropic 史上最大 IPO、比特幣自高點重挫。
- **時點性提醒**：直播是「當日早晨速讀」，資訊集截至當日；事後發展（FOMC 決議、財報、選舉結果）可能推翻或證實當時推測。引用時請勿把時點陳述當成恆常結論。

## 4. 語料規模與可信度（全部數字引 report.json）

| 項目 | 數值 |
| --- | --- |
| 合併 catalog 總部數（videos + streams 去重） | 1,294 |
| 窗內（2026-09-06 起）部數 | 64 |
| —— tab=videos（正式影片） | 3（3 成功 / 0 失敗） |
| —— tab=streams（每日早晨直播重播） | 61（61 成功 / 0 失敗） |
| 成功 / 失敗 / 待辦 | 64 / 0 / 0（`complete: true`） |
| 字幕層（youtube-transcript-api / yt-dlp 字幕） | 0 部 |
| whisper 本機轉譯 | 64 部（whisper_ratio = 1.0，即 100%） |
| 總時長 | 128,460 秒 ≈ 35.7 小時 |
| 逐字稿分段數 | 758 |
| 未解決上架日期而排除（videos 分頁） | 84（會員專屬，見第 5 節） |
| 正在直播／未開始而排除 | 0 |
| 具名失敗清單（failed） | 空（無會員專屬直播下載失敗記錄） |

**可信度判讀**：
1. **優點**：非二手抽樣，64 部全逐字稿；每日直播的連續性讓「重複出現的框架」可被交叉驗證（61 部同格式節目）。
2. **主要風險 —— ASR**：全部語料經本機 whisper small 轉譯，無人校對；主持人姓名、指數名（費半／納指）、公司名（輝達／聯準會等）、数字皆可能誤識。語錄一律標 `quote/whisper` 並附 ASR 風險說明（見 03）。
3. **圖表資訊只存於口述**：直播中大量圖表未進逐字稿，圖表上的數字只能憑口述轉錄，可能有口誤或口算誤差。
4. **直播重播 ≠ 原始直播**：streams 分頁為重播檔案，彈幕／即時留言不在語料內；「互動留言」僅能從節目內的轉述觀察。
5. **缺口**：84 部會員專屬未取得（見第 5 節），會員專屬內容的方法論**完全沒有樣本**，不可假設其與匿名內容一致。

## 5. 已知缺口與排除項目（如實揭露）

- **84 部會員專屬（members-only）**：videos 分頁中存在 84 部無法匿名解析上架日期的項目（`unresolved_date_count: 84`），推測為會員專屬內容，因無法匿名存取而未抓取、未納入窗內統計。本 Skill 的方法論覆蓋「匿名可取得的 64 部」，**不代表全部節目內容**。
- **未抓 Shorts、未補抓時間窗外舊片**：依既定規則（D-11/D-12），時間窗（2026-09-06）之前的舊片與 Shorts 均未納入；因此「早期觀點」無法稽核。
- **無失敗記錄**：本次 64 部全部成功（failed 清單為空）；先前版本「語料稀少（僅 3 部）」的描述已隨合併語料重建而過時，改為如實的「每日直播」描述。

## 6. 利益衝突揭露

- 頻道為會員制營運：逐字稿檔首固定文案可見「新友會員」（jackalopelin.com）、「老友會員」（yutinghao.finance）、粉絲專頁、會員手冊與打賞連結（p.ecpay.com.tw）等營運資訊（見任一 raw 逐字稿檔首）。
- 直播標題即含行銷資訊，例：2026-11-09 直播標題為「雙11會員優惠開跑!!…」（eet_LPUY8Q0）。
- 節目中介紹書籍、贈書活動（如《讓AI為你投資》推薦與抽獎，7FXOUkCMzDQ, 29:00–32:50），具潛在商業導向；引用其推薦時應知悉此結構。
- 專訪對象為時任總統（nniTzekRB5A），受訪者發言（如「我的責任就是把經濟做好，股市自然會水漲船高」）屬受訪者立場，非主持人觀點。

## 7. 引用與回溯方式

1. 語錄：以 `video_id`（11 碼）+ 章節時間區間 + watch URL 回溯至 `output/haoge-finance-alt-raw/references/video_<日期>_<video_id>.md`。
2. 部數與比例：以 `data/channels/haoge-finance-alt/report.json` 為準，不由本檔或 SKILL.md 的敘述取代。
3. 本節任何數字若與 report.json 衝突，**以 report.json 為準**並回報修正。

> 最後提醒：本 Skill 是「公開方法論的整理」，不是投資建議，也不構成對該頻道內容正確性的背書。