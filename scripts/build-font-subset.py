#!/usr/bin/env python3
"""
Build the Ma Shan Zheng (马善政毛笔楷书, SIL OFL 1.1) WOFF2 subset for ink-silent-night.

Reads static calligraphy UI, advent couplets, and classic couplets from:
  - src/core/fontChars.ts
  - src/core/advent.ts (title, first, second couplet lines)
  - src/ui/labels.ts (when present)

Writes deduplicated sorted characters to:
  - src/assets/fonts/subset-chars.txt

Downloads (cached in gitignored scripts/.cache/) MaShanZheng-Regular.ttf, subsets with
fontTools, applies mild contour simplification (preserving the authentic brush silhouette
while keeping the calligraphy subset around ~20 KB), and encodes to WOFF2:
  - src/assets/fonts/MaShanZheng-subset.woff2

Offline safe: if offline without a cached TTF, preserves an existing valid .woff2.
"""

from __future__ import annotations

import math
import re
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONT_URL = "https://github.com/google/fonts/raw/main/ofl/mashanzheng/MaShanZheng-Regular.ttf"
CACHE_DIR = ROOT / "scripts" / ".cache"
CACHE_TTF = CACHE_DIR / "MaShanZheng-Regular.ttf"
OUT_DIR = ROOT / "src" / "assets" / "fonts"
CHARS_FILE = OUT_DIR / "subset-chars.txt"
WOFF2_FILE = OUT_DIR / "MaShanZheng-subset.woff2"

MIN_BYTES = 8 * 1024
MAX_BYTES = 28 * 1024
TARGET_MAX_BYTES = 24 * 1024

BASE_ASCII_PUNCT = (
    "0123456789"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    "abcdefghijklmnopqrstuvwxyz"
    "·—，。、！？：；（）「」『』《》 .,-:/|★☆•…"
)
REQUIRED_CORE_CHARS = "〇一二三四五六七八九十年月日致墨距平安夜还有天今圣诞快乐韵境"

STRING_LITERAL_RE = re.compile(
    r"""'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`""",
    re.DOTALL,
)
ADVENT_COUPLET_RE = re.compile(
    r"""title:\s*'([^']+)'\s*,\s*first:\s*'([^']+)'\s*,\s*second:\s*'([^']+)'"""
)
BLOCK_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
LINE_COMMENT_RE = re.compile(r"//[^\n]*")
IMPORT_FROM_RE = re.compile(
    r"""^\s*(?:import|export)\s+.*?\s+from\s+['"][^'"]+['"]""",
    re.MULTILINE,
)


def strip_comments_and_imports(text: str) -> str:
    text = BLOCK_COMMENT_RE.sub("", text)
    text = LINE_COMMENT_RE.sub("", text)
    text = IMPORT_FROM_RE.sub("", text)
    return text


def extract_string_chars(ts_path: Path) -> set[str]:
    if not ts_path.exists():
        return set()
    cleaned = strip_comments_and_imports(ts_path.read_text(encoding="utf-8"))
    chars: set[str] = set()
    for match in STRING_LITERAL_RE.finditer(cleaned):
        literal = re.sub(r"\$\{[^}]*\}", "", match.group(0)[1:-1])
        for ch in literal:
            if ch not in ("\n", "\r", "\t", "\\"):
                chars.add(ch)
    return chars


def extract_advent_couplet_chars(advent_path: Path) -> set[str]:
    if not advent_path.exists():
        return set()
    text = advent_path.read_text(encoding="utf-8")
    chars: set[str] = set()
    for title, first, second in ADVENT_COUPLET_RE.findall(text):
        for ch in title + first + second:
            chars.add(ch)
    return chars


def collect_characters() -> str:
    chars: set[str] = set(BASE_ASCII_PUNCT) | set(REQUIRED_CORE_CHARS)
    chars |= extract_string_chars(ROOT / "src" / "core" / "fontChars.ts")
    chars |= extract_string_chars(ROOT / "src" / "ui" / "labels.ts")
    chars |= extract_advent_couplet_chars(ROOT / "src" / "core" / "advent.ts")

    filtered = [ch for ch in chars if ord(ch) >= 0x20]
    filtered.sort(key=ord)
    return "".join(filtered)


