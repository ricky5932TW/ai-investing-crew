#!/usr/bin/env python3
"""
Resumable multi-channel scraper for the six Phase-2 finance channels, built on Skill_Seekers (development).

Generalized from `scripts/scrape_leon888.py` (@leon888 / 獅公傳奇 李永年). Every proven
mechanism of the blueprint is preserved:

1. Skill_Seekers modules (`video_models`, `video_metadata`, `video_transcript`,
   `video_segmenter`, `video_scraper`) for metadata / transcripts / segmentation / raw skill output.
2. Transcript tiers:
   - Tier 1a: youtube-transcript-api (with automatic IP-block/429 circuit breaker)
   - Tier 1b: yt-dlp subtitle fallback (`--write-sub --write-auto-sub ...`)
   - Tier 2: single-shot yt-dlp audio + .info.json -> ffmpeg 16kHz mono float32 -> CUDA
     faster-whisper (producer-consumer: 2 downloaders -> bounded queue -> 1 GPU worker)
3. Per-video checkpoint JSON: `data/channels/<slug>/videos/<video_id>.json`
4. Raw skill output: `output/<slug>-raw/` (Skill_Seekers converter name `<slug>-raw`,
   reference filenames `video_{YYYYMMDD}_{video_id}.md`)

Differences vs. the leon888 blueprint:

1. Six-channel `CHANNELS` registry (slug / channel_url / optional streams_url / alias
   display name / alias_short 對外短別名 / whisper initial_prompt). Module-level
   `CHANNEL_URL` / `WHISPER_PROMPT` constants are gone; every function takes a `channel` dict.
2. Per-channel directory tree `data/channels/<slug>/{catalog.json,report.json,videos/,
   audio_tmp/,subs_tmp/,batches/,logs/}` plus `output/<slug>-raw/`.
3. Time-window filtering (D-03): only videos uploaded on/after `--since` (default
   2026-09-06, inclusive) enter the pipeline. Date resolution order:
   flat `upload_date` / `release_timestamp` -> per-video `.info.json` -> title regex
   -> `unresolved` (excluded, never scraped, counted in catalog + report).
   Unknown dates are resolved newest-first. Resolution stops when 20 consecutive videos are
   *known* to be older than the window, when 50 consecutive videos cannot be dated at all
   (e.g. members-only uploads), or when the per-channel probe budget is exhausted
   (`--no-early-stop` disables all three guards). Unresolved videos never count as
   pre-window, otherwise the scan could stop before reaching newer in-window videos.
4. Live/streams tab (D-06~D-08): the registry carries an optional `streams_url`
   (`.../streams` tab). `--sources videos,streams` (default) discovers both tabs and
   merges them by `video_id` (videos entries win; a video found on both tabs keeps
   `tab: videos` and gains an `also_in_tabs` marker). Streams entries get
   `tab: streams`; their flat `release_timestamp` is usually missing, so they go through
   the same per-video `.info.json` date probing with the same guards. Currently-live /
   upcoming / just-ended streams (is_live, live_status is_live/is_upcoming/post_live, or
   no duration) are excluded with `excluded_reason: live-upcoming` and never probed.
   Channels whose streams tab does not exist (yt-dlp: "This channel does not have a
   streams tab") are skipped gracefully and recorded in `catalog.streams_skipped`.
   `report.json` gains `by_tab` (per-tab total/succeeded/failed/whisper counts) and the
   raw `SKILL.md` lists each video's tab.
5. New flags: `--channel <slug|all>`, `--sources`, `--since`, `--catalog-only`,
   `--refresh-catalog`, `--limit`, `--only-id`, `--dl-workers`, `--whisper-only`,
   `--skip-whisper`, `--whisper-model`, `--build-only`, `--no-early-stop`,
    `--max-date-probes`.

Exit codes: 0 = success; 1 = at least one requested channel failed to produce a catalog.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

# Ensure Windows CUDA DLLs are discoverable before importing ctranslate2/faster_whisper.
# Uses the standard CUDA_PATH env var pointing at your CUDA toolkit bin folder (set by the NVIDIA installer); leave unset to skip.
_CUDA_BIN = os.path.join(os.environ.get("CUDA_PATH", ""), "bin") if os.environ.get("CUDA_PATH") else ""
if _CUDA_BIN and os.path.isdir(_CUDA_BIN):
    os.environ["PATH"] = _CUDA_BIN + os.pathsep + os.environ.get("PATH", "")
    try:
        os.add_dll_directory(_CUDA_BIN)
    except Exception:
        pass

import numpy as np
import yt_dlp

from skill_seekers.cli.video_metadata import extract_youtube_metadata, resolve_playlist
from skill_seekers.cli.video_models import (
    Chapter,
    TranscriptSegment,
    TranscriptSource,
    VideoInfo,
    VideoScraperResult,
    VideoSourceConfig,
    VideoSourceType,
)
from skill_seekers.cli.video_scraper import VideoToSkillConverter
from skill_seekers.cli.video_segmenter import segment_video
from skill_seekers.cli.video_transcript import (
    extract_youtube_transcript,
    parse_srt,
    parse_vtt,
)

LANGUAGES = ["zh-TW", "zh-Hant", "zh", "zh-Hans"]
DEFAULT_SINCE = "2026-09-06"
EARLY_STOP_CONSECUTIVE_OLD = 20
MAX_CONSECUTIVE_UNRESOLVED = 50
MAX_DATE_PROBES = 800

# Channel tabs discovered by --sources (D-06). "videos" is the legacy /videos tab;
# "streams" is the /streams tab (live replays).
VALID_SOURCES = ("videos", "streams")
DEFAULT_SOURCES = ["videos", "streams"]
LIVE_EXCLUDED_REASON = "live-upcoming"
LIVE_STATUSES_EXCLUDED = {"is_live", "is_upcoming", "post_live"}

# Six-channel registry (D-02). slug is both the --channel value and the directory key.
# `streams_url` (D-06): the channel's /streams tab (live replays). None = the channel
# does not have a streams tab (verified: yt-dlp "does not have a streams tab").
CHANNELS: dict[str, dict[str, str | None]] = {
    "guo-zherong-alt": {
        "channel_url": "https://www.youtube.com/@s178/videos",
        "streams_url": "https://www.youtube.com/@s178/streams",
        "alias": "郭折融分析師-摩爾證券投顧",
        "alias_short": "郭折融",
        "whisper_initial_prompt": (
            "以下是台灣股市分析師的繁體中文談話內容，主題為台股大盤、K線量價、"
            "外資籌碼、選股比賽與逆向思考。"
        ),
    },
    "haoge-finance-alt": {
        "channel_url": "https://www.youtube.com/channel/UC0lbAQVpenvfA2QqzsRtL_g/videos",
        "streams_url": "https://www.youtube.com/channel/UC0lbAQVpenvfA2QqzsRtL_g/streams",
        "alias": "郝哥的財經晧角",
        "alias_short": "郝哥的財經晧角",
        "whisper_initial_prompt": (
            "以下是台灣總體經濟節目的繁體中文談話內容，主題為總體經濟、利率、匯率、"
            "股債商品，並以生活化的人話比喻解釋。"
        ),
    },
    "xiaochan-talk-alt": {
        "channel_url": "https://www.youtube.com/@xiao_lin_shuo/videos",
        "streams_url": None,
        "alias": "小Chan說",
        "alias_short": "小Chan說",
        "whisper_initial_prompt": (
            "以下是世界經濟史節目的繁體中文談話內容，主題為世界經濟史、金融制度、"
            "國家與公司案例，並以擬人化方式敘事。"
        ),
    },
    "chen-kunren-alt": {
        "channel_url": "https://www.youtube.com/@daren888/videos",
        "streams_url": None,
        "alias": "陳鯤仁分析師-摩爾證券投顧",
        "alias_short": "陳鯤仁",
        "whisper_initial_prompt": (
            "以下是台灣趨勢操盤節目的繁體中文談話內容，主題為趨勢操盤、風控、"
            "程式交易、創高守穩破壓與溫冷線。"
        ),
    },
    "zrbros-alt": {
        "channel_url": "https://www.youtube.com/@zrbro/videos",
        "streams_url": "https://www.youtube.com/@zrbro/streams",
        "alias": "財鼠兄弟 ZRBros",
        "alias_short": "財鼠兄弟 ZRBros",
        "whisper_initial_prompt": (
            "以下是理財教育節目的繁體中文談話內容，主題為理財基本功、FQ、FIRE、"
            "存股 ETF 與儲蓄率。"
        ),
    },
    "qubo-dr-k-class-alt": {
        "channel_url": "https://www.youtube.com/c/Ansforce/videos",
        "streams_url": "https://www.youtube.com/c/Ansforce/streams",
        "alias": "曲搏科技教室 Dr. K Class",
        "alias_short": "曲搏科技教室 Dr. K Class",
        "whisper_initial_prompt": (
            "以下是科技產業節目的繁體中文談話內容，主題為半導體、AI、供應鏈、"
            "顯示器、雷達、5G、IoT 與公司長期價值。"
        ),
    },
}
CHANNELS_ORDER = [
    "guo-zherong-alt",
    "haoge-finance-alt",
    "xiaochan-talk-alt",
    "chen-kunren-alt",
    "zrbros-alt",
    "qubo-dr-k-class-alt",
]

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
CHANNELS_DIR = DATA_DIR / "channels"
OUTPUT_DIR = ROOT_DIR / "output"

_WHISPER_LOCK = threading.Lock()
_WHISPER_MODEL = None
_WHISPER_DEVICE_INFO = None
_WHISPER_MODEL_SIZE = None

_CAPTION_LOCK = threading.Lock()
_CONSECUTIVE_CAPTION_BLOCKS = 0
_CAPTION_CIRCUIT_OPEN = False


# =============================================================================
# Paths & small helpers
# =============================================================================


def display_alias(channel: dict[str, str | None]) -> str:
    """對外短別名（raw SKILL.md / converter description 一律用此值）。

    真實姓名、機構與頻道 URL 只登載於各 Skill 的 `output/<slug>/references/04-sources-limits.md`；
    registry 的 `alias` 是含機構的完整值（報表 / catalog 用），不得出現在對外 skill 檔頭。
    """
    return channel.get("alias_short") or channel["alias"]


def channel_paths(slug: str) -> dict[str, Path]:
    """Per-channel directory layout under data/channels/<slug>/."""
    base = CHANNELS_DIR / slug
    return {
        "base": base,
        "catalog": base / "catalog.json",
        "report": base / "report.json",
        "videos": base / "videos",
        "audio_tmp": base / "audio_tmp",
        "subs_tmp": base / "subs_tmp",
        "batches": base / "batches",
        "logs": base / "logs",
        "raw_output": OUTPUT_DIR / f"{slug}-raw",
        "raw_extracted": OUTPUT_DIR / f"{slug}-raw_video_extracted.json",
    }


def ensure_channel_dirs(paths: dict[str, Path], *, include_raw: bool = False) -> None:
    for key in ("base", "videos", "audio_tmp", "subs_tmp", "batches", "logs"):
        paths[key].mkdir(parents=True, exist_ok=True)
    if include_raw:
        (paths["raw_output"] / "references").mkdir(parents=True, exist_ok=True)
        (paths["raw_output"] / "video_data").mkdir(parents=True, exist_ok=True)


def normalize_since(value: str) -> str:
    """Normalize --since to YYYYMMDD. Accepts 2026-09-06 or 20260906."""
    raw = (value or "").strip()
    if re.fullmatch(r"\d{8}", raw):
        return raw
    m = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", raw)
    if m:
        return f"{m.group(1)}{int(m.group(2)):02d}{int(m.group(3)):02d}"
    raise argparse.ArgumentTypeError(f"--since must be YYYY-MM-DD or YYYYMMDD, got: {value!r}")


def parse_date_from_title(title: str) -> str | None:
    """Extract YYYYMMDD date from titles like '2026 / 11 / 24' or '2026/09/16'."""
    m = re.search(r"(20\d{2})\s*/\s*(\d{1,2})\s*/\s*(\d{1,2})", title)
    if m:
        return f"{m.group(1)}{int(m.group(2)):02d}{int(m.group(3)):02d}"
    return None


def _date_from_epoch(epoch) -> str | None:
    if isinstance(epoch, (int, float)) and epoch > 0:
        return datetime.fromtimestamp(epoch, tz=timezone.utc).strftime("%Y%m%d")
    return None


def flat_entry_date(entry: dict) -> tuple[str | None, str]:
    """Date + source from a flat (extract_flat) playlist entry, without extra requests."""
    up = entry.get("upload_date")
    if isinstance(up, str) and re.fullmatch(r"\d{8}", up):
        return up, "flat"
    rel = entry.get("release_date")
    if isinstance(rel, str) and re.fullmatch(r"\d{8}", rel):
        return rel, "flat"
    for key in ("release_timestamp", "timestamp"):
        d = _date_from_epoch(entry.get(key))
        if d:
            return d, "flat"
    return None, "unresolved"


def classify_window(date_str: str | None, since: str) -> tuple[bool, str | None]:
    """Return (in_window, excluded_reason)."""
    if not date_str:
        return False, "unresolved-date"
    if date_str >= since:
        return True, None
    return False, "older-than-window"


# =============================================================================
# Catalog discovery + time-window filtering (D-03 / D-06)
# =============================================================================


def parse_sources(value: str) -> list[str]:
    """Parse --sources (comma-separated subset of videos,streams) preserving order."""
    parts = [p.strip().lower() for p in (value or "").split(",") if p.strip()]
    if not parts:
        raise argparse.ArgumentTypeError("--sources needs at least one of: videos, streams")
    unknown = [p for p in parts if p not in VALID_SOURCES]
    if unknown:
        raise argparse.ArgumentTypeError(
            f"--sources got unknown tab(s) {unknown}; valid: {', '.join(VALID_SOURCES)}"
        )
    ordered: list[str] = []
    for part in parts:
        if part not in ordered:
            ordered.append(part)
    return ordered


def entry_is_live_or_upcoming(entry: dict) -> bool:
    """True when a flat entry is a currently-live / upcoming / just-ended stream (D-08)."""
    if entry.get("is_live"):
        return True
    if str(entry.get("live_status") or "").lower() in LIVE_STATUSES_EXCLUDED:
        return True
    if not entry.get("duration"):
        return True
    return False


def discover_tab(
    slug: str,
    url: str,
    tab: str,
    paths: dict[str, Path],
) -> list[dict]:
    """Flat-enumerate one channel tab (videos|streams), newest-first, without date probing.

    Raises on yt-dlp failure (e.g. "This channel does not have a streams tab"); the caller
    decides whether a failed tab is fatal (videos) or skippable (streams).
    """
    resolved_urls: list[str] = []
    try:
        resolved_urls = resolve_playlist(url)
    except Exception as err:
        print(
            f"[catalog] {slug}: resolve_playlist failed for {url} ({err}); continuing with flat extract.",
            flush=True,
        )

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "skip_download": True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)

    entries = info.get("entries") or []
    records: list[dict] = []
    seen_ids: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        vid = entry.get("id")
        if not vid or vid in seen_ids:
            continue
        seen_ids.add(vid)
        eurl = entry.get("url") or entry.get("webpage_url") or f"https://www.youtube.com/watch?v={vid}"
        if not str(eurl).startswith("http"):
            eurl = f"https://www.youtube.com/watch?v={vid}"
        title = entry.get("title") or ""
        date_str, date_source = flat_entry_date(entry)
        record: dict = {
            "video_id": vid,
            "url": eurl,
            "title": title,
            "duration": float(entry.get("duration") or 0),
            "view_count": entry.get("view_count"),
            "date": date_str,
            "date_source": date_source,
            "in_window": False,
            "excluded_reason": None,
            "tab": tab,
        }
        if tab == "streams":
            live_status = entry.get("live_status") or ("is_live" if entry.get("is_live") else None)
            record["live_status"] = live_status
            if entry_is_live_or_upcoming(entry):
                record["in_window"] = False
                record["excluded_reason"] = LIVE_EXCLUDED_REASON
        records.append(record)

    print(
        f"[catalog] {slug}: {tab} tab discovered {len(records)} unique entries "
        f"(resolve_playlist returned {len(resolved_urls)} entries).",
        flush=True,
    )
    return records


def resolve_dates_for_tab(
    records: list[dict],
    paths: dict[str, Path],
    since: str,
    early_stop: bool,
    budget: dict[str, int],
    max_probes: int = MAX_DATE_PROBES,
) -> str:
    """Resolve unknown dates newest-first for one tab; returns the stop reason ("" = none).

    Stop rules (all disabled by --no-early-stop, per tab, since each tab is an independent
    newest-first listing):
      * 20 consecutive videos *known* to be older than the window (D-03 control),
      * 50 consecutive videos whose date cannot be resolved at all (e.g. members-only),
      * a shared per-channel probe budget (request-volume guard).
    Unresolved videos never count as "older": counting them could stop the scan before
    newer in-window videos are reached, which would silently under-report the corpus.
    Live/upcoming entries are excluded by design and never probed.
    """
    consecutive_old = 0
    consecutive_unresolved = 0
    stopped = False
    stop_reason = ""
    for rec in records:
        if rec.get("excluded_reason") == LIVE_EXCLUDED_REASON:
            continue

        if rec["date"]:
            in_window, reason = classify_window(rec["date"], since)
            rec["in_window"] = in_window
            rec["excluded_reason"] = reason
            consecutive_old = consecutive_old + 1 if not in_window else 0
            consecutive_unresolved = 0
            continue

        if stopped:
            rec["date_source"] = "unresolved"
            rec["in_window"] = False
            rec["excluded_reason"] = "early-stop"
            continue

        if early_stop and consecutive_old >= EARLY_STOP_CONSECUTIVE_OLD:
            stopped = True
            stop_reason = f"{EARLY_STOP_CONSECUTIVE_OLD}-consecutive-pre-window"
        elif early_stop and consecutive_unresolved >= MAX_CONSECUTIVE_UNRESOLVED:
            stopped = True
            stop_reason = f"{MAX_CONSECUTIVE_UNRESOLVED}-consecutive-unresolved-dates"
        elif budget["used"] >= max_probes:
            stopped = True
            stop_reason = f"probe-budget-{max_probes}"
        if stopped:
            rec["date_source"] = "unresolved"
            rec["in_window"] = False
            rec["excluded_reason"] = "early-stop"
            continue

        budget["used"] += 1
        date_str = fetch_video_date_from_info_json(rec, paths)
        if not date_str:
            date_str = parse_date_from_title(rec["title"])
            rec["date_source"] = "title" if date_str else "unresolved"
        else:
            rec["date_source"] = "info_json"
        rec["date"] = date_str
        in_window, reason = classify_window(date_str, since)
        rec["in_window"] = in_window
        rec["excluded_reason"] = reason
        if date_str:
            consecutive_old = consecutive_old + 1 if not in_window else 0
            consecutive_unresolved = 0
        else:
            consecutive_old = 0
            consecutive_unresolved += 1
    return stop_reason


def discover_catalog(
    slug: str,
    channel: dict,
    paths: dict[str, Path],
    since: str,
    sources: list[str] | None = None,
    force_refresh: bool = False,
    early_stop: bool = True,
    max_probes: int = MAX_DATE_PROBES,
) -> dict:
    """Discover the requested channel tabs and annotate every video with the time-window verdict."""
    sources = parse_sources(",".join(sources or DEFAULT_SOURCES))

    if paths["catalog"].exists() and not force_refresh:
        with open(paths["catalog"], encoding="utf-8") as f:
            cached = json.load(f)
        if isinstance(cached, dict) and cached.get("videos"):
            cached_since = str(cached.get("since") or "").replace("-", "")
            cached_sources = cached.get("sources")
            if not isinstance(cached_sources, list) or not cached_sources:
                cached_sources = ["videos"]  # legacy catalogs predate the streams tab
            if cached_since != since:
                print(
                    f"[catalog] {slug}: cached catalog used since={cached.get('since')} but this run "
                    f"uses {since[:4]}-{since[4:6]}-{since[6:8]}; re-discovering.",
                    flush=True,
                )
            elif sorted(cached_sources) != sorted(sources):
                print(
                    f"[catalog] {slug}: cached catalog sources={cached_sources} but this run uses "
                    f"sources={sources}; re-discovering.",
                    flush=True,
                )
            else:
                print(
                    f"[catalog] {slug}: loaded cached catalog ({len(cached['videos'])} videos, "
                    f"cached since={cached.get('since', DEFAULT_SINCE)}, sources={cached_sources}) "
                    f"— use --refresh-catalog to re-discover.",
                    flush=True,
                )
                return cached

    print(
        f"[catalog] {slug}: discovering from {channel['channel_url']} (sources={sources}) ...",
        flush=True,
    )
    tab_records: dict[str, list[dict]] = {}
    streams_skipped: dict | None = None
    if "videos" in sources:
        tab_records["videos"] = discover_tab(slug, channel["channel_url"], "videos", paths)
    if "streams" in sources:
        streams_url = channel.get("streams_url")
        if not streams_url:
            streams_skipped = {"tab": "streams", "reason": "no-streams-tab-in-registry"}
            print(
                f"[catalog] {slug}: no streams_url in the registry; streams tab skipped by design.",
                flush=True,
            )
        else:
            try:
                tab_records["streams"] = discover_tab(slug, streams_url, "streams", paths)
            except Exception as err:
                msg = str(err)
                reason = (
                    "no-streams-tab"
                    if "does not have a streams tab" in msg
                    else f"streams-tab-error: {msg[:160]}"
                )
                streams_skipped = {"tab": "streams", "reason": reason}
                print(f"[catalog] {slug}: streams tab skipped ({reason}).", flush=True)

    # Merge the tabs by video_id: videos entries take priority; a video that also appears on
    # the streams tab keeps tab=videos and only gains an also_in_tabs marker (D-07).
    records: list[dict] = []
    by_id: dict[str, dict] = {}
    for tab in ("videos", "streams"):
        for rec in tab_records.get(tab, []):
            existing = by_id.get(rec["video_id"])
            if existing is not None:
                also = existing.setdefault("also_in_tabs", [])
                if tab not in also:
                    also.append(tab)
                continue
            by_id[rec["video_id"]] = rec
            records.append(rec)
    for idx, rec in enumerate(records, start=1):
        rec["index"] = idx

    # Resolve dates per tab against one shared probe budget; each tab is an independent
    # newest-first listing, so its early-stop counters are per-tab.
    budget = {"used": 0}
    stop_reasons: dict[str, str] = {}
    for tab in ("videos", "streams"):
        if tab in tab_records:
            stop_reasons[tab] = resolve_dates_for_tab(tab_records[tab], paths, since, early_stop, budget, max_probes)

    in_window = [r for r in records if r["in_window"]]
    unresolved = [r for r in records if r["excluded_reason"] == "unresolved-date"]
    early = [r for r in records if r["excluded_reason"] == "early-stop"]
    older = [r for r in records if r["excluded_reason"] == "older-than-window"]
    live_excluded = [r for r in records if r["excluded_reason"] == LIVE_EXCLUDED_REASON]
    tab_counts: dict[str, dict[str, int]] = {}
    for tab in ("videos", "streams"):
        tab_recs = [r for r in records if r["tab"] == tab]
        tab_counts[tab] = {
            "total": len(tab_recs),
            "in_window": sum(1 for r in tab_recs if r["in_window"]),
            "live_upcoming_excluded": sum(1 for r in tab_recs if r["excluded_reason"] == LIVE_EXCLUDED_REASON),
        }
    primary_stop_reason = next((r for r in stop_reasons.values() if r), None)
    if primary_stop_reason:
        stopped_tabs = [f"{tab}:{reason}" for tab, reason in stop_reasons.items() if reason]
        print(
            f"[catalog] {slug}: date resolution stopped early ({'; '.join(stopped_tabs)}); "
            f"{len(early)} videos left undated by design.",
            flush=True,
        )

    catalog = {
        "channel": slug,
        "channel_url": channel["channel_url"],
        "streams_url": channel.get("streams_url"),
        "alias": channel["alias"],
        "since": f"{since[:4]}-{since[4:6]}-{since[6:8]}",
        "sources": sources,
        "streams_skipped": streams_skipped,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_videos": len(records),
        "in_window_count": len(in_window),
        "unresolved_date_count": len(unresolved),
        "early_stop_count": len(early),
        "early_stop_reason": primary_stop_reason,
        "early_stop_reasons": stop_reasons,
        "date_probes_used": budget["used"],
        "date_probes_budget": max_probes,
        "older_than_window_count": len(older),
        "live_upcoming_excluded_count": len(live_excluded),
        "tab_counts": tab_counts,
        "videos": records,
    }

    ensure_channel_dirs(paths)
    with open(paths["catalog"], "w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2, ensure_ascii=False)
    print(
        f"[catalog] {slug}: in_window={len(in_window)} "
        f"(older={len(older)}, unresolved={len(unresolved)}, early-stop={len(early)}, "
        f"live-upcoming={len(live_excluded)}) by_tab="
        + ", ".join(f"{t}={tab_counts[t]['in_window']}/{tab_counts[t]['total']}" for t in tab_counts)
        + (f" [streams skipped: {streams_skipped['reason']}]" if streams_skipped else "")
        + f" -> {paths['catalog']}",
        flush=True,
    )
    return catalog


def fetch_video_date_from_info_json(rec: dict, paths: dict[str, Path]) -> str | None:
    """Fetch one video's .info.json via yt-dlp and read upload_date/release_date/timestamp."""
    vid = rec["video_id"]
    probe_dir = paths["subs_tmp"] / vid
    if probe_dir.exists():
        shutil.rmtree(probe_dir, ignore_errors=True)
    probe_dir.mkdir(parents=True, exist_ok=True)
    # One line per probe so a long catalog re-discovery (e.g. qubo's non-newest-first
    # streams tab) is observable in the log instead of appearing to hang.
    print(
        f"[date-probe] {vid} | tab={rec.get('tab', 'videos')} | {rec.get('title', '')[:60]}",
        flush=True,
    )
    cmd = [
        sys.executable,
        "-m",
        "yt_dlp",
        "--skip-download",
        "--write-info-json",
        "--js-runtimes",
        "node",
        "--quiet",
        "--no-warnings",
        "-o",
        str(probe_dir / "%(id)s.%(ext)s"),
        rec["url"],
    ]
    date_str: str | None = None
    try:
        for attempt in range(2):
            subprocess.run(cmd, check=False, capture_output=True, text=True, timeout=120)
            info_path = probe_dir / f"{vid}.info.json"
            if info_path.exists():
                with open(info_path, encoding="utf-8") as f:
                    data = json.load(f)
                date_str = (
                    data.get("upload_date")
                    if isinstance(data.get("upload_date"), str)
                    and re.fullmatch(r"\d{8}", data.get("upload_date"))
                    else None
                )
                if not date_str and isinstance(data.get("release_date"), str) and re.fullmatch(
                    r"\d{8}", data.get("release_date")
                ):
                    date_str = data.get("release_date")
                if not date_str:
                    for key in ("release_timestamp", "timestamp"):
                        date_str = _date_from_epoch(data.get(key))
                        if date_str:
                            break
                if date_str:
                    break
            time.sleep(1.5 * (attempt + 1))
    except Exception:
        date_str = None
    finally:
        shutil.rmtree(probe_dir, ignore_errors=True)
    return date_str


