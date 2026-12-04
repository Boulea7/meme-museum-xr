import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DICT, LOCALES, resolveLocale, translate, keyParity, formatDuration, formatDate, titleHintKey } from '../web/i18n.mjs';
import { PAINTINGS } from '../web/catalog.mjs';

test('both locales exist and zh is the default dictionary', () => {
  assert.deepEqual(LOCALES, ['zh-CN', 'en-US']);
  assert.ok(DICT['zh-CN'] && DICT['en-US']);
  assert.equal(translate('zh-CN', 'app.title'), '抽象名画馆 · 黄团修复师');
  assert.equal(translate('en-US', 'app.title'), 'Meme Museum: Blob Restorer');
});

test('zh and en dictionaries have identical key sets (GDD §14 parity)', () => {
  const parity = keyParity();
  assert.deepEqual(parity, { missingInEn: [], missingInZh: [] });
});

test('every painting title/author/hint/success/cert key exists in both locales', () => {
  for (const p of PAINTINGS) {
    for (const key of [p.titleKey, p.authorKey, p.hintKey, p.successKey, p.certKey]) {
      assert.ok(DICT['zh-CN'][key], `zh missing ${key}`);
      assert.ok(DICT['en-US'][key], `en missing ${key}`);
      assert.notEqual(DICT['zh-CN'][key], key);
      assert.notEqual(DICT['en-US'][key], key);
    }
  }
});

test('all GDD section 14 core keys are present', () => {
  const required = [
    'menu.start', 'menu.continue', 'settings.title', 'settings.resetSave.confirm',
    'pause.title', 'pause.resume', 'gallery.progress', 'gallery.starsTotal',
    'hud.objective.find', 'hud.objective.tiles', 'hud.objective.sequence',
    'hud.hint', 'hud.map', 'hud.archive', 'hud.pause',
    'blob.greeting', 'blob.giggle', 'blob.oops',
    'blob.oops.sequence', 'blob.oops.tiles',
    'settings.replayGuide.note', 'gallery.cueStation1',
    'hud.turnLeft', 'hud.turnRight',
    'finale.body', 'finale.shareFriend', 'finale.shareSaved', 'share.cta',
    'cert.title', 'cert.no', 'cert.all', 'archive.title', 'archive.empty',
    'toast.saved', 'legal.credits', 'xr.enter', 'hint.keyboard', 'hint.controller',
  ];
  for (const key of required) {
    assert.ok(DICT['zh-CN'][key], `zh missing ${key}`);
    assert.ok(DICT['en-US'][key], `en missing ${key}`);
  }
});

test('titleHintKey selects the controller copy only for host or coarse-pointer contexts', () => {
  // Plain desktop browser (no injected host, fine pointer) keeps the mouse manual.
  assert.equal(titleHintKey(), 'hint.keyboard');
  assert.equal(titleHintKey({ hasHost: false, coarsePointer: false }), 'hint.keyboard');
  // The PICO Android WebView injects the four-method host bridge.
  assert.equal(titleHintKey({ hasHost: true, coarsePointer: false }), 'hint.controller');
  // A touch / controller-ray coarse pointer without the host also gets it.
  assert.equal(titleHintKey({ hasHost: false, coarsePointer: true }), 'hint.controller');
  assert.equal(titleHintKey({ hasHost: true, coarsePointer: true }), 'hint.controller');
  // The controller strings exist in both locales and describe shipped inputs.
  assert.match(DICT['zh-CN']['hint.controller'], /手柄射线/);
  assert.match(DICT['en-US']['hint.controller'], /controller ray/i);
  // The rewritten onboarding copy carries the live interpolation slots.
  assert.match(DICT['zh-CN']['stage.findHint'], /\{dwell\}/);
  assert.match(DICT['en-US']['stage.findHint'], /\{dwell\}s/);
  assert.match(DICT['zh-CN']['stage.sequenceHint'], /1 → \{total\}/);
  assert.match(DICT['en-US']['stage.sequenceHint'], /1 → \{total\}/);
  assert.equal(
    translate('zh-CN', 'stage.findHint', { dwell: '0.6' }),
    '把视线或光标停在小黄团上 0.6 秒，圆环填满就抓住它；也可以直接点击',
  );
  assert.equal(
    translate('en-US', 'stage.sequenceHint', { total: 5 }),
    "Light them in order 1 → 5 — or follow the painting’s light and brushstrokes",
  );
  assert.equal(
    translate('zh-CN', 'stage.sequenceHint', { total: 3 }),
    '按序号 1 → 3 点亮；也可以顺着画里的光和笔触找方向',
  );
});

test('interpolation replaces {vars} and missing keys fall back to the key', () => {
  assert.equal(translate('zh-CN', 'gallery.progress', { restored: 3 }), '修复进度 3/6');
  assert.equal(translate('en-US', 'gallery.progress', { restored: 3 }), 'Restoration 3/6');
  assert.equal(translate('zh-CN', 'cert.no', { no: 7 }), '证书编号 No.7');
  assert.equal(translate('en-US', 'does.not.exist'), 'does.not.exist');
});

test('resolveLocale prioritises URL param, stored choice, then the zh-CN first-run default', () => {
  assert.equal(resolveLocale('?lang=en', null, 'zh-CN'), 'en-US');
  assert.equal(resolveLocale('?lang=zh', 'en-US', 'en-US'), 'zh-CN');
  assert.equal(resolveLocale('', 'en-US', 'zh-CN'), 'en-US');
  assert.equal(resolveLocale('', null, 'zh-Hans-CN'), 'zh-CN');
  // The brief mandates Simplified Chinese as the default even on an en system
  // locale; navigator language is only a suggestion and never flips first run.
  assert.equal(resolveLocale('', null, 'en-US'), 'zh-CN');
  assert.equal(resolveLocale('', null, ''), 'zh-CN');
});

test('formatDuration is bilingual and clamps negatives', () => {
  assert.equal(formatDuration(0, 'zh-CN'), '0 秒');
  assert.equal(formatDuration(83000, 'zh-CN'), '1 分 23 秒');
  assert.equal(formatDuration(83000, 'en-US'), '1m 23s');
  assert.equal(formatDuration(-5000, 'en-US'), '0s');
});

test('formatDate returns a readable date or empty string for bad input', () => {
  const zh = formatDate('2026-12-04T10:00:00.000Z', 'zh-CN');
  const en = formatDate('2026-12-04T10:00:00.000Z', 'en-US');
  assert.ok(zh.includes('2026'));
  assert.ok(en.includes('2026'));
  assert.equal(formatDate('', 'zh-CN'), '');
  assert.equal(formatDate('not-a-date', 'en-US'), '');
});
