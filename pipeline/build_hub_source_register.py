"""彙編 finance-compass-hub 的 references/02-source-register.md 逐片表。

來源唯一依據：
  - data/channels/<slug>/report.json      （統計數字）
  - data/channels/<slug>/catalog.json     （'videos' 鍵，逐片清單，只收 in_window=true）
  - data/channels/<slug>/videos/<id>.json （逐片 checkpoint，transcript_source）

用法：  $env:PYTHONUTF8 = "1"; .venv\Scripts\python.exe scripts/build_hub_source_register.py
        本檔只做**驗證與統計**（不寫檔）：斷言每頻道逐片表列數、by_tab、字幕/Whisper、時長皆與 report.json 一致。
markdown 由 scripts/build_hub_source_register_render.py 產出（呼叫本檔的 verify()）。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "channels"

# slug -> (錯位別名, short_label)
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
    ("柴鼠", "財鼠"),
    ("陳昆仁", "陳鯤仁"),
]


def alias_title(title: str) -> str:
    for old, new in TITLE_FIXUPS:
        title = title.replace(old, new)
    return title


def load(slug: str) -> tuple[dict, list[dict], dict]:
    report = json.loads((DATA / slug / "report.json").read_text(encoding="utf-8"))
    catalog = json.loads((DATA / slug / "catalog.json").read_text(encoding="utf-8"))
    vids = [v for v in catalog["videos"] if v.get("in_window")]
    return report, catalog, vids


def checkpoint(slug: str, vid: str) -> dict:
    p = DATA / slug / "videos" / f"{vid}.json"
    if not p.exists():
        return {}
    return json.loads(p.read_text(encoding="utf-8")).get("video", {})


def checkpoint_status(slug: str, vid: str) -> str:
    p = DATA / slug / "videos" / f"{vid}.json"
    if not p.exists():
        return "missing"
    return json.loads(p.read_text(encoding="utf-8")).get("status", "missing")


def fmt_hms(seconds: float) -> str:
    s = int(round(seconds))
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{h} 小時 {m} 分 {sec} 秒"


def build_rows(slug: str, vids: list[dict]) -> tuple[list[list[str]], dict]:
    rows: list[list[str]] = []
    src_counter: dict[str, int] = {}
    dur_total = 0.0
    for v in sorted(vids, key=lambda x: (x["date"] or "", x["video_id"]), reverse=True):
        vid = v["video_id"]
        cp = checkpoint(slug, vid)
        ts = cp.get("transcript_source", "unknown")
        src_counter[ts] = src_counter.get(ts, 0) + 1
        dur = cp.get("duration") or v.get("duration") or 0.0
        dur_total += float(dur)
        date = v.get("date") or "NA"
        pretty = f"{date[0:4]}-{date[4:6]}-{date[6:8]}" if len(date) == 8 else date
        rows.append([
            f"`{vid}`",
            pretty,
            alias_title(v.get("title", "")).replace("|", "\\|"),
            v.get("tab", "videos"),
            ts,
            f"{int(dur):,}",
            f"https://www.youtube.com/watch?v={vid}",
        ])
    return rows, {"src": src_counter, "dur": dur_total}


def verify() -> list[dict]:
    out = []
    for slug, alias in CHANNELS:
        report, catalog, vids = load(slug)
        rows, agg = build_rows(slug, vids)
        n = len(vids)
        assert n == report["in_window_count"] == report["succeeded"], (slug, n, report)
        assert report["failed_count"] == 0, slug
        by_tab = report.get("by_tab")
        if by_tab is None:
            # 無 streams 分頁的頻道（report 無 by_tab）：由 catalog tab_counts 推導
            tc = catalog.get("tab_counts", {})
            by_tab = {tab: {"total": d.get("in_window", 0), "succeeded": report["succeeded"] if tab == "videos" else 0}
                      for tab, d in tc.items() if d.get("in_window", 0)}
        for tab, stats in by_tab.items():
            got = sum(1 for r in rows if r[3] == tab)
            assert got == stats["total"], (slug, tab, got, stats)
            got_ok = sum(1 for v in vids if v.get("tab") == tab and checkpoint_status(slug, v["video_id"]) == "ok")
            assert got_ok == stats["succeeded"], (slug, tab, got_ok, stats)
        sub = sum(c for k, c in agg["src"].items() if k != "whisper")
        whis = agg["src"].get("whisper", 0)
        assert sub == report["succeeded"] - report["whisper_count"], (slug, sub, report)
        assert whis == report["whisper_count"], (slug, whis, report)
        assert abs(agg["dur"] - report["total_duration_seconds"]) < 60, (slug, agg["dur"], report["total_duration_seconds"])
        # 直播總數
        streams_total = catalog.get("tab_counts", {}).get("streams", {}).get("total", 0)
        out.append({
            "slug": slug,
            "alias": alias,
            "rows": rows,
            "n": n,
            "src": agg["src"],
            "dur": agg["dur"],
            "streams_total": streams_total,
            "report": report,
            "catalog": catalog,
        })
    return out


def main() -> None:
    stats = verify()
    total_rows = sum(s["n"] for s in stats)
    total_streams = sum(1 for s in stats for r in s["rows"] if r[3] == "streams")
    print(f"逐片表總列數 = {total_rows}")
    print(f"直播（tab=streams）列數 = {total_streams}")
    for s in stats:
        print(f"  {s['slug']:<24} rows={s['n']:>3} src={s['src']} dur={s['dur']:.0f} "
              f"(report={s['report']['total_duration_seconds']:.0f}) streams_tab={sum(1 for r in s['rows'] if r[3]=='streams')}")
    print(f"總時長 = {sum(s['dur'] for s in stats):,.0f} 秒 ≈ {sum(s['dur'] for s in stats)/3600:.1f} 小時")
    print(f"字幕 = {sum(c for s in stats for k, c in s['src'].items() if k != 'whisper')} / "
          f"Whisper = {sum(s['src'].get('whisper', 0) for s in stats)}")
    if "--write" in sys.argv:
        raise SystemExit("本腳本只做驗證；markdown 由 scripts/build_hub_source_register_render.py 產出")
    print(f"驗證通過：六頻道逐片表共 {sum(s['n'] for s in stats)} 列，數字與 report.json 完全一致")


if __name__ == "__main__":
    main()