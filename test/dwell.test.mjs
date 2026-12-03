import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDwell } from '../web/dwell.mjs';

test('dwell accumulates and confirms exactly once at 600ms', () => {
  const d = createDwell({ dwellMs: 600, leaveDecayMs: 300 });
  d.setTarget('station-0');
  let confirmedAt = -1;
  for (let ms = 0; ms < 600; ms += 50) {
    const r = d.update(50);
    if (r.confirmed) confirmedAt = ms + 50;
  }
  assert.equal(confirmedAt, 600);
  assert.equal(d.progress, 1);
  // Subsequent frames in the same visit do not re-confirm.
  const again = d.update(50);
  assert.equal(again.confirmed, false);
});

test('dwell does not confirm before the threshold', () => {
  const d = createDwell({ dwellMs: 600 });
  d.setTarget('a');
  d.update(300);
  assert.ok(d.progress > 0 && d.progress < 1);
  const r = d.update(299);
  assert.equal(r.confirmed, false);
  assert.ok(d.progress < 1);
});

test('leaving the target decays progress to zero within leaveDecayMs', () => {
  const d = createDwell({ dwellMs: 600, leaveDecayMs: 300 });
  d.setTarget('a');
  d.update(400); // progress ~0.667
  d.setTarget(null);
  d.update(150);
  assert.ok(d.progress > 0);
  d.update(200);
  assert.equal(d.progress, 0);
  assert.equal(d.confirmed, false);
});

test('switching targets resets progress and allows a fresh confirm', () => {
  const d = createDwell({ dwellMs: 400 });
  d.setTarget('a');
  d.update(350);
  d.setTarget('b');
  assert.equal(d.progress, 0);
  assert.equal(d.target, 'b');
  const r = d.update(400);
  assert.equal(r.confirmed, true);
});

test('reset clears target and progress', () => {
  const d = createDwell();
  d.setTarget('a');
  d.update(200);
  d.reset();
  assert.equal(d.target, null);
  assert.equal(d.progress, 0);
});

test('timings can be retuned (settings dwell options)', () => {
  const d = createDwell({ dwellMs: 600 });
  d.setTimings({ dwellMs: 1000 });
  d.setTarget('a');
  d.update(600);
  assert.equal(d.confirmed, false);
  d.update(400);
  assert.equal(d.confirmed, true);
});
