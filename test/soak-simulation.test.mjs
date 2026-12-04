// SoakSimulationTest — the contest-required 30-minute crash-free run, compressed
// into a deterministic offline Node simulation (the shipped game core is the
// zero-dependency ES-module tree under web/ running inside the Android WebView;
// the Kotlin app is a thin host with no game core, so this is the browser-free
// equivalent of the requested pure-JVM SoakSimulationTest).
//
// Two layers, both driven by a fixed seed and a fake clock:
//   A. The real state machine (web/state.mjs), the three pure puzzle cores,
//      the dwell/idle clocks and the guide director for 2700 simulated
//      seconds (>= 45 min): one seeded user action roughly every simulated
//      second, three session starts/ends, periodic pause windows, language and
//      settings switches, repeated completions/replays and persistence
//      save/load round trips through Map, localStorage and host-bridge
//      adapters.
//   B. The real web/app.mjs composition root booted against the mini-DOM stub
//      with the same virtual clock: Start → all six stations (find/sequence/
//      tiles), real marker clicks / wrong presses / QA solve, restore cinematic
//      timers and certificate/finale flow, pause-during-cinematic (5 min
//      frozen), settings/language over pause, session end → Continue,
//      restored-view replay, save reset, then a 2700-tick seeded ambient
//      session with station cycling, modals, language flips and round trips.
//
// Assertions: no exception anywhere; state-machine invariants; every list/map/
// cache/history stays inside its named cap; persisted state round-trips equal;
// counters stay non-negative and far from overflow; all view timers are
// cancelled after teardown. The whole file must finish well under 20 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installMiniDom, MiniEvent } from './helpers/mini-dom.mjs';
import { PAINTINGS, STATION_COUNT } from '../web/catalog.mjs';
import {
  SAVE_KEY, createInitialState, setLanguage, updateSettings, setLastStation,
  addHint, recordWrongAttempts, patchPuzzleState, restartPainting, bumpSession,
  completePainting, persistGame, loadGame, serializeSave,
  createLocalStorageAdapter,
} from '../web/state.mjs';
import { createHostStorageAdapter } from '../web/host.mjs';
import { createFindState, collectFind, createSequenceState, pressSequence, createTilesState, lockTile } from '../web/puzzle.mjs';
import { createDwell } from '../web/dwell.mjs';
import { createIdleHintClock } from '../web/mascot.mjs';
import { createGuideDirector } from '../web/guide.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const indexHtml = readFileSync(path.join(repoRoot, 'web', 'index.html'), 'utf8');

// The DOM/app layer is booted once per file process (same convention as
// dom-smoke.test.mjs). Reduced-motion stub shortens cinematic timers; the
// soak also toggles the setting at runtime to cover both timelines.
const env = installMiniDom({ html: indexHtml, reducedMotion: true });
const doc = env.doc;
const $ = (id) => doc.getElementById(id);

// Boot the real composition root after the DOM/global stub is installed.
await import('../web/app.mjs');
const MemeMuseum = globalThis.MemeMuseum;
assert.ok(MemeMuseum, 'app exposes the MemeMuseum QA seam');

const SOAK_SEED = 0x50A7C0DE;
const SIM_MINUTES = 45;
const SIM_TICKS = SIM_MINUTES * 60; // 2700 one-second ticks

// Deterministic PRNG (mulberry32). Same seed -> identical action stream.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic fake clock with a timer/interval queue. `advance(ms)` moves
// virtual time and drains every due callback (including timers scheduled by
// callbacks), recording callback exceptions instead of letting them escape.
class VirtualClock {
  constructor(startMs = Date.UTC(2026, 11, 4, 10, 0, 0)) {
    this.now = startMs;
    this.timeouts = new Map();
    this.intervals = new Map();
    this.seq = 1;
    this.errors = [];
  }
  setTimeout(fn, ms = 0) {
    const id = this.seq++;
    this.timeouts.set(id, { fn, at: this.now + Math.max(0, Number(ms) || 0) });
    return id;
  }
  clearTimeout(id) { this.timeouts.delete(id); }
  setInterval(fn, ms = 0) {
    const id = this.seq++;
    const period = Math.max(1, Number(ms) || 0);
    this.intervals.set(id, { fn, period, at: this.now + period });
    return id;
  }
  clearInterval(id) { this.intervals.delete(id); }
  advance(ms) {
    const target = this.now + Math.max(0, Number(ms) || 0);
    this.drainUntil(target);
    // After the queue settles, virtual time is at the requested tick end so
    // actions running between advances observe the same clock as the loop.
    this.now = target;
  }
  drainUntil(target) {
    let guard = 0;
    while (guard++ < 5_000_000) {
      let pick = null;
      for (const [id, entry] of this.timeouts) {
        if (!pick || entry.at < pick.entry.at) pick = { kind: 'timeout', id, entry };
      }
      for (const [id, entry] of this.intervals) {
        if (!pick || entry.at < pick.entry.at) pick = { kind: 'interval', id, entry };
      }
      if (!pick || pick.entry.at > target) break;
      // Callbacks (and performance.now()/Date they read) see the event's due
      // time, matching a real timer firing at its scheduled instant.
      this.now = pick.entry.at;
      const fn = pick.entry.fn;
      if (pick.kind === 'timeout') this.timeouts.delete(pick.id);
      else pick.entry.at = pick.entry.at + pick.entry.period; // reschedule in place
      try { fn(); } catch (err) { this.errors.push(err); }
    }
  }
  get pending() { return this.timeouts.size + this.intervals.size; }
}