def print_window_list(slug: str, in_window: list[dict]) -> None:
    by_tab: dict[str, int] = {}
    for rec in in_window:
        by_tab[rec.get("tab") or "videos"] = by_tab.get(rec.get("tab") or "videos", 0) + 1
    counts = ", ".join(f"{tab}={n}" for tab, n in sorted(by_tab.items()))
    print(
        f"\n[window] {slug}: {len(in_window)} video(s) on/after the window boundary ({counts})",
        flush=True,
    )
    for rec in in_window:
        print(
            f"  - {rec['date']} | {rec.get('tab') or 'videos'} | {rec['video_id']} | {rec['title'][:64]}",
            flush=True,
        )
    print(flush=True)


# =============================================================================
# Transcript tiers (Tier 1a / 1b) — Skill_Seekers + yt-dlp subtitle fallback
# =============================================================================


def is_already_ok(paths: dict[str, Path], video_id: str) -> dict | None:
    """Return existing checkpoint summary if video_id already succeeded with non-empty transcript."""
    ckpt_path = paths["videos"] / f"{video_id}.json"
    if not ckpt_path.exists():
        return None
    try:
        with open(ckpt_path, encoding="utf-8") as f:
            existing = json.load(f)
        if existing.get("status") == "ok" and existing.get("video", {}).get("raw_transcript"):
            return {
                "video_id": video_id,
                "status": "cached",
                "source": existing["video"].get("transcript_source", "unknown"),
                "segments": len(existing["video"].get("raw_transcript", [])),
                "title": existing["video"].get("title", ""),
            }
    except Exception:
        pass
    return None


