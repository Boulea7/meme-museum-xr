// 找黄团 — Find the hidden Blobs (GDD §5.2, painting designs §4.1/§4.6).
//
// Two layers in one module:
//   * pure geometry + catch controller (createFindLogic / hitTestFind /
//     markerBox) — no DOM, fully unit-tested;
//   * createFindView — the DOM interaction view mounted in the restoration
//     bench: normalized-coordinate markers, 600 ms gaze/hover dwell ring or
//     immediate click/tap/Enter catch, counter, guided pulses, hint pulses,
//     shrink/star feedback and persistence patches.
import { createFindState, collectFind, findProgress } from '../puzzle.mjs';
import { createDwell } from '../dwell.mjs';
import { DWELL, PUZZLE } from '../config.mjs';
import {
  vandalSize, paintVandal, loadPaintingImage,
} from '../vandal.mjs';
import { el, dwellRingSvg, starBurst, fitCanvasToSurface, createTimerBag } from './view-util.mjs';

// --- Pure geometry ----------------------------------------------------------

// Hit radii in normalized UV fractions of the painting plane. The catalog
// radiusM is a world metres radius on the art plane (art.w × art.h metres).
export function targetRadii(target, painting) {
  const radiusM = target.radiusM ?? PUZZLE.find.miniRadiusM;
  return { ru: radiusM / painting.art.w, rv: radiusM / painting.art.h, radiusM };
}

// Elliptical hit test in normalized UV (u right, v down). `paddingM` adds the
// GDD §5.1 hitPadding tolerance. Returns the target id or null.
export function hitTestFind(targets, u, v, painting, paddingM = 0.015) {
  for (const t of targets) {
    const { ru, rv } = targetRadii(t, painting);
    const a = (u - t.u) / (ru + paddingM / painting.art.w);
    const b = (v - t.v) / (rv + paddingM / painting.art.h);
    if (a * a + b * b <= 1) return t.id;
  }
  return null;
}

// Deterministic nearest-centre arbitration for OVERLAPPING elliptical hit
// regions (interaction 问题7: the p1-m1 (0.16,0.60) / p1-m2 (0.30,0.69) 60px
// marker boxes intersect, and per-marker DOM hover let paint order decide the
// dwell target, causing jitter). It computes the same ellipse metric as
// hitTestFind for every candidate, keeps those with metric <= 1 and returns
// the id with the smallest metric (strict `<` keeps catalog order on an exact
// tie). Returns null when no candidate contains the point. The caller passes
// the already-collected-filtered live target array.
export function nearestHitFind(targets, u, v, painting, paddingM = 0.015) {
  let bestId = null;
  let bestMetric = Infinity;
  for (const t of targets) {
    const { ru, rv } = targetRadii(t, painting);
    const a = (u - t.u) / (ru + paddingM / painting.art.w);
    const b = (v - t.v) / (rv + paddingM / painting.art.h);
    const metric = a * a + b * b;
    if (metric <= 1 && metric < bestMetric) {
      bestMetric = metric;
      bestId = t.id;
    }
  }
  return bestId;
}

// CSS box (percent of the painting wrapper) for a circular screen marker that
// matches the elliptical UV hit region because the wrapper keeps art aspect.
// left/top are the box top-left (not the centre) so CSS shake transforms on
// the marker never fight a centering translate.
export function markerBox(target, painting) {
  const { ru, rv } = targetRadii(target, painting);
  return {
    leftPct: ((target.u - ru) * 100).toFixed(3),
    topPct: ((target.v - rv) * 100).toFixed(3),
    widthPct: (ru * 200).toFixed(3),
    heightPct: (rv * 200).toFixed(3),
  };
}

// --- Pure catch controller (dwell + click + counter) -------------------------

export function createFindLogic(painting, { dwellMs = DWELL.defaultMs, leaveDecayMs = DWELL.leaveDecayMs, initialFound = [] } = {}) {
  const targets = painting.find ?? [];
  const ids = targets.map((t) => t.id);
  let core = createFindState(ids, { found: initialFound });
  const dwell = createDwell({ dwellMs, leaveDecayMs });

  function catchNow(id) {
    const r = collectFind(core, id);
    if (r.collected) {
      core = r.state;
      dwell.reset();
      return { caught: id, complete: r.complete, found: [...core.found] };
    }
    return { caught: null, already: r.already === true };
  }

  return {
    kind: 'find',
    targets,
    get found() { return [...core.found]; },
    get total() { return ids.length; },
    get progress() { return findProgress(core); },
    get hoverId() { return dwell.target; },
    get dwellProgress() { return dwell.progress; },
    isFound(id) { return core.found.includes(id); },
    hover(id) { dwell.setTarget(id ?? null); },
    // Advance the dwell machine by dtMs; returns a catch event on completion.
    update(dtMs) {
      const res = dwell.update(dtMs);
      if (res.confirmed && dwell.target) {
        const id = dwell.target;
        const out = catchNow(id);
        return { caught: out.caught, progress: 1, confirmed: true, complete: out.complete };
      }
      return { caught: null, progress: dwell.progress, confirmed: false };
    },
    // Immediate confirmation (click / tap / keyboard Enter).
    click(id) { return catchNow(id); },
    // Next uncaught target in catalog order (the guided big blob is first).
    hintTarget() { return targets.find((t) => !core.found.includes(t.id)) ?? null; },
    // QA / automation: catch every remaining target through the real rules.
    solveAll() {
      const caught = [];
      for (const t of targets) {
        if (!core.found.includes(t.id)) {
          const out = catchNow(t.id);
          if (out.caught) caught.push(out.caught);
        }
      }
      return caught;
    },
  };
}

