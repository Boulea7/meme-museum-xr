// Repository DOM smoke test (node --test, no network, no jsdom dependency).
// It boots the real web/app.mjs composition root against the minimal DOM stub
// in test/helpers/mini-dom.mjs (which parses the shipped web/index.html), then
// drives the same DOM buttons the Chrome CDP smoke script used to drive:
//   title screen → Start → first station (Mona Lisa / find-blobs) puzzle
//   appears → solve through the real puzzle logic → progress persists and the
//   HUD updates to 1/6. It also exercises the §3.2 guide auto-start and the
//   Settings → Replay Intro Guide entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installMiniDom, MiniElement } from './helpers/mini-dom.mjs';
import { translate } from '../web/i18n.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const indexHtml = readFileSync(path.join(repoRoot, 'web', 'index.html'), 'utf8');

// Reduced-motion stub preference shortens the restore cinematic safety timer
// (2.6 s instead of 5.2 s); the commit still goes through the real timeout.
const env = installMiniDom({ html: indexHtml, reducedMotion: true });
const { doc } = env;
const $ = (id) => doc.getElementById(id);

// Boot the real app after the DOM/global stub is installed.
await import('../web/app.mjs');
const MemeMuseum = globalThis.MemeMuseum;
assert.ok(MemeMuseum, 'app exposes the MemeMuseum QA seam');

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