def fetch_subtitles_via_ytdlp(
    video_id: str,
    url: str,
    paths: dict[str, Path],
) -> tuple[list[TranscriptSegment], TranscriptSource, bool]:
    """Tier 1b fallback: download subtitles via yt-dlp CLI. Returns (segments, source, was_rate_limited)."""
    sub_dir = paths["subs_tmp"] / video_id
    if sub_dir.exists():
        shutil.rmtree(sub_dir, ignore_errors=True)
    sub_dir.mkdir(parents=True, exist_ok=True)

    rate_limited = False
    try:
        cmd = [
            sys.executable,
            "-m",
            "yt_dlp",
            "--skip-download",
            "--write-sub",
            "--write-auto-sub",
            "--sub-lang",
            "zh-TW,zh-Hant,zh-Hans,zh",
            "--sub-format",
            "vtt/srt/best",
            "--js-runtimes",
            "node",
            "--quiet",
            "--no-warnings",
            "-o",
            str(sub_dir / "%(id)s.%(ext)s"),
            url,
        ]
        res = subprocess.run(cmd, check=False, capture_output=True, text=True, timeout=90)
        if "429" in (res.stderr or "") or "Too Many Requests" in (res.stderr or ""):
            rate_limited = True

        files = sorted(sub_dir.glob(f"{video_id}.*"))
        for ext in (".vtt", ".srt"):
            matching = [p for p in files if p.suffix.lower() == ext]
            if matching:
                matching.sort(key=lambda p: (0 if "zh-TW" in p.name else 1 if "zh-Hant" in p.name else 2))
                chosen = matching[0]
                segs = parse_vtt(str(chosen)) if ext == ".vtt" else parse_srt(str(chosen))
                if segs:
                    return segs, TranscriptSource.SUBTITLE_FILE, False
    except Exception:
        pass
    finally:
        shutil.rmtree(sub_dir, ignore_errors=True)

    return [], TranscriptSource.NONE, rate_limited


