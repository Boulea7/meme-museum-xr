// 归位拖拽 — Drag painting fragments home (GDD §5.3, designs §4.3/§4.5).
//
// Pure layer: seeded shuffle permutation, drop/snap decision combining the
// grid-cell radius (0.12 m / 0.10 m for 3×3) with the 80 px desktop fallback,
// and lock/completion rules built on puzzle.mjs. Any shuffle is solvable
// because every tile has one fixed home slot and locking is independent.
//
// View layer: DOM tile pieces with Pointer Events drag (mouse/touch/pen),
// a faint original-image ghost board + grid slots, 120 ms snap lerp,
// 400 ms doodle-heal crossfade on lock, wrong-drop stays where released.
import {
  createTilesState, homeSlot, shouldSnap, shouldSnapPx, lockTile, tilesProgress,
} from '../puzzle.mjs';
import { PUZZLE } from '../config.mjs';
import { vandalSize, createVandalCanvas, paintVandal, loadPaintingImage } from '../vandal.mjs';
import { el, createTimerBag } from './view-util.mjs';

// --- Pure logic -------------------------------------------------------------

// Deterministic PRNG so shuffle tests are reproducible.
export function createRng(seed = 1) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher–Yates permutation of [0..n-1]; never returns the identity for n>1
// (a shuffled puzzle must not start already assembled).
export function shufflePermutation(n, rng = Math.random) {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (n > 1 && arr.every((v, i) => v === i)) [arr[0], arr[1]] = [arr[1], arr[0]];
  return arr;
}

export function isPermutation(arr, n) {
  return Array.isArray(arr) && arr.length === n &&
    new Set(arr).size === n && arr.every((v) => Number.isInteger(v) && v >= 0 && v < n);
}

// Cell-unit snap radius derived from the world snap distance and cell size.
export function snapRadiusCells(painting) {
  const { cols, rows } = painting.grid;
  const snapM = cols >= 3 ? PUZZLE.tiles.snapRadiusM3x3 : PUZZLE.tiles.snapRadiusM;
  const cellWM = painting.art.w / cols;
  return snapM / cellWM;
}

export function cellCenterUV(col, row, cols, rows) {
  return { u: (col + 0.5) / cols, v: (row + 0.5) / rows };
}

// Convert a pointer position in board edge units (0..cols, where a slot
// centre is home.col + 0.5) into the home-origin cell convention used by
// shouldSnap/evaluateDrop/placeFree (a piece is one cell wide and its stored
// position is the top-left cell anchor). Without this -0.5 shift the snap
// radius is measured from the slot's top-left corner and the live preview
// never lights at the true slot centre.
export function pointerAnchor(col, row) {
  return { col: col - 0.5, row: row - 0.5 };
}

// Create the tile puzzle state. `trayOrder` is a permutation of tile ids
// (shuffled); locked tiles are restored from a save.
export function createTilePuzzle(painting, { rng = Math.random, seed = null, lockedTiles = [], trayOrder = null } = {}) {
  const { cols, rows } = painting.grid;
  const base = createTilesState({ cols, rows });
  const ids = base.tileIds;
  const order = trayOrder ?? shufflePermutation(ids.length, seed != null ? createRng(seed) : rng).map((cellIdx) => ids[cellIdx]);
  const locked = ids.filter((id) => lockedTiles.includes(id));
  return {
    ...base,
    // Real painting dimensions so evaluateDrop derives the same cell radius
    // as the live snap preview (the core state previously had no artW and
    // fell back to a 1-unit art width).
    artW: painting.art.w,
    artH: painting.art.h,
    trayOrder: order,
    lockedTiles: locked,
    positions: {},
  };
}

// Decide a drop at grid coordinates (col,row floats). `pxDistance` is the
// screen distance to the home slot centre (desktop fallback). Returns the next
// state plus snap/lock info; a snapped tile is locked immediately.
export function evaluateDrop(state, tileId, col, row, { pxDistance = null, snapDesktopPx = PUZZLE.tiles.snapDesktopPx } = {}) {
  const radiusCells = snapRadiusCells({ grid: { cols: state.cols, rows: state.rows }, art: { w: state.artW ?? 1 } });
  const byCell = shouldSnap(tileId, col, row, state, radiusCells);
  const byPx = pxDistance != null && shouldSnapPx(pxDistance, snapDesktopPx);
  if (byCell || byPx) {
    const r = lockTile(state, tileId);
    if (r.locked) {
      return { snapped: true, locked: true, state: r.state, complete: r.complete, home: homeSlot(tileId, state) };
    }
    return { snapped: false, locked: false, state, already: true };
  }
  const positions = { ...(state.positions ?? {}), [tileId]: { col, row } };
  return { snapped: false, locked: false, state: { ...state, positions } };
}