test('DOM smoke: title → start → first find puzzle → progress changes after completion', async () => {
  // --- 1. Boot lands on the title screen with the real Start button --------
  assert.equal($('title-screen').hidden, false, 'title screen visible at boot');
  assert.equal($('hud').hidden, true, 'HUD hidden on title');
  assert.equal($('station-dock').hidden, true, 'dock hidden on title');
  assert.ok($('btn-start'), 'Start button exists in parsed index.html');
  assert.equal(MemeMuseum.state.schemaVersion, 1);
  assert.equal(MemeMuseum.qa.guideState().active, false, 'guide idle before Start');

  // The six dock buttons are built by app.mjs from the catalog.
  // (They are created at module scope, before any click.)
  assert.equal($('station-dock').querySelectorAll('.dock-btn').length, 6);

  // Default mini-DOM environment has no MemeMuseumHost and a fine pointer, so
  // the title hint stays the desktop mouse/keyboard manual (Item 2 fallback).
  const titleHint = $('title-keyboard').textContent;
  assert.ok(titleHint.includes('鼠标'), `desktop hint should mention 鼠标: ${titleHint}`);
  assert.ok(titleHint.includes('Esc'), `desktop hint should mention Esc: ${titleHint}`);
  assert.equal(doc.body.classList.contains('spatial-host'), false, 'no spatial-host class on desktop fallback');

  // --- 2. Click the real Start button (wired by app.mjs) -------------------
  $('btn-start').click();

  await waitFor(() => $('title-screen').hidden === true, { label: 'title hidden after start' });
  assert.equal($('hud').hidden, false, 'HUD shown after Start');
  assert.equal($('station-dock').hidden, false, 'dock shown after Start');
  assert.equal(MemeMuseum.state.stats.sessions >= 2, true, 'session bumped on Start');

  // The §3.2 guide auto-starts for a fresh save and enters the gallery beat,
  // highlighting the first station dock button.
  await waitFor(
    () => MemeMuseum.qa.guideState().phase === 'gallery' && MemeMuseum.qa.guideState().active,
    { label: 'guide gallery phase' },
  );
  const dockButtons = $('station-dock').querySelectorAll('.dock-btn');
  await waitFor(
    () => dockButtons[0].classList.contains('guide-gallery-target'),
    { label: 'first dock button guide-marked' },
  );
  assert.equal($('guide-layer').classList.contains('active'), true);

  // --- 3. Choose station 1 through the real dock button --------------------
  dockButtons[0].click();

  await waitFor(
    () => MemeMuseum.qa.stage().open && MemeMuseum.qa.stage().kind === 'find',
    { label: 'p1 find stage open' },
  );
  const stage = $('puzzle-stage-root').querySelector('.puzzle-stage');
  assert.ok(stage, 'puzzle stage element mounted');
  assert.equal(stage.hidden, false, 'stage visible');

  const markers = stage.querySelectorAll('.find-marker');
  assert.equal(markers.length, 5, 'Mona Lisa find puzzle has 5 markers');
  const big = stage.querySelector('[data-target-id="p1-big"]');
  assert.ok(big, 'the big guided blob marker exists');
  assert.equal(big.classList.contains('guided'), true, 'opening big blob carries the catalog guided pulse');

  // The guide locks its strongest cue onto the first target after the
  // teleport settle delay (620 ms fake-real timer).
  await waitFor(
    () => MemeMuseum.qa.guideState().phase === 'station'
      && big.classList.contains('guide-focus-target'),
    { timeout: 3000, label: 'guide station focus on first marker' },
  );

  // --- 4. Solve through the real puzzle logic -----------------------------
  const solved = MemeMuseum.qa.completeStage();
  assert.equal(solved, true, 'qaComplete drives the active find view');

  // Progress patch reaches the objective counter immediately.
  await waitFor(
    () => $('objective-progress').textContent.includes('5/5'),
    { label: 'objective counter 5/5' },
  );
  const dots = stage.querySelectorAll('[data-role="dots"] .stage-dot');
  assert.equal(dots.length, 5);
  assert.equal([...dots].every((d) => d.classList.contains('on')), true, 'all five progress dots lit');

  // The restore cinematic commits via its safety timer (no rAF loop in the
  // stub because the WebGL scene fails fast and app keeps museum=null).
  await waitFor(
    () => MemeMuseum.state.paintings.p1.status === 'restored',
    { timeout: 9000, label: 'p1 committed restored' },
  );
  assert.match($('hud-progress').textContent, /修复进度 1\/6/, 'top HUD progress changed to 1/6');
  assert.equal(MemeMuseum.state.paintings.p1.bestStars >= 1, true);
  assert.equal(MemeMuseum.state.certificates.some((c) => c.id === 'cert.p1'), true);

  // The guide script finishes its outro and persists intro60sDone so the
  // orchestration never auto-plays again for this save.
  await waitFor(
    () => MemeMuseum.state.tutorial.intro60sDone === true
      && MemeMuseum.qa.guideState().active === false,
    { timeout: 5000, label: 'guide completed and persisted' },
  );

  // The certificate reward panel opens through the real commit path.
  await waitFor(() => MemeMuseum.qa.rewardOpen(), { timeout: 3000, label: 'reward panel open' });
  assert.equal($('reward-panel').hidden, false);
});

test('settings offers Replay Intro Guide and restarts the visual orchestration', async () => {
  // Open settings through the real HUD button (openModal hides the reward).
  $('btn-settings').click();
  assert.equal($('settings-modal').hidden, false, 'settings modal opens');

  const replay = $('btn-replay-guide');
  assert.ok(replay, 'replay-guide button is in the shipped settings markup');
  assert.equal(replay.querySelector('span[data-i18n="settings.replayGuide"]').textContent, '重看引导');

  // Clicking replay closes the modal and restarts the guide at the gallery
  // beat (the app resets station 1's active run so the scripted beats replay).
  replay.click();

  await waitFor(() => $('settings-modal').hidden === true, { label: 'settings closed by replay' });
  await waitFor(
    () => MemeMuseum.qa.guideState().active === true
      && MemeMuseum.qa.guideState().phase === 'gallery',
    { label: 'replayed guide in gallery phase' },
  );
  const dockButtons = $('station-dock').querySelectorAll('.dock-btn');
  assert.equal(dockButtons[0].classList.contains('guide-gallery-target'), true);
  assert.equal($('guide-layer').classList.contains('active'), true);

  // Stop the guide's tracking interval so the test process can drain.
  MemeMuseum.qa.guideCancel();
  assert.equal(MemeMuseum.qa.guideState().active, false);
});

