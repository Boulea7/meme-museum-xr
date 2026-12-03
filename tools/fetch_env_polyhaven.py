#!/usr/bin/env python3
"""Fetch curated CC0 environment assets from Poly Haven (textures + HDRI).

Poly Haven publishes every asset under CC0 1.0 Universal
(https://polyhaven.com/license). This script:
  * reads the assets index for author metadata;
  * resolves exact file URLs via the /files/<id> API;
  * downloads the chosen 2K JPG PBR maps and the 1K HDRI into the
    untrusted working directory passed as argv[1];
  * writes tools/env_polyhaven_metadata.json.

Run: python3 -I tools/fetch_env_polyhaven.py <download-dir>
Stdlib only.
"""
import json
import os
import sys
import time
import urllib.request

UA = "MemeMuseumAssetFetcher/0.1 (open-source game; asset sourcing)"
API = "https://api.polyhaven.com"
HERE = os.path.dirname(os.path.abspath(__file__))

# Curated picks for the calm bright museum gallery.
TEXTURES = [
    {
        "id": "laminate_floor_02",
        "role": "floor",
        "maps": ["Diffuse", "nor_gl", "Rough"],
        "res": "2k",
        "web_base": "env/floor-oak-light",
        "title_zh": "浅色橡木复合地板 PBR",
        "title_en": "Light Oak Plank Floor (Laminate Floor 02)",
    },
    {
        "id": "white_stucco",
        "role": "wall",
        "maps": ["Diffuse", "nor_gl", "Rough"],
        "res": "2k",
        "web_base": "env/wall-stucco-warm-white",
        "title_zh": "暖白色细灰泥墙面 PBR",
        "title_en": "Warm White Fine Stucco Plaster Wall (White Stucco)",
    },
]
HDRIS = [
    {
        "id": "sculpture_exhibition",
        "res": "1k",
        "web_path": "env/hdri-sculpture-exhibition-1k.hdr",
        "title_zh": "雕塑展厅室内 HDRI",
        "title_en": "Sculpture Exhibition interior HDRI",
    },
    {
        "id": "white_studio_06",
        "res": "1k",
        "web_path": "env/hdri-white-studio-06-1k.hdr",
        "title_zh": "白色摄影棚柔和室内 HDRI（备选光照）",
        "title_en": "White Studio 06 soft interior HDRI (alternate lighting)",
    },
]


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read().decode("utf-8"))


def download(url, dest, attempts=5):
    if os.path.exists(dest) and os.path.getsize(dest) > 10000:
        return os.path.getsize(dest)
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
            os.replace(part, dest)
            return os.path.getsize(dest)
        except Exception as e:
            last = e
            wait = min(24, 3 * (i + 1))
            print(f"   retry {i+1}/{attempts} {url.split('/')[-1]}: {e}; wait {wait}s", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"download failed {url}: {last}")


def main():
    if len(sys.argv) != 2:
        print("usage: fetch_env_polyhaven.py <download-dir>", file=sys.stderr)
        sys.exit(2)
    dl = sys.argv[1]
    os.makedirs(dl, exist_ok=True)

    index = get_json(f"{API}/assets?type=textures")
    hdri_index = get_json(f"{API}/assets?type=hdris")
    records = []

    for t in TEXTURES:
        files = get_json(f"{API}/files/{t['id']}")
        meta = index.get(t["id"], {})
        authors = meta.get("authors") or []
        for mapname in t["maps"]:
            entry = files.get(mapname, {}).get(t["res"], {}).get("jpg")
            if not entry:
                raise RuntimeError(f"no jpg {mapname} {t['res']} for {t['id']}")
            url = entry["url"]
            fname = url.rsplit("/", 1)[-1]
            dest = os.path.join(dl, fname)
            size = download(url, dest)
            map_slug = {"Diffuse": "color", "nor_gl": "normal", "Rough": "rough"}[mapname]
            records.append({
                "kind": "texture-map",
                "asset_id": t["id"],
                "map": map_slug,
                "role": t["role"],
                "title": t["title_en"],
                "title_zh": t["title_zh"],
                "author": "; ".join(authors) if authors else "Poly Haven contributors",
                "source_url": f"https://polyhaven.com/a/{t['id']}",
                "download_url": url,
                "license": "CC0-1.0",
                "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
                "raw_path": dest,
                "raw_bytes": size,
                "web_target_base": t["web_base"],
                "resolution": t["res"],
                "md5": entry.get("md5"),
            })
            print(f"[tex] {t['id']}/{map_slug:6s} {size/1e6:5.2f} MB {fname}")
        time.sleep(1)

    for h in HDRIS:
        files = get_json(f"{API}/files/{h['id']}")
        meta = hdri_index.get(h["id"], {})
        authors = meta.get("authors") or []
        entry = files["hdri"][h["res"]]["hdr"]
        url = entry["url"]
        fname = url.rsplit("/", 1)[-1]
        dest = os.path.join(dl, fname)
        size = download(url, dest)
        records.append({
            "kind": "hdri",
            "asset_id": h["id"],
            "map": "hdr",
            "role": "environment-lighting",
            "title": h["title_en"],
            "title_zh": h["title_zh"],
            "author": "; ".join(authors) if authors else "Poly Haven contributors",
            "source_url": f"https://polyhaven.com/a/{h['id']}",
            "download_url": url,
            "license": "CC0-1.0",
            "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
            "raw_path": dest,
            "raw_bytes": size,
            "web_target": h["web_path"],
            "resolution": h["res"],
            "md5": entry.get("md5"),
        })
        print(f"[hdr] {h['id']:22s} {size/1e6:5.2f} MB {fname}")
        time.sleep(1)

    out = os.path.join(HERE, "env_polyhaven_metadata.json")
    json.dump({"license": "CC0-1.0", "license_note": "All Poly Haven assets are dedicated to the public domain under CC0 1.0.",
               "fetched_date": "2026-12-04", "assets": records},
              open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("wrote", out)


if __name__ == "__main__":
    main()
