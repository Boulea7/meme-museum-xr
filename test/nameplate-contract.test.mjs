// Nameplate texture contract (ITEM 4, glass P2-4 + GDD §9.6 caption density):
// the wall nameplate canvas is upgraded from 640x160 to 1024x256 (the same
// 4:1 ratio as the 1.08x0.27 m plane), the secondary author line grows to
// 38px in deep ink #4A443C, and the card keeps a near-opaque white fill.
// This is a fast file-level contract; the real readability is verified by the
// CDP gallery capture (store/detail-2.jpg) and the visual review pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scene = readFileSync(path.join(repoRoot, 'web', 'scene.mjs'), 'utf8');

// Extract the makeNameplate function body (up to the next top-level comment
// block / function declaration) so assertions target the plate implementation.
function extractMakeNameplate(src) {
  const start = src.indexOf('function makeNameplate(');
  assert.ok(start >= 0, 'makeNameplate exists in web/scene.mjs');
  const next = src.indexOf('// Wall medallion', start);
  assert.ok(next > start, 'makeNameplate is followed by the medallion section');
  return src.slice(start, next);
}

const plate = extractMakeNameplate(scene);

test('nameplate canvas is 1024x256 with 8x anisotropy and the 4:1 card geometry', () => {
  assert.match(plate, /canvas\.width\s*=\s*1024\b/, 'canvas.width upgraded to 1024');
  assert.match(plate, /canvas\.height\s*=\s*256\b/, 'canvas.height upgraded to 256');
  assert.match(plate, /clearRect\(\s*0\s*,\s*0\s*,\s*1024\s*,\s*256\s*\)/, 'redraw clears the full new canvas');
  assert.match(plate, /texture\.anisotropy\s*=\s*8\b/, 'texture anisotropy raised to 8');
  // The committed plane stays 1.08 x 0.27 m = exactly 4:1, matching the new
  // texture aspect so the plate is never stretched.
  const planeMatch = /new T\.PlaneGeometry\(\s*1\.08\s*,\s*0\.27\s*\)/.exec(scene);
  assert.ok(planeMatch, 'nameplate plane remains 1.08 x 0.27 m');
  assert.equal(1024 / 256, 1.08 / 0.27, 'texture and plane share the 4:1 ratio');
});

test('nameplate card uses the near-opaque white fill and soft hairline stroke', () => {
  assert.match(plate, /fillStyle\s*=\s*'rgba\(255,\s*255,\s*255,\s*0\.98\)'/, 'card fill alpha 0.98');
  assert.match(plate, /roundRect\(\s*10\s*,\s*16\s*,\s*1004\s*,\s*224\s*,\s*40\s*\)/, 'card roundRect geometry matches the 1024x256 canvas');
  assert.match(plate, /strokeStyle\s*=\s*'rgba\(46,\s*42,\s*36,\s*0\.10\)'/, 'hairline stroke rgba(46,42,36,0.10)');
  assert.match(plate, /lineWidth\s*=\s*3\b/, 'stroke line width 3');
});

test('nameplate title is 64px serif centred at (512,104) with a 900 max width', () => {
  assert.match(plate, /font\s*=\s*'600 64px "Noto Serif SC","Songti SC",Georgia,serif'/, 'title font 600 64px serif stack');
  assert.match(plate, /fillText\(\s*t\(p\.titleKey\)\s*,\s*512\s*,\s*104\s*,\s*900\s*\)/, 'title drawn at (512,104) maxWidth 900');
});

test('nameplate secondary author line is 38px deep ink #4A443C centred at (512,182)', () => {
  assert.match(plate, /fillStyle\s*=\s*'#4A443C'/, 'secondary line uses deep ink #4A443C (not the faded PALETTE.muted)');
  assert.match(
    plate,
    /font\s*=\s*'400 38px "PingFang SC","Noto Sans SC",system-ui,sans-serif'/,
    'secondary line font 400 38px sans stack',
  );
  assert.match(plate, /fillText\(\s*t\(p\.authorKey\)\s*,\s*512\s*,\s*182\s*,\s*900\s*\)/, 'author line drawn at (512,182) maxWidth 900');
  // The old too-light muted token must no longer paint the author line.
  assert.ok(!/fillStyle\s*=\s*PALETTE\.muted/.test(plate), 'author line no longer uses PALETTE.muted');
});