def try_caption_endpoints(
    entry: dict,
    paths: dict[str, Path],
) -> tuple[VideoInfo | None, list[TranscriptSegment], TranscriptSource]:
    """Try Skill_Seekers Tier 1a + Tier 1b captions with an automatic 429/IP-block circuit breaker."""
    global _CONSECUTIVE_CAPTION_BLOCKS, _CAPTION_CIRCUIT_OPEN

    with _CAPTION_LOCK:
        if _CAPTION_CIRCUIT_OPEN:
            return None, [], TranscriptSource.NONE

    vid = entry["video_id"]
    url = entry["url"]
    video_info: VideoInfo | None = None
    segs: list[TranscriptSegment] = []
    src = TranscriptSource.NONE
    blocked = False

    try:
        video_info = extract_youtube_metadata(url)
        if not video_info.upload_date:
            video_info.upload_date = parse_date_from_title(video_info.title) or entry.get("date")
    except Exception:
        video_info = None

    try:
        segs, src = extract_youtube_transcript(vid, LANGUAGES)
    except Exception as e:
        if "blocking" in str(e).lower() or "ip" in str(e).lower() or "429" in str(e):
            blocked = True

    if not segs:
        segs, src, rl = fetch_subtitles_via_ytdlp(vid, url, paths)
        if rl:
            blocked = True

    with _CAPTION_LOCK:
        if segs:
            _CONSECUTIVE_CAPTION_BLOCKS = 0
        elif blocked or not segs:
            _CONSECUTIVE_CAPTION_BLOCKS += 1
            if _CONSECUTIVE_CAPTION_BLOCKS >= 2 and not _CAPTION_CIRCUIT_OPEN:
                _CAPTION_CIRCUIT_OPEN = True
                print(
                    "[circuit-breaker] Caption endpoints rate-limited/blocked; switching remaining "
                    "videos directly to audio+Whisper.",
                    flush=True,
                )

    return video_info, segs, src


