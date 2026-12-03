import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAINTINGS } from '../web/catalog.mjs';
import {
  VANDAL_EDITS, VANDAL_TREATMENT, vandalSize, paintVandal, drawBlob2D,
  drawStarBlob, drawSweepBand, coverRect,
} from '../web/vandal.mjs';

// Minimal recording 2D context: every canvas call is a no-op that records the
// method name; gradients return a stub with addColorStop.
function mockCtx() {
  const calls = [];
  const grad = { addColorStop() {} };
  const ctx = {
    calls,
    globalAlpha: 1,
    filter: 'none',
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    font: '', textAlign: '', textBaseline: '',
    createLinearGradient() { calls.push('createLinearGradient'); return grad; },
    createRadialGradient() { calls.push('createRadialGradient'); return grad; },
    save() { calls.push('save'); },
    restore() { calls.push('restore'); },
    translate() { calls.push('translate'); },
    rotate() { calls.push('rotate'); },
    scale() { calls.push('scale'); },
    beginPath() { calls.push('beginPath'); },
    closePath() { calls.push('closePath'); },
    moveTo() { calls.push('moveTo'); },
    lineTo() { calls.push('lineTo'); },
    quadraticCurveTo() { calls.push('quadraticCurveTo'); },
    bezierCurveTo() { calls.push('bezierCurveTo'); },
    arc() { calls.push('arc'); },
    ellipse() { calls.push('ellipse'); },
    rect() { calls.push('rect'); },
    roundRect() { calls.push('roundRect'); },
    fill() { calls.push('fill'); },
    stroke() { calls.push('stroke'); },
    fillRect() { calls.push('fillRect'); },
    clearRect() { calls.push('clearRect'); },
    fillText() { calls.push('fillText'); },
    drawImage() { calls.push('drawImage'); },
    clip() { calls.push('clip'); },
  };
  return ctx;
}

const mockImage = { naturalWidth: 1000, naturalHeight: 1500, width: 1000, height: 1500 };

test('vandal sizes keep the catalog art aspect and cap the long edge', () => {
  for (const p of PAINTINGS) {
    const s = vandalSize(p, 1280);
    assert.equal(Math.max(s.w, s.h), 1280);
    assert.ok(Math.abs(s.w / s.h - p.art.w / p.art.h) < 0.01);
  }
  const wide = vandalSize(PAINTINGS[4], 1280); // great wave landscape
  assert.equal(wide.w, 1280);
  const tall = vandalSize(PAINTINGS[0], 1280); // mona lisa portrait
  assert.equal(tall.h, 1280);
});

test('every painting has a vandal edit script with valid normalized geometry', () => {
  for (const p of PAINTINGS) {
    const edits = VANDAL_EDITS[p.id];
    assert.ok(Array.isArray(edits) && edits.length >= 3, `${p.id} needs edits`);
    for (const e of edits) {
      assert.ok(e.u >= 0 && e.u <= 1 && e.v >= 0 && e.v <= 1, `${p.id} edit uv`);
      if (e.kind === 'blob' || e.kind === 'starface' || e.kind === 'fujiHat') {
        assert.ok(e.r > 0 && e.r < 0.5, `${p.id} edit radius`);
      }
    }
  }
  assert.ok(VANDAL_TREATMENT.p4.overlay);
});

test('find targets have matching painted blob edits at the same coordinates', () => {
  for (const p of PAINTINGS.filter((x) => x.kind === 'find')) {
    const edits = VANDAL_EDITS[p.id];
    for (const t of p.find) {
      const match = edits.find((e) => e.targetId === t.id);
      assert.ok(match, `${p.id} target ${t.id} has a vandal edit`);
      assert.ok(Math.abs(match.u - t.u) < 1e-9 && Math.abs(match.v - t.v) < 1e-9);
      // The painted blob radius derives from the catalog world radius; art may
      // be drawn slightly larger (photobomb) or smaller (forgiving hit area).
      const base = t.radiusM / p.art.w;
      assert.ok(match.r > 0 && Math.abs(match.r - base) <= base * 0.15);
    }
  }
});

