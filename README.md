# 抽象名画馆 · 黄团修复师 — Meme Museum: Blob Restorer

An original calm spatial puzzle game for **PICO Space Pro** (eye-hand: look +
pinch; controllers optional; seated-friendly). A mischievous original yellow
blob mascot **黄团** has vandalised six public-domain masterpieces; the player
restores them with find-hidden-blobs, drag-tile and ordered-light puzzles.

This repository currently contains the **web game core** (M1 + puzzle
milestone): the circular 3D gallery with the six PD paintings whose wall
textures are runtime CanvasTexture **vandalised versions** (PD scan plus
procedural 2D vector 黄团 edits per GDD §4), unified pointer/keyboard input
with gaze-dwell ring, pure tested state/save/settings, full zh-CN/en-US i18n,
the CC0 audio engine plus synthesized blob chirps, and the white liquid-glass
UI (title, HUD, settings, pause, gallery map, certificate archive). The
Restoration Bench hosts all three puzzle types as tested pure cores plus DOM
views — find hidden blobs (600 ms hover dwell or click), shuffled solvable
drag-swap tiles with snap/heal, and ordered light sequences with hint pulses —
followed by a crossfade/ripple/light-sweep restore cinematic, a 修复证书
certificate card (title, painter, year, stars, date, time) in a side panel,
the Collection gallery map + six certificate slots, and the all-six finale
with a generated 1080×1350 share card. The 3D 黄团 rig (subdivided sphere,
squash/stretch, hat) peeks from behind frames after 20 s idle and celebrates
on restore. Android/WebXR packaging and the second spatial window follow in
later milestones per [`docs/GDD.md`](docs/GDD.md) and
[`docs/TECH_NOTES.md`](docs/TECH_NOTES.md).

## Run locally

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
# open http://127.0.0.1:8080/
```

Or `npm run serve` (zero npm dependencies; the script only calls Python).

Desktop controls: mouse move = gaze/hover (dwell ring fills in 600 ms),
click = pinch/confirm, drag = look around, `1–6` choose a station, `H` hint,
`M` map, `C` certificates, `L` language, `P`/`Esc` pause/menu, `←/→` snap turn.
`?lang=en` / `?lang=zh` forces the language.

## Tests

Pure logic modules (no DOM / no three) are tested with the built-in runner:

```sh
npm test          # node --test test/*.test.mjs
# or: node --test test/*.test.mjs
```

83 tests cover state/save schema and migrations, i18n key parity, the dwell
state machine, the three puzzle cores (elliptical hit-testing and 600 ms
dwell timing; shuffle solvability and snap/lock completion; light order and
wrong-press logging), the procedural vandal art geometry and edit alignment,
the mascot idle clock/rig, the share-card data, the catalog/asset wiring and
the synthesized chirp graph.

Headless QA screenshots from the real browser flow live in
[`docs/media/`](docs/media/): `vandalised-mona-lisa.png` (runtime vandal
wall texture), `puzzle-find-in-progress.png` (find markers + dwell rings),
`certificate-p1.png` (restored painting + certificate card),
`collection-certs.png` (all six certificates + finale banner) and
`finale-share.png` / `share-card-full.png` (finale modal and the exported
share card).

## Layout

```
web/
  index.html        # shell: title, HUD, dock, modals, dwell ring
  style.css         # warm museum tokens + white liquid-glass design system
  app.mjs           # composition root: actions, rendering, persistence wiring
  scene.mjs         # circular gallery, PBR/HDRI, frames, lights, camera glide, XR seams
  input.mjs         # unified pointer + keyboard + dwell ring
  state.mjs         # pure game state, settings, stars, certificates, save v1
  catalog.mjs       # six-painting catalog + spatial/puzzle layout data
  config.mjs        # all tunables (GDD §5/§9/§12/§16)
  i18n.mjs          # zh-CN (default) + en-US string table (GDD §14)
  audio.mjs         # CC0 samples + Web Audio synth blob voices/buses
  dwell.mjs         # pure gaze-dwell state machine
  puzzle.mjs        # pure find / sequence / tiles cores (state machines)
  vandal.mjs        # runtime CanvasTexture vandal art: PD cover + vector 黄团 edits
  mascot.mjs        # 3D blob rig (squash/stretch, hat, frame-peek, celebrate) + idle clock
  puzzle-stage.mjs  # Restoration Bench shell + restore cinematic (crossfade/ripple/sweep)
  reward.mjs        # certificate side panel + all-six finale overlay
  share-card.mjs    # pure share-data builder + 1080×1350 canvas share card
  lifecycle.mjs     # four-signal visibility gate
  hdri.mjs          # self-contained Radiance RGBE decoder
  glb.mjs           # minimal glTF/GLB loader for the CC0 props
  blob.mjs          # original 黄团 procedural model + squash/stretch states
  puzzles/
    view-util.mjs   # DOM helpers, dwell ring SVG, star bursts, canvas fitting
    find.mjs        # find-hidden-blobs logic + DOM view (markers, dwell, counter)
    tiles.mjs       # shuffled solvable tile logic + drag/snap DOM view
    sequence.mjs    # ordered-light logic + hint pulses + guide path DOM view
  vendor/           # three.js r174 ESM (MIT, copied from pico-space-pro-kit)
  art/              # PD paintings, CC0 PBR/HDRI/GLB (see art/CREDITS.json)
  audio/            # CC0 OGG samples
test/               # node:test suites (83 tests across *.test.mjs)
docs/               # GDD, TECH_NOTES, media/ (QA screenshots)
```

## Licenses

- Project code: **MIT** (see [LICENSE](LICENSE)).
- three.js r174 vendored under `web/vendor/LICENSE-three.txt` (MIT).
- Paintings are public-domain / PD-Art scans (artists died >100 years ago).
- Environment textures, HDRIs, GLB models and audio are CC0 / public-domain
  dedications; the full ledger is [`web/art/CREDITS.json`](web/art/CREDITS.json)
  and [`ASSET_CREDITS.md`](ASSET_CREDITS.md).

Do not touch the headset from this checkout; device/ADB acceptance is a
separate authorised step.
