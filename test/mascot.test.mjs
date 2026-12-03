import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.min.js';
import { createIdleHintClock, createMascotRig } from '../web/mascot.mjs';

test('idle hint clock fires after the threshold and resets on activity', () => {
  const clock = createIdleHintClock({ autoAfterMs: 20000 });
  assert.equal(clock.update(19999).triggered, false);
  const fire = clock.update(1);
  assert.equal(fire.triggered, true);
  assert.equal(fire.count, 1);
  // The clock auto-reset after firing; another 20s fires again with count 2.
  assert.equal(clock.update(20000).triggered, true);
  assert.equal(clock.count, 2);
  // Explicit activity resets the accumulation.
  clock.noteActivity();
  assert.equal(clock.elapsedMs, 0);
  assert.equal(clock.update(19999).triggered, false);
});

test('idle clock tolerates zero/negative dt', () => {
  const clock = createIdleHintClock({ autoAfterMs: 100 });
  assert.equal(clock.update(0).triggered, false);
  assert.equal(clock.update(-5).triggered, false);
  assert.equal(clock.update(100).triggered, true);
});

test('mascot rig builds a three.js group with the blob and finale hat', () => {
  const rig = createMascotRig({ reducedMotion: true });
  assert.ok(rig.group instanceof T.Group);
  assert.ok(rig.blob.group instanceof T.Group);
  assert.equal(rig.hat.visible, false);
  rig.setHat(true);
  assert.equal(rig.hat.visible, true);
  rig.setHat(false);
  // Performances switch the underlying blob mode without throwing.
  rig.play?.('peek');
  rig.peekAt(new T.Vector3(1, 2, 3), { scale: 0.3 });
  rig.celebrate({ withHat: true });
  assert.equal(rig.hat.visible, true);
  rig.giggle(); rig.oops(); rig.point(); rig.wave();
  rig.goBench();
  for (let i = 0; i < 10; i++) rig.update(0.016, i * 0.016);
  assert.ok(rig.group.position.distanceTo(new T.Vector3(0.55, 0, 0.55)) < 0.5);
  rig.setReducedMotion(true);
  rig.update(0.016, 1);
});

test('mascot rig accepts an injected audio chirp sink', () => {
  const names = [];
  const audio = { chirp: (name) => names.push(name) };
  const rig = createMascotRig({ audio });
  rig.peekAt(new T.Vector3());
  rig.celebrate();
  rig.giggle();
  rig.oops();
  rig.wave();
  assert.ok(names.includes('peek'));
  assert.ok(names.includes('giggle'));
  assert.ok(names.includes('oops'));
});