def reset_circuit_breaker() -> None:
    """Reset the caption circuit breaker between channels (state must not leak across channels)."""
    global _CONSECUTIVE_CAPTION_BLOCKS, _CAPTION_CIRCUIT_OPEN
    with _CAPTION_LOCK:
        _CONSECUTIVE_CAPTION_BLOCKS = 0
        _CAPTION_CIRCUIT_OPEN = False


# =============================================================================
# Tier 2 — audio download + ffmpeg decode + CUDA faster-whisper
# =============================================================================


def _get_whisper_model(model_size: str = "small"):
    """Lazily initialize faster-whisper + BatchedInferencePipeline on CUDA, falling back to CPU int8."""
    global _WHISPER_MODEL, _WHISPER_DEVICE_INFO, _WHISPER_MODEL_SIZE
    if _WHISPER_MODEL is not None and _WHISPER_MODEL_SIZE == model_size:
        return _WHISPER_MODEL, _WHISPER_DEVICE_INFO

    from faster_whisper import BatchedInferencePipeline, WhisperModel

    for device, compute_type in [
        ("cuda", "int8_float16"),
        ("cuda", "float16"),
        ("cpu", "int8"),
    ]:
        try:
            m = WhisperModel(model_size, device=device, compute_type=compute_type)
            batched = BatchedInferencePipeline(model=m)
            _WHISPER_MODEL = (m, batched)
            _WHISPER_DEVICE_INFO = f"{device}/{compute_type} ({model_size})"
            _WHISPER_MODEL_SIZE = model_size
            print(f"[whisper] Initialized {_WHISPER_DEVICE_INFO}", flush=True)
            return _WHISPER_MODEL, _WHISPER_DEVICE_INFO
        except Exception as err:
            print(f"[whisper] Init {device}/{compute_type} failed ({err}); trying next...", flush=True)

    raise RuntimeError("Failed to initialize faster-whisper on both CUDA and CPU")


def decode_audio_ffmpeg(audio_path: str) -> np.ndarray:
    """Decode audio file to 16kHz mono float32 numpy array via ffmpeg, bypassing PyAV."""
    proc = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-threads",
            "0",
            "-i",
            audio_path,
            "-f",
            "f32le",
            "-ac",
            "1",
            "-acodec",
            "pcm_f32le",
            "-ar",
            "16000",
            "-",
        ],
        capture_output=True,
        check=True,
        timeout=180,
    )
    return np.frombuffer(proc.stdout, dtype=np.float32)


def transcribe_audio_np(
    audio_np: np.ndarray,
    model_size: str = "small",
    initial_prompt: str = "",
) -> list[TranscriptSegment]:
    """Transcribe 16kHz float32 audio array using BatchedInferencePipeline with OOM/CPU fallbacks."""
    global _WHISPER_MODEL, _WHISPER_DEVICE_INFO, _WHISPER_MODEL_SIZE
    with _WHISPER_LOCK:
        (base_model, batched_model), dev_info = _get_whisper_model(model_size)
        seg_list = None
        try:
            raw_segments, _info = batched_model.transcribe(
                audio_np,
                language="zh",
                batch_size=12,
                beam_size=1,
                initial_prompt=initial_prompt,
            )
            seg_list = list(raw_segments)
        except Exception as runtime_err:
            err_lower = str(runtime_err).lower()
            if "out of memory" in err_lower or "oom" in err_lower:
                print("[whisper] CUDA OOM with batch_size=12; retrying batch_size=4...", flush=True)
                try:
                    raw_segments, _info = batched_model.transcribe(
                        audio_np,
                        language="zh",
                        batch_size=4,
                        beam_size=1,
                        initial_prompt=initial_prompt,
                    )
                    seg_list = list(raw_segments)
                except Exception:
                    raw_segments, _info = base_model.transcribe(
                        audio_np,
                        language="zh",
                        beam_size=1,
                        vad_filter=True,
                        initial_prompt=initial_prompt,
                    )
                    seg_list = list(raw_segments)
            elif "cuda" in (dev_info or ""):
                print(
                    f"[whisper] CUDA runtime error ({runtime_err}); switching to CPU int8",
                    flush=True,
                )
                from faster_whisper import BatchedInferencePipeline, WhisperModel

                m = WhisperModel(model_size, device="cpu", compute_type="int8")
                b = BatchedInferencePipeline(model=m)
                _WHISPER_MODEL = (m, b)
                _WHISPER_DEVICE_INFO = f"cpu/int8 ({model_size})"
                _WHISPER_MODEL_SIZE = model_size
                raw_segments, _info = b.transcribe(
                    audio_np,
                    language="zh",
                    batch_size=4,
                    beam_size=1,
                    initial_prompt=initial_prompt,
                )
                seg_list = list(raw_segments)
            else:
                raise

    return [
        TranscriptSegment(
            text=seg.text.strip(),
            start=float(seg.start),
            end=float(seg.end),
            confidence=min(1.0, math.exp(seg.avg_logprob)),
            source=TranscriptSource.WHISPER,
        )
        for seg in (seg_list or [])
        if seg.text.strip()
    ]


