#!/usr/bin/env python3
"""Merge FB harvest passes (fb-qinglen-pass1.json + fb-qinglen-pass2.json) into
fb-qinglen.json with dedupe by normalized text prefix, preserving first-seen order."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

DIR = Path("data/person/li-zhenyu/fb")
PASSES = ["fb-qinglen-pass1.json", "fb-qinglen-pass2.json"]
OUT = DIR / "fb-qinglen.json"


def norm(s: str) -> str:
    return re.sub(r"\s+", "", s)


def main() -> None:
    seen: set[str] = set()
    merged: list[dict] = []
    for name in PASSES:
        p = DIR / name
        if not p.exists():
            print(f"skip missing {name}")
            continue
        for rec in json.loads(p.read_text(encoding="utf-8")):
            key = norm(rec.get("text", ""))[:160]
            if len(key) < 2 or key in seen:
                continue
            seen.add(key)
            merged.append({"text": rec.get("text", ""), "links": rec.get("links", [])})
    OUT.write_text(json.dumps(merged, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"merged_articles": len(merged), "unique_keys": len(seen)}, ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())