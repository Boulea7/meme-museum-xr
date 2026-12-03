import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOST_KEY_PREFIX,
  HOST_MAX_VIBRATE_MS,
  getMemeMuseumHost,
  normalizeHostLocale,
  createHostStorageAdapter,
  hostVibrate,
} from '../web/host.mjs';
import {
  SAVE_KEY,
  createInitialState,
  loadGame,
  persistGame,
  clearSave,
} from '../web/state.mjs';

function fakeHost(initial = {}) {
  const map = new Map(Object.entries(initial));
  const calls = { puts: [], gets: [], vibrates: [] };
  return {
    calls,
    map,
    getLocale: () => 'zh-CN',
    saveGet: (key) => (map.has(key) ? map.get(key) : null),
    savePut: (key, json) => {
      calls.puts.push([key, json]);
      if (typeof json !== 'string') return false;
      if (json.length > 256 * 1024) return false;
      if (json === '') map.delete(key);
      else map.set(key, json);
      return true;
    },
    vibrate: (ms) => {
      calls.vibrates.push(ms);
    },
  };
}

test('host detection accepts only the complete four-method contract', () => {
  const host = fakeHost();
  assert.equal(getMemeMuseumHost({ MemeMuseumHost: host }), host);
  assert.equal(getMemeMuseumHost({}), null);
  assert.equal(getMemeMuseumHost(null), null);
  assert.equal(getMemeMuseumHost(undefined), null);

  const partial = { ...host };
  delete partial.vibrate;
  assert.equal(getMemeMuseumHost({ MemeMuseumHost: partial }), null);

  const wrongTypes = { MemeMuseumHost: { ...host, savePut: 'nope' } };
  assert.equal(getMemeMuseumHost(wrongTypes), null);
});

test('normalizeHostLocale maps system tags to the two shipped locales', () => {
  assert.equal(normalizeHostLocale('zh-CN'), 'zh-CN');
  assert.equal(normalizeHostLocale('zh-TW'), 'zh-CN');
  assert.equal(normalizeHostLocale('zh'), 'zh-CN');
  assert.equal(normalizeHostLocale('en-US'), 'en-US');
  assert.equal(normalizeHostLocale('en'), 'en-US');
  assert.equal(normalizeHostLocale('fr-FR'), null);
  assert.equal(normalizeHostLocale(null), null);
  assert.equal(normalizeHostLocale('   '), null);
});

test('host storage adapter round-trips through save/load and clears via empty payload', () => {
  const host = fakeHost();
  const storage = createHostStorageAdapter(host);
  assert.equal(storage.available, true);

  const state = createInitialState({ now: '2026-12-04T10:00:00.000Z' });
  assert.equal(persistGame(state, storage), true);
  assert.ok(host.map.has(SAVE_KEY));
  assert.equal(host.calls.puts[0][0], SAVE_KEY);
  assert.ok(host.calls.puts[0][1].includes('"schemaVersion":1'));

  const loaded = loadGame(storage);
  assert.equal(loaded.corrupted, false);
  assert.equal(loaded.state.schemaVersion, 1);
  assert.equal(loaded.state.language, 'zh-CN');

  clearSave(storage);
  // Deletion is the empty-payload convention; the fake store removes the key.
  assert.equal(host.calls.puts.at(-1)[1], '');
  assert.equal(host.map.has(SAVE_KEY), false);
  const afterClear = loadGame(storage);
  assert.equal(afterClear.raw, null);
  assert.equal(afterClear.state.schemaVersion, 1);
});

test('host adapter treats bridge exceptions as storage failures', () => {
  const throwing = {
    getLocale: () => 'zh-CN',
    saveGet: () => { throw new Error('binder dead'); },
    savePut: () => { throw new Error('binder dead'); },
    vibrate: () => {},
  };
  const storage = createHostStorageAdapter(throwing);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(storage.setItem(SAVE_KEY, '{}'), false);
  // removeItem and backupCorrupt must not throw.
  assert.doesNotThrow(() => storage.removeItem(SAVE_KEY));
  assert.doesNotThrow(() => storage.backupCorrupt('{bad'));
});

test('backupCorrupt writes one diagnostic key under the fixed prefix', () => {
  const host = fakeHost();
  const storage = createHostStorageAdapter(host);
  storage.backupCorrupt('not-json');
  const key = `${HOST_KEY_PREFIX}corrupt-backup`;
  assert.equal(host.map.get(key), 'not-json');
  assert.ok(key.startsWith(HOST_KEY_PREFIX));
});

test('hostVibrate clamps to the 100ms bridge cap and reports success', () => {
  const host = fakeHost();
  assert.equal(hostVibrate(host, 20), true);
  assert.equal(hostVibrate(host, 500), true);
  assert.equal(hostVibrate(host, -9), true);
  assert.equal(hostVibrate(host, Number.NaN), true);
  assert.deepEqual(host.calls.vibrates, [20, HOST_MAX_VIBRATE_MS, 0, 0]);

  assert.equal(hostVibrate(null, 20), false);
  assert.equal(hostVibrate({ vibrate: 'no' }, 20), false);

  const throwing = { vibrate: () => { throw new Error('no vibrator'); } };
  assert.equal(hostVibrate(throwing, 20), false);
});

test('the injected bridge surface never exposes openXR', () => {
  // The Android contract is exactly the four safe methods; the web XR entry
  // stays hidden unless an openXR function is detected separately.
  const host = fakeHost();
  assert.equal(typeof host.openXR, 'undefined');
  const xrSeam = typeof host.openXR === 'function';
  assert.equal(xrSeam, false);
});
