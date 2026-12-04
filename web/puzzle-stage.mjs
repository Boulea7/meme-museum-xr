// puzzle-stage.mjs — Restoration bench composition root for the three puzzle
// views. Builds the white liquid-glass stage shell, mounts the kind-specific
// view seeded from the saved puzzle state, drives per-frame updates and runs
// the restore cinematic (vandal→original crossfade with ripple + light sweep)
// before handing the restored painting to app.mjs for the certificate loop.
import { PUZZLE } from './config.mjs';
import { PAINTINGS } from './catalog.mjs';
import {
  vandalSize, loadPaintingImage, drawCoverImage, drawRippledCover,
  drawSweepBand, easeInOutCubic,
} from './vandal.mjs';
import { createFindView } from './puzzles/find.mjs';
import { createTilesView } from './puzzles/tiles.mjs';
import { createSequenceView } from './puzzles/sequence.mjs';
import { el, fitCanvasToSurface } from './puzzles/view-util.mjs';

const BULB_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

// Static "already restored" view: original painting + replay/cert actions.
function createRestoredView({ root, painting, t, onReplay, onViewCert }) {
  const wrap = el('div', 'pv-restored pv-surface-view');
  const size = vandalSize(painting);
  const canvas = el('canvas', 'pv-painting-canvas', { width: String(size.w), height: String(size.h), role: 'img' });
  wrap.appendChild(canvas);
  const fit = fitCanvasToSurface(canvas, painting, root);
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, size.w, size.h);
  bg.addColorStop(0, '#F1E8D6'); bg.addColorStop(1, '#E2D3B6');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, size.w, size.h);
  loadPaintingImage(painting).then((img) => drawCoverImage(ctx, img, size.w, size.h)).catch(() => {});
  const badge = el('div', 'restored-badge', { text: `✓ ${t('stage.restoredBadge')}` });
  wrap.appendChild(badge);
  const actions = el('div', 'restored-actions');
  const replay = el('button', 'btn-secondary', { type: 'button', text: t('stage.replay') });
  replay.addEventListener('click', () => onReplay?.());
  const cert = el('button', 'btn-primary', { type: 'button', text: t('stage.viewCert') });
  cert.addEventListener('click', () => onViewCert?.());
  actions.append(replay, cert);
  wrap.appendChild(actions);
  root.appendChild(wrap);
  return {
    el: wrap, kind: 'restored',
    update() {}, hintNext() { return null; }, setLang() {},
    getProgress: () => ({ found: 1, total: 1 }),
    getRestoreSurface: () => null,
    destroy() { fit.disconnect(); wrap.remove(); },
  };
}

