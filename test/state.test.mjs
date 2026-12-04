import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, SCHEMA_VERSION, createInitialState, freshPainting, starsForHints,
  setLanguage, updateSettings, setLastStation, addHint, recordWrongAttempts,
  patchPuzzleState, restartPainting, bumpSession, completePainting, restoredCount, totalStars,
  hasProgress, parseSave, serializeSave, loadGame, persistGame, clearSave,
  createLocalStorageAdapter,
} from '../web/state.mjs';
import { PAINTINGS, STATION_COUNT } from '../web/catalog.mjs';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

const NOW = '2026-12-04T10:00:00.000Z';

test('save key and schema version match the task contract', () => {
  assert.equal(SAVE_KEY, 'meme-museum:v1');
  assert.equal(SCHEMA_VERSION, 1);
});

test('fresh state has six painting records, default zh locale and safe settings', () => {
  const s = createInitialState({ now: NOW });
  assert.equal(s.schemaVersion, 1);
  assert.equal(s.language, 'zh-CN');
  assert.equal(Object.keys(s.paintings).length, STATION_COUNT);
  for (const p of PAINTINGS) {
    const rec = s.paintings[p.id];
    assert.equal(rec.status, 'available');
    assert.equal(rec.hintsUsed, 0);
    assert.equal(rec.bestStars, 0);
    assert.ok(rec.puzzleState.kind === p.kind);
  }
  assert.equal(s.settings.dwellMs, 600);
  assert.equal(s.settings.masterVolume, 0.8);
  assert.equal(s.settings.subtitles, true);
  assert.equal(s.certificates.length, 0);
});

test('stars derive from hint count and best stars are kept on replay', () => {
  assert.equal(starsForHints(0), 3);
  assert.equal(starsForHints(1), 2);
  assert.equal(starsForHints(2), 1);
  assert.equal(starsForHints(9), 1);
  let s = createInitialState({ now: NOW });
  s = addHint(s, 'p1', NOW);
  s = completePainting(s, 'p1', { durationMs: 180000, now: NOW });
  assert.equal(s.paintings.p1.bestStars, 2);
  assert.equal(s.paintings.p1.status, 'restored');
  assert.equal(s.certificates[0].id, 'cert.p1');
  // Replay with no hints keeps the historical best (3).
  s = restartPainting(s, 'p1');
  assert.equal(s.paintings.p1.bestStars, 2); // prior run had 1 hint -> 2 stars
  s = completePainting(s, 'p1', { durationMs: 120000, now: NOW });
  assert.equal(s.paintings.p1.bestStars, 3);
  assert.equal(s.paintings.p1.bestDurationMs, 120000);
  assert.equal(totalStars(s), 3);
});

test('completing all six appends the master certificate and flips allComplete', () => {
  let s = createInitialState({ now: NOW });
  for (const p of PAINTINGS) s = completePainting(s, p.id, { now: NOW });
  assert.equal(restoredCount(s), 6);
  assert.equal(totalStars(s), 18);
  assert.equal(s.gallery.allComplete, true);
  assert.ok(s.gallery.completedAt);
  assert.ok(s.certificates.some((c) => c.id === 'cert.all'));
  assert.equal(s.certificates.length, 7);
});

test('addHint and wrong attempts accumulate stats and move status to inProgress', () => {
  let s = createInitialState({ now: NOW });
  s = setLastStation(s, 'p2');
  assert.equal(s.gallery.lastStation, 'p2');
  assert.equal(s.paintings.p2.status, 'inProgress');
  s = addHint(s, 'p2', NOW);
  s = addHint(s, 'p2', NOW);
  s = recordWrongAttempts(s, 'p2');
  assert.equal(s.paintings.p2.hintsUsed, 2);
  assert.equal(s.paintings.p2.wrongAttempts, 1);
  assert.equal(s.stats.totalHintsUsed, 2);
  assert.equal(s.stats.totalWrongAttempts, 1);
  // Unknown ids are no-ops.
  assert.equal(addHint(s, 'nope'), s);
  assert.equal(recordWrongAttempts(s, 'nope'), s);
});

test('settings patch validates ranges and enum values', () => {
  let s = createInitialState();
  s = updateSettings(s, { masterVolume: 2, sfxVolume: -1, textScale: 2, dwellMs: 500, snapTurnDeg: 90, reducedMotion: true, subtitles: false });
  assert.equal(s.settings.masterVolume, 1);
  assert.equal(s.settings.sfxVolume, 0);
  assert.equal(s.settings.textScale, 1); // invalid enum keeps default
  assert.equal(s.settings.dwellMs, 600);
  assert.equal(s.settings.snapTurnDeg, 30);
  assert.equal(s.settings.reducedMotion, true);
  assert.equal(s.settings.subtitles, false);
  s = updateSettings(s, { textScale: 1.3, dwellMs: 1000, snapTurnDeg: 45 });
  assert.equal(s.settings.textScale, 1.3);
  assert.equal(s.settings.dwellMs, 1000);
  assert.equal(s.settings.snapTurnDeg, 45);
  s = setLanguage(s, 'en-US');
  assert.equal(s.language, 'en-US');
  assert.equal(setLanguage(s, 'fr-FR'), s);
});

