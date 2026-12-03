#!/usr/bin/env python3
"""Subset the bundled Noto Serif SC variable font to the characters actually
used by the Meme Museum web app, producing a small woff2 for self-hosting.

This is the reproducible pipeline behind web/art/fonts/NotoSerifSC-subset.woff2
(see ASSET_CREDITS.md section 9 and web/art/CREDITS.json). It uses the same
subset engine as the `pyftsubset` CLI (fontTools.subset.main) plus Brotli
compression for woff2.

Usage (fontTools + brotli required, e.g. the task venv):

    python3 -m venv /tmp/claude-takeover/venv-fonts
    /tmp/claude-takeover/venv-fonts/bin/pip install fonttools brotli
    /tmp/claude-takeover/venv-fonts/bin/python -I tools/subset_noto_serif.py \
        --source /tmp/claude-takeover/font-serif-20261204/NotoSerifSC-VF.ttf

Upstream source (SIL OFL 1.1):
    https://github.com/google/fonts/tree/main/ofl/notoserifsc
    file: NotoSerifSC[wght].ttf (variable wght 200-900)
The OFL text is copied from the same upstream directory as
web/art/fonts/NotoSerifSC-OFL.txt.

The character set is scanned from every shipped web text source
(web/*.mjs, web/puzzles/*.mjs, web/*.html, web/*.css) so both locales, all
interpolated UI strings, markup and CSS content are covered; ASCII printable
is always included as a floor. The variable weight axis is retained so the
@font-face can declare font-weight: 200 900 and keep exact 600/700 weights.
"""
from __future__ import annotations

import argparse
import pathlib
import sys

PROJ = pathlib.Path(__file__).resolve().parent.parent
WEB = PROJ / "web"
OUT_DIR = WEB / "art" / "fonts"
OUT_WOFF2 = OUT_DIR / "NotoSerifSC-subset.woff2"
MAX_BYTES = 600 * 1024

SCAN_GLOBS = ("*.mjs", "*.html", "*.css")
SCAN_SUBDIRS = ("", "puzzles")


def collect_chars() -> str:
    chars: set[str] = set()
    for sub in SCAN_SUBDIRS:
        base = WEB / sub if sub else WEB
        for pattern in SCAN_GLOBS:
            for path in sorted(base.glob(pattern)):
                try:
                    text = path.read_text(encoding="utf-8")
                except OSError:
                    continue
                chars.update(text)
    # ASCII printable floor (digits, Latin, punctuation, space).
    chars.update(chr(c) for c in range(0x20, 0x7F))
    # Layout whitespace beyond the ASCII space is not needed in the subset.
    for ws in ("\n", "\r", "\t", "\f", "\v"):
        chars.discard(ws)
    return "".join(sorted(chars))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", required=True, help="Path to NotoSerifSC[wght].ttf")
    ap.add_argument("--out", default=str(OUT_WOFF2))
    ap.add_argument("--max-bytes", type=int, default=MAX_BYTES)
    args = ap.parse_args()

    source = pathlib.Path(args.source)
    out = pathlib.Path(args.out)
    if not source.is_file():
        print(f"source font not found: {source}", file=sys.stderr)
        return 2
    try:
        from fontTools.subset import main as subset_main
    except ImportError:
        print("fontTools is required: pip install fonttools brotli", file=sys.stderr)
        return 2

    charset = collect_chars()
    out.parent.mkdir(parents=True, exist_ok=True)
    argv = [
        str(source),
        f"--output-file={out}",
        "--flavor=woff2",
        # Keep all layout features and the variable weight axis; drop hinting
        # (the web target scales glyphs and woff2 hinting adds little here).
        "--layout-features=*",
        "--no-hinting",
        "--desubroutinize",
        # Keep the family/name records so the subset is self-describing.
        "--name-IDs=*",
        "--name-legacy",
        "--name-languages=*",
        f"--text={charset}",
    ]
    print(f"charset: {len(charset)} unique characters; subsetting -> {out}")
    subset_main(argv)

    size = out.stat().st_size
    print(f"wrote {out} ({size} bytes = {size / 1024:.1f} KiB; budget {args.max_bytes // 1024} KiB)")
    if size > args.max_bytes:
        print(f"ERROR: subset exceeds {args.max_bytes} bytes", file=sys.stderr)
        return 1

    # Verify the output is a valid woff2 with the weight axis and key glyphs.
    from fontTools.ttLib import TTFont

    font = TTFont(out)
    has_wght = "fvar" in font and any(a.axisTag == "wght" for a in font["fvar"].axes)
    cmap = font.getBestCmap()
    missing = [ch for ch in ("蒙", "娜", "丽", "黄", "团", "修", "复", "引", "导") if ord(ch) not in cmap]
    print(f"valid woff2; glyphs={len(font.getGlyphOrder())}; variable wght axis={has_wght}; missing key chars={missing}")
    if missing or not has_wght:
        print("ERROR: subset verification failed", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
