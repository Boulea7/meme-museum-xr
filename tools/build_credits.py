#!/usr/bin/env python3
"""Build web/art/CREDITS.json from paintings_metadata.json + delivery_manifest.json.

Every delivered asset file gets one entry with the required fields:
path, title, author, source_url, license, modifications (plus size_bytes and
optional bilingual/category metadata). Run: python3 -I tools/build_credits.py
"""
import json
import os
from pathlib import Path

# Repository root is the parent of this script's directory (tools/), so the
# script works from any checkout location. MEME_MUSEUM_ROOT overrides it.
PROJ = os.environ.get("MEME_MUSEUM_ROOT") or str(Path(__file__).resolve().parents[1])
TOOLS = os.path.join(PROJ, "tools")
OUT = os.path.join(PROJ, "web", "art", "CREDITS.json")

paint_meta = json.load(open(os.path.join(TOOLS, "paintings_metadata.json"), encoding="utf-8"))
delivery = json.load(open(os.path.join(TOOLS, "delivery_manifest.json"), encoding="utf-8"))

entries = []


def stat(rel):
    p = os.path.join(PROJ, rel)
    assert os.path.exists(p), f"missing delivered file: {rel}"
    return os.path.getsize(p)


# ---- paintings: two outputs per source ----
for rec in paint_meta["paintings"]:
    slug = rec["slug"]
    lic_tag = "; ".join(rec.get("license_templates_in_wikitext") or []) or "Public domain"
    license_str = (
        f"Public Domain (Wikimedia Commons LicenseShortName='{rec['license_short_name']}'; "
        f"file-page license tag: {lic_tag}; PD-Art/PD-old-100, artist died >100 years ago)"
    )
    common = {
        "author": rec["author"],
        "source_url": rec["file_page_url"],
        "license": license_str,
        "license_url": "https://commons.wikimedia.org/wiki/Commons:Public_domain",
        "category": "painting",
        "title": f"{rec['painting_title_en']} ({rec['painting_title_zh']})",
        "commons_file": rec["commons_file_title"],
        "museum": rec.get("museum", ""),
    }
    full_rel = f"web/art/paintings/{slug}.jpg"
    thumb_rel = f"web/art/paintings/{slug}-thumb.jpg"
    trim_note = (
        " A uniform pure-black scan matte was auto-trimmed with the ffmpeg "
        "border detector in tools/process_paintings.py (crop to the artwork "
        "edge); the painting content itself is unchanged."
        if slug == "starry-night" else ""
    )
    entries.append({
        **common,
        "path": full_rel,
        "size_bytes": stat(full_rel),
        "modifications": (
            f"Derived from the Commons {rec['source_kind']} of {rec['commons_file_title']} "
            f"(source {rec['original_width']}x{rec['original_height']}): resized with macOS sips "
            "so the long edge is 2048 px, re-encoded JPEG quality 85, color-managed/tagged to "
            f"sRGB IEC61966-2.1.{trim_note} No content edits to the artwork; the image is unchanged."
        ),
    })
    entries.append({
        **common,
        "path": thumb_rel,
        "size_bytes": stat(thumb_rel),
        "modifications": (
            "Derived from the processed full-size JPEG (after the black-matte trim for "
            "starry-night): resized with macOS sips to a 512 px long edge, re-encoded JPEG "
            "quality 82, sRGB. No content edits."
        ) if slug == "starry-night" else (
            "Derived from the processed full-size JPEG: resized with macOS sips to a 512 px long "
            "edge, re-encoded JPEG quality 82, sRGB. No content edits."
        ),
    })

# ---- environment / models / audio from the delivery manifest ----
for e in delivery["entries"]:
    entries.append({
        "path": e["path"],
        "title": e["title"],
        "title_zh": e.get("title_zh", ""),
        "author": e["author"],
        "source_url": e["source_url"],
        "license": e["license"],
        "license_url": e.get("license_url", "https://creativecommons.org/publicdomain/zero/1.0/legalcode"),
        "modifications": e["modifications"],
        "category": e.get("category", ""),
        "size_bytes": e["size_bytes"],
    })

# ---- self-hosted Noto Serif SC subset (OFL 1.1) ---------------------------
font_woff_rel = "web/art/fonts/NotoSerifSC-subset.woff2"
font_license_rel = "web/art/fonts/NotoSerifSC-OFL.txt"
entries.append({
    "path": font_woff_rel,
    "title": "Noto Serif SC subset (woff2, variable weight 200-900)",
    "title_zh": "Noto Serif SC / 思源宋体 网页子集",
    "author": "Google Inc. / Adobe (Noto Serif SC; upstream ofl/notoserifsc)",
    "source_url": "https://github.com/google/fonts/tree/main/ofl/notoserifsc",
    "license": "SIL Open Font License 1.1",
    "license_url": "https://openfontlicense.org/open-font-license-official-text/",
    "category": "font",
    "size_bytes": stat(font_woff_rel),
    "modifications": (
        "Subset from the upstream variable NotoSerifSC[wght].ttf (SHA-256 "
        "050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9, "
        "25,125,512 bytes) with tools/subset_noto_serif.py (fontTools pyftsubset "
        "engine, Brotli woff2): only the 624 characters scanned from web/*.mjs, "
        "web/puzzles/*.mjs, web/*.html and web/*.css (both locales plus ASCII) "
        "are retained; hinting removed; the wght variation axis and layout "
        "features are kept. Glyph outlines are unmodified; the derivative is a "
        "subset only and is distributed under the same OFL 1.1 (license text "
        "shipped as web/art/fonts/NotoSerifSC-OFL.txt)."
    ),
})
entries.append({
    "path": font_license_rel,
    "title": "Noto Serif SC SIL Open Font License 1.1 text",
    "title_zh": "Noto Serif SC SIL OFL 1.1 许可证文本",
    "author": "SIL International / Google Inc.",
    "source_url": "https://github.com/google/fonts/blob/main/ofl/notoserifsc/OFL.txt",
    "license": "SIL Open Font License 1.1",
    "license_url": "https://openfontlicense.org/open-font-license-official-text/",
    "category": "font-license",
    "size_bytes": stat(font_license_rel),
    "modifications": "Unmodified OFL.txt copied from the upstream ofl/notoserifsc directory.",
})

credits = {
    "project": "Meme Museum: Blob Restorer / 抽象名画馆 · 黄团修复师",
    "generated_date": "2026-12-04",
    "credits_note": (
        "Code is released under MIT. The six paintings are public-domain scans verified on "
        "Wikimedia Commons file pages (PD / PD-Art; all artists died more than 100 years ago). "
        "All environment textures, HDRIs, 3D models and audio are CC0 1.0 or public-domain "
        "dedications from Poly Haven, Kenney, OpenGameArt and Freesound (CC0-filtered harvest). "
        "CC0 does not require attribution; credits are recorded voluntarily."
    ),
    "entry_count": len(entries),
    "total_asset_bytes": sum(e["size_bytes"] for e in entries),
    "entries": entries,
}

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(credits, f, ensure_ascii=False, indent=2)

print(f"wrote {OUT}")
print(f"entries: {len(entries)}; total listed bytes: {credits['total_asset_bytes']/1e6:.2f} MB")
by_cat = {}
for e in entries:
    by_cat[e["category"]] = by_cat.get(e["category"], 0) + e["size_bytes"]
for k, v in sorted(by_cat.items()):
    print(f"  {k:16s} {v/1e6:7.2f} MB")
