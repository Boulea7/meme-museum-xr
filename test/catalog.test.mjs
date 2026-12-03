import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  PAINTINGS, STATION_COUNT, PAINTING_BY_ID, stationAngleRad,
  stationPosition, stationViewPose, objectiveKey,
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
