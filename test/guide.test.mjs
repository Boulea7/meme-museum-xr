import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installMiniDom } from './helpers/mini-dom.mjs';
import { createGuideLayer, createGuideOverlay, createGuideDirector } from '../web/guide.mjs';
import { createInitialState } from '../web/state.mjs';
import { PAINTINGS } from '../web/catalog.mjs';
import { translate } from '../web/i18n.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const appHtml = '<div id="app"></div>';
const env = installMiniDom({ html: appHtml, reducedMotion: true });
const { doc } = env;
const appRoot = doc.getElementById('app');

// Manual timer queue so the director's scripted beats are deterministic.
function fakeTimers() {
  let nextId = 1;
  const queue = [];
  return {
    setTimeout(fn) { const id = nextId += 1; queue.push({ id, fn }); return id; },
    clearTimeout(id) {
      const i = queue.findIndex((t) => t.id === id);
      if (i >= 0) queue.splice(i, 1);
    },
    runNext() { const t = queue.shift(); if (t) t.fn(); },
    get pending() { return queue.length; },
  };
}

function setupDirector() {
  const layer = createGuideLayer(appRoot, doc);
  const overlay = createGuideOverlay(layer);
  const galleryEl = doc.createElement('button');
  galleryEl.dataset.station = '0';
  const firstEl = doc.createElement('button');
  firstEl.dataset.targetId = 'p1-big';
  const nextEl = doc.createElement('button');
  nextEl.dataset.targetId = 'p1-m1';
  const catchEl = doc.createElement('button');
  catchEl.dataset.targetId = 'p1-big';
  const anchorEl = doc.createElement('div');

  const calls = { say: [], announce: [], galleryCue: 0, stationCue: [], pulseNext: 0, firstCatch: [], finish: 0, introScriptDone: 0 };
  const timers = fakeTimers();
  const director = createGuideDirector({
    overlay,
    timers,
    resolveGalleryTarget: () => galleryEl,
    // Mirrors app.mjs injection: the localized gallery.cueStation1 template
    // interpolated with the first painting's localized title (蒙娜丽莎).
    galleryLabelText: () => translate('zh-CN', 'gallery.cueStation1', {
      name: translate('zh-CN', PAINTINGS[0].titleKey),
    }),
    resolveFirstTarget: () => firstEl,
    resolveNextTarget: () => nextEl,
    resolveCatchTarget: () => catchEl,
    resolveProgressAnchor: () => anchorEl,
    say: (key, ms) => calls.say.push([key, ms]),
    announce: (text) => calls.announce.push(text),
    announceProgress: (p, done) => calls.firstCatch.push({ id: p.id, done }),
    onGalleryCue: () => { calls.galleryCue += 1; },
    onStationCue: (i) => calls.stationCue.push(i),
    onPulseNext: () => { calls.pulseNext += 1; },
    onFirstCatch: (p, done) => calls.firstCatch.push({ id: p.id, done, hook: true }),
    onFinish: () => { calls.finish += 1; },
    onIntroScriptDone: () => { calls.introScriptDone += 1; },
  });
  return { director, overlay, timers, calls, layer, galleryEl, firstEl, nextEl, catchEl, anchorEl };
}

function p1State(found) {
  const s = createInitialState({ language: 'zh-CN' });
  s.paintings.p1.puzzleState = { kind: 'find', found };
  return s;
}