test('language toggle re-renders the new guide strings in English', () => {
  MemeMuseum.changeLanguage('en-US');
  assert.equal(MemeMuseum.locale, 'en-US');
  const replaySpan = $('btn-replay-guide').querySelector('span[data-i18n]');
  assert.equal(replaySpan.textContent, 'Replay Intro Guide');
  // The GDD §3.2 script lines ship with full English parity.
  assert.match(translate('en-US', 'p1.blobLine1'), /biggest me/);
  assert.match(translate('en-US', 'p1.blobLine2'), /hiding/);
  MemeMuseum.changeLanguage('zh-CN');
  assert.equal(
    $('btn-replay-guide').querySelector('span[data-i18n]').textContent,
    '重看引导',
  );
});

test('clicking the big p1 blob routes blob.giggle through the subtitle channel', async () => {
  // The Replay Intro Guide test reset p1's active run (certificate/best stars
  // kept), so station 1 opens a fresh find view with the guided big marker.
  const dockButtons = $('station-dock').querySelectorAll('.dock-btn');
  dockButtons[0].click();

  const stage = $('puzzle-stage-root').querySelector('.puzzle-stage');
  await waitFor(
    () => MemeMuseum.qa.stage().open && MemeMuseum.qa.stage().kind === 'find'
      && stage.querySelector('[data-target-id="p1-big"]'),
    { label: 'fresh p1 find stage with big marker' },
  );

  // The rewritten find hint interpolates the default 600 ms dwell as 0.6 s.
  const hintLine = stage.querySelector('[data-role="hintline"]').textContent;
  assert.ok(hintLine.includes('0.6'), `dwell interpolation missing: ${hintLine}`);
  assert.ok(hintLine.includes('圆环填满'), `new find hint copy missing: ${hintLine}`);

  const big = stage.querySelector('[data-target-id="p1-big"]');
  big.click();

  await waitFor(
    () => $('subtitle-text').textContent.includes('嘻嘻嘻，被你找到啦'),
    { timeout: 3000, label: 'blob.giggle subtitle after big-blob click' },
  );
  // The same line is mirrored to the aria-live announce region (full key copy).
  assert.equal($('announce').textContent, translate('zh-CN', 'blob.giggle'));
});

test('gallery edge turn buttons: localized aria, throttle and station guard', async () => {
  // The previous test left the p1 find stage open; return to the gallery so
  // the edge controls are eligible.
  MemeMuseum.goCenter();

  const left = $('btn-turn-left');
  const right = $('btn-turn-right');
  assert.ok(left && right, 'both edge turn buttons exist in the shipped markup');
  assert.equal(left.hidden, false, 'left turn visible in gallery');
  assert.equal(right.hidden, false, 'right turn visible in gallery');
  assert.equal(left.getAttribute('aria-label'), '向左转向');
  assert.equal(right.getAttribute('aria-label'), '向右转向');

  assert.equal(MemeMuseum.qa.turnCount(), 0, 'turn count starts at zero');
  MemeMuseum.qa.turn(1);
  MemeMuseum.qa.turn(1); // synchronous repeat inside the 180 ms throttle
  assert.equal(MemeMuseum.qa.turnCount(), 1, 'two synchronous turns coalesce to one');

  await sleep(220); // past the 180 ms throttle window
  MemeMuseum.qa.turn(1);
  assert.equal(MemeMuseum.qa.turnCount(), 2, 'a later turn is counted');

  // Enter station 1: puzzle views own the arrow keys and the camera must not
  // snap-turn from the gallery router.
  MemeMuseum.qa.chooseStation(0);
  await waitFor(() => MemeMuseum.qa.stage().open, { label: 'station reopened for turn guard' });
  assert.equal(left.hidden, true, 'edge buttons hidden while a station is open');
  assert.equal(right.hidden, true);
  MemeMuseum.qa.turn(-1);
  assert.equal(MemeMuseum.qa.turnCount(), 2, 'turn inside a station is ignored');

  // Clicking the (hidden) buttons must not throw and must not count a turn.
  assert.doesNotThrow(() => left.click());
  assert.doesNotThrow(() => right.click());
  assert.equal(MemeMuseum.qa.turnCount(), 2);

  // The future Kotlin/DPAD bridge uses the same global funnel.
  assert.equal(typeof globalThis.__mmTurn, 'function');
});

