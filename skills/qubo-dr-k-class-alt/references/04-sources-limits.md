# 曲搏科技教室 Dr. K Class · 來源、限制與免責

> 本檔是五個對外檔案中**唯一**記載真實身分、真實機構與真實連結的地方；其餘四檔（SKILL.md、01、02、03）一律只用錯位別名「曲搏科技教室 Dr. K Class」。所有統計數字以 `data/channels/qubo-dr-k-class-alt/report.json`（2026-12-07 產生）為唯一出處。

## 來源對照（真實頻道名稱僅用於追溯）

| 來源類型 | 標題/平台 | 日期/狀態 | 連結 |
| --- | --- | --- | --- |
| channel（真實） | YouTube 頻道「曲博科技教室 Dr. J Class」，對外別名「曲搏科技教室 Dr. K Class」 | 平台頁面 | https://www.youtube.com/c/Ansforce/videos |
| channel（streams 分頁） | 上述頻道直播重播分頁 | 平台頁面 | https://www.youtube.com/c/Ansforce/streams |
| channel（真實 ID） | 上述頻道的 channel ID（raw 逐字稿檔頭所載，與 c/Ansforce 同一頻道） | 平台頁面 | https://www.youtube.com/channel/UCq8Xi8muhehxRMIK76I1jog |
| corpus | 本 Skill 語料：2026-09-06 起窗內 18 部實抓逐字稿（videos 13 部＋streams 5 部，全部 whisper） | 2026-12-07 抓取 | `output/qubo-dr-k-class-alt-raw/references/video_*.md`、`data/channels/qubo-dr-k-class-alt/`（catalog／report／checkpoints／batches） |
| secondary | 影片內轉述的二手資料（SemiAnalysis 文章、Star Cloud 白皮書、Motor Trend、imec 論文、全民健康基金會撰文、蔡司/Ansys/Sony/熙特爾合作資料） | 2026-09～2026-12 影片內引用 | 僅為影片轉述，未另行逐篇驗證 |

## 名稱關係

- 真實頻道為「曲博科技教室 Dr. J Class」，Dr. J Class 為同一頻道的英文/副品牌，**不是第二個獨立頻道**；依 Phase 2 命名契約，對外錯位為「曲搏科技教室 Dr. K Class」，本 Skill 與 Hub 均**不另立 Dr. J Class 或 Dr. K Class 頻道條目**。
- `data/channels/qubo-dr-k-class-alt/report.json` 為本 Skill 數字的唯一出處；Hub 的 source-register 直接引用同一份數字。

## 時間背景（語料窗與「近三個月」限制）

- 抓取時間窗：**2026-09-06（含）起至 2026-12-07**（`since: 2026-09-06`，report 產生日 2026-12-07），即重建時的近三個月；窗內 18 部，上架日 2026-09-10～2026-12-03（直播 5 部為 2026-09-18～11-27）。
- 語料只代表這 18 部、共 **27,897 秒（約 7 小時 44 分 57 秒、178 個段落）**的內容（videos 13 部 17,478 秒 + streams 5 部 10,419 秒）；**不代表頻道全部 2,150 部（videos 1,051＋streams 1,099）的歷史立場**，也不代表 2026-12-03 之後的現況。
- 影片中前瞻性敘述（Rapidus 2027 量產兩奈米、Intel 14A 2027、FAU 2030 年紅海打賭、Micro LED CPO 約兩年觀察期、軌道資料中心商業化、華為 950/960 訓練進度）都是**各該影片日期當時的判斷**，至今可能已經改變。
- 直播問答含大量「今天」「最近」「上週」等相對時間與時效性工商資訊（如師大工教系報名截止 2026-11-20），引用必須帶回該集日期。

## 可信度限制（數字全部引 report.json）

