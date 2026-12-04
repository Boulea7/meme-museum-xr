#!/usr/bin/env python3
"""Prepare all non-painting web assets for Meme Museum XR.

  * PBR texture maps (Poly Haven CC0, from the local CC0 library and the
    curated fetch in tools/env_polyhaven_metadata.json): resize to 1024 with
    macOS sips, re-encode JPEG; color maps are converted to sRGB.
  * 1K indoor HDRIs: byte copies.
  * glTF model packs: packed into self-contained GLB via tools/pack_glb.py.
  * Audio: copy CC0 OGGs with project slugs; transcode CC0 WAV/MP3 to Ogg.

Writes tools/delivery_manifest.json (one record per delivered file with full
provenance). Run: python3 -I tools/prepare_web_assets.py
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

# Repository root is the parent of this script's directory (tools/); override
# with MEME_MUSEUM_ROOT for a packaged copy.
PROJ = os.environ.get("MEME_MUSEUM_ROOT") or str(Path(__file__).resolve().parents[1])
# The curated CC0 asset library is a sibling checkout on the authoring machine.
# On any other machine point PICO_ASSET_LIBRARY at its clone; the default is
# ~/Developer/Personal/pico-asset-library (home-directory derived, no user name).
LIB = os.environ.get(
    "PICO_ASSET_LIBRARY",
    str(Path.home() / "Developer" / "Personal" / "pico-asset-library"),
)
TOOLS = os.path.join(PROJ, "tools")
ENV_OUT = os.path.join(PROJ, "web", "art", "env")
MODEL_OUT = os.path.join(PROJ, "web", "art", "models")
AUDIO_OUT = os.path.join(PROJ, "web", "audio")
SRGB_ICC = "/System/Library/ColorSync/Profiles/sRGB Profile.icc"
CC0_URL = "https://creativecommons.org/publicdomain/zero/1.0/legalcode"

os.makedirs(ENV_OUT, exist_ok=True)
os.makedirs(MODEL_OUT, exist_ok=True)
os.makedirs(AUDIO_OUT, exist_ok=True)

ph_meta = json.load(open(os.path.join(TOOLS, "env_polyhaven_metadata.json"), encoding="utf-8"))
ph_raw = {}
for a in ph_meta["assets"]:
    ph_raw[(a["asset_id"], a.get("map"))] = a["raw_path"]

entries = []


def rel_proj(p):
    return os.path.relpath(p, PROJ).replace(os.sep, "/")


def add_entry(path, category, title, title_zh, author, source_url, license_name,
              modifications, license_url=CC0_URL):
    entries.append({
        "path": rel_proj(path),
        "category": category,
        "title": title,
        "title_zh": title_zh,
        "author": author,
        "source_url": source_url,
        "license": license_name,
        "license_url": license_url,
        "modifications": modifications,
        "size_bytes": os.path.getsize(path),
    })


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(f"cmd failed: {' '.join(cmd)}\n{p.stderr}")
    return p.stdout


def sips_dims(path):
    out = run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", path])
    w = h = None
    for line in out.splitlines():
        line = line.strip()
        if line.startswith("pixelWidth:"):
            w = int(line.split(":", 1)[1])
        elif line.startswith("pixelHeight:"):
            h = int(line.split(":", 1)[1])
    return w, h


def process_texture(src, dst, role):
    if role == "color":
        cmd = ["sips", "-Z", "1024", "-s", "format", "jpeg", "-s", "formatOptions", "84",
               "-m", SRGB_ICC, src, "--out", dst]
        mod = ("Resized to 1024px long edge with macOS sips; re-encoded JPEG quality 84; "
               "color-managed/tagged to sRGB IEC61966-2.1; pixels otherwise unchanged.")
    else:
        q = "88"
        cmd = ["sips", "-Z", "1024", "-s", "format", "jpeg", "-s", "formatOptions", q,
               src, "--out", dst]
        mod = (f"Resized to 1024px long edge with macOS sips; re-encoded JPEG quality {q}; "
               "data map (normal/roughness), no color conversion; pixels otherwise unchanged.")
    run(cmd)
    w, h = sips_dims(dst)
    assert max(w, h) <= 1024, (dst, w, h)
    return mod


# ---------------------------------------------------------------- textures
TEXTURE_GROUPS = [
    {
        "out_base": "floor-marble-cream",
        "title": "Cream Marble Tile Floor — color/normal/roughness maps (Marble 01)",
        "title_zh": "奶油色大理石地砖 PBR 贴图（Marble 01）",
        "author": "Rob Tuytel",
        "source_url": "https://polyhaven.com/a/marble_01",
        "source_dir": f"{LIB}/polyhaven/textures/marble_01",
        "files": {"color": "marble_01_diff_2k.jpg",
                  "normal": "marble_01_nor_gl_2k.jpg",
                  "rough": "marble_01_rough_2k.jpg"},
    },
    {
        "out_base": "floor-terrazzo-warm",
        "title": "Warm Terrazzo Tile Floor — color/normal/roughness maps (Terrazzo Tiles)",
        "title_zh": "暖色水磨石地砖 PBR 贴图（Terrazzo Tiles）",
        "author": "Amal Kumar",
        "source_url": "https://polyhaven.com/a/terrazzo_tiles",
        "source_dir": f"{LIB}/polyhaven/textures/terrazzo_tiles",
        "files": {"color": "terrazzo_tiles_diff_2k.jpg",
                  "normal": "terrazzo_tiles_nor_gl_2k.jpg",
                  "rough": "terrazzo_tiles_rough_2k.jpg"},
    },
    {
        "out_base": "floor-oak-light",
        "title": "Light Oak Plank Floor — color/normal/roughness maps (Laminate Floor 02)",
        "title_zh": "浅色橡木地板 PBR 贴图（Laminate Floor 02）",
        "author": "Dario Barresi; Charlotte Baglioni",
        "source_url": "https://polyhaven.com/a/laminate_floor_02",
        "ph_id": "laminate_floor_02",
        "files": {"color": ("ph", "color"), "normal": ("ph", "normal"), "rough": ("ph", "rough")},
    },
    {
        "out_base": "wall-stucco-warm-white",
        "title": "Warm White Fine Stucco Wall — color/normal/roughness maps (White Stucco)",
        "title_zh": "暖白色细灰泥墙面 PBR 贴图（White Stucco）",
        "author": "Amal Kumar",
        "source_url": "https://polyhaven.com/a/white_stucco",
        "ph_id": "white_stucco",
        "files": {"color": ("ph", "color"), "normal": ("ph", "normal"), "rough": ("ph", "rough")},
    },
]

ROLE_SUFFIX = {"color": "color", "normal": "normal", "rough": "rough"}

for grp in TEXTURE_GROUPS:
    for role, spec in grp["files"].items():
        if isinstance(spec, tuple) and spec[0] == "ph":
            src = ph_raw[(grp["ph_id"], spec[1])]
        else:
            src = os.path.join(grp["source_dir"], spec)
        assert os.path.exists(src), src
        dst = os.path.join(ENV_OUT, f"{grp['out_base']}_{ROLE_SUFFIX[role]}.jpg")
        mod = process_texture(src, dst, role)
        role_title = {"color": "albedo/color", "normal": "OpenGL normal", "rough": "roughness"}[role]
        add_entry(dst, "env-texture",
                  f"{grp['title'].split(' — ')[0]} ({role_title})",
                  f"{grp['title_zh'].split('（')[0]} — { {'color':'颜色','normal':'法线','rough':'粗糙度'}[role] }图",
                  grp["author"], grp["source_url"], "CC0-1.0", mod)
        print(f"[tex] {os.path.basename(dst):42s} {os.path.getsize(dst)/1024:7.1f} KiB")

# ---------------------------------------------------------------- HDRIs
HDR_JOBS = [
    {
        "dst": "hdri-sculpture-exhibition-1k.hdr",
        "src": f"{LIB}/polyhaven/hdri/sculpture_exhibition/sculpture_exhibition_1k.hdr",
        "title": "Sculpture Exhibition interior HDRI (1K Radiance)",
        "title_zh": "雕塑展厅室内 HDRI（1K）",
        "author": "Oliksiy Yakovlyev",
        "source_url": "https://polyhaven.com/a/sculpture_exhibition",
        "mod": "Byte-for-byte copy of the CC0 1024x512 Radiance HDR (MD5 verified against Poly Haven API).",
    },
    {
        "dst": "hdri-white-studio-06-1k.hdr",
        "src": ph_raw[("white_studio_06", "hdr")],
        "title": "White Studio 06 soft interior HDRI (1K Radiance, alternate IBL)",
        "title_zh": "白色摄影棚柔和室内 HDRI（1K，备选 IBL）",
        "author": "Grzegorz Wronkowski",
        "source_url": "https://polyhaven.com/a/white_studio_06",
        "mod": "Byte-for-byte copy of the CC0 1024x512 Radiance HDR.",
    },
]
for j in HDR_JOBS:
    dst = os.path.join(ENV_OUT, j["dst"])
    shutil.copyfile(j["src"], dst)
    add_entry(dst, "env-hdri", j["title"], j["title_zh"], j["author"], j["source_url"],
              "CC0-1.0", j["mod"])
    print(f"[hdr] {j['dst']:42s} {os.path.getsize(dst)/1e6:6.2f} MB")

# ---------------------------------------------------------------- models
PACKER = os.path.join(TOOLS, "pack_glb.py")
MODEL_JOBS = [
    {
        "src": f"{LIB}/polyhaven/models/painted_wooden_bench/painted_wooden_bench_1k.gltf",
        "dst": "bench-painted-wooden.glb",
        "title": "Painted Wooden Bench (museum bench, PBR 1K)",
        "title_zh": "彩绘木质博物馆长椅（PBR 1K）",
        "author": "Kirill Sannikov",
        "source_url": "https://polyhaven.com/a/painted_wooden_bench",
        "mod": "Packed the upstream glTF + .bin + 3 embedded 1K JPG maps into one self-contained GLB with tools/pack_glb.py; geometry and texture pixels unchanged.",
    },
    {
        "src": f"{LIB}/polyhaven/models/marble_bust_01/marble_bust_01_1k.gltf",
        "dst": "bust-marble.glb",
        "title": "Marble Bust 01 (museum sculpture prop, PBR 1K)",
        "title_zh": "大理石半身像（博物馆雕塑道具，PBR 1K）",
        "author": "Rico Cilliers",
        "source_url": "https://polyhaven.com/a/marble_bust_01",
        "mod": "Packed the upstream glTF + .bin + 3 1K JPG maps into one self-contained GLB with tools/pack_glb.py; geometry and texture pixels unchanged.",
    },
    {
        "src": f"{LIB}/polyhaven/models/potted_plant_02/potted_plant_02_1k.gltf",
        "dst": "plant-potted-02.glb",
        "title": "Potted Plant 02 (gallery greenery, PBR 1K)",
        "title_zh": "盆栽植物 02（画廊绿植，PBR 1K）",
        "author": "Rico Cilliers",
        "source_url": "https://polyhaven.com/a/potted_plant_02",
        "mod": "Packed the upstream glTF + .bin + 6 1K JPG maps (pot + leaves) into one self-contained GLB with tools/pack_glb.py; geometry and texture pixels unchanged.",
    },
    {
        "src": f"{LIB}/kenney/city-kit-suburban/models/glb format/planter.glb",
        "dst": "plant-planter-kenney.glb",
        "title": "Low-poly Planter with Shrub (City Kit Suburban)",
        "title_zh": "低多边形盆栽灌木（Kenney 郊区城市包）",
        "author": "Kenney (Kenney Vleugels)",
        "source_url": "https://kenney.nl/assets/city-kit-suburban",
        "mod": "Re-packed the Kenney GLB whose colormap.png was an external relative URI into a self-contained GLB with tools/pack_glb.py (atlas embedded); geometry and texture unchanged. Original pack License.txt is CC0 1.0.",
        "license": "CC0-1.0 (Kenney, https://kenney.nl/assets/city-kit-suburban)",
        "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
    },
]
for j in MODEL_JOBS:
    dst = os.path.join(MODEL_OUT, j["dst"])
    run([sys.executable, "-I", PACKER, j["src"], dst])
    add_entry(dst, "model", j["title"], j["title_zh"], j["author"], j["source_url"],
              j.get("license", "CC0-1.0"), j["mod"], j.get("license_url", CC0_URL))
    print(f"[glb] {j['dst']:42s} {os.path.getsize(dst)/1024:7.1f} KiB")

# ---------------------------------------------------------------- audio
AUDIO_JOBS = [
    ("ambience-gallery-loop.ogg",
     "audio/opengameart/ambient-atmosphere/sfx-loops/ambient_01.ogg", "copy",
     "Soft ambient loop — ambient_01 from '30 CC0 SFX Loops'",
     "柔和展厅环境循环（30 CC0 SFX Loops / ambient_01）",
     "rubberduck", "https://opengameart.org/content/30-cc0-sfx-loops",
     "Copied unchanged from the local CC0 library and renamed to a project slug; Ogg Vorbis 48 kHz stereo, 8.2 s loop."),
    ("hint-wind-chime.ogg",
     "audio/freesound/gentle-notification/708025_soup-underscore_wooden-wind-chime-in-breeze-sfx_hq.ogg", "copy",
     "Wooden Wind Chime in Breeze SFX (inactivity hint)",
     "微风木质风铃（闲置提示音）",
     "Soup_UnderScore", "https://freesound.org/people/Soup_UnderScore/sounds/708025/",
     "Copied unchanged (HQ Ogg Vorbis preview) and renamed to a project slug; CC0 on Freesound."),
    ("restore-chime-tree.ogg",
     "audio/freesound/gentle-notification/418164_johnnyguitar01_gentle-chime-tree-wav_hq.ogg", "copy",
     "Gentle Chime Tree (painting restored)",
     "轻柔风铃树（画作修复成功）",
     "johnnyguitar01", "https://freesound.org/people/johnnyguitar01/sounds/418164/",
     "Copied unchanged (HQ Ogg Vorbis preview) and renamed to a project slug; CC0 on Freesound."),
    ("certificate-little-bell.ogg",
     "audio/freesound/gentle-notification/846674_nikoletb_little-bell_hq.ogg", "copy",
     "Little Bell (certificate awarded)",
     "小铃铛（获得修复证书）",
     "NikoletB", "https://freesound.org/people/NikoletB/sounds/846674/",
     "Copied unchanged (HQ Ogg Vorbis preview) and renamed to a project slug; CC0 on Freesound."),
    ("restore-kalimba-two-notes.ogg",
     "audio/opengameart/gentle-notification/kalimba-two-notes.wav", "ogg",
     "Kalimba Two Notes (restore confirmation)",
     "卡林巴双音（修复确认）",
     "railkill", "https://opengameart.org/content/kalimba-two-notes",
     "Transcoded from 24-bit WAV to Ogg Vorbis (native ffmpeg encoder, quality 4) with ffmpeg and renamed; no content edits; CC0 on OpenGameArt."),
    ("restore-completion-stinger.ogg",
     "audio/opengameart/gentle-notification/completion-task.mp3", "ogg",
     "Completion Sound (success stinger)",
     "完成提示音（成功短句）",
     "haeldb", "https://opengameart.org/content/completion-sound",
     "Transcoded from MP3 to Ogg Vorbis (native ffmpeg encoder, quality 4) with ffmpeg and renamed; no content edits. The OpenGameArt page offers the file under CC0 and OGA-BY 3.0; used under CC0."),
    ("ui-tick.ogg",
     "kenney/ui-audio/Audio/click1.ogg", "copy",
     "UI Click 1 (Kenney UI Audio)",
     "界面点击滴答（Kenney UI Audio）",
     "Kenney (Kenney Vleugels)", "https://kenney.nl/assets/ui-audio",
     "Copied unchanged from the Kenney CC0 pack and renamed to a project slug; pack License.txt is CC0 1.0."),
    ("ui-confirm.ogg",
     "kenney/interface-sounds/Audio/confirmation_001.ogg", "copy",
     "Confirmation 001 (Kenney Interface Sounds)",
     "界面确认音（Kenney Interface Sounds）",
     "Kenney (Kenney Vleugels)", "https://kenney.nl/assets/interface-sounds",
     "Copied unchanged from the Kenney CC0 pack and renamed to a project slug; pack License.txt is CC0 1.0."),
    ("blob-pluck.ogg",
     "kenney/interface-sounds/Audio/pluck_001.ogg", "copy",
     "Pluck 001 (blob pinch/pop)",
     "黄团拨弦短音（捏取反馈）",
     "Kenney (Kenney Vleugels)", "https://kenney.nl/assets/interface-sounds",
     "Copied unchanged from the Kenney CC0 pack and renamed to a project slug; playful one-shot for blob interactions."),
    ("blob-pop.ogg",
     "kenney/interface-sounds/Audio/drop_002.ogg", "copy",
     "Drop 002 (soft blob boing/pop)",
     "柔和啵/弹跳音（黄团反馈）",
     "Kenney (Kenney Vleugels)", "https://kenney.nl/assets/interface-sounds",
     "Copied unchanged from the Kenney CC0 pack and renamed to a project slug; used as a soft boing/pop substitute; 黄团 giggles themselves are synthesized with Web Audio at runtime."),
]

for i in range(1, 5):
    AUDIO_JOBS.append((
        f"ding-step-{i}.ogg",
        f"audio/opengameart/gentle-notification/bell-ding-{i}.wav", "ogg",
        f"Bell Ding {i} (order-lighting step {i})",
        f"铃铛叮声 {i}（顺序点亮第 {i} 步）",
        "pwl", "https://opengameart.org/content/bell-dingschimes",
        f"Transcoded bell-ding-{i}.wav to Ogg Vorbis (native ffmpeg encoder, quality 4) with ffmpeg and renamed; no content edits; CC0 on OpenGameArt (Bell Ding Schimes).",
    ))

for dst_name, src_rel, mode, title, zh, author, url, mod in AUDIO_JOBS:
    src = os.path.join(LIB, src_rel)
    assert os.path.exists(src), src
    dst = os.path.join(AUDIO_OUT, dst_name)
    if mode == "copy":
        shutil.copyfile(src, dst)
    else:
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
             "-c:a", "vorbis", "-strict", "-2", "-q:a", "4", dst])
    add_entry(dst, "audio", title, zh, author, url, "CC0-1.0", mod)
    print(f"[aud] {dst_name:38s} {os.path.getsize(dst)/1024:7.1f} KiB ({mode})")

manifest = {"generated_date": "2026-12-04",
            "note": "Delivered environment/model/audio files with provenance. Paintings are merged by tools/build_credits.py from tools/paintings_metadata.json.",
            "entries": entries}
out = os.path.join(TOOLS, "delivery_manifest.json")
json.dump(manifest, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
total = sum(e["size_bytes"] for e in entries)
print(f"\ndelivery manifest: {len(entries)} files, {total/1e6:.2f} MB -> {out}")