test('puzzle state patches merge into the per-painting record', () => {
  let s = createInitialState();
  s = patchPuzzleState(s, 'p2', { step: 2, lit: ['S1', 'S2'] });
  assert.equal(s.paintings.p2.puzzleState.step, 2);
  assert.deepEqual(s.paintings.p2.puzzleState.lit, ['S1', 'S2']);
  assert.equal(s.paintings.p2.status, 'inProgress');
});

test('save round-trips through a storage adapter', () => {
  let s = createInitialState({ language: 'en-US', now: NOW });
  s = addHint(s, 'p3', NOW);
  s = completePainting(s, 'p3', { durationMs: 90000, now: NOW });
  s = updateSettings(s, { reducedMotion: true, dwellMs: 800 });
  const storage = memoryStorage();
  assert.equal(persistGame(s, storage), true);
  const loaded = loadGame(storage);
  assert.equal(loaded.corrupted, false);
  assert.deepEqual(loaded.state, parseSave(serializeSave(s)));
  assert.equal(loaded.state.language, 'en-US');
  assert.equal(loaded.state.paintings.p3.bestStars, 2);
  assert.equal(loaded.state.settings.reducedMotion, true);
  assert.equal(loaded.state.settings.dwellMs, 800);
});

test('corrupt JSON, wrong schema and oversized payloads reset to fresh', () => {
  const fresh = createInitialState({ now: NOW });
  assert.deepEqual(parseSave('{not json', { now: NOW }), fresh);
  assert.deepEqual(parseSave(JSON.stringify({ schemaVersion: 99 }), { now: NOW }), fresh);
  assert.deepEqual(parseSave('x'.repeat(200001), { now: NOW }), fresh);
  const storage = memoryStorage({ [SAVE_KEY]: '{broken' });
  const loaded = loadGame(storage);
  assert.equal(loaded.corrupted, true);
  assert.equal(loaded.state.schemaVersion, 1);
});

test('parseSave sanitises unknown painting ids and out-of-range stars', () => {
  const weird = JSON.stringify({
    schemaVersion: 1,
    language: 'zh-CN',
    paintings: {
      p1: { status: 'restored', bestStars: 9, hintsUsed: -3, restoredAt: NOW },
      p99: { status: 'restored' },
    },
    certificates: [{ id: 'cert.p1', stars: 5 }, { id: 'bogus' }],
  });
  const s = parseSave(weird);
  assert.equal(s.paintings.p1.bestStars, 3);
  assert.equal(s.paintings.p1.hintsUsed, 0);
  assert.equal(s.paintings.p1.status, 'restored');
  assert.equal(s.paintings.p99, undefined);
  assert.equal(s.certificates.length, 1);
  assert.equal(s.certificates[0].stars, 3);
});

test('parseSave bounds and filters puzzle progress arrays at the save boundary', () => {
  // A hand-edited / partially corrupt save must not grow HUD counters or dot
  // rows without bound: unknown ids are dropped, duplicates removed and the
  // length capped at the catalog target count.
  const bloated = JSON.stringify({
    schemaVersion: 1,
    paintings: {
      p1: {
        status: 'inProgress',
        puzzleState: {
          kind: 'find',
          found: ['p1-big', 'p1-big', 'p1-m1', 'ghost-id', 'p1-m2', 'p1-m3', 'p1-m4', 'extra-1', 'extra-2'],
        },
      },
      p2: {
        status: 'inProgress',
        puzzleState: { kind: 'sequence', step: 99, lit: ['S1', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'nope'] },
      },
      p3: {
        status: 'inProgress',
        puzzleState: {
          kind: 'tiles',
          lockedTiles: ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9'],
          placements: { t0: { col: 1, row: 2 }, bad: { col: 'x', row: 0 }, t1: { col: 0, row: 0 } },
        },
      },
    },
  });
  const s = parseSave(bloated);
  assert.deepEqual(s.paintings.p1.puzzleState.found,
    ['p1-big', 'p1-m1', 'p1-m2', 'p1-m3', 'p1-m4']);
  assert.equal(s.paintings.p1.puzzleState.found.length, PAINTINGS[0].targets);
  assert.equal(s.paintings.p2.puzzleState.step, PAINTINGS[1].targets); // clamped to 5
  assert.deepEqual(s.paintings.p2.puzzleState.lit, ['S1', 'S2', 'S3', 'S4', 'S5']);
  assert.equal(s.paintings.p3.puzzleState.lockedTiles.length, PAINTINGS[2].targets); // capped at 6
  assert.deepEqual(s.paintings.p3.puzzleState.lockedTiles, ['t0', 't1', 't2', 't3', 't4', 't5']);
  assert.deepEqual(s.paintings.p3.puzzleState.placements, {
    t0: { col: 1, row: 2 },
    t1: { col: 0, row: 0 },
  });
});

