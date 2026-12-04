// Layout contract for the 1280x720 certificate-panel collision fix (ITEM 1):
// the reward panel is anchored inside the safe band (no viewport-centre
// translateY), the dock slides left beside it on wide screens, and narrow
// screens hide the dock while the reward keeps its bottom-sheet animation.
// The real CDP audit in tools/capture_store_shots.mjs verifies geometry at
// runtime; this fast file-level contract guards the CSS values from regressing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const css = readFileSync(path.join(repoRoot, 'web', 'style.css'), 'utf8');

// Extract the body of the first rule whose selector starts with `selector`.
function ruleBlock(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escaped}\\s*\\{`);
  const m = re.exec(css);
  assert.ok(m, `CSS rule not found: ${selector}`);
  const open = css.indexOf('{', m.index);
  const close = css.indexOf('}', open);
  assert.ok(close > open, `unterminated rule: ${selector}`);
  return css.slice(open + 1, close);
}

function mediaBlocks(query) {
  const re = new RegExp(`@media\\s*\\([^)]*max-width:\\s*${query.replace(/[()]/g, '\\$&')}[^)]*\\)\\s*\\{`, 'g');
  const blocks = [];
  let m;
  while ((m = re.exec(css)) !== null) {
    // Match braces to find the block end (nested rules inside).
    let depth = 0;
    let end = -1;
    for (let i = css.indexOf('{', m.index); i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    assert.ok(end > 0, `unterminated media block: max-width ${query}`);
    blocks.push(css.slice(m.index, end));
  }
  assert.ok(blocks.length > 0, `media block not found: max-width ${query}`);
  return blocks;
}

test('.reward-panel is safe-area anchored with internal scroll, no centring transform', () => {
  const block = ruleBlock('.reward-panel');
  assert.match(block, /top:\s*max\(84px/, 'top anchored at max(84px, …)');
  assert.match(block, /bottom:\s*max\(96px/, 'bottom anchored at max(96px, …)');
  assert.match(block, /overflow-y:\s*auto/, 'panel scrolls internally');
  assert.ok(!/top:\s*50%/.test(block), 'must not use top: 50% centring');
  assert.ok(!/translateY\(-50%\)/.test(block), 'must not use translateY(-50%) centring');
  assert.match(block, /transform:\s*translateX\(120%\)/, 'hidden state slides in from the right');
});

test('.reward-panel.show settles at translateX(0) without the old -50% Y offset', () => {
  const block = ruleBlock('.reward-panel.show');
  assert.match(block, /transform:\s*translateX\(0\)/);
  assert.ok(!/translateY\(-50%\)/.test(block));
});

test('wide screens shift the dock left by the panel-width clamp when reward is open', () => {
  const block = ruleBlock('body.reward-open #station-dock');
  assert.match(block, /translateX\(calc\(-50%\s*-\s*clamp\(204px,\s*15vw,\s*224px\)\)\)/);
});

test('.dock carries the transform/opacity transition used by the reward shift', () => {
  const block = ruleBlock('.dock');
  assert.match(block, /transition:\s*transform\s+420ms[^;]*,\s*opacity\s+220ms/);
});

test('the max-width:900px block hides the dock for the bottom-sheet reward', () => {
  const media = mediaBlocks('900px').find((block) => block.includes('.reward-panel'));
  assert.ok(media, 'a max-width:900px block containing the reward sheet rules exists');
  assert.match(media, /body\.reward-open\s+#station-dock\s*\{[^}]*opacity:\s*0/, 'dock opacity 0 inside the narrow media block');
  assert.match(media, /body\.reward-open\s+#station-dock\s*\{[^}]*pointer-events:\s*none/);
  // The narrow reward keeps its bottom-sheet slide animation.
  assert.match(media, /\.reward-panel\.show\s*\{\s*transform:\s*translateY\(0\)/);
});

test('.edge-turn is a 64px fixed vertical-centre control with the --hit floor and edge anchors', () => {
  const block = ruleBlock('.edge-turn');
  assert.match(block, /position:\s*fixed/, 'edge turn buttons are fixed to the viewport');
  assert.match(block, /top:\s*50%/, 'vertically centred');
  assert.match(block, /transform:\s*translateY\(-50%\)/, 'centre offset preserved');
  assert.match(block, /width:\s*64px/);
  assert.match(block, /height:\s*64px/);
  assert.match(block, /min-width:\s*var\(--hit\)/, 'touch target floor via --hit (60px)');
  assert.match(block, /min-height:\s*var\(--hit\)/);
  assert.match(block, /border-radius:\s*999px/, 'circular glass button');
  assert.match(block, /z-index:\s*18/, 'below HUD/dock/modals');
  assert.match(ruleBlock('.edge-turn-left'), /left:\s*18px/);
  assert.match(ruleBlock('.edge-turn-right'), /right:\s*18px/);

  // Markup ships both buttons after #btn-center with the i18n aria fallbacks
  // and chevron SVGs; app.mjs refreshes aria labels from hud.turnLeft/Right
  // and routes clicks through the throttled/station-guarded handleTurn.
  const html = readFileSync(path.join(repoRoot, 'web', 'index.html'), 'utf8');
  assert.ok(html.includes('id="btn-turn-left"'), 'left turn button in markup');
  assert.ok(html.includes('id="btn-turn-right"'), 'right turn button in markup');
  assert.ok(html.includes('class="edge-turn edge-turn-left glass"'));
  assert.ok(html.includes('class="edge-turn edge-turn-right glass"'));
  assert.ok(html.includes('aria-label="向左转向"'));
  assert.ok(html.includes('aria-label="向右转向"'));
  const app = readFileSync(path.join(repoRoot, 'web', 'app.mjs'), 'utf8');
  assert.ok(app.includes("t('hud.turnLeft')"), 'aria label refreshed from i18n');
  assert.ok(app.includes("t('hud.turnRight')"));
  assert.ok(app.includes('function handleTurn(dir)'), 'single turn funnel');
  assert.ok(app.includes('if (currentStation >= 0) return;'), 'puzzle station guard');
  assert.ok(app.includes('TURN_THROTTLE_MS = 180'), '180 ms throttle');
  assert.ok(app.includes("turn: (dir) => handleTurn(dir)"), 'QA turn seam');
  assert.ok(app.includes('turnCount: () => turnCount'), 'QA turnCount seam');
  const input = readFileSync(path.join(repoRoot, 'web', 'input.mjs'), 'utf8');
  assert.match(input, /e\.repeat && TURN_CODES\.has\(code\)/, 'repeat turn keys dropped');
});

// WCAG contrast math (WCAG 2.1 relative luminance + 1.05 contrast formula).
function srgbLinear(channel) {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function relativeLuminance(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * srgbLinear(r) + 0.7152 * srgbLinear(g) + 0.0722 * srgbLinear(b);
}
function contrastRatio(foreground, background) {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const [light, dark] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (light + 0.05) / (dark + 0.05);
}

test('HUD stars line uses --gold-ink #8A5E12 at 700 weight and meets WCAG AA on the capsule', () => {
  const rootBlock = ruleBlock(':root');
  const tokenMatch = /--gold-ink:\s*(#[0-9a-fA-F]{6})\s*;/.exec(rootBlock);
  assert.ok(tokenMatch, ':root defines --gold-ink as a six-digit hex token');
  const goldInk = tokenMatch[1].toLowerCase();
  assert.equal(goldInk, '#8a5e12', '--gold-ink is the reviewed deep gold-brown #8A5E12');

  const starsBlock = ruleBlock('.stars-text');
  assert.match(starsBlock, /color:\s*var\(--gold-ink\)/, '.stars-text consumes var(--gold-ink)');
  assert.match(starsBlock, /font-weight:\s*700/, '.stars-text is bold 700 for small-text AA');
  assert.match(starsBlock, /font-size:\s*var\(--fs-13\)/, 'the 13px size ladder token is retained');
  // The old --gold-deep (#C98A1B) at 600 must not be used for this small line.
  assert.ok(!/color:\s*var\(--gold-deep\)/.test(starsBlock), '.stars-text no longer uses --gold-deep');

  const onCapsule = contrastRatio(goldInk, '#F7F5F3');
  const onWhite = contrastRatio(goldInk, '#FFFFFF');
  assert.ok(
    onCapsule >= 4.5,
    `#8A5E12 on capsule #F7F5F3 must reach WCAG AA 4.5:1, got ${onCapsule.toFixed(2)}:1`,
  );
  assert.ok(onWhite >= 4.5, `#8A5E12 on white must reach 4.5:1, got ${onWhite.toFixed(2)}:1`);
});

test('body.stage-open hides the global HUD #btn-hint because the stage header has its own hint', () => {
  const block = ruleBlock('body.stage-open #btn-hint');
  assert.match(block, /display:\s*none/, 'the stage-open hint rule must set display:none');
  // The rule must key off the same body class puzzle-stage.open toggles.
  const cssText = css;
  assert.ok(
    /body\.classList\.add\('stage-open'\)/.test(readFileSync(path.join(repoRoot, 'web', 'puzzle-stage.mjs'), 'utf8')),
    'puzzle-stage.open adds body.stage-open',
  );
  assert.ok(
    /body\.classList\.remove\('stage-open'\)/.test(readFileSync(path.join(repoRoot, 'web', 'puzzle-stage.mjs'), 'utf8')),
    'puzzle-stage.close removes body.stage-open',
  );
  // The global button stays in the shipped markup and keeps its H-key route;
  // only its visibility under stage-open is contracted here.
  const html = readFileSync(path.join(repoRoot, 'web', 'index.html'), 'utf8');
  assert.ok(html.includes('id="btn-hint"'), '#btn-hint remains in index.html');
  assert.ok(cssText.includes('body.stage-open #btn-hint'), 'rule present in style.css');
});
