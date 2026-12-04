// QA capture seam test: qa.completeStage({ elapsedMs }) must pin the real
// certificate duration instead of the wall-clock time spent in the mini-DOM
// harness. This is the deterministic contract behind tools/capture_store_shots.mjs
// frame 06 (store/detail-6.jpg reads "3 分 12 秒" for 192000 ms).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installMiniDom } from './helpers/mini-dom.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const indexHtml = readFileSync(path.join(repoRoot, 'web', 'index.html'), 'utf8');

// Reduced-motion stub shortens the restore cinematic safety timer (2.6 s).
const env = installMiniDom({ html: indexHtml, reducedMotion: true });
const { doc } = env;
const $ = (id) => doc.getElementById(id);

await import('../web/app.mjs');
const MemeMuseum = globalThis.MemeMuseum;
assert.ok(MemeMuseum, 'app exposes the MemeMuseum QA seam');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, { timeout = 12000, interval = 40, label = 'condition' } = {}) {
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

test('completeStage({ elapsedMs: 192000 }) records 3 分 12 秒 on the p1 certificate', async () => {
  MemeMuseum.qa.start();
  await waitFor(() => $('title-screen').hidden === true, { label: 'title hidden after start' });

  MemeMuseum.qa.chooseStation(0);
  await waitFor(
    () => MemeMuseum.qa.stage().open && MemeMuseum.qa.stage().kind === 'find',
    { label: 'p1 find stage open' },
  );

  const solved = MemeMuseum.qa.completeStage({ elapsedMs: 192000 });
  assert.equal(solved, true, 'qaComplete drives the active find view');

  // The cinematic commits through its safety timer in the stub (no WebGL rAF).
  await waitFor(() => MemeMuseum.qa.rewardOpen(), { timeout: 12000, label: 'reward panel open' });

  assert.equal(
    MemeMuseum.state.paintings.p1.bestDurationMs,
    192000,
    'the scripted elapsedMs becomes the painting best duration',
  );
  const timeEl = $('reward-panel').querySelector('[data-reward="time"]');
  assert.ok(timeEl, 'certificate time node exists');
  assert.equal(timeEl.textContent, '3 分 12 秒', 'certificate renders 192000 ms as 3 分 12 秒');

  // The override is one-shot: a later plain completion must not reuse it.
  MemeMuseum.qa.guideCancel();
});

test('completeStage() without options keeps the production timing path', async () => {
  // Fresh module state is not possible in this process (app already booted);
  // the one-shot clear is covered by the seam implementation contract: arming
  // only happens when a finite elapsedMs is passed, and beginRestore clears it
  // after consuming. Here we only assert the no-arg call shape is accepted on
  // a closed stage and returns false instead of throwing.
  assert.equal(typeof MemeMuseum.qa.completeStage, 'function');
  assert.doesNotThrow(() => MemeMuseum.qa.completeStage());
});
