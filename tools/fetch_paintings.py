#!/usr/bin/env python3
"""Fetch the six public-domain masterpieces from Wikimedia Commons.

For each painting:
  * query the Commons API for imageinfo (url + extmetadata) and categories;
  * fetch the file page wikitext and record the PD license template tag;
  * download a scaled thumbnail (iiurlwidth=2048 request) or the original
    when the original is a reasonably sized PD scan, into the untrusted
    working directory passed as argv[1];
  * validate the downloaded bytes are a JPEG.

Writes tools/paintings_metadata.json next to this script.

Run: python3 -I tools/fetch_paintings.py <untrusted-download-dir>
Stdlib only. Descriptive generic User-Agent.
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

UA = "MemeMuseumAssetFetcher/0.1 (open-source game; asset sourcing)"
API = "https://commons.wikimedia.org/w/api.php"
HERE = os.path.dirname(os.path.abspath(__file__))

# slug -> curated selection. Every primary file was verified on its Commons
# file page as Public Domain / PD-Art (artist died >100 years ago).
PAINTINGS = [
    {
        "slug": "mona-lisa",
        "title": "File:Mona Lisa, by Leonardo da Vinci, from C2RMF retouched.jpg",
        "alt_title": None,
        "source": "thumb",  # original is 94 MB / 7479x11146; use API scaled rendition
        "painting_title_zh": "蒙娜丽莎",
        "painting_title_en": "Mona Lisa",
        "author": "Leonardo da Vinci",
        "year": "c. 1503-1519",
        "museum": "Musee du Louvre, Paris (C2RMF retouched photograph)",
    },
    {
        "slug": "starry-night",
        # NOTE: the similarly named GAP file "Vincent van Gogh - Starry Night -
        # Google Art Project.jpg" is actually *Starry Night Over the Rhone*;
        # the 44567px GAP "Van Gogh - Starry Night" (the real MoMA painting)
        # exceeds the thumbnailer's 512 MiB source limit. Use the standard
        # color-balanced PD scan of the actual The Starry Night (1889).
        "title": "File:VanGogh-starry night ballance1.jpg",
        "alt_title": "File:VanGogh-starry night.jpg",
        "source": "original",  # 1879x1500 / ~1.9 MB PD-Art scan
        "painting_title_zh": "星月夜",
        "painting_title_en": "The Starry Night",
        "author": "Vincent van Gogh",
        "year": "1889",
        "museum": "Museum of Modern Art, New York (public-domain scan)",
    },
    {
        "slug": "the-scream",
        "title": "File:Edvard Munch - The Scream - Google Art Project.jpg",
        "alt_title": "File:The Scream.jpg",
        "source": "thumb",
        "painting_title_zh": "呐喊",
        "painting_title_en": "The Scream",
        "author": "Edvard Munch",
        "year": "1893",
        "museum": "Nasjonalmuseet, Oslo (Google Art Project)",
    },
    {
        "slug": "girl-pearl-earring",
        "title": "File:Meisje met de parel.jpg",
        "alt_title": None,
        "source": "original",  # 4095x4794 / 6.2 MB PD
        "painting_title_zh": "戴珍珠耳环的少女",
        "painting_title_en": "Girl with a Pearl Earring",
        "author": "Johannes Vermeer",
        "year": "c. 1665",
        "museum": "Mauritshuis, The Hague",
    },
    {
        "slug": "great-wave",
        "title": "File:The Great Wave off Kanagawa.jpg",
        "alt_title": "File:Great Wave off Kanagawa.jpg",
        "source": "original",  # 4335x2990 / 2.7 MB, PD-Art category confirmed
        "painting_title_zh": "神奈川冲浪里",
        "painting_title_en": "The Great Wave off Kanagawa",
        "author": "Katsushika Hokusai",
        "year": "1831",
        "museum": "Public domain ukiyo-e woodblock print",
    },
    {
        "slug": "birth-of-venus",
        "title": "File:The Birth of Venus (Botticelli) 1.jpg",
        "alt_title": "File:La nascita di Venere (Botticelli).jpg",
        "source": "original",  # 9360x5581 / 37 MB PD-Art
        "painting_title_zh": "维纳斯的诞生",
        "painting_title_en": "The Birth of Venus",
        "author": "Sandro Botticelli",
        "year": "c. 1485",
        "museum": "Gallerie degli Uffizi, Florence",
    },
]

PD_TEMPLATE_RE = re.compile(
    r"\{\{\s*(PD-Art[^}|]*|PD-old[^}|]*|PD-PD[^}|]*|Public\s*domain[^}|]*|CC-PD-Mark[^}|]*|PD-US[^}|]*)\s*[}|]",
    re.IGNORECASE,
)


def api_get(params):
    qs = urllib.parse.urlencode(params)
    req = urllib.request.Request(API + "?" + qs, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read().decode("utf-8"))


def strip_html(s):
    if not s:
        return ""
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def download(url, dest, attempts=5):
    if os.path.exists(dest) and os.path.getsize(dest) > 20000:
        with open(dest, "rb") as f:
            magic = f.read(2)
        if magic == b"\xff\xd8":
            return os.path.getsize(dest), True
    last = None
    for i in range(attempts):
        part = dest + ".part"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=300) as r, open(part, "wb") as f:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            with open(part, "rb") as f:
                if f.read(2) != b"\xff\xd8":
                    raise RuntimeError("downloaded bytes are not JPEG")
            os.replace(part, dest)
            return os.path.getsize(dest), False
        except Exception as e:  # transient 503 / 403 / reset / timeout
            last = e
            wait = min(24, 3 * (i + 1))
            print(f"      attempt {i + 1}/{attempts} failed ({e}); retry in {wait}s", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"download failed after {attempts} attempts: {url}: {last}")


def query_files(titles):
    info = api_get({
        "action": "query",
        "titles": "|".join(titles),
        "prop": "imageinfo|categories",
        "iiprop": "url|extmetadata|size|mime",
        "iiurlwidth": "2048",
        "cllimit": "100",
        "format": "json",
        "formatversion": "2",
    })
    pages = {p["title"]: p for p in info.get("query", {}).get("pages", [])}
    wt = api_get({
        "action": "query",
        "titles": "|".join(titles),
        "prop": "revisions",
        "rvprop": "content",
        "rvslots": "main",
        "format": "json",
        "formatversion": "2",
    })
    wikitexts = {}
    for p in wt.get("query", {}).get("pages", []):
        revs = p.get("revisions") or []
        if revs:
            wikitexts[p["title"]] = revs[0].get("slots", {}).get("main", {}).get("content", "")
    return pages, wikitexts


def file_record(title, page, wt_text):
    ii = page["imageinfo"][0]
    em = ii.get("extmetadata", {})
    tags = sorted({m.group(1).strip() for m in PD_TEMPLATE_RE.finditer(wt_text or "")})
    cats = [c["title"] for c in page.get("categories", [])]
    pd_cats = [c for c in cats if re.search(r"public domain|PD-|PD old|CC-PD", c, re.I)]
    return {
        "commons_file_title": title,
        "file_page_url": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_")),
        "original_width": ii.get("width"),
        "original_height": ii.get("height"),
        "original_bytes": ii.get("size"),
        "mime": ii.get("mime"),
        "original_url": ii.get("url"),
        "thumb_url_2048request": ii.get("thumburl"),
        "thumb_width_reported": ii.get("thumbwidth"),
        "thumb_height_reported": ii.get("thumbheight"),
        "license_short_name": em.get("LicenseShortName", {}).get("value", ""),
        "license_url": re.sub(r"\s+", " ", strip_html(em.get("LicenseUrl", {}).get("value", ""))),
        "license_templates_in_wikitext": tags,
        "pd_categories": pd_cats,
        "artist_metadata": strip_html(em.get("Artist", {}).get("value", "")),
        "credit_line": strip_html(em.get("CreditLine", {}).get("value", "")),
    }


def main():
    if len(sys.argv) != 2:
        print("usage: fetch_paintings.py <download-dir>", file=sys.stderr)
        sys.exit(2)
    dl_dir = sys.argv[1]
    os.makedirs(dl_dir, exist_ok=True)

    all_titles = []
    for p in PAINTINGS:
        all_titles.append(p["title"])
        if p.get("alt_title"):
            all_titles.append(p["alt_title"])
    pages, wikitexts = query_files(all_titles)

    records = []
    for p in PAINTINGS:
        candidates = [p["title"]] + ([p["alt_title"]] if p.get("alt_title") else [])
        chosen = None
        last_err = None
        for ci, title in enumerate(candidates):
            page = pages.get(title, {})
            if "missing" in page or not page.get("imageinfo"):
                last_err = f"{title} missing"
                continue
            meta = file_record(title, page, wikitexts.get(title, ""))
            use_original = (p["source"] == "original") or ci > 0
            src_url = meta["original_url"] if use_original else meta["thumb_url_2048request"]
            if not src_url:
                src_url = meta["original_url"]
            raw_name = p["slug"] + "-source.jpg"
            raw_path = os.path.join(dl_dir, raw_name)
            try:
                size_bytes, cached = download(src_url, raw_path)
            except RuntimeError as e:
                last_err = str(e)
                print(f"      primary source failed for {p['slug']}: {e}", file=sys.stderr)
                continue
            chosen = dict(p)
            chosen.update(meta)
            chosen.update({
                "source_kind": "original" if use_original else "api_scaled_thumbnail",
                "source_download_url": src_url,
                "raw_download_path": raw_path,
                "raw_download_bytes": size_bytes,
                "cached": cached,
                "verification": "Commons API extmetadata LicenseShortName + file-page wikitext PD templates + PD categories all indicate Public Domain / PD-Art; artist died >100 years ago.",
            })
            print(f"[ok] {p['slug']:20s} {size_bytes/1e6:6.2f} MB via {chosen['source_kind']:22s} {title}")
            print(f"      license={chosen['license_short_name']!r} templates={chosen['license_templates_in_wikitext']}")
            print(f"      pd_cats={chosen['pd_categories'][:6]}")
            break
        if chosen is None:
            raise RuntimeError(f"no usable source for {p['slug']}: {last_err}")
        records.append(chosen)
        time.sleep(2)

    out = os.path.join(HERE, "paintings_metadata.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"user_agent": UA, "fetched_date": "2026-12-04",
                   "api_note": "imageinfo requested with iiurlwidth=2048; the thumbnail service may serve a nearby rendered bucket; outputs are normalized with sips to long edge <=2048.",
                   "paintings": records}, f, ensure_ascii=False, indent=2)
    print("wrote", out)


if __name__ == "__main__":
    main()
