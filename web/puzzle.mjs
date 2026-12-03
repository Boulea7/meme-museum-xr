// Pure puzzle cores for the three restoration types (GDD §5.2–5.4).
// Framework-agnostic state machines; the 3D/DOM layers in later milestones
// render these states and route pointer actions into them. No DOM.

// ---------------------------------------------------------------------------
// 1) 找黄团 — hidden blob collection
// ---------------------------------------------------------------------------

export function createFindState(targetIds = [], { found = [], guidedShown = [] } = {}) {
  return {
    kind: 'find',
    targetIds: [...targetIds],
    found: found.filter((id) => targetIds.includes(id)),
    guidedShown: guidedShown.filter((id) => targetIds.includes(id)),
  };
}

// Collect a target. Returns a new state plus { collected, already }.
// Unknown ids and already-found ids are no-ops (no penalty, no error).
export function collectFind(state, targetId) {
  if (!state || state.kind !== 'find') return { state, collected: false, already: false };
  if (!state.targetIds.includes(targetId)) return { state, collected: false, already: false };
  if (state.found.includes(targetId)) return { state, collected: false, already: true };
  const next = { ...state, found: [...state.found, targetId] };
  return { state: next, collected: true, already: false, complete: next.found.length === state.targetIds.length };
}

export function markGuidedShown(state, targetId) {
  if (!state || state.guidedShown.includes(targetId)) return state;
  return { ...state, guidedShown: [...state.guidedShown, targetId] };
}

export function findProgress(state) {
  return { found: state?.found?.length ?? 0, total: state?.targetIds?.length ?? 0 };
}

// ---------------------------------------------------------------------------
// 2) 顺序点亮 — ordered light sequence (errors never reset progress)
// ---------------------------------------------------------------------------

export function createSequenceState(orderIds = [], { step = 0, lit = [], wrong = [] } = {}) {
  const safeLit = lit.filter((id) => orderIds.includes(id));
  const safeStep = Number.isInteger(step) ? Math.max(0, Math.min(orderIds.length, step)) : safeLit.length;
  return { kind: 'sequence', order: [...orderIds], step: safeStep, lit: [...safeLit], wrong: [...wrong] };
}

// Press a light id. Correct next id advances; any other id is a soft error
// recorded in `wrong` (the layer plays the amber shake + oops sound).
export function pressSequence(state, id) {
  if (!state || state.kind !== 'sequence') return { state, correct: false, complete: false };
  const expected = state.order[state.step];
  if (id === expected) {
    const step = state.step + 1;
    const next = { ...state, step, lit: [...state.lit, id] };
    return { state: next, correct: true, complete: step >= state.order.length, step };
  }
  return { state: { ...state, wrong: [...state.wrong, id] }, correct: false, complete: false, expected };
}

export function sequenceProgress(state) {
  return { step: state?.step ?? 0, total: state?.order?.length ?? 0 };
}

// ---------------------------------------------------------------------------
// 3) 归位拖拽 — tile grid + snap decision
// ---------------------------------------------------------------------------

export function createTilesState({ cols = 2, rows = 3, tileIds = null } = {}) {
  const ids = tileIds ?? Array.from({ length: cols * rows }, (_, i) => `t${i}`);
  return {
    kind: 'tiles',
    cols,
    rows,
    tileIds: [...ids],
    lockedTiles: [],
    // Current free positions of unlocked tiles in grid-cell coordinates
    // (floats); the rendering layer maps these to the drag plane.
    placements: Object.fromEntries(ids.map((id, i) => [id, { col: i % cols, row: Math.floor(i / cols) }])),
  };
}

// Grid cell (col,row) of a tile's home slot. Tile ids are laid out row-major
// by default; the puzzle layer may shuffle `placements` while homes stay fixed.
export function homeSlot(tileId, state) {
  const idx = state.tileIds.indexOf(tileId);
  if (idx < 0) return null;
  return { col: idx % state.cols, row: Math.floor(idx / state.cols) };
}

// Pure snap decision: a tile at grid coordinates (col,row) snaps when its
// centre is within `radiusCells` of its home (radius expressed in grid cells;
// the scene converts 0.12m / 80px into the same normalized metric).
export function shouldSnap(tileId, col, row, state, radiusCells = 0.42) {
  const home = homeSlot(tileId, state);
  if (!home) return false;
  const dx = col - home.col;
  const dy = row - home.row;
  return Math.hypot(dx, dy) <= radiusCells;
}

// Desktop screen-space fallback: pointer distance in px to the slot centre.
export function shouldSnapPx(distancePx, snapDesktopPx = 80) {
  return Number.isFinite(distancePx) && distancePx <= snapDesktopPx;
}

export function lockTile(state, tileId) {
  if (!state || state.kind !== 'tiles') return { state, locked: false };
  if (!state.tileIds.includes(tileId) || state.lockedTiles.includes(tileId)) {
    return { state, locked: false, already: true };
  }
  const next = { ...state, lockedTiles: [...state.lockedTiles, tileId] };
  return { state: next, locked: true, complete: next.lockedTiles.length === state.tileIds.length };
}

export function tilesProgress(state) {
  return { locked: state?.lockedTiles?.length ?? 0, total: state?.tileIds?.length ?? 0 };
}
