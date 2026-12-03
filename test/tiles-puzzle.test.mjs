import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAINTINGS } from '../web/catalog.mjs';
import {
  createRng, shufflePermutation, isPermutation, createTilePuzzle,
  evaluateDrop, snapRadiusCells, hintSlot, solveTiles, cellCenterUV,
} from '../web/puzzles/tiles.mjs';
import { homeSlot } from '../web/puzzle.mjs';

const p3 = PAINTINGS[2]; // 2x3 = 6 (The Scream)
const p5 = PAINTINGS[4]; // 3x3 = 9 (Great Wave)

test('shufflePermutation returns a valid permutation and never identity', () => {
  for (const n of [2, 6, 9]) {
    for (let seed = 1; seed <= 20; seed++) {
      const perm = shufflePermutation(n, createRng(seed));
      assert.ok(isPermutation(perm, n), `seed ${seed} n ${n}`);
      if (n > 1) assert.ok(!perm.every((v, i) => v === i), 'shuffle must not be identity');
    }
  }
});

test('seeded shuffles are deterministic', () => {
  const a = shufflePermutation(9, createRng(7));
  const b = shufflePermutation(9, createRng(7));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, shufflePermutation(9, createRng(8)));
});

test('createTilePuzzle builds a shuffled tray order covering every tile', () => {
  const s3 = createTilePuzzle(p3, { seed: 11 });
  assert.equal(s3.tileIds.length, 6);
  assert.equal(s3.trayOrder.length, 6);
  assert.deepEqual([...s3.trayOrder].sort(), [...s3.tileIds].sort());
  assert.equal(s3.lockedTiles.length, 0);
  const s5 = createTilePuzzle(p5, { seed: 22, lockedTiles: ['t4'] });
  assert.equal(s5.trayOrder.length, 9);
  assert.deepEqual(s5.lockedTiles, ['t4']);
});

test('snap radius in cells matches the world snap distance and grid size', () => {
  const r3 = snapRadiusCells(p3); // 0.12m / (1.19/2) m per cell
  assert.ok(Math.abs(r3 - 0.12 / (p3.art.w / 2)) < 1e-12);
  const r5 = snapRadiusCells(p5); // 3x3 uses the tighter 0.10m
  assert.ok(Math.abs(r5 - 0.10 / (p5.art.w / 3)) < 1e-12);
  assert.ok(r5 < r3);
});

test('dropping a tile on its home cell snaps, locks and completes', () => {
  let s = createTilePuzzle(p3, { seed: 3 });
  const id = s.trayOrder[0];
  const home = homeSlot(id, s);
  const center = cellCenterUV(home.col, home.row, s.cols, s.rows);
  // Convert UV centre to grid coordinates (col/row floats are cell units).
  const res = evaluateDrop(s, id, home.col + 0.05, home.row + 0.05);
  assert.equal(res.snapped, true);
  assert.equal(res.locked, true);
  s = res.state;
  assert.ok(s.lockedTiles.includes(id));
  void center;
});

test('a far drop does not lock and records the free position', () => {
  const s = createTilePuzzle(p5, { seed: 5 });
  const id = 't0'; // home (0,0)
  const res = evaluateDrop(s, id, 2.4, 2.4);
  assert.equal(res.snapped, false);
  assert.equal(res.locked, false);
  assert.deepEqual(res.state.positions[id], { col: 2.4, row: 2.4 });
  assert.equal(res.state.lockedTiles.length, 0);
});

test('desktop px fallback snaps within 80px of the slot centre', () => {
  const s = createTilePuzzle(p3, { seed: 1 });
  const id = 't1';
  const farCell = evaluateDrop(s, id, 0.9, 0.9, { pxDistance: 70 });
  assert.equal(farCell.snapped, true);
  const tooFar = evaluateDrop(s, 't2', 5, 5, { pxDistance: 120 });
  assert.equal(tooFar.snapped, false);
});

test('a shuffled puzzle is solvable by dropping every tile at its home', () => {
  for (const painting of [p3, p5]) {
    let s = createTilePuzzle(painting, { seed: 99 });
    // Play tiles in the shuffled tray order, each to its own home slot.
    for (const id of s.trayOrder) {
      if (s.lockedTiles.includes(id)) continue;
      const home = homeSlot(id, s);
      const res = evaluateDrop(s, id, home.col, home.row);
      assert.equal(res.snapped, true, `${painting.id} ${id} should snap home`);
      s = res.state;
    }
    assert.equal(s.lockedTiles.length, painting.targets);
    const done = solveTiles(s);
    assert.equal(done.lockedTiles.length, painting.targets);
    assert.equal(hintSlot(done), null);
  }
});

test('hintSlot points at an unlocked tile home and respects an explicit id', () => {
  let s = createTilePuzzle(p3, { seed: 2 });
  const h = hintSlot(s);
  assert.ok(s.tileIds.includes(h.tileId));
  const home = homeSlot(h.tileId, s);
  assert.deepEqual(h.home, home);
  const explicit = hintSlot(s, 't5');
  assert.equal(explicit.tileId, 't5');
  assert.deepEqual(explicit.home, { col: 1, row: 2 });
});

test('locking is idempotent and unknown tiles are rejected', () => {
  const s = createTilePuzzle(p3);
  const r1 = evaluateDrop(s, 't0', 0, 0);
  assert.equal(r1.snapped, true);
  const r2 = evaluateDrop(r1.state, 't0', 0, 0);
  assert.equal(r2.snapped, false); // already locked
  const bad = evaluateDrop(s, 'nope', 0, 0);
  assert.equal(bad.snapped, false);
});
