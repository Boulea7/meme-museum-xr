#!/usr/bin/env python3
"""Process downloaded painting sources into web-ready JPEGs with macOS sips.

Reads tools/paintings_metadata.json (produced by fetch_paintings.py) and writes:
  web/art/paintings/<slug>.jpg        long edge <= 2048, JPEG q85, sRGB
  web/art/paintings/<slug>-thumb.jpg  long edge 512,   JPEG q82, sRGB

Pillow is not installed in the system Python, so the sanctioned macOS fallback
(`sips`) is used for encoding. A deterministic black-matte trim step uses
`ffmpeg` (rawvideo analysis + crop) for scans that ship with pure-black
padding (e.g. the ballance1 Starry Night scan); the trim runs on the processed
full before the thumb is derived. The script itself is run with `python3 -I`.
"""
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WEB_ART = os.path.normpath(os.path.join(HERE, "..", "web", "art"))
PAINT_DIR = os.path.join(WEB_ART, "paintings")
SRGB_ICC = "/System/Library/ColorSync/Profiles/sRGB Profile.icc"
BLACK_THRESHOLD = 24   # max channel value considered pure-black matte
BLACK_COVERAGE = 0.98  # fraction of sampled edge pixels that must be black
MIN_MATTE_PX = 4       # ignore sub-pixel JPEG edge noise


def run(cmd):
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr}")
    return proc.stdout


def ffmpeg_bin():
    found = shutil.which("ffmpeg")
    if found:
        return found
    if os.path.exists("/opt/homebrew/bin/ffmpeg"):
        return "/opt/homebrew/bin/ffmpeg"
    return None


def image_dims_ffmpeg(path):
    ff = ffmpeg_bin()
    probe = subprocess.run([ff, "-hide_banner", "-i", path], capture_output=True, text=True)
    for line in probe.stderr.splitlines():
        if "Video:" in line:
            m = re.search(r"(\d{2,5})x(\d{2,5})", line)
            if m:
                return int(m.group(1)), int(m.group(2))
    raise RuntimeError(f"could not read dimensions of {path}")


def _edge_black_run(raw, w, h, side):
    """Count leading edge rows/cols whose sampled pixels are >=98% near-black."""
    def black_at(x, y):
        i = (y * w + x) * 3
        return max(raw[i], raw[i + 1], raw[i + 2]) <= BLACK_THRESHOLD

    if side in ("top", "bottom"):
        for k in range(h):
            y = k if side == "top" else h - 1 - k
            samples = [black_at(x, y) for x in range(0, w, 4)]
            if sum(samples) / len(samples) < BLACK_COVERAGE:
                return k
        return h
    for k in range(w):
        x = k if side == "left" else w - 1 - k
        samples = [black_at(x, y) for y in range(0, h, 4)]
        if sum(samples) / len(samples) < BLACK_COVERAGE:
            return k
    return w


def detect_black_matte(path):
    """Return (crop_w, crop_h, x, y) removing uniform black edge padding, else None."""
    ff = ffmpeg_bin()
    if not ff or not os.path.exists(ff):
        return None
    w, h = image_dims_ffmpeg(path)
    raw = subprocess.run(
        [ff, "-hide_banner", "-loglevel", "error", "-i", path,
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, check=True,
    ).stdout
    if len(raw) < w * h * 3:
        return None
    top = _edge_black_run(raw, w, h, "top")
    bottom = _edge_black_run(raw, w, h, "bottom")
    left = _edge_black_run(raw, w, h, "left")
    right = _edge_black_run(raw, w, h, "right")
    if max(top, bottom, left, right) < MIN_MATTE_PX:
        return None
    return w - left - right, h - top - bottom, left, top


def trim_black_matte(path):
    """Crop a detected black matte in place; re-encode through sips q85/sRGB."""
    box = detect_black_matte(path)
    if not box:
        return False
    cw, ch, x, y = box
    ff = ffmpeg_bin()
    tmp_png = f"{path}.trim.png"
    subprocess.run(
        [ff, "-hide_banner", "-loglevel", "error", "-y", "-i", path,
         "-vf", f"crop={cw}:{ch}:{x}:{y}", tmp_png],
        check=True,
    )
    try:
        run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "85",
             "-m", SRGB_ICC, tmp_png, "--out", path])
    finally:
        if os.path.exists(tmp_png):
            os.remove(tmp_png)
    print(f"[trim] {os.path.basename(path)} cropped black matte -> {cw}x{ch} at ({x},{y})")
    return True


