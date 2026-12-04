import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, completePainting } from '../web/state.mjs';
import { PAINTINGS } from '../web/catalog.mjs';
import { translate } from '../web/i18n.mjs';
import { buildShareData, totalRestoredTimeMs, SHARE_W, SHARE_H, drawShareCard } from '../web/share-card.mjs';

const t = (key, vars) => translate('zh-CN', key, vars);
const tEn = (key, vars) => translate('en-US', key, vars);

test('share data for a fresh save shows zero stars and six slots', () => {
  const state = createInitialState();
  const data = buildShareData(state, 'zh-CN', t);
  assert.equal(data.stars, 0);
  assert.equal(data.maxStars, 18);
  assert.equal(data.restored, 0);
  assert.equal(data.paintings.length, 6);
  assert.equal(data.timeText, '0 秒');
  assert.ok(data.kicker.includes('六幅'));
  assert.ok(data.footer.includes('MIT'));
  assert.equal(SHARE_W, 1080);
  assert.equal(SHARE_H, 1350);
});

test('share data after completing all six with no hints is a 18-star finale', () => {
  let state = createInitialState();
  for (const p of PAINTINGS) {
    state = completePainting(state, p.id, { durationMs: 120000, now: '2026-12-04T10:00:00.000Z' });
  }
  assert.equal(state.gallery.allComplete, true);
  const data = buildShareData(state, 'zh-CN', t);
  assert.equal(data.stars, 18);
  assert.equal(data.restored, 6);
  assert.ok(data.timeText.includes('12 分')); // 6 × 120s = 720s
  assert.ok(data.dateText.includes('2026'));
  const en = buildShareData(state, 'en-US', tEn);
  assert.equal(en.timeText, '12m 0s');
  assert.ok(en.kicker.includes('all six'));
});

test('totalRestoredTimeMs sums best durations across certificates', () => {
  let state = createInitialState();
  state = completePainting(state, 'p1', { durationMs: 60000 });
  state = completePainting(state, 'p2', { durationMs: 90000 });
  assert.equal(totalRestoredTimeMs(state), 150000);
});

// ---------------------------------------------------------------------------
// Canvas composition stub: records the calls the Item 2 layout fix depends on.
// The stub ctx has no `filter` property, so the blurred cover backdrop branch
// is skipped and the first drawImage per cell is the contain-fit artwork.
// ---------------------------------------------------------------------------

function makeCanvasStub() {
  const calls = { drawImage: [], fillText: [], fillStyle: [], gradients: [] };
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (typeof prop === 'symbol') return undefined;
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return (...args) => { calls.gradients.push(args); return gradient; };
      }
      if (prop === 'drawImage') return (...args) => { calls.drawImage.push(args); };
      if (prop === 'fillText') return (...args) => { calls.fillText.push(args); };
      if (prop === 'measureText') return () => ({ width: 120, actualBoundingBoxAscent: 16 });
      // Every other canvas method (save/clip/arc/ellipse/fill/...) is a no-op.
      return () => {};
    },
    set(target, prop, value) {
      if (prop === 'fillStyle') calls.fillStyle.push(value);
      target[prop] = value;
      return true;
    },
  });
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  return { canvas, ctx, calls };
}

test('buildShareData exposes a non-empty bilingual invite CTA with the repo URL', () => {
  const state = createInitialState();
  const zh = buildShareData(state, 'zh-CN', t);
  const en = buildShareData(state, 'en-US', tEn);
  assert.ok(typeof zh.cta === 'string' && zh.cta.length > 20);
  assert.ok(zh.cta.includes('github.com/Boulea7/meme-museum-xr'));
  assert.ok(zh.cta.includes('来抽象名画馆'));
  assert.ok(en.cta.includes('github.com/Boulea7/meme-museum-xr'));
  assert.ok(en.cta.includes('Meme Museum'));
});

test('share card thumbnails use contain fit: 343x512 Mona Lisa in 270x184 -> ~123x184', () => {
  const state = createInitialState();
  const data = buildShareData(state, 'zh-CN', t);
  const mona = { naturalWidth: 343, naturalHeight: 512, width: 343, height: 512 };
  const images = new Map([['p1', mona]]);
  const { canvas, calls } = makeCanvasStub();

  drawShareCard(canvas, data, images);

  assert.equal(canvas.width, SHARE_W);
  assert.equal(canvas.height, SHARE_H);
  assert.ok(calls.drawImage.length >= 1, 'expected at least one drawImage for p1');
  const [imgArg, , , dw, dh] = calls.drawImage[0];
  assert.equal(imgArg, mona);
  // contain scale = min(270/343, 184/512) = 0.3594 -> 123.3 x 184.0
  assert.ok(Math.abs(dw - 123) <= 2, `contain dw should be ~123, got ${dw}`);
  assert.ok(Math.abs(dh - 184) <= 2, `contain dh should be ~184, got ${dh}`);
  // The old cover path would have drawn 270 x 403 (head/hands cropped).
  assert.ok(dh < 200 && dw < 140, 'first cell must be contain, not cover');
});

test('share card draws the CTA text and the high-contrast footer colour', () => {
  const state = createInitialState();
  const data = buildShareData(state, 'zh-CN', t);
  const { canvas, calls } = makeCanvasStub();
  drawShareCard(canvas, data, new Map());

  const texts = calls.fillText.map((args) => String(args[0]));
  assert.ok(texts.some((s) => s.includes('github.com/Boulea7/meme-museum-xr')),
    'CTA URL must be drawn via fillText');
  assert.ok(texts.some((s) => s.includes('来抽象名画馆')), 'Chinese CTA copy must be drawn');
  assert.ok(calls.fillStyle.includes('#1F6F6D'), 'CTA colour #1F6F6D must be set');
  assert.ok(calls.fillStyle.includes('#6E6353'), 'footer colour #6E6353 must be set');
  // The old low-contrast footer colour must no longer be used.
  assert.ok(!calls.fillStyle.includes('#8A7E6B'), 'old #8A7E6B footer must be gone');
});

test('share card skips the CTA line when data.cta is empty', () => {
  const state = createInitialState();
  const data = { ...buildShareData(state, 'zh-CN', t), cta: '' };
  const { canvas, calls } = makeCanvasStub();
  drawShareCard(canvas, data, new Map());
  const texts = calls.fillText.map((args) => String(args[0]));
  assert.ok(!texts.some((s) => s.includes('github.com/Boulea7/meme-museum-xr')));
  // Footer and stats still render.
  assert.ok(texts.some((s) => s.includes('MIT')));
  assert.ok(texts.some((s) => s.includes('0 / 18')));
});
