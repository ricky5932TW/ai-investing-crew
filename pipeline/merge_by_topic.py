#!/usr/bin/env python3
"""
Merge all batch 盤感 extraction reports (data/extractions/batch_*_pangan.md)
into 6 topic files (data/merged_topics/01..06.md) and the full 208-video index
(output/leon888-pangan/references/07-video-index.md).
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
EXTRACTIONS_DIR = ROOT_DIR / "data" / "extractions"
MERGED_DIR = ROOT_DIR / "data" / "merged_topics"
OUT_REFS_DIR = ROOT_DIR / "output" / "leon888-pangan" / "references"

TOPIC_HEADINGS = [
    ("01", "### 1. 價量結構、K線型態與位階訊號"),
    ("02", "### 2. 籌碼面、外資/法人動向與資金輪動"),
    ("03", "### 3. 總經指標與跨市場聯動（美債、美日韓股、匯率、新聞反應）"),
    ("04", "### 4. 主力心理、洗盤 vs 出貨與市場情緒逆向訊號"),
    ("05", "### 5. 進出紀律、等待哲學與條件式劇本推演（If-Then）"),
    ("06", "### 6. 盤感怎麼養成（看盤習慣、驗證/認錯機制、經驗轉化為直覺的方式）"),
]


def parse_extraction_file(path: Path) -> tuple[list[str], dict[str, str]]:
    """Return (index_rows, {topic_key: body_text})."""
    text = path.read_text(encoding="utf-8")

    # Extract index table rows (skip header & separator)
    index_rows: list[str] = []
    in_index = False
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("## 影片盤感索引"):
            in_index = True
            continue
        if in_index and stripped.startswith("### "):
            in_index = False
            continue
        if in_index and stripped.startswith("|"):
            # Skip header and --- / :--- separator
            if stripped.startswith("| 日期") or re.match(r"^\|[\s:\-\|]+$", stripped):
                continue
            index_rows.append(stripped)

    # Extract 6 topic sections
    sections: dict[str, str] = {}
    # Find start index of each heading
    positions: list[tuple[int, str, str]] = []
    for key, heading in TOPIC_HEADINGS:
        # Allow minor punctuation variation after '### N.'
        m = re.search(rf"^###\s*{int(key)}\.\s*.*$", text, flags=re.MULTILINE)
        if m:
            positions.append((m.start(), m.end(), key))
    positions.sort()

    for idx, (_start, body_start, key) in enumerate(positions):
        end = positions[idx + 1][0] if idx + 1 < len(positions) else len(text)
        body = text[body_start:end].strip()
        sections[key] = body

    return index_rows, sections


def main() -> None:
    files = sorted(EXTRACTIONS_DIR.glob("batch_*_pangan.md"))
    if not files:
        raise SystemExit(f"No extraction files found in {EXTRACTIONS_DIR}")

    MERGED_DIR.mkdir(parents=True, exist_ok=True)
    OUT_REFS_DIR.mkdir(parents=True, exist_ok=True)

    all_index_rows: list[str] = []
    topic_chunks: dict[str, list[str]] = {k: [] for k, _ in TOPIC_HEADINGS}

    for f in files:
        rows, secs = parse_extraction_file(f)
        all_index_rows.extend(rows)
        for key, _ in TOPIC_HEADINGS:
            body = secs.get(key, "").strip()
            if body and "本批無新增獨立原則" not in body:
                topic_chunks[key].append(f"<!-- source: {f.name} -->\n{body}")

    # Write 6 merged topic files
    for key, heading in TOPIC_HEADINGS:
        out_path = MERGED_DIR / f"{key}.md"
        title = heading.replace("### ", "# ")
        content = f"{title}\n\n" + "\n\n---\n\n".join(topic_chunks[key]) + "\n"
        out_path.write_text(content, encoding="utf-8")

    # Compute density stats from index rows
    counts = {"高": 0, "中": 0, "低": 0, "略過": 0, "其他": 0}
    for row in all_index_rows:
        cols = [c.strip() for c in row.strip("|").split("|")]
        density = cols[3] if len(cols) >= 4 else ""
        if "高" in density:
            counts["高"] += 1
        elif "中" in density:
            counts["中"] += 1
        elif "低" in density:
            counts["低"] += 1
        elif "略過" in density:
            counts["略過"] += 1
        else:
            counts["其他"] += 1

    index_lines = [
        "# 07 · 全頻道影片盤感密度與過濾總索引",
        "",
        "本表完整收錄 `@leon888`（獅公傳奇 李永年）全頻道已完成萃取的每一部影片，並標記「盤感密度」與已略過之純故事/閒聊集數。",
        "",
        "## 統計摘要",
        "",
        f"- **已索引影片總數：** {len(all_index_rows)}",
        f"- **高密度盤感：** {counts['高']} 部",
        f"- **中密度盤感：** {counts['中']} 部",
        f"- **低密度盤感：** {counts['低']} 部",
        f"- **略過（純故事/心法閒聊/無實質盤感）：** {counts['略過']} 部",
        "",
        "## 逐片索引（依時間序）",
        "",
        "| 日期 | video_id | 標題 | 盤感密度 | 核心盤感關鍵字或略過原因 |",
        "|---|---|---|---|---|",
    ]
    index_lines.extend(all_index_rows)

    idx_out = OUT_REFS_DIR / "07-video-index.md"
    idx_out.write_text("\n".join(index_lines) + "\n", encoding="utf-8")

    summary = {
        "extraction_files": len(files),
        "indexed_videos": len(all_index_rows),
        "density_counts": counts,
        "topic_char_counts": {k: (MERGED_DIR / f"{k}.md").stat().st_size for k, _ in TOPIC_HEADINGS},
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