test('guide runs the full gallery → station → first catch → second line → outro script', () => {
  const h = setupDirector();
  const { director, timers, calls, layer, galleryEl, firstEl, nextEl } = h;

  const snap0 = director.start();
  assert.equal(snap0.active, true);
  assert.equal(snap0.phase, 'gallery');
  assert.equal(layer.classList.contains('active'), true);
  assert.equal(layer.hidden, false);
  assert.equal(galleryEl.classList.contains('guide-gallery-target'), true);
  assert.ok(calls.galleryCue >= 1);
  // The gallery nudge timer is queued but not yet fired.
  assert.ok(timers.pending >= 1);

  // Player follows the cue and picks station 1.
  assert.equal(director.notifyStation(0), true);
  assert.equal(director.phase, 'station');
  // Choosing a station outside the gallery phase is ignored.
  assert.equal(director.notifyStation(0), false);
  timers.runNext(); // 620ms station cue
  assert.equal(firstEl.classList.contains('guide-focus-target'), true);
  assert.deepEqual(calls.stationCue, [0]);
  assert.equal(calls.say[0][0], 'p1.blobLine1');
  assert.ok(calls.say[0][1] >= 10000);

  // First successful confirm (the big blob) → pinch feedback beat.
  director.notifyPatch('p1', { found: ['p1-big'] }, p1State(['p1-big']));
  assert.equal(director.phase, 'firstCatch');
  assert.ok(calls.firstCatch.some((c) => c.hook && c.done === 1));
  assert.equal(h.anchorEl.classList.contains('guide-progress-pop'), true);
  assert.equal(layer.querySelector('[data-guide="cheer"]').classList.contains('play'), true);
  // The early intro60sDone checkpoint waits for the SECOND collection line.
  assert.equal(calls.introScriptDone, 0, 'onIntroScriptDone must not fire after one catch');

  timers.runNext(); // 950ms → next-target pulse
  assert.equal(director.phase, 'secondPulse');
  assert.equal(calls.pulseNext, 1);
  assert.equal(nextEl.classList.contains('guide-focus-target'), true);

  // Second collection → GDD line 2.
  director.notifyPatch('p1', { found: ['p1-big', 'p1-m1'] }, p1State(['p1-big', 'p1-m1']));
  assert.equal(calls.say.some(([k]) => k === 'p1.blobLine2'), true);
  // The early checkpoint fires exactly once, right after the second line,
  // while the director is still active (outro/complete comes later).
  assert.equal(calls.introScriptDone, 1, 'onIntroScriptDone fires exactly once after two collections');
  assert.equal(director.active, true, 'guide stays active until the full outro');

  timers.runNext(); // release focus
  assert.equal(nextEl.classList.contains('guide-focus-target'), false);

  // Puzzle fully solved → outro → completion persists the flag once.
  director.notifyViewComplete();
  assert.equal(director.phase, 'outro');
  timers.runNext(); // 2100ms → complete
  assert.equal(director.active, false);
  assert.equal(director.phase, 'done');
  assert.equal(calls.finish, 1);
  assert.equal(layer.classList.contains('active'), false);
  assert.equal(layer.hidden, true);

  // A late patch after completion must not resurrect the director.
  director.notifyPatch('p1', { found: ['p1-big', 'p1-m1', 'p1-m2'] }, p1State(['p1-big', 'p1-m1', 'p1-m2']));
  assert.equal(calls.finish, 1);
  assert.equal(calls.introScriptDone, 1, 'early checkpoint must not fire again');
  director.cancel();
});

test('guide ignores progress patches before any station cue and tolerates unknown paintings', () => {
  const h = setupDirector();
  const { director } = h;
  director.start();
  // Gallery phase: patches are not accepted as catch beats.
  director.notifyPatch('p1', { found: ['p1-big'] }, p1State(['p1-big']));
  assert.equal(director.phase, 'gallery');
  // Unknown painting id is a no-op.
  director.notifyStation(0);
  h.timers.runNext();
  director.notifyPatch('nope', {}, createInitialState());
  assert.equal(director.phase, 'station');
  director.cancel();
});

test('pause suspends script timers and resume re-renders the current phase', () => {
  const h = setupDirector();
  const { director, timers, layer, galleryEl } = h;
  director.start();
  assert.ok(timers.pending >= 1);
  director.setPaused(true);
  assert.equal(director.paused, true);
  assert.equal(timers.pending, 0);
  assert.equal(layer.classList.contains('paused'), true);
  director.setPaused(false);
  assert.equal(director.paused, false);
  assert.equal(layer.classList.contains('paused'), false);
  // Resume re-enters the gallery cue and re-marks the target.
  assert.equal(galleryEl.classList.contains('guide-gallery-target'), true);
  assert.ok(timers.pending >= 1);
  director.cancel();
  assert.equal(layer.classList.contains('active'), false);
});

test('p1.blobLine1 is spoken exactly once across pause/resume cue re-runs', () => {
  const h = setupDirector();
  const { director, timers, calls } = h;
  const line1Calls = () => calls.say.filter(([key]) => key === 'p1.blobLine1');

  director.start();
  director.notifyStation(0);
  timers.runNext(); // 620 ms station cue -> applyStationCue says line 1
  assert.equal(line1Calls().length, 1);

  // Pause clears the script timers; resume re-runs the station cue via
  // renderCurrentAfterResume -> arm(applyStationCue, 0). The guard must keep
  // the line from being repeated (review P15).
  director.setPaused(true);
  director.setPaused(false);
  timers.runNext();
  assert.equal(line1Calls().length, 1, 'pause/resume must not re-say p1.blobLine1');

  // A full guide restart resets the guard and may say the line again.
  director.start();
  director.notifyStation(0);
  timers.runNext();
  assert.equal(line1Calls().length, 2, 'a new guide run may cue line 1 once more');
  director.cancel();
});

test('cancel tears down cues without calling onFinish', () => {
  const h = setupDirector();
  const { director, calls, layer } = h;
  director.start();
  director.cancel();
  assert.equal(director.active, false);
  assert.equal(calls.finish, 0);
  assert.equal(layer.classList.contains('active'), false);
});

