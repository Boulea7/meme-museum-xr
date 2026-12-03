# Meme Museum XR — Technical Notes

- Project: `/Users/ln/Developer/Personal/meme-museum-xr`（《抽象名画馆 · 黄团修复师》/ Meme Museum: Blob Restorer）
- Date: 2026-12-04
- Purpose: capture the proven zero-build architecture of the owner's **Echo Garden** example and the **Neon Coaster XR** repo, and give the next implementation agent a copy-ready layout and skeleton.
- Design baseline: [`docs/GDD.md`](./GDD.md) (game rules, 6 paintings, Blob, i18n keys §14, save schema §13, parameters §5, budgets §16).
- Architecture decision for this implementation line (from the workflow brief, which overrides the GDD header's "TypeScript + Vite" line): **plain ES modules under `web/`, three.js r174 vendored locally, no bundler and no npm runtime deps; pure logic under `test/` run with `node --test`; serve with `python3 -m http.server 8080 --bind 127.0.0.1 --directory web`.** The GDD remains the authority for content, rules, strings and save shape; its `game.config.ts` becomes `web/config.mjs`, and its TypeScript interfaces become JSDoc + plain objects. A bundler/TS step can be added later only if explicitly approved.

## Sources studied (read-only; nothing under `pico-space-pro-kit` was modified)

| Source | What it provides |
| --- | --- |
| `/Users/ln/Developer/Personal/pico-space-pro-kit/examples/echo-garden/` | The structural template: `web/*.mjs` (10 modules, ~1.2k lines incl. HTML/CSS), `test/*.test.mjs` (9 tests, all pass on Node v26.13.1), Android host (`MainActivity.kt`, `GardenApp.kt`, `LocalGameHttpServer.kt`), manifest/network config/Gradle, README, MIT licenses, vendored Three.js **0.174.0** ESM build + upstream MIT |
| `/Users/ln/Developer/Personal/neon-coaster-xr/` | Origin of the loopback HTTP server (MIT, `Copyright (c) 2026 Neon Coaster XR Contributors`); richer unified input (`game/src/core/xrInput.ts`: controller rays, drag threshold, gaze fallback, reticle, magnetism), bilingual dictionary (`game/src/core/i18n.ts`), safe localStorage wrapper (`game/src/modes/leaderboard.ts`), fuller Android WebView host (`android/app/src/main/kotlin/dev/neoncoaster/xr/MainActivity.kt`) |
| `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/PITFALLS_AND_HARDWARE_BUGS.md` §3.6 | `SpatialVisibleWebView` 0-FPS black-screen root cause and the four-item fix kit; NoTitleBar theme; transparent-layer warning; viewport CSS |
| `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/CONTROLLERS_AND_TRACKERS.md` §3 | PICO WebXR input status: standard `XRInputSource` controllers + `hand-tracking`; as of PICO OS 6.3.0 browser eye-hand `transient-pointer` pending OTA |
| `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/SPATIAL_DEV_ROUTES.md`, `DEVELOPER_FIELD_NOTES.md` | Chromium M138 shared kernel across PICO Browser / WebView / Web App Runtime; WebView lacks full WebXR → hand off to PICO Browser; verify real session mode on device |
| `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/SPATIAL_GAME_STUDIES.md` | Echo Garden design/acceptance rationale (spatial audio per instrument, mute-playable, same seed → same phrase) |

Verification run while writing these notes: `cd .../echo-garden && node --test test/*.test.mjs` → **9 pass / 0 fail**. The documented dev server command is the one in the brief. No headset/adb action was taken.

---

## 1. Echo Garden module layout and responsibilities

Echo Garden is a ~1,270-line, dependency-free reference implementation of exactly the target shape. Every module has one job and the DOM/three boundary is explicit.

```
echo-garden/
  web/
    index.html          # 39 lines: semantic shell, canvas#garden, DOM button containers, <script type=module src=app.mjs>
    style.css           # 166 lines: warm museum-ish palette, 60px hit targets, svh layout, media queries, reduced-motion
    app.mjs             # 175 lines: composition root / controller. Wires DOM, game state, sound, scene, bridge, keyboard, URL params, render()
    score.mjs           # PURE LOGIC + DATA: PLANTS catalog (name/shape/color/note/pos/voice), SCORE phrases, GardenScore state machine
    motif.mjs           # PURE LOGIC: EG1 share-code encode/decode + rolling 8-note append (50 ms timing units)
    lifecycle.mjs       # PURE-ish: watchGardenVisibility(page, host, interrupt) — duck-typed EventTargets, fully unit-tested
    sound.mjs           # Web Audio: GardenSound synth voices + per-plant HRTF PannerNodes + listener pose + interrupt()
    scene.mjs           # three.js r174: renderer/loop/resize/raycast/desktop pointer/XR controllers+hands/3D panels; createScene() factory
    botany.mjs          # three.js procedural plant models (6 distinct shapes) + draw-call batching + invisible hit spheres
    landscape.mjs       # three.js painted sky sphere, shader water, ridgelines, InstancedMesh trees/rocks/reeds/lily pads, lights
    flat.mjs            # DOM/SVG fallback renderer implementing the same garden interface as scene.mjs (pulse/count/quiet/prompt)
    songbook.mjs        # DOM editor for the free-play motif: edit/undo/new/copy/import + persistence via localStorage and host bridge
    garden.svg          # favicon / identity mark
    vendor/
      three.module.min.js   # Three.js 0.174.0 ESM public API (~337 KB); scene modules import this
      three.core.min.js     # REQUIRED sibling: this vendored split build has three.module.min.js
                            # statically `import ... from "./three.core.min.js"` (~370 KB core); copy both
      LICENSE-three.txt     # upstream MIT (Copyright 2010-2025 three.js authors)
    licenses/Kit-MIT.txt    # kit code MIT
  licenses/Neon-Coaster-MIT.txt  # attribution for the ported LocalGameHttpServer
  test/
    score.test.mjs       # 4 tests: full 9-round/42-note run, wrong-prefix, pause/resume semantics, catalog uniqueness
    motif.test.mjs       # 3 tests: code round-trip, normalization/validation, rolling window
    lifecycle.test.mjs    # 2 tests: four-signal visibility gate; audio interrupt with a fake AudioContext
  app/                   # Android host (Kotlin + Gradle 8.13 / AGP 8.13.2 / Kotlin 2.1.20 / compileSdk 35 / minSdk 32)
    src/main/kotlin/dev/picospace/echogarden/
      GardenApp.kt           # Application: owns LocalGameHttpServer, assetProvider = assets.open
      LocalGameHttpServer.kt # loopback-only HTTP/1.1 server serving packaged web/ assets
      MainActivity.kt        # stock Activity + WebView + EchoGardenHost JS bridge + openXR() browser handoff + lifecycle events
    src/main/AndroidManifest.xml
    src/main/res/xml/network_security_config.xml
  smoke/                 # separate minimal smoke-test Android module
  README.md
```

Key architectural rules to copy:

1. **One composition root (`app.mjs`)**. It constructs the pure state machine (`GardenScore`), the audio engine (`GardenSound`), the DOM songbook, the visibility gate, and — via dynamic `import('./scene.mjs')` inside `try/catch` — the 3D scene. All cross-module communication is callback injection: `createScene({ onNote, onAction, onSession, hasFocus, onPose, onContextLost, ... })`.
2. **Logic modules import neither `three` nor `document`** (`score.mjs`, `motif.mjs`). `lifecycle.mjs` and `sound.mjs` touch platform APIs only through injected/global lazily-accessed objects and are tested with fakes.
3. **Two renderers behind one interface.** `scene.mjs` returns `{ pulse, stopPulses, count, quiet, prompt, enter, exit }`; `flat.mjs` returns the same surface (`pulse/quiet/count/prompt`) and is installed when WebGL creation throws (`installFlat()` hides the canvas, shows the inline SVG, sets `body[data-renderer='illustrated']`).
4. **The host bridge is optional and duck-typed**: `const bridge = globalThis.EchoGardenHost;` every call is `bridge?.method?.()`. The same web bundle runs in `python3` static serving, a desktop browser, the PICO WebView APK, and the PICO XR browser.
5. **URL query parameters are the handoff contract** between the WebView host and the XR browser (`spatial`, `muted`, `quiet`, `stage`, `play`, `motif`), and also drive desktop QA (`?quiet=1`, `?muted=1`, `?motif=EG1-...`).
6. **All user-facing copy is Chinese in echo-garden** (single-language, hard-coded in `render()` tables). Meme Museum must instead use the Neon Coaster dictionary pattern because GDD §14 mandates zh-CN/en with keys.

---

## 2. Scene, render loop and resizing (exact three.js r174 APIs)

File: `web/scene.mjs` (185 lines). The import is the vendored ESM build:

```js
import * as T from './vendor/three.module.min.js';
```

**Vendor layout fact (verified by loading the graph in Node):** the echo-garden `vendor/` is a two-file r174 split — `three.module.min.js` begins with a long `import{...}from"./three.core.min.js"` and re-exports the full public API (its tail export list includes `WebGLRenderer` etc.), while `three.core.min.js` is the self-contained core implementation. Both files must be copied with unchanged names into `web/vendor/`; copying only `three.module.min.js` fails at module load (`Cannot find module '.../vendor/three.core.min.js'`). `LICENSE-three.txt` ships alongside.

### 2.1 Renderer / XR setup (scene.mjs:22-26)

```js
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
renderer.outputColorSpace = T.SRGBColorSpace;                 // r152+ API; NOT outputEncoding
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.45));     // cap DPR for mobile XR/thermal
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local');
renderer.xr.setFramebufferScaleFactor(.92);                   // GDD budget: adaptive 0.85–1.0 later
const scene = new T.Scene(), rig = new T.Group(),
      camera = new T.PerspectiveCamera(45, 1, .07, 80);
scene.add(rig); rig.add(camera);                              // rig = seated alignment offset; camera = eye
```

r174 notes relevant to this project:

- Color management is on by default; set `texture.colorSpace = T.SRGBColorSpace` for canvas/color textures (used in `textPanel()` and `painterSky()`).
- `WebGLRenderer.outputColorSpace = THREE.SRGBColorSpace` is the correct output transform.
- `renderer.xr` is the `WebXRManager`; `getController(i)` returns an `XRTargetRaySpace` (a `Group` subclass) that must be added to the rig/scene graph.
- The minified vendor file is the official r174 ESM distribution with the MIT header `Copyright 2010-2025 Three.js Authors`.

### 2.2 Resize / desktop framing (scene.mjs:92-101)

The canvas is CSS-sized (`position:absolute; inset:0; width/height:100%`); the renderer is sized with `updateStyle=false` so CSS owns layout:

```js
function desktopCamera() {
  const rect = canvas.getBoundingClientRect();
  camera.aspect = Math.max(.1, rect.width / rect.height);
  // Narrow stage: move the eye back to keep the whole arrangement visible.
  const d = Math.max(0, 1.56 / camera.aspect - .85);
  camera.position.set(0, 1.78 + d * .13, .98 + d * 1.6);
  camera.fov = 41;
  camera.lookAt(0, 1.27, -2.12);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
}
const size = new ResizeObserver(() => { if (!renderer.xr.isPresenting) desktopCamera(); });
size.observe(canvas); desktopCamera();
```

DOM labels are projected from world positions only when the size changes (scene.mjs:116-121, 163-165):

```js
projected.copy(m.group.position); projected.y -= .33; projected.project(camera);
labels[i].style.left  = ((projected.x + 1) * 50).toFixed(2) + '%';
labels[i].style.top   = ((1 - projected.y) * 50).toFixed(2) + '%';
```

For Meme Museum the same pattern applies to station nameplates if kept as DOM; the GDD prefers in-world CanvasTexture nameplates (already demonstrated by `textPanel()`), so DOM projection is only needed for the desktop caption/labels.

### 2.3 The animation loop (scene.mjs:123-170)

`renderer.setAnimationLoop` is the correct loop for both desktop and WebXR (it drives the XR compositor; never combine it with a manual `requestAnimationFrame` loop):

```js
let previous = 0;
renderer.setAnimationLoop((ms, frame) => {
  if (!hasFocus()) { previous = ms; return; }          // lifecycle gate: no work while hidden/paused
  const dt = Math.min(.05, (ms - previous) * .001 || 0); // clamp huge gaps (tab switch)
  previous = ms;
  if (!quiet) landTime += dt;
  updateLandscape(landTime);
  models.forEach((m, i) => { /* hit decay, idle bob, emissive/halo pulses */ });
  if (renderer.xr.isPresenting && frame) {
    // one-time seated rig alignment from viewer pose
    // per-frame hand-joint near-touch and controller ray aim
  } else if (size changed) syncLabels();
  renderer.render(scene, camera);
  // Feed the active eye pose to the HRTF audio listener every frame:
  const listener = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  listener.getWorldPosition(eye); listener.getWorldQuaternion(q);
  dir.set(0, 0, -1).applyQuaternion(q); up.set(0, 1, 0).applyQuaternion(q);
  onPose(eye, dir, up);
});
```

Performance-relevant techniques already proven in the reference:

- **Bake static procedural geometry per material** (`batchCrown()` in `botany.mjs:102-124`): traverse the many petal/tube meshes, transform geometries into crown-local space, merge positions/normals per material into one `BufferGeometry` per material. This turns dozens of draw calls per plant into a handful — directly supports GDD's `<100 draw calls` budget.
- **`InstancedMesh`** for 1,300 seeds' worth of trees (360 instances), stones (53), reeds (200), lily pads (64) in `landscape.mjs`.
- **Cheap materials**: `MeshBasicMaterial` for sky/ridgelines/halos/panels (unlit, no lights cost); `MeshStandardMaterial` only for instruments/props with 2–3 lights.
- Pixel ratio cap 1.45 and XR framebuffer scale 0.92; GDD §16 adds the adaptive resolution step (sample frame time every 2 s, step 0.05).
- No post-processing, no real-time reflections: Echo Garden fakes the water reflection with a cloned, negatively-scaled, flat-shaded crown (`scene.mjs:29-32`); GDD §9.4 likewise forbids Bloom/SSAO/real reflections and prescribes baked lightmaps + one shadow-casting SpotLight.

### 2.4 Context loss fallback (scene.mjs:107, app.mjs:154-166)

```js
canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); onContextLost(); });
```

`app.mjs` passes `onContextLost: installFlat`, and the initial scene creation is wrapped:

```js
try {
  const { createScene } = await import('./scene.mjs');
  garden = createScene({ ... });
  document.body.dataset.renderer = 'webgl';
  if (navigator.xr) try { xrPossible = await navigator.xr.isSessionSupported('immersive-vr'); } catch {}
  by('xr').hidden = !bridge && !xrPossible;
} catch { installFlat(); }
```

Meme Museum should keep this seam: a DOM/CSS gallery fallback (or at minimum the DOM station buttons + card flow) must remain playable if WebGL fails in the WebView.

---

## 3. Unified input: mouse hover = gaze, click = pinch, touch, keyboard, XR controllers, hands

The reference does **not** build one event soup. It defines a tiny **action vocabulary** at the app boundary and lets each input source produce the same calls:

- `onNote(id)` → `app.touch(id)` (Echo Garden's instrument hit); for Meme Museum the equivalent is `onSelectStation(i)` / puzzle target ids.
- `onAction(action)` → `app.act(action)` where `action ∈ {'main','secondary','mute','quiet','pause','exit'}`; Meme Museum's GDD §11 action set is `Confirm, Back, Hint, Map, Archive, Pause, TurnLeft/Right, StationSelect(n), DragBegin/Move/End, LanguageToggle` — implement the same callback seam with string actions.

All ray picking uses one `THREE.Raycaster` and generous invisible hit volumes carrying `userData`:

```js
// botany.mjs:136-137 — invisible sphere is the forgiving hit target
const target = mesh(group, new T.SphereGeometry(.29, 10, 8),
  new T.MeshBasicMaterial({ visible: false }), 0, .015, 0);
target.userData.note = id;
```

Note: `new MeshBasicMaterial({visible:false})` hides the **material** (nothing drawn) while the mesh remains raycastable; this is the standard trick and works with `Raycaster.intersectObjects(targets, false)`.

### 3.1 Desktop mouse / touch (Pointer Events) — scene.mjs:68, 102-106

```js
const ray = new T.Raycaster(), pointer = new T.Vector2();
canvas.addEventListener('pointerup', e => {
  if (renderer.xr.isPresenting || e.button !== 0) return;
  const r = canvas.getBoundingClientRect();
  pointer.set((e.clientX - r.left) / r.width * 2 - 1,
             -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(pointer, camera);
  activate(hit());
});
```

`hit()` filters targets by the currently active count and panel visibility (scene.mjs:71-75):

```js
function hit() {
  return ray.intersectObjects(allTargets, false).find(h => {
    const d = h.object.userData;
    return typeof d.note === 'number' ? d.note < count : controls.visible && h.object.visible;
  });
}
```

Because Pointer Events unify mouse, pen and touch, the same handler covers touch taps. CSS adds `touch-action: manipulation` on `canvas` and `button` (style.css:15, 42) to remove double-tap zoom delay while keeping scrolling on the desk. The always-visible DOM button grid (`#keys`, 60 px min hit size, `grid-template-columns: repeat(6, ...)` → `repeat(3,...)` under 700 px) is the touch/accessibility fallback and the keyboard target.

**Hover = gaze (required by the Meme brief and GDD §11.1).** Echo Garden only uses click; Neon Coaster adds the hover/reticle/drag layer in `xrInput.ts`. The recommended Meme pattern combines both:

- On `pointermove` (desktop only, not presenting), run the same raycast and store `hoveredId`; drive highlight (emissive/ring scale) and a CSS cursor; feed the pure dwell state machine (`web/dwell.mjs`, 600 ms default with 300 ms leave decay — GDD §5.1) which fires the same `onSelect` when the timer completes. A click/pointerup fires immediately and cancels dwell to avoid double confirmation.
- Neon's drag threshold and look-around (xrInput.ts:142-195) is the proven snippet for the GDD's right-button look and tile dragging:

```ts
const onPointerDown = (e: PointerEvent) => { /* record x/y, pointerDown=true, dragging=false */ };
const onPointerMove = (e: PointerEvent) => {
  if (!this.pointerDown) return;
  const totalMove = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
  if (totalMove > 7) this.pointerDragging = true;          // 7 px slop separates click from drag
  if (this.pointerDragging) {
    this.lookYaw   = THREE.MathUtils.clamp(this.lookYaw - dx * 0.0035, -0.95, 0.95);
    this.lookPitch = THREE.MathUtils.clamp(this.lookPitch - dy * 0.003, -0.45, 0.58);
  }
};
const onPointerUp = (e) => { if (!wasDrag) { /* NDC raycast → onFireRay */ } };
```

For tile puzzles (GDD §4.3/4.5) the drag path is: pointer/trigger down on a tile → raycast onto the painting plane (or a plane at the frame depth) → move tile with `ray.ray.intersectPlane(dragPlane, tmp)` → on release run the pure snap decision (`tile.snapRadiusM = 0.12` world / 80 px desktop) in `web/puzzles/tiles.mjs`; snap is a 120 ms lerp, no rotation in v1. The same `DragBegin/Move/End` actions are emitted by XR trigger hold.

### 3.2 Keyboard (app.mjs:147-153)

```js
document.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat ||
      e.target?.matches('input,textarea,[contenteditable=true]')) return;
  if (/^[1-6]$/.test(e.key)) { e.preventDefault(); touch(Number(e.key) - 1); }
  else if (e.key.toLowerCase() === 'm') act('mute');
  else if (e.key.toLowerCase() === 'r' && ['listen','answer'].includes(game.phase)) act('secondary');
  else if (e.key === 'Escape' && [...]) act('pause');
});
```

A capture-phase pair tracks whether the last input was keyboard or pointer so focus moves sensibly on phase changes (app.mjs:17-18, 131-135): `keydown` (capture) sets `keyboardInput=true`; `pointerdown` (capture) sets it false; on phase transitions the app focuses the primary action / first key for keyboard users. Meme Museum maps GDD §11.1: `1–6` station select, `Space/Enter` confirm, `←/→` or `A/D` snap turn, `M` map, `C` archive, `H` hint, `L` language, `P/Esc` pause/back, `F` fullscreen, `R` restart inside pause.

Accessibility plumbing to copy: `role="status"` + `aria-live="polite"` sr-only announcer (`#announce`), `aria-pressed` on toggle buttons, `aria-label` on generated controls, `aria-disabled` (not just `disabled`) while a scripted demo runs, and visible `:focus-visible` outlines (style.css:19).

### 3.3 WebXR controllers (scene.mjs:81-91)

```js
const controllers = [0, 1].map(index => {
  const controller = renderer.xr.getController(index);
  const line = new T.Line(beamGeo, beamMat); line.scale.z = 2.4;
  controller.add(line); rig.add(controller);
  const dot = new T.Mesh(new T.SphereGeometry(.009, 8, 5), new T.MeshBasicMaterial({ color: 0xffefd5 }));
  scene.add(dot); dot.visible = false;
  function aim() {
    controller.getWorldPosition(ray.ray.origin);
    controller.getWorldQuaternion(q);
    ray.ray.direction.set(0, 0, -1).applyQuaternion(q);   // controller's -Z is the aim ray
    return hit();
  }
  controller.addEventListener('connected', e => { controller.userData.source = e.data; });
  controller.addEventListener('disconnected', () => { held.delete(controller); controller.userData.source = null; dot.visible = false; });
  controller.addEventListener('select', () => activate(aim()));   // trigger click / pinch select
  return { controller, line, dot, aim };
});
```

Per-frame beam feedback (scene.mjs:154-162): aim each controller; show the endpoint dot on the hit point; scale the beam line to the hit distance (geometry is a unit segment `[0,0,0]→[0,0,-1]`, so `line.scale.z = distance`). Neon's version additionally toggles `line.visible` on connect/disconnect and tracks `controllerConnected[]` + `activeControllerIndex`, falling back to the HMD center gaze ray (`getCenterGazeRay()` from `camera.getWorldPosition/Quaternion`, source `'gaze'`) when no controller is connected — this is the GDD gaze-only fallback.

For PICO controller extras (GDD §11.2: thumbstick snap turn, face buttons Map/Archive, Menu pause, haptics), listen on the XR input source gamepad in the loop or via `controller.addEventListener('connected')` storing `e.data.gamepad`; standard three r174 exposes `source.gamepad` with `axes`/`buttons`. Haptics use `source.gamepad.hapticActuators[0]?.pulse(intensity, durationMs)` (Echo Garden does not use haptics; Neon's design calls for 15–40 ms pulses — add a small `haptics.mjs` wrapper that no-ops when unavailable and is gated by the settings flag).

### 3.4 Hand tracking (scene.mjs:146-153)

Session requests the optional feature (scene.mjs:178-182):

```js
async enter() {
  const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['hand-tracking'] });
  onSession(session);
  try { await renderer.xr.setSession(session); }
  catch (error) { await session.end(); throw error; }
}
```

Per-frame joint poses via the WebXR Hand Input API (guarded because PICO runtimes may not expose joints):

```js
for (const source of renderer.xr.getSession().inputSources) {
  const joint = source.hand?.get('index-finger-tip');          // XRHand is a Map of XRJointSpace
  if (joint && frame.getJointPose) {
    const pose = frame.getJointPose(joint, renderer.xr.getReferenceSpace());
    if (pose) {
      tip.set(p.x, p.y, p.z);
      rig.localToWorld(tip);                                   // joints are in reference space; rig adds seated offset
      nearTouch(source, tip, ms);
    } else held.delete(source);
  }
}
```

Echo Garden uses fingertip proximity against a second, hand-sized row of near pads (`nearPads`, scene.mjs:46-64) with a `held: Map<source, padId>` state and a 125 ms re-trigger debounce (`lastTouches[id]`). For Meme Museum the same pattern drives near-field Blob targets/tile grabs; far selection uses the hand's target-ray space — note that in three r174 the `select` event on `renderer.xr.getController(i)` also fires for hand pinch when the browser exposes a hand input source's target ray, so the controller-ray path already covers pinch selection; joint reading is only needed for direct touch/proximity and drag.

Documented PICO caveat (docs/CONTROLLERS_AND_TRACKERS.md:230-233): on PICO OS 6.3.0 the PICO Browser's WebXR eye-hand `transient-pointer` and full-body tracking were still pending OTA; hand tracking needs the runtime capability and the page must degrade to controller ray or head gaze. GDD §11.3 requires a "hand lost > 2 s" toast (`toast.handLost`) and guaranteed gaze completion.

### 3.5 One unified ray result

Neon's `AimRay = { origin: Vector3, direction: Vector3, source: 'controller-0'|'controller-1'|'gaze'|'pointer' }` is the cleanest internal type. Meme Museum should route every source through one `resolveAim()` → `raycaster.set(origin, direction)` → current-station target list (≤ ~12 targets per GDD §16.3) → `onConfirm(targetId)`. The dwell progress ring is rendered in the DOM/canvas reticle from the pure dwell module; confirm and dwell share one guard so a completed dwell and a late click never double-fire.

---

## 4. Lifecycle, pause and interruption

The proven gate is `web/lifecycle.mjs` (29 lines, unit-tested with fake `EventTarget`s). It combines **four independent visibility signals**; play is revoked if *any* says unavailable, and recovery never auto-resumes:

```js
export function watchGardenVisibility(page, host, interrupt) {
  let session = null, nativeVisible = true, pagePresent = true;
  const available = () => nativeVisible && pagePresent && !page.hidden &&
    (!session || session.visibilityState === 'visible');
  const check = () => { if (!available()) interrupt(); };
  function end() { /* detach session listeners; interrupt() */ }
  page.addEventListener('visibilitychange', check);          // document hidden (tab / WebView background)
  host.addEventListener('pagehide', () => { pagePresent = false; interrupt(); });
  host.addEventListener('pageshow', () => { pagePresent = true; check(); });
  host.addEventListener('garden-background', () => { nativeVisible = false; interrupt(); }); // Android onPause
  host.addEventListener('garden-foreground', () => { nativeVisible = true; check(); });     // Android onResume
  return { available, watch(next) { /* attach to XR session visibilitychange/end */ } };
}
```

Wiring in `app.mjs:26, 141-146`:

```js
const visibility = watchGardenVisibility(document, window, background);
function background() {
  sound.interrupt();          // silence + suspend AudioContext, clear all scheduled voices
  stopTimers(); playingFree = false; game.pause();
  pulses.forEach((timer, id) => { clearTimeout(timer); /* remove .playing classes */ });
  garden?.stopPulses?.(); render();
}
```

State-machine pause semantics (`score.mjs:47-54`) worth copying for the puzzle state machines:

```js
pause() {
  if (!['listen','answer','bloom','free'].includes(this.phase)) return;
  this.beforePause = this.phase; this.phase = 'paused';
}
resume() {
  if (this.phase !== 'paused') return;
  if (this.beforePause === 'listen') this.replay();  // a demo interrupted mid-play restarts from phrase head
  else this.phase = this.beforePause;                // interactive phases resume exactly where they were
}
```

Android side drives the custom events from the Activity (`MainActivity.kt:82-91`):

```kotlin
override fun onPause() {
    super.onPause()
    player.evaluateJavascript("window.dispatchEvent(new Event('garden-background'))", null)
    player.onPause()
}
override fun onResume() {
    super.onResume()
    player.onResume()
    player.evaluateJavascript("window.dispatchEvent(new Event('garden-foreground'))", null)
}
```

Neon Coaster adds the complementary `onStart { webView.onResume() }` / `onStop { webView.onPause() }` and a `document.visibilitychange` handler that pauses the engine only when no XR session is active (`main.ts:320-327`):

```ts
document.addEventListener('visibilitychange', () => {
  const snap = engine.getUiSnapshot();
  if (document.hidden && !pendingLaunch && !snap.telemetry.paused && snap.xrSessionMode === 'none') {
    engine.pauseForSystem();
  }
});
```

XR session lifecycle in `scene.mjs:108-115`: `sessionstart` resets the camera to origin and arms the one-time seated alignment, shows the world controls, calls `onXR(true)` (app auto-starts the round only from the welcome phase); `sessionend` clears held sources, hides controls/dots, resets rig transform, re-frames the desktop camera, calls `onXR(false)`. The session itself is handed to the visibility gate via `onSession: session => visibility.watch(session)` in the `createScene` options.

Meme Museum mapping:

- Pause menu (GDD `pause.*`, `P`/Esc/Menu key) opens the glass panel and pauses puzzle timers/dwell/idle hints; the 20 s idle hint timer must also pause.
- System interrupt (headset system panel, WebView onPause, XR session visibility `hidden`, session end) calls the same `background()`: suspend audio, cancel scheduled chirps/cinematic timeouts, pause the active puzzle state machine, flush save (GDD §13.1 requires write on visibility hidden / beforeunload / XR end).
- Resume shows the pause panel; the player presses **继续修复** — no automatic resume of audio or scripted cinematics (the echo-garden test explicitly locks this contract).
- Reduced-motion setting (`quiet` in echo-garden) gates idle bobbing and is also defaulted from `matchMedia('(prefers-reduced-motion: reduce)')` (app.mjs:22).

---

## 5. Audio: Web Audio synthesis + HRTF spatialization

File: `web/sound.mjs` (103 lines). No audio assets, no permissions — exactly matching GDD §8.5/§12 (Blob chirps are synthesized; CC0 samples/buses can be added later behind the same engine).

### 5.1 Graph and lazy unlock

```js
async unlock() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio || this.interrupted) return;
  if (!this.ctx) {
    this.ctx = new Audio();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : .50;
    this.master.connect(this.ctx.destination);
    this.spatial = PLANTS.map(({ pos }) => {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
      p.refDistance = 2.15; p.rolloffFactor = .42;
      p.setPosition(...pos); p.connect(this.master);
      return p;
    });
  }
  if (this.ctx.state !== 'running') await this.ctx.resume();
}
```

The context is created/resumed only inside a user gesture (`touch()` calls `void sound.resumeByUser()`; the XR enter button calls `void sound.unlock()`), satisfying autoplay policy. Neon's WebView sets `settings.mediaPlaybackRequiresUserGesture = false` as a host-side allowance; the web side still unlocks on gesture.

### 5.2 Voices and envelopes

Each instrument voice is a small partial table `[ratio, decaySeconds, level, oscillatorType]`; `note()` builds one oscillator + exponential gain envelope per partial, routes through the station's HRTF panner, tracks every oscillator in a `Set`, and cleans up on `onended` (sound.mjs:86-99). `chord()` plays up to four distinct notes staggered by 115 ms. For Meme Museum, implement `web/audio/sound.mjs` with:

- a master gain plus `sfxBus/ambienceBus/musicBus` gains (GDD §12.1, volumes 0–1 persisted in settings);
- a `chirp(name)` library implementing the GDD §8.5 table (`blob.pop` 800→1200 Hz slide, `blob.giggle` four notes 620/760/680/880, `blob.celebrate` C5-E5-G5-C6 arpeggio, etc.) with sine/triangle + pitch envelope + optional 2400 Hz lowpass;
- per-station `PannerNode`s positioned at each painting's world anchor so collection chimes and Blob voices are spatial (the GDD's acceptance rationale in SPATIAL_GAME_STUDIES: sound stays at the painting when the player turns);
- a voice cap ≤ 16 with pooling (GDD §12.3).

### 5.3 Listener pose per frame (sound.mjs:74-85)

```js
pose(position, direction, up) {
  if (!this.ctx || this.muted) return;
  const l = this.ctx.listener;
  if (l.positionX) {                       // modern AudioParam API (Chromium M138 / PICO browser)
    for (const [prefix, v] of [['position', position], ['forward', direction], ['up', up]]) {
      l[prefix + 'X'].value = v.x; l[prefix + 'Y'].value = v.y; l[prefix + 'Z'].value = v.z;
    }
  } else {                                  // legacy fallback
    l.setPosition(position.x, position.y, position.z);
    l.setOrientation(direction.x, direction.y, direction.z, up.x, up.y, up.z);
  }
}
```

### 5.4 Interruption semantics (the tested contract)

`interrupt()` is idempotent and does **not** touch the `muted` flag: it sets `interrupted=true`, disconnects the master, cancels/schedules gain to 0 at `currentTime`, stops and disconnects every tracked oscillator at `currentTime`, clears the set, and suspends the context. While interrupted, `unlock()`/`note()` are no-ops (and an `onstatechange` handler re-suspends if the context resumes by itself). `resumeByUser()` — called from a real gesture — rebuilds the master connection and ramps gain back via `setTargetAtTime(..., .018)`. The test in `test/lifecycle.test.mjs` injects a fake `AudioContext` and asserts: 9 partials scheduled for a 3-note chord, all detached/stopped at `currentTime`, `muted` stays `false`, no new voices after `unlock()` while interrupted, and sound returns only after `resumeByUser()`. Port this test shape for the Meme audio engine.

---

## 6. Persistence: localStorage plus optional Android host bridge

Echo Garden uses layered, failure-tolerant storage.

### 6.1 Safe localStorage helpers (app.mjs:11-12)

```js
const pref = (key, otherwise) => { try { return localStorage.getItem(key) ?? otherwise; } catch { return otherwise; } };
const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private browsing can still play. */ } };
```

Keys: `garden.stage.v1` (checkpoint round 0–9), `garden.muted`, `garden.quiet`, `garden.motif.v1` (encoded share code). Reads are clamped/validated (`checkpoint = Math.max(0, Math.min(SCORE.length, Math.floor(checkpoint)))`).

The songbook demonstrates **dual-write with a durability result** (songbook.mjs:12-16):

```js
function persist() {
  const code = saved(); let durable = false;
  try { localStorage.setItem(storageKey, code); durable = true; } catch {}
  try { if (bridge?.saveMotif) { bridge.saveMotif(code); durable = true; } } catch {}
  return durable;   // false → UI tells the player to copy the code instead
}
```

Neon Coaster's `leaderboard.ts:53-80` has the more defensive storage adapter: resolve `window.localStorage`/`globalThis.localStorage` safely, fall back to an in-memory `Map` when blocked, and wrap JSON parse with corruption handling. That is the pattern to extend for GDD §13 (schemaVersion 1, migrations, corrupt backup `save-corrupt-<ts>`).

### 6.2 Host bridge as a second persistence path

The Android `@JavascriptInterface` object (MainActivity.kt:40-81) exposes synchronous methods callable from the module:

```kotlin
addJavascriptInterface(BrowserBridge(), "EchoGardenHost")
@JavascriptInterface fun readStage(): Int = preferences.getInt("stage", 0)
@JavascriptInterface fun saveStage(round: Int) { if (round in 0..9) preferences.edit().putInt("stage", round).apply() }
@JavascriptInterface fun readMotif(): String = preferences.getString("motif", "") ?: ""
@JavascriptInterface fun saveMotif(code: String) {
    if (code.isEmpty() || motifPattern.matches(code)) preferences.edit().putString("motif", code).apply()
}
```

`motifPattern = Regex("EG1-[1-6]{1,8}(-[0-9A-W]{1,7})?")` — note `A-W` is exactly base-36 values 10–32 (the codec's `longest=32` gap units), so the native side validates the same grammar as the JS decoder. Meme Museum's bridge should be named `MemeMuseumHost` with `readSave(): String?` / `saveSave(json: String)` (validated against a size cap and `schemaVersion`) plus `openXR(locale, saveJson)`; SharedPreferences stores the JSON string. GDD §13 prefers IndexedDB as primary with localStorage fallback in the browser; the recommended first milestone still ships the localStorage adapter (matches the proven/testable pattern), with a `save.mjs` storage interface (`get/set/remove`) so an IndexedDB adapter can replace it without touching app logic. Save writes happen on every state change, on the 5 s throttle, and on `visibilitychange` hidden / `beforeunload` / XR session end.

### 6.3 Share codes (optional later)

`motif.mjs` is a clean example of a pure, tested compact codec (NFKC normalization, full-width digits, `EG1-` prefix, pitch digits + base-36 50 ms gap units, strict validation returning `null` rather than throwing). Meme Museum may add a `cert`/save-share code later; the same module+test style applies.

---

## 7. i18n approach

Echo Garden is zh-only with strings inline in a `render()` phase table — acceptable for it, but **Meme Museum must use the Neon Coaster dictionary pattern** because GDD §14 is the authoritative key table (about 110 keys, zh-CN default, en-US, `{n}` interpolation, nested `trackNames`-style objects for painting titles/authors).

Reference (`neon-coaster-xr/game/src/core/i18n.ts`, 143 lines):

```ts
const ZH_CN = { appTitle: '霓虹过山车', langToggle: 'English', /* ... */ };
const EN_US: UiDictionary = { appTitle: 'Neon Coaster', langToggle: '简体中文', /* ... */ };
export type UiDictionary = typeof ZH_CN;                 // compile-time key parity
export function getDictionary(locale: Locale): UiDictionary {
  return locale === 'en-US' ? EN_US : ZH_CN;
}
export function resolveInitialLocale(search?: string): Locale {
  const param = new URLSearchParams(search).get('lang')?.toLowerCase();
  return param === 'en' || param === 'en-us' ? 'en-US' : 'zh-CN';
}
```

Wiring (`main.ts:93-94, 240`): resolve locale from `?lang=` first, then persisted setting, then `navigator.language`; a `<select id="language">` and the `L` key call `engine.setLocale(...)` which persists and re-renders every `[data-copy="key"]` element. The QA captures `settings-en.png` / `station-zh.png` to verify both languages.

Zero-build adaptation for Meme Museum (`web/i18n.mjs`, pure and testable):

```js
export const LOCALES = ['zh-CN', 'en-US'];
export const DICT = { 'zh-CN': { /* GDD §14 keys */ }, 'en-US': { /* same keys */ } };
export function resolveLocale(search = '', stored = null, navLanguage = '') { /* ?lang > stored > navigator */ }
export function translate(locale, key, vars) {
  let s = DICT[locale]?.[key] ?? DICT['zh-CN'][key] ?? key;   // never render a bare key in production
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
export function missingKeys(locale) { /* test helper: key-set parity between dictionaries */ }
```

Rules for the implementation agent:

- All DOM text and all in-world CanvasTexture text go through `t(key, vars)`; painting titles use `p.titleKey` (`p1.title` … `p6.title`) so the catalog stays data-only.
- `document.documentElement.lang` updates on switch; the language toggle button label shows the *other* language (`lang.toggle`: `EN` in zh, `中文` in en).
- Persist `language` inside the save object (GDD §13.2) and/or a separate `meme-museum:lang` key; the Android `openXR` handoff URL must append `&lang=...` so the XR browser opens in the same language (Neon's bridge already does this).
- Add `test/i18n.test.mjs` asserting key parity (no missing/extra keys), interpolation, and locale resolution precedence.
- Fonts: GDD §9.6 wants Noto Sans/Serif SC + Inter (SIL OFL, subset title fonts < 1 MB); for the skeleton use system stacks (`"PingFang SC","Noto Sans SC",system-ui,sans-serif` and `"Noto Serif SC","Songti SC",Georgia,serif`) and add vendored/subset fonts with OFL license text in a later milestone.

---

## 8. How tests are structured for pure modules

Echo Garden uses only the built-in test runner — no framework, no install:

```sh
cd /Users/ln/Developer/Personal/meme-museum-xr
node --test test/*.test.mjs
```

(Verified with Node v26.13.1; the same files run under Node 20+.) Conventions observed:

- Test files live in `test/` at the project root (not inside `web/`), named `<module>.test.mjs`, importing `../web/<module>.mjs`.
- `import { test } from 'node:test'; import assert from 'node:assert/strict';`
- **Logic modules are DOM-free and three-free**, so they import directly in Node with no loader. `score.mjs`/`motif.mjs` are pure data + classes/functions.
- Platform-touching modules are tested with hand-written fakes injected via `globalThis`: `lifecycle.test.mjs` builds `EventTarget`-based page/host/session doubles with a `show()` helper; `lifecycle.test.mjs:33-53` fakes `AudioContext` (gain nodes recording values, oscillators recording start/stop/detach) and swaps `globalThis.AudioContext` in `try/finally`.
- Tests encode the design contract, not implementation details: full 9-round score run with 42 notes and exact phase transitions; wrong note keeps the correct prefix; pause during listen restarts demo on resume; codec round-trips including full-width `花谱： ＥＧ１－２１３－７Ｈ` normalization and rejection of `'EG1-127'`, `'123456123'` (9 digits > 8), `null`; visibility gate with independent signals and no auto-resume.

Recommended Meme Museum test set (all pure except `sound.test.mjs` with fakes):

| Test file | Module under test | Contract examples |
| --- | --- | --- |
| `test/gallery.test.mjs` | `web/gallery.mjs` | 6 stations catalog uniqueness (id/titleKey/color/kind); select validation; `markRestored` star clamp/max-best; `parseVisit` corrupt/oversized/unknown-version → fresh save; restored count |
| `test/i18n.test.mjs` | `web/i18n.mjs` | zh/en key-set parity for every GDD §14 key; `{n}` interpolation; `resolveLocale` precedence (`?lang=en` > stored > `navigator.language`) |
| `test/save.test.mjs` | `web/save.mjs` | safe storage with a fake localStorage that throws; JSON round trip; schema migration v1→future; corrupt string backed up and reset |
| `test/dwell.test.mjs` | `web/dwell.mjs` | dwell accumulates to 600 ms → confirm once; leave decays over 300 ms; reset on target change; no double fire with immediate confirm |
| `test/findBlobs.test.mjs` | `web/puzzles/findBlobs.mjs` | P1 needs 5 / P6 needs 4; collect idempotent; guided targets not counted as hints; hints/star mapping (0→3, 1→2, ≥2→1) |
| `test/sequence.test.mjs` | `web/puzzles/sequence.mjs` | P2 spiral order S1→S5 and P4 brightness order L1→L3; wrong step increments hints/wrongAttempts but keeps `step`; next-hint pulse selection |
| `test/tiles.test.mjs` | `web/puzzles/tiles.mjs` | 2×3=6 / 3×3=9 grids; snap decision within 0.12 m (and 80 px desktop); locked tile immovable; wrong drop stays; all locked → complete |
| `test/lifecycle.test.mjs` | `web/lifecycle.mjs` | port Echo's four-signal gate with `meme-background/foreground` event names |
| `test/sound.test.mjs` | `web/audio/sound.mjs` | fake AudioContext: chirp schedules ≤ voice cap; interrupt silences and keeps mute flag; resume only via user gesture path |
| `test/haptics.test.mjs` | `web/haptics.mjs` | no-op when `gamepad.hapticActuators` absent; respects settings flag |

Do **not** import `app.mjs` or `scene.mjs` in Node tests: `scene.mjs` imports the vendored three module and touches `document` at call time (import itself is fine, but the factory needs DOM). Browser-level verification belongs to the QA flow (`ego-qa --worker meme-museum` headless per the user's global rules; screenshots of title/gallery/card/zh-en/pause), and later device verification is manual — this task explicitly forbids adb/headset contact.

A minimal `package.json` is optional and needs no dependencies; if added, keep it to scripts only:

```json
{ "name": "meme-museum-xr", "private": true, "type": "module",
  "scripts": { "test": "node --test test/*.test.mjs", "serve": "python3 -m http.server 8080 --bind 127.0.0.1 --directory web" } }
```

---

## 9. Android host: loopback-only asset server and WebXR browser handoff

Echo Garden's Android host is the recommended port (it is simpler and closer to the zero-build web shape than Neon's AppCompatActivity stack). Three files + manifest + network config.

### 9.1 Packaging `web/` as APK assets

`app/build.gradle.kts` (echo-garden):

```kotlin
android {
    namespace = "dev.picospace.echogarden"
    compileSdk = 35
    defaultConfig {
        ndk { abiFilters.add("arm64-v8a") }
        applicationId = "dev.picospace.echogarden"
        minSdk = 32; targetSdk = 35
    }
    sourceSets["main"].assets.srcDir(rootProject.file("web"))   // the web/ tree IS the asset root
    packaging { jniLibs { useLegacyPackaging = false } }
}
```

So `web/index.html` becomes `assets/index.html`, `web/vendor/three.module.min.js` becomes `assets/vendor/three.module.min.js`, etc. For Meme Museum use e.g. `applicationId = "dev.picospace.mememuseum"` and copy the whole `web/` tree (including `vendor/` and later `assets/`).

### 9.2 The local HTTP server (`LocalGameHttpServer.kt`, 239 lines)

Why an HTTP server at all instead of `file://`/`asset://`? ES modules, `fetch`, WebXR secure-context behavior and `localStorage` all behave reliably under `http://127.0.0.1`; the PICO WebView and the external XR browser can both load the same loopback origin. The server is a dependency-free `ServerSocket` implementation (ported from Neon Coaster's MIT implementation; keep `licenses/Neon-Coaster-MIT.txt` and add the project's own LICENSE):

- Binds **only loopback**: `ServerSocket(preferredPort, 32, InetAddress.getByName("127.0.0.1"))`; preferred port Echo=18742, Neon=18477 — pick a new one for Meme (e.g. 18751) and fall back to port `0` (ephemeral) if busy; expose `boundPort` and `baseUrl = "http://127.0.0.1:$boundPort"`.
- Daemon accept thread + fixed daemon worker pool (3 threads), per-client `soTimeout = 5000`; supports only GET/HEAD; parses the request line and consumes headers; quiet catch on client disconnect.
- `GET /__health` → `{"status":"ok","app":"...","port":...}` for QA/verification.
- Path safety (`sanitizePath`): URL-decode UTF-8; reject NUL and backslash; trim leading `/`; map directory paths to `index.html`; reject any segment equal to `..`, `.`, or empty → 403; missing asset → 404.
- MIME map includes `.html → text/html; charset=utf-8`, `.js/.mjs → application/javascript; charset=utf-8`, `.css`, `.json`, `.svg`, `.png/.jpg/.jpeg/.webp`, `.glb → model/gltf-binary`, `.wasm`, `.ico`; unknown → `application/octet-stream`.
- Responses: `Content-Length`, `Cache-Control: no-cache`, `Connection: close`; reads assets fully via the `AssetStreamProvider { fun open(relativePath: String): InputStream? }` supplied by `GardenApp` (`assets.open(relativePath)`).
- `GardenApp.onCreate()` starts the server; `onTerminate()` stops it.

There is even a JVM unit test for the server in Neon (`android/app/src/test/kotlin/.../LocalGameHttpServerTest.kt`) — port it if the Android module is built in this workflow.

### 9.3 WebView activity and the XR handoff (`MainActivity.kt`)

Echo Garden uses a plain `android.app.Activity` (no AppCompat) with a stock `WebView`:

```kotlin
window.insetsController?.hide(WindowInsets.Type.systemBars())
player = WebView(this).apply {
    setBackgroundColor(Color.rgb(29, 45, 52))   // OPAQUE brand background — never Color.TRANSPARENT (pitfall §3.6)
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.allowFileAccess = false
    settings.allowContentAccess = false
    addJavascriptInterface(BrowserBridge(), "EchoGardenHost")
    webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
            request.url.scheme != "http" || request.url.encodedAuthority != Uri.parse(origin).encodedAuthority
    }
    loadUrl("$origin/")
}
setContentView(player)
```

The URL guard confines the WebView to the loopback origin (any external navigation is blocked). Neon's host adds useful hardening to copy: `settings.mediaPlaybackRequiresUserGesture = false`, `cacheMode = LOAD_NO_CACHE`, `useWideViewPort/loadWithOverviewMode`, `mixedContentMode = MIXED_CONTENT_NEVER_ALLOW`, and a `WebChromeClient.onPermissionRequest` that grants only `http://127.0.0.1:*` / `http://localhost:*` origins (relevant if the page ever requests permissions). Neon also wires `OnBackPressedCallback` to let the web app handle Back first via `window.__NEON_COASTER__?.handleBack?.()` — Meme Museum should expose `window.__MEME_MUSEUM__?.handleBack?.()` returning `"true"` when a panel/pause is open (GDD: system Back closes top panel first).

The handoff bridge builds a query-parameter URL carrying the session state and launches the PICO WebXR browser by package preference:

```kotlin
val target = Uri.parse("$origin/").buildUpon()
    .appendQueryParameter("spatial", "1")
    .appendQueryParameter("muted", ...).appendQueryParameter("quiet", ...)
    .appendQueryParameter("stage", ...).appendQueryParameter("play", ...)
    .apply { if (...) appendQueryParameter("motif", motif) }.build()
runOnUiThread {
    val preferred = listOf("com.picoxr.browser", "com.pico.browser", "com.pvr.picobrowser")
        .firstOrNull { Intent(Intent.ACTION_VIEW, target).setPackage(it).resolveActivity(packageManager) != null }
    val intent = Intent(Intent.ACTION_VIEW, target)
    if (preferred != null) intent.setPackage(preferred)
    try { startActivity(intent) } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, "请打开支持 WebXR 的浏览器。窗口模式可以继续演奏。", Toast.LENGTH_LONG).show()
    }
}
```

The web side decides which path to take (app.mjs:167-171):

```js
by('xr').addEventListener('click', async () => {
  void sound.unlock();
  if (bridge && !xrPossible) { bridge.openXR(...); return; }  // WebView lacks immersive WebXR → hand off
  try { await garden.enter(); }                                // desktop/headset browser with WebXR → inline session
  catch { by('instruction').textContent = '头显尚未进入沉浸模式。可重试或在窗口继续演奏。'; }
});
```

`xrPossible` comes from `navigator.xr.isSessionSupported('immersive-vr')`; the XR button is hidden when there is neither a host bridge nor WebXR (`by('xr').hidden = !bridge && !xrPossible`). The handoff URL is served by the same loopback server, so the PICO browser loads the identical bundle; `?spatial=1` shows XR-specific hints and the app auto-starts the round per the `stage/play/motif` params. Because `http://127.0.0.1` is a secure context, WebXR and `localStorage` work in the browser.

### 9.4 Manifest and network security

`AndroidManifest.xml` essentials (echo-garden):

- `<uses-permission android:name="android.permission.INTERNET"/>`; `<uses-feature android:name="android.hardware.vr.headtracking" android:version="1" android:required="false"/>`.
- `<queries>` for the three PICO browser packages plus an `http` VIEW intent (required on Android 11+ for `resolveActivity` package visibility).
- `<application android:name=".MemeApp" android:allowBackup="false" android:hardwareAccelerated="true"
    android:networkSecurityConfig="@xml/network_security_config"
    android:theme="@android:style/Theme.Material.NoActionBar">` — a NoTitleBar/NoActionBar theme is mandatory (see §10).
- Activity `exported="true"`, `launchMode="singleTop"`, `configChanges="screenSize|smallestScreenSize|screenLayout|orientation|density|uiMode|keyboardHidden"` (no recreate on resize/rotation), and the PICO spatial window-container metadata:

```xml
<meta-data android:name="pico.spatial.windowcontainer.id" android:value="MemeMuseum"/>
<meta-data android:name="pico.spatial.windowcontainer.style" android:value="1"/>
<meta-data android:name="pico.spatial.windowcontainer.defaultsize" android:value="1280x800"/>
<meta-data android:name="pico.spatial.windowcontainer.defaultsize.unit" android:value="dp"/>
```

The echo manifest carries the comment: *"Window sizing is OS metadata. This stock WebView host does not use the Spatial Compose SDK."* and a `spatial-lint-disable-next-line SP-ANDROID-001` marker.

`res/xml/network_security_config.xml`:

```xml
<network-security-config>
  <base-config cleartextTrafficPermitted="false"/>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
```

Only loopback cleartext is allowed; the app makes no other network requests (GDD §19 privacy: no analytics, no external calls).

Build: Android SDK 35 + JDK 21 + the repo Gradle wrapper (`./gradlew --max-workers=1 :app:assembleDebug`), AGP 8.13.2 / Kotlin 2.1.20 via `gradle/libs.versions.toml`; output `app/build/outputs/apk/debug/app-debug.apk`. Neon additionally documents 16 KB ELF alignment (`arm64-v8a` + `useLegacyPackaging=false` + `zipalign -c -P 16 4`) for Android 16 — include when the Android milestone ships.

---

## 10. PICO WebView pitfalls and how Echo Garden avoids them

Primary doc: `/Users/ln/Developer/Personal/pico-space-pro-kit/docs/PITFALLS_AND_HARDWARE_BUGS.md` §3.6 ("Spatial Compose 真机独家深坑", lines ~340-410). Related: `docs/DEVELOPER_FIELD_NOTES.md` (verify which host actually renders; packaged-asset staleness; WebView file chooser), `docs/SPATIAL_DEV_ROUTES.md` (three Chromium M138 kernels; only the Web App Runtime enables WebSpatial; PICO Browser/WebView degrade to standard 2D web).

### 10.1 The `SpatialVisibleWebView` 0-FPS black screen

**Symptom (real-device only, invisible on desktop/emulator):** in a Spatial Compose `AndroidView` host on PICO OS 6, the DOM and accessibility tree are fully loaded but the WebView region is blank/solid; Chromium DevTools shows `document.visibilityState === "hidden"` and the compositor runs at **0 FPS**; if CSS lacks viewport height the root collapses to `height: 0`.

**Root cause:** `SpatialLaunchActivity` mounts the window via the spatial compositor and keeps the host Activity's root `DecorView` at `View.INVISIBLE`; the stock `WebView`'s `AwContents` inherits `windowVisibility == INVISIBLE` and self-throttles to hidden/0 FPS.

**The documented Kotlin cure** is a `SpatialVisibleWebView` subclass that forces visibility through every override (`getWindowVisibility() → VISIBLE`, `isShown()`, `onWindowVisibilityChanged`, `dispatchWindowVisibilityChanged`, `onVisibilityChanged`, `onVisibilityAggregated(true)`, `onAttachedToWindow`, `onSizeChanged` → `ensureSpatialVisible()` which calls `onResume(); resumeTimers(); invalidate()`).

**The mandatory four-item kit:**

1. `WebView.enableSlowWholeDocumentDraw()` at init;
2. explicit `layoutParams = MATCH_PARENT/MATCH_PARENT` and `setLayerType(View.LAYER_TYPE_HARDWARE, null)` plus `android:hardwareAccelerated="true"` on both `<application>` and the Activity;
3. never set the WebView background to pure `Color.TRANSPARENT` on a spatial container (some compositor layers drop fully-transparent WebView layers) — use an opaque content-matching color (Echo uses `Color.rgb(29,45,52)`; Meme should use the warm gallery base e.g. `Color.parseColor("#F6F1E7")` or the stage's dark loading color);
4. page CSS must force full viewport: `html, body { width:100%; height:100%; }` and `min-height: 100vh; min-height: 100dvh;` (Echo's `main { min-height: 100svh }` and `.stage { height: calc(100svh - 202px) }` do this; use `svh/dvh` with `vh` fallback).

**Second pitfall — black ActionBar clipping:** without a NoTitleBar theme the system draws the legacy black Android `ActionBar` (~18 dp) over the window top, clipping buttons. Fix: `res/values/themes.xml` with `<style name="Theme.MemeMuseum" parent="@android:style/Theme.Translucent.NoTitleBar.Fullscreen"/>` (or `Theme.Material.NoActionBar` as Echo uses) attached to both `<application>` and the Activity. Echo's manifest uses `@android:style/Theme.Material.NoActionBar` and hides system bars via `WindowInsetsController`/`insetsController.hide(systemBars())`.

**Third — native bottom Toolbar contrast and edge clipping:** PICO OS 6's system Toolbar capsule is bright frosted gray; put high-contrast dark solid capsules under it (GDD's 64 dp teal `#2E7D7B` primary with white text satisfies this); keep rotated/floating 3D cards conservative (yaw ≤ 4°, 36–44 dp side inset) to avoid window-rect clipping.

### 10.2 How Echo Garden sidesteps the whole class

Echo Garden deliberately does **not** use Spatial Compose / `AndroidView`. It ships a plain full-screen `Activity` whose `setContentView(player)` is the WebView itself, hosted as a normal PICO spatial **window container** via the `pico.spatial.windowcontainer.*` metadata. Therefore the `DecorView=INVISIBLE` SpatialLaunchActivity path is never taken; the WebView is a normal visible Activity window. Its defensive choices map 1:1 to the pitfall kit anyway:

- `android:hardwareAccelerated="true"` on the application;
- NoActionBar theme + hidden system bars (no black title bar);
- opaque WebView background color matching the page's dark stage (`#1d2d34`), and the page itself paints an opaque gradient stage;
- viewport-fit=cover meta and `100svh`/`env(safe-area-inset-bottom)` CSS so the layout never collapses;
- explicit `onPause()/onResume()` forwarding plus synthetic `garden-background/foreground` events so the web lifecycle gate stays correct even if the WebView's own visibility signals are odd;
- `player.onPause()`/`onResume()` around Activity lifecycle (Neon additionally calls them in `onStop/onStart`);
- the WebView is used only for the **2D window play** (DOM buttons + WebGL canvas); immersive WebXR is never expected inside the WebView — the app detects `navigator.xr` support and, when the bridge exists but `isSessionSupported('immersive-vr')` is false, hands the exact session state to `com.picoxr.browser`/`com.pico.browser`/`com.pvr.picobrowser` over the same loopback URL. This matches the field note that the in-app WebView and PICO Browser share Chromium but only the browser/runtime path exposes the full WebXR runtime.

### 10.3 Other device/QA notes from the docs

- **Stale packaged assets:** after building an APK, unzip the APK and diff its `assets/` tree against the source `web/` (entry HTML, scripts, vendor, licenses); verify with `apksigner verify --print-certs` and `aapt2 dump badging`. Field notes record a case where the installed APK still ran an old web bundle.
- **WebView file chooser:** if Meme later adds save import via `<input type=file>`, the host must implement `WebChromeClient.onShowFileChooser` (default cancels); the skeleton has no file inputs.
- **Do not claim XR from window animation:** acceptance must record the actual session mode (`none`/`immersive-vr`/`immersive-ar`) and binocular presentation after entering; desktop/WebView single-eye animation does not prove headset XR (DEVELOPER_FIELD_NOTES).
- **No headset work in this task:** the brief forbids adb; device verification (72 fps, controller/hand/gaze each completing one painting, 30-min soak per GDD §17) is a later milestone with the user's explicit go-ahead.

---

## 11. Recommended file layout for `meme-museum-xr`

This follows the Echo Garden pattern (flat `web/` modules + root `test/`) and maps every GDD subsystem to a pure-testable module. Start with the skeleton in §12; grow into this tree milestone by milestone (GDD §20 M1 vertical slice first).

```
/Users/ln/Developer/Personal/meme-museum-xr/
  LICENSE                         # MIT for project code (add before first commit)
  README.md                       # run: python3 -m http.server 8080 --bind 127.0.0.1 --directory web
                                  # test: node --test test/*.test.mjs ; Android build instructions
  THIRD_PARTY_NOTICES.md          # three.js r174 MIT; Neon-Coaster HTTP server MIT; OFL fonts; CC0 asset ledger pointer
  package.json                    # optional, scripts only, zero dependencies
  docs/
    GDD.md                        # exists — design baseline (do not rewrite)
    TECH_NOTES.md                 # this file
    ASSETS.md                     # GDD §19 license ledger (PD painting URLs/labels, CC0, OFL)
  web/
    index.html                    # shell: canvas#museum, header nav, caption, station card, HUD, sr-only live region
    style.css                     # warm gallery design tokens (GDD §9.3), 60px targets, glass cards, svh, a11y, reduced-motion
    app.mjs                       # composition root: boot, render(), action router, keyboard, bridge, URL params, save flush
    config.mjs                    # ALL tunables from GDD §5 (dwellMs 600, leaveDecayMs 300, snapRadiusM .12,
                                  #   grids, sequence notes, hintMs 20000, budgets, palette hex) — pure data
    i18n.mjs                      # DICT zh-CN/en-US keyed by GDD §14; resolveLocale(); t(); key-parity helper
    gallery.mjs                  # PAINTINGS catalog (p1..p6: titleKey/authorKey/kind/targets/positions/colors) + visit state
    save.mjs                      # storage adapter (localStorage safe wrapper + in-memory fallback), parse/serialize,
                                  #   schemaVersion + migration + corrupt backup; IndexedDB adapter later behind same interface
    lifecycle.mjs                # watchVisibility(page, host, interrupt) — four-signal gate (ported from echo-garden)
    dwell.mjs                    # PURE gaze-dwell progress state machine (accumulate/decay/confirm-once)
    haptics.mjs                   # pulse(ms) wrapper over XRGamepad.hapticActuators; no-op without support/setting
    audio/
      sound.mjs                   # MemeSound: master/sfx/ambience/music buses, chirp synth table (GDD §8.5),
                                  #   per-station HRTF panners, listener pose, interrupt/resume semantics
    puzzles/
      findBlobs.mjs               # PURE find-target state (found ids, guided flags, hints, stars) — P1=5/P6=4
      sequence.mjs                # PURE ordered-light state (P2 spiral S1..S5, P4 brightness L1..L3; no reset on error)
      tiles.mjs                   # PURE tile grid + snap decision (2x3/3x3, radius .12m/.10m, 80px desktop)
    scene.mjs                     # createMuseumScene(): renderer/loop/resize/raycast/pointer+hover/XR controllers+hands/
                                  #   rig alignment/3D panels; returns enter/exit/setVisit/refreshLabels/clearHover/dispose
    gallery3d.mjs                 # circular warm-white gallery: floor/wall, 6 station rigs, lights, instanced props (later)
    blob.mjs                      # original Blob procedural model + animation states (idle/peek/giggle/run/point/celebrate/oops/wave)
    puzzles3d/
      findLayer.mjs               # Blob targets + hit spheres + collect shrink/star particles
      sequenceLayer.mjs          # light points + spiral path + pulse/hint
      tilesLayer.mjs              # painting tiles, drag plane, snap lerp, ghost slots
    ui3d.mjs                      # CanvasTexture glass panels / progress rings / certificates (textPanel pattern)
    flat.mjs                      # DOM/SVG fallback gallery implementing the scene interface (context-lost / no-WebGL)
    vendor/
      three.module.min.js         # COPY from echo-garden (Three.js 0.174.0 ESM public API, ~337 KB)
      three.core.min.js           # COPY too — required relative import of three.module.min.js (~370 KB)
      LICENSE-three.txt           # COPY upstream MIT
    assets/                       # later: PD paintings (KTX2/ASTC), CC0 PBR/HDRI/audio, subset fonts — all with credits
  test/
    gallery.test.mjs
    i18n.test.mjs
    save.test.mjs
    dwell.test.mjs
    findBlobs.test.mjs
    sequence.test.mjs
    tiles.test.mjs
    lifecycle.test.mjs
    sound.test.mjs
    haptics.test.mjs
  android/                        # later milestone: port echo-garden app module (or copy at repo root as echo does)
    app/src/main/kotlin/dev/picospace/mememuseum/
      MemeApp.kt                  # Application + LocalGameHttpServer lifecycle
      LocalGameHttpServer.kt      # ported MIT loopback server (new preferred port, app id, health JSON)
      MainActivity.kt             # WebView + MemeMuseumHost bridge + openXR(locale,save) handoff + back handling
    app/src/main/AndroidManifest.xml
    app/src/main/res/xml/network_security_config.xml
    gradle/libs.versions.toml, gradle wrapper, build.gradle.kts
```

Copy the vendor files now (the brief's architecture step; the implementation agent runs these). **Both minified files are required** because this r174 vendor split has `three.module.min.js` import `./three.core.min.js`:

```sh
mkdir -p /Users/ln/Developer/Personal/meme-museum-xr/web/vendor
cp /Users/ln/Developer/Personal/pico-space-pro-kit/examples/echo-garden/web/vendor/three.module.min.js \
   /Users/ln/Developer/Personal/meme-museum-xr/web/vendor/
cp /Users/ln/Developer/Personal/pico-space-pro-kit/examples/echo-garden/web/vendor/three.core.min.js \
   /Users/ln/Developer/Personal/meme-museum-xr/web/vendor/
cp /Users/ln/Developer/Personal/pico-space-pro-kit/examples/echo-garden/web/vendor/LICENSE-three.txt \
   /Users/ln/Developer/Personal/meme-museum-xr/web/vendor/
```

Verify the copy with `node --input-type=module -e "import('/Users/ln/Developer/Personal/meme-museum-xr/web/scene.mjs')"` after placing the skeleton files (or simply serve and load the page).

When porting the Android server, also copy `/Users/ln/Developer/Personal/pico-space-pro-kit/examples/echo-garden/licenses/Neon-Coaster-MIT.txt` into `meme-museum-xr/android/licenses/` (or `THIRD_PARTY_NOTICES.md`) because that server is Neon Coaster's MIT work.

---

## 12. Minimal working skeleton (copy-ready)

The following files form a runnable M1 skeleton: a warm gallery with six stations (the GDD's p1–p6 catalog), mouse-hover highlight + click select + keyboard `1–6`/`L`/`Esc`, bilingual keys, safe save, the four-signal lifecycle gate, WebXR controller-ray/pinch entry with hand-tracking optional feature and seated rig alignment, and a DOM-only fallback when WebGL is unavailable. It uses only the vendored `three.module.min.js` from §11. It is intentionally small; later agents replace the placeholder art with PD paintings and add the puzzle modules behind the same seams.

Markers `<!-- copy-file: ... -->` precede each block; the same blocks are extracted and syntax-checked during this notes step.

<!-- copy-file: web/index.html -->
```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#F6F1E7">
  <title>Meme Museum · 抽象名画馆</title>
  <link rel="stylesheet" href="./style.css">
</head>
<body>
<main>
  <section class="stage" aria-label="抽象名画馆画廊">
    <canvas id="museum-canvas" aria-label="三维画廊，悬停或注视画作，单击选择"></canvas>
    <header class="topbar">
      <span class="identity"><span class="dot" aria-hidden="true"></span><span id="app-title">抽象名画馆 · 黄团修复师</span></span>
      <nav aria-label="设置">
        <button id="lang-toggle" type="button" class="chip" aria-pressed="false">EN</button>
        <button id="xr-button" type="button" class="chip primary" hidden>进入头显</button>
      </nav>
    </header>
    <div class="caption">
      <span id="app-subtitle">六幅名画，等你修复</span>
      <strong id="progress" class="progress"></strong>
    </div>
    <article id="station-card" class="card" hidden aria-live="polite">
      <h2 id="card-title"></h2>
      <p id="card-author" class="card-author"></p>
      <p id="card-meta" class="card-meta"></p>
      <p id="card-status" class="card-status"></p>
      <button id="card-close" type="button" class="chip primary">关闭</button>
    </article>
  </section>
  <section class="desk" aria-label="展厅选择">
    <div id="station-keys" class="station-keys" role="group" aria-label="六个展厅，数字键 1 至 6 可直达"></div>
    <p id="hint" class="foot"></p>
    <div id="announce" class="sr-only" role="status" aria-live="polite"></div>
  </section>
</main>
<script type="module" src="./app.mjs"></script>
</body>
</html>
```

<!-- copy-file: web/style.css -->
```css
:root {
  color-scheme: light;
  --ink: #2E2A24;
  --muted: #6B6256;
  --paper: #F8F4EC;
  --wall: #F6F1E7;
  --teal: #2E7D7B;
  --teal-soft: #DCEBE9;
  --gold: #F5A623;
  --blob: #FFD23F;
  --hit-min: 60px;
  --gap: 16px;
  font: 17px/1.55 "PingFang SC", "Noto Sans SC", "Microsoft YaHei", Inter, system-ui, sans-serif;
}
* { box-sizing: border-box; }
html, body { margin: 0; width: 100%; height: 100%; min-height: 100vh; min-height: 100dvh; background: var(--paper); color: var(--ink); }
button { font: inherit; cursor: pointer; touch-action: manipulation; min-width: var(--hit-min); min-height: var(--hit-min); }
button:focus-visible { outline: 3px solid var(--teal); outline-offset: 3px; }
[hidden] { display: none !important; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
main { min-height: 100svh; display: flex; flex-direction: column; }
.stage { position: relative; flex: 1; min-height: 380px; height: calc(100svh - 196px); overflow: hidden; background: var(--wall); isolation: isolate; }
#museum-canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: manipulation; display: block; }
.topbar { position: absolute; top: max(10px, env(safe-area-inset-top)); left: clamp(16px, 4vw, 64px); right: clamp(16px, 4vw, 64px); display: flex; align-items: center; justify-content: space-between; gap: 12px; z-index: 2; }
.identity { display: flex; align-items: center; gap: 10px; font: 600 clamp(16px, 1.6vw, 22px)/1.2 "Noto Serif SC", "Songti SC", Georgia, serif; }
.identity .dot { width: 14px; height: 14px; border-radius: 50%; background: var(--blob); box-shadow: 0 0 0 4px rgba(255,210,63,.25); }
nav { display: flex; gap: var(--gap); }
.chip { border: 1px solid rgba(46,42,36,.12); border-radius: 999px; padding: 10px 20px; background: rgba(255,255,255,.78); color: var(--ink); backdrop-filter: blur(12px); }
.chip.primary { background: var(--teal); color: #fff; border-color: transparent; }
.chip[aria-pressed="true"] { background: var(--teal-soft); color: var(--teal); }
.caption { position: absolute; left: clamp(16px, 4vw, 64px); top: clamp(64px, 10vh, 96px); z-index: 1; pointer-events: none; display: flex; flex-direction: column; gap: 4px; text-shadow: 0 1px 12px rgba(246,241,231,.8); }
.caption span { color: var(--muted); font-size: 14px; letter-spacing: .08em; }
.progress { font-size: clamp(20px, 2.4vw, 30px); font-weight: 600; }
.card { position: absolute; right: clamp(16px, 4vw, 64px); bottom: clamp(16px, 4vh, 40px); z-index: 3; width: min(380px, calc(100% - 32px)); padding: 22px 24px; border-radius: 28px; background: rgba(255,255,255,.78); backdrop-filter: blur(18px); box-shadow: 0 12px 40px rgba(74,58,32,.14); }
.card h2 { margin: 0 0 4px; font: 600 26px/1.3 "Noto Serif SC", "Songti SC", Georgia, serif; }
.card-author { margin: 0 0 8px; color: var(--muted); font-size: 14px; }
.card-meta { margin: 0 0 4px; font-size: 14px; color: var(--teal); font-weight: 600; }
.card-status { margin: 0 0 14px; font-size: 15px; }
.desk { padding: 12px clamp(16px, 4vw, 64px) max(12px, env(safe-area-inset-bottom)); background: var(--paper); }
.station-keys { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--gap); }
.station-key { border: 1px solid rgba(46,42,36,.1); border-radius: 16px; padding: 10px 8px; background: #fff; color: var(--ink); font-size: 15px; font-weight: 600; display: flex; flex-direction: column; align-items: center; gap: 2px; }
.station-key small { font-size: 12px; color: var(--muted); font-weight: 400; }
.station-key.selected { background: var(--teal); color: #fff; border-color: var(--teal); }
.station-key.selected small { color: rgba(255,255,255,.85); }
.station-key.restored::after { content: "★"; color: var(--gold); font-size: 13px; }
.station-key.selected.restored::after { color: #fff; }
.foot { margin: 10px 2px 0; color: var(--muted); font-size: 14px; }
@media (max-width: 760px) {
  .stage { height: calc(100svh - 268px); min-height: 360px; }
  .station-keys { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .card { left: 16px; right: 16px; width: auto; padding: 18px; }
  .identity span:last-child { font-size: 15px; max-width: 46vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: 0s !important; animation: none !important; } }
```

<!-- copy-file: web/i18n.mjs -->
```js
// Pure i18n: dictionaries + locale resolution. No DOM, no three.
// Keys mirror docs/GDD.md section 14 (extend DICT with the full table in M3).
export const LOCALES = ['zh-CN', 'en-US'];

export const DICT = {
  'zh-CN': {
    'app.title': '抽象名画馆 · 黄团修复师',
    'app.subtitle': '六幅名画，等你修复',
    'lang.toggle': 'EN',
    'hint.desktop': '移动鼠标注视画作（悬停即凝视），单击选择；数字键 1–6 选站；L 切换语言；Esc 关闭卡片。',
    'hint.xr': '用手柄射线或手势捏合选择画作；没有手柄时可用头部凝视停留确认。',
    'xr.enter': '进入头显',
    'xr.fail': '未能进入沉浸模式，可继续在窗口浏览。',
    'card.close': '关闭',
    'gallery.progress': '修复进度 {restored}/6',
    'gallery.stationStatus.restored': '已修复 · 证书已收录',
    'gallery.stationStatus.available': '待修复 · 点击或凝视进入',
    'webgl.lost': '3D 上下文丢失，仍可用下方展厅按钮浏览。',
    'p1.title': '蒙娜丽莎', 'p1.author': '列奥纳多·达·芬奇 · 约 1503–1519',
    'p2.title': '星月夜', 'p2.author': '文森特·梵高 · 1889',
    'p3.title': '呐喊', 'p3.author': '爱德华·蒙克 · 1893',
    'p4.title': '戴珍珠耳环的少女', 'p4.author': '约翰内斯·维米尔 · 约 1665',
    'p5.title': '神奈川冲浪里', 'p5.author': '葛饰北斋 · 约 1831',
    'p6.title': '维纳斯的诞生', 'p6.author': '桑德罗·波提切利 · 约 1485',
  },
  'en-US': {
    'app.title': 'Meme Museum: Blob Restorer',
    'app.subtitle': 'Six masterpieces waiting to be restored',
    'lang.toggle': '中文',
    'hint.desktop': 'Move the mouse to gaze at a painting and click to select; keys 1–6 choose stations; L switches language; Esc closes the card.',
    'hint.xr': 'Point with a controller ray or pinch with a hand; without a controller, head gaze dwell confirms.',
    'xr.enter': 'Enter Headset',
    'xr.fail': 'Immersive mode could not start; window browsing still works.',
    'card.close': 'Close',
    'gallery.progress': 'Restored {restored}/6',
    'gallery.stationStatus.restored': 'Restored · certificate archived',
    'gallery.stationStatus.available': 'To restore · click or gaze to enter',
    'webgl.lost': '3D context lost; the station buttons below still work.',
    'p1.title': 'Mona Lisa', 'p1.author': 'Leonardo da Vinci · c. 1503–1519',
    'p2.title': 'The Starry Night', 'p2.author': 'Vincent van Gogh · 1889',
    'p3.title': 'The Scream', 'p3.author': 'Edvard Munch · 1893',
    'p4.title': 'Girl with a Pearl Earring', 'p4.author': 'Johannes Vermeer · c. 1665',
    'p5.title': 'The Great Wave off Kanagawa', 'p5.author': 'Katsushika Hokusai · c. 1831',
    'p6.title': 'The Birth of Venus', 'p6.author': 'Sandro Botticelli · c. 1485',
  },
};

export function resolveLocale(search = '', stored = null, navLanguage = '') {
  const param = new URLSearchParams(search).get('lang')?.toLowerCase();
  if (param === 'en' || param === 'en-us') return 'en-US';
  if (param === 'zh' || param === 'zh-cn') return 'zh-CN';
  if (stored === 'en-US' || stored === 'zh-CN') return stored;
  return String(navLanguage || '').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
}

export function translate(locale, key, vars) {
  let s = DICT[locale]?.[key] ?? DICT['zh-CN'][key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

// Test helper: every key in the zh dictionary must exist in en and vice versa.
export function keyParity() {
  const zh = Object.keys(DICT['zh-CN']).sort();
  const en = Object.keys(DICT['en-US']).sort();
  return { missingInEn: zh.filter(k => !en.includes(k)), missingInZh: en.filter(k => !zh.includes(k)) };
}
```

<!-- copy-file: web/gallery.mjs -->
```js
// Pure gallery domain: the six-station catalog (GDD section 4/14) and visit state.
// No DOM, no three — safe for node --test.
export const PAINTINGS = [
  { id: 'p1', index: 0, titleKey: 'p1.title', authorKey: 'p1.author', kind: 'find',     targets: 5, color: '#C9A876', accent: '#2E7D7B' },
  { id: 'p2', index: 1, titleKey: 'p2.title', authorKey: 'p2.author', kind: 'sequence', targets: 5, color: '#3E5C8A', accent: '#F5A623' },
  { id: 'p3', index: 2, titleKey: 'p3.title', authorKey: 'p3.author', kind: 'tiles',    targets: 6, color: '#B5533C', accent: '#E8912D' },
  { id: 'p4', index: 3, titleKey: 'p4.title', authorKey: 'p4.author', kind: 'sequence', targets: 3, color: '#4A6B57', accent: '#0072B2' },
  { id: 'p5', index: 4, titleKey: 'p5.title', authorKey: 'p5.author', kind: 'tiles',    targets: 9, color: '#2F6E8C', accent: '#E69F00' },
  { id: 'p6', index: 5, titleKey: 'p6.title', authorKey: 'p6.author', kind: 'find',     targets: 4, color: '#C98A9B', accent: '#F5A623' },
];
export const STATION_COUNT = PAINTINGS.length;
export const SAVE_SCHEMA_VERSION = 1;

export function freshVisit(locale = 'zh-CN') {
  return { schemaVersion: SAVE_SCHEMA_VERSION, locale, selected: -1, restored: {}, stars: {}, hints: {} };
}

export function selectStation(visit, index) {
  if (!visit || !Number.isInteger(index) || index < 0 || index >= STATION_COUNT) return visit ?? freshVisit();
  return { ...visit, selected: index };
}

// Stars derive from hintsUsed (GDD section 7): 0 hints -> 3, 1 -> 2, >=2 -> 1.
export function starsForHints(hintsUsed) {
  if (!Number.isInteger(hintsUsed) || hintsUsed < 0) return 1;
  return hintsUsed === 0 ? 3 : hintsUsed === 1 ? 2 : 1;
}

export function markRestored(visit, index, hintsUsed = 0) {
  const painting = PAINTINGS[index];
  if (!painting) return visit;
  const stars = starsForHints(hintsUsed);
  const previousBest = visit.stars[painting.id] ?? 0;
  return {
    ...visit,
    restored: { ...visit.restored, [painting.id]: true },
    stars: { ...visit.stars, [painting.id]: Math.max(previousBest, stars) },
    hints: { ...visit.hints, [painting.id]: hintsUsed },
  };
}

export function restoredCount(visit) {
  return PAINTINGS.filter(p => visit.restored?.[p.id] === true).length;
}

// Defensive parse: any bad/oversized/unknown-version payload yields a fresh visit.
export function parseVisit(raw) {
  const fallback = freshVisit();
  if (typeof raw !== 'string' || raw.length > 20000) return fallback;
  let v;
  try { v = JSON.parse(raw); } catch { return fallback; }
  if (!v || v.schemaVersion !== SAVE_SCHEMA_VERSION) return fallback;
  const restored = {}, stars = {}, hints = {};
  for (const p of PAINTINGS) {
    if (v.restored?.[p.id] === true) restored[p.id] = true;
    const s = v.stars?.[p.id];
    if (Number.isInteger(s) && s >= 1 && s <= 3) stars[p.id] = s;
    const h = v.hints?.[p.id];
    if (Number.isInteger(h) && h >= 0) hints[p.id] = h;
  }
  const selected = Number.isInteger(v.selected) && v.selected >= 0 && v.selected < STATION_COUNT ? v.selected : -1;
  const locale = v.locale === 'en-US' ? 'en-US' : 'zh-CN';
  return { schemaVersion: SAVE_SCHEMA_VERSION, locale, selected, restored, stars, hints };
}

export function serializeVisit(visit) { return JSON.stringify(visit); }
```

<!-- copy-file: web/lifecycle.mjs -->
```js
// Four independent visibility signals gate play (ported from echo-garden/lifecycle.mjs).
// page: document-like EventTarget with .hidden; host: window-like EventTarget;
// the Android host dispatches 'meme-background'/'meme-foreground' on window.
export function watchVisibility(page, host, interrupt) {
  let session = null, nativeVisible = true, pagePresent = true;
  const available = () => nativeVisible && pagePresent && !page.hidden &&
    (!session || session.visibilityState === 'visible');
  const check = () => { if (!available()) interrupt(); };
  function end() {
    if (!session) return;
    session.removeEventListener('visibilitychange', check);
    session.removeEventListener('end', end);
    session = null;
    interrupt();
  }
  page.addEventListener('visibilitychange', check);
  host.addEventListener('pagehide', () => { pagePresent = false; interrupt(); });
  host.addEventListener('pageshow', () => { pagePresent = true; check(); });
  host.addEventListener('meme-background', () => { nativeVisible = false; interrupt(); });
  host.addEventListener('meme-foreground', () => { nativeVisible = true; check(); });
  return {
    available,
    watch(next) {
      if (next === session) return;
      if (session) end();
      session = next;
      session.addEventListener('visibilitychange', check);
      session.addEventListener('end', end);
      check();
    },
  };
}
```

<!-- copy-file: web/scene.mjs -->
```js
// Meme Museum skeleton scene — three.js r174 vendored ESM.
// Proven Echo Garden seams: setAnimationLoop, ResizeObserver framing with setSize(w,h,false),
// Raycaster + invisible userData hit spheres, renderer.xr.getController rays + 'select',
// optional hand-tracking session, one-time seated rig alignment, context-lost hook.
import * as T from './vendor/three.module.min.js';

const WALL = '#F6F1E7';
const FLOOR = '#EFE7D8';
const INK = '#2E2A24';
const TEAL = '#2E7D7B';
const BLOB_YELLOW = '#FFD23F';

function artTexture(p, t) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 384;
  const c = canvas.getContext('2d');
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const redraw = () => {
    const g = c.createLinearGradient(0, 0, 512, 384);
    g.addColorStop(0, p.color); g.addColorStop(1, '#F8F4EC');
    c.fillStyle = g; c.fillRect(0, 0, 512, 384);
    c.globalAlpha = .85; c.fillStyle = p.accent;
    c.beginPath(); c.arc(256, 160, 96, 0, Math.PI * 2); c.fill();
    c.globalAlpha = .35; c.fillStyle = '#FFFFFF';
    c.beginPath(); c.arc(222, 132, 40, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 40px "Noto Serif SC", "Songti SC", Georgia, serif';
    c.fillText(t(p.titleKey), 256, 322, 470);
    texture.needsUpdate = true;
  };
  redraw();
  return { texture, redraw };
}

function labelTexture(p, t) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const c = canvas.getContext('2d');
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const redraw = () => {
    c.clearRect(0, 0, 512, 128);
    c.fillStyle = 'rgba(255,255,255,.92)';
    c.beginPath(); c.roundRect(4, 8, 504, 112, 20); c.fill();
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '600 34px "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
    c.fillText(t(p.titleKey), 256, 48, 480);
    c.fillStyle = '#6B6256'; c.font = '400 22px "PingFang SC", system-ui, sans-serif';
    c.fillText(t(p.authorKey), 256, 88, 480);
    texture.needsUpdate = true;
  };
  redraw();
  return { texture, redraw };
}

export function createMuseumScene({ canvas, paintings, t, onSelect, onHover, onSession, hasFocus, onContextLost }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.45));
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFramebufferScaleFactor(.92);

  const scene = new T.Scene();
  scene.background = new T.Color(WALL);
  const rig = new T.Group(); scene.add(rig);
  const camera = new T.PerspectiveCamera(46, 1, .07, 80);
  rig.add(camera);

  scene.add(new T.HemisphereLight('#FFF4E0', '#C9B89E', 1.1));
  const keyLight = new T.DirectionalLight('#FFE2B0', 2.0);
  keyLight.position.set(-3, 6, 3); scene.add(keyLight);
  const fillLight = new T.DirectionalLight('#FFF1DC', .8);
  fillLight.position.set(4, 3, -2); scene.add(fillLight);

  const floor = new T.Mesh(
    new T.CircleGeometry(8, 56),
    new T.MeshStandardMaterial({ color: FLOOR, roughness: .35, metalness: .05 }),
  );
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const wall = new T.Mesh(
    new T.CylinderGeometry(7.6, 7.6, 4.2, 56, 1, true),
    new T.MeshStandardMaterial({ color: WALL, roughness: .9, side: T.BackSide }),
  );
  wall.position.y = 2.1; scene.add(wall);

  // Blob placeholder (GDD section 8): soft yellow body + dot eyes; replaced by web/blob.mjs.
  const blob = new T.Group();
  const blobBody = new T.Mesh(new T.SphereGeometry(.21, 20, 16),
    new T.MeshStandardMaterial({ color: BLOB_YELLOW, roughness: .6 }));
  blobBody.scale.set(1, .92, 1); blobBody.position.y = .2; blob.add(blobBody);
  const eyeMat = new T.MeshBasicMaterial({ color: '#33281C' });
  const glintMat = new T.MeshBasicMaterial({ color: '#FFFFFF' });
  for (const sx of [-1, 1]) {
    const eye = new T.Mesh(new T.SphereGeometry(.028, 10, 8), eyeMat);
    eye.position.set(sx * .07, .235, .19); blob.add(eye);
    const glint = new T.Mesh(new T.SphereGeometry(.009, 8, 6), glintMat);
    glint.position.set(sx * .078, .245, .213); blob.add(glint);
  }
  blob.position.set(0, 0, .15); scene.add(blob);
  let blobHop = 0;

  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2();
  const tmpQuat = new T.Quaternion();
  const targets = [];
  const items = paintings.map((p, i) => {
    const group = new T.Group();
    group.position.set((i - (paintings.length - 1) / 2) * 1.0, 0,
      -2.2 - .55 * Math.cos(((i - 2.5) / 2.5) * Math.PI / 2));

    const frame = new T.Mesh(new T.BoxGeometry(1.14, .86, .07),
      new T.MeshStandardMaterial({ color: '#C9A876', roughness: .55, metalness: .05,
        emissive: new T.Color(p.accent), emissiveIntensity: 0 }));
    frame.position.set(0, 1.45, -.04); group.add(frame);

    const art = artTexture(p, t);
    const artMesh = new T.Mesh(new T.PlaneGeometry(1.0, .74),
      new T.MeshBasicMaterial({ map: art.texture, side: T.DoubleSide }));
    artMesh.position.set(0, 1.45, .005); group.add(artMesh);

    const label = labelTexture(p, t);
    const labelMesh = new T.Mesh(new T.PlaneGeometry(.92, .23),
      new T.MeshBasicMaterial({ map: label.texture, transparent: true, side: T.DoubleSide }));
    labelMesh.position.set(0, .92, .02); group.add(labelMesh);

    const ring = new T.Mesh(new T.RingGeometry(.42, .47, 44),
      new T.MeshBasicMaterial({ color: '#F6E7C8', transparent: true, opacity: .5, side: T.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .012; group.add(ring);

    // Invisible generous hit volume (material invisible, mesh still raycastable).
    const hit = new T.Mesh(new T.SphereGeometry(.6, 10, 8),
      new T.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, 1.35, 0); hit.userData.station = i; group.add(hit);
    targets.push(hit);

    scene.add(group);
    return { p, group, frame, art, label, ring, hover: 0, lit: false, selected: false, restored: false };
  });

  function frameDesktop() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    camera.aspect = w / h;
    const d = Math.max(0, 2.9 / camera.aspect - 1);
    camera.fov = 46;
    camera.position.set(0, 1.5 + d * .12, 1.4 + d * 1.9);
    camera.lookAt(0, 1.25, -2.4);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.setSize(w, h, false);
  }
  const resizeObserver = new ResizeObserver(() => { if (!renderer.xr.isPresenting) frameDesktop(); });
  resizeObserver.observe(canvas);
  frameDesktop();

  let hovered = -1;
  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0].object.userData.station : -1;
  }
  canvas.addEventListener('pointermove', e => {
    if (renderer.xr.isPresenting) return;
    const id = pickAt(e.clientX, e.clientY);
    if (id !== hovered) { hovered = id; onHover?.(id); }
  });
  canvas.addEventListener('pointerup', e => {
    if (renderer.xr.isPresenting || e.button !== 0) return;
    const id = pickAt(e.clientX, e.clientY);
    if (id >= 0) onSelect?.(id);
  });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); onContextLost?.(); });

  function aimAt(controller) {
    controller.getWorldPosition(raycaster.ray.origin);
    controller.getWorldQuaternion(tmpQuat);
    raycaster.ray.direction.set(0, 0, -1).applyQuaternion(tmpQuat);
    const hits = raycaster.intersectObjects(targets, false);
    return hits[0] ?? null;
  }
  // 'select' fires for controller trigger AND WebXR hand pinch target rays.
  const beamGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, -1)]);
  const beamMat = new T.LineBasicMaterial({ color: TEAL, transparent: true, opacity: .7 });
  const controllers = [0, 1].map(i => {
    const controller = renderer.xr.getController(i);
    const beam = new T.Line(beamGeo, beamMat);
    beam.scale.z = 2.6; beam.visible = false;
    controller.add(beam); rig.add(controller);
    controller.addEventListener('connected', e => { controller.userData.source = e.data; beam.visible = true; });
    controller.addEventListener('disconnected', () => { controller.userData.source = null; beam.visible = false; });
    controller.addEventListener('select', () => {
      const hit = aimAt(controller);
      if (hit) onSelect?.(hit.object.userData.station);
    });
    return { controller, beam };
  });

  let centerNext = false;
  const poseDir = new T.Vector3(), poseQuat = new T.Quaternion(), rigBase = new T.Vector3();
  renderer.xr.addEventListener('sessionstart', () => {
    camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0);
    centerNext = true;
    onSession?.(renderer.xr.getSession());
  });
  renderer.xr.addEventListener('sessionend', () => {
    rig.rotation.set(0, 0, 0); rig.position.set(0, 0, 0);
    controllers.forEach(({ beam }) => { beam.visible = false; });
    frameDesktop();
  });

  let previous = 0;
  renderer.setAnimationLoop((ms, frame) => {
    if (!hasFocus?.()) { previous = ms; return; }
    const dt = Math.min(.05, (ms - previous) * .001 || 0);
    previous = ms;
    const time = ms * .001;

    blobHop = Math.max(0, blobHop - dt * 1.6);
    blob.scale.y = 1 + Math.sin(time * 2.4) * .03;
    blob.rotation.y = Math.sin(time * .5) * .15;
    blob.position.y = Math.abs(Math.sin(blobHop * Math.PI)) * .16 * blobHop;

    items.forEach((it, i) => {
      const wantHover = i === hovered ? 1 : 0;
      it.hover += (wantHover - it.hover) * Math.min(1, dt * 12);
      const lit = i === hovered || it.selected;
      if (lit !== it.lit) { it.lit = lit; it.art.redraw(); it.label.redraw(); }
      it.frame.material.emissiveIntensity = it.hover * .35;
      const ringPulse = it.restored ? 0 : .12 * Math.sin(time * 1.6 + i);
      it.ring.material.opacity = (it.restored ? .8 : .42 + ringPulse) + it.hover * .3;
      it.ring.scale.setScalar(1 + it.hover * .12);
      it.group.position.y = Math.sin(time * .8 + i) * .008;
    });

    if (renderer.xr.isPresenting && frame) {
      if (centerNext) {
        const pose = frame.getViewerPose(renderer.xr.getReferenceSpace());
        if (pose) {
          // Align the composed gallery with the player's seated/standing pose once.
          const p = pose.transform.position, o = pose.transform.orientation;
          poseDir.set(0, 0, -1).applyQuaternion(poseQuat.set(o.x, o.y, o.z, o.w));
          rig.rotation.y = Math.atan2(poseDir.x, -poseDir.z);
          rigBase.set(p.x, p.y, p.z).applyQuaternion(rig.quaternion);
          rig.position.set(-rigBase.x, 1.5 - rigBase.y, -rigBase.z);
          rig.updateMatrixWorld(true);
          centerNext = false;
        }
      }
      for (const { controller, beam } of controllers) {
        if (!controller.userData.source) { beam.visible = false; continue; }
        const hit = aimAt(controller);
        beam.visible = true;
        beam.scale.z = hit ? Math.min(4, hit.distance) : 2.6;
      }
    }
    renderer.render(scene, camera);
  });

  return {
    enter: async () => {
      if (!navigator.xr) throw new Error('WebXR not available');
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['hand-tracking'] });
      onSession?.(session);
      try { await renderer.xr.setSession(session); }
      catch (err) { await session.end().catch(() => {}); throw err; }
    },
    exit: async () => { await renderer.xr.getSession()?.end(); },
    setVisit(visit) {
      items.forEach((it, i) => {
        const id = paintings[i].id;
        const wasSelected = it.selected;
        it.selected = visit.selected === i;
        it.restored = Boolean(visit.restored?.[id]);
        it.ring.material.color.set(it.restored ? TEAL : '#F6E7C8');
        if (it.selected && !wasSelected) blobHop = 1;
      });
    },
    refreshLabels() { items.forEach(it => { it.art.redraw(); it.label.redraw(); }); },
    clearHover() { hovered = -1; onHover?.(-1); },
    isPresenting: () => renderer.xr.isPresenting,
    dispose() { resizeObserver.disconnect(); renderer.setAnimationLoop(null); renderer.dispose(); },
  };
}
```

<!-- copy-file: web/app.mjs -->
```js
// Composition root for the Meme Museum skeleton (pattern copied from echo-garden/web/app.mjs).
import { PAINTINGS, freshVisit, selectStation, parseVisit, serializeVisit, restoredCount } from './gallery.mjs';
import { resolveLocale, translate } from './i18n.mjs';
import { watchVisibility } from './lifecycle.mjs';
import { createMuseumScene } from './scene.mjs';

const $ = id => document.getElementById(id);
const bridge = globalThis.MemeMuseumHost ?? null;
const params = new URLSearchParams(location.search);
const SAVE_KEY = 'meme-museum:save-v1';
const LANG_KEY = 'meme-museum:lang';

const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* blocked storage: session play */ } },
};

let visit = parseVisit(bridge?.readSave?.() ?? storage.get(SAVE_KEY));
let locale = resolveLocale(location.search, storage.get(LANG_KEY), navigator.language);
visit = { ...visit, locale };
const t = (key, vars) => translate(locale, key, vars);

let museum = null;
const visibility = watchVisibility(document, window, onBackground);

function persist() {
  visit.locale = locale;
  const raw = serializeVisit(visit);
  storage.set(SAVE_KEY, raw);
  try { bridge?.saveSave?.(raw); } catch { /* host bridge optional */ }
}
function announce(text) { const el = $('announce'); if (el) el.textContent = text; }

const stationButtons = PAINTINGS.map((p, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'station-key';
  b.dataset.station = String(i);
  b.innerHTML = `<span>${i + 1} · ${p.id.toUpperCase()}</span><small>${p.kind} · ${p.targets}</small>`;
  b.addEventListener('click', () => chooseStation(i));
  $('station-keys').appendChild(b);
  return b;
});

function render() {
  document.documentElement.lang = locale === 'zh-CN' ? 'zh-CN' : 'en';
  $('app-title').textContent = t('app.title');
  $('app-subtitle').textContent = t('app.subtitle');
  $('lang-toggle').textContent = t('lang.toggle');
  $('xr-button').textContent = t('xr.enter');
  $('card-close').textContent = t('card.close');
  $('hint').textContent = museum?.isPresenting?.() ? t('hint.xr') : t('hint.desktop');
  $('progress').textContent = t('gallery.progress', { restored: restoredCount(visit) });
  PAINTINGS.forEach((p, i) => {
    const b = stationButtons[i];
    b.querySelector('span').textContent = `${i + 1} · ${t(p.titleKey)}`;
    b.setAttribute('aria-label', `${t(p.titleKey)}，${t(p.authorKey)}`);
    b.classList.toggle('selected', visit.selected === i);
    b.classList.toggle('restored', Boolean(visit.restored[p.id]));
    b.setAttribute('aria-pressed', String(visit.selected === i));
  });
  const sel = visit.selected;
  const card = $('station-card');
  card.hidden = sel < 0;
  if (sel >= 0) {
    const p = PAINTINGS[sel];
    $('card-title').textContent = t(p.titleKey);
    $('card-author').textContent = t(p.authorKey);
    $('card-meta').textContent = `${p.kind} · ${p.targets} targets`;
    $('card-status').textContent = visit.restored[p.id]
      ? t('gallery.stationStatus.restored') : t('gallery.stationStatus.available');
  }
  museum?.refreshLabels?.();
  museum?.setVisit?.(visit);
}

function chooseStation(i) {
  if (!visibility.available()) return;
  visit = selectStation(visit, i);
  persist(); render();
  announce(`${i + 1}. ${t(PAINTINGS[i].titleKey)}`);
}
function closeCard() { visit = { ...visit, selected: -1 }; persist(); render(); }
function toggleLanguage() {
  locale = locale === 'zh-CN' ? 'en-US' : 'zh-CN';
  storage.set(LANG_KEY, locale); persist(); render();
}
function onBackground() {
  // Skeleton has no audio/timers yet; the scene loop already gates on hasFocus.
  museum?.clearHover?.();
  render();
}

$('lang-toggle').addEventListener('click', toggleLanguage);
$('card-close').addEventListener('click', closeCard);

document.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  if (e.target?.matches('input,textarea,[contenteditable=true]')) return;
  if (/^[1-6]$/.test(e.key)) { e.preventDefault(); chooseStation(Number(e.key) - 1); }
  else if (e.key === 'Escape') closeCard();
  else if (e.key.toLowerCase() === 'l') toggleLanguage();
});
window.addEventListener('beforeunload', persist);

let xrPossible = false;
if (navigator.xr) {
  try { xrPossible = await navigator.xr.isSessionSupported('immersive-vr'); } catch { xrPossible = false; }
}
const xrButton = $('xr-button');
xrButton.hidden = !bridge && !xrPossible;
xrButton.addEventListener('click', async () => {
  if (bridge && !xrPossible) {
    // Inside the Android WebView without immersive WebXR: hand state to the PICO XR browser.
    bridge.openXR?.(locale, SAVE_KEY);
    return;
  }
  try { await museum?.enter(); } catch { $('hint').textContent = t('xr.fail'); }
});

try {
  museum = createMuseumScene({
    canvas: $('museum-canvas'),
    paintings: PAINTINGS,
    t,
    onSelect: chooseStation,
    onHover: id => { $('museum-canvas').style.cursor = id >= 0 ? 'pointer' : ''; },
    onSession: session => { visibility.watch(session); render(); },
    hasFocus: visibility.available,
    onContextLost: () => { $('hint').textContent = t('webgl.lost'); },
  });
  document.body.dataset.renderer = 'webgl';
} catch (err) {
  console.warn('[meme-museum] WebGL scene unavailable, DOM controls remain', err);
  document.body.dataset.renderer = 'dom';
  $('museum-canvas').hidden = true;
}
render();
```

<!-- copy-file: test/gallery.test.mjs -->
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PAINTINGS, STATION_COUNT, freshVisit, selectStation, markRestored,
  parseVisit, serializeVisit, restoredCount, starsForHints,
} from '../web/gallery.mjs';
import { keyParity } from '../web/i18n.mjs';

test('the catalog has six unique stations with GDD puzzle kinds and target counts', () => {
  assert.equal(STATION_COUNT, 6);
  // Identity fields must be unique; 'accent' is a semantic state color and may repeat
  // (p2 Starry Night and p6 Venus both use the GDD reward gold #F5A623).
  for (const key of ['id', 'titleKey', 'authorKey', 'color']) {
    assert.equal(new Set(PAINTINGS.map(p => p[key])).size, 6, key);
  }
  assert.deepEqual(PAINTINGS.map(p => [p.kind, p.targets]),
    [['find', 5], ['sequence', 5], ['tiles', 6], ['sequence', 3], ['tiles', 9], ['find', 4]]);
});

test('station selection validates indices and records the choice', () => {
  let v = freshVisit();
  v = selectStation(v, 2);
  assert.equal(v.selected, 2);
  assert.equal(selectStation(v, 99), v);
  assert.equal(selectStation(v, -1), v);
});

test('star rating follows hint count and best stars are kept on replay', () => {
  assert.equal(starsForHints(0), 3);
  assert.equal(starsForHints(1), 2);
  assert.equal(starsForHints(3), 1);
  let v = markRestored(freshVisit(), 0, 2);
  assert.equal(v.stars.p1, 1);
  v = markRestored(v, 0, 0);
  assert.equal(v.stars.p1, 3);
  assert.equal(restoredCount(v), 1);
});

test('save round-trips and corrupt or oversized payloads reset to a fresh visit', () => {
  const v = markRestored(selectStation(freshVisit('en-US'), 5), 5, 0);
  assert.deepEqual(parseVisit(serializeVisit(v)), v);
  assert.deepEqual(parseVisit('{broken'), freshVisit());
  assert.deepEqual(parseVisit('x'.repeat(20001)), freshVisit());
  const weird = JSON.stringify({ schemaVersion: 1, selected: 7, restored: { p1: true }, stars: { p2: 9 }, hints: { p3: -2 } });
  assert.deepEqual(parseVisit(weird), { ...freshVisit(), selected: -1, restored: { p1: true } });
});

test('zh and en dictionaries have identical key sets', () => {
  assert.deepEqual(keyParity(), { missingInEn: [], missingInZh: [] });
});
```

### 12.1 Run the skeleton

```sh
# 1) vendor three r174 (commands in section 11)
# 2) tests
cd /Users/ln/Developer/Personal/meme-museum-xr
node --test test/*.test.mjs
# 3) serve and QA (headless ego-qa / ego-browser per local rules; do not touch the headset)
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
# open http://127.0.0.1:8080/
```

Expected skeleton behavior: six warm gallery stations in an arc with framed placeholder paintings and bilingual nameplates; moving the mouse highlights a station (teal emissive + ring grow + redrawn label), click or `1–6` opens the station card and persists; `L` flips zh/en and redraws all canvas textures; `Esc` closes; the XR button appears only with `navigator.xr` or the Android bridge; if three fails to load/create, the DOM buttons and card still work.

---

## 13. Implementation order and acceptance pointers

1. **M1 skeleton (this doc §12)**: vendor copy, files above, `node --test` green, python server + headless screenshot QA of zh/en/selected card.
2. **Pure puzzle cores** (`dwell`, `findBlobs`, `sequence`, `tiles`) with tests first; wire them to the scene's ray target list and the app action router.
3. **Audio engine** ported from `sound.mjs` with the GDD chirp table and HRTF station panners; lifecycle interrupt tests with fake AudioContext.
4. **Gallery art + Blob** (`gallery3d.mjs`, `blob.mjs`) using the proven batching/InstancedMesh techniques; PD paintings land as compressed textures with `docs/ASSETS.md` entries.
5. **Full i18n table** from GDD §14 (key-parity test), settings + save adapter (localStorage now, IndexedDB later), map/archive world panels (`ui3d.mjs`).
6. **Android host** port of the three Kotlin files + manifest/network config + license notices; build APK; verify loopback `/__health`, asset diff against `web/`, WebView window play, and `openXR` handoff to the PICO browser (device QA requires explicit user authorization; this task does not perform it).
7. **Device acceptance** per GDD §18 and §17: real session mode recorded, controller/hand/gaze each complete one painting, 72 fps budget, 30-min soak, WebView pitfall checklist §10 verified on PICO OS 6.

## 14. License and attribution checklist

- Keep `web/vendor/LICENSE-three.txt` (Three.js MIT, r174).
- Project code: add root `LICENSE` (MIT) and `THIRD_PARTY_NOTICES.md`.
- If `LocalGameHttpServer.kt` is ported from Echo Garden's copy, that file itself is the Neon Coaster MIT implementation (`Copyright (c) 2026 Neon Coaster XR Contributors`); Echo Garden's `licenses/Neon-Coaster-MIT.txt` carries the text — ship it with the Android module.
- Echo Garden's own web/kit code is MIT (`web/licenses/Kit-MIT.txt`, `Copyright (c) 2026 Boulea7`); any copied snippet beyond short patterns should retain attribution.
- Fonts (Noto Sans/Serif SC, Inter) are SIL OFL 1.1 — ship license text; CC0 assets (ambientCG/Poly Haven/Kenney) and PD paintings recorded per GDD §19 in `docs/ASSETS.md` before store submission.

---

*This notes document is a study artifact for the Meme Museum implementation agents. All referenced reference repositories were read only; no files under `/Users/ln/Developer/Personal/pico-space-pro-kit` were modified.*
