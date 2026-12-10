"""獨立驗收 finance-compass-hub：數 02-source-register.md 逐片表列數與分佈，並檢查別名隔離。"""
from __future__ import annotations

import collections
import pathlib

HUB = pathlib.Path(__file__).resolve().parent.parent / "output" / "finance-compass-hub"
BAD = ["郭哲榮", "游庭皓", "小Lin", "陳昆仁", "柴鼠", "曲博", "Dr. J", "@s178", "@zrbro",
       "daren888", "xiao_lin_shuo", "Ansforce", "morerich", "youtube.com/channel/", "youtube.com/@",
       "youtube.com/c/"]


def main() -> None:
    lines = (HUB / "references" / "02-source-register.md").read_text(encoding="utf-8").split("\n")
    rows = [l for l in lines if l.startswith("| `") and "watch?v=" in l]
    print("逐片表資料列（含 watch URL） =", len(rows))
    print("tab 分佈 =", dict(collections.Counter("streams" if "| streams |" in l else "videos" for l in rows)))
    print("transcript_source 分佈 =", dict(collections.Counter(l.split("|")[5].strip() for l in rows
                                                             if l.count("|") == 7)))
    broken = [l for l in rows if l.count("|") != 7]
    print("表格欄位數異常（標題含未跳脫 |）列數 =", len(broken))
    for l in broken[:5]:
        print("   ", l[:140])
    for f in ["SKILL.md", "references/01-comparison-matrix.md", "references/03-misuse-warnings.md",
              "references/04-executive-summary.md"]:
        t = (HUB / f).read_text(encoding="utf-8")
        leaks = [b for b in BAD if b in t]
        print(f, "-> 真實字串外洩：", leaks if leaks else "無")
    aliases = ["郭折融", "郝哥的財經晧角", "小Chan說", "陳鯤仁", "財鼠兄弟 ZRBros", "曲搏科技教室 Dr. K Class"]
    m = (HUB / "references" / "01-comparison-matrix.md").read_text(encoding="utf-8")
    print("01 六別名齊備：", all(a in m for a in aliases),
          {a: m.count(a) for a in aliases})


if __name__ == "__main__":
    main()