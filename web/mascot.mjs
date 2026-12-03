// mascot.mjs — 黄团 3D mascot rig + idle hint director (GDD §6/§8).
//
// Wraps the original procedural model in blob.mjs (no duplicated geometry)
// with an outer anchor group that can glide between the central bench spot
// and a peek anchor on the active painting's frame. It owns the 20 s idle hint
// clock (pure, unit-tested), the peek/celebrate/oops/point/wave performances,
// the finale white restorer hat and the giggle chirp routing (audio is
// injected so this module stays a thin three.js view controller).
import * as T from './vendor/three.module.min.js';
import { createBlob } from './blob.mjs';
import { PUZZLE } from './config.mjs';

// Pure idle-activity clock: fires once per autoAfterMs of inactivity and
// resets whenever noteActivity() is called (effective player action).
export function createIdleHintClock({ autoAfterMs = PUZZLE.hint.autoAfterMs } = {}) {
  let elapsedMs = 0;
  let triggerCount = 0;
  return {
    noteActivity() { elapsedMs = 0; },
    // Advance by dtMs; returns { triggered, count } on the frame it fires.
    update(dtMs) {
      elapsedMs += Math.max(0, Number(dtMs) || 0);
      if (elapsedMs >= autoAfterMs) {
        elapsedMs = 0;
        triggerCount += 1;
        return { triggered: true, count: triggerCount };
      }
      return { triggered: false, count: triggerCount };
    },
    reset() { elapsedMs = 0; triggerCount = 0; },
    get elapsedMs() { return elapsedMs; },
    get count() { return triggerCount; },
  };
}

export function createMascotRig({ reducedMotion = false, audio = null } = {}) {
  const anchor = new T.Group();
  const blob = createBlob({ reducedMotion });
  anchor.add(blob.group);

  // Mini white restorer cap for the finale (GDD §4.6 step 2).
  const hat = new T.Group();
  const hatWhite = new T.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.72, metalness: 0 });
  const hatBand = new T.MeshStandardMaterial({ color: '#F5A623', roughness: 0.5, metalness: 0.1 });
  const brim = new T.Mesh(new T.CylinderGeometry(0.20, 0.22, 0.022, 24), hatWhite);
  brim.position.y = 0.90;
  brim.castShadow = true;
  hat.add(brim);
  const crown = new T.Mesh(new T.CylinderGeometry(0.13, 0.16, 0.13, 24), hatWhite);
  crown.position.y = 0.975;
  crown.castShadow = true;
  hat.add(crown);
  const band = new T.Mesh(new T.CylinderGeometry(0.162, 0.168, 0.03, 24), hatBand);
  band.position.y = 0.925;
  hat.add(band);
  hat.position.set(0.05, 0, 0);
  hat.rotation.z = -0.12;
  hat.visible = false;
  blob.group.add(hat);

  const benchPos = new T.Vector3(0.55, 0, 0.55);
  const targetPos = benchPos.clone();
  let targetScale = 0.42;
  let currentScale = 0.42;
  anchor.position.copy(benchPos);
  anchor.scale.setScalar(currentScale);

  function chirp(name) {
    try { audio?.chirp?.(name); } catch { /* audio optional */ }
  }

  return {
    group: anchor,
    blob,
    hat,
    // Move the rig to a world anchor (frame peek spot / bench).
    setAnchorWorld(position, scale = 0.34) {
      targetPos.copy(position);
      targetScale = scale;
    },
    goBench() {
      targetPos.copy(benchPos);
      targetScale = 0.42;
    },
    // Peek from behind the active frame edge + peek boop chirp.
    peekAt(worldPosition, { scale = 0.32, speak = true } = {}) {
      targetPos.copy(worldPosition);
      targetScale = scale;
      blob.play('peek');
      if (speak) chirp('peek');
    },
    celebrate({ withHat = false, giggle = true } = {}) {
      blob.play('celebrate');
      if (withHat) hat.visible = true;
      if (giggle) chirp('giggle');
    },
    giggle() { blob.play('giggle'); chirp('giggle'); },
    oops() { blob.play('oops'); chirp('oops'); },
    point() { blob.play('point'); },
    wave() { blob.play('wave'); chirp('peek'); },
    setHat(v) { hat.visible = Boolean(v); },
    setReducedMotion(v) {
      reducedMotion = Boolean(v);
      blob.setReducedMotion(v);
    },
    update(dt, time) {
      blob.update(dt, time);
      const k = 1 - Math.exp(-dt * 5.5); // smooth waddle-glide between anchors
      anchor.position.lerp(targetPos, k);
      currentScale += (targetScale - currentScale) * (1 - Math.exp(-dt * 8));
      anchor.scale.setScalar(currentScale);
    },
  };
}
