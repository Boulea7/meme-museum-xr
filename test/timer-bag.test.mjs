// Unit tests for the per-view timer bag (web/puzzles/view-util.mjs).
// The bag is the cleanup seam that lets puzzle views cancel every pending
// cosmetic/completion timer when the bench is closed or a station switch
// remounts the view during a long soak.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimerBag } from '../web/puzzles/view-util.mjs';

// Deterministic manual timer queue: ids are opaque and callbacks only run
// when the test explicitly flushes them.
function fakeTimers() {
  let nextId = 1;
  const pending = new Map();
  return {
    setTimeout(fn, ms = 0) {
      const id = nextId += 1;
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) { pending.delete(id); },
    runDue(now = 0) {
      for (const [id, t] of [...pending]) {
        if (t.ms <= now) { pending.delete(id); t.fn(); }
      }
    },
    runAll() {
      for (const [, t] of [...pending]) t.fn();
      pending.clear();
    },
    get size() { return pending.size; },
  };
}

test('later runs the callback once and drops the id from pending', () => {
  const timers = fakeTimers();
  const bag = createTimerBag({ setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout });
  let calls = 0;
  bag.later(() => { calls += 1; }, 100);
  assert.equal(bag.pending, 1);
  assert.equal(timers.size, 1);
  timers.runDue(50);
  assert.equal(calls, 0, 'not due yet');
  timers.runDue(100);
  assert.equal(calls, 1);
  assert.equal(bag.pending, 0, 'fired timer removes itself from the bag');
  timers.runAll();
  assert.equal(calls, 1, 'one-shot callback never runs twice');
});

test('cancel removes a pending timer before it fires', () => {
  const timers = fakeTimers();
  const bag = createTimerBag({ setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout });
  let calls = 0;
  const id = bag.later(() => { calls += 1; }, 10);
  bag.cancel(id);
  assert.equal(bag.pending, 0);
  timers.runAll();
  assert.equal(calls, 0, 'cancelled callback must not run');
  // Cancelling an unknown/null id is a safe no-op.
  assert.doesNotThrow(() => bag.cancel(null));
  assert.doesNotThrow(() => bag.cancel(99999));
});

test('clearAll cancels every pending view timer (destroy path)', () => {
  const timers = fakeTimers();
  const bag = createTimerBag({ setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout });
  const fired = [];
  bag.later(() => fired.push('guided'), 12000);
  bag.later(() => fired.push('ripple'), 620);
  bag.later(() => fired.push('hint'), 1300);
  assert.equal(bag.pending, 3);
  bag.clearAll();
  assert.equal(bag.pending, 0);
  assert.equal(timers.size, 0, 'underlying timer queue is empty after clearAll');
  timers.runAll();
  assert.deepEqual(fired, [], 'no stale view callback survives destroy()');
  // The bag stays usable after clearAll (a remount creates a fresh bag anyway).
  let again = 0;
  bag.later(() => { again += 1; }, 0);
  timers.runAll();
  assert.equal(again, 1);
});

test('default wiring uses the global timer functions', () => {
  const bag = createTimerBag();
  assert.equal(typeof bag.later, 'function');
  assert.equal(typeof bag.clearAll, 'function');
  const id = bag.later(() => {}, 10_000);
  assert.ok(id != null, 'global setTimeout returns a timer handle');
  assert.equal(bag.pending, 1);
  bag.clearAll();
  assert.equal(bag.pending, 0);
});
