// Regression test for the live zh<->en switch leaving the puzzle stage
// progress counter in the old language (review finding: after clicking HUD EN
// the counter pill still read '黄团 0/5' while every other surface translated).
// Boots the real app against the mini-DOM stub, opens the first find stage and
// switches language through the real app seam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installMiniDom } from './helpers/mini-dom.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const indexHtml = readFileSync(path.join(repoRoot, 'web', 'index.html'), 'utf8');

installMiniDom({ html: indexHtml, reducedMotion: true });
const doc = globalThis.document;
const $ = (id) => doc.getElementById(id);

await import('../web/app.mjs');
const MemeMuseum = globalThis.MemeMuseum;
assert.ok(MemeMuseum, 'app exposes the QA seam');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, { timeout = 9000, interval = 40, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = predicate();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(interval);
  }
  throw new Error(`timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
}

test('find stage counter translates on live locale switch and tracks progress', async () => {
  MemeMuseum.qa.start();
  await waitFor(() => $('title-screen').hidden === true, { label: 'title hidden after start' });

  MemeMuseum.qa.chooseStation(0);
  await waitFor(
    () => MemeMuseum.qa.stage().open && MemeMuseum.qa.stage().kind === 'find',
    { label: 'p1 find stage open' },
  );

  const stageRoot = $('puzzle-stage-root');
  const counter = stageRoot.querySelector('[data-role="counter"]');
  assert.ok(counter, 'stage counter element exists');
  assert.equal(counter.textContent, '黄团 0/5', 'Chinese counter at open');

  // The exact regression: live switch without a progress patch must translate
  // the counter pill immediately.
  MemeMuseum.changeLanguage('en-US');
  assert.equal(MemeMuseum.locale, 'en-US');
  assert.equal(counter.textContent, 'Blobs 0/5', 'counter translates to English');

  MemeMuseum.changeLanguage('zh-CN');
  assert.equal(counter.textContent, '黄团 0/5', 'counter translates back to Chinese');

  // Catch the guided big blob through the real marker click path; the counter
  // advances to 1/5 in Chinese, then a live EN switch re-renders the new count.
  const bigMarker = stageRoot.querySelector('[data-target-id="p1-big"]');
  assert.ok(bigMarker, 'big guided marker exists');
  bigMarker.click();
  await waitFor(() => counter.textContent === '黄团 1/5', { label: 'counter after first catch' });

  MemeMuseum.changeLanguage('en-US');
  assert.equal(counter.textContent, 'Blobs 1/5', 'translated counter keeps the new progress');

  // Clean up the guide tracking interval so the test process drains.
  MemeMuseum.qa.guideCancel();
});
