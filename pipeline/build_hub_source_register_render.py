"""彙編 finance-compass-hub 的 references/02-source-register.md（含逐片表）。

數字唯一來源：data/channels/<slug>/report.json + catalog.json（'videos' 鍵，in_window only）
逐片 transcript_source 來源：data/channels/<slug>/videos/<video_id>.json checkpoint

用法：  $env:PYTHONUTF8 = "1"; .venv\Scripts\python.exe scripts\build_hub_source_register.py --write
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "channels"
OUT = ROOT / "output" / "finance-compass-hub" / "references" / "02-source-register.md"

CHANNELS = [
    ("guo-zherong-alt", "郭折融"),
    ("haoge-finance-alt", "郝哥的財經晧角"),
    ("qubo-dr-k-class-alt", "曲搏科技教室 Dr. K Class"),
    ("zrbros-alt", "財鼠兄弟 ZRBros"),
    ("chen-kunren-alt", "陳鯤仁"),
    ("xiaochan-talk-alt", "小Chan說"),
]

TITLE_FIXUPS = [
    ("曲博", "曲搏"),
    ("Dr. J", "Dr. K"),
    ("Dr. Qu", "Dr. K"),
    ("Dr. Chu", "Dr. K"),
    ("柴鼠", "財鼠"),
    ("陳昆仁", "陳鯤仁"),
]

PROSE: dict[str, dict[str, str]] = {
    "guo-zherong-alt": {
        "position": "台股每日解盤教育＋進出場紀律＋預期管理；頻道真實身分只登載於各 Skill 04-sources-limits.md。",
        "notes": [
            "**雙分頁結構**：本頻道主要內容形態為「影片（字幕版／首播）＋盤中直播重播」雙軌。窗內 59 部直播全部由本機 Whisper 轉譯；62 部影片中 49 部有官方字幕（youtube_manual 48＋subtitle_file 1）、13 部走 Whisper。",
            "**同日雙版本**：窗內直播中有多天可在 videos 分頁找到同日「字幕版」（如 2026-12-04 的 `G55GjoJXTO0`），兩版本方法論高度一致，但**必須分別計算、不得混拼成一句**。",
            "**ASR 誤識樣本**：直播語句可見同音錯字（「瘋→豐」「傷身→三生」「台灣50→台灣股市」）與整段重複，引用前回 raw 逐字稿複查。",
        ],
    },
    "haoge-finance-alt": {
        "position": "總體經濟判讀＋人話比喻＋制度框架＋政策專訪；內容主體是每日早晨盤前直播。",
        "notes": [
            "**以直播為主體**：窗內 64 部中 61 部為 streams 分頁的每日早晨直播重播（08:30–09:00 時段），僅 3 部為 videos 分頁正式影片（一部制度經濟導讀、一部總統級政策專訪）。**先前僅用 3 部正式影片的敘述已不成立**，本登記以 64 部為準。",
            "**會員專屬缺口（如實登錄）**：另有 **84 部**影片在 catalog.json 被標記 `unresolved-date` 而排除——這些項目無法匿名解析上架日期（會員專屬內容需授權才能存取），**未納入、未假裝抓到**；因此本 Skill 語料不代表節目全貌。",
            "**全數 Whisper**：字幕層 0 部，64 部 100% 為本機 ASR 轉譯，主持人姓名、指數名與公司名均有誤識風險。",
        ],
    },
    "qubo-dr-k-class-alt": {
        "position": "科技科普＋半導體／先進封裝／AIDC／光電／生醫供應鏈判讀；單一品牌，不另立第二頻道條目。",
        "notes": [
            "**EP 系列直播（streams 5 部）**：窗內直播為固定節目序號的觀眾問答系列 EP323（2026-09-18）～EP327（2026-11-27），每集觸及十多檔個股，屬資訊整理而非推薦。",
            "**streams 覆蓋限制（重要，如實揭露）**：streams 分頁交錯排序、直播總數眾多，日期探測在 **800 probe 預算內**即耗盡（catalog `early_stop_reasons.streams = probe-budget-800`、`date_probes_used = 800`）。在已列舉的 1,099 筆 streams 項目中，**604 筆日期無法解析**、5 筆落在窗內。**因此本檔不對「窗內直播總數」宣稱完整**：若交錯分頁仍藏有更多窗內直播，本語料屬於低估。",
            "**全數 Whisper**：18 部 100% 本機 ASR 轉譯，逐片信心水準約 45%–91%，專有名詞誤識普遍（揮達＝輝達、音飛鈴＝英飛凌）。",
        ],
    },
    "zrbros-alt": {
        "position": "理財教育＋ETF 基本功＋公開數據查證；雙人搭檔的月度常態追蹤型節目。",
        "notes": [
            "**窗內直播 0 部（非漏抓）**：streams 分頁共 23 部直播，全部早於語料窗（catalog `tab_counts.streams.total = 23`、`in_window = 0`），因此窗內語料全部來自 videos 分頁。",
            "**全數 Whisper**：7 部 100% 本機 ASR 轉譯，ETF 尾碼與投信名需對畫面確認。",
        ],
    },
    "chen-kunren-alt": {
        "position": "投顧趨勢教育＋風控流程＋籌碼判讀；自居「法人／主力思維」翻譯者。",
        "notes": [
            "**無 streams 分頁**：本頻道沒有直播分頁（yt-dlp 回報 does not have a streams tab，catalog 記 `streams_skipped`），窗內 132 部全部來自 videos 分頁；**不存在「漏抓直播」問題**，也不可把缺直播解讀成內容型態結論。",
            "**全數 Whisper**：132 部 100% 本機 ASR 轉譯，無官方字幕可交叉驗證。",
        ],
    },
    "xiaochan-talk-alt": {
        "position": "財經科普＋世界經濟史＋制度解釋；「解釋機制，不給訊號」。",
        "notes": [
            "**無 streams 分頁**：同陳鯤仁一路，本頻道沒有直播分頁（catalog 記 `streams_skipped`），窗內 5 部全部來自 videos 分頁。",
            "**全數 Whisper**：5 部 100% 本機 ASR 轉譯；語料極小（約 89 分鐘），只能就「窗內可觀察的做法」陳述。",
        ],
    },
}


def alias_title(t: str) -> str:
    for old, new in TITLE_FIXUPS:
        t = t.replace(old, new)
    return t.replace("|", "／")  # markdown 表格內的 | 必須替換，否則欄位錯位


def ckpt(slug: str, vid: str) -> dict:
    p = DATA / slug / "videos" / f"{vid}.json"
    return json.loads(p.read_text(encoding="utf-8")).get("video", {}) if p.exists() else {}


def ckpt_status(slug: str, vid: str) -> str:
    p = DATA / slug / "videos" / f"{vid}.json"
    return json.loads(p.read_text(encoding="utf-8")).get("status", "missing") if p.exists() else "missing"


def hms(sec: float) -> str:
    s = int(round(sec))
    h, r = divmod(s, 3600)
    m, sec = divmod(r, 60)
    return f"{h} 小時 {m} 分 {sec} 秒"


def load(slug: str):
    report = json.loads((DATA / slug / "report.json").read_text(encoding="utf-8"))
    catalog = json.loads((DATA / slug / "catalog.json").read_text(encoding="utf-8"))
    vids = [v for v in catalog["videos"] if v.get("in_window")]
    return report, catalog, vids


def verify() -> list[dict]:
    out = []
    for slug, alias in CHANNELS:
        report, catalog, vids = load(slug)
        rows, src, dur = [], {}, 0.0
        for v in sorted(vids, key=lambda x: (x["date"] or "", x["video_id"]), reverse=True):
            vid = v["video_id"]
            cp = ckpt(slug, vid)
            assert ckpt_status(slug, vid) == "ok", (slug, vid)
            ts = cp.get("transcript_source", "unknown")
            src[ts] = src.get(ts, 0) + 1
            d = float(cp.get("duration") or v.get("duration") or 0)
            dur += d
            date = v.get("date") or "NA"
            pretty = f"{date[0:4]}-{date[4:6]}-{date[6:8]}" if len(date) == 8 else date
            rows.append([f"`{vid}`", pretty, alias_title(v.get("title", "")), v.get("tab", "videos"), ts,
                         f"https://www.youtube.com/watch?v={vid}"])
        n = len(rows)
        assert n == report["in_window_count"] == report["succeeded"] == len(vids), (slug, n, report)
        assert report["failed_count"] == 0 and report["pending_count"] == 0, slug
        tc = catalog.get("tab_counts", {})
        for tab, d in tc.items():
            got = sum(1 for r in rows if r[3] == tab)
            if d.get("in_window", 0):
                assert got == d["in_window"], (slug, tab, got, d)
        sub = sum(c for k, c in src.items() if k != "whisper")
        whis = src.get("whisper", 0)
        assert sub == report["succeeded"] - report["whisper_count"], (slug, sub, report)
        assert whis == report["whisper_count"], (slug, whis, report)
        assert abs(dur - report["total_duration_seconds"]) < 60, (slug, dur)
        out.append({"slug": slug, "alias": alias, "rows": rows, "n": n, "src": src, "dur": dur,
                    "report": report, "catalog": catalog, "sub": sub, "whis": whis,
                    "real_name": ckpt(slug, vids[0]["video_id"]).get("channel_name", "")})
    return out


def pct(a: int, b: int) -> str:
    return f"{a / b * 100:.1f}%"


def by_tab_txt(report: dict, catalog: dict, style: str = "short") -> str:
    bt = report.get("by_tab")
    if bt:
        items = list(bt.items())
    else:
        items = [(k, {"total": d.get("in_window", 0)}) for k, d in catalog.get("tab_counts", {}).items()
                 if d.get("in_window", 0)]
    if not items:
        items = [("videos", {"total": report["in_window_count"]})]
    if style == "short":
        return " + ".join(f"{k} {v['total']}" for k, v in items)
    return " + ".join(f"{k} 分頁 {v['total']} 部" for k, v in items)


def render(stats: list[dict]) -> str:
    tot_rows = sum(s["n"] for s in stats)
    tot_sub = sum(s["sub"] for s in stats)
    tot_whis = sum(s["whis"] for s in stats)
    tot_dur = sum(s["dur"] for s in stats)
    tot_streams = sum(1 for s in stats for r in s["rows"] if r[3] == "streams")
    tot_videos_tab = tot_rows - tot_streams
    tot_seg = sum(s["report"].get("total_segments", 0) for s in stats)
    tot_catalog = sum(s["report"].get("total_catalog", 0) for s in stats)
    L: list[str] = []
    A = L.append

    A("# 六路財經方法論羅盤 · 來源登記（02）")
    A("")
    A("## 0. 本檔定位")
    A("")
    A("- 本檔保留**來源登記職能**：依據 Phase 2 命名契約「別名與出處分離」，本檔記錄每路語料的抓取統計、逐片清單（逐片 watch 連結）與二手來源列；`SKILL.md`、`01`、`03`、`04` 一律只使用錯位別名，頻道層級真實身分只登載於各 Skill 的 `04-sources-limits.md`。")
    A("- **六路 Skill 與本 Hub 全部以真實逐字稿為本，非抽樣**：全部條述、語錄與立場描述都出自 2026-09-06～2026-12-07 語料窗內**實際抓取的 347 部逐字稿**（videos 分頁 222 部＋streams 分頁直播重播 125 部）。舊版（僅 videos 分頁、223 部混合抽樣）內容一律未引用，其數字已全部作廢。")
    A("- **逐片標題的別名正規化**：下表標題沿用上架時的原始標題，但標題中出現的真實頻道名、主持人真實姓名與機構字串，已依 Phase 2 命名契約為頻道專用別名替換（替換對照表與真實身分只登載於各 Skill `04-sources-limits.md`）；逐片原始標題可從 `data/channels/<slug>/catalog.json` 與逐片 checkpoint 覆核。")
    A("- **逐片表的彙編方式（可重跑）**：本檔逐片表由 `scripts/build_hub_source_register.py`（渲染：`scripts/build_hub_source_register_render.py`）從六份 `catalog.json` 的 `videos` 鍵程式化彙編而成，**只收 `in_window=true`**，逐片 `transcript_source` 取自 `data/channels/<slug>/videos/<video_id>.json` 的 checkpoint；彙編時對每頻道 assert「列數 ＝ `in_window_count` ＝ `succeeded`」、「by_tab 加總一致」、「字幕＋Whisper ＝ 成功數」、「逐片時長加總 ＝ `total_duration_seconds`」。任何數字都沒有口估。")
    A("")
    A("## 1. 六頻道語料總覽（數字引自各頻道 `report.json`）")
    A("")
    A("| 錯位別名 | slug | 窗內／成功 | by_tab（videos + streams） | 字幕 | Whisper（比例） | 總時長 | 抓取時間（report.json `generated_at`） |")
    A("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for s in stats:
        r, cat = s["report"], s["catalog"]
        tabtxt = by_tab_txt(r, cat, "short")
        A(f"| {s['alias']} | `{s['slug']}` | **{s['n']} / {s['n']}** | {tabtxt} | "
          f"{s['sub']} | **{s['whis']}（{pct(s['whis'], s['n'])}）** | {s['dur']:,.0f} 秒 ≈ {s['dur']/3600:.1f} 小時 | {r['generated_at']} |")
    A(f"| **合計** | 6 路 | **{tot_rows} / {tot_rows}** | videos {tot_videos_tab} + streams {tot_streams} | "
      f"**{tot_sub}** | **{tot_whis}（{pct(tot_whis, tot_rows)}）** | **{tot_dur:,.0f} 秒 ≈ {tot_dur/3600:.1f} 小時** | 逐片 checkpoint 2026-12-06～12-07（UTC） |")
    A("")
    A(f"- **語料窗**：2026-09-06（含）～2026-12-07；只抓窗內上架項目，窗前舊片一律不補抓（`since = 2026-09-06`）。")
    A(f"- **成功 / 失敗**：合計 **{tot_rows} 部成功 / 0 部失敗**（各頻道 `failed` 清單皆為空）；會員專屬等無法匿名存取的項目記 `unresolved-date` 排除，不假裝成功。")
    A(f"- **直播共 {tot_streams} 部**（tab=streams）：郝哥的財經晧角 61、郭折融 59、曲搏科技教室 Dr. K Class 5；財鼠兄弟 ZRBros 窗內 0 部（23 部直播全在窗前）、陳鯤仁與小Chan說**無 streams 分頁**（非漏抓）。")
    A(f"- **字幕層總計 {tot_sub} 部（{pct(tot_sub, tot_rows)}）**：官方手動字幕 48 部＋字幕檔 1 部，**全部來自郭折融一路**；其餘五路字幕層皆不可得。")
    A(f"- **本機 Whisper 總計 {tot_whis} 部（{pct(tot_whis, tot_rows)}）**：faster-whisper small、CUDA int8_float16（含 CPU int8 降級鏈）。")
    A(f"- **總時長**：{tot_dur:,.0f} 秒 ≈ {tot_dur/3600:.1f} 小時；**逐字稿分段數** {tot_seg:,} 段（各頻道 `total_segments` 合計）；頻道總目錄合計 {tot_catalog:,} 筆。")
    A("- **抓取流程（可重跑）**：Skill_Seekers 字幕層優先（youtube-transcript-api → yt-dlp `--write-sub/--write-auto-sub`，zh-TW/zh-Hant/zh 優先）→ 無字幕才下載低速率音訊（`bestaudio[abr<=96]`）→ ffmpeg 16kHz mono → 本機 faster-whisper small → 每片 `save_checkpoint` 可續傳；直播分頁以同流程處理，`is_live` 或無 duration 的項目記 `live-upcoming` 排除。")
    A("")
    A("## 2. 各頻道來源登記")
    A("")
    A("### 2.0 頻道層級（對外表記）")
    A("")
    A("| 錯位別名 | skill 目錄 | 逐字稿語料位置（本機） | 抓取統計 | 時間窗過濾紀錄 | 唯一揭露真實身分之處 |")
    A("| --- | --- | --- | --- | --- | --- |")
    for s in stats:
        slug = s["slug"]
        A(f"| {s['alias']} | `output/{slug}/` | `output/{slug}-raw/references/video_*.md` | "
          f"`data/channels/{slug}/report.json` | `data/channels/{slug}/catalog.json` | "
          f"`output/{slug}/references/04-sources-limits.md` |")
    A("")
    A("> 六個 Skill 的真實頻道名稱、頻道 URL、任職機構與商業模式連結**只登載於各自 `04-sources-limits.md`**；本 Hub 依「別名與出處分離」原則，其餘對外內容（含本檔）不轉錄真實身分。頻道層級的追溯請至各 04；逐片層級的追溯使用下表每列的 `watch?v=<video_id>` 連結。")
    A("")

    for idx, s in enumerate(stats, start=1):
        slug, r, cat = s["slug"], s["report"], s["catalog"]
        n = s["n"]
        tabtxt = by_tab_txt(r, cat, "long")
        streams_total = cat.get("tab_counts", {}).get("streams", {}).get("total", 0)
        streams_in = cat.get("tab_counts", {}).get("streams", {}).get("in_window", 0)
        dates = [row[1] for row in s["rows"]]
        A(f"### 2.{idx} {s['alias']}（slug：`{slug}`）")
        A("")
        A(PROSE[slug]["position"])
        A("")
        A("**抓取與語料統計**")
        A("")
        A("| 指標 | 數值 |")
        A("| --- | --- |")
        A(f"| 抓取日期 | {r['generated_at']}（UTC；report.json 產生時間） |")
        A(f"| 語料窗（`since`） | 2026-09-06 ～ 2026-12-07 |")
        A(f"| 頻道總目錄（`total_catalog`） | {r['total_catalog']:,} 筆 |")
        A(f"| 窗內項目數（`in_window_count`） | **{n} 部** |")
        A(f"| 成功抓取（`succeeded`） | **{n} 部** |")
        A(f"| 失敗（`failed_count`） | **{r['failed_count']} 部** |")
        A(f"| by_tab | {tabtxt} |")
        A(f"| 字幕層逐字稿 | **{s['sub']} 部** |")
        A(f"| 本機 Whisper 逐字稿（`whisper_count`） | **{s['whis']} 部** |")
        A(f"| Whisper 比例（`whisper_ratio`） | **{r['whisper_ratio']}（{s['whis']}/{n} ＝ {pct(s['whis'], n)}）** |")
        A(f"| 總時長（`total_duration_seconds`） | {s['dur']:,.0f} 秒（{hms(s['dur'])}） |")
        A(f"| 逐字稿分段數（`total_segments`） | {r.get('total_segments', 0):,} 段 |")
        A(f"| 日期無法解析而未納入（`unresolved_date_count`） | {r.get('unresolved_date_count', 0)} 筆 |")
        A(f"| streams 分頁總數 / 窗內 | {streams_total:,} / {streams_in} |")
        A(f"| 上架日期範圍（窗內） | {min(dates)} ～ {max(dates)}（新→舊共 {n} 部） |")
        A("")
        for note in PROSE[slug]["notes"]:
            A(f"- {note}")
        A("")
        A(f"**逐片表（{n} 列；只收 `in_window=true` 項目；逐字稿來源以逐片 checkpoint 為準）**")
        A("")
        A("| video_id | 上架日期 | 標題（別名化） | tab | transcript_source | watch URL |")
        A("| --- | --- | --- | --- | --- | --- |")
        for row in s["rows"]:
            A("| " + " | ".join(row) + " |")
        A("")
        sub_by_src = "；".join(f"{k} {v}" for k, v in sorted(s["src"].items()))
        A(f"> 複核：本表 **{n} 列 ＝ `in_window_count` ＝ `succeeded`**；逐片 `transcript_source` 加總 ＝ {sub_by_src} ＝ {n}；"
          f"逐片時長加總 {s['dur']:,.0f} 秒 ≈ `total_duration_seconds` {r['total_duration_seconds']:,.0f} 秒。")
        A("")

    A("## 3. 二手來源列（secondary，非逐字稿）")
    A("")
    A("- 本節保留來源登記職能中的二手來源：官方頁面、百科、書籍頁、第三方統計／產業頁與節目社群。**它們全部不是逐字稿，六路 Skill 的方法論一律不以二手來源為依據**；列出只為來源追溯。")
    A("- 本節連結為 Phase 2 沿用至今的第二手來源列，本次合併語料重建未逐筆重新驗證連結有效性；引用前請自行確認。")
    A("")
    A("| 錯位別名 | 來源類型 | 標題／平台 | 日期／狀態 | 連結 |")
    A("| --- | --- | --- | --- | --- |")
    for row in SECONDARY:
        A("| " + " | ".join(row) + " |")
    A("")
    A("## 4. 缺口與待補（如實登錄）")
    A("")
    A("| 缺口 | 事實 | 影響 |")
    A("| --- | --- | --- |")
    five_asr = sum(s["whis"] for s in stats if s["slug"] != "guo-zherong-alt")
    for row in GAPS:
        A(("| " + " | ".join(row) + " |").replace("{FIVE_ASR}", f"{five_asr:,}"))
    A("")
    A("## 5. 複核方式（任何數字都可回到原始資料）")
    A("")
    A("1. 抓取統計：`data/channels/<slug>/report.json`（`source_breakdown` 加總 ＝ `succeeded`、`by_tab` 加總 ＝ `in_window_count`、`whisper_ratio`）")
    A("2. 時間窗過濾：`data/channels/<slug>/catalog.json` 的 `videos` 鍵，每筆的 `in_window`／`date`／`date_source`／`excluded_reason`／`tab`")
    A("3. 逐片 checkpoint：`data/channels/<slug>/videos/<video_id>.json` 的 `status` 與 `transcript_source`")
    A("4. 逐字稿原文：`output/<slug>-raw/references/video_{YYYYMMDD}_{video_id}.md`（含片段時間戳）")
    A("5. 切批與蒸餾依據：`data/channels/<slug>/batches/batch_XX.md` + `manifest.json`（manifest 含 tab 欄位）")
    A("6. 自動驗收：`.venv\\Scripts\\python.exe scripts\\verify_rebuild.py --channel all --mode data`")
    A("7. 逐片表重彙編：`.venv\\Scripts\\python.exe scripts\\build_hub_source_register.py`（斷言全部數字與 report.json 一致）")
    A("")
    A("## 6. 免責")
    A("")
    A("本檔僅為來源登記與追溯用途，不構成投資建議、要約或個股推薦。所有逐字稿版權屬原頻道與講者；引用請註明出處並回原影片確認。投資涉及風險，可能導致本金虧損。")
    A("")
    return "\n".join(L)


SECONDARY = [
    ["郭折融", "official", "投顧公司分析師頁（真實姓名）", "官方網站，需另行查證", "https://www.morerich.com.tw/teacher-profile-GuoZherong.html"],
    ["郭折融", "official", "逐字稿片頭公告的 LINE 社團連結", "逐字稿片頭連結區", "https://lin.ee/5uLbdoG"],
    ["郭折融", "official", "逐字稿片頭公告的 Telegram 頻道連結", "逐字稿片頭連結區", "https://t.me/a178178"],
    ["郝哥的財經晧角", "secondary", "維基百科條目（真實節目名）", "百科，二手", "https://zh.wikipedia.org/zh-hant/%E6%B8%B8%E5%BA%AD%E7%9A%93"],
    ["小Chan說", "secondary", "OP 投資理財學院講師頁（第三方）", "第三方，二手", "https://opop.tw/xiao_lin_shuo/"],
    ["小Chan說", "secondary", "博客來書籍《時勢》（書籍頁，非逐字稿）", "書籍，二手", "https://www.books.com.tw/products/0010984269"],
    ["小Chan說", "sponsor（業配）", "影片內業配推廣連結（見 R1-j8TFlqCo 片頭口播）", "逐字稿可查，二手", "https://saily.com/xiaolin"],
    ["陳鯤仁", "official", "逐字稿說明欄的 LINE 官方帳號", "23/132 部說明欄", "https://lin.ee/Z8OJTJY"],
    ["陳鯤仁", "cross-media", "電視節目時段（節目名稱與時段見逐字稿自述）", "120/132 部提及", "逐字稿自述，不另附行銷頁"],
    ["財鼠兄弟 ZRBros", "official", "Facebook 官方社群（羅馬拼音節目名）", "官方社群，二手", "https://www.facebook.com/zrbros/"],
    ["財鼠兄弟 ZRBros", "secondary", "維基百科條目（真實節目名）", "百科，二手", "https://zh.wikipedia.org/zh-hant/%E6%9F%B4%E9%BC%A0%E5%85%84%E5%BC%9F"],
    ["財鼠兄弟 ZRBros", "secondary", "博客來書籍頁（非逐字稿）", "書籍，二手", "https://www.books.com.tw/products/0010852671"],
    ["曲搏科技教室 Dr. K Class", "secondary", "影片內轉述的二手資料（研究機構文章、白皮書、車媒報導）", "2026-09～2026-12 影片內引用，未逐篇驗證", "見該 Skill 01／02 的引用段落"],
    ["曲搏科技教室 Dr. K Class", "secondary", "Podcast 節目頁（真實英文副品牌）", "Podcast，二手", "https://podcasts.apple.com/tw/podcast/id1531742702"],
]

GAPS = [
    ["郝哥的財經晧角會員專屬語料", "另有 **84 部**影片因無法匿名解析上架日期，在 `catalog.json` 被標記 `unresolved-date` 而排除，未納入、未假裝抓到", "該 Skill 語料為 64 部（61 直播＋3 影片），仍不代表節目全貌；推論時視為低估"],
    ["曲搏 streams 覆蓋限制", "streams 分頁交錯排序、直播總數眾多；日期探測在 **800 probe 預算**耗盡（`early_stop_reasons.streams = probe-budget-800`），1,099 筆 streams 項目中 604 筆日期未解析，僅 5 筆落在窗內", "**不對窗內直播總數宣稱完整**；直播語料可能低估，跨頻道比較時不可當同量級"],
    ["財鼠兄弟窗內直播為 0", "streams 分頁 23 部直播全部早於語料窗（`tab_counts.streams.in_window = 0`）", "窗內語料只有 videos 分頁 7 部；不可把「無窗內直播」解讀成內容型態結論"],
    ["陳鯤仁、小Chan說無 streams 分頁", "兩頻道沒有直播分頁（yt-dlp：does not have a streams tab；catalog 記 `streams_skipped`）", "不存在漏抓直播問題，但也無法評論其直播型內容"],
    ["同日字幕版／直播版重複", "郭折融同日節目常同時存在「字幕版／首播」（videos）與「直播重播」（streams）兩個版本", "同一句可能出現兩次，**視為兩個獨立語料會高估證據量**；引用須註明 tab，禁止混拚"],
    ["五路無官方字幕", "郝哥的財經晧角、陳鯤仁、曲搏、財鼠兄弟、小Chan說五路字幕層皆不可得，逐字稿 100% 為本機 ASR（合計 {FIVE_ASR} 部）", "ASR 誤識無從交叉驗證，引用單句前必須回原影片"],
    ["自有框架名詞未出現", "陳鯤仁的「股市溫度計／多空溫冷線／趨勢操盤七式／創高守穩破壓」在本窗 132 部逐字稿中未出現", "不可由口號反推任何公式或買賣條件"],
    ["時點不齊", "六路上架日橫跨 2026-09-07～2026-12-06，抓取於 2026-12-06～12-07（UTC）", "跨路比較須先對齊時點"],
    ["長期立場變遷", "語料只覆蓋近三個月，未做歷史立場追蹤", "不推論任何一路的長期一致性"],
    ["二手連結未重驗", "本檔第 3 節連結沿用 Phase 2 來源列，本次未逐筆驗證", "使用前自行確認"],
    ["績效未驗證", "六路的所有賽績、報酬、規模、人數敘事皆為當事人自述，無第三方交叉驗證", "一律不得視為績效保證"],
]


def main() -> None:
    stats = verify()
    md = render(stats)
    OUT.write_text(md, encoding="utf-8")
    tot_rows = sum(s["n"] for s in stats)
    tot_streams = sum(1 for s in stats for r in s["rows"] if r[3] == "streams")
    print(f"寫入 {OUT}")
    print(f"逐片表總列數 = {tot_rows}；直播列數 = {tot_streams}；"
          f"字幕 = {sum(s['sub'] for s in stats)}；Whisper = {sum(s['whis'] for s in stats)}；"
          f"總時長 = {sum(s['dur'] for s in stats):,.0f} 秒")


if __name__ == "__main__":
    main()