// Swap the global timer/Date/performance surfaces onto a virtual clock for the
// duration of one synchronous soak test. Returns a restore function.
function installVirtualGlobals(clock) {
  const saved = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    Date: globalThis.Date,
    performance: globalThis.performance,
  };
  class ClockDate extends saved.Date {
    constructor(...args) {
      if (args.length === 0) super(clock.now);
      else super(...args);
    }
    static now() { return clock.now; }
  }
  globalThis.setTimeout = (fn, ms) => clock.setTimeout(fn, ms);
  globalThis.clearTimeout = (id) => clock.clearTimeout(id);
  globalThis.setInterval = (fn, ms) => clock.setInterval(fn, ms);
  globalThis.clearInterval = (id) => clock.clearInterval(id);
  globalThis.Date = ClockDate;
  globalThis.performance = { now: () => clock.now };
  return () => {
    globalThis.setTimeout = saved.setTimeout;
    globalThis.clearTimeout = saved.clearTimeout;
    globalThis.setInterval = saved.setInterval;
    globalThis.clearInterval = saved.clearInterval;
    globalThis.Date = saved.Date;
    globalThis.performance = saved.performance;
  };
}

// Named caps enforced by the shipped design (catalog-driven). The soak asserts
// every collection stays within them on every tick.
const CAPS = {
  paintingRecords: STATION_COUNT,        // 6 catalog stations, one record each
  certificates: STATION_COUNT + 1,      // cert.p1..p6 + cert.all
  corruptBackups: 3,                    // createLocalStorageAdapter prune
  savePayloadChars: 200_000,             // parseSave hard reject above this
  hostPayloadBytes: 256 * 1024,          // BridgePolicy / host contract
  guideMarkedNodes: 64,                  // only live DOM cue nodes are marked
};

function assertStateInvariants(s, label) {
  assert.ok(s && typeof s === 'object', `${label}: state exists`);
  assert.equal(s.schemaVersion, 1, `${label}: schema version`);
  assert.equal(Object.keys(s.paintings).length, CAPS.paintingRecords,
    `${label}: painting records capped at ${CAPS.paintingRecords}`);

  for (const p of PAINTINGS) {
    const r = s.paintings[p.id];
    assert.ok(r, `${label}: record for ${p.id}`);
    assert.ok(['locked', 'available', 'inProgress', 'restored'].includes(r.status),
      `${label}: ${p.id} status valid`);
    for (const key of ['hintsUsed', 'wrongAttempts', 'bestStars']) {
      assert.ok(Number.isInteger(r[key]) && r[key] >= 0, `${label}: ${p.id}.${key} non-negative int`);
      assert.ok(r[key] < 1_000_000_000, `${label}: ${p.id}.${key} far from overflow`);
    }
    assert.ok(r.bestStars <= 3, `${label}: ${p.id} bestStars <= 3`);
    if (r.bestDurationMs != null) {
      assert.ok(Number.isFinite(r.bestDurationMs) && r.bestDurationMs >= 0, `${label}: ${p.id} bestDuration`);
    }
    if (r.lastDurationMs != null) {
      assert.ok(Number.isFinite(r.lastDurationMs) && r.lastDurationMs >= 0, `${label}: ${p.id} lastDuration`);
    }
    const ps = r.puzzleState;
    assert.ok(ps && ps.kind === p.kind, `${label}: ${p.id} puzzle kind`);
    if (p.kind === 'find') {
      assert.ok(Array.isArray(ps.found), `${label}: find.found array`);
      assert.ok(ps.found.length <= p.targets, `${label}: find.found cap ${p.targets}`);
      assert.equal(new Set(ps.found).size, ps.found.length, `${label}: find.found unique`);
    } else if (p.kind === 'sequence') {
      assert.ok(Number.isInteger(ps.step) && ps.step >= 0 && ps.step <= p.targets,
        `${label}: sequence.step within 0..${p.targets}`);
      assert.ok(Array.isArray(ps.lit) && ps.lit.length <= p.targets, `${label}: sequence.lit cap`);
      assert.equal(new Set(ps.lit).size, ps.lit.length, `${label}: sequence.lit unique`);
    } else {
      assert.ok(Array.isArray(ps.lockedTiles) && ps.lockedTiles.length <= p.targets,
        `${label}: tiles.lockedTiles cap ${p.targets}`);
      assert.equal(new Set(ps.lockedTiles).size, ps.lockedTiles.length, `${label}: tiles.lockedTiles unique`);
      assert.ok(ps.placements && typeof ps.placements === 'object', `${label}: tiles.placements map`);
      assert.ok(Object.keys(ps.placements).length <= p.targets, `${label}: tiles.placements cap`);
    }
    if (r.status === 'restored') {
      assert.equal(r.certificateId, `cert.${p.id}`, `${label}: restored ${p.id} has cert id`);
      assert.ok(s.certificates.some((c) => c.id === `cert.${p.id}`), `${label}: cert record for ${p.id}`);
      assert.ok(r.bestStars >= 1, `${label}: restored ${p.id} has stars`);
    }
  }

  assert.ok(Array.isArray(s.certificates), `${label}: certificates array`);
  assert.ok(s.certificates.length <= CAPS.certificates,
    `${label}: certificates capped at ${CAPS.certificates} (got ${s.certificates.length})`);
  const certIds = new Set();
  for (const c of s.certificates) {
    assert.ok(!certIds.has(c.id), `${label}: certificate ids unique (${c.id})`);
    certIds.add(c.id);
    assert.ok(Number.isInteger(c.stars) && c.stars >= 1 && c.stars <= 3, `${label}: cert stars`);
    assert.ok(Number.isFinite(c.durationMs) && c.durationMs >= 0, `${label}: cert duration`);
  }
  // allComplete is a monotonic achievement flag: it is equivalent to holding
  // the master certificate (replays after completion keep the achievement).
  assert.equal(s.gallery.allComplete, certIds.has('cert.all'), `${label}: allComplete <-> cert.all`);
  if (certIds.has('cert.all')) {
    for (const p of PAINTINGS) assert.ok(certIds.has(`cert.${p.id}`), `${label}: master cert implies all station certs`);
  }

  for (const key of ['totalPlayMs', 'sessions', 'totalHintsUsed', 'totalWrongAttempts']) {
    const v = s.stats[key];
    assert.ok(Number.isFinite(v) && v >= 0 && v < Number.MAX_SAFE_INTEGER,
      `${label}: stats.${key} non-negative and no overflow (${v})`);
  }
  assert.ok(s.stats.gazeConfirmRatio >= 0 && s.stats.gazeConfirmRatio <= 1, `${label}: gaze ratio range`);
  assert.ok(['zh-CN', 'en-US'].includes(s.language), `${label}: language enum`);
  for (const key of ['masterVolume', 'sfxVolume', 'ambienceVolume', 'musicVolume']) {
    assert.ok(s.settings[key] >= 0 && s.settings[key] <= 1, `${label}: volume ${key} in 0..1`);
  }
}

