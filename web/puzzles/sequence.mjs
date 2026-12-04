// 顺序点亮 — Light details in the painting's hinted order (GDD §5.4,
// designs §4.2 Starry Night spiral S1→S5 and §4.4 Pearl brightness L1→L3).
//
// Pure layer wraps puzzle.mjs's sequence state with catalog order, next-target
// selection and marker geometry; the view renders the vandal canvas (Blob
// faces at the light points), an optional guide path (spiral / light beam),
// dwell-or-click activation, gold lit states with pentatonic notes, amber
// wrong shake without resetting progress, and next-target hint pulses.
import { createSequenceState, pressSequence, sequenceProgress } from '../puzzle.mjs';
import { createDwell } from '../dwell.mjs';
import { DWELL, PUZZLE } from '../config.mjs';
import { vandalSize, paintVandal, loadPaintingImage } from '../vandal.mjs';
import { el, dwellRingSvg, fitCanvasToSurface, createTimerBag } from './view-util.mjs';

// --- Pure logic -------------------------------------------------------------

export function lightRadius(entry) {
  return entry.radiusM ?? PUZZLE.sequence.targetRadiusM;
}

export function markerBox(entry, painting) {
  const rm = lightRadius(entry);
  const ru = rm / painting.art.w;
  const rv = rm / painting.art.h;
  return {
    leftPct: ((entry.u - ru) * 100).toFixed(3),
    topPct: ((entry.v - rv) * 100).toFixed(3),
    widthPct: (ru * 200).toFixed(3),
    heightPct: (rv * 200).toFixed(3),
  };
}

export function createSequenceLogic(painting, { initialStep = 0, initialLit = [] } = {}) {
  const order = painting.sequence.map((s) => s.id);
  let state = createSequenceState(order, { step: initialStep, lit: initialLit });

  return {
    kind: 'sequence',
    entries: painting.sequence,
    get state() { return state; },
    get step() { return state.step; },
    get total() { return order.length; },
    get progress() { return sequenceProgress(state); },
    get nextId() { return state.order[state.step] ?? null; },
    isLit(id) { return state.lit.includes(id); },
    press(id) {
      const r = pressSequence(state, id);
      state = r.state;
      return r;
    },
    hintTarget() {
      const id = state.order[state.step];
      return painting.sequence.find((s) => s.id === id) ?? null;
    },
    // QA / automation: press the correct order to completion.
    solveOrder() {
      const pressed = [];
      for (const id of state.order.slice(state.step)) {
        const r = this.press(id);
        if (r.correct) pressed.push(id);
      }
      return pressed;
    },
  };
}

// Build the faint guide path polyline through the ordered points (p2 spiral).
export function guidePathPoints(painting) {
  return painting.sequence.map((s) => ({ x: s.u * 100, y: s.v * 100 }));
}

// --- DOM view ---------------------------------------------------------------