test('parseSave keeps every well-formed reducer-produced puzzle state round-trip equal', () => {
  let s = createInitialState({ now: NOW });
  s = patchPuzzleState(s, 'p1', { found: ['p1-big', 'p1-m1'] });
  s = patchPuzzleState(s, 'p2', { step: 3, lit: ['S1', 'S2', 'S3'] });
  s = patchPuzzleState(s, 'p5', { lockedTiles: ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'], placements: {} });
  const reparsed = parseSave(serializeSave(s));
  assert.deepEqual(reparsed.paintings.p1.puzzleState, s.paintings.p1.puzzleState);
  assert.deepEqual(reparsed.paintings.p2.puzzleState, s.paintings.p2.puzzleState);
  assert.deepEqual(reparsed.paintings.p5.puzzleState, s.paintings.p5.puzzleState);
});

test('clearSave removes the key and hasProgress reflects progress', () => {
  const storage = memoryStorage({ [SAVE_KEY]: '{}' });
  assert.equal(clearSave(storage), true);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(hasProgress(createInitialState()), false);
  let s = createInitialState();
  assert.equal(hasProgress(s), false);
  s = setLastStation(s, 'p1');
  assert.equal(hasProgress(s), true);
});

test('freshPainting builds the right puzzle shape per kind', () => {
  assert.deepEqual(freshPainting('find').puzzleState.found, []);
  assert.equal(freshPainting('sequence').puzzleState.step, 0);
  assert.deepEqual(freshPainting('tiles').puzzleState.lockedTiles, []);
});

test('restarting a restored painting re-enters the puzzle but keeps best stats and cert', () => {
  let s = createInitialState({ now: NOW });
  s = addHint(s, 'p2', NOW); // one hint -> 2 stars on completion
  s = completePainting(s, 'p2', { durationMs: 200000, now: NOW });
  assert.equal(s.paintings.p2.status, 'restored');
  assert.equal(s.paintings.p2.bestStars, 2);
  assert.equal(s.paintings.p2.certificateId, 'cert.p2');
  // The RestoredView "Restore Again" / pause restart must route back into the
  // puzzle (status inProgress + fresh puzzle state), not the static view.
  s = restartPainting(s, 'p2');
  const rec = s.paintings.p2;
  assert.equal(rec.status, 'inProgress');
  assert.equal(rec.hintsUsed, 0);
  assert.deepEqual(rec.puzzleState, { kind: 'sequence', step: 0, lit: [] });
  assert.equal(rec.bestStars, 2);
  assert.equal(rec.bestDurationMs, 200000);
  assert.equal(rec.certificateId, 'cert.p2');
  // A hint-free replay can improve the best rating to 3 stars.
  s = completePainting(s, 'p2', { durationMs: 120000, now: NOW });
  assert.equal(s.paintings.p2.bestStars, 3);
  assert.equal(s.paintings.p2.bestDurationMs, 120000);
  assert.equal(s.certificates.filter((c) => c.id === 'cert.p2').length, 1);
});

test('bumpSession increments the session counter used by hasProgress', () => {
  let s = createInitialState();
  assert.equal(s.stats.sessions, 1);
  assert.equal(hasProgress(s), false);
  s = bumpSession(s);
  assert.equal(s.stats.sessions, 2);
  assert.equal(hasProgress(s), true);
  assert.equal(bumpSession(s).stats.sessions, 3);
});

test('corrupt backups are pruned to the three newest keys', () => {
  const store = new Map();
  const ls = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
  };
  const adapter = createLocalStorageAdapter({ localStorage: ls });
  for (let i = 0; i < 6; i++) {
    // Timestamps sort chronologically; inject distinct stamps via the key.
    store.set(`${SAVE_KEY}:corrupt-2026-01-0${i + 1}T00-00-00-000Z`, '{}');
    adapter.backupCorrupt('{broken');
  }
  const corruptKeys = [...store.keys()].filter((k) => k.startsWith(`${SAVE_KEY}:corrupt-`));
  assert.ok(corruptKeys.length <= 3, `expected pruning to <=3, got ${corruptKeys.length}`);
});