def download_audio_and_info(entry: dict, paths: dict[str, Path]) -> tuple[Path, dict]:
    """Single-hit yt-dlp download of lightweight audio + .info.json into the channel audio_tmp dir."""
    vid = entry["video_id"]
    url = entry["url"]
    audio_dir = paths["audio_tmp"]
    audio_dir.mkdir(parents=True, exist_ok=True)
    for old in audio_dir.glob(f"{vid}.*"):
        old.unlink(missing_ok=True)

    cmd = [
        sys.executable,
        "-m",
        "yt_dlp",
        "-f",
        "bestaudio[language^=zh][abr<=96]/bestaudio[language^=zh]/bestaudio[format_note*=original][abr<=96]/bestaudio[format_note*=original]/worstaudio[abr>=48]/bestaudio",
        "--write-info-json",
        "--js-runtimes",
        "node",
        "--quiet",
        "--no-warnings",
        "-o",
        str(audio_dir / "%(id)s.%(ext)s"),
        url,
    ]
    last_err = ""
    for attempt in range(2):
        res = subprocess.run(cmd, check=False, capture_output=True, text=True, timeout=300)
        audio_files = [
            p
            for p in audio_dir.glob(f"{vid}.*")
            if p.is_file()
            and not p.name.endswith(".part")
            and not p.name.endswith(".info.json")
            and not p.name.endswith(".ytdl")
        ]
        if audio_files:
            info_path = audio_dir / f"{vid}.info.json"
            info_data = {}
            if info_path.exists():
                try:
                    with open(info_path, encoding="utf-8") as f:
                        info_data = json.load(f)
                except Exception:
                    info_data = {}
            return audio_files[0], info_data
        last_err = (res.stderr or "").strip() or f"rc={res.returncode}"
        time.sleep(2.0 * (attempt + 1))

    raise RuntimeError(f"Audio download failed for {vid}: {last_err[:300]}")


def cleanup_audio_tmp(vid: str, paths: dict[str, Path]) -> None:
    """Remove all temporary audio and info.json files for vid."""
    for leftover in paths["audio_tmp"].glob(f"{vid}.*"):
        leftover.unlink(missing_ok=True)


# =============================================================================
# Checkpointing
# =============================================================================


def build_video_info_from_dict(
    entry: dict,
    info: dict,
    channel: dict,
    slug: str,
) -> VideoInfo:
    """Construct Skill_Seekers VideoInfo from yt-dlp .info.json or catalog fallback."""
    vid = entry["video_id"]
    url = entry["url"]
    chapters: list[Chapter] = []
    raw_chapters = info.get("chapters") or []
    for i, ch in enumerate(raw_chapters):
        end_time = ch.get("end_time", 0)
        if i + 1 < len(raw_chapters):
            end_time = raw_chapters[i + 1].get("start_time", end_time)
        chapters.append(
            Chapter(
                title=ch.get("title", f"Chapter {i + 1}"),
                start_time=ch.get("start_time", 0),
                end_time=end_time,
            )
        )

    title = info.get("title") or entry.get("title") or ""
    upload_date = info.get("upload_date") or parse_date_from_title(title) or entry.get("date")

    return VideoInfo(
        video_id=vid,
        source_type=VideoSourceType.YOUTUBE,
        source_url=url,
        title=title,
        description=info.get("description") or "",
        duration=float(info.get("duration") or entry.get("duration") or 0),
        upload_date=upload_date,
        language=info.get("language") or "zh-TW",
        channel_name=info.get("channel") or info.get("uploader") or channel["alias"],
        channel_url=info.get("channel_url") or info.get("uploader_url") or channel["channel_url"],
        view_count=info.get("view_count") if info.get("view_count") is not None else entry.get("view_count"),
        like_count=info.get("like_count"),
        comment_count=info.get("comment_count"),
        tags=info.get("tags") or [],
        categories=info.get("categories") or [],
        thumbnail_url=info.get("thumbnail"),
        chapters=chapters,
    )


def save_checkpoint(
    entry: dict,
    video_info: VideoInfo,
    status: str,
    error_msg: str | None,
    paths: dict[str, Path],
) -> dict:
    """Persist checkpoint JSON for one video."""
    payload = {
        "status": status,
        "error": error_msg,
        "catalog_index": entry.get("index"),
        "date": entry.get("date"),
        "date_source": entry.get("date_source"),
        "video": video_info.to_dict(),
    }
    paths["videos"].mkdir(parents=True, exist_ok=True)
    with open(paths["videos"] / f"{video_info.video_id}.json", "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)
    return {
        "video_id": video_info.video_id,
        "status": status,
        "source": video_info.transcript_source.value,
        "segments": len(video_info.raw_transcript),
        "title": video_info.title,
        "elapsed": video_info.processing_time_seconds,
        "error": error_msg,
    }


# =============================================================================
# Pipeline (producer-consumer: downloaders -> bounded queue -> 1 GPU worker)
# =============================================================================


def run_pipeline(
    target_entries: list[dict],
    channel: dict,
    slug: str,
    paths: dict[str, Path],
    source_config: VideoSourceConfig,
    whisper_only: bool,
    skip_whisper: bool,
    whisper_model: str,
    dl_workers: int,
) -> None:
    """Run resumable scrape using producer-consumer (dl_workers downloaders -> 1 GPU Whisper worker)."""
    pending: list[dict] = []
    cached_count = 0
    for e in target_entries:
        c = is_already_ok(paths, e["video_id"])
        if c:
            cached_count += 1
        else:
            pending.append(e)

    total_target = len(target_entries)
    print(
        f"[scrape] {slug}: Total={total_target}, Already cached={cached_count}, Pending={len(pending)} "
        f"(whisper_only={whisper_only}, model={whisper_model}, dl_workers={dl_workers})",
        flush=True,
    )
    if not pending:
        return

    done_count = cached_count
    done_lock = threading.Lock()
    audio_queue: queue.Queue = queue.Queue(maxsize=4)
    sentinel = object()

    def report_progress(res: dict) -> None:
        nonlocal done_count
        with done_lock:
            done_count += 1
            idx = done_count
        print(
            f"[{slug} {idx}/{total_target}] {res['video_id']} | {res['status']} | "
            f"{res['source']} | segs={res['segments']} | {res.get('elapsed', 0):.1f}s | {res['title'][:42]}"
            + (f" | ERR={res.get('error')}" if res.get("error") else ""),
            flush=True,
        )

    def producer_worker(entry: dict) -> None:
        t0 = time.time()
        vid = entry["video_id"]
        video_info: VideoInfo | None = None
        segs: list[TranscriptSegment] = []
        src = TranscriptSource.NONE

        if not whisper_only:
            video_info, segs, src = try_caption_endpoints(entry, paths)
            if segs:
                if video_info is None:
                    video_info = build_video_info_from_dict(entry, {}, channel, slug)
                video_info.raw_transcript = segs
                video_info.transcript_source = src
                video_info.extracted_at = datetime.now(timezone.utc).isoformat()
                video_info.processing_time_seconds = round(time.time() - t0, 2)
                video_info.transcript_confidence = sum(s.confidence for s in segs) / len(segs)
                video_info.segments = segment_video(video_info, segs, source_config)
                res = save_checkpoint(entry, video_info, "ok", None, paths)
                report_progress(res)
                return

        if skip_whisper:
            vinfo = video_info or build_video_info_from_dict(entry, {}, channel, slug)
            vinfo.processing_time_seconds = round(time.time() - t0, 2)
            res = save_checkpoint(
                entry, vinfo, "failed", "Captions unavailable and --skip-whisper set", paths
            )
            report_progress(res)
            return

        # Single-hit yt-dlp audio + .info.json download
        try:
            audio_path, info_data = download_audio_and_info(entry, paths)
            vinfo = video_info or build_video_info_from_dict(entry, info_data, channel, slug)
            audio_np = decode_audio_ffmpeg(str(audio_path))
            cleanup_audio_tmp(vid, paths)
            audio_queue.put((entry, vinfo, audio_np, t0, None))
        except Exception as err:
            cleanup_audio_tmp(vid, paths)
            vinfo = video_info or build_video_info_from_dict(entry, {}, channel, slug)
            audio_queue.put((entry, vinfo, None, t0, str(err)))

    def consumer_worker() -> None:
        while True:
            item = audio_queue.get()
            if item is sentinel:
                audio_queue.task_done()
                break
            entry, vinfo, audio_np, t0, dl_err = item
            try:
                if dl_err or audio_np is None or len(audio_np) == 0:
                    vinfo.processing_time_seconds = round(time.time() - t0, 2)
                    res = save_checkpoint(entry, vinfo, "failed", dl_err or "Empty decoded audio", paths)
                    report_progress(res)
                else:
                    segs = transcribe_audio_np(
                        audio_np,
                        model_size=whisper_model,
                        initial_prompt=channel["whisper_initial_prompt"],
                    )
                    vinfo.raw_transcript = segs
                    vinfo.transcript_source = TranscriptSource.WHISPER if segs else TranscriptSource.NONE
                    vinfo.whisper_model = whisper_model
                    vinfo.extracted_at = datetime.now(timezone.utc).isoformat()
                    vinfo.processing_time_seconds = round(time.time() - t0, 2)
                    if segs:
                        vinfo.transcript_confidence = sum(s.confidence for s in segs) / len(segs)
                        vinfo.segments = segment_video(vinfo, segs, source_config)
                        res = save_checkpoint(entry, vinfo, "ok", None, paths)
                    else:
                        res = save_checkpoint(entry, vinfo, "failed", "Whisper produced 0 segments", paths)
                    report_progress(res)
            except Exception as err:
                vinfo.processing_time_seconds = round(time.time() - t0, 2)
                res = save_checkpoint(entry, vinfo, "failed", f"whisper_error: {err}", paths)
                report_progress(res)
            finally:
                audio_queue.task_done()

    consumer = threading.Thread(target=consumer_worker, daemon=True)
    consumer.start()

    import concurrent.futures

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, dl_workers)) as ex:
        futs = [ex.submit(producer_worker, e) for e in pending]
        for fut in concurrent.futures.as_completed(futs):
            fut.result()

    audio_queue.put(sentinel)
    consumer.join()


