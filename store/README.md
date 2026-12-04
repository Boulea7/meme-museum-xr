# Store materials / 提交物料

This folder holds the PICO Vibe Lab and PICO Space Program marketing assets for
**Meme Museum: Blob Restorer / 抽象名画馆 · 黄团修复师**. All committed assets
are original to this project and were regenerated on 2026-12-04 from the game's
own yellow-blob vector mark and real gameplay captures; no Vibe Lab starter
"Hello Space" template artwork remains in the shipped set.

## Contents

| File | Spec | Content |
| --- | --- | --- |
| `icon-1024.jpg` | 1024×1024 JPG, ≤ 4 MiB, sRGB, no EXIF | Original blob mascot auto-fitted inside one teal glass card on the R1001 circle |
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
background** (the R1001 alpha == 255 redline layer, unchanged liquid-glass
disk), `layer_1` is the single brand-accent glass card (576×392 at canvas box
`(224,316)-(800,708)`, radius 100; the old orbit ring + near-white plate stack
was removed because the oversized blob overflowed it), and `layer_2` is the
front mark auto-fitted onto that card; the XML arrays list the stack as
`[layer_2, layer_1, layer_0]`.

## Regenerate the icon set from the source mark

```sh
# Pillow is required (the system python3 may not have it); any Pillow venv works,
# e.g. the template venv: ~/Developer/Personal/vibelab-starter/.venv/bin/python
python3 -m venv /tmp/mm-venv && /tmp/mm-venv/bin/pip install pillow

# store/source/icon-source-1024.png is the committed transparent blob source
# (the original mascot, not a re-drawn mark). The card uses the game teal
# #2E7D7B (web/style.css --teal, the same accent as the poster badges/buttons).
/tmp/mm-venv/bin/python -I tools/make_icon.py --accent '#2E7D7B'

# Re-measure the saved front layer against the card box (must end check: OK / -> PASS):
/tmp/mm-venv/bin/python -I tools/make_icon.py --check
```

`make_icon.py` (ported from vibelab-starter commit 3c212da) produces the upload
JPG, the flat launcher PNG, the three R1001 color layers, the three signed-distance
masks and `drawables_3d.xml`, then verifies the PXRC redline (1024×1024 and every
pixel inside the inscribed circle of `icon_3d_layer_0.png` has alpha == 255), the
JPG byte limit and the card margins.

Composition rule: the icon is the unchanged R1001 circle background + **one**
teal glass card + the blob front mark. The generator crops the source to its
alpha ≥ 128 bounding box, scales it to at most 70% of the card width/height and
centres it. For the committed blob source the measured fit is source bbox
636×603 → placed 289×274 at `(368,375)-(657,649)`; side padding is
left 25.0%, right 24.8%, top 15.1%, bottom 15.1% — minimum 15.1% → PASS
(the checker FAILs below 8% on any side, WARNs 8–12%, PASS at ≥ 12%).
The teal card was chosen over a soft warm-white card after comparing both at
96 px: the yellow blob has far stronger complementary contrast on teal and stays
readable at launcher size, while on warm white the yellow body edge blends into
the card and the card loses separation from the pale circle.

The source mark was rendered from the same inline blob SVG used by the title
card, at 880/1024 px on a transparent canvas; a corner flood-fill removed the
capture background while preserving the internal white eye highlights.
`tools/test_make_icon.py` covers the fit geometry and `--check` exit codes
(22 tests; run with the Pillow interpreter via
`python3 -I -m unittest discover -s tools`).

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
pixel dimensions. Titles auto-fit the left column / square width; the square
poster embeds the current `store/icon-1024.jpg`.

The wide poster's four chips are player-facing selling points:
`六幅名画 · 三类谜题`, `中英双语 ZH/EN`, `全程离线 Offline`, and
`手柄震动反馈` (the last one describes the shipped PICO controller haptic
path — `SpatialControllerHapticDriver` with the system Vibrator fallback and
the `VIBRATE` permission — not an internal hit-area metric). When
regenerating the posters from a fresh capture, always write to a temporary
`--out-dir` and copy back only the two posters: the script also writes a
captioned `detail-1.jpg` there, and that variant must never replace the raw
pipeline-produced `store/detail-1.jpg` (see the CDP pipeline section below):

