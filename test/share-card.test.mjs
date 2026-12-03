import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, completePainting } from '../web/state.mjs';
import { PAINTINGS } from '../web/catalog.mjs';
import { translate } from '../web/i18n.mjs';
import { buildShareData, totalRestoredTimeMs, SHARE_W, SHARE_H } from '../web/share-card.mjs';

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