// First unlocked tile's home slot (hint target).
export function hintSlot(state, tileId = null) {
  const id = tileId ?? state.tileIds.find((t) => !state.lockedTiles.includes(t));
  if (!id) return null;
  return { tileId: id, home: homeSlot(id, state) };
}

// Solve helper for tests/QA: lock every tile in home order.
export function solveTiles(state) {
  let s = state;
  for (const id of state.tileIds) {
    if (!s.lockedTiles.includes(id)) {
      const r = lockTile(s, id);
      if (r.locked) s = r.state;
    }
  }
  return s;
}

// --- DOM view ---------------------------------------------------------------

export function createTilesView({
  root, painting, t, audio, getLang = () => 'zh-CN',
  initialLocked = [], reducedMotion = false, haptic,
  onPatch, onProgress, onComplete, onActivity, onStuckHint, say,
} = {}) {
  const { cols, rows } = painting.grid;
  const cellAr = (painting.art.w / cols) / (painting.art.h / rows);
  let state = createTilePuzzle(painting, { lockedTiles: initialLocked, seed: 20261204 });
  const wrongStreak = new Map();
  const timers = createTimerBag();
  let completed = false;
  let completeTimer = null;
  let drag = null;
  // Keyboard carry protocol: { tileId, col, row } where col/row is the
  // top-left cell anchor of the keyboard cursor on the board.
  let kb = null;

  const wrap = el('div', 'pv-tiles pv-surface-view');
  // Define --cell-ar on the view root too: tray pieces are not descendants of
  // .tiles-board, so the board-scoped inline value never reached them and
  // their crops were stretched into square thumbnails.
  wrap.style.setProperty('--cell-ar', String(cellAr));

  const boardWrap = el('div', 'tiles-board-wrap');
  const board = el('div', 'tiles-board', {
    class: 'tiles-board',
    style: `--ar:${painting.art.w / painting.art.h};--cell-ar:${cellAr};--cols:${cols};--rows:${rows};grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr);`,
  });
  const ghost = el('img', 'tiles-ghost', { src: painting.image, alt: '', draggable: 'false' });
  board.appendChild(ghost);
  board.appendChild(el('div', 'tiles-gridlines', { 'aria-hidden': 'true' }));

  const slots = [];
  const slotLayer = el('div', 'tiles-slots');
  for (let i = 0; i < cols * rows; i++) {
    const slot = el('div', 'tile-slot', { 'data-slot': String(i), 'aria-hidden': 'true' });
    slotLayer.appendChild(slot);
    slots.push(slot);
  }
  board.appendChild(slotLayer);
  const pieceLayer = el('div', 'tiles-piece-layer');
  board.appendChild(pieceLayer);
  const sweep = el('div', 'tiles-sweep', { 'aria-hidden': 'true' });
  board.appendChild(sweep);
  boardWrap.appendChild(board);
  wrap.appendChild(boardWrap);

  const trayWrap = el('div', 'tiles-tray-wrap');
  const trayLabel = el('p', 'tiles-tray-label', { text: t('stage.tilesHint') });
  trayWrap.appendChild(trayLabel);
  const tray = el('div', 'tiles-tray');
  trayWrap.appendChild(tray);
  wrap.appendChild(trayWrap);
  root.appendChild(wrap);

  // Keyboard cursor (arrow-moved cell target) for keyboard-only play.
  const kbCursor = el('div', 'tiles-kb-cursor', { 'aria-hidden': 'true' });
  kbCursor.hidden = true;
  board.appendChild(kbCursor);

  // Build vandal + original full-image data URLs for crop backgrounds.
  const vandalCanvas = createVandalCanvas(painting, null, { lang: getLang() });
  let vandalUrl = vandalCanvas.toDataURL('image/jpeg', 0.9);
  const origCanvas = document.createElement('canvas');
  const vs = vandalSize(painting);
  origCanvas.width = vs.w; origCanvas.height = vs.h;
  let origUrl = painting.image; // <img>-style URL works as CSS background too
  loadPaintingImage(painting).then((img) => {
    const c = origCanvas.getContext('2d');
    c.drawImage(img, 0, 0, vs.w, vs.h);
    origUrl = origCanvas.toDataURL('image/jpeg', 0.92);
    paintVandal(vandalCanvas.getContext('2d'), vs.w, vs.h, painting, img, { lang: getLang() });
    vandalUrl = vandalCanvas.toDataURL('image/jpeg', 0.9);
    for (const [id, piece] of pieceEls) applyPieceImages(piece, id);
  }).catch(() => {});

  const pieceEls = new Map();

  function cropPosition(col, row) {
    const px = cols > 1 ? (col / (cols - 1)) * 100 : 0;
    const py = rows > 1 ? (row / (rows - 1)) * 100 : 0;
    return { position: `${px}% ${py}%`, size: `${cols * 100}% ${rows * 100}%` };
  }

  function applyPieceImages(piece, tileId) {
    const home = homeSlot(tileId, state);
    const { position, size } = cropPosition(home.col, home.row);
    const v = piece.querySelector('.tile-img-vandal');
    const o = piece.querySelector('.tile-img-orig');
    if (v) { v.style.backgroundImage = `url("${vandalUrl}")`; v.style.backgroundPosition = position; v.style.backgroundSize = size; }
    if (o) { o.style.backgroundImage = `url("${origUrl}")`; o.style.backgroundPosition = position; o.style.backgroundSize = size; }
  }

  function pieceAriaLabel(tileId) {
    const n = Number(String(tileId).replace(/^t/, '')) + 1;
    return t('aria.tilePiece', { n });
  }

  function buildPiece(tileId) {
    const piece = el('div', 'tile-piece', {
      'data-tile-id': tileId,
      role: 'button',
      tabindex: '0',
      'aria-label': pieceAriaLabel(tileId),
    });
    piece.appendChild(el('span', 'tile-img tile-img-vandal', { 'aria-hidden': 'true' }));
    piece.appendChild(el('span', 'tile-img tile-img-orig', { 'aria-hidden': 'true' }));
    applyPieceImages(piece, tileId);
    piece.addEventListener('pointerdown', (e) => beginDrag(e, tileId, piece));
    piece.addEventListener('keydown', (e) => {
      if (state.lockedTiles.includes(tileId) || completed) return;
      if (e.key === 'Enter' || e.key === ' ') {
        // Keyboard pick-up / drop protocol (the global key handler lets
        // role=button controls handle Space/Enter natively; stop propagation
        // so the game router never treats this as a gallery confirm).
        e.preventDefault();
        e.stopPropagation();
        if (kb?.tileId === tileId) dropKeyboard();
        else pickKeyboard(tileId);
      } else if (kb?.tileId === tileId && e.key.startsWith('Arrow')) {
        e.preventDefault();
        e.stopPropagation();
        moveKeyboardCursor(e.key);
      } else if (e.key === 'Escape' && kb?.tileId === tileId) {
        e.preventDefault();
        e.stopPropagation();
        cancelKeyboard();
      }
    });
    piece.addEventListener('blur', () => { if (kb?.tileId === tileId) cancelKeyboard(); });
    pieceEls.set(tileId, piece);
    return piece;
  }

  // Lay out tray pieces in shuffled order; locked tiles go straight to board.
  function renderAll() {
    tray.innerHTML = '';
    pieceLayer.innerHTML = '';
    for (const id of state.trayOrder) {
      const piece = pieceEls.get(id) ?? buildPiece(id);
      piece.classList.remove('on-board', 'locked', 'dragging-source');
      piece.style.left = piece.style.top = piece.style.width = piece.style.height = '';
      if (state.lockedTiles.includes(id)) {
        placeLocked(piece, id, true);
      } else if (state.positions[id]) {
        placeFree(piece, id, state.positions[id]);
      } else {
        piece.classList.add('in-tray');
        tray.appendChild(piece);
      }
    }
    updateCounter();
  }

  function placeLocked(piece, tileId, instant = false) {
    const home = homeSlot(tileId, state);
    piece.classList.remove('in-tray', 'on-board');
    piece.classList.add('locked');
    if (instant) piece.classList.add('healed');
    else requestAnimationFrame(() => piece.classList.add('healed'));
    piece.style.left = `${(home.col / cols) * 100}%`;
    piece.style.top = `${(home.row / rows) * 100}%`;
    piece.style.width = `${100 / cols}%`;
    piece.style.height = `${100 / rows}%`;
    piece.tabIndex = -1;
    piece.setAttribute('aria-disabled', 'true');
    pieceLayer.appendChild(piece);
  }

  function placeFree(piece, tileId, pos) {
    piece.classList.remove('in-tray', 'locked', 'healed');
    piece.classList.add('on-board');
    piece.style.left = `${(pos.col / cols) * 100}%`;
    piece.style.top = `${(pos.row / rows) * 100}%`;
    piece.style.width = `${100 / cols}%`;
    piece.style.height = `${100 / rows}%`;
    pieceLayer.appendChild(piece);
  }

  function updateCounter() {
    const p = tilesProgress(state);
    onProgress?.({
      text: t('hud.tilesProgress', { locked: p.locked, total: p.total }),
      locked: p.locked, total: p.total,
    });
  }

  function boardCellFromPoint(clientX, clientY) {
    const rect = board.getBoundingClientRect();
    const col = ((clientX - rect.left) / rect.width) * cols;
    const row = ((clientY - rect.top) / rect.height) * rows;
    return { col, row, rect };
  }

  function homeCenterPx(tileId, rect) {
    const home = homeSlot(tileId, state);
    return {
      x: rect.left + ((home.col + 0.5) / cols) * rect.width,
      y: rect.top + ((home.row + 0.5) / rows) * rect.height,
    };
  }

  function beginDrag(e, tileId, piece) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (state.lockedTiles.includes(tileId) || completed) return;
    e.preventDefault();
    onActivity?.();
    const rect = board.getBoundingClientRect();
    const cellW = rect.width / cols, cellH = rect.height / rows;
    drag = {
      tileId, piece, pointerId: e.pointerId,
      startX: e.clientX, startY: e.clientY,
      x: e.clientX, y: e.clientY,
      moved: false, ghost: null, cellW, cellH,
    };
    piece.classList.add('dragging-source');
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp, { once: true });
    window.addEventListener('pointercancel', onDragCancel, { once: true });
  }

  function ensureGhost() {
    if (drag.ghost) return;
    const ghost = el('div', 'tile-piece tile-drag-ghost');
    const src = pieceEls.get(drag.tileId);
    const v = src?.querySelector('.tile-img-vandal');
    const o = src?.querySelector('.tile-img-orig');
    ghost.appendChild(el('span', 'tile-img tile-img-vandal', { 'aria-hidden': 'true' }));
    ghost.appendChild(el('span', 'tile-img tile-img-orig', { 'aria-hidden': 'true' }));
    const gv = ghost.querySelector('.tile-img-vandal');
    const go = ghost.querySelector('.tile-img-orig');
    if (v) gv.style.cssText = v.style.cssText;
    if (o) go.style.cssText = o.style.cssText;
    ghost.style.width = `${drag.cellW}px`;
    ghost.style.height = `${drag.cellH}px`;
    document.body.appendChild(ghost);
    drag.ghost = ghost;
  }

  function onDragMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
      drag.moved = true;
      ensureGhost();
    }
    if (!drag.moved || !drag.ghost) return;
    drag.ghost.style.left = `${e.clientX - drag.cellW / 2}px`;
    drag.ghost.style.top = `${e.clientY - drag.cellH / 2}px`;
    // Live snap preview on the home slot. boardCellFromPoint is in edge
    // units (slot centre = home.col + 0.5); convert to the home-origin
    // convention expected by shouldSnap so the highlight matches the drop.
    const { col, row } = boardCellFromPoint(e.clientX, e.clientY);
    const anchor = pointerAnchor(col, row);
    const near = shouldSnap(drag.tileId, anchor.col, anchor.row, state, snapRadiusCells(painting));
    const home = homeSlot(drag.tileId, state);
    slots[home.row * cols + home.col]?.classList.toggle('snap-ready', near);
    drag.ghost.classList.toggle('can-snap', near);
  }

  function endDragCleanup() {
    window.removeEventListener('pointermove', onDragMove);
    slots.forEach((s) => s.classList.remove('snap-ready'));
    if (drag?.ghost) drag.ghost.remove();
    drag?.piece.classList.remove('dragging-source');
    drag = null;
  }

  function onDragCancel() { endDragCleanup(); }

  function onDragUp(e) {
    if (!drag) return;
    const d = drag;
    window.removeEventListener('pointermove', onDragMove);
    if (!d.moved) { endDragCleanup(); return; }
    const { col, row, rect } = boardCellFromPoint(e.clientX, e.clientY);
    const homeC = homeCenterPx(d.tileId, rect);
    const pxDist = Math.hypot(e.clientX - homeC.x, e.clientY - homeC.y);
    // Home-origin cell anchor (pointer centred on the dragged piece).
    const anchor = pointerAnchor(col, row);
    const result = evaluateDrop(state, d.tileId, anchor.col, anchor.row, { pxDistance: pxDist });
    slots.forEach((s) => s.classList.remove('snap-ready'));
    if (result.snapped) {
      state = result.state;
      const home = result.home;
      // Animate the ghost into the slot, then commit the locked piece.
      if (d.ghost) {
        const slotRect = slots[home.row * cols + home.col].getBoundingClientRect();
        d.ghost.classList.add('snap-anim');
        d.ghost.style.left = `${slotRect.left}px`;
        d.ghost.style.top = `${slotRect.top}px`;
        d.ghost.style.width = `${slotRect.width}px`;
        d.ghost.style.height = `${slotRect.height}px`;
      }
      audio?.blip?.({ from: 540, to: 780, dur: 0.1, gain: 0.09, type: 'sine' });
      audio?.playSample?.('ui-tick', { volume: 0.5 });
      haptic?.(20);
      wrongStreak.set(d.tileId, 0);
      onActivity?.();
      onPatch?.({ lockedTiles: [...state.lockedTiles] });
      updateCounter();
      timers.later(() => {
        d.ghost?.remove();
        const piece = pieceEls.get(d.tileId);
        if (piece) placeLocked(piece, d.tileId);
        drag = null;
        if (result.complete && !completed) {
          completed = true;
          timers.cancel(completeTimer);
          completeTimer = timers.later(() => onComplete?.(view), reducedMotion ? 150 : PUZZLE.tiles.snapAnimMs + 420);
        }
      }, PUZZLE.tiles.snapAnimMs + 30);
    } else {
      // Centre the free piece on the pointer and keep its stored anchor in
      // the same top-left cell convention used by placeFree/renderAll.
      const clampedCol = Math.max(0, Math.min(cols - 1, anchor.col));
      const clampedRow = Math.max(0, Math.min(rows - 1, anchor.row));
      state = {
        ...result.state,
        positions: { ...(result.state.positions ?? {}), [d.tileId]: { col: clampedCol, row: clampedRow } },
      };
      const piece = pieceEls.get(d.tileId);
      if (piece) placeFree(piece, d.tileId, { col: clampedCol, row: clampedRow });
      d.ghost?.remove();
      drag = null;
      say?.(t('blob.oops.tiles'), 2600);
      const streak = (wrongStreak.get(d.tileId) ?? 0) + 1;
      wrongStreak.set(d.tileId, streak);
      if (streak >= 3) {
        wrongStreak.set(d.tileId, 0);
        hintNext({ tileId: d.tileId, strong: true });
        onStuckHint?.(d.tileId);
      }
    }
  }

  // --- Keyboard move protocol ------------------------------------------------
  function positionKbCursor() {
    if (!kb) return;
    kbCursor.style.left = `${(kb.col / cols) * 100}%`;
    kbCursor.style.top = `${(kb.row / rows) * 100}%`;
    kbCursor.style.width = `${100 / cols}%`;
    kbCursor.style.height = `${100 / rows}%`;
  }

  function updateKbPreview() {
    if (!kb) return;
    const near = shouldSnap(kb.tileId, kb.col, kb.row, state, snapRadiusCells(painting));
    const home = homeSlot(kb.tileId, state);
    slots[home.row * cols + home.col]?.classList.toggle('snap-ready', near);
    kbCursor.classList.toggle('can-snap', near);
  }

  function clearKbCursor() {
    kbCursor.hidden = true;
    kbCursor.classList.remove('can-snap');
    slots.forEach((s) => s.classList.remove('snap-ready'));
  }

  function pickKeyboard(tileId) {
    const piece = pieceEls.get(tileId);
    if (!piece || state.lockedTiles.includes(tileId) || completed) return;
    const pos = state.positions?.[tileId];
    const col = pos ? Math.max(0, Math.min(cols - 1, Math.round(pos.col))) : Math.floor(cols / 2);
    const row = pos ? Math.max(0, Math.min(rows - 1, Math.round(pos.row))) : Math.floor(rows / 2);
    kb = { tileId, col, row };
    kbCursor.hidden = false;
    positionKbCursor();
    updateKbPreview();
    piece.classList.add('kb-carrying');
    onActivity?.();
  }

  function moveKeyboardCursor(key) {
    if (!kb) return;
    if (key === 'ArrowLeft') kb.col = Math.max(0, kb.col - 1);
    else if (key === 'ArrowRight') kb.col = Math.min(cols - 1, kb.col + 1);
    else if (key === 'ArrowUp') kb.row = Math.max(0, kb.row - 1);
    else if (key === 'ArrowDown') kb.row = Math.min(rows - 1, kb.row + 1);
    positionKbCursor();
    updateKbPreview();
  }

  function cancelKeyboard() {
    if (!kb) return;
    pieceEls.get(kb.tileId)?.classList.remove('kb-carrying');
    kb = null;
    clearKbCursor();
  }

  function dropKeyboard() {
    if (!kb) return;
    const { tileId, col, row } = kb;
    const piece = pieceEls.get(tileId);
    const result = evaluateDrop(state, tileId, col, row, {});
    piece?.classList.remove('kb-carrying');
    kb = null;
    clearKbCursor();
    if (result.snapped) {
      state = result.state;
      audio?.blip?.({ from: 540, to: 780, dur: 0.1, gain: 0.09, type: 'sine' });
      audio?.playSample?.('ui-tick', { volume: 0.5 });
      haptic?.(20);
      wrongStreak.set(tileId, 0);
      onActivity?.();
      onPatch?.({ lockedTiles: [...state.lockedTiles] });
      updateCounter();
      placeLocked(piece, tileId);
      if (result.complete && !completed) {
        completed = true;
        timers.cancel(completeTimer);
        completeTimer = timers.later(() => onComplete?.(view), reducedMotion ? 150 : PUZZLE.tiles.snapAnimMs + 420);
      }
    } else {
      state = {
        ...result.state,
        positions: { ...(result.state.positions ?? {}), [tileId]: { col, row } },
      };
      placeFree(piece, tileId, { col, row });
      say?.(t('blob.oops.tiles'), 2600);
      const streak = (wrongStreak.get(tileId) ?? 0) + 1;
      wrongStreak.set(tileId, streak);
      if (streak >= 3) {
        wrongStreak.set(tileId, 0);
        hintNext({ tileId, strong: true });
        onStuckHint?.(tileId);
      }
    }
  }

  function hintNext({ tileId = null, level = 1, strong = false } = {}) {
    const target = hintSlot(state, tileId);
    if (!target) return null;
    const slot = slots[target.home.row * cols + target.home.col];
    if (slot) {
      slot.classList.remove('hint-flash', 'hint-strong');
      void slot.offsetWidth;
      slot.classList.add('hint-flash');
      if (strong || level >= 2) slot.classList.add('hint-strong');
      timers.later(() => slot.classList.remove('hint-flash', 'hint-strong'), 1500);
    }
    const piece = pieceEls.get(target.tileId);
    if (piece) {
      piece.classList.add('piece-hint');
      timers.later(() => piece.classList.remove('piece-hint'), 1500);
    }
    return { tileId: target.tileId, col: target.home.col, row: target.home.row };
  }

  function fitBoard() {
    const wrapRect = boardWrap.getBoundingClientRect();
    const ar = painting.art.w / painting.art.h;
    let w = wrapRect.width;
    let h = w / ar;
    if (h > wrapRect.height) { h = wrapRect.height; w = h * ar; }
    board.style.width = `${Math.max(120, Math.floor(w))}px`;
    board.style.height = `${Math.max(120, Math.floor(h))}px`;
  }
  const ro = new ResizeObserver(fitBoard);
  ro.observe(boardWrap);
  requestAnimationFrame(fitBoard);

  const view = {
    el: wrap,
    kind: 'tiles',
    update() { /* drag is event-driven; CSS handles idle motion */ },
    hintNext,
    setLang() {
      // Crop art is language-neutral, but the instruction line and piece
      // assistive labels are not.
      trayLabel.textContent = t('stage.tilesHint');
      for (const [id, piece] of pieceEls) piece.setAttribute('aria-label', pieceAriaLabel(id));
    },
    getProgress: () => tilesProgress(state),
    getPatch: () => ({ lockedTiles: [...state.lockedTiles] }),
    onRestoreStart() { board.classList.add('restoring'); },
    solveAll() {
      state = solveTiles(state);
      renderAll();
      completed = true;
      timers.later(() => onComplete?.(view), 200);
      return [...state.lockedTiles];
    },
    destroy() {
      timers.clearAll();
      ro.disconnect();
      window.removeEventListener('pointermove', onDragMove);
      wrap.remove();
    },
  };

  renderAll();
  return view;
}
