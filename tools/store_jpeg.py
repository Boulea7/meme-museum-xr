#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
store_jpeg.py — deterministic PNG -> store JPEG conversion for the
capture_store_shots.mjs pipeline.

The store listing requires 2560x1440 (or 1024x1024) JPEGs at <= 5 MiB,
sRGB, without EXIF. This tool is the single conversion choke point used by
`npm run capture` for detail-1..7.jpg; it mirrors the manual Pillow step
documented in store/README.md (quality 90, 4:2:0 subsampling, optimize,
no metadata).

Usage:
    python3 -I tools/store_jpeg.py --input frame.png --output store/detail-6.jpg \
        --quality 90 --expect-w 2560 --expect-h 1440

Pillow is required; the capture script auto-detects the vibelab-starter
virtualenv that ships Pillow 13. Pure-stdlib interpreters without Pillow
get a clear error and a non-zero exit.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

MAX_STORE_BYTES = 5 * 1024 * 1024  # 5 MiB store asset ceiling


def convert_to_store_jpeg(
    input_path: Path,
    output_path: Path,
    *,
    quality: int = 90,
    expect_w: int | None = None,
    expect_h: int | None = None,
    max_bytes: int = MAX_STORE_BYTES,
) -> dict:
    """Convert `input_path` to a baseline-ish optimized JPEG and verify it.

    Returns a small info dict (size, bytes). Raises RuntimeError on any
    contract violation (missing Pillow, bad dimensions, oversized output).
    """
    try:
        from PIL import Image
    except ImportError as exc:  # pragma: no cover - environment guard
        raise RuntimeError(
            "Pillow is required for store_jpeg.py; run with the Pillow venv "
            "(e.g. ~/Developer/Personal/vibelab-starter/.venv/bin/python) or "
            "install pillow into the active interpreter."
        ) from exc

    if not input_path.is_file():
        raise RuntimeError(f"input screenshot not found: {input_path}")

    with Image.open(input_path) as src:
        src.load()
        # Flatten any alpha onto the store paper background; store JPEGs are
        # opaque and the capture frames are already opaque viewport shots.
        if src.mode in ("RGBA", "LA", "P"):
            rgba = src.convert("RGBA")
            background = Image.new("RGB", rgba.size, (248, 244, 236))
            background.paste(rgba, mask=rgba.split()[-1])
            rgb = background
        else:
            rgb = src.convert("RGB")
        size = rgb.size

    if expect_w is not None and size[0] != expect_w:
        raise RuntimeError(f"width {size[0]} != expected {expect_w} for {input_path}")
    if expect_h is not None and size[1] != expect_h:
        raise RuntimeError(f"height {size[1]} != expected {expect_h} for {input_path}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    # subsampling=2 selects 4:2:0 chroma subsampling; optimize writes Huffman
    # tables optimally. No exif/metadata argument is passed, so no EXIF is
    # carried into the store asset.
    rgb.save(
        output_path,
        format="JPEG",
        quality=int(quality),
        subsampling=2,
        optimize=True,
    )

    nbytes = output_path.stat().st_size
    if nbytes > max_bytes:
        raise RuntimeError(f"output {output_path} is {nbytes} bytes > {max_bytes}")

    with Image.open(output_path) as check:
        check.load()
        if check.format != "JPEG":
            raise RuntimeError(f"output format is {check.format}, expected JPEG")
        if check.size != size:
            raise RuntimeError(f"reopened size {check.size} != written {size}")
        exif = dict(check.getexif())
        if exif:
            raise RuntimeError(f"output carries EXIF/metadata tags: {exif}")

    return {"size": size, "bytes": nbytes, "quality": int(quality)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Convert a capture PNG to a store-ready JPEG.")
    parser.add_argument("--input", required=True, type=Path, help="Input PNG (or any Pillow-readable image)")
    parser.add_argument("--output", required=True, type=Path, help="Output .jpg path")
    parser.add_argument("--quality", type=int, default=90, help="JPEG quality (default 90)")
    parser.add_argument("--expect-w", type=int, default=None, help="Require this pixel width")
    parser.add_argument("--expect-h", type=int, default=None, help="Require this pixel height")
    args = parser.parse_args(argv)

    try:
        info = convert_to_store_jpeg(
            args.input,
            args.output,
            quality=args.quality,
            expect_w=args.expect_w,
            expect_h=args.expect_h,
        )
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    print(
        f"[ok] {args.output} {info['size'][0]}x{info['size'][1]} "
        f"JPEG q{info['quality']} 4:2:0 optimize no-EXIF "
        f"{info['bytes'] // 1024} KiB (<= 5 MiB)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