// --- Onboarding early-checkpoint / mid-script continue (ITEM 1) -------------
// The shared composition root above carries one long-lived save across the
// stateful cases. These two cases each need an INDEPENDENT fresh save
// ("新档" / "另一新档"), so they install a fresh mini-DOM + memory storage and
// re-evaluate web/app.mjs under a cache-busting URL: the app module body runs
// again against the new globals (fresh `state`, storage and DOM wiring) while
// the stateless leaf modules stay cached. Appended after the shared cases so
// redefining global document/window cannot affect them.
let freshBootSeq = 0;
async function bootFreshApp() {
  const boot = installMiniDom({ html: indexHtml, reducedMotion: true });
  freshBootSeq += 1;
  const appUrl = new URL('../web/app.mjs', import.meta.url);
  appUrl.searchParams.set('fresh-boot', String(freshBootSeq));
  await import(appUrl.href);
  const MM = globalThis.MemeMuseum;
  assert.ok(MM, 'fresh app boot exposes the MemeMuseum QA seam');
  return {
    doc: boot.doc,
    storage: boot.storage,
    $: (id) => boot.doc.getElementById(id),
    MM,
  };
}

test('onboarding A: two scripted collections persist intro60sDone early while the guide stays active', async () => {
  const app = await bootFreshApp();
  const { $, MM } = app;

  // New save → Start → the guide auto-starts in the gallery beat.
  $('btn-start').click();
  await waitFor(() => $('title-screen').hidden === true, { label: 'A title hidden after Start' });
  await waitFor(
    () => MM.qa.guideState().active === true && MM.qa.guideState().phase === 'gallery',
    { label: 'A guide gallery phase' },
  );

  // Dock 1 → p1 find stage; the strong cue locks onto the big guided marker.
  const dockButtons = $('station-dock').querySelectorAll('.dock-btn');
  dockButtons[0].click();
  await waitFor(
    () => MM.qa.stage().open === true && MM.qa.stage().kind === 'find',
    { label: 'A p1 find stage open' },
  );
  const stage = $('puzzle-stage-root').querySelector('.puzzle-stage');
  const big = stage.querySelector('[data-target-id="p1-big"]');
  const m1 = stage.querySelector('[data-target-id="p1-m1"]');
  assert.ok(big && m1, 'A both scripted markers exist');
  await waitFor(
    () => big.classList.contains('guide-focus-target'),
    { timeout: 3000, label: 'A station guide focus on p1-big' },
  );

  // Collect the big blob then the first side marker: the second collection
  // speaks p1.blobLine2 and fires the early intro60sDone checkpoint.
  big.click();
  m1.click();

  await waitFor(
    () => MM.state.tutorial.intro60sDone === true,
    { timeout: 3000, label: 'A intro60sDone persisted after the second collection' },
  );
  assert.equal(MM.qa.guideState().active, true, 'A guide director remains active until the full outro');
  // The first catch's 950 ms beat advances the director into the second-pulse
  // phase; the early checkpoint must not have torn the script down.
  await waitFor(
    () => MM.qa.guideState().phase === 'secondPulse',
    { timeout: 3000, label: 'A guide reaches secondPulse after the two catches' },
  );
  assert.equal(MM.qa.guideState().active, true, 'A guide still active in secondPulse');
  // The checkpoint is written through the same persist path as onFinish.
  assert.ok(app.storage.length >= 1, 'A fresh save was persisted to the mini storage');

  MM.qa.guideCancel();
});

