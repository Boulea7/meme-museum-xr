import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  PAINTINGS, STATION_COUNT, PAINTING_BY_ID, stationAngleRad,
  stationPosition, stationViewPose, objectiveKey,
  stationPanForCenter, stationPanRelative,
} from '../web/catalog.mjs';
import { SAMPLE_FILES, CHIRP_PRESETS } from '../web/audio.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const web = resolve(root, 'web');

test('catalog has exactly six unique stations with the GDD kind/target matrix', () => {
  assert.equal(STATION_COUNT, 6);
  assert.equal(PAINTINGS.length, 6);
  assert.equal(new Set(PAINTINGS.map((p) => p.id)).size, 6);
  assert.equal(new Set(PAINTINGS.map((p) => p.angleDeg)).size, 6);
  assert.deepEqual(PAINTINGS.map((p) => [p.kind, p.targets]), [
    ['find', 5], ['sequence', 5], ['tiles', 6], ['sequence', 3], ['tiles', 9], ['find', 4],
  ]);
  assert.equal(PAINTING_BY_ID.p6.id, 'p6');
});

test('every painting references existing full + thumb JPEG assets', () => {
  for (const p of PAINTINGS) {
    assert.ok(existsSync(resolve(web, p.image.replace(/^\.\//, ''))), `missing ${p.image}`);
    assert.ok(existsSync(resolve(web, p.thumb.replace(/^\.\//, ''))), `missing ${p.thumb}`);
    assert.ok(p.art.w > 0 && p.art.h > 0);
    assert.ok(p.art.w / p.art.h > 0.4 && p.art.w / p.art.h < 2.2);
  }
});

test('puzzle layout data matches target counts and normalized coordinates', () => {
  for (const p of PAINTINGS) {
    if (p.kind === 'find') {
      assert.equal(p.find.length, p.targets);
      for (const t of p.find) {
        assert.ok(t.u >= 0 && t.u <= 1 && t.v >= 0 && t.v <= 1);
        assert.ok(t.radiusM > 0);
      }
      assert.ok(p.find.some((t) => t.big && t.guided));
    } else if (p.kind === 'sequence') {
      assert.equal(p.sequence.length, p.targets);
      assert.equal(new Set(p.sequence.map((s) => s.id)).size, p.targets);
      for (const s of p.sequence) assert.ok(s.note > 0);
    } else {
      assert.equal(p.grid.cols * p.grid.rows, p.targets);
    }
    assert.ok(objectiveKey(p).startsWith('hud.objective.'));
  }
});

test('station geometry places frames on the wall ring and viewpoints 2.4/2.6m out', () => {
  for (const p of PAINTINGS) {
    const a = stationAngleRad(p);
    assert.ok(Math.abs(a) <= Math.PI * 2);
    const pos = stationPosition(p, 5.9);
    assert.ok(Math.abs(Math.hypot(pos.x, pos.z) - 5.9) < 1e-9);
    const pose = stationViewPose(p, 5.9, 1.5, 1.65);
    const dist = Math.hypot(pose.target.x - pose.position.x, pose.target.z - pose.position.z);
    assert.ok(Math.abs(dist - p.viewDistance) < 1e-9, `${p.id} view distance`);
    assert.equal(pose.position.y, 1.5);
    assert.equal(pose.target.y, 1.65);
  }
  // Curated layout keeps the entrance axis (90deg) between p3 (60) and p4 (120).
  const byAngle = Object.fromEntries(PAINTINGS.map((p) => [p.angleDeg, p.id]));
  assert.equal(byAngle[60], 'p3');
  assert.equal(byAngle[120], 'p4');
  assert.equal(byAngle[-90] === undefined, true); // medallion occupies the front axis
});

test('station stereo pan is bounded, matches the centre-camera sides and inverts for diametric pairs', () => {
  // Every station pan stays inside the Web Audio [-1, 1] range.
  for (const p of PAINTINGS) {
    const pan = stationPanForCenter(p.angleDeg);
    assert.ok(Number.isFinite(pan) && pan >= -1 && pan <= 1, `${p.id} pan bounded: ${pan}`);
  }
  // Centre camera looks along -Z with +X to the right (config GALLERY):
  // p1 at -60° is on the right wall (detail-2 Mona Lisa) → positive pan;
  // p6 at -120° is on the left → negative pan.
  assert.ok(stationPanForCenter(-60) > 0, 'p1 (-60) pans right');
  assert.ok(stationPanForCenter(-120) < 0, 'p6 (-120) pans left');
  assert.equal(stationPanForCenter(0), 1, 'p2/p3 axis angle 0 → hard right');
  assert.equal(stationPanForCenter(180), -1, 'p5 angle 180 → hard left');
  assert.ok(Math.abs(stationPanForCenter(-60) - 0.5) < 1e-12, 'p1 pan is cos(-60)=+0.5');
  assert.ok(Math.abs(stationPanForCenter(-120) + 0.5) < 1e-12, 'p6 pan is cos(-120)=-0.5');
  // Diametrically opposite stations (p1↔p4, p2↔p5, p3↔p6) invert the pan.
  const oppositePairs = [[-60, 120], [0, 180], [60, -120]];
  for (const [a, b] of oppositePairs) {
    assert.ok(
      Math.abs(stationPanForCenter(a) + stationPanForCenter(b)) < 1e-12,
      `opposite angles ${a}/${b} have opposite pans`,
    );
  }
  // The yaw-relative helper agrees with the centre pan at yaw 0 and rotates
  // the cue with the camera yaw (a 180° turn flips the angle-0 cue to left).
  assert.ok(Math.abs(stationPanRelative(-60, 0) - stationPanForCenter(-60)) < 1e-12);
  assert.equal(stationPanRelative(0, 0), 1);
  assert.ok(Math.abs(stationPanRelative(0, Math.PI) - (-1)) < 1e-12);
  assert.equal(stationPanRelative(0, Number.NaN), 1);
});

test('all audio sample files referenced by the engine exist', () => {
  for (const [name, url] of Object.entries(SAMPLE_FILES)) {
    assert.ok(existsSync(resolve(web, url.replace(/^\.\//, ''))), `missing audio ${name}: ${url}`);
  }
});

test('blob chirp presets cover every GDD voice and CREDITS.json is valid', () => {
  for (const name of ['idle', 'peek', 'giggle', 'hint', 'oops', 'celebrate', 'pop', 'step']) {
    assert.ok(Array.isArray(CHIRP_PRESETS[name]) && CHIRP_PRESETS[name].length > 0, name);
    for (const v of CHIRP_PRESETS[name]) {
      assert.ok(v.from > 0 && v.dur > 0 && v.gain > 0);
    }
  }
  const credits = JSON.parse(readFileSync(resolve(web, 'art/CREDITS.json'), 'utf8'));
  assert.equal(credits.entry_count, credits.entries.length);
  assert.ok(credits.entries.some((e) => e.category === 'painting'));
  assert.ok(credits.entries.some((e) => e.category === 'env-hdri'));
});