- 覆蓋率：窗內 **18 部全部成功、0 失敗、0 擱置**（`in_window_count: 18`、`succeeded: 18`、`failed_count: 0`、`pending_count: 0`、`complete: true`）。分頁統計 `by_tab`：videos total 13 / succeeded 13 / whisper 13；streams total 5 / succeeded 5 / whisper 5。
- 逐字稿來源：**whisper 18/18 = 100%**（`source_breakdown: {"whisper": 18}`、`whisper_ratio: 1.0`；無任一影片取到官方字幕）。總時長 27,897 秒、178 段。
- **直播覆蓋限制（重要，不得假裝完整）**：streams 分頁為多 EP 系列交錯排序，flat 清單的 `release_timestamp` 多為 NA，必須逐片解析日期；日期探測在 **800 probe 預算**（`date_probes_used: 800`）內只解析出 **5 部窗內直播**，探測以 `probe-budget-800` 理由提前停止（videos 分頁則以「連續 20 部早於時間窗」停止，`early_stop_count: 1,350`）。**若交錯分頁仍藏有更多窗內直播，本語料是低估**；本 Skill 不對窗內直播總數宣稱完整。
- 無法定日期的項目共 **604** 筆（`unresolved_date_count: 604`），另有 178 筆確認早於時間窗（`older_than_window_count: 178`）；正在直播/未開始的排除數為 **0**（`live_upcoming_excluded_count: 0`）。這些項目皆未進入語料，其內容立場未知。
- **ASR 誤識風險（本頻道最大可信度限制）**：由於無官方字幕可比對，ASR 文字無法交叉驗證，重要引用請回影片原音覆核。實例：
  - 逐片 whisper 信心水準介於 **45%～91%**（檔頭 `Confidence` 欄）：RXGtXzWYZsY 僅 45%（英文專訪，出現「大量的」「成員成功」無限重複幻覺）；最低與最高分別為該片與 oAIIOPWogWg（91%）。
  - 幻覺重複句見於 cic8rFzVNkc、OyVfIASfB44（「以下是科技產業節目的繁體中文談話內容……」）、7KI577RcaU0、m13gociYgMQ（「顯示器與公司長期價值」迴圈）、dG67eKzo2To（「我們今天就要來講解一下」迴圈）。
  - 同音誤識普遍：半導體→細晶圓、二極體→2集體、失焦→絲膠、輝達→揮達、英飛凌→音飛鈴、群聯→群年、BSPDN→經費供電網路；主持人姓名亦有曲博→曲播/曲薄/取博/許渡等多種轉寫（對照 03 的 ASR 對照表）。
- 時間戳精確度：語錄的 mm:ss 為 Skill_Seekers 切段的**章節邊界區間**，不是逐秒精確的發話時間。
- 直播個股名稱（川湖、鋒霈、雍智、業成、聯鈞、波若威、大量、印能、倉和、山太士等）除標題外多為 ASR 轉寫，需以原音與公開資料覆核。

## 利益衝突（實際存在，逐一列舉）

