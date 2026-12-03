// 黄团 (Blob) — the project's ORIGINAL mascot (GDD section 8).
// Soft round yellow pudding body, dot eyes with glints, signature right-curling
// tuft, blush, tiny arms and a wavy bottom edge. Procedural three.js group with
// squash-and-stretch states: idle / peek / giggle / oops / wave / point /
// celebrate. No existing-character references; no external assets.
import * as T from './vendor/three.module.min.js';
import { PALETTE } from './config.mjs';

const MODE_DURATION = {
  idle: Infinity,
  peek: 1.1,
  giggle: 0.9,
  oops: 0.6,
  wave: 1.2,
  point: 1.6,
  celebrate: 2.6,
};

export function createBlob({ reducedMotion = false } = {}) {
  const root = new T.Group();
  const bodyRig = new T.Group();
  root.add(bodyRig);

  const skin = new T.MeshStandardMaterial({ color: PALETTE.blob, roughness: 0.62, metalness: 0.0 });
  const skinDark = new T.MeshStandardMaterial({ color: PALETTE.blobDark, roughness: 0.66 });
  const skinLight = new T.MeshStandardMaterial({ color: PALETTE.blobLight, roughness: 0.7 });
  const lineMat = new T.MeshStandardMaterial({ color: PALETTE.blobLine, roughness: 0.8 });
  const eyeMat = new T.MeshBasicMaterial({ color: PALETTE.ink });
  const glintMat = new T.MeshBasicMaterial({ color: '#FFFFFF' });
  const blushMat = new T.MeshBasicMaterial({ color: PALETTE.blush, transparent: true, opacity: 0.35, depthWrite: false });

  // Main body: unit sphere scaled to ~0.92W x 0.86H (H = 1 local).
  const body = new T.Mesh(new T.SphereGeometry(1, 32, 24), skin);
  body.scale.set(0.46, 0.43, 0.42);
  body.position.y = 0.43;
  body.castShadow = true;
  body.receiveShadow = true;
  bodyRig.add(body);

  // Three soft wave bumps along the bottom edge (the blob's "feet").
  for (const [x, s] of [[-0.26, 0.13], [0, 0.15], [0.26, 0.13]]) {
    const bump = new T.Mesh(new T.SphereGeometry(1, 20, 14), skin);
    bump.scale.set(s, s * 0.72, s * 0.95);
    bump.position.set(x, 0.075, 0.02);
    bump.castShadow = true;
    bodyRig.add(bump);
  }

  // Light belly / top highlight patch.
  const belly = new T.Mesh(new T.SphereGeometry(1, 24, 18), skinLight);
  belly.scale.set(0.27, 0.2, 0.1);
  belly.position.set(0, 0.34, 0.37);
  bodyRig.add(belly);

  // Signature right-curling tuft (a bent tube + tip).
  const tuft = new T.Group();
  tuft.position.set(0.02, 0.82, 0);
  const curve = new T.QuadraticBezierCurve3(
    new T.Vector3(0, 0, 0),
    new T.Vector3(0.05, 0.16, 0.01),
    new T.Vector3(0.16, 0.2, 0.02),
  );
  const tuftMesh = new T.Mesh(new T.TubeGeometry(curve, 12, 0.032, 8, false), skinDark);
  tuftMesh.castShadow = true;
  tuft.add(tuftMesh);
  const tuftTip = new T.Mesh(new T.SphereGeometry(0.04, 12, 10), skinDark);
  tuftTip.position.set(0.16, 0.2, 0.02);
  tuft.add(tuftTip);
  bodyRig.add(tuft);

  // Eyes (dark dot + white glint), grouped so blink can squash them.
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new T.Group();
    eye.position.set(sx * 0.13, 0.55, 0.395);
    const dot = new T.Mesh(new T.SphereGeometry(0.052, 16, 12), eyeMat);
    eye.add(dot);
    const glint = new T.Mesh(new T.SphereGeometry(0.016, 8, 6), glintMat);
    glint.position.set(sx * 0.016 + 0.012, 0.02, 0.045);
    eye.add(glint);
    bodyRig.add(eye);
    eyes.push(eye);
  }

  // Smile arc (default small curve) + open mouth (hidden until giggle/celebrate).
  const smile = new T.Mesh(new T.TorusGeometry(0.062, 0.013, 8, 20, Math.PI), lineMat);
  smile.position.set(0, 0.44, 0.415);
  smile.rotation.z = Math.PI; // arc opens upward -> smile
  bodyRig.add(smile);
  const openMouth = new T.Mesh(new T.CircleGeometry(0.05, 20), lineMat);
  openMouth.scale.set(1, 1.25, 1);
  openMouth.position.set(0, 0.43, 0.418);
  openMouth.visible = false;
  bodyRig.add(openMouth);

  // Blush.
  for (const sx of [-1, 1]) {
    const blush = new T.Mesh(new T.CircleGeometry(0.052, 18), blushMat);
    blush.position.set(sx * 0.235, 0.47, 0.375);
    bodyRig.add(blush);
  }

  // Short round arms on soft pivots.
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new T.Group();
    arm.position.set(sx * 0.42, 0.4, 0.04);
    const limb = new T.Mesh(new T.CapsuleGeometry(0.062, 0.1, 6, 12), skin);
    limb.position.y = -0.08;
    limb.castShadow = true;
    arm.add(limb);
    arm.rotation.z = sx * 0.5;
    bodyRig.add(arm);
    arms.push({ pivot: arm, side: sx });
  }

  let mode = 'idle';
  let modeT = 0;
  let modeDur = MODE_DURATION.idle;
  let blinkIn = 2.2 + Math.random() * 2.5;
  let blinkT = 0;
  let reduced = reducedMotion;

  function play(next, duration) {
    mode = next;
    modeT = 0;
    modeDur = duration ?? MODE_DURATION[next] ?? 1;
    if (next === 'giggle' || next === 'celebrate') {
      smile.visible = false;
      openMouth.visible = true;
    } else if (next === 'oops') {
      smile.visible = false;
      openMouth.visible = true;
      openMouth.scale.set(0.55, 0.7, 1);
    } else {
      smile.visible = true;
      openMouth.visible = false;
      openMouth.scale.set(1, 1.25, 1);
    }
  }

  function update(dt, time) {
    modeT += dt;
    const motion = reduced ? 0.3 : 1;
    const t = time * (reduced ? 0.5 : 1);

    // Blink schedule (90ms eye squash).
    blinkIn -= dt;
    if (blinkIn <= 0) { blinkT = 0.09; blinkIn = 3 + Math.random() * 2.5; }
    if (blinkT > 0) blinkT -= dt;
    const blinkScale = blinkT > 0 ? 0.12 : 1;
    for (const eye of eyes) eye.scale.y += (blinkScale - eye.scale.y) * Math.min(1, dt * 40);

    // Default breathing squash-and-stretch.
    let sx = 1 + Math.sin(t * 2.4) * 0.018 * motion;
    let sy = 1 - Math.sin(t * 2.4) * 0.028 * motion;
    let rootY = 0;
    let rootRotY = Math.sin(t * 0.5) * 0.12 * motion;
    let tuftRot = Math.sin(t * 3.1) * 0.12 * motion;
    let armL = 0.5 + Math.sin(t * 2.4) * 0.06 * motion;
    let armR = -0.5 - Math.sin(t * 2.4) * 0.06 * motion;

    if (mode === 'giggle') {
      const k = Math.min(1, modeT / modeDur);
      const hops = Math.sin(modeT * 22) * (1 - k * 0.4);
      sx = 1 + Math.max(0, hops) * 0.08 * motion - Math.max(0, -hops) * 0.06 * motion;
      sy = 1 - Math.max(0, hops) * 0.08 * motion + Math.max(0, -hops) * 0.06 * motion;
      rootY = Math.abs(Math.sin(modeT * 11)) * 0.06 * motion;
      armL = 2.2; armR = -2.2; // hands up (giggle)
      if (modeT >= modeDur) play('idle');
    } else if (mode === 'celebrate') {
      const jump = Math.abs(Math.sin(modeT * 7.5));
      rootY = jump * 0.22 * motion;
      sy = 1 + (jump > 0.85 ? 0.12 : jump < 0.15 ? -0.12 : 0) * motion;
      sx = 1 - (sy - 1) * 0.8;
      rootRotY = modeT * 3.2 * motion; // happy spin
      armL = 2.6; armR = -2.6;
      if (modeT >= modeDur) play('idle');
    } else if (mode === 'oops') {
      const k = Math.min(1, modeT / 0.6);
      const squash = Math.sin(k * Math.PI);
      sx = 1 + 0.1 * squash * motion;
      sy = 1 - 0.12 * squash * motion;
      tuftRot = -0.5 * squash * motion; // tuft droops
      if (modeT >= modeDur) play('idle');
    } else if (mode === 'wave') {
      armR = -2.2 + Math.sin(modeT * 14) * 0.5 * motion; // right hand waves
      rootRotY = Math.sin(modeT * 3) * 0.08 * motion;
      if (modeT >= modeDur) play('idle');
    } else if (mode === 'point') {
      armR = -1.7; // points toward the painting/target
      bodyRig.rotation.z = -0.06 * motion;
      if (modeT >= modeDur) play('idle');
    } else if (mode === 'peek') {
      const k = Math.min(1, modeT / 0.4);
      rootY = -0.12 + 0.12 * (1 - Math.pow(1 - k, 3)); // rise from behind edge
      if (modeT >= modeDur) play('idle');
    }

    bodyRig.scale.set(sx, sy, sx);
    root.position.y += (rootY - root.position.y) * Math.min(1, dt * 18);
    root.rotation.y += (rootRotY - root.rotation.y) * Math.min(1, dt * 10);
    tuft.rotation.z += (tuftRot - tuft.rotation.z) * Math.min(1, dt * 12);
    arms[0].pivot.rotation.z += (armL - arms[0].pivot.rotation.z) * Math.min(1, dt * 14);
    arms[1].pivot.rotation.z += (armR - arms[1].pivot.rotation.z) * Math.min(1, dt * 14);
    if (mode === 'idle') bodyRig.rotation.z += (0 - bodyRig.rotation.z) * Math.min(1, dt * 8);
  }

  return {
    group: root,
    update,
    play,
    setReducedMotion(v) { reduced = Boolean(v); },
    isMode: () => mode,
  };
}
