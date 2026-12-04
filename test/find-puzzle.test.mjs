import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAINTINGS } from '../web/catalog.mjs';
import {
  createFindLogic, hitTestFind, nearestHitFind, targetRadii, markerBox, createFindView,
} from '../web/puzzles/find.mjs';
import { installMiniDom, MiniEvent } from './helpers/mini-dom.mjs';

// Mini-DOM for the createFindView wiring test below (the geometry tests above
// stay pure and do not touch the DOM).
const mini = installMiniDom({ html: '<div id="find-view-root"></div>', reducedMotion: true });
const miniDoc = mini.doc;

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

test('nearestHitFind arbitrates the p1-m1/p1-m2 overlap band by nearest ellipse centre', () => {
  const m1 = p1.find.find((t) => t.id === 'p1-m1'); // (0.16, 0.60)
  const m2 = p1.find.find((t) => t.id === 'p1-m2'); // (0.30, 0.69)
  assert.ok(m1 && m2);

  // The segment midpoint lies inside BOTH padded ellipses (metric ~0.978).
  // The strict-min scan over catalog order resolves the symmetric band to the
  // geometrically nearer side; with the catalog's real float coordinates the
  // midpoint scan returns p1-m2 (interaction 问题7: DOM order used to decide).
  const midU = (m1.u + m2.u) / 2;
  const midV = (m1.v + m2.v) / 2;
  assert.equal(hitTestFind([m1, m2], midU, midV, p1), m1.id); // first-match hitTest keeps order
  assert.equal(nearestHitFind(p1.find, midU, midV, p1), 'p1-m2');

  // A point on the m1 side of the band must win for p1-m1 regardless of the
  // catalog/DOM order (m1 is earlier in the array and earlier in the DOM).
  const towardM1 = { u: m1.u + (m2.u - m1.u) * 0.4, v: m1.v + (m2.v - m1.v) * 0.4 };
  assert.equal(nearestHitFind(p1.find, towardM1.u, towardM1.v, p1), 'p1-m1');
  // The symmetric m2-side point returns p1-m2.
  const towardM2 = { u: m1.u + (m2.u - m1.u) * 0.6, v: m1.v + (m2.v - m1.v) * 0.6 };
  assert.equal(nearestHitFind(p1.find, towardM2.u, towardM2.v, p1), 'p1-m2');

  // Outside every ellipse (e.g. the open centre of the painting) → null.
  assert.equal(nearestHitFind(p1.find, 0.5, 0.5, p1), null);
  assert.equal(nearestHitFind([m1, m2], 0.95, 0.05, p1), null);

  // Collected targets are filtered out by the view before arbitration: once
  // p1-m2 is caught the midpoint can only lock p1-m1; with both overlapping
  // markers gone the same point returns null (a caught blob never hovers).
  const liveWithoutM2 = p1.find.filter((t) => t.id !== 'p1-m2');
  assert.equal(nearestHitFind(liveWithoutM2, midU, midV, p1), 'p1-m1');
  const liveWithoutBoth = p1.find.filter((t) => t.id !== 'p1-m1' && t.id !== 'p1-m2');
  assert.equal(nearestHitFind(liveWithoutBoth, midU, midV, p1), null);

  // Empty candidate list is a safe null.
  assert.equal(nearestHitFind([], midU, midV, p1), null);
});

test('createFindView routes pointermove through nearestHitFind and clears hover on wrap leave', () => {
  const root = miniDoc.getElementById('find-view-root');
  root.innerHTML = '';
  const view = createFindView({
    root,
    painting: p1,
    t: (key) => key,
    onProgress: () => {},
  });
  // Give the wrap a real aspect-matched rect (p1 art ratio 1.02/1.52 ≈ 0.671).
  const rect = { left: 100, top: 80, right: 400, bottom: 527, width: 300, height: 447, x: 100, y: 80 };
  view.el.getBoundingClientRect = () => rect;
  const layer = view.el.querySelector('.pv-overlay');

  const moveAtSegment = (t) => {
    const m1 = p1.find.find((x) => x.id === 'p1-m1');
    const m2 = p1.find.find((x) => x.id === 'p1-m2');
    const uu = m1.u + (m2.u - m1.u) * t;
    const vv = m1.v + (m2.v - m1.v) * t;
    const clientX = rect.left + uu * rect.width;
    const clientY = rect.top + vv * rect.height;
    layer.dispatchEvent(new MiniEvent('pointermove', { clientX, clientY, bubbles: true }));
    return root.querySelector('.find-marker.hover')?.dataset?.targetId ?? null;
  };

  // 40% along the m1→m2 segment: nearest centre is p1-m1 (DOM order no longer
  // decides); 60%: p1-m2.
  assert.equal(moveAtSegment(0.4), 'p1-m1');
  assert.equal(moveAtSegment(0.6), 'p1-m2');
  // Exactly one marker carries .hover at a time.
  assert.equal(root.querySelectorAll('.find-marker.hover').length, 1);

  // Leaving the surface clears the unified hover state and the dwell target.
  view.el.dispatchEvent(new MiniEvent('pointerleave', { bubbles: false }));
  assert.equal(root.querySelector('.find-marker.hover'), null);

  // A collected marker is excluded from arbitration even under its own centre.
  const root2 = miniDoc.createElement('div');
  const view2 = createFindView({
    root: root2,
    painting: p1,
    t: (key) => key,
    initialFound: ['p1-m2'],
    onProgress: () => {},
  });
  view2.el.getBoundingClientRect = () => rect;
  const layer2 = view2.el.querySelector('.pv-overlay');
  const midU = (p1.find.find((x) => x.id === 'p1-m1').u + p1.find.find((x) => x.id === 'p1-m2').u) / 2;
  const midV = (p1.find.find((x) => x.id === 'p1-m1').v + p1.find.find((x) => x.id === 'p1-m2').v) / 2;
  layer2.dispatchEvent(new MiniEvent('pointermove', {
    clientX: rect.left + midU * rect.width,
    clientY: rect.top + midV * rect.height,
    bubbles: true,
  }));
  assert.equal(root2.querySelector('.find-marker.hover')?.dataset?.targetId, 'p1-m1');
  assert.equal(root2.querySelector('[data-target-id="p1-m2"]').classList.contains('caught'), true);

  view.destroy();
  view2.destroy();
});
