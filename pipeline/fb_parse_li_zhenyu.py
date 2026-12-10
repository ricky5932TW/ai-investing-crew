#!/usr/bin/env python3
"""Parse the 情勒中心 FB harvest (data/person/li-zhenyu/fb/fb-qinglen.json).

Structures observed in FB desktop DOM innerText:
  - page-led article: HIS post and/or HIS replies (「作者」 line) and/or a share
    (ends with an outbound URL); caption precedes the first 「作者」 marker
  - commenter-led article: follower comment; 「作者說讚」 = he liked it; a nested
    standalone 「作者」 line = his reply inside the thread

Outputs: digest-li-zhenyu.json/.txt (his posts / replies / shares, dated,
deduped) + stats.json + audience.json (commenter questions for stance analysis).
"""

from __future__ import annotations

import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

HARVEST = Path("data/person/li-zhenyu/fb/fb-qinglen.json")
OUT_DIR = Path("data/person/li-zhenyu/fb")
PAGE = "首席經濟學家の情勒中心"
TODAY = date(2026, 12, 9)
CUT = r"\d{4}年\d{1,2}月\d{1,2}日|\d{1,2}月\d{1,2}日"
REL = r"\d+\s*(小時|分鐘|天|週|個月)"
STOP_WORDS = {"回覆", "已編輯", "·", "贊", "讚", "留言", "分享", "查看更多", "查看翻譯"}
BIG_NUM = re.compile(r"^[\d,\.]+$")


def parse_date(text: str) -> str | None:
    m = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日", text)
    if m:
        y, mo, d = (int(g) for g in m.groups())
    else:
        m = re.search(r"(?<!\d)(\d{1,2})月(\d{1,2})日", text)
        if not m:
            return None
        mo, d, y = int(m.group(1)), int(m.group(2)), TODAY.year
    try:
        return date(y, mo, d).isoformat()
    except ValueError:
        return None


def parse_relative(text: str) -> str | None:
    m = re.search(r"^(\d+)\s*(小時|分鐘|天|週|個月)$", text.strip(), re.M)
    if not m:
        return None
    n, unit = int(m.group(1)), m.group(2)
    if unit in ("小時", "分鐘"):
        return (TODAY - timedelta(days=1 if n <= 12 else 2)).isoformat()
    return (TODAY - timedelta(days={"天": n, "週": 7 * n, "個月": 30 * n}[unit])).isoformat()


def is_url(s: str) -> bool:
    return s.startswith("http://") or s.startswith("https://")


def clean_lines(lines: list[str]) -> list[str]:
    return [ln.replace("\xa0", " ").strip() for ln in lines]


def seg_after(lines: list[str], label: str) -> list[str]:
    """All segments following a standalone label line, each ending at the next stop word."""
    segs: list[list[str]] = []
    for i, ln in enumerate(lines):
        if ln == label:
            cur: list[str] = []
            for ln2 in lines[i + 1:]:
                s = ln2.strip()
                if not s:
                    continue
                if s in STOP_WORDS or BIG_NUM.match(s) or s.startswith("讚") or is_url(s):
                    if cur:
                        segs.append(cur)
                    cur = []
                    if s in STOP_WORDS:
                        break
                    continue
                cur.append(s)
            if cur:
                segs.append(cur)
            break
    return [" ".join(x) for x in segs if x]


def caption_of(lines: list[str]) -> str:
    """His own post text: first body line after the header block, up to first stop/label."""
    started = False
    out: list[str] = []
    for ln in lines:
        s = ln.strip()
        if not started:
            if not s or s == PAGE or s == "·" or re.search(CUT, s) or re.fullmatch(REL, s):
                continue
            if re.fullmatch(r"[一二三四五六日]\s*[上下]午\d{1,2}:\d{2}", s) or re.fullmatch(r"\d{1,2}月\d{1,2}日.*", s):
                continue
            if s == "作者":
                break
            started = True
            out.append(s)
            continue
        if s in STOP_WORDS or BIG_NUM.match(s) or s.startswith("讚") or s == "作者" or is_url(s):
            break
        out.append(s)
    return " ".join(out)


def first_url(text: str) -> str:
    m = re.search(r"https?://\S+", text)
    return m.group(0) if m else ""


def norm(s: str) -> str:
    return re.sub(r"\s+", "", s)


def main() -> None:
    raw = json.loads(HARVEST.read_text(encoding="utf-8"))
    items: list[dict] = []
    audience: list[dict] = []
    seen: set[str] = set()

    def add(kind: str, text: str, when: str | None, link: str) -> None:
        t = norm(text)
        if len(t) < 4 or t in seen:
            return
        seen.add(t)
        items.append({"kind": kind, "date": when, "text": text, "link": link})

    for rec in raw:
        lines = clean_lines(rec["text"].split("\n"))
        if not lines:
            continue
        flat = "\n".join(lines)
        when = parse_date(flat) or parse_relative(flat)
        urls = re.findall(r"https?://\S+", flat)
        link = urls[0] if urls else (rec.get("links") or [""])[0]
        first = lines[0]

        if first.startswith(PAGE):
            replies = seg_after(lines, "作者")
            for r in replies:
                add("reply", r, when, "")
            cap = caption_of(lines)
            if cap and not any(norm(cap) == norm(r) for r in replies):
                add("post", cap, when, link)
            if not replies and not cap and urls:
                add("share", "", when, urls[0])
            continue

        # commenter-led thread
        nested = seg_after(lines, "作者")
        for r in nested:
            add("reply", r, when, "")
        if "作者說讚" in flat or not nested:
            # audience signal: commenter words (strip the header block)
            body = [ln for ln in lines[1:] if ln and ln != "·"]
            heard = []
            for ln in body:
                if ln == "作者說讚":
                    continue
                if ln in STOP_WORDS or BIG_NUM.match(ln) or ln.startswith("讚"):
                    if heard:
                        break
                    continue
                heard.append(ln)
                if len(heard) > 12:
                    break
            txt = " ".join(heard)
            if len(norm(txt)) >= 6:
                audience.append({"date": when, "commenter": first, "text": txt})

    items.sort(key=lambda x: (x["date"] or "9999", x["kind"]))
    posts = [i for i in items if i["kind"] == "post"]
    replies = [i for i in items if i["kind"] == "reply"]
    shares = [i for i in items if i["kind"] == "share"]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "digest-li-zhenyu.json").write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    with (OUT_DIR / "digest-li-zhenyu.txt").open("w", encoding="utf-8") as f:
        for i in items:
            f.write(f"[{i['date'] or 'undated'}] {i['kind']}: {i['text']}\n{('  ' + i['link']) if i['link'] else ''}\n---\n")
    (OUT_DIR / "audience.json").write_text(json.dumps(audience, ensure_ascii=False, indent=1), encoding="utf-8")
    stats = {
        "raw_articles": len(raw),
        "his_items": len(items),
        "posts": len(posts),
        "replies": len(replies),
        "shares": len(shares),
        "date_min": min((i["date"] for i in items if i["date"]), default=None),
        "date_max": max((i["date"] for i in items if i["date"]), default=None),
        "audience_comments": len(audience),
        "avg_reply_len": round(sum(len(i["text"]) for i in replies) / max(len(replies), 1)),
        "avg_post_len": round(sum(len(i["text"]) for i in posts) / max(len(posts), 1)),
    }
    (OUT_DIR / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(stats, ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())