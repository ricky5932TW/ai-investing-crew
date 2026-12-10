#!/usr/bin/env python3
"""
Resumable full-channel scraper for @leon888 (獅公傳奇 李永年) built on Skill_Seekers (development).

Uses Skill_Seekers modules (`video_models`, `video_metadata`, `video_transcript`,
`video_segmenter`, `video_scraper`) to:
1. Discover all videos on https://www.youtube.com/@leon888/videos
2. Extract YouTube metadata + Traditional Chinese transcripts:
   - Tier 1a: youtube-transcript-api (with automatic IP-block/429 circuit breaker)
   - Tier 1b: yt-dlp subtitle fallback
   - Tier 2: single-shot yt-dlp audio + .info.json -> ffmpeg 16kHz mono float32 -> CUDA faster-whisper
     with producer-consumer pipeline (2 downloaders -> bounded queue -> 1 GPU worker) and immediate cleanup
3. Checkpoint every video to data/videos/{video_id}.json
4. Build Skill_Seekers raw skill output at output/leon888-raw/ with collision-free Chinese filenames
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

CHANNEL_URL = "https://www.youtube.com/@leon888/videos"
LANGUAGES = ["zh-TW", "zh-Hant", "zh", "zh-Hans"]
WHISPER_PROMPT = (
    "以下是台灣股市分析師李永年（獅公傳奇）的繁體中文台股大盤、"
    "K線、量價結構、外資籌碼、美債殖利率與盤感分析。"
)

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
VIDEOS_DIR = DATA_DIR / "videos"
AUDIO_TMP_DIR = DATA_DIR / "audio_tmp"
SUBS_TMP_DIR = DATA_DIR / "subs_tmp"
CATALOG_PATH = DATA_DIR / "channel_catalog.json"
REPORT_PATH = DATA_DIR / "scrape_report.json"
OUTPUT_RAW_DIR = ROOT_DIR / "output" / "leon888-raw"

_WHISPER_LOCK = threading.Lock()
_WHISPER_MODEL = None
_WHISPER_DEVICE_INFO = None

_CAPTION_LOCK = threading.Lock()
_CONSECUTIVE_CAPTION_BLOCKS = 0
_CAPTION_CIRCUIT_OPEN = False


def parse_date_from_title(title: str) -> str | None:
    """Extract YYYYMMDD date from titles like '2026 / 11 / 24' or '2026/09/16'."""
    m = re.search(r"(20\d{2})\s*/\s*(\d{1,2})\s*/\s*(\d{1,2})", title)
    if m:
        return f"{m.group(1)}{int(m.group(2)):02d}{int(m.group(3)):02d}"
    return None


def discover_catalog(force_refresh: bool = False) -> list[dict]:
    """Discover all videos on the channel via yt-dlp + Skill_Seekers resolve_playlist."""
    if CATALOG_PATH.exists() and not force_refresh:
        with open(CATALOG_PATH, encoding="utf-8") as f:
            data = json.load(f)
            if isinstance(data, list) and data:
                return data

    print(f"[catalog] Discovering all videos from {CHANNEL_URL} ...", flush=True)
    resolved_urls = resolve_playlist(CHANNEL_URL)

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "skip_download": True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(CHANNEL_URL, download=False)

    entries = info.get("entries") or []
    catalog: list[dict] = []
    seen_ids: set[str] = set()

    for idx, entry in enumerate(entries):
        vid = entry.get("id")
        if not vid or vid in seen_ids:
            continue
        seen_ids.add(vid)
        url = entry.get("url") or entry.get("webpage_url") or f"https://www.youtube.com/watch?v={vid}"
        if not url.startswith("http"):
            url = f"https://www.youtube.com/watch?v={vid}"
        title = entry.get("title") or ""
        catalog.append(
            {
                "index": idx + 1,
                "video_id": vid,
                "url": url,
                "title": title,
                "duration": float(entry.get("duration") or 0),
                "view_count": entry.get("view_count"),
                "upload_date_guess": parse_date_from_title(title),
            }
        )

    print(
        f"[catalog] Discovered {len(catalog)} unique videos "
        f"(resolve_playlist returned {len(resolved_urls)} entries).",
        flush=True,
    )
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with open(CATALOG_PATH, "w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2, ensure_ascii=False)
    return catalog


def is_already_ok(video_id: str) -> dict | None:
    """Return existing checkpoint summary if video_id already succeeded with non-empty transcript."""
    ckpt_path = VIDEOS_DIR / f"{video_id}.json"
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


def fetch_subtitles_via_ytdlp(video_id: str, url: str) -> tuple[list[TranscriptSegment], TranscriptSource, bool]:
    """Tier 1b fallback: download subtitles via yt-dlp CLI. Returns (segments, source, was_rate_limited)."""
    sub_dir = SUBS_TMP_DIR / video_id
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


def _get_whisper_model(model_size: str = "small"):
    """Lazily initialize faster-whisper + BatchedInferencePipeline on CUDA, falling back to CPU int8."""
    global _WHISPER_MODEL, _WHISPER_DEVICE_INFO
    if _WHISPER_MODEL is not None:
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


def transcribe_audio_np(audio_np: np.ndarray, model_size: str = "small") -> list[TranscriptSegment]:
    """Transcribe 16kHz float32 audio array using BatchedInferencePipeline with OOM/CPU fallbacks."""
    global _WHISPER_MODEL, _WHISPER_DEVICE_INFO
    with _WHISPER_LOCK:
        (base_model, batched_model), dev_info = _get_whisper_model(model_size)
        seg_list = None
        try:
            raw_segments, _info = batched_model.transcribe(
                audio_np,
                language="zh",
                batch_size=12,
                beam_size=1,
                initial_prompt=WHISPER_PROMPT,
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
                        initial_prompt=WHISPER_PROMPT,
                    )
                    seg_list = list(raw_segments)
                except Exception:
                    raw_segments, _info = base_model.transcribe(
                        audio_np,
                        language="zh",
                        beam_size=1,
                        vad_filter=True,
                        initial_prompt=WHISPER_PROMPT,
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
                raw_segments, _info = b.transcribe(
                    audio_np,
                    language="zh",
                    batch_size=4,
                    beam_size=1,
                    initial_prompt=WHISPER_PROMPT,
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


def download_audio_and_info(entry: dict) -> tuple[Path, dict]:
    """Single-hit yt-dlp download of lightweight audio + .info.json into AUDIO_TMP_DIR."""
    vid = entry["video_id"]
    url = entry["url"]
    AUDIO_TMP_DIR.mkdir(parents=True, exist_ok=True)
    for old in AUDIO_TMP_DIR.glob(f"{vid}.*"):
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
        str(AUDIO_TMP_DIR / "%(id)s.%(ext)s"),
        url,
    ]
    last_err = ""
    for attempt in range(2):
        res = subprocess.run(cmd, check=False, capture_output=True, text=True, timeout=300)
        audio_files = [
            p
            for p in AUDIO_TMP_DIR.glob(f"{vid}.*")
            if p.is_file()
            and not p.name.endswith(".part")
            and not p.name.endswith(".info.json")
            and not p.name.endswith(".ytdl")
        ]
        if audio_files:
            info_path = AUDIO_TMP_DIR / f"{vid}.info.json"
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


def cleanup_audio_tmp(vid: str) -> None:
    """Remove all temporary audio and info.json files for vid."""
    for leftover in AUDIO_TMP_DIR.glob(f"{vid}.*"):
        leftover.unlink(missing_ok=True)


def build_video_info_from_dict(entry: dict, info: dict) -> VideoInfo:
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
    upload_date = info.get("upload_date") or parse_date_from_title(title) or entry.get("upload_date_guess")

    return VideoInfo(
        video_id=vid,
        source_type=VideoSourceType.YOUTUBE,
        source_url=url,
        title=title,
        description=info.get("description") or "",
        duration=float(info.get("duration") or entry.get("duration") or 0),
        upload_date=upload_date,
        language=info.get("language") or "zh-TW",
        channel_name=info.get("channel") or info.get("uploader") or "獅公傳奇 李永年",
        channel_url=info.get("channel_url") or info.get("uploader_url") or "https://www.youtube.com/@leon888",
        view_count=info.get("view_count") if info.get("view_count") is not None else entry.get("view_count"),
        like_count=info.get("like_count"),
        comment_count=info.get("comment_count"),
        tags=info.get("tags") or [],
        categories=info.get("categories") or [],
        thumbnail_url=info.get("thumbnail"),
        chapters=chapters,
    )


def save_checkpoint(entry: dict, video_info: VideoInfo, status: str, error_msg: str | None) -> dict:
    """Persist checkpoint JSON for one video."""
    payload = {
        "status": status,
        "error": error_msg,
        "catalog_index": entry.get("index"),
        "video": video_info.to_dict(),
    }
    VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
    ckpt_path = VIDEOS_DIR / f"{video_info.video_id}.json"
    with open(ckpt_path, "w", encoding="utf-8") as f:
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


def try_caption_endpoints(entry: dict) -> tuple[VideoInfo | None, list[TranscriptSegment], TranscriptSource]:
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
            video_info.upload_date = parse_date_from_title(video_info.title) or entry.get("upload_date_guess")
    except Exception:
        video_info = None

    try:
        segs, src = extract_youtube_transcript(vid, LANGUAGES)
    except Exception as e:
        if "blocking" in str(e).lower() or "ip" in str(e).lower() or "429" in str(e):
            blocked = True

    if not segs:
        segs, src, rl = fetch_subtitles_via_ytdlp(vid, url)
        if rl:
            blocked = True

    with _CAPTION_LOCK:
        if segs:
            _CONSECUTIVE_CAPTION_BLOCKS = 0
        elif blocked or not segs:
            _CONSECUTIVE_CAPTION_BLOCKS += 1
            if _CONSECUTIVE_CAPTION_BLOCKS >= 2 and not _CAPTION_CIRCUIT_OPEN:
                _CAPTION_CIRCUIT_OPEN = True
                print("[circuit-breaker] Caption endpoints rate-limited/blocked; switching remaining videos directly to audio+Whisper.", flush=True)

    return video_info, segs, src


def run_pipeline(
    target_entries: list[dict],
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
        c = is_already_ok(e["video_id"])
        if c:
            cached_count += 1
        else:
            pending.append(e)

    total_target = len(target_entries)
    print(
        f"[scrape] Total={total_target}, Already cached={cached_count}, Pending={len(pending)} "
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
            f"[{idx}/{total_target}] {res['video_id']} | {res['status']} | "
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
            video_info, segs, src = try_caption_endpoints(entry)
            if segs:
                if video_info is None:
                    video_info = build_video_info_from_dict(entry, {})
                video_info.raw_transcript = segs
                video_info.transcript_source = src
                video_info.extracted_at = datetime.now(timezone.utc).isoformat()
                video_info.processing_time_seconds = round(time.time() - t0, 2)
                video_info.transcript_confidence = sum(s.confidence for s in segs) / len(segs)
                video_info.segments = segment_video(video_info, segs, source_config)
                res = save_checkpoint(entry, video_info, "ok", None)
                report_progress(res)
                return

        if skip_whisper:
            vinfo = video_info or build_video_info_from_dict(entry, {})
            vinfo.processing_time_seconds = round(time.time() - t0, 2)
            res = save_checkpoint(entry, vinfo, "failed", "Captions unavailable and --skip-whisper set")
            report_progress(res)
            return

        # Single-hit yt-dlp audio + .info.json download
        try:
            audio_path, info_data = download_audio_and_info(entry)
            vinfo = video_info or build_video_info_from_dict(entry, info_data)
            audio_np = decode_audio_ffmpeg(str(audio_path))
            cleanup_audio_tmp(vid)
            audio_queue.put((entry, vinfo, audio_np, t0, None))
        except Exception as err:
            cleanup_audio_tmp(vid)
            vinfo = video_info or build_video_info_from_dict(entry, {})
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
                    res = save_checkpoint(entry, vinfo, "failed", dl_err or "Empty decoded audio")
                    report_progress(res)
                else:
                    segs = transcribe_audio_np(audio_np, model_size=whisper_model)
                    vinfo.raw_transcript = segs
                    vinfo.transcript_source = TranscriptSource.WHISPER if segs else TranscriptSource.NONE
                    vinfo.whisper_model = whisper_model
                    vinfo.extracted_at = datetime.now(timezone.utc).isoformat()
                    vinfo.processing_time_seconds = round(time.time() - t0, 2)
                    if segs:
                        vinfo.transcript_confidence = sum(s.confidence for s in segs) / len(segs)
                        vinfo.segments = segment_video(vinfo, segs, source_config)
                        res = save_checkpoint(entry, vinfo, "ok", None)
                    else:
                        res = save_checkpoint(entry, vinfo, "failed", "Whisper produced 0 segments")
                    report_progress(res)
            except Exception as err:
                vinfo.processing_time_seconds = round(time.time() - t0, 2)
                res = save_checkpoint(entry, vinfo, "failed", f"whisper_error: {err}")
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


def build_raw_skill_output(catalog: list[dict]) -> dict:
    """Assemble Skill_Seekers raw skill output at output/leon888-raw/ with collision-free filenames."""
    OUTPUT_RAW_DIR.mkdir(parents=True, exist_ok=True)
    refs_dir = OUTPUT_RAW_DIR / "references"
    video_data_dir = OUTPUT_RAW_DIR / "video_data"
    refs_dir.mkdir(parents=True, exist_ok=True)
    video_data_dir.mkdir(parents=True, exist_ok=True)

    videos: list[VideoInfo] = []
    source_counts: dict[str, int] = {}
    failed: list[dict] = []

    for entry in catalog:
        vid = entry["video_id"]
        ckpt_path = VIDEOS_DIR / f"{vid}.json"
        if not ckpt_path.exists():
            failed.append({"video_id": vid, "title": entry.get("title", ""), "error": "missing checkpoint"})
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
            continue

        videos.append(vinfo)
        src = vinfo.transcript_source.value
        source_counts[src] = source_counts.get(src, 0) + 1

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
            "name": "leon888-raw",
            "output_dir": str(OUTPUT_RAW_DIR),
            "description": "獅公傳奇 李永年 (@leon888) 全頻道原始逐字稿與中繼資料（由 Skill_Seekers development 抓取）",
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
    extracted_path = OUTPUT_RAW_DIR.parent / "leon888-raw_video_extracted.json"
    with open(extracted_path, "w", encoding="utf-8") as f:
        json.dump(result.to_dict(), f, indent=2, ensure_ascii=False)

    hours = int(total_duration // 3600)
    mins = int((total_duration % 3600) // 60)
    lines = [
        "# leon888-raw",
        "",
        f"獅公傳奇 李永年 ([YouTube @leon888]({CHANNEL_URL})) 全頻道原始影片逐字稿資料庫。",
        "",
        "## Overview",
        "",
        f"- **成功抓取影片數：** {len(videos)} / {len(catalog)}",
        f"- **總片長：** {hours} 小時 {mins} 分鐘（{total_duration:.0f} 秒）",
        f"- **總時間分段數：** {total_segments}",
        f"- **字幕來源分布：** {json.dumps(source_counts, ensure_ascii=False)}",
        "",
        "## Video References",
        "",
    ]
    for v, fname in ref_links:
        d = v.upload_date or "未知日期"
        lines.append(
            f"- `{d}` | [{v.title}](references/{fname}) (`{v.transcript_source.value}`, {len(v.raw_transcript)} 句)"
        )

    with open(OUTPUT_RAW_DIR / "SKILL.md", "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "channel_url": CHANNEL_URL,
        "total_catalog": len(catalog),
        "succeeded": len(videos),
        "failed_count": len(failed),
        "source_breakdown": source_counts,
        "total_duration_seconds": round(total_duration, 1),
        "total_segments": total_segments,
        "failed": failed,
    }
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Scrape all @leon888 videos via Skill_Seekers.")
    parser.add_argument("--limit", type=int, default=0, help="Process only first N videos (0 = all)")
    parser.add_argument("--only-id", default="", help="Process only one specific video_id (for testing)")
    parser.add_argument("--dl-workers", type=int, default=2, help="Concurrent audio download threads")
    parser.add_argument("--whisper-only", action="store_true", help="Skip caption APIs and go straight to audio+Whisper")
    parser.add_argument("--skip-whisper", action="store_true", help="Skip Whisper fallback")
    parser.add_argument("--whisper-model", default="small", help="faster-whisper model size (small/base/tiny)")
    parser.add_argument("--refresh-catalog", action="store_true", help="Force refresh channel catalog")
    parser.add_argument("--build-only", action="store_true", help="Only rebuild output/leon888-raw from checkpoints")
    args = parser.parse_args()

    catalog = discover_catalog(force_refresh=args.refresh_catalog)
    if args.only_id:
        target_entries = [e for e in catalog if e["video_id"] == args.only_id]
        if not target_entries:
            raise SystemExit(f"video_id not found in catalog: {args.only_id}")
    elif args.limit > 0:
        target_entries = catalog[: args.limit]
    else:
        target_entries = catalog

    source_config = VideoSourceConfig(
        channel=CHANNEL_URL,
        name="leon888-raw",
        languages=LANGUAGES,
        whisper_model=args.whisper_model,
        time_window_seconds=180.0,
    )

    if not args.build_only:
        run_pipeline(
            target_entries,
            source_config,
            whisper_only=args.whisper_only,
            skip_whisper=args.skip_whisper,
            whisper_model=args.whisper_model,
            dl_workers=args.dl_workers,
        )

    # Always build raw output from full catalog when running full or build-only; for --only-id skip full rebuild
    if not args.only_id:
        report = build_raw_skill_output(target_entries)
        print("\n=== SCRAPE SUMMARY ===", flush=True)
        print(json.dumps(report, indent=2, ensure_ascii=False), flush=True)
    else:
        vid = target_entries[0]["video_id"]
        with open(VIDEOS_DIR / f"{vid}.json", encoding="utf-8") as f:
            d = json.load(f)
        segs = d["video"].get("raw_transcript", [])
        sample = " ".join(s["text"] for s in segs[:8])
        print(
            f"BENCHMARK {vid}: status={d['status']} src={d['video']['transcript_source']} "
            f"elapsed={d['video']['processing_time_seconds']}s segs={len(segs)} "
            f"sample={sample[:200]}",
            flush=True,
        )


if __name__ == "__main__":
    main()