# =============================================================================
# Raw skill output + per-channel report
# =============================================================================


def build_raw_skill_output(
    slug: str,
    channel: dict,
    paths: dict[str, Path],
    catalog: dict,
    in_window: list[dict],
) -> dict:
    """Assemble Skill_Seekers raw skill output at output/<slug>-raw/ and write report.json."""
    paths["raw_output"].mkdir(parents=True, exist_ok=True)
    refs_dir = paths["raw_output"] / "references"
    video_data_dir = paths["raw_output"] / "video_data"
    refs_dir.mkdir(parents=True, exist_ok=True)
    video_data_dir.mkdir(parents=True, exist_ok=True)

    videos: list[VideoInfo] = []
    source_counts: dict[str, int] = {}
    failed: list[dict] = []
    pending_count = 0
    # Per-tab accounting (D-10): a video found on both tabs is counted under its winning
    # tab (videos), matching the merged catalog.
    tab_by_id: dict[str, str] = {}
    by_tab: dict[str, dict[str, int]] = {}

    def _tab_bucket(tab: str) -> dict[str, int]:
        return by_tab.setdefault(
            tab, {"total": 0, "succeeded": 0, "failed": 0, "pending": 0, "whisper": 0}
        )

    for entry in in_window:
        vid = entry["video_id"]
        tab = entry.get("tab") or "videos"
        tab_by_id[vid] = tab
        bucket = _tab_bucket(tab)
        bucket["total"] += 1
        ckpt_path = paths["videos"] / f"{vid}.json"
        if not ckpt_path.exists():
            pending_count += 1
            bucket["pending"] += 1
            continue
        with open(ckpt_path, encoding="utf-8") as f:
            data = json.load(f)
        vinfo = VideoInfo.from_dict(data["video"])
        if data.get("status") != "ok" or not vinfo.raw_transcript:
            failed.append(
                {
                    "video_id": vid,
                    "title": vinfo.title,
                    "error": data.get("error") or "empty transcript",
                }
            )
            bucket["failed"] += 1
            continue

        videos.append(vinfo)
        src = vinfo.transcript_source.value
        source_counts[src] = source_counts.get(src, 0) + 1
        bucket["succeeded"] += 1
        if src == "whisper":
            bucket["whisper"] += 1

    total_duration = sum(v.duration for v in videos)
    total_segments = sum(len(v.segments) for v in videos)

    result = VideoScraperResult(
        videos=videos,
        total_duration_seconds=total_duration,
        total_segments=total_segments,
        total_code_blocks=0,
        warnings=[f"Failed videos: {len(failed)}"] if failed else [],
        errors=failed,
    )

    converter = VideoToSkillConverter(
        {
            "name": f"{slug}-raw",
            "output_dir": str(paths["raw_output"]),
            "description": (
                f"{display_alias(channel)} 時間窗內原始逐字稿與中繼資料"
                "（由 Skill_Seekers development 抓取；真實頻道連結與身分只登載於 "
                f"output/{slug}/references/04-sources-limits.md）"
            ),
            "languages": ",".join(LANGUAGES),
        }
    )
    converter.result = result

    ref_links: list[tuple[VideoInfo, str]] = []
    for v in videos:
        date_tag = v.upload_date or "nodate"
        ref_filename = f"video_{date_tag}_{v.video_id}.md"
        ref_path = refs_dir / ref_filename
        ref_content = converter._generate_reference_md(v)
        with open(ref_path, "w", encoding="utf-8") as f:
            f.write(ref_content)
        ref_links.append((v, ref_filename))

    with open(video_data_dir / "metadata.json", "w", encoding="utf-8") as f:
        json.dump(result.to_dict(), f, indent=2, ensure_ascii=False)
    with open(paths["raw_extracted"], "w", encoding="utf-8") as f:
        json.dump(result.to_dict(), f, indent=2, ensure_ascii=False)

    if videos:
        hours = int(total_duration // 3600)
        mins = int((total_duration % 3600) // 60)
        lines = [
            f"# {slug}-raw",
            "",
            f"{display_alias(channel)}（對外錯位別名；真實頻道連結與身分只登載於 "
            f"output/{slug}/references/04-sources-limits.md）時間窗內原始影片逐字稿資料庫。",
            "",
            "## Overview",
            "",
            f"- **成功抓取影片數：** {len(videos)} / {len(in_window)}（時間窗內）",
            f"- **頻道影片總數：** {catalog.get('total_videos', len(catalog.get('videos', [])))}",
            f"- **時間窗起點：** {catalog.get('since', DEFAULT_SINCE)}（含當日）",
            f"- **總片長：** {hours} 小時 {mins} 分鐘（{total_duration:.0f} 秒）",
            f"- **總時間分段數：** {total_segments}",
            f"- **逐字稿來源分布：** {json.dumps(source_counts, ensure_ascii=False)}",
            f"- **分頁分布（by_tab）：** "
            + json.dumps(
                {
                    tab: {"成功": bucket["succeeded"], "窗內總數": bucket["total"]}
                    for tab, bucket in sorted(by_tab.items())
                },
                ensure_ascii=False,
            ),
            "",
            "## Video References",
            "",
        ]
        for v, fname in ref_links:
            d = v.upload_date or "未知日期"
            tab = tab_by_id.get(v.video_id, "videos")
            lines.append(
                f"- `{d}` | tab={tab} | [{v.title}](references/{fname}) "
                f"(`{v.transcript_source.value}`, {len(v.raw_transcript)} 句)"
            )
        skill_md = "\n".join(lines) + "\n"
    else:
        skill_md = (
            f"# {slug}-raw\n\n{display_alias(channel)} 於 {catalog.get('since', DEFAULT_SINCE)} 起的時間窗內"
            "尚無成功抓取的影片。"
        )

    with open(paths["raw_output"] / "SKILL.md", "w", encoding="utf-8") as f:
        f.write(skill_md)

    whisper_count = source_counts.get("whisper", 0)
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "channel": slug,
        "alias": channel["alias"],
        "channel_url": channel["channel_url"],
        "streams_url": channel.get("streams_url"),
        "since": catalog.get("since", DEFAULT_SINCE),
        "sources": catalog.get("sources", DEFAULT_SOURCES),
        "total_catalog": catalog.get("total_videos", len(catalog.get("videos", []))),
        "in_window_count": len(in_window),
        "succeeded": len(videos),
        "failed_count": len(failed),
        "pending_count": pending_count,
        "complete": pending_count == 0,
        "source_breakdown": source_counts,
        "by_tab": by_tab,
        "whisper_count": whisper_count,
        "whisper_ratio": round(whisper_count / len(videos), 4) if videos else 0.0,
        "total_duration_seconds": round(total_duration, 1),
        "total_segments": total_segments,
        "unresolved_date_count": catalog.get("unresolved_date_count", 0),
        "live_upcoming_excluded_count": catalog.get("live_upcoming_excluded_count", 0),
        "failed": failed,
    }
    with open(paths["report"], "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
    return report


# =============================================================================
# main
# =============================================================================


def process_channel(slug: str, args: argparse.Namespace, since: str) -> None:
    """Discover + (optionally) scrape + build raw output for one channel."""
    channel = CHANNELS[slug]
    paths = channel_paths(slug)
    ensure_channel_dirs(paths, include_raw=not args.catalog_only)

    catalog = discover_catalog(
        slug,
        channel,
        paths,
        since,
        sources=args.sources,
        force_refresh=args.refresh_catalog,
        early_stop=not args.no_early_stop,
        max_probes=max(args.max_date_probes, 0),
    )
    in_window = [v for v in catalog["videos"] if v["in_window"]]
    print_window_list(slug, in_window)
    if args.catalog_only:
        return

    if args.only_id:
        target = [v for v in in_window if v["video_id"] == args.only_id]
        if not target:
            raise SystemExit(
                f"video_id {args.only_id} is not an in-window video of {slug} "
                f"(since {catalog.get('since', DEFAULT_SINCE)}, D-03: pre-window videos are never scraped)"
            )
    elif args.limit > 0:
        target = in_window[: args.limit]
    else:
        target = in_window

    source_config = VideoSourceConfig(
        channel=channel["channel_url"],
        name=f"{slug}-raw",
        languages=LANGUAGES,
        whisper_model=args.whisper_model,
        time_window_seconds=180.0,
    )

    reset_circuit_breaker()
    if not args.build_only and target:
        run_pipeline(
            target,
            channel,
            slug,
            paths,
            source_config,
            whisper_only=args.whisper_only,
            skip_whisper=args.skip_whisper,
            whisper_model=args.whisper_model,
            dl_workers=args.dl_workers,
        )

    report = build_raw_skill_output(slug, channel, paths, catalog, in_window)
    print(f"\n=== SCRAPE SUMMARY [{slug}] ===", flush=True)
    print(json.dumps(report, indent=2, ensure_ascii=False), flush=True)

    if args.only_id:
        vid = args.only_id
        with open(paths["videos"] / f"{vid}.json", encoding="utf-8") as f:
            d = json.load(f)
        segs = d["video"].get("raw_transcript", [])
        sample = " ".join(s["text"] for s in segs[:8])
        print(
            f"BENCHMARK {slug}/{vid}: status={d['status']} src={d['video']['transcript_source']} "
            f"elapsed={d['video']['processing_time_seconds']}s segs={len(segs)} "
            f"sample={sample[:200]}",
            flush=True,
        )


def resolve_channel_slugs(value: str) -> list[str]:
    if value == "all":
        return list(CHANNELS_ORDER)
    if value not in CHANNELS:
        raise SystemExit(
            f"unknown --channel {value!r}. valid: all, " + ", ".join(CHANNELS_ORDER)
        )
    return [value]


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Six-channel resumable scraper (Skill_Seekers + CUDA faster-whisper) with "
            "time-window filtering; generalized from scripts/scrape_leon888.py."
        ),
        epilog=(
            "exit codes: 0 = all requested channels produced a catalog; "
            "1 = at least one requested channel failed."
        ),
    )
    parser.add_argument(
        "--channel",
        default="all",
        help=f"channel slug from the registry, or 'all' (default: all). slugs: {', '.join(CHANNELS_ORDER)}",
    )
    parser.add_argument(
        "--sources",
        type=parse_sources,
        default=",".join(DEFAULT_SOURCES),
        help=(
            "channel tabs to discover, comma-separated subset of 'videos,streams' "
            "(default: videos,streams). videos = /videos tab, streams = /streams tab (live replays)"
        ),
    )
    parser.add_argument(
        "--since",
        type=normalize_since,
        default=DEFAULT_SINCE,
        help="time-window start date, inclusive (default: 2026-09-06)",
    )
    parser.add_argument(
        "--catalog-only",
        action="store_true",
        help="discover + time-window filter only; never download transcripts",
    )
    parser.add_argument("--refresh-catalog", action="store_true", help="force refresh channel catalog")
    parser.add_argument("--limit", type=int, default=0, help="process only first N in-window videos (0 = all)")
    parser.add_argument("--only-id", default="", help="process only one in-window video_id (smoke test)")
    parser.add_argument("--dl-workers", type=int, default=2, help="concurrent audio download threads")
    parser.add_argument("--whisper-only", action="store_true", help="skip caption APIs and go straight to audio+Whisper")
    parser.add_argument("--skip-whisper", action="store_true", help="skip Whisper fallback (captions only)")
    parser.add_argument("--whisper-model", default="small", help="faster-whisper model size (small/base/tiny)")
    parser.add_argument("--build-only", action="store_true", help="only rebuild output/<slug>-raw from checkpoints")
    parser.add_argument("--no-early-stop", action="store_true", help="disable the 20-consecutive-old early stop")
    parser.add_argument(
        "--max-date-probes",
        type=int,
        default=MAX_DATE_PROBES,
        help=(
            "per-channel budget for per-video .info.json date probes "
            f"(default: {MAX_DATE_PROBES}); 0 disables the probe-budget stop"
        ),
    )
    args = parser.parse_args()

    slugs = resolve_channel_slugs(args.channel)
    since = args.since

    failures: list[tuple[str, str]] = []
    for slug in slugs:
        try:
            print(f"\n########## {slug} ##########", flush=True)
            process_channel(slug, args, since)
        except SystemExit as exc:
            failures.append((slug, str(exc)))
            print(f"[error] {slug}: {exc}", flush=True)
        except Exception as exc:
            failures.append((slug, f"{type(exc).__name__}: {exc}"))
            print(f"[error] {slug}: {type(exc).__name__}: {exc}", flush=True)

    print("\n=== RUN SUMMARY ===", flush=True)
    for slug in slugs:
        if slug in [f[0] for f in failures]:
            print(f"  {slug}: FAILED", flush=True)
            continue
        paths = channel_paths(slug)
        if paths["catalog"].exists():
            with open(paths["catalog"], encoding="utf-8") as f:
                cat = json.load(f)
            extra = ""
            tab_counts = cat.get("tab_counts") or {}
            if tab_counts:
                extra += (
                    " by_tab="
                    + ",".join(
                        f"{t}:{tab_counts[t].get('in_window', 0)}/{tab_counts[t].get('total', 0)}"
                        for t in sorted(tab_counts)
                    )
                )
            if cat.get("streams_skipped"):
                extra += f" streams_skipped={cat['streams_skipped'].get('reason')}"
            if paths["report"].exists():
                with open(paths["report"], encoding="utf-8") as f:
                    rep = json.load(f)
                extra = (
                    f" | scraped ok={rep['succeeded']} failed={rep['failed_count']} "
                    f"pending={rep['pending_count']} whisper={rep['whisper_count']} "
                    f"({rep['whisper_ratio'] * 100:.1f}%)"
                )
            print(
                f"  {slug}: total={cat['total_videos']} in_window={cat['in_window_count']} "
                f"unresolved={cat['unresolved_date_count']} early_stop={cat['early_stop_count']}{extra}",
                flush=True,
            )
        else:
            print(f"  {slug}: no catalog produced", flush=True)

    if failures:
        print("\n=== CHANNEL FAILURES ===", flush=True)
        for slug, err in failures:
            print(f"  {slug}: {err}", flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()