test('shipped index.html wires the replay-guide settings button with a 60px hit target', () => {
  const html = readFileSync(path.join(here, '..', 'web', 'index.html'), 'utf8');
  assert.ok(html.includes('id="btn-replay-guide"'));
  assert.ok(html.includes('data-i18n="settings.replayGuide"'));
  const css = readFileSync(path.join(here, '..', 'web', 'style.css'), 'utf8');
  const rule = css.slice(css.indexOf('.guide-replay-btn {'), css.indexOf('}', css.indexOf('.guide-replay-btn {')));
  // The 60dp standard is expressed via the --hit token (defined as 60px).
  assert.match(css, /--hit:\s*60px/);
  assert.match(rule, /min-height:\s*(60px|var\(--hit\))/);
  // The self-hosted serif @font-face points at the committed subset.
  assert.match(css, /@font-face[\s\S]*?NotoSerifSC-subset\.woff2/);
});

test('second pulse re-anchors the pointer cue onto the next target', () => {
  const h = setupDirector();
  const { director, timers, overlay } = h;
  const pointerCalls = [];
  const originalShowPointer = overlay.showPointer.bind(overlay);
  overlay.showPointer = (el, placement) => {
    pointerCalls.push({ id: el?.dataset?.targetId ?? null, placement });
    return originalShowPointer(el, placement);
  };

  director.start();
  director.notifyStation(0);
  timers.runNext(); // 620ms station cue: pointer on p1-big, above
  assert.ok(pointerCalls.some((c) => c.id === 'p1-big' && c.placement === 'above'));

  director.notifyPatch('p1', { found: ['p1-big'] }, p1State(['p1-big']));
  timers.runNext(); // 950ms -> enterSecondPulse: pointer must move to p1-m1
  assert.equal(director.phase, 'secondPulse');
  assert.ok(
    pointerCalls.some((c) => c.id === 'p1-m1' && c.placement === 'above'),
    'pointer cue re-anchored to the next marker instead of lingering on the caught one',
  );
  director.cancel();
});

test('showPointer anchors the above cue from the real measured pointer box', () => {
  const h = setupDirector();
  const { layer, overlay } = h;
  const pointer = layer.querySelector('[data-guide="pointer"]');
  const target = doc.createElement('button');
  target.getBoundingClientRect = () => ({
    x: 348, y: 348, left: 348, top: 348, right: 408, bottom: 408, width: 60, height: 60,
  });
  // Real layout metrics for the place-above column-reverse stack.
  pointer.offsetWidth = 88;
  pointer.offsetHeight = 126;

  overlay.showPointer(target, 'above');
  // top = 348 - 126 - 18 (gap) = 204; left = 348 + 30 - 44 = 334.
  assert.equal(pointer.style.top, '204px');
  assert.equal(pointer.style.left, '334px');
  assert.ok(pointer.classList.contains('place-above'));
  assert.ok(pointer.classList.contains('show'));
});

test('gallery beat renders the localized "从 1 号开始：蒙娜丽莎" station label and hides it on station entry', () => {
  const h = setupDirector();
  const { director, layer } = h;
  const label = layer.querySelector('[data-guide="station-label"]');
  assert.ok(label, 'the guide layer ships a station-label node');

  director.start();
  assert.ok(label.classList.contains('show'), 'station label carries .show after start()');
  assert.match(label.textContent, /蒙娜丽莎/, 'label names painting 1 (Mona Lisa in zh)');
  assert.ok(label.textContent.includes('从 1 号开始'), `label uses gallery.cueStation1 copy: ${label.textContent}`);
  // The mini-DOM anchor has a zero rect: text/class are set without geometry.
  assert.equal(label.style.transform, '');

  // Choosing station 1 transitions to the station beat and removes the label.
  assert.equal(director.notifyStation(0), true);
  assert.equal(label.classList.contains('show'), false, 'station label hidden after notifyStation(0)');

  // A guide restart re-shows the nameplate for the gallery beat.
  director.start();
  assert.ok(label.classList.contains('show'));
  assert.match(label.textContent, /蒙娜丽莎/);
  director.cancel();
  assert.equal(label.classList.contains('show'), false, 'cancel deactivates the layer and clears the label');
});

test('showStationLabel centres the pill above the anchor button with a -100% upward translate', () => {
  const h = setupDirector();
  const { layer, overlay } = h;
  const label = layer.querySelector('[data-guide="station-label"]');
  const anchor = doc.createElement('button');
  anchor.getBoundingClientRect = () => ({
    x: 361, y: 636, left: 361, top: 636, right: 449, bottom: 698, width: 88, height: 62,
  });

  overlay.showStationLabel('从 1 号开始：蒙娜丽莎', anchor);
  // left = 361 + 88/2 = 405; top = 636 - 14 = 622; the pill is shifted by its
  // own width/height via translate(-50%, -100%) so it sits above the button.
  assert.equal(label.style.left, '405px');
  assert.equal(label.style.top, '622px');
  assert.equal(label.style.transform, 'translate(-50%, -100%)');
  assert.ok(label.classList.contains('show'));
  assert.equal(label.textContent, '从 1 号开始：蒙娜丽莎');

  overlay.hideStationLabel();
  assert.equal(label.classList.contains('show'), false);
});