test('onboarding B: pause → title → Continue resumes the guide and never locks a caught marker', async () => {
  const app = await bootFreshApp();
  const { doc, $, MM } = app;

  // Second independent new save: Start → dock 1 → collect ONLY p1-big.
  $('btn-start').click();
  await waitFor(() => $('title-screen').hidden === true, { label: 'B title hidden after Start' });
  await waitFor(
    () => MM.qa.guideState().active === true && MM.qa.guideState().phase === 'gallery',
    { label: 'B guide gallery phase' },
  );
  $('station-dock').querySelectorAll('.dock-btn')[0].click();
  await waitFor(
    () => MM.qa.stage().open === true && MM.qa.stage().kind === 'find',
    { label: 'B p1 find stage open' },
  );
  const stageBefore = $('puzzle-stage-root').querySelector('.puzzle-stage');
  const bigBefore = stageBefore.querySelector('[data-target-id="p1-big"]');
  await waitFor(
    () => bigBefore.classList.contains('guide-focus-target'),
    { timeout: 3000, label: 'B station guide focus on p1-big' },
  );
  bigBefore.click();
  await waitFor(
    () => bigBefore.classList.contains('caught'),
    { timeout: 3000, label: 'B p1-big caught' },
  );
  assert.equal(MM.state.tutorial.intro60sDone, false, 'B intro not done after a single collection');

  // Mid-script exit: HUD pause → pause menu "返回标题" (backToTitle cancels
  // the guide and closes the stage; the save keeps lastStation=p1 + found big).
  $('btn-pause').click();
  assert.equal($('pause-modal').hidden, false, 'B pause modal opens');
  assert.equal(MM.qa.guideState().paused, true, 'B guide suspended by pause');
  $('pause-title-btn').click();
  await waitFor(() => $('title-screen').hidden === false, { label: 'B back to title' });
  assert.equal(MM.qa.guideState().active, false, 'B guide cancelled on return to title');
  assert.equal($('btn-continue').hidden, false, 'B Continue is available with the saved run');

  // Continue must re-enter the guide (flag still false) and teleport to p1.
  $('btn-continue').click();
  await waitFor(
    () => MM.qa.stage().open === true && MM.qa.stage().kind === 'find',
    { timeout: 9000, label: 'B p1 find stage reopened via Continue' },
  );
  await waitFor(
    () => MM.qa.guideState().active === true && MM.qa.guideState().phase === 'station',
    { timeout: 5000, label: 'B guide resumed into station phase' },
  );

  // The strong ring must lock onto a LIVE (uncaught) marker — the remounted
  // p1-big carries .caught from the persisted found list and must be skipped.
  const focusTarget = await waitFor(
    () => doc.querySelector('.guide-focus-target'),
    { timeout: 4000, label: 'B guide focus target after continue' },
  );
  assert.ok(focusTarget, 'B a guide-focus-target exists after Continue');
  assert.equal(focusTarget.classList.contains('caught'), false, 'B focus target must not be an already-caught marker');
  assert.equal(focusTarget.dataset.targetId, 'p1-m1', 'B strong lock moves to the first uncaught marker p1-m1');
  assert.equal(doc.body.classList.contains('stage-open'), true, 'B stage-open body class present while bench open');

  MM.qa.guideCancel();
});

