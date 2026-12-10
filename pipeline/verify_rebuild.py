#!/usr/bin/env python3
"""
Acceptance checks for the six Phase-2 finance channel rebuild (plan 261206-vds).

Two modes:

`--mode data` (scrape acceptance): per channel validates catalog.json (including the
`--sources` discovery record and the per-record `tab` field), per-video checkpoints,
report.json consistency (source_breakdown **and** the by_tab per-tab totals) and the raw
Skill_Seekers output.

`--mode skills` (distill acceptance): per skill slug validates SKILL.md frontmatter,
the four reference files, quote traceability (video_id + mm:ss + watch URL), labels,
disclaimers, alias-name isolation, hub coverage, zip freshness and that the leon888
artifacts were left untouched.

Exit codes:
    0 = all checks passed
    1 = at least one check failed
    2 = usage error (unknown --channel / unknown --mode)
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
CHANNELS_DIR = DATA_DIR / "channels"
OUTPUT_DIR = ROOT_DIR / "output"

SLUGS = [
    "guo-zherong-alt",
    "haoge-finance-alt",
    "xiaochan-talk-alt",
    "chen-kunren-alt",
    "zrbros-alt",
    "qubo-dr-k-class-alt",
]

ALIASES = {
    "guo-zherong-alt": "郭折融分析師-摩爾證券投顧",
    "haoge-finance-alt": "郝哥的財經晧角",
    "xiaochan-talk-alt": "小Chan說",
    "chen-kunren-alt": "陳鯤仁分析師-摩爾證券投顧",
    "zrbros-alt": "財鼠兄弟 ZRBros",
    "qubo-dr-k-class-alt": "曲搏科技教室 Dr. K Class",
}

# Real identities that must never leak into the alias-facing files (T-vds-04).
REAL_IDENTITY_MARKERS = [
    "郭哲榮",
    "游庭皓",
    "小Lin说",
    "小林說",
    "陳昆仁",
    "柴鼠兄弟",
    "曲博科技教室",
    "Dr. J Class",
    "Dr. J",
    "@s178",
    "UC0lbAQVpenvfA2QqzsRtL_g",
    "@xiao_lin_shuo",
    "@daren888",
    "@zrbro",
    "Ansforce",
    "UChfl3auNxAxOR3wy8a8ysQQ",
]

# Real source URLs that 04-sources-limits.md must contain (one marker per slug).
REAL_SOURCE_MARKERS = {
    "guo-zherong-alt": ["@s178", "UChfl3auNxAxOR3wy8a8ysQQ"],
    "haoge-finance-alt": ["UC0lbAQVpenvfA2QqzsRtL_g", "UC0lbAQVpenvfA2QqzsRtLg"],
    "xiaochan-talk-alt": ["@xiao_lin_shuo"],
    "chen-kunren-alt": ["@daren888"],
    "zrbros-alt": ["@zrbro"],
    "qubo-dr-k-class-alt": ["c/Ansforce", "Ansforce"],
}

ALLOWED_TRANSCRIPT_SOURCES = {
    "youtube_manual",
    "youtube_auto_generated",
    "subtitle_file",
    "whisper",
}

REQUIRED_REFERENCES = [
    "01-core-knowledge.md",
    "02-stance-and-voice.md",
    "03-quotes-aphorisms.md",
    "04-sources-limits.md",
]

LEON888_PATHS = [
    "output/leon888-pangan",
    "output/leon888-raw",
    "data/channel_catalog.json",
    "data/scrape_report.json",
]

HUB_SLUG = "finance-compass-hub"
ZIP_TARGETS = [*SLUGS, HUB_SLUG]

QUOTE_LABELS = ("quote", "paraphrase", "marketing-slogan")
VIDEO_ID_RE = re.compile(r"\b[A-Za-z0-9_-]{11}\b")
MMSS_RE = re.compile(r"\b\d{1,2}:\d{2}\b")
RATIO_RE = re.compile(r"\d+(?:\.\d+)?\s*%")


class Checker:
    """Collects pass/fail findings and renders the report."""

    def __init__(self) -> None:
        self.failures: list[str] = []
        self.warnings: list[str] = []
        self.passes: list[str] = []

    def check(self, ok: bool, message: str, failure: str | None = None) -> bool:
        if ok:
            self.passes.append(message)
        else:
            self.failures.append(failure or message)
        return ok

    def warn(self, message: str) -> None:
        self.warnings.append(message)

    @property
    def ok(self) -> bool:
        return not self.failures


def _read_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_catalog(path: Path) -> dict | None:
    """Load a channel catalog, tolerating both the dict and the legacy list shape."""
    try:
        data = _read_json(path)
    except Exception:
        return None
    if isinstance(data, dict):
        videos = data.get("videos")
        if not isinstance(videos, list):
            return None
        return data
    if isinstance(data, list) and data:
        return {"videos": data, "total_videos": len(data)}
    return None


def parse_mmss(value: str) -> int:
    parts = value.split(":")
    if len(parts) == 2:
        return int(parts[0]) * 60 + int(parts[1])
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    return 0


# =============================================================================
# --mode data
# =============================================================================


def verify_channel_data(slug: str, c: Checker, strict_coverage: bool) -> dict:
    base = CHANNELS_DIR / slug
    catalog_path = base / "catalog.json"
    report_path = base / "report.json"
    stats = {
        "slug": slug,
        "catalog": False,
        "in_window": 0,
        "pending": 0,
        "ok": 0,
        "failed": 0,
        "whisper": 0,
        "whisper_ratio": None,
    }

    if not c.check(
        catalog_path.exists(),
        f"{slug}: catalog.json present",
        f"{slug}: catalog.json missing",
    ):
        return stats
    catalog = load_catalog(catalog_path)
    if not c.check(
        catalog is not None,
        f"{slug}: catalog.json parses and carries video records",
        f"{slug}: catalog.json unreadable (json parse failed or no video records)",
    ):
        return stats
    stats["catalog"] = True

    videos = catalog["videos"]
    in_window = [v for v in videos if v.get("in_window")]
    stats["in_window"] = len(in_window)
    c.check(
        all("in_window" in v for v in videos),
        f"{slug}: every catalog record carries in_window",
        f"{slug}: catalog record missing in_window field",
    )
    catalog_sources = catalog.get("sources")
    c.check(
        isinstance(catalog_sources, list) and bool(catalog_sources),
        f"{slug}: catalog records requested sources {catalog_sources}",
        f"{slug}: catalog.json lacks a non-empty 'sources' list (D-07)",
    )
    tab_values = {v.get("tab") for v in videos}
    c.check(
        None not in tab_values and tab_values <= {"videos", "streams"},
        f"{slug}: every catalog record carries a valid tab ({sorted(tab_values)})",
        f"{slug}: catalog record missing/invalid 'tab' field (found {sorted(str(t) for t in tab_values)}; "
        "expected videos|streams)",
    )
    if catalog.get("in_window_count") is not None:
        c.check(
            int(catalog["in_window_count"]) == len(in_window),
            f"{slug}: in_window_count matches records",
            f"{slug}: in_window_count={catalog['in_window_count']} but {len(in_window)} records have in_window=true",
        )
    stop_reason = catalog.get("early_stop_reason")
    if isinstance(stop_reason, str) and "probe-budget" in stop_reason:
        c.warn(
            f"{slug}: date resolution exhausted its probe budget ({stop_reason}); "
            "the in-window list may be incomplete — re-run with --no-early-stop"
        )

    pending = 0
    ok_count = 0
    failed_count = 0
    whisper_count = 0
    for entry in in_window:
        vid = entry.get("video_id")
        ckpt_path = base / "videos" / f"{vid}.json"
        if not ckpt_path.exists():
            pending += 1
            continue
        try:
            data = _read_json(ckpt_path)
        except Exception:
            c.check(False, "", f"{slug}: checkpoint for {vid} is not valid JSON")
            continue
        status = data.get("status")
        if status == "ok":
            video = data.get("video") or {}
            transcript = video.get("raw_transcript") or []
            source = video.get("transcript_source")
            if not c.check(
                bool(transcript),
                f"{slug}: checkpoint {vid} has a non-empty raw_transcript",
                f"{slug}: checkpoint {vid} status=ok but raw_transcript is empty",
            ):
                continue
            if not c.check(
                source in ALLOWED_TRANSCRIPT_SOURCES,
                f"{slug}: checkpoint {vid} transcript_source={source}",
                f"{slug}: checkpoint {vid} transcript_source={source!r} not in "
                f"{sorted(ALLOWED_TRANSCRIPT_SOURCES)}",
            ):
                continue
            ok_count += 1
            if source == "whisper":
                whisper_count += 1
        elif status == "failed":
            failed_count += 1
            c.check(
                bool(data.get("error")),
                f"{slug}: checkpoint {vid} failure is named ({data.get('error')})",
                f"{slug}: checkpoint {vid} status=failed without a named error",
            )
        else:
            c.check(
                False,
                f"{slug}: checkpoint {vid} status={status!r}",
                f"{slug}: checkpoint {vid} has status={status!r} (expected ok|failed)",
            )

    stats["pending"] = pending
    stats["ok"] = ok_count
    stats["failed"] = failed_count
    stats["whisper"] = whisper_count

    if not c.check(
        report_path.exists(),
        f"{slug}: report.json present",
        f"{slug}: report.json missing",
    ):
        return stats
    try:
        report = _read_json(report_path)
    except Exception:
        c.check(False, f"{slug}: report.json is valid JSON", f"{slug}: report.json unreadable")
        return stats

    breakdown = report.get("source_breakdown")
    succeeded = report.get("succeeded")
    if not c.check(
        isinstance(breakdown, dict) and isinstance(succeeded, int),
        f"{slug}: report.json carries source_breakdown + succeeded",
        f"{slug}: report.json lacks source_breakdown/succeeded",
    ):
        return stats
    breakdown_sum = sum(int(v) for v in breakdown.values())
    c.check(
        breakdown_sum == succeeded,
        f"{slug}: source_breakdown sums to succeeded ({breakdown_sum})",
        f"{slug}: source_breakdown sums to {breakdown_sum} but report succeeded={succeeded}",
    )
    if succeeded:
        ratio = float(report.get("whisper_ratio", 0.0))
        stats["whisper_ratio"] = ratio
        print(
            f"    whisper ratio: {breakdown.get('whisper', 0)}/{succeeded} = {ratio * 100:.1f}%",
            flush=True,
        )
    c.check(
        ok_count == succeeded,
        f"{slug}: checkpoints agree with report ({ok_count} ok)",
        f"{slug}: report says succeeded={succeeded} but {ok_count} ok checkpoints found",
    )

    # by_tab (D-10): per-tab totals must match the checkpoints on disk and sum to the
    # channel-level in_window / succeeded / whisper numbers. Reports written before the
    # streams feature are tolerated (warned) only when the channel truly has no streams
    # entries (streams tab skipped) — a single-tab corpus whose by_tab is trivially videos.
    if in_window:
        by_tab = report.get("by_tab")
        tab_counts = catalog.get("tab_counts") or {}
        no_streams_entries = not (tab_counts.get("streams", {}).get("total", 0))
        if not (isinstance(by_tab, dict) and bool(by_tab)):
            if catalog.get("streams_skipped") and no_streams_entries:
                c.warn(
                    f"{slug}: report.json predates by_tab and the channel has no streams tab "
                    "(streams skipped) — single-tab corpus, by_tab check skipped"
                )
            else:
                c.check(
                    False,
                    "",
                    f"{slug}: report.json lacks a non-empty 'by_tab' object (D-10)",
                )
            by_tab = None
        if by_tab:
            computed: dict[str, dict[str, int]] = {}
            for entry in in_window:
                tab = entry.get("tab") or "videos"
                bucket = computed.setdefault(
                    tab, {"total": 0, "succeeded": 0, "failed": 0, "pending": 0, "whisper": 0}
                )
                bucket["total"] += 1
                ckpt_path = base / "videos" / f"{entry.get('video_id')}.json"
                if not ckpt_path.exists():
                    bucket["pending"] += 1
                    continue
                try:
                    data = _read_json(ckpt_path)
                except Exception:
                    bucket["pending"] += 1
                    continue
                status = data.get("status")
                if status == "ok":
                    bucket["succeeded"] += 1
                    if (data.get("video") or {}).get("transcript_source") == "whisper":
                        bucket["whisper"] += 1
                elif status == "failed":
                    bucket["failed"] += 1
            for tab, bucket in sorted(computed.items()):
                rep = by_tab.get(tab)
                if not c.check(isinstance(rep, dict), "", f"{slug}: report by_tab lacks the '{tab}' entry"):
                    continue
                for key in ("total", "succeeded", "failed", "pending", "whisper"):
                    c.check(
                        int(rep.get(key, -1)) == bucket[key],
                        f"{slug}: by_tab[{tab}].{key}={rep.get(key)} matches checkpoints",
                        f"{slug}: report by_tab[{tab}].{key}={rep.get(key)} but checkpoints say {bucket[key]}",
                    )
            by_tab_total_sum = sum(int(v.get("total", 0)) for v in by_tab.values() if isinstance(v, dict))
            c.check(
                by_tab_total_sum == len(in_window),
                f"{slug}: by_tab totals sum to in_window ({len(in_window)})",
                f"{slug}: by_tab totals sum to {by_tab_total_sum} but in_window={len(in_window)}",
            )
            by_tab_succeeded_sum = sum(
                int(v.get("succeeded", 0)) for v in by_tab.values() if isinstance(v, dict)
            )
            c.check(
                by_tab_succeeded_sum == succeeded,
                f"{slug}: by_tab succeeded sums to report succeeded ({succeeded})",
                f"{slug}: by_tab succeeded sums to {by_tab_succeeded_sum} but report succeeded={succeeded}",
            )
            by_tab_whisper_sum = sum(
                int(v.get("whisper", 0)) for v in by_tab.values() if isinstance(v, dict)
            )
            c.check(
                by_tab_whisper_sum == breakdown.get("whisper", 0),
                f"{slug}: by_tab whisper sums to source_breakdown.whisper ({breakdown.get('whisper', 0)})",
                f"{slug}: by_tab whisper sums to {by_tab_whisper_sum} "
                f"but source_breakdown.whisper={breakdown.get('whisper', 0)}",
            )

    # Coverage: missing checkpoints are only fatal when the channel was fully scraped.
    if pending:
        complete = bool(report.get("complete", False))
        if strict_coverage or complete:
            c.check(
                False,
                f"{slug}: all in-window videos have checkpoints",
                f"{slug}: {pending} in-window video(s) have no checkpoint "
                f"(report complete={complete}, strict_coverage={strict_coverage})",
            )
        else:
            c.warn(
                f"{slug}: {pending} in-window video(s) not yet scraped (report complete=false) — "
                "run Task 2 full scrape, then re-check with --require-complete"
            )

    raw_dir = OUTPUT_DIR / f"{slug}-raw"
    if ok_count:
        c.check(
            (raw_dir / "SKILL.md").exists(),
            f"{slug}: raw SKILL.md present",
            f"{slug}: raw output {raw_dir / 'SKILL.md'} missing",
        )
        ref_files = list((raw_dir / "references").glob("video_*.md")) if (raw_dir / "references").exists() else []
        c.check(
            bool(ref_files),
            f"{slug}: raw output has {len(ref_files)} reference file(s)",
            f"{slug}: raw output has no reference file under {raw_dir / 'references'}",
        )
        for entry in in_window:
            ckpt_path = base / "videos" / f"{entry.get('video_id')}.json"
            if not ckpt_path.exists():
                continue
            try:
                data = _read_json(ckpt_path)
            except Exception:
                continue
            if data.get("status") != "ok":
                continue
            video = data.get("video") or {}
            ref_name = f"video_{video.get('upload_date') or 'nodate'}_{entry.get('video_id')}.md"
            c.check(
                (raw_dir / "references" / ref_name).exists(),
                f"{slug}: raw reference {ref_name} present",
                f"{slug}: raw reference {ref_name} missing for {entry.get('video_id')}",
            )
    elif not in_window:
        c.warn(f"{slug}: no in-window videos (corpus-under-3-months rule applies; nothing to scrape)")
    return stats


# =============================================================================
# --mode skills
# =============================================================================

CHAPTER_CANDIDATES = [
    "核心知識方法論",
    "立場與敘事風格",
    "語錄/金句",
    "語錄",
    "來源、限制與免責",
    "來源、限制",
]

ALIAS_SHORT = {
    "guo-zherong-alt": "郭折融",
    "haoge-finance-alt": "郝哥",
    "xiaochan-talk-alt": "小Chan說",
    "chen-kunren-alt": "陳鯤仁",
    "zrbros-alt": "財鼠兄弟",
    "qubo-dr-k-class-alt": "曲搏",
}


def _frontmatter(text: str) -> str:
    m = re.match(r"\A---\s*\n(.*?)\n---", text, re.DOTALL)
    return m.group(1) if m else ""


def _quote_rows(text: str) -> list[str]:
    """Markdown table rows whose label cell starts with 'quote'."""
    rows: list[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped.startswith("|"):
            continue
        cells = [c.strip().strip("`").strip() for c in stripped.strip("|").split("|")]
        if not cells:
            continue
        label = cells[0].lower()
        if label.startswith("quote"):
            rows.append(stripped)
    return rows


def verify_skill(slug: str, c: Checker) -> None:
    skill_dir = OUTPUT_DIR / slug
    skill_md_path = skill_dir / "SKILL.md"
    if not c.check(
        skill_md_path.exists(),
        f"{slug}: SKILL.md present",
        f"{slug}: {skill_md_path} missing",
    ):
        return
    text = skill_md_path.read_text(encoding="utf-8")
    fm = _frontmatter(text)
    c.check(
        re.search(rf"^name:\s*{re.escape(slug)}\s*$", fm, re.MULTILINE) is not None,
        f"{slug}: SKILL.md frontmatter name matches",
        f"{slug}: SKILL.md frontmatter lacks 'name: {slug}'",
    )
    matched = [h for h in CHAPTER_CANDIDATES if h in text]
    c.check(
        len(matched) >= 4,
        f"{slug}: SKILL.md covers {len(matched)}/4 chapters ({', '.join(matched)})",
        f"{slug}: SKILL.md has only {len(matched)}/4 expected chapter headings "
        f"({', '.join(matched)}; expected e.g. {CHAPTER_CANDIDATES[:4]})",
    )

    refs_dir = skill_dir / "references"
    for ref in REQUIRED_REFERENCES:
        c.check(
            (refs_dir / ref).exists(),
            f"{slug}: references/{ref} present",
            f"{slug}: references/{ref} missing",
        )

    q_path = refs_dir / "03-quotes-aphorisms.md"
    if q_path.exists():
        q_text = q_path.read_text(encoding="utf-8")
        for label in QUOTE_LABELS:
            c.check(
                label in q_text,
                f"{slug}: 03 uses the '{label}' label",
                f"{slug}: 03-quotes-aphorisms.md never uses the '{label}' label",
            )
        rows = _quote_rows(q_text)
        for row in rows:
            has_id = bool(VIDEO_ID_RE.search(row))
            has_time = bool(MMSS_RE.search(row))
            has_url = "watch?v=" in row
            c.check(
                has_id and has_time and has_url,
                f"{slug}: quote row traceable (video_id + mm:ss + watch URL)",
                f"{slug}: quote row not traceable (video_id={has_id}, mm:ss={has_time}, watch URL={has_url}) "
                f"-> {row[:120]}",
            )
        if rows:
            traceable = sum(
                1
                for row in rows
                if bool(VIDEO_ID_RE.search(row)) and bool(MMSS_RE.search(row)) and "watch?v=" in row
            )
            c.warn(f"{slug}: {traceable}/{len(rows)} quote row(s) traceable (video_id + mm:ss + watch URL)")

    s_path = refs_dir / "04-sources-limits.md"
    if s_path.exists():
        s_text = s_path.read_text(encoding="utf-8")
        c.check("投資建議" in s_text, f"{slug}: 04 carries the 投資建議 disclaimer", f"{slug}: 04 missing 非投資建議 statement (投資建議)")
        c.check("利益衝突" in s_text, f"{slug}: 04 carries the 利益衝突 disclosure", f"{slug}: 04 missing 利益衝突 disclosure")
        c.check(
            ("時間背景" in s_text) or ("時間" in s_text and "近三個月" in s_text),
            f"{slug}: 04 carries the corpus time window",
            f"{slug}: 04 missing 時間背景 (or 時間 + 近三個月)",
        )
        c.check("可信度" in s_text, f"{slug}: 04 carries the 可信度 limits", f"{slug}: 04 missing 可信度 limits")
        markers = REAL_SOURCE_MARKERS[slug]
        c.check(
            "youtube.com" in s_text and any(m in s_text for m in markers),
            f"{slug}: 04 cites the real channel URL",
            f"{slug}: 04 must cite the real channel URL (youtube.com + one of {markers})",
        )
        c.check(
            "whisper" in s_text.lower(),
            f"{slug}: 04 explains whisper usage / ASR risk",
            f"{slug}: 04 must explain whisper usage / ASR risk",
        )

    for fname in ("SKILL.md", "references/01-core-knowledge.md", "references/02-stance-and-voice.md", "references/03-quotes-aphorisms.md"):
        p = skill_dir / fname
        if not p.exists():
            continue
        body = p.read_text(encoding="utf-8")
        leaked = [m for m in REAL_IDENTITY_MARKERS if m in body]
        c.check(
            not leaked,
            f"{slug}: {fname} uses aliases only",
            f"{slug}: real identity leaked into {fname}: {leaked}",
        )


def verify_hub(c: Checker) -> None:
    hub_dir = OUTPUT_DIR / HUB_SLUG
    skill_md_path = hub_dir / "SKILL.md"
    if not c.check(skill_md_path.exists(), "hub: SKILL.md present", f"hub: {skill_md_path} missing"):
        return
    fm = _frontmatter(skill_md_path.read_text(encoding="utf-8"))
    c.check(
        re.search(rf"^name:\s*{HUB_SLUG}\s*$", fm, re.MULTILINE) is not None,
        f"hub: SKILL.md frontmatter name matches",
        f"hub: SKILL.md frontmatter lacks 'name: {HUB_SLUG}'",
    )

    matrix_path = hub_dir / "references" / "01-comparison-matrix.md"
    if matrix_path.exists():
        matrix = matrix_path.read_text(encoding="utf-8")
        missing = [s for s, short in ALIAS_SHORT.items() if short not in matrix]
        c.check(
            not missing,
            f"hub: comparison matrix covers all six aliases",
            f"hub: 01-comparison-matrix.md is missing aliases: {missing}",
        )
    else:
        c.check(False, "", "hub: references/01-comparison-matrix.md missing")

    register_path = hub_dir / "references" / "02-source-register.md"
    if register_path.exists():
        register = register_path.read_text(encoding="utf-8")
        c.check(
            "逐字稿" in register,
            "hub: 02-source-register.md states 逐字稿 provenance",
            "hub: 02-source-register.md must state 逐字稿 provenance",
        )
        for slug in SLUGS:
            has_alias = ALIAS_SHORT[slug] in register or ALIASES[slug] in register or slug in register
            has_ratio = bool(RATIO_RE.search(register))
            c.check(
                has_alias,
                f"hub: 02-source-register.md covers {slug}",
                f"hub: 02-source-register.md lacks an entry for {slug}",
            )
            if not has_ratio:
                c.check(False, "hub: 02-source-register.md shows whisper ratios", "hub: 02-source-register.md has no whisper ratio percentage")
    else:
        c.check(False, "", "hub: references/02-source-register.md missing")

    for fname in ("SKILL.md", "references/01-comparison-matrix.md", "references/02-source-register.md", "references/03-misuse-warnings.md"):
        p = hub_dir / fname
        if not p.exists():
            continue
        body = p.read_text(encoding="utf-8")
        leaked = [m for m in REAL_IDENTITY_MARKERS if m in body]
        c.check(not leaked, "", f"hub: real identity leaked into {fname}: {leaked}")


def verify_zips(c: Checker) -> None:
    for target in ZIP_TARGETS:
        zip_path = OUTPUT_DIR / f"{target}.zip"
        skill_md = OUTPUT_DIR / target / "SKILL.md"
        if not c.check(zip_path.exists(), f"zip present: {zip_path.name}", f"zip missing: {zip_path.name}"):
            continue
        if not skill_md.exists():
            c.check(False, f"zip {zip_path.name} has a matching SKILL.md", f"zip {zip_path.name} has no matching {skill_md}")
            continue
        zip_mtime = datetime.fromtimestamp(zip_path.stat().st_mtime)
        skill_mtime = datetime.fromtimestamp(skill_md.stat().st_mtime)
        c.check(
            zip_mtime >= skill_mtime,
            f"zip {zip_path.name} is newer than its SKILL.md",
            f"zip {zip_path.name} is older than {skill_md} (repack required)",
        )


def verify_leon888_untouched(c: Checker) -> None:
    cmd = ["git", "diff", "--quiet", "HEAD", "--", *LEON888_PATHS]
    proc = subprocess.run(cmd, cwd=ROOT_DIR, capture_output=True, text=True)
    if proc.returncode == 0:
        c.passes.append("leon888 artifacts untouched (git diff --quiet)")
        return
    if proc.returncode == 128 and "not a git repository" in (proc.stderr or "").lower():
        c.warn("not a git repository — leon888 unchanged check skipped")
        return
    c.check(False, "", f"leon888 artifacts modified vs HEAD: {' '.join(LEON888_PATHS)}")


# =============================================================================
# main
# =============================================================================


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Rebuild acceptance checks for the six Phase-2 finance channel skills.",
        epilog="exit codes: 0 = pass, 1 = check failed, 2 = usage error",
    )
    parser.add_argument("--mode", choices=["data", "skills"], default="data", help="check set to run")
    parser.add_argument(
        "--channel",
        default="all",
        help=f"channel slug or 'all' (default: all). slugs: {', '.join(SLUGS)}",
    )
    parser.add_argument(
        "--require-complete",
        action="store_true",
        help="data mode: treat in-window videos without checkpoints as failures (full-scrape gate)",
    )
    args = parser.parse_args()

    if args.channel == "all":
        slugs = list(SLUGS)
    elif args.channel in SLUGS:
        slugs = [args.channel]
    else:
        print(f"unknown --channel {args.channel!r}. valid: all, {', '.join(SLUGS)}", file=sys.stderr)
        raise SystemExit(2)

    c = Checker()
    print(f"=== verify_rebuild (mode={args.mode}, channel={args.channel}) ===\n", flush=True)

    if args.mode == "data":
        summary: list[dict] = []
        for slug in slugs:
            print(f"[data] {slug}", flush=True)
            summary.append(verify_channel_data(slug, c, args.require_complete))
        print("\n  " + "-" * 96, flush=True)
        print(f"  {'channel':<22}{'in_win':>7}{'ok':>6}{'failed':>8}{'pend':>6}{'whisper':>9}{'ratio':>8}", flush=True)
        for s in summary:
            ratio = f"{s['whisper_ratio'] * 100:.1f}%" if s["whisper_ratio"] is not None else "-"
            print(
                f"  {s['slug']:<22}{s['in_window']:>7}{s['ok']:>6}{s['failed']:>8}"
                f"{s['pending']:>6}{s['whisper']:>9}{ratio:>8}",
                flush=True,
            )
    else:
        for slug in slugs:
            print(f"[skills] {slug}", flush=True)
            verify_skill(slug, c)
        print(f"[skills] {HUB_SLUG} (hub)", flush=True)
        verify_hub(c)
        print("[skills] packaging", flush=True)
        verify_zips(c)
        print("[skills] leon888 isolation", flush=True)
        verify_leon888_untouched(c)

    print("\n=== RESULT ===", flush=True)
    for msg in c.passes:
        print(f"  PASS  {msg}", flush=True)
    for msg in c.warnings:
        print(f"  WARN  {msg}", flush=True)
    for msg in c.failures:
        print(f"  FAIL  {msg}", flush=True)
    print(
        f"\n  checks passed={len(c.passes)} warnings={len(c.warnings)} failures={len(c.failures)}",
        flush=True,
    )
    if c.failures:
        print("  VERIFY FAILED", flush=True)
        raise SystemExit(1)
    print("  VERIFY PASSED", flush=True)
    raise SystemExit(0)


if __name__ == "__main__":
    main()