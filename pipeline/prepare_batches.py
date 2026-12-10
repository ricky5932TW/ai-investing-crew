#!/usr/bin/env python3
"""
Prepare chronological, cleaned transcript batches for full-corpus 盤感 distillation.

Default (leon888, unchanged): reads all video checkpoints from data/videos/*.json,
sorts oldest -> newest, lightly cleans boilerplate/whitespace while preserving 100%
of analytical content, and writes balanced batch files to data/batches/batch_XX.md
plus data/batches/manifest.json.

With --channel <slug>: same pipeline for a six-channel rebuild corpus — reads
data/channels/<slug>/catalog.json + data/channels/<slug>/videos/*.json, keeps only
in_window and status=ok videos, sorts oldest -> newest, and writes
data/channels/<slug>/batches/batch_XX.md + manifest.json.

`--channel` output carries the merged catalog's `tab` field (videos | streams, D-10)
in every manifest video entry and in each batch section header, so distillation can
see which transcript came from the channel's live/streams tab.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
CATALOG_PATH = DATA_DIR / "channel_catalog.json"
VIDEOS_DIR = DATA_DIR / "videos"
BATCHES_DIR = DATA_DIR / "batches"

TARGET_BATCH_CHARS = 110_000
MAX_VIDEOS_PER_BATCH = 15

BOILERPLATE_PATTERNS = [
    r"請記得按讚[、，,]?\s*訂閱[、，,]?\s*(?:分享)?[、，,]?\s*(?:開啟小鈴鐺)?",
    r"歡迎訂閱開啟小鈴鐺",
]

# Generalised version used only in --channel mode (leon888 output stays byte-identical).
# Requires at least two CTA elements in sequence so analytical content is never damaged.
BOILERPLATE_PATTERNS_EXTENDED = BOILERPLATE_PATTERNS + [
    r"(?:請)?記得按讚[、，,]?\s*訂閱[、，,]?\s*(?:分享)?[、，,]?\s*(?:開啟)?小鈴鐺",
    r"按讚[、，,]?\s*訂閱[、，,]?\s*(?:分享)?[、，,]?\s*(?:開啟)?小鈴鐺",
    r"訂閱[、，,]?\s*分享[、，,]?\s*(?:開啟)?小鈴鐺",
    r"分享[、，,]?\s*開啟小鈴鐺",
    r"加入會員(?:頻道)?",
    r"訂閱(?:我(?:們)?的)?頻道[、，,]?\s*(?:開啟)?小鈴鐺",
]


def clean_transcript_text(segments: list[dict], patterns: list[str] | None = None) -> str:
    """Join raw transcript segments into clean readable paragraphs without losing content."""
    if patterns is None:
        patterns = BOILERPLATE_PATTERNS
    texts: list[str] = []
    for seg in segments:
        t = (seg.get("text") or "").strip()
        if not t:
            continue
        for pat in patterns:
            t = re.sub(pat, "", t).strip()
        if t:
            texts.append(t)

    # Group every ~12 caption snippets into a paragraph for readability
    paragraphs: list[str] = []
    for i in range(0, len(texts), 12):
        chunk = " ".join(texts[i : i + 12])
        chunk = re.sub(r"\s+", " ", chunk).strip()
        if chunk:
            paragraphs.append(chunk)
    return "\n\n".join(paragraphs)


def format_duration(seconds: float) -> str:
    total = int(seconds or 0)
    m, s = divmod(total, 60)
    h, m = divmod(m, 60)
    if h:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _format_date(date_str) -> str:
    # Format YYYYMMDD -> YYYY-MM-DD when valid
    if re.fullmatch(r"\d{8}", str(date_str)):
        return f"{date_str[:4]}-{date_str[4:6]}-{date_str[6:8]}"
    return str(date_str)


def load_records(catalog_path: Path, videos_dir: Path, *, channel: str) -> tuple[list[dict], dict]:
    """Load checkpoints into record dicts, sorted oldest -> newest.

    channel="leon888" (default): flat catalog list, every status=ok checkpoint.
    channel=<slug>: nested channel catalog, only in_window + status=ok checkpoints.
    """
    with open(catalog_path, encoding="utf-8") as f:
        catalog = json.load(f)

    meta: dict = {}
    if channel == "leon888":
        entries = catalog
        patterns = BOILERPLATE_PATTERNS
    else:
        entries = catalog.get("videos", [])
        patterns = BOILERPLATE_PATTERNS_EXTENDED
        meta = {
            "channel": channel,
            "alias": catalog.get("alias", channel),
            "since": catalog.get("since"),
        }

    records: list[dict] = []
    for entry in entries:
        vid = entry["video_id"]
        if channel != "leon888" and not entry.get("in_window"):
            continue
        ckpt = videos_dir / f"{vid}.json"
        if not ckpt.exists():
            continue
        with open(ckpt, encoding="utf-8") as f:
            payload = json.load(f)
        if payload.get("status") != "ok":
            continue
        video = payload["video"]
        raw_transcript = video.get("raw_transcript") or []
        if not raw_transcript:
            continue

        cleaned = clean_transcript_text(raw_transcript, patterns)
        if channel == "leon888":
            date_str = video.get("upload_date") or entry.get("upload_date_guess") or "00000000"
        else:
            date_str = video.get("upload_date") or entry.get("date") or "00000000"
        date_fmt = _format_date(date_str)

        record = {
            "video_id": vid,
            "title": video.get("title") or entry.get("title") or "",
            "upload_date_sort": str(date_str),
            "upload_date": date_fmt,
            "duration_str": format_duration(video.get("duration") or 0),
            "source": video.get("transcript_source", "unknown"),
            "catalog_index": entry.get("index", 9999),
            # Merged-catalog tab (D-10): "videos" or "streams" (live replay). Only set in
            # --channel mode so the default leon888 output stays byte-identical.
            **({"tab": entry.get("tab") or "videos"} if channel != "leon888" else {}),
            "url": video.get("source_url")
            or entry.get("url")
            or f"https://www.youtube.com/watch?v={vid}",
            "text": cleaned,
        }
        records.append(record)

    # Sort oldest -> newest (reverse catalog_index as secondary key since channel lists newest first)
    records.sort(key=lambda r: (r["upload_date_sort"], -int(r["catalog_index"])))
    return records, meta


def write_batches(records: list[dict], batches_dir: Path, *, channel: str, meta: dict) -> dict:
    if batches_dir.exists():
        for old in batches_dir.glob("batch_*.md"):
            old.unlink()
    batches_dir.mkdir(parents=True, exist_ok=True)

    batches: list[list[dict]] = []
    current_batch: list[dict] = []
    current_chars = 0

    for idx, rec in enumerate(records, start=1):
        rec["chrono_index"] = idx
        section = (
            f"## [{idx}/{len(records)}] {rec['upload_date']} | {rec['video_id']} | {rec['title']}\n"
            f"Duration: {rec['duration_str']} | Transcript source: {rec['source']}\n"
            + (f"Tab: {rec.get('tab', 'videos')}\n" if channel != "leon888" else "")
            + f"URL: https://www.youtube.com/watch?v={rec['video_id']}\n\n"
            f"{rec['text']}\n\n---\n"
        )
        rec["section_md"] = section
        rec["chars"] = len(section)

        if current_batch and (
            current_chars + rec["chars"] > TARGET_BATCH_CHARS
            or len(current_batch) >= MAX_VIDEOS_PER_BATCH
        ):
            batches.append(current_batch)
            current_batch = []
            current_chars = 0

        current_batch.append(rec)
        current_chars += rec["chars"]

    if current_batch:
        batches.append(current_batch)

    if channel == "leon888":
        rel_dir = "data/batches"
        label = "@leon888"
    else:
        rel_dir = f"data/channels/{channel}/batches"
        label = str(meta.get("alias") or channel)

    manifest = {
        "total_videos": len(records),
        "total_batches": len(batches),
        "batches": [],
    }
    if channel != "leon888":
        manifest["channel"] = channel
        manifest["alias"] = meta.get("alias")
        manifest["since"] = meta.get("since")

    for b_idx, b_records in enumerate(batches, start=1):
        fname = f"batch_{b_idx:02d}.md"
        fpath = batches_dir / fname
        header = (
            f"# {label} 逐字稿批次 {b_idx:02d}/{len(batches):02d}\n"
            f"- 影片數：{len(b_records)}\n"
            f"- 時間區間：{b_records[0]['upload_date']} ～ {b_records[-1]['upload_date']}\n\n"
            "---\n\n"
        )
        content = header + "\n".join(r["section_md"] for r in b_records)
        with open(fpath, "w", encoding="utf-8") as f:
            f.write(content)

        manifest["batches"].append(
            {
                "batch_id": f"{b_idx:02d}",
                "file": f"{rel_dir}/{fname}",
                "video_count": len(b_records),
                "chars": len(content),
                "date_range": [b_records[0]["upload_date"], b_records[-1]["upload_date"]],
                "videos": [
                    {
                        "chrono_index": r["chrono_index"],
                        "video_id": r["video_id"],
                        "upload_date": r["upload_date"],
                        "title": r["title"],
                        "source": r["source"],
                        **(
                            {
                                "url": r["url"],
                                "tab": r.get("tab", "videos"),
                            }
                            if channel != "leon888"
                            else {}
                        ),
                    }
                    for r in b_records
                ],
            }
        )

    manifest_path = batches_dir / "manifest.json"
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)

    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Prepare chronological cleaned transcript batches (leon888 default; --channel for six-channel rebuild)."
    )
    parser.add_argument(
        "--channel",
        default="",
        help="channel slug (guo-zherong-alt, haoge-finance-alt, xiaochan-talk-alt, "
        "chen-kunren-alt, zrbros-alt, qubo-dr-k-class-alt). Omit for leon888 legacy behaviour.",
    )
    args = parser.parse_args()

    channel = (args.channel or "").strip()
    if channel == "leon888":
        channel = "leon888"

    if channel and channel != "leon888":
        catalog_path = DATA_DIR / "channels" / channel / "catalog.json"
        videos_dir = DATA_DIR / "channels" / channel / "videos"
        batches_dir = DATA_DIR / "channels" / channel / "batches"
        if not catalog_path.exists():
            print(f"ERROR: catalog not found: {catalog_path}", file=sys.stderr, flush=True)
            sys.exit(1)
    else:
        catalog_path = CATALOG_PATH
        videos_dir = VIDEOS_DIR
        batches_dir = BATCHES_DIR

    records, meta = load_records(catalog_path, videos_dir, channel=channel)
    manifest = write_batches(records, batches_dir, channel=channel, meta=meta)

    print(
        f"Prepared {manifest['total_videos']} videos into {manifest['total_batches']} batches "
        f"at {batches_dir}",
        flush=True,
    )


if __name__ == "__main__":
    main()