// --- Finale Web Share action + localized close aria (ITEM 2) ---------------
test('finale share uses Web Share with a PNG File, falls back to save, and localizes close aria', async () => {
  const app = await bootFreshApp();
  const { doc, $, MM } = app;

  // MiniElement's canvas stub has no toBlob; emulate the PNG encoder callback
  // so the real renderCardBlob() offscreen-canvas path runs end to end.
  const proto = MiniElement.prototype;
  const originalToBlob = proto.toBlob;
  proto.toBlob = function (cb, mime) {
    const png = new Blob(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      { type: mime || 'image/png' },
    );
    setTimeout(() => cb(png), 0);
  };

  const nav = globalThis.navigator;
  const originalCanShare = nav.canShare;
  const originalShare = nav.share;
  const shareCalls = [];
  nav.canShare = (data) => Boolean(
    data && Array.isArray(data.files) && data.files.length === 1 && data.files[0] instanceof File,
  );
  nav.share = async (payload) => { shareCalls.push(payload); };

  // Record download anchors created by the saveFile browser fallback.
  const anchors = [];
  const originalCreateElement = doc.createElement;
  doc.createElement = function (tag) {
    const node = originalCreateElement.call(doc, tag);
    if (String(tag).toLowerCase() === 'a') anchors.push(node);
    return node;
  };

  try {
    MM.qa.showFinale();
    await waitFor(() => MM.qa.finaleOpen() === true, { label: 'finale open for share test' });
    const modal = $('finale-modal');
    const shareBtn = modal.querySelector('[data-f="share"]');
    const saveBtn = modal.querySelector('[data-f="save"]');
    assert.ok(shareBtn && saveBtn, 'finale ships both share and save buttons');
    assert.equal(shareBtn.textContent, '分享给朋友');
    assert.equal(saveBtn.textContent, '保存分享图片');
    assert.equal(modal.querySelector('[data-f="body"]').textContent, translate('zh-CN', 'finale.body'));
    // The hardcoded English aria-label="close" is now set from the strings layer.
    assert.equal(modal.querySelector('.finale-close').getAttribute('aria-label'), '关闭');
    assert.equal($('reward-panel').querySelector('.reward-close').getAttribute('aria-label'), '关闭');

    shareBtn.click();
    await waitFor(() => shareCalls.length === 1, { timeout: 6000, label: 'navigator.share invoked' });
    const payload = shareCalls[0];
    assert.ok(payload.files[0] instanceof File, 'share payload files[0] is a File');
    assert.equal(payload.files[0].type, 'image/png');
    assert.equal(payload.files[0].name, 'meme-museum-restorer-share.png');
    assert.equal(payload.title, translate('zh-CN', 'share.title'));
    assert.ok(payload.title.includes('抽象名画馆'), `share title localized: ${payload.title}`);
    await waitFor(() => shareBtn.disabled === false, { label: 'share button re-enabled after settle' });
    assert.equal(anchors.length, 0, 'native share path must not dispatch a download anchor');

    // English parity: switch language and reopen the finale so show() re-fills.
    MM.changeLanguage('en-US');
    MM.qa.showFinale();
    assert.equal(modal.querySelector('[data-f="share"]').textContent, 'Share with friends');
    assert.equal(modal.querySelector('[data-f="save"]').textContent, 'Save Share Image');
    assert.equal(modal.querySelector('.finale-close').getAttribute('aria-label'), 'Close');
    MM.changeLanguage('zh-CN');
    MM.qa.showFinale();
    assert.equal(modal.querySelector('[data-f="share"]').textContent, '分享给朋友');

    // No Web Share support → the PNG goes through saveFile and the localized
    // "saved to Downloads/MemeMuseum" note replaces the old short saved copy.
    nav.canShare = undefined;
    const savedNote = modal.querySelector('[data-f="saved"]');
    shareBtn.click();
    await waitFor(
      () => savedNote.hidden === false && savedNote.textContent.includes('分享卡已保存到下载目录'),
      { timeout: 6000, label: 'fallback save note shown' },
    );
    assert.equal(anchors.length, 1, 'fallback dispatches exactly one download anchor');
    assert.equal(anchors[0].download, 'meme-museum-restorer-share.png');
    assert.ok(String(anchors[0].href).startsWith('blob:'), 'browser save uses a blob URL');
    await waitFor(() => shareBtn.disabled === false, { label: 'share button re-enabled after fallback' });
  } finally {
    if (originalToBlob === undefined) delete proto.toBlob;
    else proto.toBlob = originalToBlob;
    nav.canShare = originalCanShare;
    nav.share = originalShare;
    delete doc.createElement;
  }
});
