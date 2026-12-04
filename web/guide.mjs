// guide.mjs — GDD §3.2 "first 60 seconds" zero-text onboarding director.
//
// The tutorial never opens a modal and never requires reading: it is a
// scene/DOM performance built from three beats:
//   1. gallery  — the blob points at station 1: a pulsing spotlight ring +
//      corner brackets wrap the first dock button (and the 3D station ring
//      is pulsed through the scene seam);
//   2. station  — after teleporting to station 1, the strongest guide ring
//      locks onto the first (big) find marker; the GDD blob line is spoken
//      through the existing subtitle channel;
//   3. first catch — the first successful confirm triggers a golden cheer
//      burst at the caught marker / progress dots, the HUD progress pops and
//      the next hidden target gets a free (unscored) pulse; after the second
//      catch the second GDD line plays, then the director outroes and marks
//      tutorial.intro60sDone.
//
// The state machine is event-driven and the DOM overlay is a thin view, so the
// whole orchestration is unit-testable with a minimal DOM stub and fake timers.
import { PAINTINGS } from './catalog.mjs';

// Designed cue metrics (CSS px at the 1280x720 panel). Used only when real
// layout metrics are unavailable (mini-DOM unit tests / headless stubs); the
// browser path reads pointer.offsetWidth/Height after applying the placement.
const POINTER_BLOB_PX = 88;   // the blob SVG is 88x88
const POINTER_ABOVE_W = 88;   // column-reverse stack width = max(blob, chevron)
const POINTER_ABOVE_H = 126;  // 88 blob + 36 chevron + 2 gap
const POINTER_BELOW_H = 104;  // row arrangement fallback
const POINTER_GAP_ABOVE = 18; // clearance from the target's top edge
const POINTER_GAP_SIDE = 8;   // clearance from the dock button's left edge

// Inline SVG cues only — no emoji icons, no dark solid strokes (teal/gold on
// the warm palette, matching style.css guide rings).
const LAYER_HTML = `
  <div class="guide-focus" data-guide="focus">
    <span class="guide-focus-ring"></span>
    <span class="guide-focus-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
  </div>
  <div class="guide-pointer" data-guide="pointer" aria-hidden="true">
    <svg class="guide-pointer-blob" viewBox="0 0 120 120" width="88" height="88" aria-hidden="true">
      <path d="M58 20c3-12 16-18 27-12" stroke="#F0B429" stroke-width="9" fill="none" stroke-linecap="round"/>
      <circle cx="88" cy="10" r="7" fill="#F7C02E"/>
      <ellipse cx="48" cy="70" rx="36" ry="32" fill="#FFD23F"/>
      <ellipse cx="30" cy="98" rx="15" ry="10" fill="#FFD23F"/>
      <ellipse cx="52" cy="102" rx="17" ry="11" fill="#FFD23F"/>
      <rect x="78" y="58" width="30" height="13" rx="6.5" fill="#FFD23F" transform="rotate(-24 78 64)"/>
      <circle cx="106" cy="50" r="9" fill="#FFD23F" stroke="#F0B429" stroke-width="2.5"/>
      <circle cx="36" cy="64" r="6.5" fill="#33281C"/>
      <circle cx="60" cy="64" r="6.5" fill="#33281C"/>
      <circle cx="38.5" cy="61.5" r="2.2" fill="#fff"/>
      <circle cx="62.5" cy="61.5" r="2.2" fill="#fff"/>
      <path d="M40 78c6 6 14 6 20 0" stroke="#7A4E12" stroke-width="4" fill="none" stroke-linecap="round"/>
      <circle cx="24" cy="76" r="6" fill="#FF9E8A" opacity=".4"/>
      <circle cx="72" cy="76" r="6" fill="#FF9E8A" opacity=".4"/>
    </svg>
    <svg class="guide-pointer-chevron" viewBox="0 0 24 24" width="36" height="36" aria-hidden="true">
      <path d="M12 4v13M6.5 11.5 12 17l5.5-5.5" fill="none" stroke="#2E7D7B" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  </div>
  <div class="guide-station-label" data-guide="station-label" aria-hidden="true"></div>
  <div class="guide-cheer" data-guide="cheer" aria-hidden="true">
    <span class="guide-cheer-ring"></span>
    <svg class="guide-cheer-blob" viewBox="0 0 64 64" width="58" height="58" aria-hidden="true">
      <ellipse cx="32" cy="36" rx="24" ry="22" fill="#FFD23F"/>
      <path d="M24 32c2.5-3 6.5-3 9 0M34 32c2.5-3 6.5-3 9 0" stroke="#33281C" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M24 42c5 5 11 5 16 0" stroke="#7A4E12" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      <path d="M50 10l1.8 4.2L56 16l-4.2 1.8L50 22l-1.8-4.2L44 16l4.2-1.8Z" fill="#F5A623"/>
    </svg>
  </div>
`;

