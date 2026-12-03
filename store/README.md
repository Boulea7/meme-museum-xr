# Store materials / 提交物料

This folder holds the PICO Vibe Lab and PICO Space Program marketing assets for
**Meme Museum: Blob Restorer / 抽象名画馆 · 黄团修复师**. All committed assets
are original to this project and were regenerated on 2026-12-04 from the game's
own yellow-blob vector mark and real gameplay captures; no Vibe Lab starter
"Hello Space" template artwork remains in the shipped set.

## Contents

| File | Spec | Content |
| --- | --- | --- |
| `icon-1024.jpg` | 1024×1024 JPG, ≤ 4 MiB, sRGB, no EXIF | Original blob mascot in the teal liquid-glass icon |
| `poster-2560x1440.jpg` | 2560×1440 (16:9) JPG, ≤ 5 MiB | Wide poster: bilingual title, feature chips, real find-puzzle frame |
| `detail-1.jpg` | 2560×1440 JPG, ≤ 5 MiB | Title / hook frame |
| `detail-2.jpg` | 2560×1440 JPG, ≤ 5 MiB | Six-painting gallery and tutorial |
| `detail-3.jpg` | 2560×1440 JPG, ≤ 5 MiB | Mona Lisa find-blob puzzle (60 px hit markers) |
| `detail-4.jpg` | 2560×1440 JPG, ≤ 5 MiB | Starry Night light-sequence puzzle |
| `detail-5.jpg` | 2560×1440 JPG, ≤ 5 MiB | The Scream tile-swap puzzle |
| `detail-6.jpg` | 2560×1440 JPG, ≤ 5 MiB | Restoration certificate |
| `detail-7.jpg` | 2560×1440 JPG, ≤ 5 MiB | Finale share card, all six restored (18/18 stars) |
| `square-poster-1024.jpg` | 1024×1024 JPG, ≤ 5 MiB | Space Program square poster with icon + bilingual title |
| `source/icon-source-1024.png` | 1024×1024 RGBA PNG | Original blob mark, alpha margins ≥ 18% on every side |

The in-package launcher assets are not in this folder: `../app/src/main/res/`
contains the `PXRC-Package-R1001` three-layer PNG icon
(`drawable/icon_3d_layer_{0,1,2}.png`), the matching SDF/depth masks
(`drawable/icon_3d_sdf_{0,1,2}.png`), the flat `mipmap-xxxhdpi/ic_spatial_launcher.png`,
and the `icon_3d_list` / `icon_sdf_list` arrays in
`values/drawables_3d.xml`. The suffix convention matches the official PICO icon
tool and the proven template: **`layer_0` is the opaque inscribed-circle
background** (the R1001 alpha == 255 redline layer), `layer_1` is the middle
glass plate/ring, and `layer_2` is the front mark; the XML arrays list the stack
as `[layer_2, layer_1, layer_0]`.

## Regenerate the icon set from the source mark

```sh
# Pillow is required (the system python3 may not have it):
python3 -m venv /tmp/mm-venv && /tmp/mm-venv/bin/pip install pillow

# store/source/icon-source-1024.png is the committed transparent blob source.
/tmp/mm-venv/bin/python -I tools/make_icon.py --accent '#2E7D7B'
```

`make_icon.py` produces the upload JPG, the flat launcher PNG, the three R1001
color layers, the three signed-distance masks and `drawables_3d.xml`, then
verifies the PXRC redline (1024×1024 and every pixel inside the inscribed circle
of `icon_3d_layer_0.png` has alpha == 255) and the JPG byte limit. The accent
`#2E7D7B` is the game's teal (`--teal` in `web/style.css`).

The source mark was rendered from the same inline blob SVG used by the title
card, at 880/1024 px on a transparent canvas; a corner flood-fill removed the
capture background while preserving the internal white eye highlights.

## Regenerate the wide and square posters

```sh
/tmp/mm-venv/bin/python -I tools/make_poster.py \
  --screenshot /path/to/real-2560x1440-find-shot.png \
  --title "抽象名画馆 · 黄团修复师" \
  --title-en "Meme Museum: Blob Restorer"
```

Defaults already carry the Meme Museum Chinese/English titles, subtitle and
caption, so `python -I tools/make_poster.py --screenshot <shot>` is enough. The
script writes `poster-2560x1440.jpg`, a captioned `detail-1.jpg` and
`square-poster-1024.jpg`, re-encodes below the 5 MiB limit and checks exact
pixel dimensions. Titles auto-fit the left column / square width.

The seven `detail-1..7.jpg` files are the raw gameplay captures (without the
poster caption frame): the web core was driven in headless Chromium at
1280×720 CSS pixels with `deviceScaleFactor: 2` and captured via
`Page.captureScreenshot`, giving exact 2560×1440 PNGs, then converted to JPEG
(quality ~90, 4:2:0, no EXIF) with Pillow. The capture order is the narrative
order listed in the contents table; the finale shot is taken after driving all
six puzzles through their real completion logic so the share card reads 18/18.

The script uses the bundled OFL font `../tools/fonts/NotoSansSC-VF.ttf`
(Noto Sans SC, SIL OFL 1.1, license alongside the font) so Chinese title text
renders deterministically offline.

## Validate before submission

```sh
python3 -I tools/vibelab_check.py          # manifest + media + static rules
python3 -I -m unittest discover -s tools   # checker unit suite
JAVA_HOME=$HOME/.local/share/mise/installs/java/temurin-17 \
  ./gradlew --offline assembleRelease      # cloud-equivalent release APK
```

After the release build the checker auto-detects
`app/build/outputs/apk/release/app-release-unsigned.apk` and also runs the
`zipalign -P 16` / ELF 16 KB alignment checks (or pass `--apk ...` explicitly).
The remaining optional step is a real-headset photo/video pass on a PICO device
(the automated capture above is the 2D Web core at the store resolution; the
R1001 icon layers are verified by the pipeline redline check).