test('sequence light points have vandal edits aligned to their markers', () => {
  for (const p of PAINTINGS.filter((x) => x.kind === 'sequence')) {
    const edits = VANDAL_EDITS[p.id];
    for (const s of p.sequence) {
      const match = edits.find((e) => e.targetId === s.id);
      assert.ok(match, `${p.id} sequence ${s.id} has a vandal edit`);
      assert.ok(Math.abs(match.u - s.u) < 1e-9 && Math.abs(match.v - s.v) < 1e-9);
    }
  }
  // Starry Night replaces every light with a Blob-face star; Pearl's L1 is the
  // Blob pearl and L2/L3 are dimmed highlight smudges by design (GDD §4.4).
  assert.ok(VANDAL_EDITS.p2.filter((e) => e.kind === 'starface').length >= 5);
  assert.equal(VANDAL_EDITS.p4.find((e) => e.targetId === 'L1').kind, 'blob');
  assert.equal(VANDAL_EDITS.p4.filter((e) => e.kind === 'smudge').length, 2);
});

test('the six paintings carry the GDD signature props/poses', () => {
  const kinds = (id) => VANDAL_EDITS[id].map((e) => e.kind);
  const p1Big = VANDAL_EDITS.p1.find((e) => e.targetId === 'p1-big');
  assert.equal(p1Big.pose, 'peace'); // big photobomb behind Mona Lisa's shoulder
  assert.ok(VANDAL_EDITS.p2.some((e) => e.prop === 'surfboard')); // rider on swirl star
  assert.ok(VANDAL_EDITS.p3.some((e) => e.pose === 'shout' && e.waves));
  assert.ok(VANDAL_EDITS.p4.some((e) => e.prop === 'pearl'));
  assert.ok(VANDAL_EDITS.p5.some((e) => e.prop === 'surfboard'));
  assert.ok(kinds('p5').includes('fujiHat'));
  assert.ok(VANDAL_EDITS.p6.some((e) => e.prop === 'shell'));
  assert.ok(VANDAL_EDITS.p1.some((e) => e.kind === 'sticker'));
});

test('paintVandal draws the base image and every edit without throwing', () => {
  for (const p of PAINTINGS) {
    const ctx = mockCtx();
    const { w, h } = vandalSize(p, 640);
    assert.doesNotThrow(() => paintVandal(ctx, w, h, p, mockImage, { lang: 'zh-CN' }));
    assert.ok(ctx.calls.includes('drawImage'), `${p.id} base image drawn`);
    assert.ok(ctx.calls.filter((c) => c === 'arc' || c === 'ellipse').length > 10, `${p.id} vector art`);
    // English sticker path also works.
    const ctxEn = mockCtx();
    assert.doesNotThrow(() => paintVandal(ctxEn, w, h, p, mockImage, { lang: 'en-US' }));
  }
});

test('paintVandal works with no decoded image (placeholder path)', () => {
  const ctx = mockCtx();
  const p = PAINTINGS[0];
  assert.doesNotThrow(() => paintVandal(ctx, 400, 600, p, null));
  assert.ok(ctx.calls.includes('fillRect'));
});

test('drawBlob2D supports every pose and prop combination', () => {
  const poses = ['idle', 'peace', 'shout', 'surf', 'wave', 'point', 'sit', 'shell', 'petal', 'peek', 'giggle', 'celebrate'];
  const props = [null, 'surfboard', 'shell', 'petal', 'pearl'];
  for (const pose of poses) {
    for (const prop of props) {
      const ctx = mockCtx();
      assert.doesNotThrow(() => drawBlob2D(ctx, 200, 200, 60, { pose, prop, t: 1.2, hat: true, blink: 0.5 }),
        `pose ${pose} prop ${prop}`);
      assert.ok(ctx.calls.length > 10);
    }
  }
  // Zero radius is a safe no-op.
  const ctx = mockCtx();
  drawBlob2D(ctx, 0, 0, 0);
  assert.equal(ctx.calls.length, 0);
});

test('drawStarBlob and drawSweepBand render', () => {
  const ctx = mockCtx();
  assert.doesNotThrow(() => drawStarBlob(ctx, 100, 100, 40, { t: 1 }));
  assert.ok(ctx.calls.includes('beginPath'));
  const ctx2 = mockCtx();
  assert.doesNotThrow(() => drawSweepBand(ctx2, 800, 600, 0.5, 1));
  assert.ok(ctx2.calls.includes('createLinearGradient'));
});

test('coverRect uses cover scaling and centers the crop', () => {
  const r = coverRect({ naturalWidth: 1000, naturalHeight: 1000 }, 500, 1000);
  assert.equal(r.scale, 1); // max(0.5, 1)
  assert.equal(r.dw, 1000);
  assert.equal(r.dx, -250); // cropped horizontally
  assert.equal(r.dy, 0);
});