// --- DOM view ---------------------------------------------------------------

export function createFindView({
  root, painting, t, audio, getLang = () => 'zh-CN',
  initialFound = [], dwellMs = DWELL.defaultMs, reducedMotion = false,
  onPatch, onProgress, onComplete, onActivity, say, haptic,
} = {}) {
  const logic = createFindLogic(painting, { dwellMs, initialFound });
  const wrap = el('div', 'pv-find pv-surface-view');
  root.appendChild(wrap);
  const size = vandalSize(painting);

  const canvas = el('canvas', 'pv-painting-canvas', {
    width: String(size.w), height: String(size.h),
    role: 'img',
    'aria-label': t('stage.ariaSurface'),
  });
  wrap.appendChild(canvas);
  const fit = fitCanvasToSurface(canvas, painting, root);
  const ctx = canvas.getContext('2d');
  const paint = (lang) => paintVandal(ctx, size.w, size.h, painting, null, { lang });
  paint(getLang());
  loadPaintingImage(painting)
    .then((img) => paintVandal(ctx, size.w, size.h, painting, img, { lang: getLang() }))
    .catch(() => { /* placeholder stays */ });

  const overlay = el('div', 'pv-overlay');
  wrap.appendChild(overlay);

  const markers = new Map();
  const timers = createTimerBag();
  let activeMarker = null;
  let completed = false;
  let completeTimer = null;

  function progressPayload() {
    return { found: logic.found };
  }

  function updateCounter() {
    onProgress?.({
      text: t('hud.findProgress', { found: logic.found.length, total: logic.total }),
      found: logic.found.length, total: logic.total,
    });
  }

  function burstAt(markerEl) {
    starBurst(markerEl, { count: 9, timers });
  }

  function markCaught(id, { viaDwell = false } = {}) {
    const marker = markers.get(id);
    const target = logic.targets.find((x) => x.id === id);
    if (marker) {
      marker.classList.add('caught');
      marker.classList.remove('guided', 'hint-pulse', 'hint-strong');
      marker.setAttribute('aria-pressed', 'true');
      marker.tabIndex = -1;
      const ring = marker.querySelector('.marker-ring');
      if (ring) ring.style.setProperty('--p', '0');
      burstAt(marker);
    }
    const n = logic.found.length;
    // Rising collect pitch (GDD §4.1) + blob pop; the big guided blob giggles.
    audio?.blip?.({ from: 520 + n * 72, to: 660 + n * 80, dur: 0.12, gain: 0.1, type: 'sine' });
    audio?.chirp?.('pop', { volume: 0.7 });
    haptic?.(15);
    if (target?.big) {
      audio?.giggle?.();
      say?.(t('blob.giggle'), 4200);
    }
    onActivity?.();
    onPatch?.(progressPayload());
    updateCounter();
    if (logic.progress.found === logic.total && !completed) {
      completed = true;
      timers.cancel(completeTimer);
      completeTimer = timers.later(() => onComplete?.(view), reducedMotion ? 120 : PUZZLE.find.collectAnimMs + 120);
    }
    void viaDwell;
  }

  function activate(id, source) {
    if (completed || logic.isFound(id)) return;
    const out = logic.click(id);
    if (out.caught) markCaught(id, { viaDwell: source === 'dwell' });
  }

  // Single hover arbitration entry point: feeds the dwell machine and keeps
  // exactly one marker's .hover class / ring progress in sync.
  function applyHover(id) {
    logic.hover(id);
    const next = id ? markers.get(id) ?? null : null;
    if (activeMarker && activeMarker !== next) {
      activeMarker.classList.remove('hover');
      activeMarker.querySelector('.marker-ring')?.style.setProperty('--p', '0');
    }
    activeMarker = next;
    if (next) next.classList.add('hover');
  }

  for (const [index, target] of logic.targets.entries()) {
    const box = markerBox(target, painting);
    // markerBox gives the UV ellipse's top-left/size. The button is then
    // center-anchored with translate(-50%,-50%) so the CSS min 60x60 hit
    // slop (see .find-marker) grows symmetrically around the painted blob
    // instead of shifting the target center.
    const centerXPct = Number(box.leftPct) + Number(box.widthPct) / 2;
    const centerYPct = Number(box.topPct) + Number(box.heightPct) / 2;
    const marker = el('button', 'hit-marker find-marker', {
      type: 'button',
      'data-target-id': target.id,
      style: `left:${centerXPct.toFixed(3)}%;top:${centerYPct.toFixed(3)}%;width:${box.widthPct}%;height:${box.heightPct}%;transform:translate(-50%,-50%);`,
      'aria-label': t('aria.findMarker', { n: index + 1, total: logic.total }),
    });
    marker.appendChild(dwellRingSvg());
    marker.appendChild(el('span', 'marker-pin', { text: '★', 'aria-hidden': 'true' }));
    // Hover/dwell arbitration is handled by ONE pointermove listener on the
    // marker layer below (nearest ellipse centre), not per-marker enter/move:
    // in overlapping 60px boxes (p1-m1/p1-m2) DOM paint order used to decide
    // the dwell target and made it jitter. Click/keyboard activation stays
    // per-marker through the real button.
    marker.addEventListener('click', (e) => {
      e.preventDefault();
      activate(target.id, 'click');
    });
    overlay.appendChild(marker);
    markers.set(target.id, marker);

    // Guided strong pulse for the opening targets (not scored as hints).
    if (target.guided && !logic.isFound(target.id)) {
      marker.classList.add('guided');
      timers.later(() => marker.classList.remove('guided'), 12000);
    }
    if (logic.isFound(target.id)) {
      marker.classList.add('caught');
      marker.setAttribute('aria-pressed', 'true');
      marker.tabIndex = -1;
    }
  }

  // One pointermove on the marker layer: convert client coordinates to the
  // painting's normalized UV through the wrap rect (the .pv-overlay layer is
  // inset:0 over the aspect-matched canvas/wrap) and arbitrate the nearest
  // LIVE target by ellipse metric. The target array excludes collected
  // markers, so a caught blob can never own hover/dwell again.
  overlay.addEventListener('pointermove', (e) => {
    const rect = wrap.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const live = logic.targets.filter((t) => !logic.isFound(t.id));
    applyHover(nearestHitFind(live, u, v, painting));
  });

  // Leaving the whole painting surface clears hover/dwell once; the old
  // per-marker pointerleave could fire while the pointer stayed inside the
  // overlapping band and fought the arbitration.
  wrap.addEventListener('pointerleave', () => applyHover(null));

  // Blank-surface click: a soft ripple only (GDD §5.2 miss feedback).
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.hit-marker')) return;
    const rect = wrap.getBoundingClientRect();
    const ripple = el('span', 'miss-ripple', {
      style: `left:${e.clientX - rect.left}px;top:${e.clientY - rect.top}px;`,
      'aria-hidden': 'true',
    });
    wrap.appendChild(ripple);
    timers.later(() => ripple.remove(), 620);
    onActivity?.();
  });

  const view = {
    el: wrap,
    kind: 'find',
    update(dtMs) {
      const r = logic.update(dtMs);
      if (r.caught) markCaught(r.caught, { viaDwell: true });
      if (activeMarker && !activeMarker.classList.contains('caught')) {
        const ring = activeMarker.querySelector('.marker-ring');
        ring?.style.setProperty('--p', String(r.progress ?? logic.dwellProgress));
      }
    },
    hintNext({ level = 1 } = {}) {
      const target = logic.hintTarget();
      if (!target) return null;
      const marker = markers.get(target.id);
      if (marker) {
        marker.classList.remove('hint-pulse', 'hint-strong');
        void marker.offsetWidth;
        marker.classList.add('hint-pulse');
        if (level >= 2) marker.classList.add('hint-strong');
        timers.later(() => marker.classList.remove('hint-pulse', 'hint-strong'), PUZZLE.sequence.hintPulseMs + 300);
      }
      return { id: target.id, u: target.u, v: target.v };
    },
    setLang(lang) {
      paintVandal(ctx, size.w, size.h, painting, null, { lang });
      loadPaintingImage(painting)
        .then((img) => paintVandal(ctx, size.w, size.h, painting, img, { lang }))
        .catch(() => {});
      logic.targets.forEach((target, index) => {
        markers.get(target.id)?.setAttribute(
          'aria-label', t('aria.findMarker', { n: index + 1, total: logic.total }),
        );
      });
    },
    getProgress: () => logic.progress,
    getPatch: progressPayload,
    getRestoreSurface: () => ({ canvas, painting, getImage: () => loadPaintingImage(painting) }),
    // Cinematic starts: fade the collection markers so the restored original
    // reads cleanly under the crossfade layer.
    onRestoreStart() { wrap.classList.add('is-restoring'); },
    solveAll() {
      const ids = logic.solveAll();
      for (const id of ids) markCaught(id);
      return ids;
    },
    destroy() {
      timers.clearAll();
      fit.disconnect();
      wrap.remove();
    },
  };

  updateCounter();
  return view;
}
