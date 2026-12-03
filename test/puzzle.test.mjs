import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFindState, collectFind, markGuidedShown, findProgress,
  createSequenceState, pressSequence, sequenceProgress,
  createTilesState, homeSlot, shouldSnap, shouldSnapPx, lockTile, tilesProgress,
} from '../web/puzzle.mjs';

// --- Find blobs -------------------------------------------------------------
test('find: collects targets in any order and reports completion', () => {
  let s = createFindState(['a', 'b', 'c']);
  assert.deepEqual(findProgress(s), { found: 0, total: 3 });
  let r = collectFind(s, 'b');
  assert.equal(r.collected, true);
  assert.equal(r.complete, false);
  s = r.state;
  r = collectFind(s, 'b');
  assert.equal(r.already, true);
  r = collectFind(s, 'zzz');
  assert.equal(r.collected, false);
  r = collectFind(s, 'a'); s = r.state;
  r = collectFind(s, 'c'); s = r.state;
  assert.equal(r.complete, true);
  assert.deepEqual(s.found, ['b', 'a', 'c']);
  assert.deepEqual(findProgress(s), { found: 3, total: 3 });
});

test('find: guided markers are recorded once', () => {
  let s = createFindState(['a']);
  s = markGuidedShown(s, 'a');
  s = markGuidedShown(s, 'a');
  assert.deepEqual(s.guidedShown, ['a']);
});

// --- Sequence ---------------------------------------------------------------
test('sequence: correct order advances; wrong press is soft and keeps progress', () => {
  let s = createSequenceState(['S1', 'S2', 'S3']);
  let r = pressSequence(s, 'S2'); // wrong first
  assert.equal(r.correct, false);
  assert.equal(r.expected, 'S1');
  assert.equal(s.step, 0); // state untouched (returns new state with wrong log)
  s = r.state;
  assert.deepEqual(s.wrong, ['S2']);
  r = pressSequence(s, 'S1');
  assert.equal(r.correct, true);
  s = r.state;
  assert.equal(s.step, 1);
  r = pressSequence(s, 'S1'); // already-lit id is wrong now
  assert.equal(r.correct, false);
  s = r.state;
  r = pressSequence(s, 'S2'); s = r.state;
  r = pressSequence(s, 'S3'); s = r.state;
  assert.equal(r.complete, true);
  assert.deepEqual(s.lit, ['S1', 'S2', 'S3']);
  assert.deepEqual(sequenceProgress(s), { step: 3, total: 3 });
});

// --- Tiles ------------------------------------------------------------------
test('tiles: grid homes are row-major and snap decision uses radius', () => {
  const s = createTilesState({ cols: 2, rows: 3 });
  assert.equal(s.tileIds.length, 6);
  assert.deepEqual(homeSlot('t0', s), { col: 0, row: 0 });
  assert.deepEqual(homeSlot('t3', s), { col: 1, row: 1 });
  assert.deepEqual(homeSlot('t5', s), { col: 1, row: 2 });
  // t0 home (0,0): close enough.
  assert.equal(shouldSnap('t0', 0.3, 0.2, s, 0.42), true);
  assert.equal(shouldSnap('t0', 0.9, 0.2, s, 0.42), false);
  // Desktop px fallback.
  assert.equal(shouldSnapPx(79, 80), true);
  assert.equal(shouldSnapPx(81, 80), false);
});

test('tiles: locking all tiles completes the puzzle and is idempotent', () => {
  let s = createTilesState({ cols: 3, rows: 3 });
  for (const id of s.tileIds) {
    const r = lockTile(s, id);
    assert.equal(r.locked, true);
    s = r.state;
  }
  assert.equal(tilesProgress(s).locked, 9);
  const again = lockTile(s, 't0');
  assert.equal(again.already, true);
  assert.equal(again.locked, false);
  assert.equal(lockTile(s, 'nope').locked, false);
});

test('tiles: default placements fill every cell once', () => {
  const s = createTilesState({ cols: 2, rows: 3 });
  const cells = Object.values(s.placements).map((p) => `${p.col},${p.row}`).sort();
  assert.deepEqual(cells, ['0,0', '0,1', '0,2', '1,0', '1,1', '1,2']);
});