// Build the fixed overlay layer inside the app root. The layer is
// pointer-events:none so every cue is non-blocking.
export function createGuideLayer(root, doc = globalThis.document) {
  const layer = doc.createElement('div');
  layer.id = 'guide-layer';
  layer.className = 'guide-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.hidden = true;
  layer.innerHTML = LAYER_HTML;
  root?.appendChild(layer);
  return layer;
}

// Thin positioning/view controller around the overlay nodes. All geometry is
// read from real getBoundingClientRect in browsers; the mini-DOM test stub
// returns zeros and the controller simply keeps the nodes/classes asserted.
export function createGuideOverlay(layer, { intervalMs = 100 } = {}) {
  const focus = layer.querySelector('[data-guide="focus"]');
  const pointer = layer.querySelector('[data-guide="pointer"]');
  const stationLabel = layer.querySelector('[data-guide="station-label"]');
  const cheer = layer.querySelector('[data-guide="cheer"]');

  let trackEl = null;
  let trackTimer = null;

  function rectOf(el) {
    const r = el?.getBoundingClientRect?.();
    return r ?? { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  }

  function placeBox(node, r, pad = 0) {
    node.style.left = `${Math.round(r.left - pad)}px`;
    node.style.top = `${Math.round(r.top - pad)}px`;
    node.style.width = `${Math.round(r.width + pad * 2)}px`;
    node.style.height = `${Math.round(r.height + pad * 2)}px`;
  }

  function updateTrack() {
    if (!trackEl || !layer.classList.contains('active')) return;
    const r = rectOf(trackEl);
    if (r.width === 0 && r.height === 0) return; // layout not ready (headless stub)
    placeBox(focus, r, focus.dataset.strong === '1' ? 12 : 7);
  }

  function startTrack() {
    if (trackTimer != null) return;
    trackTimer = setInterval(updateTrack, intervalMs);
  }

  function stopTrack() {
    if (trackTimer != null) {
      clearInterval(trackTimer);
      trackTimer = null;
    }
    trackEl = null;
  }

  return {
    layer,
    setActive(on) {
      layer.classList.toggle('active', Boolean(on));
      layer.hidden = !on;
      if (!on) {
        stopTrack();
        pointer?.classList.remove('show');
        stationLabel?.classList.remove('show');
        cheer?.classList.remove('play');
      }
    },
    setPaused(paused) {
      layer.classList.toggle('paused', Boolean(paused));
    },
    focus(el, { strong = false } = {}) {
      if (!focus) return;
      focus.dataset.strong = strong ? '1' : '0';
      focus.classList.toggle('strong', Boolean(strong));
      if (el) {
        trackEl = el;
        updateTrack();
        startTrack();
      } else {
        stopTrack();
      }
    },
    clearFocus() {
      stopTrack();
      focus?.classList.remove('strong');
    },
    showPointer(el, placement = 'below') {
      if (!pointer || !el) return;
      const r = rectOf(el);
      let place = placement;
      // Toggle the placement classes FIRST so the cue's real layout matches the
      // placement (place-left hides the chevron -> 88x88 blob only;
      // place-above stacks blob + chevron -> ~88x126). Measure the real box
      // instead of the old fixed 126x104 constants, which anchored the cue
      // ~50px short of the dock target and overlapped the station marker.
      pointer.classList.toggle('place-above', place === 'above');
      pointer.classList.toggle('place-left', place === 'left');
      pointer.classList.add('show');
      void pointer.offsetWidth; // force layout before reading metrics
      const measuredW = pointer.offsetWidth > 0 ? pointer.offsetWidth : 0;
      const measuredH = pointer.offsetHeight > 0 ? pointer.offsetHeight : 0;
      const pw = measuredW || (place === 'left' ? POINTER_BLOB_PX : POINTER_ABOVE_W);
      const ph = measuredH || (place === 'above' ? POINTER_ABOVE_H : POINTER_BELOW_H);
      let left;
      let top;
      if (placement === 'above') {
        left = r.left + r.width / 2 - pw / 2;
        top = r.top - ph - POINTER_GAP_ABOVE;
      } else if (placement === 'left') {
        // Bottom dock buttons sit near the viewport edge: cue goes to the
        // open side of the button, vertically centred on it. Fall back to
        // above on narrow screens where there is no room to the left.
        if (r.left - pw - POINTER_GAP_SIDE >= 8) {
          left = r.left - pw - POINTER_GAP_SIDE;
          top = r.top + r.height / 2 - ph / 2;
        } else {
          place = 'above';
          pointer.classList.toggle('place-above', true);
          pointer.classList.toggle('place-left', false);
          const fallbackH = measuredH || POINTER_ABOVE_H;
          const fallbackW = measuredW || POINTER_ABOVE_W;
          left = r.left + r.width / 2 - fallbackW / 2;
          top = r.top - fallbackH - POINTER_GAP_ABOVE;
        }
      } else {
        left = r.left + r.width / 2 - pw / 2;
        top = r.bottom + 12;
      }
      pointer.style.left = `${Math.round(left)}px`;
      pointer.style.top = `${Math.round(top)}px`;
    },
    hidePointer() {
      pointer?.classList.remove('show');
    },
    // Text nameplate for the scripted "start at station 1" beat: a pill
    // centred just above the dock target button. Position uses the anchor's
    // real rect; the mini-DOM test stub returns a zero rect, in which case we
    // only set the text and the .show class so assertions stay geometry-free.
    showStationLabel(text, anchorEl) {
      if (!stationLabel) return;
      stationLabel.textContent = String(text ?? '');
      const r = rectOf(anchorEl);
      if (r.width > 0 || r.height > 0) {
        stationLabel.style.left = `${Math.round(r.left + r.width / 2)}px`;
        stationLabel.style.top = `${Math.round(r.top - 14)}px`;
        stationLabel.style.transform = 'translate(-50%, -100%)';
      }
      stationLabel.classList.add('show');
    },
    hideStationLabel() {
      stationLabel?.classList.remove('show');
    },
    cheerAt(el) {
      if (!cheer) return;
      const r = rectOf(el);
      const size = 64;
      cheer.style.left = `${Math.round(r.left + r.width / 2 - size / 2)}px`;
      cheer.style.top = `${Math.round(r.top + r.height / 2 - size / 2)}px`;
      cheer.classList.remove('play');
      // Restart the CSS pop animation even when re-triggered in the same tick.
      void cheer.offsetWidth;
      cheer.classList.add('play');
    },
    stopTrack,
  };
}

export const GUIDE_PHASES = ['idle', 'gallery', 'station', 'firstCatch', 'secondPulse', 'outro', 'done'];

export function createGuideDirector(deps = {}) {
  const {
    overlay,
    resolveGalleryTarget = () => null,
    // Localized text for the "从 1 号开始：{画名}" station nameplate shown
    // above the first dock button during the gallery beat.
    galleryLabelText = () => '',
    resolveFirstTarget = () => null,
    resolveNextTarget = () => null,
    resolveCatchTarget = () => null,
    resolveProgressAnchor = () => null,
    say = () => {},
    announce = () => {},
    announceProgress = () => {},
    onGalleryCue = () => {},
    onStationCue = () => {},
    onPulseNext = () => {},
    onFirstCatch = () => {},
    onFinish = () => {},
    // Fired exactly once when the second scripted collection line is spoken
    // (the early intro60sDone checkpoint): the flag is persisted while the
    // director still runs its outro, so a mid-script exit → Continue path can
    // re-enter the guide instead of skipping it.
    onIntroScriptDone = () => {},
    timers = {},
  } = deps;
  const setTimer = timers.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = timers.clearTimeout ?? ((id) => clearTimeout(id));

  let active = false;
  let paused = false;
  let phase = 'idle';
  let stationIndex = -1;
  let secondLineShown = false;
  // The p1 first-station line (p1.blobLine1) must be spoken exactly once per
  // station entry: pause/resume re-runs applyStationCue via
  // renderCurrentAfterResume and used to repeat the line (review P15).
  // Reset on guide start and on every notifyStation.
  let stationLine1Shown = false;
  const timerIds = new Set();
  // External DOM nodes that currently carry guide classes: node -> Set(class).
  const marked = new Map();

  function arm(fn, ms) {
    const id = setTimer(() => {
      timerIds.delete(id);
      fn();
    }, ms);
    timerIds.add(id);
    return id;
  }
  function clearTimers() {
    for (const id of timerIds) clearTimer(id);
    timerIds.clear();
  }
  function mark(el, cls) {
    if (!el) return;
    el.classList?.add?.(cls);
    if (!marked.has(el)) marked.set(el, new Set());
    marked.get(el).add(cls);
  }
  function unmarkAll() {
    for (const [el, classes] of marked) {
      for (const cls of classes) el.classList?.remove?.(cls);
    }
    marked.clear();
  }
  function unmarkClass(cls) {
    for (const [el, classes] of marked) {
      if (classes.delete(cls)) el.classList?.remove?.(cls);
    }
  }

  function nudgeGallery() {
    if (!active || paused || phase !== 'gallery') return;
    onGalleryCue();
    const el = resolveGalleryTarget();
    if (el) {
      overlay?.focus?.(el, { strong: false });
      overlay?.showPointer?.(el, 'left');
      overlay?.showStationLabel?.(galleryLabelText?.(), el);
    }
    arm(nudgeGallery, 7000);
  }

  function enterGallery() {
    phase = 'gallery';
    const el = resolveGalleryTarget();
    if (el) {
      overlay?.focus?.(el, { strong: false });
      // The station dock is pinned to the bottom edge; place the blob cue to
      // the left of station 1 so it is never clipped by the viewport.
      overlay?.showPointer?.(el, 'left');
      // The station nameplate names the first painting above the same button.
      overlay?.showStationLabel?.(galleryLabelText?.(), el);
      mark(el, 'guide-gallery-target');
    }
    onGalleryCue();
    arm(nudgeGallery, 7000);
  }

  function applyStationCue() {
    if (!active || paused || phase !== 'station') return;
    const el = resolveFirstTarget(stationIndex);
    if (el) {
      overlay?.focus?.(el, { strong: true });
      overlay?.showPointer?.(el, 'above');
      mark(el, 'guide-focus-target');
    }
    onStationCue(stationIndex);
    // GDD §3.2 0:20–0:30 line for the scripted first station. Guarded by
    // stationLine1Shown so a pause/resume cue re-run does not re-say it.
    if (stationIndex === 0 && !stationLine1Shown) {
      stationLine1Shown = true;
      say('p1.blobLine1', 11000);
    }
  }

  function enterSecondPulse() {
    if (!active || paused || phase !== 'firstCatch') return;
    phase = 'secondPulse';
    // Free (unscored) automatic pulse of the next hidden target — the GDD's
    // 1.2 s bridge-blob highlight, delivered through the view's hint pulse.
    onPulseNext(stationIndex);
    const next = resolveNextTarget(stationIndex);
    if (next) {
      overlay?.focus?.(next, { strong: true });
      // Move the mascot cue onto the next marker instead of leaving it over
      // the already-caught first target for the whole second-pulse beat.
      overlay?.showPointer?.(next, 'above');
      mark(next, 'guide-focus-target');
    } else {
      overlay?.hidePointer?.();
    }
    arm(releaseStationFocus, 2400);
  }

  function releaseStationFocus() {
    if (phase !== 'secondPulse') return;
    overlay?.clearFocus?.();
    overlay?.hidePointer?.();
    unmarkClass('guide-focus-target');
  }

  function complete() {
    if (!active) return;
    active = false;
    paused = false;
    phase = 'done';
    clearTimers();
    unmarkAll();
    overlay?.setActive?.(false);
    onFinish?.();
  }

  function renderCurrentAfterResume() {
    if (phase === 'gallery') enterGallery();
    else if (phase === 'station') arm(applyStationCue, 0);
    else if (phase === 'firstCatch') arm(enterSecondPulse, 250);
    else if (phase === 'secondPulse') {
      const next = resolveNextTarget(stationIndex);
      if (next) {
        overlay?.focus?.(next, { strong: true });
        overlay?.showPointer?.(next, 'above');
        mark(next, 'guide-focus-target');
      }
      arm(releaseStationFocus, 2400);
    } else if (phase === 'outro') arm(complete, 1200);
  }

  return {
    // Start (or restart for the settings "Replay Intro Guide" action).
    start() {
      clearTimers();
      unmarkAll();
      active = true;
      paused = false;
      phase = 'gallery';
      stationIndex = -1;
      secondLineShown = false;
      stationLine1Shown = false;
      overlay?.setActive?.(true);
      overlay?.setPaused?.(false);
      enterGallery();
      return this.snapshot();
    },
    // App seam: the player chose a station from the dock/map/3D gallery.
    notifyStation(i) {
      if (!active || paused || phase !== 'gallery') return false;
      clearTimers();
      unmarkAll();
      stationIndex = Number.isInteger(i) ? i : -1;
      stationLine1Shown = false;
      phase = 'station';
      overlay?.hidePointer?.();
      overlay?.hideStationLabel?.();
      // Let the 0.25–0.46 s white teleport flash / glide settle before the
      // strongest cue locks onto the bench target.
      arm(applyStationCue, 620);
      return true;
    },
    // App seam: a puzzle progress patch was merged into the save state.
    notifyPatch(paintingId, patch, state) {
      if (!active || paused) return;
      const p = PAINTINGS.find((x) => x.id === paintingId);
      if (!p) return;
      const ps = state?.paintings?.[paintingId]?.puzzleState ?? {};
      const done = p.kind === 'find'
        ? (ps.found?.length ?? 0)
        : p.kind === 'tiles'
          ? (ps.lockedTiles?.length ?? 0)
          : (ps.step ?? 0);
      if (!Number.isFinite(done) || done <= 0) return;

      if (phase === 'station') {
        phase = 'firstCatch';
        const newId = p.kind === 'find' ? ps.found?.[ps.found.length - 1] : null;
        const caught = (newId && resolveCatchTarget?.(paintingId, newId))
          || resolveFirstTarget?.(stationIndex);
        overlay?.cheerAt?.(caught || resolveProgressAnchor?.());
        const anchor = resolveProgressAnchor?.();
        if (anchor) mark(anchor, 'guide-progress-pop');
        announceProgress?.(p, done);
        onFirstCatch?.(p, done);
        arm(enterSecondPulse, 950);
      }
      // GDD §3.2 0:40–0:50: the second collection earns the confirmation line.
      if (done >= 2 && stationIndex === 0 && !secondLineShown) {
        secondLineShown = true;
        say('p1.blobLine2', 9000);
        // Early completion checkpoint (review P1): persist intro60sDone at the
        // second collection line rather than waiting for the full outro. The
        // secondLineShown guard makes this fire at most once per guide run.
        onIntroScriptDone?.();
      }
      void patch;
    },
    // App seam: the active view reported the puzzle fully solved (before the
    // restore cinematic / certificate commit).
    notifyViewComplete() {
      if (!active) return;
      clearTimers();
      phase = 'outro';
      overlay?.clearFocus?.();
      overlay?.hidePointer?.();
      unmarkAll();
      const anchor = resolveProgressAnchor?.();
      if (anchor) overlay?.cheerAt?.(anchor);
      arm(complete, 2100);
    },
    setPaused(next) {
      paused = Boolean(next);
      if (paused) {
        clearTimers();
        overlay?.setPaused?.(true);
      } else if (active) {
        overlay?.setPaused?.(false);
        renderCurrentAfterResume();
      }
    },
    // Leave the flow without marking the script done (back to title / reset).
    cancel() {
      active = false;
      paused = false;
      phase = 'idle';
      clearTimers();
      unmarkAll();
      overlay?.setActive?.(false);
    },
    get active() { return active; },
    get paused() { return paused; },
    get phase() { return phase; },
    get stationIndex() { return stationIndex; },
    snapshot() {
      return { active, paused, phase, stationIndex, secondLineShown, marked: marked.size };
    },
  };
}
