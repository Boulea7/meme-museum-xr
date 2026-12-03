#!/usr/bin/env python3
"""Process downloaded painting sources into web-ready JPEGs with macOS sips.

Reads tools/paintings_metadata.json (produced by fetch_paintings.py) and writes:
  web/art/paintings/<slug>.jpg        long edge <= 2048, JPEG q85, sRGB
  web/art/paintings/<slug>-thumb.jpg  long edge 512,   JPEG q82, sRGB

Pillow is not installed in the system Python, so the sanctioned macOS fallback
(`sips`) is used. The script itself is run with `python3 -I`.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WEB_ART = os.path.normpath(os.path.join(HERE, "..", "web", "art"))
PAINT_DIR = os.path.join(WEB_ART, "paintings")
SRGB_ICC = "/System/Library/ColorSync/Profiles/sRGB Profile.icc"


def run(cmd):
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stderr}")
    return proc.stdout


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
    # Thumb: derive from the processed full so color management is consistent.
    run(["sips", "-Z", "512", "-s", "format", "jpeg", "-s", "formatOptions", "82",
         full, "--out", thumb])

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