def ensure_ttf() -> bool:
    if CACHE_TTF.exists() and CACHE_TTF.stat().st_size > 500_000:
        return True

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Downloading MaShanZheng-Regular.ttf from {FONT_URL} ...")
    try:
        req = urllib.request.Request(
            FONT_URL,
            headers={"User-Agent": "ink-silent-night-font-subsetter/1.0"},
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = resp.read()
        if len(data) < 500_000:
            raise ValueError(f"Downloaded font unexpectedly small: {len(data)} bytes")
        CACHE_TTF.write_bytes(data)
        print(f"Cached TTF: {CACHE_TTF} ({len(data):,} bytes)")
        return True
    except (urllib.error.URLError, TimeoutError, ValueError, OSError) as exc:
        print(f"Warning: could not download MaShanZheng-Regular.ttf: {exc}", file=sys.stderr)
        return False


def _rdp(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) <= 3:
        return pts
    x1, y1 = pts[0]
    x2, y2 = pts[-1]
    dx, dy = x2 - x1, y2 - y1
    dlen = math.hypot(dx, dy)
    max_d, idx = -1.0, 0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        d = (
            math.hypot(px - x1, py - y1)
            if dlen == 0
            else abs(dy * px - dx * py + x2 * y1 - y2 * x1) / dlen
        )
        if d > max_d:
            max_d, idx = d, i
    if max_d > eps:
        return _rdp(pts[: idx + 1], eps)[:-1] + _rdp(pts[idx:], eps)
    return [pts[0], pts[-1]]


def simplify_and_encode_woff2(raw_ttf: Path, out_woff2: Path, eps: float) -> int:
    from fontTools.pens.basePen import BasePen
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.ttLib import TTFont

    class FlatCollector(BasePen):
        def __init__(self, glyph_set):
            super().__init__(glyph_set)
            self.contours: list[list[tuple[float, float]]] = []
            self.cur: list[tuple[float, float]] = []

        def _moveTo(self, pt):
            if self.cur:
                self.contours.append(self.cur)
            self.cur = [pt]

        def _lineTo(self, pt):
            self.cur.append(pt)

        def _qCurveToOne(self, p1, p2):
            p0 = self.cur[-1]
            for t in (0.25, 0.5, 0.75, 1.0):
                u = 1.0 - t
                x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0]
                y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]
                self.cur.append((x, y))

        def _closePath(self):
            if self.cur:
                if len(self.cur) > 1 and self.cur[-1] == self.cur[0]:
                    self.cur.pop()
                if len(self.cur) >= 3:
                    self.contours.append(self.cur)
                self.cur = []

        def _endPath(self):
            self._closePath()

    font = TTFont(str(raw_ttf))
    if eps > 0:
        glyph_set = font.getGlyphSet()
        glyf = font["glyf"]
        for gname in font.getGlyphOrder():
            glyph = glyf[gname]
            if glyph.numberOfContours <= 0:
                continue
            col = FlatCollector(glyph_set)
            glyph_set[gname].draw(col)
            pen = TTGlyphPen(None)
            for contour in col.contours:
                if len(contour) < 3:
                    continue
                far_i = max(
                    range(1, len(contour)),
                    key=lambda i: (contour[i][0] - contour[0][0]) ** 2
                    + (contour[i][1] - contour[0][1]) ** 2,
                )
                p1 = _rdp(contour[: far_i + 1], eps)
                p2 = _rdp(contour[far_i:] + [contour[0]], eps)
                pts = p1[:-1] + p2[:-1]
                if len(pts) < 3:
                    continue
                pen.moveTo((round(pts[0][0]), round(pts[0][1])))
                for pt in pts[1:]:
                    pen.lineTo((round(pt[0]), round(pt[1])))
                pen.closePath()
            new_glyph = pen.glyph()
            new_glyph.recalcBounds(glyf)
            glyf[gname] = new_glyph

    font.flavor = "woff2"
    font.save(str(out_woff2))
    return out_woff2.stat().st_size


def validate_woff2(path: Path) -> int:
    if not path.exists():
        raise FileNotFoundError(f"Missing WOFF2 output: {path}")
    data = path.read_bytes()
    size = len(data)
    if data[:4] != b"wOF2":
        raise ValueError(f"Invalid WOFF2 signature in {path}: {data[:4]!r}")
    if not (MIN_BYTES <= size <= MAX_BYTES):
        raise ValueError(
            f"WOFF2 size {size} bytes out of expected range [{MIN_BYTES}, {MAX_BYTES}]"
        )
    return size


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    char_str = collect_characters()
    CHARS_FILE.write_text(char_str, encoding="utf-8")
    char_count = len(char_str)

    has_ttf = ensure_ttf()
    if not has_ttf:
        if WOFF2_FILE.exists():
            size = validate_woff2(WOFF2_FILE)
            print(
                f"Offline fallback: preserved existing {WOFF2_FILE.relative_to(ROOT)} "
                f"({size:,} bytes, {char_count} chars)."
            )
            return 0
        print("Error: no cached TTF and no existing WOFF2 subset available.", file=sys.stderr)
        return 1

    try:
        from fontTools import subset as ft_subset
    except ImportError as exc:
        print(f"Error: fontTools is required ({exc}).", file=sys.stderr)
        return 1

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_ttf = Path(tmp_dir) / "subset.ttf"
        args = [
            str(CACHE_TTF),
            f"--text-file={CHARS_FILE}",
            "--no-hinting",
            "--layout-features=",
            "--drop-tables+=DSIG,GPOS,GSUB",
            f"--output-file={tmp_ttf}",
        ]
        ft_subset.main(args)

        # Pick the finest simplification tolerance that keeps the subset <= TARGET_MAX_BYTES
        chosen_eps = 0.0
        for eps in (0.0, 8.0, 10.0, 12.0, 15.0, 18.0, 22.0, 25.0):
            size = simplify_and_encode_woff2(tmp_ttf, WOFF2_FILE, eps)
            chosen_eps = eps
            if size <= TARGET_MAX_BYTES:
                break

    size = validate_woff2(WOFF2_FILE)
    print(
        f"Generated {WOFF2_FILE.relative_to(ROOT)}: "
        f"{size:,} bytes ({size / 1024:.2f} KB), {char_count} unique characters (eps={chosen_eps})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