export function createPuzzleStage({
  root, t, getLocale, getState, audio,
  onPatch, onActivity, onWrongAttempt, onViewComplete, onCommitRestored,
  onHintButton, onClose, onReplay, onViewCert, haptic, onSayText,
} = {}) {
  const stage = el('section', 'puzzle-stage', { id: 'puzzle-stage', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'stage-title', hidden: 'hidden' });
  stage.innerHTML = `
    <div class="stage-card glass-panel">
      <header class="stage-header">
        <div class="stage-heading">
          <span class="stage-kicker" data-role="kicker"></span>
          <h2 class="stage-title" id="stage-title" data-role="title"></h2>
          <p class="stage-author" data-role="author"></p>
        </div>
        <div class="stage-progress">
          <div class="stage-dots" data-role="dots" aria-hidden="true"></div>
          <span class="stage-counter" data-role="counter"></span>
        </div>
        <div class="stage-actions">
          <button type="button" class="icon-btn glass stage-hint-btn" data-role="hint" aria-label="hint (H)" title="Hint (H)" aria-keyshortcuts="H">${BULB_SVG}<span class="btn-label" data-i18n="hud.hint"></span></button>
          <button type="button" class="icon-btn modal-close stage-close" data-role="close" aria-label="close">${CLOSE_SVG}</button>
        </div>
      </header>
      <p class="stage-hint-line" data-role="hintline"></p>
      <div class="stage-surface" data-role="surface"></div>
      <div class="stage-restoring" data-role="restoring" hidden><span class="restoring-spinner" aria-hidden="true"></span><span data-role="restoring-text"></span></div>
    </div>
  `;
  root.appendChild(stage);

  const surface = stage.querySelector('[data-role="surface"]');
  const counterEl = stage.querySelector('[data-role="counter"]');
  const dotsEl = stage.querySelector('[data-role="dots"]');
  const restoringEl = stage.querySelector('[data-role="restoring"]');
  const restoringText = stage.querySelector('[data-role="restoring-text"]');
  const hintLineEl = stage.querySelector('[data-role="hintline"]');
  const hintBtn = stage.querySelector('[data-role="hint"]');
  const closeBtn = stage.querySelector('[data-role="close"]');

  // The header buttons ship with English static fallback aria labels in the
  // markup; refresh them from the active dictionary (hint label + (H) shortcut
  // suffix, close label) so zh/en switching and the initial mount localise.
  function refreshAriaLabels() {
    const hintLabel = t('hud.hint');
    hintBtn.setAttribute('aria-label', `${hintLabel} (H)`);
    hintBtn.setAttribute('title', `${hintLabel} (H)`);
    closeBtn.setAttribute('aria-label', t('common.close'));
  }
  refreshAriaLabels();

  let currentIndex = -1;
  let view = null;
  let phase = 'closed'; // closed | playing | cinematic | done
  let cine = null;
  let durationMs = 0;
  let openedAt = 0;
  let committed = false;
  let paused = false;
  // QA/capture seam: a scripted real duration (ms) for the next restore only.
  // qaComplete({ elapsedMs }) arms it; beginRestore consumes and clears it so
  // ordinary play always uses the measured performance.now() delta.
  let qaForcedDurationMs = null;

  stage.querySelector('[data-role="close"]').addEventListener('click', () => { close(); onClose?.(); });
  stage.querySelector('[data-role="hint"]').addEventListener('click', () => onHintButton?.());

  function renderDots(found, total) {
    if (dotsEl.childElementCount !== total) {
      dotsEl.innerHTML = '';
      for (let i = 0; i < total; i++) dotsEl.appendChild(el('span', 'stage-dot'));
    }
    [...dotsEl.children].forEach((d, i) => d.classList.toggle('on', i < found));
  }

  function handleProgress(payload) {
    counterEl.textContent = payload.text ?? '';
    const done = payload.found ?? payload.step ?? payload.locked ?? 0;
    const total = payload.total ?? 0;
    renderDots(done, total);
    // The compact how-to line fades out after the player's first success.
    if (done > 0) hintLineEl.classList.add('is-faded');
  }

  // Re-derive the counter text from the mounted view's current progress using
  // the active locale. Live zh<->en switching calls setLang() without a new
  // progress patch, so without this the pill stays in the old language until
  // the next catch/lock/light (review finding: stale '黄团 0/5' in EN UI).
  function refreshCounter() {
    if (currentIndex < 0) return;
    const p = PAINTINGS[currentIndex];
    const rec = getState?.()?.paintings?.[p.id];
    if (rec?.status === 'restored' && view?.kind === 'restored') {
      counterEl.textContent = t('gallery.stationStatus.restored');
      return;
    }
    const prog = view?.getProgress?.();
    const done = prog ? (prog.found ?? prog.step ?? prog.locked ?? 0) : 0;
    counterEl.textContent = p.kind === 'find'
      ? t('hud.findProgress', { found: done, total: p.targets })
      : p.kind === 'tiles'
        ? t('hud.tilesProgress', { locked: done, total: p.targets })
        : t('hud.sequenceProgress', { step: done, total: p.targets });
  }

  function setHintLine(kind) {
    if (kind === 'find') {
      // The dwell seconds are live from settings (default 600 ms -> 0.6 s);
      // app.mjs calls refreshHint() after the dwell slider changes.
      const dwellSec = ((getState?.()?.settings?.dwellMs ?? 600) / 1000).toFixed(1);
      hintLineEl.textContent = t('stage.findHint', { dwell: dwellSec });
      hintLineEl.hidden = false;
      hintLineEl.classList.remove('is-faded');
    } else if (kind === 'sequence') {
      // {total} is the station's lamp count: p2 has five lights, p4 three.
      const total = currentIndex >= 0 ? PAINTINGS[currentIndex].targets : 0;
      hintLineEl.textContent = t('stage.sequenceHint', { total });
      hintLineEl.hidden = false;
      hintLineEl.classList.remove('is-faded');
    } else {
      // Tiles already carries its instruction as the tray label.
      hintLineEl.textContent = '';
      hintLineEl.hidden = true;
      hintLineEl.classList.remove('is-faded');
    }
  }

  // Re-render the hint line + header aria labels without remounting the view.
  // Used after settings changes (dwell time) and by the language switch.
  function refreshHint() {
    refreshAriaLabels();
    if (currentIndex < 0) return;
    const kind = PAINTINGS[currentIndex].kind;
    const wasFaded = hintLineEl.classList.contains('is-faded');
    setHintLine(kind);
    if (wasFaded) hintLineEl.classList.add('is-faded');
  }

  function setHintEnabled(enabled) {
    hintBtn.disabled = !enabled;
    hintBtn.setAttribute('aria-disabled', String(!enabled));
  }

  // A finished puzzle seeded from a save whose commit was lost (killed frame
  // loop, backgrounded tab, older save) must still reach the certificate.
  function isSeededComplete(p, rec) {
    const ps = rec?.puzzleState;
    if (!ps || rec?.status === 'restored') return false;
    if (p.kind === 'find') return Array.isArray(ps.found) && ps.found.length >= p.targets;
    if (p.kind === 'sequence') {
      return (Number.isInteger(ps.step) && ps.step >= p.targets) ||
        (Array.isArray(ps.lit) && ps.lit.length >= p.targets);
    }
    if (p.kind === 'tiles') return Array.isArray(ps.lockedTiles) && ps.lockedTiles.length >= p.targets;
    return false;
  }

  function clearView() {
    try { view?.destroy?.(); } catch { /* view cleanup must not block */ }
    view = null;
    surface.innerHTML = '';
  }

  function open(index) {
    const p = PAINTINGS[index];
    if (!p) return;
    clearView();
    cancelCine();
    currentIndex = index;
    phase = 'playing';
    committed = false;
    durationMs = 0;
    openedAt = performance.now();
    stage.hidden = false;
    document.body.classList.add('stage-open');
    stage.querySelector('[data-role="kicker"]').textContent = `${t('stage.title')} · No.${p.no}`;
    stage.querySelector('[data-role="title"]').textContent = t(p.titleKey);
    stage.querySelector('[data-role="author"]').textContent = t(p.authorKey);
    stage.querySelector('[data-role="hint"] .btn-label').textContent = t('hud.hint');
    refreshAriaLabels();
    restoringText.textContent = t('stage.restoring');
    counterEl.textContent = '';
    dotsEl.innerHTML = '';
    restoringEl.hidden = true;
    paused = false;
    setHintLine(p.kind);
    setHintEnabled(true);

    const rec = getState?.()?.paintings?.[p.id];
    const reduced = Boolean(getState?.()?.settings?.reducedMotion);
    const common = {
      root: surface, painting: p, t, audio,
      getLocale,
      reducedMotion: reduced,
      dwellMs: getState?.()?.settings?.dwellMs ?? 600,
      haptic,
      // Views speak through the app subtitle/announce channel (find.mjs's
      // blob.giggle line and the sequence/tiles wrong-order oops lines).
      say: (text, ms) => onSayText?.(text, ms),
      onProgress: handleProgress,
      onActivity: () => onActivity?.(),
      onPatch: (patch) => onPatch?.(p.id, patch),
      onComplete: (v) => beginRestore(p, v),
    };

    if (rec?.status === 'restored') {
      view = createRestoredView({
        root: surface, painting: p, t,
        onReplay: () => onReplay?.(index),
        onViewCert: () => onViewCert?.(),
      });
      handleProgress({ text: t('gallery.stationStatus.restored'), found: 1, total: 1 });
      phase = 'done';
      setHintEnabled(false);
      hintLineEl.hidden = true;
    } else if (p.kind === 'find') {
      view = createFindView({ ...common, initialFound: rec?.puzzleState?.found ?? [] });
    } else if (p.kind === 'tiles') {
      view = createTilesView({ ...common, initialLocked: rec?.puzzleState?.lockedTiles ?? [] });
    } else {
      view = createSequenceView({
        ...common,
        initialStep: rec?.puzzleState?.step ?? 0,
        initialLit: rec?.puzzleState?.lit ?? [],
        onWrongAttempt: () => onWrongAttempt?.(p.id),
      });
    }
    // Initial counter from saved state. The RestoredView already rendered the
    // "restored" status with a 1/1 dot row; do not overwrite it with the
    // underlying puzzle kind's progress (which showed a misleading "点亮 1/5").
    const prog = view?.getProgress?.();
    if (prog && rec?.status !== 'restored') {
      const done = prog.found ?? prog.step ?? prog.locked ?? 0;
      handleProgress({
        text: p.kind === 'find' ? t('hud.findProgress', { found: done, total: p.targets })
          : p.kind === 'tiles' ? t('hud.tilesProgress', { locked: done, total: p.targets })
            : t('hud.sequenceProgress', { step: done, total: p.targets }),
        found: p.kind === 'find' ? done : 0,
        step: p.kind === 'sequence' ? done : 0,
        locked: p.kind === 'tiles' ? done : 0,
        total: p.targets,
      });
      renderDots(done, p.targets);
    }
    // Reconcile a finished-but-uncommitted save (see isSeededComplete): run
    // the restore cinematic + commit path through the freshly mounted view.
    if (isSeededComplete(p, rec) && view) {
      beginRestore(p, view);
    }
    stage.classList.remove('stage-in');
    void stage.offsetWidth;
    stage.classList.add('stage-in');
  }

  function close() {
    clearView();
    cancelCine();
    stage.hidden = true;
    phase = 'closed';
    paused = false;
    currentIndex = -1;
    document.body.classList.remove('stage-open');
  }

  function hint(opts = {}) {
    if (phase !== 'playing' || !view || paused) return null;
    return view.hintNext?.(opts) ?? null;
  }

  function setLang(locale) {
    view?.setLang?.(locale);
    if (currentIndex >= 0) {
      const p = PAINTINGS[currentIndex];
      stage.querySelector('[data-role="title"]').textContent = t(p.titleKey);
      stage.querySelector('[data-role="author"]').textContent = t(p.authorKey);
      stage.querySelector('[data-role="kicker"]').textContent = `${t('stage.title')} · No.${p.no}`;
      restoringText.textContent = t('stage.restoring');
      stage.querySelector('[data-role="hint"] .btn-label').textContent = t('hud.hint');
      refreshAriaLabels();
      const wasFaded = hintLineEl.classList.contains('is-faded');
      setHintLine(p.kind);
      if (wasFaded) hintLineEl.classList.add('is-faded');
      // The counter pill is not driven by a language event; re-render it now.
      refreshCounter();
    }
  }

  // Pause/freezing (modal open or app-level gate). View updates are also
  // skipped by the app frame tick while a modal is active; here we additionally
  // hold the cinematic wall-clock timeline and its safety timer so the
  // certificate commit cannot pop the reward panel over a pause dialog.
  function setPaused(value) {
    const next = Boolean(value);
    if (next === paused) return;
    paused = next;
    if (cine) {
      if (paused) pauseCine(cine);
      else resumeCine(cine);
    }
  }

  function pauseCine(c) {
    if (c.safetyTimer) { clearTimeout(c.safetyTimer); c.safetyTimer = null; }
    c.pausedAt = performance.now();
  }

  function resumeCine(c) {
    if (c.pausedAt != null) {
      c.startedAt += performance.now() - c.pausedAt;
      c.pausedAt = null;
    }
    if (!c.finished && !c.safetyTimer) {
      const remaining = Math.max(250, c.durMs + 900 - (performance.now() - c.startedAt));
      c.safetyTimer = setTimeout(() => finalizeCine(c), remaining);
    }
  }

  // Single commit choke point: the state/certificate commit must happen
  // exactly once whether it is driven by a frame at commitAtSec, by the
  // safety finalizer, or by teardown (close / station switch mid-cine).
  function commitCine(c) {
    if (!c || c.committed) return;
    c.committed = true;
    committed = true;
    onCommitRestored?.(c.p, { durationMs: durationMs });
  }

  function cancelCine() {
    const c = cine;
    if (c?.safetyTimer) clearTimeout(c.safetyTimer);
    if (c?.sweepTimer) clearTimeout(c.sweepTimer);
    if (c && !c.committed) commitCine(c);
    cine = null;
    restoringEl.hidden = true;
    stage.querySelectorAll('.cine-layer, .cine-sweep').forEach((n) => n.remove());
  }

  // --- Restore cinematic -----------------------------------------------------
  // Timeline units are SECONDS (cine.t); PUZZLE.cinematic.*Ms are milliseconds
  // and are converted once here. A wall-clock clock drives the timeline so the
  // effect keeps its real duration even when frame dt is clamped or the
  // headless compositor throttles rAF; a hard timeout is the final safety net
  // so the restoring pill / stage phase can never stick.
  function beginRestore(p, v) {
    if (phase !== 'playing') return;
    phase = 'cinematic';
    setHintEnabled(false);
    if (qaForcedDurationMs != null && Number.isFinite(qaForcedDurationMs)) {
      durationMs = Math.max(1000, Math.round(qaForcedDurationMs));
    } else {
      durationMs = Math.max(1000, performance.now() - openedAt);
    }
    qaForcedDurationMs = null;
    const reduced = Boolean(getState?.()?.settings?.reducedMotion);
    const durMs = reduced ? PUZZLE.cinematic.reducedMs : PUZZLE.cinematic.defaultMs;
    const durSec = durMs / 1000;
    restoringEl.hidden = false;
    v?.onRestoreStart?.();
    onViewComplete?.(p, { durationMs, reduced });

    const surfaceInfo = v?.getRestoreSurface?.() ?? null;
    const c = {
      t: 0, durSec, durMs,
      commitAtSec: durSec - (reduced ? 0.6 : 1.0),
      reduced, p, surfaceInfo,
      cineCanvas: null, cctx: null, img: null,
      committed: false, finished: false,
      startedAt: performance.now(),
      safetyTimer: null, sweepTimer: null, pausedAt: null,
    };
    cine = c;
    c.safetyTimer = setTimeout(() => finalizeCine(c), durMs + 900);
    // A modal opened in the same tick as completion must hold the timeline.
    if (paused) pauseCine(c);

    if (surfaceInfo) {
      const { canvas, painting } = surfaceInfo;
      const size = vandalSize(painting);
      const cineCanvas = el('canvas', 'pv-painting-canvas cine-layer', { width: String(size.w), height: String(size.h), 'aria-hidden': 'true' });
      // Match the displayed canvas box exactly.
      canvas.parentElement?.appendChild(cineCanvas);
      c.cineCanvas = cineCanvas;
      c.cctx = cineCanvas.getContext('2d');
      surfaceInfo.getImage?.().then((img) => {
        if (cine === c) { c.img = img; return; }
        // Image decoded after the timeline ended: still paint the final frame
        // if the cine layer is mounted.
        if (c.finished && cineCanvas.isConnected) {
          const cctx = cineCanvas.getContext('2d');
          cctx.clearRect(0, 0, size.w, size.h);
          drawCoverImage(cctx, img, size.w, size.h);
        }
      }).catch(() => {});
      const sweep = el('div', 'cine-sweep', { 'aria-hidden': 'true' });
      canvas.parentElement?.appendChild(sweep);
      c.sweepTimer = setTimeout(() => sweep.remove(), durMs + 400);
    } else {
      // Tiles: CSS sweep on the board is driven by view.onRestoreStart.
      const sweep = el('div', 'cine-sweep cine-sweep-board', { 'aria-hidden': 'true' });
      surface.appendChild(sweep);
      c.sweepTimer = setTimeout(() => sweep.remove(), durMs + 400);
    }
  }

  function finalizeCine(c) {
    if (!c || c.finished) return;
    c.finished = true;
    if (c.safetyTimer) clearTimeout(c.safetyTimer);
    c.safetyTimer = null;
    // Safety-net commit: if the frame loop never reached commitAtSec (or the
    // tab was backgrounded and rAF stopped), the certificate still issues.
    commitCine(c);
    // The DOM sweep removes itself via its own timer (kept alive here).
    if (c.surfaceInfo && c.cineCanvas && c.cctx) {
      const size = vandalSize(c.p);
      c.cctx.clearRect(0, 0, size.w, size.h);
      if (c.img) drawCoverImage(c.cctx, c.img, size.w, size.h);
      c.cineCanvas.style.transform = '';
      if (c.surfaceInfo.canvas) c.surfaceInfo.canvas.style.transform = '';
    }
    if (cine === c) cine = null;
    phase = 'done';
    restoringEl.hidden = true;
  }

  function renderCineFrame() {
    const c = cine;
    if (!c || c.finished) return;
    c.t = Math.min(c.durSec, (performance.now() - c.startedAt) / 1000);
    const k = c.t / c.durSec;
    if (!c.committed && c.t >= c.commitAtSec) {
      commitCine(c);
    }
    if (c.surfaceInfo && c.cineCanvas && c.cctx) {
      const { painting } = c.surfaceInfo;
      const size = vandalSize(painting);
      const cf = easeInOutCubic(Math.max(0, Math.min(1, (c.t - 0.25) / (c.durSec * 0.42))));
      const amp = Math.sin(Math.PI * Math.min(1, k)) * (c.reduced ? 0.22 : 1);
      if (c.img) {
        c.cctx.clearRect(0, 0, size.w, size.h);
        drawRippledCover(c.cctx, c.img, size.w, size.h, c.t, amp, cf);
        if (cf >= 1) drawCoverImage(c.cctx, c.img, size.w, size.h);
      }
      // Gentle automatic parallax on both painting layers (≤ ~6px).
      const px = Math.sin(c.t * 0.55) * 6 * (c.reduced ? 0.25 : 1);
      const py = Math.cos(c.t * 0.42) * 4 * (c.reduced ? 0.25 : 1);
      const transform = `translate(${px.toFixed(2)}px,${py.toFixed(2)}px) scale(1.025)`;
      if (c.surfaceInfo.canvas) c.surfaceInfo.canvas.style.transform = transform;
      c.cineCanvas.style.transform = transform;
      // Canvas light sweep (subtle extra over the DOM band).
      drawSweepBand(c.cctx, size.w, size.h, Math.min(1, Math.max(0, (c.t - 0.3) / 2.5)), 0.5 * (1 - k * 0.4));
    }
    if (k >= 1) finalizeCine(c);
  }

  function update(dtMs) {
    if (stage.hidden || paused) return;
    view?.update?.(dtMs);
    renderCineFrame();
  }

  // QA / automation: solve the active view through its real logic.
  // opts.elapsedMs optionally pins the certificate's "修复用时" to a scripted
  // real duration (used by the reproducible store-shot capture pipeline).
  function qaComplete(opts = {}) {
    if (!view || phase !== 'playing') return false;
    if (Number.isFinite(opts?.elapsedMs)) qaForcedDurationMs = opts.elapsedMs;
    view.solveAll?.();
    return true;
  }

  return {
    el: stage,
    open,
    close,
    update,
    hint,
    setLang,
    refreshHint,
    setPaused,
    reload: () => { if (currentIndex >= 0) open(currentIndex); },
    qaComplete,
    get currentIndex() { return currentIndex; },
    get phase() { return phase; },
    get viewKind() { return view?.kind ?? null; },
    get isOpen() { return !stage.hidden; },
  };
}