```sh
OUT=$(mktemp -d /tmp/mm-poster-XXXXXX)
~/Developer/Personal/vibelab-starter/.venv/bin/python -I tools/make_poster.py \
  --screenshot store/detail-3.jpg --out-dir "$OUT"
cp "$OUT/poster-2560x1440.jpg" "$OUT/square-poster-1024.jpg" store/
```

The generator only needs Pillow (the vibelab-starter venv has it); its status
line prints absolute output paths when `--out-dir` is outside the repo.

The screenshot frame uses **contain fit** (2026-12-04 crop fix): the whole
screenshot is scaled to fit inside the glass frame and centred, so UI edges are
never cropped — the earlier cover-crop cut the left edge of the find-puzzle
capture ("蒙娜丽莎" → "娜丽莎", "回到中央" → "到中央"). The letterbox bands
are filled with a blurred cover copy of the same shot. The shipped poster was
regenerated from the raw `03-find.png` capture (Mona Lisa find puzzle).

### Regenerate the detail set with the reproducible CDP pipeline

The seven `store/detail-1..7.jpg` files plus `docs/media/collection-certs.png`
and `docs/media/gallery-map.png` are produced by the zero-dependency Node/CDP
pipeline `tools/capture_store_shots.mjs` (Node ≥ 22 built-in `WebSocket` and
`fetch`; no npm packages):

```sh
npm run capture                 # all nine frames, JPEG conversion + layout audits
npm run audit:layout            # only the guide (detail-3) and certificate (detail-6) audits
node tools/capture_store_shots.mjs --frames title      # one frame (name or 1-9, comma list)
node tools/capture_store_shots.mjs --frames 1,3,6,7
node tools/capture_store_shots.mjs --out-dir /tmp/mm-frames
CHROME_BIN=/path/to/Google\ Chrome STORE_PYTHON=/path/to/python \
  node tools/capture_store_shots.mjs
```

The script serves `web/` on a loopback `node:http` server, launches a fresh
headless Chrome with a `mkdtemp` profile (no recursive delete), injects a
four-method `MemeMuseumHost` mock before page scripts run (Map-backed
`saveGet`/`savePut` with empty-string delete, no-op `vibrate`, `getLocale`
`zh-CN`; pass `--no-mock-host` to disable), and overrides metrics to
1280×720 CSS pixels at `deviceScaleFactor: 2` (exact 2560×1440 shots). It
drives the real QA seams and real CDP mouse input:

- `01-title` waits for `document.fonts.ready`;
- `02-gallery` runs `qa.start()` plus CDP move/drag-look gestures (opposite
  small drags cancel the camera yaw; the ray rests on a neutral wall so the
  gaze-dwell machine cannot confirm a station);
- `03-find` drives `qa.guideStart()` then station 0 and asserts the
  `.guide-pointer` layout box stays disjoint from the `.stage-hint-line` with
  a ≥ 4 px gap; it also asserts via `getComputedStyle(#btn-hint).display ===
  'none'` that the global HUD hint button is hidden under `body.stage-open`
  (the stage header's own hint button owns the same `useHint` path, so the
  frame no longer shows two twin lightbulbs);
- `04-sequence` chooses station 1 and lights three lamps through real
  `Input.dispatchMouseEvent` clicks on the live `.seq-marker.is-next` rects;
- `05-tiles` chooses station 2, reads the first tray piece and its home cell,
  and performs one real drag that the view's snap logic locks (`碎片 1/6`);
- `06-cert` (P0) loads fresh and calls
  `completeStage({ elapsedMs: 192000 })`, waits for the reward panel and the
  text `3 分 12 秒`, lets the slide/star animations settle, then audits
  `reward.top >= hud.bottom - 0.5`, horizontal (or vertical) separation from
  `#station-dock`, every `.dock-btn` inside the viewport with
  `elementFromPoint` hitting the button or a child, and `.reward-next` fully
  inside the panel at `scrollTop = 0`;
- `07-finale` (P0) loads fresh and completes p1..p6 via
  `MemeMuseum.completePainting(id, { durationMs, now })` with
  `DUR = [192000,168000,236000,145000,205000,178000]` (sum 1124000 ms =
  18 分 44 秒) and dates `2026-12-04T10:02/06/10/14/18/22:00+08:00`, then
  `qa.showFinale()`; the produced `detail-7.jpg` must be Read to confirm the
  share card reads `18 分 44 秒 · 2026年12月4日`;
