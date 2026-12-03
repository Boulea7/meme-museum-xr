#!/usr/bin/env python3
"""Probe Wikimedia Commons file candidates and print imageinfo + license metadata.

Run with: python3 -I tools/commons_probe.py
Only uses the Python standard library. Sends a descriptive generic User-Agent.
"""
import json
import sys
import urllib.parse
import urllib.request

UA = "MemeMuseumAssetFetcher/0.1 (open-source game; asset sourcing)"
API = "https://commons.wikimedia.org/w/api.php"

CANDIDATES = {
    "mona-lisa": [
        "File:Mona Lisa, by Leonardo da Vinci, from C2RMF retouched.jpg",
        "File:Mona_Lisa.jpg",
        "File:Mona Lisa (La Gioconda).jpg",
    ],
    "starry-night": [
        "File:Vincent van Gogh - The Starry Night - Google Art Project.jpg",
        "File:Van Gogh - Starry Night - Google Art Project.jpg",
        "File:The Starry Night.jpg",
    ],
    "the-scream": [
        "File:Edvard Munch - The Scream - Google Art Project.jpg",
        "File:The Scream.jpg",
        "File:Edvard Munch, The Scream, 1893.jpg",
    ],
    "girl-pearl-earring": [
        "File:Johannes Vermeer - Girl with a Pearl Earring - Google Art Project.jpg",
        "File:Meisje met de parel.jpg",
        "File:Girl with a Pearl Earring.jpg",
    ],
    "great-wave": [
        "File:The Great Wave off Kanagawa.jpg",
        "File:Great Wave off Kanagawa.jpg",
        "File:The Great Wave off Kanagawa (Kanagawa-oki nami-ura).jpg",
    ],
    "birth-of-venus": [
        "File:Sandro Botticelli - The Birth of Venus - Google Art Project.jpg",
        "File:Botticelli - Birth of Venus - Uffizi.jpg",
        "File:The Birth of Venus by Sandro Botticelli.jpg",
    ],
}


def api_get(params):
    qs = urllib.parse.urlencode(params)
    req = urllib.request.Request(API + "?" + qs, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def strip_html(s):
    if not s:
        return ""
    import re
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def main():
    titles = [t for ts in CANDIDATES.values() for t in ts]
    data = api_get({
        "action": "query",
        "titles": "|".join(titles),
        "prop": "imageinfo|categories",
        "iiprop": "url|extmetadata|size|mime",
        "iiurlwidth": "2048",
        "cllimit": "50",
        "format": "json",
        "formatversion": "2",
    })
    pages = {p["title"]: p for p in data.get("query", {}).get("pages", [])}
    for slug, ts in CANDIDATES.items():
        print("=" * 100)
        print("SLUG:", slug)
        for t in ts:
            p = pages.get(t)
            if not p:
                print("  MISSING PAGE:", t)
                continue
            if "missing" in p:
                print("  [missing]", t)
                continue
            ii = (p.get("imageinfo") or [{}])[0]
            em = ii.get("extmetadata", {})
            lic = em.get("LicenseShortName", {}).get("value", "")
            lic_url = em.get("LicenseUrl", {}).get("value", "")
            artist = strip_html(em.get("Artist", {}).get("value", ""))[:120]
            year = strip_html(em.get("DateTime", {}).get("value", "") or em.get("Year", {}).get("value", ""))[:80]
            cats = [c["title"] for c in p.get("categories", [])]
            pd_cats = [c for c in cats if any(k in c.lower() for k in ("public domain", "pd-", "pd ", "creative commons"))]
            print(f"  TITLE: {t}")
            print(f"    size={ii.get('width')}x{ii.get('height')} mime={ii.get('mime')} bytes={ii.get('size')}")
            print(f"    license={lic!r} url={lic_url!r}")
            print(f"    artist={artist!r} year={year!r}")
            print(f"    url={ii.get('url')}")
            print(f"    thumb2048={ii.get('thumburl')}")
            print(f"    pd-ish cats={pd_cats[:12]}")


if __name__ == "__main__":
    main()
