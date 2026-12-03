import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAINTINGS } from '../web/catalog.mjs';
import {
  createFindLogic, hitTestFind, targetRadii, markerBox,
} from '../web/puzzles/find.mjs';

const p1 = PAINTINGS[0]; // Mona Lisa: 5 targets
const p6 = PAINTINGS[5]; // Birth of Venus: 4 targets

test('hitTestFind uses elliptical UV radii from world metres and art size', () => {
  const t = p1.find[0]; // big at (0.68, 0.40), radiusM 0.11, art 1.02 x 1.52
  const { ru, rv } = targetRadii(t, p1);
  assert.ok(Math.abs(ru - 0.11 / 1.02) < 1e-12);
  assert.ok(Math.abs(rv - 0.11 / 1.52) < 1e-12);
  // Exact centre hits.
  assert.equal(hitTestFind(p1.find, t.u, t.v, p1), t.id);
  // Just inside the horizontal radius.
  assert.equal(hitTestFind(p1.find, t.u + ru * 0.9, t.v, p1), t.id);
  // Outside the ellipse (horizontal beyond radius).
  assert.equal(hitTestFind(p1.find, t.u + ru * 1.6, t.v, p1), null);
  // A point in the middle of the painting hits no target.
  assert.equal(hitTestFind(p1.find, 0.5, 0.5, p1), null);
  // Padding makes a near miss count.
  const near = t.u + ru * 1.02;
  assert.equal(hitTestFind(p1.find, near, t.v, p1, 0), null);
  assert.equal(hitTestFind(p1.find, near, t.v, p1, 0.02), t.id);
});

test('markerBox is centred on the target and sized in UV fractions', () => {
  const t = p6.find[0];
  const box = markerBox(t, p6);
  const { ru, rv } = targetRadii(t, p6);
  // Box percentages are rounded to 3 decimals of a percent (~1e-5 UV), so
  // allow that rounding slack.
  assert.ok(Math.abs(Number(box.leftPct) / 100 - (t.u - ru)) < 1.2e-5);
  assert.ok(Math.abs(Number(box.topPct) / 100 - (t.v - rv)) < 1.2e-5);
  assert.ok(Math.abs(Number(box.widthPct) / 100 - ru * 2) < 1.2e-5);
  assert.ok(Math.abs(Number(box.heightPct) / 100 - rv * 2) < 1.2e-5);
});

test('find logic counts click catches in any order and completes', () => {
  const logic = createFindLogic(p1);
  assert.deepEqual(logic.progress, { found: 0, total: 5 });
  const ids = p1.find.map((t) => t.id);
  for (let i = 0; i < ids.length; i++) {
    const out = logic.click(ids[i]);
    assert.equal(out.caught, ids[i]);
    assert.equal(logic.isFound(ids[i]), true);
    if (i < ids.length - 1) assert.equal(out.complete, false);
    else assert.equal(out.complete, true);
  }
  assert.deepEqual(logic.found.sort(), [...ids].sort());
  // Re-catching is a no-op.
  const again = logic.click(ids[0]);
  assert.equal(again.caught, null);
  assert.equal(again.already, true);
  assert.equal(logic.hintTarget(), null);
});

test('find dwell catches after exactly 600ms and confirms once per visit', () => {
  const logic = createFindLogic(p6, { dwellMs: 600 });
  const id = p6.find[0].id;
  logic.hover(id);
  assert.equal(logic.update(599).caught, null);
  assert.ok(logic.dwellProgress > 0.99 && logic.dwellProgress < 1);
  const done = logic.update(1);
  assert.equal(done.caught, id);
  assert.equal(done.confirmed, true);
  // The dwell machine reset after the catch; no duplicate catch.
  assert.equal(logic.update(100).caught, null);
  assert.equal(logic.found.length, 1);
});

test('find dwell decays when the gaze leaves the target', () => {
  const logic = createFindLogic(p1, { dwellMs: 600, leaveDecayMs: 300 });
  logic.hover('p1-m1');
  logic.update(300); // 50%
  assert.ok(logic.dwellProgress > 0.49);
  logic.hover(null);
  logic.update(300); // decays to zero over leaveDecayMs
  assert.equal(logic.dwellProgress, 0);
  assert.equal(logic.update(600).caught, null);
});

test('find logic seeds already-found targets from a save and hints the next', () => {
  const logic = createFindLogic(p1, { initialFound: ['p1-big', 'p1-m1'] });
  assert.deepEqual(logic.found.sort(), ['p1-big', 'p1-m1']);
  assert.equal(logic.hintTarget().id, 'p1-m2');
  // Unknown seeded ids are filtered.
  const logic2 = createFindLogic(p6, { initialFound: ['nope', 'p6-big'] });
  assert.deepEqual(logic2.found, ['p6-big']);
});

test('solveAll catches every remaining target through the real rules', () => {
  const logic = createFindLogic(p6);
  logic.click('p6-p1');
  const caught = logic.solveAll();
  assert.equal(caught.length, 3);
  assert.equal(logic.found.length, 4);
  assert.equal(logic.progress.found, 4);
});