def sips_dims(path):
    out = run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", "-g", "profile", path])
    dims = {}
    for line in out.splitlines():
        line = line.strip()
        if line.startswith("pixelWidth:"):
            dims["w"] = int(line.split(":", 1)[1].strip())
        elif line.startswith("pixelHeight:"):
            dims["h"] = int(line.split(":", 1)[1].strip())
        elif line.startswith("profile:"):
            dims["profile"] = line.split(":", 1)[1].strip()
    return dims


def process_one(rec):
    slug = rec["slug"]
    src = rec["raw_download_path"]
    if not os.path.exists(src):
        raise FileNotFoundError(src)
    full = os.path.join(PAINT_DIR, f"{slug}.jpg")
    thumb = os.path.join(PAINT_DIR, f"{slug}-thumb.jpg")

    # Full: cap long edge at 2048, re-encode q85, convert/tag to sRGB.
    run(["sips", "-Z", "2048", "-s", "format", "jpeg", "-s", "formatOptions", "85",
         "-m", SRGB_ICC, src, "--out", full])
    # Remove any pure-black scan matte (e.g. Starry Night ballance1 padding)
    # before deriving the thumb so neither asset ships a black frame.
    trim_black_matte(full)
    # Thumb: derive from the processed full so color management is consistent.
    run(["sips", "-Z", "512", "-s", "format", "jpeg", "-s", "formatOptions", "82",
         "-m", SRGB_ICC, full, "--out", thumb])

    df = sips_dims(full)
    dt = sips_dims(thumb)
    long_full = max(df["w"], df["h"])
    long_thumb = max(dt["w"], dt["h"])
    assert long_full <= 2048, (slug, df)
    assert long_thumb == 512, (slug, dt)
    assert "sRGB" in df.get("profile", ""), (slug, df.get("profile"))
    return {
        "slug": slug,
        "full": {"path": os.path.relpath(full, os.path.normpath(os.path.join(HERE, ".."))),
                 "bytes": os.path.getsize(full), "width": df["w"], "height": df["h"],
                 "profile": df.get("profile")},
        "thumb": {"path": os.path.relpath(thumb, os.path.normpath(os.path.join(HERE, ".."))),
                  "bytes": os.path.getsize(thumb), "width": dt["w"], "height": dt["h"],
                  "profile": dt.get("profile")},
    }


def main():
    meta_path = os.path.join(HERE, "paintings_metadata.json")
    meta = json.load(open(meta_path, encoding="utf-8"))
    os.makedirs(PAINT_DIR, exist_ok=True)
    results = []
    for rec in meta["paintings"]:
        r = process_one(rec)
        results.append(r)
        print(f"[ok] {r['slug']:20s} full {r['full']['width']}x{r['full']['height']} "
              f"{r['full']['bytes']/1024:7.1f} KiB | thumb {r['thumb']['width']}x{r['thumb']['height']} "
              f"{r['thumb']['bytes']/1024:6.1f} KiB | {r['full']['profile']}")
    out = os.path.join(HERE, "paintings_processed.json")
    json.dump(results, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    total = sum(r["full"]["bytes"] + r["thumb"]["bytes"] for r in results)
    print(f"paintings output total: {total/1e6:.2f} MB -> {PAINT_DIR}")


if __name__ == "__main__":
    main()
