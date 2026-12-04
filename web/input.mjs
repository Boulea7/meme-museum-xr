// Unified desktop input (GDD §11.1): mouse hover = gaze focus with a dwell
// progress ring, click/tap = pinch/confirm, drag = look around, and the
// keyboard map (1–6 stations, H hint, Esc menu, M map, C archive, L language,
// P pause, arrows/A-D snap turn, Space/Enter confirm).
// WebXR controller/hand rays are handled inside scene.mjs and call the same
// app action router. This module owns no game rules beyond the dwell machine.
import { createDwell } from './dwell.mjs';
import { DWELL, GALLERY } from './config.mjs';

const GAME_KEYS = new Set([
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6',
  'KeyH', 'KeyM', 'KeyC', 'KeyL', 'KeyP', 'Escape',
  'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'Enter',
]);

// Snap-turn codes: held-key auto-repeat must not re-route turns. The app also
// throttles handleTurn to one turn per 180 ms, but dropping repeat events at
// the source keeps the router and QA turn count deterministic.
const TURN_CODES = new Set(['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD']);

export function createInputController({
  canvas,
  ringEl,
  pick, // (clientX, clientY) => station index or -1
  onHover, // (stationIndex) => void
  onActivate, // (stationIndex) => void  (click / pinch)
  onDwellConfirm, // (stationIndex) => void (gaze dwell completed)
  onDragLook, // (dxPx, dyPx) => void
  onKey, // (action, payload, event) => void
  onFirstGesture, // () => void (audio unlock)
  dwellMs = DWELL.defaultMs,
  reducedMotion = false,
  // Spatial/controller-host context: keep a small idle ray dot visible at the
  // last pointer position even when no station is hovered (the PICO ray).
  persistentRing = false,
} = {}) {
  const dwell = createDwell({ dwellMs, leaveDecayMs: DWELL.leaveDecayMs });
  let enabled = true;
  let hovered = -1;
  let lastDwellConfirm = -1;

  const pointer = { x: 0, y: 0, down: false, dragging: false, startX: 0, startY: 0, lastX: 0, lastY: 0, id: null };

  function isFormField(e) {
    const el = e.target;
    return el && (el.matches?.('input, textarea, select, [contenteditable="true"]') || el.isContentEditable);
  }

  // A focused interactive control owns Space/Enter: let the browser perform
  // its native activation (button click, role=button handler, etc.) instead
  // of preventDefault-ing it and routing to the 3D confirm action.
  function isInteractiveControl(e) {
    const el = e.target;
    return Boolean(el && el.matches?.('button, a, [role="button"], input, select, textarea, [contenteditable="true"]'));
  }

  function positionRing(x, y) {
    if (!ringEl) return;
    ringEl.style.left = `${x}px`;
    ringEl.style.top = `${y}px`;
  }

  function setRingVisible(visible) {
    ringEl?.classList.toggle('visible', visible);
  }

  function updateRingProgress(p) {
    if (!ringEl) return;
    ringEl.style.setProperty('--p', String(p));
    ringEl.classList.toggle('filling', p > 0.01 && p < 1);
  }

  function refreshHover(x, y) {
    const id = enabled ? pick(x, y) : -1;
    if (id !== hovered) {
      hovered = id;
      lastDwellConfirm = -1;
      dwell.setTarget(id >= 0 ? `station-${id}` : null);
      onHover?.(id);
      canvas.style.cursor = id >= 0 ? 'pointer' : '';
    }
    if (id >= 0) positionRing(x, y);
    ringEl?.classList.toggle('hovering', id >= 0);
    ringEl?.classList.toggle('idle', persistentRing && id < 0);
    // The persistent idle ray dot follows the pointer even over empty space.
    if (persistentRing && id < 0) positionRing(x, y);
    setRingVisible(persistentRing ? !pointer.dragging : (id >= 0 && !pointer.dragging));
  }

  function onPointerMove(e) {
    onFirstGesture?.();
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (pointer.down) {
      const dxTotal = e.clientX - pointer.startX;
      const dyTotal = e.clientY - pointer.startY;
      if (!pointer.dragging && Math.hypot(dxTotal, dyTotal) > GALLERY.dragLook.clickMovePx) {
        pointer.dragging = true;
        setRingVisible(false);
      }
      if (pointer.dragging) {
        const dx = e.clientX - pointer.lastX;
        const dy = e.clientY - pointer.lastY;
        pointer.lastX = e.clientX;
        pointer.lastY = e.clientY;
        onDragLook?.(dx, dy);
        return;
      }
    }
    refreshHover(e.clientX, e.clientY);
  }

  function onPointerDown(e) {
    onFirstGesture?.();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointer.down = true;
    pointer.dragging = false;
    pointer.startX = pointer.lastX = e.clientX;
    pointer.startY = pointer.lastY = e.clientY;
    pointer.id = e.pointerId;
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* noop */ }
    // Immediate ray hit on press: controller rays and CDP/automation often
    // dispatch press without a preceding hover move. Arm the hover/dwell state
    // and snap the ring to the hit station right away; the pointerup
    // activation path below is unchanged.
    const hitId = enabled ? pick(e.clientX, e.clientY) : -1;
    if (hitId >= 0) {
      hovered = hitId;
      lastDwellConfirm = -1;
      dwell.setTarget(`station-${hitId}`);
      onHover?.(hitId);
      positionRing(e.clientX, e.clientY);
      ringEl?.classList.add('hovering');
      ringEl?.classList.remove('idle');
      setRingVisible(true);
    }
  }

  function onPointerUp(e) {
    const wasDragging = pointer.dragging;
    // Only a press that started on the 3D canvas may activate a station.
    // Clicks on DOM puzzle markers / glass panels (pointerdown landed there)
    // must not fall through to the canvas raycast on window pointerup.
    const startedOnCanvas = pointer.down;
    pointer.down = false;
    pointer.dragging = false;
    try { canvas.releasePointerCapture?.(e.pointerId); } catch { /* noop */ }
    if (wasDragging) {
      refreshHover(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!startedOnCanvas) return;
    const id = enabled ? pick(e.clientX, e.clientY) : -1;
    if (id >= 0) {
      // A dwell completion for this same visit already activated the station.
      if (id === lastDwellConfirm && dwell.confirmed) {
        refreshHover(e.clientX, e.clientY);
        return;
      }
      onActivate?.(id);
    }
    refreshHover(e.clientX, e.clientY);
  }

  function onPointerLeave() {
    if (pointer.down) return;
    hovered = -1;
    dwell.setTarget(null);
    onHover?.(-1);
    ringEl?.classList.remove('hovering', 'idle');
    setRingVisible(false);
    canvas.style.cursor = '';
  }

  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const code = e.code;
    // Held turn keys auto-repeat (and the OS repeat rate is far faster than
    // the 180 ms turn throttle); ignore repeat events for the four turn codes.
    if (e.repeat && TURN_CODES.has(code)) return;
    // Escape always reaches the app (modal close / pause), even when a range
    // slider or button has focus.
    if (code === 'Escape') {
      e.preventDefault();
      onKey?.('escape', null, e);
      return;
    }
    if (isFormField(e)) return;
    // Native button/control activation for Space/Enter (keyboard-only play).
    if ((code === 'Space' || code === 'Enter') && isInteractiveControl(e)) return;
    if (!GAME_KEYS.has(code)) return;
    let action = null;
    let payload = null;
    if (/^Digit[1-6]$/.test(code)) {
      action = 'station';
      payload = Number(code.slice(5)) - 1;
      e.preventDefault();
    } else if (code === 'KeyH') { action = 'hint'; e.preventDefault(); }
    else if (code === 'KeyM') { action = 'map'; e.preventDefault(); }
    else if (code === 'KeyC') { action = 'archive'; e.preventDefault(); }
    else if (code === 'KeyL') { action = 'language'; e.preventDefault(); }
    else if (code === 'KeyP') { action = 'pause'; e.preventDefault(); }
    else if (code === 'ArrowLeft' || code === 'KeyA') { action = 'turnLeft'; e.preventDefault(); }
    else if (code === 'ArrowRight' || code === 'KeyD') { action = 'turnRight'; e.preventDefault(); }
    else if (code === 'Space' || code === 'Enter') {
      action = 'confirm';
      payload = hovered;
      e.preventDefault();
    }
    if (action) onKey?.(action, payload, e);
  }

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('keydown', onKeyDown);

  return {
    // Advance the dwell machine; called from the scene frame hook with dt seconds.
    update(dtSeconds) {
      if (!enabled) return;
      const result = dwell.update(Math.min(100, dtSeconds * 1000));
      updateRingProgress(dwell.progress);
      if (result.confirmed && hovered >= 0) {
        lastDwellConfirm = hovered;
        onDwellConfirm?.(hovered);
      }
    },
    setDwellMs(ms) { dwell.setTimings({ dwellMs: ms }); },
    setReducedMotion(v) { reducedMotion = Boolean(v); },
    setEnabled(v) {
      enabled = Boolean(v);
      if (!enabled) { dwell.reset(); setRingVisible(false); }
    },
    get hovered() { return hovered; },
    clearHover() { onPointerLeave(); },
    dispose() {
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}