- `08-collection-certs` opens `qa.openCollection('certs')` with all six
  restored and writes `docs/media/collection-certs.png`;
- `09-map` opens `qa.openCollection('map')` and writes
  `docs/media/gallery-map.png`.

Frames 01–07 are mapped through `tools/store_jpeg.py` (Pillow + stdlib;
RGB, JPEG quality 90, `subsampling=2` 4:2:0, `optimize`, no EXIF, reopen
size check and ≤ 5 MiB) to `store/detail-1..7.jpg`. Frames 08/09 are copied
as PNG; they are captured at 1280×1000 @ DSF 2 (2560×2000) so the full
six-card certificate wall and the six-row map list fit without a half-cut
fold. Any audit or orchestration violation prints the measured rects and
exits 1. `STORE_PYTHON` auto-detects the Pillow venv at
`~/Developer/Personal/vibelab-starter/.venv/bin/python`; `CHROME_BIN`
auto-detects `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
CI has no Chrome, so this pipeline is a local evidence/asset script; the
file-level layout contract in `test/layout-contract.test.mjs` and the QA
timing seam in `test/qa-capture-seam.test.mjs` guard the same code offline.

The capture order is the narrative order listed in the contents table; the
finale shot is taken after driving all six paintings through their real
completion logic so the share card reads 18/18. Note that `make_poster.py`'s
own `detail-1.jpg` output is the captioned frame variant: always run it with
a temporary `--out-dir` and copy only `poster-2560x1440.jpg` and
`square-poster-1024.jpg` back into `store/` (see the poster section above).
The committed raw `detail-1..7.jpg` set comes from this capture/conversion
pipeline and must not be replaced by the poster script's captioned variant.

The script uses the bundled OFL fonts in `../tools/fonts/`:
`NotoSansSC-VF.ttf` (Noto Sans SC, SIL OFL 1.1, license alongside the font)
for the badge, English wordmark, chips, pills and footer, and
`NotoSerifSC-VF.ttf` (Noto Serif SC variable, weight 200–900, same OFL text
in `NotoSerifSC-OFL.txt`; the same source recorded by
`../tools/subset_noto_serif.py`) for the large Chinese display titles on both
posters (wide first line 176 px/900 ink, second line 132 px/700 teal; square
lines 118 px). If the bundled serif is unavailable the loader falls back to
macOS `Songti.ttc` and then to the sans loader, so the pipeline never fails.
The wide poster's four chips are a fixed 2×2 grid (columns at x=150 and
x=650, rows 92 px apart) with measured pill widths, and the caption pill is
centred on the glass frame centre x=1825. The square poster masks the icon
with a perfect ellipse enlarged to 520 px at (252,120) (centre 512,380),
matching the R1001 circle master instead of the old radius-100 rounded
square. `tools/test_make_poster.py` guards the wrap (no 排/序 orphan split),
the serif loader and both poster sizes.

## Validate before submission

```sh
python3 -I tools/vibelab_check.py .        # manifest + media + static rules (must be 0 FAIL)
~/Developer/Personal/vibelab-starter/.venv/bin/python -I tools/make_icon.py --check
                                           # icon redline + card margins (check: OK / -> PASS)
python3 -I -m unittest discover -s tools   # checker + icon-fit + store_jpeg suite (71 tests with Pillow;
                                           # system python3 without Pillow skips the 27 Pillow cases)
npm test                                   # web core node:test suite
npm run capture                            # optional: rebuild detail-1..7 + docs/media shots via headless CDP
                                           # (needs Chrome + the Pillow venv; runs the layout audits)
JAVA_HOME=$HOME/.local/share/mise/installs/java/temurin-21 \
ANDROID_HOME=$HOME/Library/Android/sdk \
  ./gradlew --offline assembleDebug        # local debug host build
JAVA_HOME=$HOME/.local/share/mise/installs/java/temurin-17 \
  ./gradlew --offline assembleRelease       # cloud-equivalent release APK
```

After the release build the checker auto-detects
`app/build/outputs/apk/release/app-release-unsigned.apk` and also runs the
`zipalign -P 16` / ELF 16 KB alignment checks (or pass `--apk ...` explicitly).
The remaining optional step is a real-headset photo/video pass on a PICO device
(the automated capture above is the 2D Web core at the store resolution; the
R1001 icon layers are verified by the pipeline redline check).
