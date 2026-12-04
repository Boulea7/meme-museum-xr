// puzzle-subtitles.test.mjs — Item 3 wiring: wrong-order / wrong-spot branches
// must speak the dedicated split oops lines through the injected `say` channel
// (the same channel app.mjs routes to #subtitle-text + aria-live announce).
//
// The real sequence/tiles DOM views are mounted in the mini-dom stub; t is a
// recording wrapper around the real zh-CN dictionary so the assertions pin the
// shipped copy (not a hand-written replica), audio is a no-op Proxy and say is
// recorded. No network, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installMiniDom, MiniEvent } from './helpers/mini-dom.mjs';
import { translate } from '../web/i18n.mjs';
import { PAINTINGS } from '../web/catalog.mjs';
import { createSequenceView } from '../web/puzzles/sequence.mjs';
import { createTilesView, createTilePuzzle } from '../web/puzzles/tiles.mjs';
import { homeSlot } from '../web/puzzle.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const indexHtml = readFileSync(path.join(repoRoot, 'web', 'index.html'), 'utf8');
installMiniDom({ html: indexHtml, reducedMotion: true });
const doc = globalThis.document;

function makeHarness() {
  const tCalls = [];
  const sayCalls = [];
  const t = (key, vars) => {
    tCalls.push(key);
    return translate('zh-CN', key, vars);
  };
  // Any audio method is a no-op; the views only call optional methods.
  const audio = new Proxy({}, { get: (_target, prop) => (typeof prop === 'string' ? () => {} : undefined) });
  const say = (text, ms) => sayCalls.push({ text, ms });
  const haptic = () => {};
  const root = doc.createElement('div');
  doc.body.appendChild(root);
  return { tCalls, sayCalls, t, audio, say, haptic, root };
}

function keyEvent(key) {
  return new MiniEvent('keydown', { key, bubbles: true, cancelable: true });
}

test('sequence wrong press says blob.oops.sequence with the 2600 ms cue', () => {
  const p2 = PAINTINGS[1]; // Starry Night: five ordered lights S1..S5
  const h = makeHarness();
  createSequenceView({
    root: h.root, painting: p2, t: h.t, audio: h.audio, say: h.say,
    haptic: h.haptic, getLang: () => 'zh-CN',
  });

  const markers = h.root.querySelectorAll('.seq-marker');
  assert.equal(markers.length, 5);
  // DOM order follows the scripted entries S1..S5; S5 is wrong while S1 is next.
  markers[4].click();

  const expected = translate('zh-CN', 'blob.oops.sequence');
  assert.ok(h.tCalls.includes('blob.oops.sequence'), 't() must resolve the new sequence oops key');
  const cue = h.sayCalls.find((c) => c.text === expected);
  assert.ok(cue, `say must receive the sequence oops copy: ${JSON.stringify(h.sayCalls)}`);
  assert.equal(cue.ms, 2600);
  assert.match(cue.text, /顺序不对/);
  assert.match(cue.text, /不扣星/);
  // The generic legacy oops line must not be used for this branch.
  assert.ok(!h.sayCalls.some((c) => c.text === translate('zh-CN', 'blob.oops')));
});

test('tiles wrong keyboard placement says blob.oops.tiles with the 2600 ms cue', () => {
  const p3 = PAINTINGS[2]; // The Scream: 2 cols x 3 rows = 6 fragments
  const h = makeHarness();
  createTilesView({
    root: h.root, painting: p3, t: h.t, audio: h.audio, say: h.say,
    haptic: h.haptic, getLang: () => 'zh-CN',
  });

  // The view seeds its shuffle with seed 20261204; reproduce the same state to
  // learn the first tray piece's fixed home so we can drop it far away.
  const seeded = createTilePuzzle(p3, { seed: 20261204 });
  const firstId = seeded.trayOrder[0];
  const home = homeSlot(firstId, seeded);
  assert.ok(home, 'first tray tile has a home slot');

  const piece = h.root.querySelector(`.tile-piece[data-tile-id="${firstId}"]`);
  assert.ok(piece, `tray piece ${firstId} mounted`);

  // Enter picks the piece up at the default cursor centre (col=floor(2/2)=1,
  // row=floor(3/2)=1). Navigate to the grid corner farthest from its home.
  const target = {
    col: home.col === 0 ? 1 : 0,
    row: home.row === 0 ? 2 : 0,
  };
  piece.dispatchEvent(keyEvent('Enter')); // pickKeyboard at cursor centre (1,1)
  // Move the keyboard cursor from the centre (col=1,row=1) to the far corner.
  const colDelta = target.col - 1;
  const rowDelta = target.row - 1;
  for (let i = 0; i < Math.abs(colDelta); i += 1) {
    piece.dispatchEvent(keyEvent(colDelta > 0 ? 'ArrowRight' : 'ArrowLeft'));
  }
  for (let i = 0; i < Math.abs(rowDelta); i += 1) {
    piece.dispatchEvent(keyEvent(rowDelta > 0 ? 'ArrowDown' : 'ArrowUp'));
  }
  piece.dispatchEvent(keyEvent('Enter')); // dropKeyboard -> wrong cell

  const expected = translate('zh-CN', 'blob.oops.tiles');
  assert.ok(h.tCalls.includes('blob.oops.tiles'), 't() must resolve the new tiles oops key');
  const cue = h.sayCalls.find((c) => c.text === expected);
  assert.ok(cue, `say must receive the tiles oops copy: ${JSON.stringify(h.sayCalls)}`);
  assert.equal(cue.ms, 2600);
  assert.match(cue.text, /位置不对/);
  assert.match(cue.text, /淡淡的影子/);
});