export function createSequenceView({
  root, painting, t, audio, getLang = () => 'zh-CN',
  initialStep = 0, initialLit = [], dwellMs = DWELL.defaultMs,
  reducedMotion = false, onPatch, onProgress, onComplete, onActivity, onWrongAttempt, haptic, say,
} = {}) {
  const logic = createSequenceLogic(painting, { initialStep, initialLit });
  const dwell = createDwell({ dwellMs, leaveDecayMs: DWELL.leaveDecayMs });
  const wrap = el('div', 'pv-sequence pv-surface-view');
  root.appendChild(wrap);
  const size = vandalSize(painting);

  const canvas = el('canvas', 'pv-painting-canvas', {
    width: String(size.w), height: String(size.h), role: 'img',
    'aria-label': t('stage.ariaSurface'),
  });
  wrap.appendChild(canvas);
  const fit = fitCanvasToSurface(canvas, painting, root);
  const ctx = canvas.getContext('2d');
  const paint = (lang) => paintVandal(ctx, size.w, size.h, painting, null, { lang });
  paint(getLang());
  loadPaintingImage(painting)
    .then((img) => paintVandal(ctx, size.w, size.h, painting, img, { lang: getLang() }))
    .catch(() => {});

  const overlay = el('div', 'pv-overlay');
  wrap.appendChild(overlay);

  // Guide overlay: a faint always-visible ordered route (slow draw-in on
  // mount) plus the stronger progressive reveal of already-correct segments.
  // p2 is the Starry Night spiral zigzag; p4 is the Pearl light hierarchy.
  const guideSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  guideSvg.setAttribute('class', 'seq-guide');
  guideSvg.setAttribute('viewBox', '0 0 100 100');
  guideSvg.setAttribute('preserveAspectRatio', 'none');
  guideSvg.setAttribute('aria-hidden', 'true');
  const pts = guidePathPoints(painting);
  const routeD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
  const routePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  routePath.setAttribute('class', 'seq-route-path');
  routePath.setAttribute('d', routeD);
  routePath.setAttribute('pathLength', '100');
  guideSvg.appendChild(routePath);
  const revealPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  revealPath.setAttribute('class', 'seq-spiral-path');
  revealPath.setAttribute('d', routeD);
  revealPath.setAttribute('pathLength', '100');
  guideSvg.appendChild(revealPath);
  wrap.appendChild(guideSvg);
  if (painting.id === 'p4') {
    const beam = el('div', 'seq-light-beam', { 'aria-hidden': 'true' });
    wrap.appendChild(beam);
  }

  const markers = new Map();
  const timers = createTimerBag();
  let activeMarker = null;
  let completed = false;
  let completeTimer = null;
  // Consecutive wrong presses drive the stronger (level-2) free teaching cue;
  // correct presses reset the streak. Wrong presses never cost stars.
  let wrongStreak = 0;

  function markerAria(entry, index) {
    return t('aria.lightMarker', { n: index + 1, total: logic.total });
  }

  function updateCounter() {
    const p = logic.progress;
    onProgress?.({
      text: t('hud.sequenceProgress', { step: p.step, total: p.total }),
      step: p.step, total: p.total,
    });
  }

  // Pulse the marker for the next expected light. Closure-local so the wrong
  // press path can call it without relying on the returned view object
  // (the bare `hintNext(...)` reference here used to throw ReferenceError and
  // kill the shared three.js frame loop).
  function pulseNext({ level = 1 } = {}) {
    const next = logic.hintTarget();
    if (!next) return null;
    const marker = markers.get(next.id);
    if (marker) {
      marker.classList.remove('hint-pulse', 'hint-strong');
      void marker.offsetWidth;
      marker.classList.add('hint-pulse');
      if (level >= 2) marker.classList.add('hint-strong');
      timers.later(() => marker.classList.remove('hint-pulse', 'hint-strong'), PUZZLE.sequence.hintPulseMs + 300);
    }
    return { id: next.id, u: next.u, v: next.v };
  }

  // Breathing cue on the currently expected marker; lit markers drop it.
  function updateNextCue() {
    const nextId = logic.hintTarget()?.id ?? null;
    for (const [id, marker] of markers) {
      marker.classList.toggle('is-next', id === nextId && !logic.isLit(id));
    }
  }

  function lightMarker(id, entry) {
    const marker = markers.get(id);
    if (!marker) return;
    marker.classList.add('lit');
    marker.classList.remove('is-next');
    marker.style.setProperty('--glow', String(entry.glow ?? 0.8));
    const orb = marker.querySelector('.light-orb');
    orb?.classList.add('pop');
    timers.later(() => orb?.classList.remove('pop'), 380);
    // Reveal the next guide segment.
    revealPath.style.strokeDashoffset = String(100 - (logic.step / logic.total) * 100);
    updateNextCue();
  }

  function wrongMarker(id) {
    const marker = markers.get(id);
    if (!marker) return;
    marker.classList.remove('wrong');
    void marker.offsetWidth;
    marker.classList.add('wrong');
    timers.later(() => marker.classList.remove('wrong'), PUZZLE.sequence.wrongShakeMs + 40);
  }

  function handlePress(id, { viaDwell = false } = {}) {
    if (completed || logic.isLit(id)) return;
    const entry = logic.entries.find((s) => s.id === id);
    const r = logic.press(id);
    if (r.correct) {
      wrongStreak = 0;
      lightMarker(id, entry);
      // Pentatonic note for the step (GDD §5.4) + the sampled ding.
      audio?.blip?.({ from: entry.note, to: entry.note, dur: 0.42, gain: 0.12, type: 'sine' });
      audio?.stepDing?.(logic.step - 1);
      haptic?.(12);
      onActivity?.();
      onPatch?.({ step: logic.step, lit: [...logic.state.lit] });
      updateCounter();
      if (r.complete && !completed) {
        completed = true;
        timers.cancel(completeTimer);
        completeTimer = timers.later(() => onComplete?.(view), reducedMotion ? 120 : PUZZLE.sequence.correctLightMs + 260);
      }
    } else {
      wrongStreak += 1;
      wrongMarker(id);
      audio?.oops?.();
      haptic?.(10);
      // Spoken/subtitle coaching for the wrong-order branch (onboarding §6):
      // the line explicitly says wrong presses never cost stars.
      say?.(t('blob.oops.sequence'), 2600);
      onActivity?.();
      onPatch?.({ step: logic.step, lit: [...logic.state.lit] });
      // Free teaching cue (GDD §6 layer 4): pulse the next target, stronger
      // after two consecutive errors. Wrong attempts are recorded by the app
      // but never counted as paid hints / star loss.
      pulseNext({ level: wrongStreak >= 2 ? 2 : 1 });
      onWrongAttempt?.({ id, consecutive: wrongStreak });
    }
    void viaDwell;
  }

  logic.entries.forEach((entry, index) => {
    const box = markerBox(entry, painting);
    const marker = el('button', 'hit-marker seq-marker', {
      type: 'button',
      'data-target-id': entry.id,
      style: `left:${box.leftPct}%;top:${box.topPct}%;width:${box.widthPct}%;height:${box.heightPct}%;--glow:${entry.glow ?? 0.8};`,
      'aria-label': markerAria(entry, index),
    });
    marker.appendChild(dwellRingSvg());
    marker.appendChild(el('span', 'light-orb', { 'aria-hidden': 'true' }));
    marker.appendChild(el('span', 'seq-order', { text: String(index + 1), 'aria-hidden': 'true' }));
    marker.addEventListener('pointerenter', () => {
      dwell.setTarget(entry.id);
      activeMarker = marker;
      marker.classList.add('hover');
    });
    marker.addEventListener('pointermove', () => dwell.setTarget(entry.id));
    marker.addEventListener('pointerleave', () => {
      dwell.setTarget(null);
      marker.classList.remove('hover');
      if (activeMarker === marker) activeMarker = null;
      marker.querySelector('.marker-ring')?.style.setProperty('--p', '0');
    });
    marker.addEventListener('click', (e) => {
      e.preventDefault();
      handlePress(entry.id, { viaDwell: false });
    });
    overlay.appendChild(marker);
    markers.set(entry.id, marker);
    if (logic.isLit(entry.id)) lightMarker(entry.id, entry);
  });
  // Initial guide path state (already-lit segments on resume).
  revealPath.style.strokeDasharray = '100';
  revealPath.style.strokeDashoffset = String(100 - (logic.step / logic.total) * 100);
  updateNextCue();

  const view = {
    el: wrap,
    kind: 'sequence',
    update(dtMs) {
      const res = dwell.update(dtMs);
      if (res.confirmed && dwell.target) handlePress(dwell.target, { viaDwell: true });
      if (activeMarker && !activeMarker.classList.contains('lit')) {
        activeMarker.querySelector('.marker-ring')?.style.setProperty('--p', String(res.progress));
      }
    },
    hintNext({ level = 1 } = {}) {
      return pulseNext({ level });
    },
    setLang(lang) {
      paintVandal(ctx, size.w, size.h, painting, null, { lang });
      loadPaintingImage(painting)
        .then((img) => paintVandal(ctx, size.w, size.h, painting, img, { lang }))
        .catch(() => {});
      logic.entries.forEach((entry, index) => {
        markers.get(entry.id)?.setAttribute('aria-label', markerAria(entry, index));
      });
    },
    getProgress: () => logic.progress,
    getPatch: () => ({ step: logic.step, lit: [...logic.state.lit] }),
    getRestoreSurface: () => ({ canvas, painting, getImage: () => loadPaintingImage(painting) }),
    onRestoreStart() { wrap.classList.add('is-restoring'); },
    solveAll() {
      logic.solveOrder();
      for (const entry of logic.entries) if (logic.isLit(entry.id)) lightMarker(entry.id, entry);
      completed = true;
      timers.later(() => onComplete?.(view), 200);
      return logic.state.lit;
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