| 類型 | 內容 | 出處 |
| --- | --- | --- |
| 頻道會員 | 影片/直播說明欄固定推廣頻道會員加入連結 | 全 18 部說明欄 boilerplate（例：TYW4vMPFJVo、OyVfIASfB44 檔頭） |
| 自有產品/社群 | 說明欄推廣「名片 App 公測中」與官方 Line；直播口播邀請加入專業社群與「專屬科技顧問」 | 多數影片說明欄；dG67eKzo2To 18:24-23:02 |
| 訂閱導流 | 說明欄訂閱頻道導流連結 | 多數影片說明欄 boilerplate |
| 書籍 | 說明欄固定置入兩本著作購買連結（晶圓代工與先進封裝、矽光子與共同封裝光學） | 全 5 部直播說明欄；dG67eKzo2To 說明欄 |
| 產品促銷 | 受訪廠商產品介紹含「強調是曲薄介紹的就有特殊的優惠」的商業優惠口播 | io8uwhodGLc 12:19-12:58 |
| 活動推廣（業配） | 開頭插入 Ansys「Agentic AI 驅動自主研發」實體研討會推廣 | 6uucvpMGxAQ 00:00-04:26 |
| 品牌合作 | 標題標註 @sonytaiwan；「ft. 熙特爾新能源」合作企劃含白皮書下載導流 | eN_tkpy7OeA 00:00-00:45；7KI577RcaU0 00:00-02:13 |
| 獨家專訪 | 蔡司全球/台灣團隊專訪，片尾導引蔡司 SMT 官方網頁 | RXGtXzWYZsY 00:00-01:06、14:47-19:20 |
| 協會活動 | 來賓推廣 IMPACT-IAAC 2026 與 TPCA Show 報名（報名資訊置於影片下方） | MFdImUiCNPE 05:57-14:18 |
| 書籍/機構推廣 | 來賓介紹並推廣國衛院三十週年書籍 | NX8KMsJFpf4 13:26-15:24 |
| 工商招生 | 直播固定工商段推廣台師大工業教育系碩士班/在職專班招生 | JkMWjp5AXhM 00:00-03:00；2YjnDsKWV-s 00:00-03:00 |
| 來賓自述關係 | 與談人自述為台達電顧問並曾對其 AIDC 客戶演講；熙特爾與固態變壓器業者有產學合作 | 7KI577RcaU0 11:55-20:18 |

## 非投資建議聲明

本 Skill 僅供學習與研究公開科技科普方法論，**不構成投資建議、要約或個股推薦**，亦不提供目標價或交易時機。窗內 18 部（含 5 部直播問答）未見個股買賣建議或目標價；直播觸及之個股屬法說會、新聞與產業動態的資訊整理，其與股價的連結（如莫德納股價單日變化、輝達概念股情緒、川湖本益比修正）屬事實描述，不可延伸為操作依據。每集直播固定的反詐騙聲明（不會私下談論個股股價、不會推薦個股投資）為來源內容自身的界線。投資涉及風險，可能導致本金虧損；過去內容不代表未來績效。業配、會員、書籍與合作內容具有商業目的，評價時請與科普主體分離。

## 窗內 18 部影片清單（全部 `transcript_source: whisper`）