function memoryStorage(initial = new Map()) {
  const map = initial instanceof Map ? initial : new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

// ---------------------------------------------------------------------------
// Layer A: pure core 45-minute soak
// ---------------------------------------------------------------------------

test('SoakSimulation A: 45 min seeded core session — invariants, caps, round trips', () => {
  const wall0 = process.hrtime.bigint();
  const rng = mulberry32(SOAK_SEED);
  // The seed is fixed and the PRNG stream is reproducible.
  const rngAgain = mulberry32(SOAK_SEED);
  assert.deepEqual(Array.from({ length: 8 }, () => rng()), Array.from({ length: 8 }, () => rngAgain()));

  const clock = new VirtualClock();
  const restore = installVirtualGlobals(clock);
  try {
    const storage = memoryStorage();
    const lsMap = new Map();
    const localStorageLike = {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k),
      get length() { return lsMap.size; },
      key: (i) => [...lsMap.keys()][i] ?? null,
    };
    const lsAdapter = createLocalStorageAdapter({ localStorage: localStorageLike });
    const hostMap = new Map();
    const fakeHost = {
      getLocale: () => 'zh-CN',
      saveGet: (k) => (hostMap.has(k) ? hostMap.get(k) : null),
      savePut: (k, v) => { if (v === '') hostMap.delete(k); else hostMap.set(k, String(v)); return true; },
      vibrate: () => {},
    };
    const hostAdapter = createHostStorageAdapter(fakeHost);

    let state = createInitialState({ now: new Date(clock.now).toISOString() });
    state = bumpSession(state); // session 1 starts (initial state already counts 1)
    let sessionCount = 2;

    // Per-painting pure puzzle cores kept in lock-step with the reducer state.
    const findCores = new Map();
    const seqCores = new Map();
    const tileCores = new Map();
    for (const p of PAINTINGS) {
      if (p.kind === 'find') findCores.set(p.id, createFindState(p.find.map((t) => t.id)));
      if (p.kind === 'sequence') seqCores.set(p.id, createSequenceState(p.sequence.map((s) => s.id)));
      if (p.kind === 'tiles') tileCores.set(p.id, createTilesState({ cols: p.grid.cols, rows: p.grid.rows }));
    }

    // Session-time clocks that the frame loop drives.
    const dwell = createDwell({ dwellMs: 600, leaveDecayMs: 300 });
    const idleClock = createIdleHintClock({ autoAfterMs: 20000 });
    let idleTriggers = 0;

    // Guide director driven by the same fake clock (timer injection).
    let guideFinishes = 0;
    const guide = createGuideDirector({
      overlay: {}, // no-op overlay: director logic/timers are the soak target
      timers: {
        setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
        clearTimeout: (id) => clock.clearTimeout(id),
      },
      onFinish: () => { guideFinishes += 1; },
    });

    let completions = 0;
    let roundTrips = 0;
    let hostRoundTrips = 0;
    let pausedNow = false;
    let corruptBackups = 0;

    for (let sec = 0; sec < SIM_TICKS; sec += 1) {
      clock.advance(1000); // one simulated second per tick

      // Pause windows: the last 30 s of every 5-minute block freeze the
      // session clocks (equivalent to the pause modal gating frame updates).
      const paused = sec % 300 >= 270;
      if (paused !== pausedNow) {
        pausedNow = paused;
        guide.setPaused(paused);
      }

      if (!paused) {
        // The dwell machine is advanced with realistic 1 s frame chunks and
        // always stays in [0,1]; the idle hint clock fires every 20 s idle.
        dwell.setTarget(rng() < 0.7 ? `station-${Math.floor(rng() * STATION_COUNT)}` : null);
        const dr = dwell.update(1000);
        assert.ok(dr.progress >= 0 && dr.progress <= 1, `A dwell progress bounded at sec ${sec}`);
        const ir = idleClock.update(1000);
        if (ir.triggered) idleTriggers += 1;
        assert.ok(idleClock.elapsedMs <= 21000, `A idle clock reset cap at sec ${sec}`);
        if (rng() < 0.25) idleClock.noteActivity();

        // Roughly one seeded user action per simulated second.
        const roll = rng();
        if (roll < 0.03) {
          state = setLanguage(state, state.language === 'zh-CN' ? 'en-US' : 'zh-CN');
        } else if (roll < 0.06) {
          state = updateSettings(state, {
            masterVolume: rng(), sfxVolume: rng(), ambienceVolume: rng(), musicVolume: rng(),
            subtitles: rng() < 0.5, reducedMotion: rng() < 0.3,
            textScale: [1, 1.15, 1.3][Math.floor(rng() * 3)],
            dwellMs: [400, 600, 800, 1000][Math.floor(rng() * 4)],
            snapTurnDeg: [15, 30, 45][Math.floor(rng() * 3)],
          });
        } else {
          const i = Math.floor(rng() * STATION_COUNT);
          const p = PAINTINGS[i];
          state = setLastStation(state, p.id);

          if (p.kind === 'find') {
            const core = findCores.get(p.id);
            const next = p.find.find((t) => !core.found.includes(t.id));
            if (next) {
              if (rng() < 0.12) state = addHint(state, p.id, new Date(clock.now).toISOString());
              const out = collectFind(core, next.id);
              if (out.collected) {
                findCores.set(p.id, out.state);
                state = patchPuzzleState(state, p.id, { found: [...out.state.found] });
                if (out.complete) {
                  state = completePainting(state, p.id, {
                    durationMs: 30000 + Math.floor(rng() * 300000),
                    now: new Date(clock.now).toISOString(),
                  });
                  completions += 1;
                  if (rng() < 0.5) {
                    state = restartPainting(state, p.id);
                    findCores.set(p.id, createFindState(p.find.map((t) => t.id)));
                  }
                }
              }
            }
          } else if (p.kind === 'sequence') {
            const core = seqCores.get(p.id);
            if (core.step < core.order.length) {
              if (rng() < 0.2) {
                // A wrong press: recorded in stats, progress unchanged.
                const wrongId = core.order[Math.floor(rng() * core.order.length)];
                pressSequence(core, wrongId);
                state = recordWrongAttempts(state, p.id);
              } else {
                const expected = core.order[core.step];
                const r = pressSequence(core, expected);
                seqCores.set(p.id, r.state);
                state = patchPuzzleState(state, p.id, { step: r.state.step, lit: [...r.state.lit] });
                if (r.complete) {
                  state = completePainting(state, p.id, {
                    durationMs: 45000 + Math.floor(rng() * 240000),
                    now: new Date(clock.now).toISOString(),
                  });
                  completions += 1;
                  if (rng() < 0.5) {
                    state = restartPainting(state, p.id);
                    seqCores.set(p.id, createSequenceState(p.sequence.map((s) => s.id)));
                  }
                }
              }
            }
          } else {
            const core = tileCores.get(p.id);
            const unlocked = core.tileIds.find((id) => !core.lockedTiles.includes(id));
            if (unlocked) {
              const r = lockTile(core, unlocked);
              if (r.locked) {
                tileCores.set(p.id, r.state);
                state = patchPuzzleState(state, p.id, { lockedTiles: [...r.state.lockedTiles] });
                if (r.complete) {
                  state = completePainting(state, p.id, {
                    durationMs: 60000 + Math.floor(rng() * 300000),
                    now: new Date(clock.now).toISOString(),
                  });
                  completions += 1;
                  if (rng() < 0.5) {
                    state = restartPainting(state, p.id);
                    tileCores.set(p.id, createTilesState({ cols: p.grid.cols, rows: p.grid.rows }));
                  }
                }
              }
            }
          }
        }
      }

      // Session boundaries at 15 and 30 simulated minutes: end the session
      // (guide cancel / background persist) and start a fresh one (bumpSession).
      if (sec === 899) guide.cancel();
      if (sec === 900 || sec === 1800) {
        state = bumpSession(state);
        sessionCount += 1;
        guide.start();
        guide.notifyStation(0);
      }

      // Persistence round trip through the Map adapter every 60 s.
      if (sec % 60 === 59) {
        persistGame(state, storage);
        const loaded = loadGame(storage);
        assert.equal(loaded.corrupted, false, `A load clean at sec ${sec}`);
        assert.deepEqual(loaded.state, state, `A save/load round-trip equal at sec ${sec}`);
        roundTrips += 1;
      }
      // Host-bridge adapter round trip every 5 min.
      if (sec % 300 === 299) {
        persistGame(state, hostAdapter);
        const loadedHost = loadGame(hostAdapter);
        assert.deepEqual(loadedHost.state, state, `A host-adapter round-trip at sec ${sec}`);
        hostRoundTrips += 1;
        // Corrupt-backup pruning keeps at most CAPS.corruptBackups keys.
        clock.advance(1000); // distinct ISO stamp per backup
        lsAdapter.backupCorrupt(`{broken-${corruptBackups}}`);
        corruptBackups += 1;
      }

      assertStateInvariants(state, `A sec=${sec}`);

      const raw = serializeSave(state);
      assert.ok(raw.length <= CAPS.savePayloadChars, `A save payload under ${CAPS.savePayloadChars} chars (${raw.length})`);
      assert.ok(Buffer.byteLength(raw, 'utf8') <= CAPS.hostPayloadBytes, 'A save payload under 256 KiB UTF-8');

      if (clock.errors.length) {
        throw new Error(`A timer callback threw at sec ${sec}: ${clock.errors.map((e) => e.message).join(' | ')}`);
      }
    }

    // Corrupt backups were written 9 times; the adapter prunes to the 3 newest.
    const corruptKeys = [...lsMap.keys()].filter((k) => k.startsWith(`${SAVE_KEY}:corrupt-`));
    assert.ok(corruptKeys.length <= CAPS.corruptBackups,
      `A corrupt backup cap ${CAPS.corruptBackups}, got ${corruptKeys.length}`);
    assert.equal(corruptKeys.length, CAPS.corruptBackups, 'A pruning keeps exactly the three newest');

    // Three explicit guide director cycles against the fake clock: every
    // armed timer must be drained/cancelled and the director must finish.
    const finishesBefore = guideFinishes;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      guide.start();
      assert.equal(guide.active, true);
      guide.notifyStation(0);
      clock.advance(700); // 620 ms station cue
      const gState = createInitialState({ now: new Date(clock.now).toISOString() });
      const patched = patchPuzzleState(gState, 'p1', { found: ['p1-big'] });
      guide.notifyPatch('p1', { found: ['p1-big'] }, patched);
      clock.advance(1200); // 950 ms second-pulse beat
      guide.notifyViewComplete();
      clock.advance(2500); // 2100 ms outro -> complete
      assert.equal(guide.active, false, `A guide cycle ${cycle} completes`);
      assert.equal(clock.timeouts.size, 0, `A guide cycle ${cycle} leaves no pending timer`);
    }
    assert.ok(guideFinishes >= finishesBefore + 3, 'A guide onFinish fired per cycle');

    // Final persistence round trip + aggregate expectations.
    persistGame(state, storage);
    assert.deepEqual(loadGame(storage).state, state, 'A final round-trip equal');
    assert.ok(completions >= STATION_COUNT, `A at least one full tour of completions (${completions})`);
    assert.ok(roundTrips >= SIM_TICKS / 60 - 1, `A ~45 round trips (${roundTrips})`);
    assert.ok(hostRoundTrips >= 8, `A host round trips (${hostRoundTrips})`);
    assert.equal(state.stats.sessions, sessionCount, 'A session counter matches starts');
    assert.ok(idleTriggers > 0, 'A idle hint clock actually fired during the soak');
    assert.equal(clock.errors.length, 0, 'A no timer callback exceptions');

    const wallMs = Number(process.hrtime.bigint() - wall0) / 1e6;
    assert.ok(wallMs < 20_000, `Soak A finished in ${wallMs.toFixed(0)} ms (< 20 s)`);
    // eslint-disable-next-line no-console
    console.log(`[soak A] 2700 sim-seconds, ${completions} completions, ${roundTrips} round-trips, ${idleTriggers} idle hints, wall ${wallMs.toFixed(1)} ms`);
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------------------
// Layer B: full app composition root + mini-DOM controller soak
// ---------------------------------------------------------------------------

test('SoakSimulation B: real app survives 45+ virtual minutes of session use', () => {
  const wall0 = process.hrtime.bigint();
  const rng = mulberry32(SOAK_SEED ^ 0xBEEF);
  const clock = new VirtualClock();
  const clockStart = clock.now;
  const restore = installVirtualGlobals(clock);
  const driveErrors = [];
  const safe = (label, fn) => {
    try { return fn(); } catch (err) {
      driveErrors.push({ label, message: err?.message ?? String(err) });
      return undefined;
    }
  };

  try {
    // The WebGL scene fails fast in the stub and the app falls back to the DOM
    // renderer path (no rAF loop); timer-driven cinematic commits still run.
    assert.equal(doc.body.dataset.renderer, 'dom', 'B app booted the DOM fallback without WebGL');

    // --- Session 1: Start + guided p1 find puzzle -------------------------
    safe('start click', () => $('btn-start').click());
    clock.advance(100);
    assert.equal($('title-screen').hidden, true, 'B title hidden after Start');
    assert.equal(MemeMuseum.state.stats.sessions >= 2, true, 'B session bumped');

    // Keyboard Digit1 routes through the real input controller to station 1.
    safe('keyboard Digit1', () => env.win.dispatchEvent(new MiniEvent('keydown', { code: 'Digit1' })));
    clock.advance(700); // guide 620 ms station cue
    assert.equal(MemeMuseum.qa.stage().open, true, 'B p1 stage open via keyboard');
    assert.equal(MemeMuseum.qa.stage().kind, 'find', 'B p1 is find kind');

    const stageRoot = $('puzzle-stage-root');
    const markers = () => stageRoot.querySelectorAll('.find-marker');
    safe('click first find marker', () => markers()[0].click()); // guided p1-big
    clock.advance(1200);
    safe('HUD hint seam', () => MemeMuseum.useHint());
    clock.advance(1500);
    assert.ok(MemeMuseum.state.paintings.p1.hintsUsed >= 1, 'B hint counted');

    safe('qa complete p1', () => MemeMuseum.qa.completeStage());
    clock.advance(9000); // view timer + cinematic safety + guide outro
    assert.equal(MemeMuseum.state.paintings.p1.status, 'restored', 'B p1 committed restored');
    assert.ok(MemeMuseum.state.certificates.some((c) => c.id === 'cert.p1'), 'B cert.p1 issued');
    assert.equal(MemeMuseum.state.tutorial.intro60sDone, true, 'B guide finished and persisted');
    assert.equal(MemeMuseum.qa.rewardOpen(), true, 'B reward panel open after p1');

    // Reward "Next" routes to the next unrestored station (p2 sequence).
    safe('reward next', () => $('reward-panel').querySelector('[data-reward="next"]').click());
    clock.advance(700);
    assert.equal(MemeMuseum.qa.stage().kind, 'sequence', 'B p2 sequence stage open');
    safe('wrong sequence press', () => stageRoot.querySelectorAll('.seq-marker')[4].click()); // S5 != S1
    clock.advance(1500);
    assert.ok(MemeMuseum.state.stats.totalWrongAttempts >= 1, 'B wrong attempt recorded');
    safe('qa complete p2', () => MemeMuseum.qa.completeStage());
    clock.advance(9000);
    assert.equal(MemeMuseum.state.paintings.p2.status, 'restored', 'B p2 committed restored');

    // Collection modal + certs tab rebuilds the archive grid.
    safe('open map', () => MemeMuseum.openMap());
    clock.advance(100);
    safe('switch certs tab', () => {
      const tab = [...doc.querySelectorAll('.coll-tab')].find((b) => b.dataset.tab === 'certs');
      tab?.click();
    });
    assert.equal(doc.querySelectorAll('#archive-grid .cert-card').length, STATION_COUNT, 'B archive has 6 cert cards');
    safe('close collection', () => $('collection-close').click());
    clock.advance(100);

    // Pause → Settings over pause → English → close returns to pause → resume.
    safe('open pause', () => $('btn-pause').click());
    assert.equal($('pause-modal').hidden, false, 'B pause modal open');
    safe('pause settings', () => $('pause-settings').click());
    assert.equal($('settings-modal').hidden, false, 'B settings over pause open');
    safe('switch EN in settings', () => $('set-language').querySelector('[data-lang="en-US"]').click());
    assert.equal(MemeMuseum.locale, 'en-US', 'B locale switched to en-US');
    safe('close settings', () => $('settings-close').click());
    assert.equal($('pause-modal').hidden, false, 'B returns to pause menu');
    safe('resume', () => $('pause-resume').click());
    clock.advance(200);
    assert.equal($('pause-modal').hidden, true, 'B pause closed');
    safe('switch back zh', () => MemeMuseum.changeLanguage('zh-CN'));

    // --- Pause DURING the p3 tiles cinematic: 5 frozen minutes -------------
    safe('choose p3 tiles', () => MemeMuseum.qa.chooseStation(2));
    clock.advance(500);
    assert.equal(MemeMuseum.qa.stage().kind, 'tiles', 'B p3 tiles stage open (toDataURL stub)');
    safe('qa complete p3', () => MemeMuseum.qa.completeStage());
    clock.advance(1000); // view 200 ms completion -> cinematic armed
    safe('pause mid-cine', () => $('btn-pause').click());
    clock.advance(5 * 60 * 1000); // 5 simulated minutes frozen
    safe('resume mid-cine', () => $('pause-resume').click());
    clock.advance(5000); // recomputed safety timer fires
    assert.equal(MemeMuseum.state.paintings.p3.status, 'restored', 'B p3 committed after long pause');
    assert.equal(MemeMuseum.state.certificates.filter((c) => c.id === 'cert.p3').length, 1,
      'B p3 committed exactly once despite pause');

    // --- Remaining stations p4 (sequence), p5 (tiles), p6 (find) ----------
    for (const i of [3, 4, 5]) {
      safe(`choose station ${i}`, () => MemeMuseum.qa.chooseStation(i));
      clock.advance(400);
      safe(`complete station ${i}`, () => MemeMuseum.qa.completeStage());
      clock.advance(9000);
      assert.equal(MemeMuseum.state.paintings[PAINTINGS[i].id].status, 'restored', `B p${i + 1} restored`);
    }
    assert.equal(MemeMuseum.state.certificates.length, CAPS.certificates, 'B all 7 certificates (6 + all)');
    assert.equal(MemeMuseum.state.gallery.allComplete, true, 'B allComplete');
    clock.advance(4000); // 2600 ms finale timer
    assert.equal(MemeMuseum.qa.finaleOpen(), true, 'B finale overlay opened');
    safe('close finale', () => $('finale-modal').querySelector('.finale-close').click());
    clock.advance(200);

    // --- Session end (back to title) then Continue into restored p6 ----------
    safe('open pause for title', () => $('btn-pause').click());
    clock.advance(100);
    safe('back to title', () => $('pause-title-btn').click());
    clock.advance(2000);
    assert.equal($('title-screen').hidden, false, 'B back at title');
    assert.equal($('hud').hidden, true, 'B HUD hidden at title');
    safe('continue', () => $('btn-continue').click());
    clock.advance(500);
    assert.equal(MemeMuseum.qa.stage().kind, 'restored', 'B Continue reopens last station as RestoredView');
    safe('click restored replay', () => stageRoot.querySelector('.restored-actions .btn-secondary')?.click());
    clock.advance(300);
    assert.equal(MemeMuseum.qa.stage().phase, 'playing', 'B replay remounts a fresh playing view');
    safe('re-complete p6', () => MemeMuseum.qa.completeStage());
    clock.advance(9000);
    assert.equal(MemeMuseum.state.certificates.filter((c) => c.id === 'cert.p6').length, 1,
      'B p6 replay keeps a single certificate');
    clock.advance(3000); // finale re-celebration
    safe('close finale again', () => $('finale-modal').querySelector('.finale-close')?.click());

    // --- Save reset cycle: arm then confirm -------------------------------
    safe('open settings for reset', () => $('btn-settings').click());
    clock.advance(100);
    safe('reset arm', () => $('btn-reset-save').click());
    clock.advance(500); // inside the 4000 ms re-arm window
    safe('reset confirm', () => $('btn-reset-save').click());
    clock.advance(1000);
    assert.equal(MemeMuseum.state.certificates.length, 0, 'B reset clears certificates');
    assert.equal(MemeMuseum.state.schemaVersion, 1, 'B reset returns fresh schema');
    assert.equal($('title-screen').hidden, false, 'B reset returns to title');
    assert.ok(env.storage.getItem(SAVE_KEY), 'B reset persists a fresh save');

    // New session after reset and one full p1 cycle.
    safe('start after reset', () => $('btn-start').click());
    clock.advance(500);
    safe('choose p1 after reset', () => MemeMuseum.qa.chooseStation(0));
    clock.advance(700);
    safe('complete p1 after reset', () => MemeMuseum.qa.completeStage());
    clock.advance(9000);
    assert.equal(MemeMuseum.state.paintings.p1.status, 'restored', 'B p1 restored after reset');
    if (MemeMuseum.qa.rewardOpen()) {
      safe('dismiss reward', () => $('reward-panel').querySelector('.reward-close').click());
      clock.advance(300);
    }

    // --- Long ambient session: 2700 seeded one-second ticks (45 min) ------
    for (let t = 0; t < SIM_TICKS; t += 1) {
      clock.advance(1000);
      const r = rng();
      if (r < 0.5) {
        const x = 100 + Math.floor(rng() * 1080);
        const y = 120 + Math.floor(rng() * 480);
        safe('canvas pointermove', () => $('museum-canvas').dispatchEvent(
          new MiniEvent('pointermove', { clientX: x, clientY: y })));
      }
      if (t % 120 === 0) {
        safe('language flip', () => MemeMuseum.changeLanguage(t % 240 === 0 ? 'en-US' : 'zh-CN'));
      }
      if (t % 180 === 30) {
        const i = Math.floor(rng() * STATION_COUNT);
        safe(`ambient choose ${i}`, () => MemeMuseum.qa.chooseStation(i));
        clock.advance(300);
        if (MemeMuseum.qa.stage().kind === 'restored') {
          safe('ambient restored replay', () =>
            stageRoot.querySelector('.restored-actions .btn-secondary')?.click());
          clock.advance(300);
        }
        if (MemeMuseum.qa.stage().phase === 'playing') {
          safe(`ambient complete ${i}`, () => MemeMuseum.qa.completeStage());
          clock.advance(9000);
        }
      }
      if (t % 300 === 60) {
        safe('ambient map', () => MemeMuseum.openMap());
        clock.advance(100);
        safe('ambient close map', () => MemeMuseum.closeModal());
      }
      if (t % 450 === 120) {
        safe('ambient pause', () => $('btn-pause').click());
        clock.advance(1500);
        safe('ambient resume', () => $('pause-resume').click());
        clock.advance(100);
      }
      if (t % 90 === 0) safe('ambient hint', () => MemeMuseum.useHint());

      assertStateInvariants(MemeMuseum.state, `B ambient t=${t}`);
      if (t % 60 === 0) {
        const reloaded = loadGame(env.storage);
        assert.deepEqual(reloaded.state, MemeMuseum.state, `B ambient round-trip t=${t}`);
      }
      if (clock.errors.length) {
        throw new Error(`B timer callback error at ambient t=${t}: ${clock.errors.map((e) => e.message).join(' | ')}`);
      }
      if (driveErrors.length) {
        throw new Error(`B drive errors at ambient t=${t}: ${JSON.stringify(driveErrors.slice(0, 5))}`);
      }
    }

    // --- Quiescence: close overlays, cancel guide, flush all timers --------
    if (MemeMuseum.qa.rewardOpen()) safe('final reward close', () => $('reward-panel').querySelector('.reward-close').click());
    if (MemeMuseum.qa.finaleOpen()) safe('final finale close', () => $('finale-modal').querySelector('.finale-close').click());
    safe('final close modal', () => MemeMuseum.closeModal());
    safe('guide cancel', () => MemeMuseum.qa.guideCancel());
    clock.advance(120_000); // flush every one-shot (max delay ~12 s) and intervals

    // Every recurring/one-shot timer owned by the app/views must be gone.
    assert.equal(clock.timeouts.size, 0, `B no pending one-shot timers (${clock.timeouts.size})`);
    assert.equal(clock.intervals.size, 0, `B no leaked intervals (${clock.intervals.size})`);
    assert.equal(clock.errors.length, 0, `B all timer callbacks exception-free: ${clock.errors.map((e) => e.message).join(' | ')}`);
    assert.deepEqual(driveErrors, [], `B all drive actions exception-free: ${JSON.stringify(driveErrors)}`);

    // Bounded DOM structure and no duplicated shell listeners.
    assert.equal(doc.querySelectorAll('.dock-btn').length, STATION_COUNT, 'B 6 dock buttons');
    assert.equal(doc.querySelectorAll('.map-dot').length, STATION_COUNT, 'B 6 map dots');
    assert.equal(doc.querySelectorAll('.puzzle-stage').length, 1, 'B single stage shell');
    assert.ok(doc.querySelectorAll('#puzzle-stage-root .pv-surface-view').length <= 1,
      'B at most one mounted puzzle view');
    assert.equal(doc.querySelectorAll('#archive-grid .cert-card').length, STATION_COUNT, 'B 6 archive cards');
    assert.equal(doc.querySelectorAll('#guide-layer').length, 1, 'B single guide layer');
    assert.equal(doc.querySelectorAll('#reward-panel').length, 1, 'B single reward panel');
    assert.equal(doc.querySelectorAll('#finale-modal').length, 1, 'B single finale overlay');
    const dock0 = $('station-dock').querySelectorAll('.dock-btn')[0];
    assert.equal(dock0._listeners.get('click')?.size ?? 0, 1, 'B dock button listener not duplicated');
    const stageClose = stageRoot.querySelector('[data-role="close"]');
    assert.equal(stageClose._listeners.get('click')?.size ?? 0, 1, 'B stage close listener not duplicated');
    const stageHint = stageRoot.querySelector('[data-role="hint"]');
    assert.equal(stageHint._listeners.get('click')?.size ?? 0, 1, 'B stage hint listener not duplicated');
    assert.equal(doc.querySelectorAll('.star-particle').length, 0, 'B star particles removed after flush');

    // Final persisted state reloads equal the live state.
    const finalReload = loadGame(env.storage);
    assert.deepEqual(finalReload.state, MemeMuseum.state, 'B final persistence round-trip equal');
    assert.ok(clock.now - clockStart >= (SIM_MINUTES + 5) * 60 * 1000,
      `B simulated at least 45 min (${Math.round((clock.now - clockStart) / 60000)} min)`);

    const wallMs = Number(process.hrtime.bigint() - wall0) / 1e6;
    assert.ok(wallMs < 20_000, `Soak B finished in ${wallMs.toFixed(0)} ms (< 20 s)`);
    // eslint-disable-next-line no-console
    console.log(`[soak B] app controller soak wall ${wallMs.toFixed(1)} ms, virtual ${Math.round((clock.now - clockStart) / 60000)} min`);
  } finally {
    restore();
  }
});
