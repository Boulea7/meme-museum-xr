// input-keys.test.mjs — Item 4 keyboard seam for the edge turn buttons.
// Mounts the real createInputController against the mini-dom window/canvas
// stub and dispatches keydown events exactly like the browser router. The
// four snap-turn codes must route to onKey('turnLeft'|'turnRight'), and
// held-key auto-repeat events (e.repeat) must not produce extra turns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installMiniDom, MiniEvent } from './helpers/mini-dom.mjs';
import { createInputController } from '../web/input.mjs';

const env = installMiniDom({
  html: '<!doctype html><html><body><canvas id="museum-canvas"></canvas></body></html>',
});
const { doc, win } = env;

function keyEvent(code, { repeat = false } = {}) {
  const ev = new MiniEvent('keydown', { code, bubbles: true, cancelable: true });
  ev.repeat = repeat; // MiniEvent copies known fields; repeat is assigned.
  return ev;
}

function mountController() {
  const canvas = doc.createElement('canvas');
  const actions = [];
  const controller = createInputController({
    canvas,
    ringEl: null,
    pick: () => -1,
    onKey: (action, payload) => actions.push({ action, payload }),
  });
  return { canvas, actions, controller };
}

test('ArrowRight routes a single turnRight action', () => {
  const { actions, controller } = mountController();
  try {
    win.dispatchEvent(keyEvent('ArrowRight'));
    assert.deepEqual(actions, [{ action: 'turnRight', payload: null }]);
  } finally {
    controller.dispose();
  }
});

test('repeat keydown events for turn codes are dropped at the input layer', () => {
  const { actions, controller } = mountController();
  try {
    win.dispatchEvent(keyEvent('ArrowRight'));
    win.dispatchEvent(keyEvent('ArrowRight', { repeat: true }));
    win.dispatchEvent(keyEvent('ArrowRight', { repeat: true }));
    assert.equal(actions.length, 1);

    win.dispatchEvent(keyEvent('ArrowLeft'));
    win.dispatchEvent(keyEvent('ArrowLeft', { repeat: true }));
    assert.equal(actions.length, 2);
    assert.deepEqual(actions.map((a) => a.action), ['turnRight', 'turnLeft']);
  } finally {
    controller.dispose();
  }
});

test('A/D and the other turn codes route with the correct direction', () => {
  const { actions, controller } = mountController();
  try {
    for (const code of ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD']) {
      win.dispatchEvent(keyEvent(code));
    }
    assert.deepEqual(
      actions.map((a) => a.action),
      ['turnLeft', 'turnRight', 'turnLeft', 'turnRight'],
    );
    // Auto-repeat of the WASD turn codes is ignored too.
    win.dispatchEvent(keyEvent('KeyA', { repeat: true }));
    win.dispatchEvent(keyEvent('KeyD', { repeat: true }));
    assert.equal(actions.length, 4);
  } finally {
    controller.dispose();
  }
});

test('non-turn game keys still route through the same handler', () => {
  const { actions, controller } = mountController();
  try {
    win.dispatchEvent(keyEvent('Digit1'));
    win.dispatchEvent(keyEvent('KeyH'));
    win.dispatchEvent(keyEvent('Escape'));
    assert.deepEqual(actions, [
      { action: 'station', payload: 0 },
      { action: 'hint', payload: null },
      { action: 'escape', payload: null },
    ]);
  } finally {
    controller.dispose();
  }
});