| 上架日 | video_id | tab | 標題 | watch URL |
| --- | --- | --- | --- | --- |
| 2026-09-10 | MFdImUiCNPE | videos | 不能只看台積電先進製程了！AI晶片下個關鍵戰場？先進封裝！載板！PCB印刷電路板！ | https://www.youtube.com/watch?v=MFdImUiCNPE |
| 2026-09-15 | RXGtXzWYZsY | videos | AI晶片背後的巨人！EUV、光罩、先進封裝全掌握！獨家專訪蔡司高層！ | https://www.youtube.com/watch?v=RXGtXzWYZsY |
| 2026-09-18 | TYW4vMPFJVo | streams | 【曲博科技教室 EP323】巨有、華鉬、威世波、先進光電、采鈺、群聯、友達、群創、輝達、雅特力、華邦、英飛凌、鈺邦、IBM、聯電、台積電、訊芯、台虹、Moderna、AXTI、揚博、勤凱、恆勁、勤誠 | https://www.youtube.com/watch?v=TYW4vMPFJVo |
| 2026-09-23 | 8Mh41wFBUNw | videos | 比GAA更關鍵？台積電2奈米真正王牌！晶背供電BSPDN決定下一代晶片勝負？ | https://www.youtube.com/watch?v=8Mh41wFBUNw |
| 2026-10-01 | io8uwhodGLc | videos | 人工智慧不能出錯還能自動化嗎？AI Agent落地的致命難題 | https://www.youtube.com/watch?v=io8uwhodGLc |
| 2026-10-06 | oAIIOPWogWg | videos | 太耗電！乾脆把AI送上太空 ？軌道資料中心可行嗎？ | https://www.youtube.com/watch?v=oAIIOPWogWg |
| 2026-10-09 | JkMWjp5AXhM | streams | 【曲博科技教室 EP324】川湖、鋒霈、英特爾、友達、Lumentum、Coherent、群創、昱鐳應材、兆通光電、Corning、大立光 | https://www.youtube.com/watch?v=JkMWjp5AXhM |
| 2026-10-13 | crvZhB5RoRA | videos | 癌症復發有解？莫德納mRNA癌症疫苗第三期達標！「新抗原」如何改寫癌症治療？ | https://www.youtube.com/watch?v=crvZhB5RoRA |
| 2026-10-20 | eN_tkpy7OeA | videos | 索尼「True RGB」控光黑科技！RGB背光只是開始！Sony BRAVIA 9 II 如何把電影帶進客廳？@sonytaiwan | https://www.youtube.com/watch?v=eN_tkpy7OeA |
| 2026-10-21 | 6uucvpMGxAQ | videos | 馬斯克讓跑車飛了！0.8秒破百！Tesla Roadster用了什麼黑科技？ ft. Ansys Agentic AI 驅動自主研發新局實體研討會！ | https://www.youtube.com/watch?v=6uucvpMGxAQ |
| 2026-10-23 | cic8rFzVNkc | streams | 【曲博科技教室 EP325】英特爾、晶呈、創新服務、AMD、力成、Toppan、南電、景碩、欣興、宜鼎、晶化、東佑達、漢辰、營邦、天虹、康寧、崇越、補丁、台灣電鏡、牧德、聯一、聯友金屬、雍智、美光 | https://www.youtube.com/watch?v=cic8rFzVNkc |
| 2026-10-27 | dG67eKzo2To | videos | 曲博拆解！大立光看衰Micro LED做CPO？真的不可行？ | https://www.youtube.com/watch?v=dG67eKzo2To |
| 2026-11-03 | NX8KMsJFpf4 | videos | 免疫系統竟然能「重新設定」？基因編輯、細胞治療將顛覆未來醫學！ | https://www.youtube.com/watch?v=NX8KMsJFpf4 |
| 2026-11-12 | 2YjnDsKWV-s | streams | 【曲博科技教室 EP326】輝達、長鑫、AMD、幣安、雍智、業成、聯鈞 | https://www.youtube.com/watch?v=2YjnDsKWV-s |
| 2026-11-17 | m13gociYgMQ | videos | 曲博拆解！全球首片8吋單晶鑽石晶圓問世！鑽石電晶體運算速度快50倍，如何做到？ | https://www.youtube.com/watch?v=m13gociYgMQ |
| 2026-11-27 | OyVfIASfB44 | streams | 【曲博科技問答 EP327】波若威、輝達、億而得、上詮、大量、印能、華為、三星、倉和、SpaceX、群聯、山太士、英特爾、聯發科、微軟、鴻海、雙鴻、健策、零壹 | https://www.youtube.com/watch?v=OyVfIASfB44 |
| 2026-12-02 | YEhNgfqFUB4 | videos | 台積電又將導入黑科技，先進製程為什麼怕一粒灰塵？EUV防塵護膜大解密！ | https://www.youtube.com/watch?v=YEhNgfqFUB4 |
| 2026-12-03 | 7KI577RcaU0 | videos | 黃仁勳強勢回歸！資料中心的電從哪裡來？AIDC下一關，電力跟得上算力嗎？｜曲博解析 ft.熙特爾新能源 | https://www.youtube.com/watch?v=7KI577RcaU0 |

抓取統計另見 `data/channels/qubo-dr-k-class-alt/report.json`（2026-12-07 產生：in_window 18、succeeded 18、failed 0、whisper 18/18 = 100%、總時長 27,897 秒、178 段、unresolved_date 604、live_upcoming_excluded 0）與 `catalog.json`（total 2,150 = videos 1,051 + streams 1,099、early_stop 1,350、date_probes_used 800）。