import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAINTINGS } from '../web/catalog.mjs';
import {
  createSequenceLogic, markerBox, lightRadius, guidePathPoints,
} from '../web/puzzles/sequence.mjs';

const p2 = PAINTINGS[1]; // Starry Night: spiral S1..S5
const p4 = PAINTINGS[3]; // Pearl: brightness L1..L3

test('p2 order is the GDD spiral S1→S5 with pentatonic notes', () => {
  const logic = createSequenceLogic(p2);
  assert.deepEqual(p2.sequence.map((s) => s.id), ['S1', 'S2', 'S3', 'S4', 'S5']);
  assert.deepEqual(p2.sequence.map((s) => s.note), [261.63, 293.66, 329.63, 392.0, 440.0]);
  assert.equal(logic.nextId, 'S1');
  const pressed = logic.solveOrder();
  assert.deepEqual(pressed, ['S1', 'S2', 'S3', 'S4', 'S5']);
  assert.equal(logic.step, 5);
  assert.equal(logic.progress.total, 5);
});

test('p4 order is the brightness hierarchy L1 pearl → L2 turban → L3 shoulder', () => {
  const logic = createSequenceLogic(p4);
  assert.deepEqual(p4.sequence.map((s) => s.id), ['L1', 'L2', 'L3']);
  // Glow values encode the light hierarchy (brightest first).
  const glows = p4.sequence.map((s) => s.glow);
  assert.ok(glows[0] > glows[1] && glows[1] > glows[2]);
  let r = logic.press('L2'); // wrong first
  assert.equal(r.correct, false);
  assert.equal(r.expected, 'L1');
  assert.equal(logic.step, 0); // progress kept
  r = logic.press('L1'); assert.equal(r.correct, true);
  r = logic.press('L2'); assert.equal(r.correct, true);
  r = logic.press('L3'); assert.equal(r.correct, true);
  assert.equal(r.complete, true);
});

test('wrong presses are soft, logged and never reset progress', () => {
  const logic = createSequenceLogic(p2);
  logic.press('S5');
  logic.press('S3');
  assert.equal(logic.step, 0);
  assert.equal(logic.state.wrong.length, 2);
  assert.equal(logic.hintTarget().id, 'S1');
  logic.press('S1');
  assert.equal(logic.step, 1);
  assert.equal(logic.hintTarget().id, 'S2');
});

test('sequence markers use per-entry radius and aligned boxes', () => {
  for (const p of [p2, p4]) {
    for (const entry of p.sequence) {
      const rm = lightRadius(entry);
      assert.ok(rm > 0);
      const box = markerBox(entry, p);
      const ru = rm / p.art.w;
      assert.ok(Math.abs(Number(box.widthPct) / 100 - ru * 2) < 1.2e-5);
      assert.ok(Number(box.leftPct) >= 0 && Number(box.topPct) >= 0);
    }
  }
});

test('guide path points follow the ordered normalized coordinates', () => {
  const pts = guidePathPoints(p2);
  assert.equal(pts.length, 5);
  assert.ok(Math.abs(pts[0].x - 40) < 1e-9 && Math.abs(pts[0].y - 40) < 1e-9);
  assert.ok(Math.abs(pts[4].x - 90) < 1e-9 && Math.abs(pts[4].y - 14) < 1e-9);
});

test('sequence logic seeds progress from a save', () => {
  const logic = createSequenceLogic(p2, { initialStep: 2, initialLit: ['S1', 'S2'] });
  assert.equal(logic.step, 2);
  assert.deepEqual(logic.state.lit, ['S1', 'S2']);
  assert.equal(logic.nextId, 'S3');
  const pressed = logic.solveOrder();
  assert.deepEqual(pressed, ['S3', 'S4', 'S5']);
  assert.equal(logic.step, 5);
});

// Deferred follow-up for interaction 问题7: web/puzzles/sequence.mjs still
// routes hover through per-marker pointerenter/pointermove (the same
// DOM-order-dependent pattern find.mjs replaced with nearestHitFind). The
// p2/p4 catalog coordinates were audited at the 1280x720 bench scale: every
// pair of sequence light centres is > ~150 CSS px apart while the marker hit
// boxes are 60px, so no two boxes intersect and the dwell-jitter band is not
// reachable today (only p1's p1-m1/p1-m2 pair intersects). If sequence
// coordinates are ever tightened, port the nearest-centre arbitration here
// and turn this skip into a real geometry/DOM test.
test.skip('sequence hover arbitration should pick the nearest overlapping light (deferred, no overlap in current catalog)', () => {
  assert.ok(PAINTINGS[1].sequence.length === 5 && PAINTINGS[3].sequence.length === 3);
});
