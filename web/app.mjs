// Composition root for Meme Museum core: boot, UI rendering, action router,
// persistence, audio/lifecycle wiring and the render-loop frame hook.
// Pattern follows pico-space-pro-kit/examples/echo-garden/web/app.mjs (MIT).
import { PAINTINGS, objectiveKey, stationPanForCenter } from './catalog.mjs';
import {
  SAVE_KEY, createInitialState, loadGame, persistGame, clearSave,
  createLocalStorageAdapter, setLanguage, updateSettings, setLastStation,
  markIntroDone, markPanelsViewed, addHint, recordWrongAttempts, bumpSession,
  restartPainting, hasProgress,
  restoredCount, totalStars, parseSave, completePainting, patchPuzzleState,
} from './state.mjs';
import { translate, resolveLocale, formatDate, titleHintKey } from './i18n.mjs';
import {
  getMemeMuseumHost,
  createHostStorageAdapter,
  normalizeHostLocale,
  hostVibrate,
} from './host.mjs';
import { watchVisibility } from './lifecycle.mjs';
import { saveFile } from './download.mjs';
import { createMuseumScene } from './scene.mjs';
import { createInputController } from './input.mjs';
import { MemeAudio } from './audio.mjs';
import { createPuzzleStage } from './puzzle-stage.mjs';
import { createRewardPanel, createFinaleOverlay } from './reward.mjs';
import { createIdleHintClock } from './mascot.mjs';
import { createGuideLayer, createGuideOverlay, createGuideDirector } from './guide.mjs';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Android Vibe Lab host injects globalThis.MemeMuseumHost (locale/save/haptic).
// When the full contract is present, persist through the app-private bridge;
// otherwise use the browser localStorage adapter. Both implement the same
// storage interface consumed by state.mjs.
const host = getMemeMuseumHost(globalThis);
const storage = host ? createHostStorageAdapter(host) : createLocalStorageAdapter(globalThis);
const systemReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
// PICO host WebView and coarse-pointer (touch/controller-ray) contexts present
// a persistent ray dot and the controller title hint; desktop mouse keeps the
// keyboard manual and the hover-only dwell ring.
const coarsePointer = typeof window.matchMedia === 'function'
  && window.matchMedia('(pointer: coarse)').matches;
const spatialHost = Boolean(host) || Boolean(coarsePointer);
document.body.classList.toggle('spatial-host', spatialHost);

// --- Save / locale ---------------------------------------------------------
const loaded = loadGame(storage);
let state = loaded.state;
if (loaded.corrupted && loaded.raw) {
  storage.backupCorrupt?.(loaded.raw);
}
// Apply the OS reduced-motion preference for a brand-new save AND when the
// loaded payload was corrupt (parseSave fell back to fresh defaults; the old
// `!loaded.raw` check skipped the preference on the corrupt path).
if (!loaded.raw || loaded.corrupted) state = updateSettings(state, { reducedMotion: systemReduced });

// The host locale is the system-language suggestion in the Android WebView;
// resolveLocale keeps the Chinese-first first-run default and lets ?lang= and
// the stored choice win (see i18n.resolveLocale).
const hostLocaleHint = normalizeHostLocale(host?.getLocale?.());
let locale = resolveLocale(location.search, state.language, hostLocaleHint ?? navigator.language);
if (locale !== state.language) state = setLanguage(state, locale);
const t = (key, vars) => translate(locale, key, vars);

const audio = new MemeAudio();
audio.setVolumes(state.settings);

// --- Puzzle / reward / mascot loop state -----------------------------------
const idleClock = createIdleHintClock({ autoAfterMs: state.settings.autoHintMs ?? 20000 });
let puzzleStage = null;
let rewardPanel = null;
let finaleOverlay = null;
let collTab = 'map';
let finaleTimer = null;

function noteActivity() { idleClock.noteActivity(); }
function haptic(ms = 20) {
  if (!state.settings.haptics) return;
  if (host) {
    // The Android bridge clamps the duration to its 100 ms ceiling.
    hostVibrate(host, ms);
    return;
  }
  try { navigator.vibrate?.(ms); } catch { /* desktop / unsupported */ }
}

// --- UI state --------------------------------------------------------------
let museum = null;
let input = null;
let started = false;
let currentStation = -1;
let activeModal = null;
let settingsReturn = null;
let subtitleTimer = null;
let toastTimer = null;
let resetArmed = false;
let resetArmTimer = null;
// Edge-turn coalescing: keyboard auto-repeat and rapid button/key events all
// funnel through handleTurn; one snap turn per 180 ms. turnCount counts only
// turns that pass the gallery/station gate and the throttle (QA seam).
let lastTurnAt = 0;
let turnCount = 0;
const TURN_THROTTLE_MS = 180;

const visibility = watchVisibility(document, window, onBackground, onForeground);

function persist() {
  persistGame(state, storage);
}
function announce(text) { const el = $('announce'); if (el) el.textContent = text; }
function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
function showSubtitle(text, ms = 9000) {
  if (!state.settings.subtitles) return;
  const el = $('subtitle');
  $('subtitle-text').textContent = text;
  el.hidden = false;
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(subtitleTimer);
  subtitleTimer = setTimeout(() => { el.hidden = true; }, ms);
}
function flashTransition() {
  if (state.settings.reducedMotion) return;
  const f = $('fade-flash');
  f.classList.remove('flash');
  void f.offsetWidth;
  f.classList.add('flash');
}

// --- Station dock ----------------------------------------------------------
const dockButtons = PAINTINGS.map((p, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dock-btn';
  b.dataset.station = String(i);
  b.setAttribute('aria-label', `${i + 1}. ${p.titleKey}`);
  b.innerHTML = `<span class="dock-num">${i + 1}</span><span class="dock-name"></span><span class="dock-star"></span>`;
  b.addEventListener('click', () => chooseStation(i));
  $('station-dock').appendChild(b);
  return b;
});

// --- Map SVG (built once; classes/list updated on render) ------------------
const MAP_C = 170, MAP_R = 126;
function mapXY(angleDeg, r = MAP_R) {
  const a = (angleDeg * Math.PI) / 180;
  return { x: MAP_C + r * Math.cos(a), y: MAP_C + r * Math.sin(a) };
}
const mapSvg = $('map-svg');
mapSvg.innerHTML = `
  <circle class="map-floor" cx="${MAP_C}" cy="${MAP_C}" r="152"></circle>
  <circle class="map-ring" cx="${MAP_C}" cy="${MAP_C}" r="${MAP_R}"></circle>
  <circle class="map-medallion" cx="${mapXY(-90, MAP_R).x}" cy="${mapXY(-90, MAP_R).y}" r="10"></circle>
  <g class="map-entrance-marker" transform="translate(${mapXY(90, MAP_R).x},${mapXY(90, MAP_R).y})">
    <circle class="map-entrance" r="9"></circle>
    <text y="26" text-anchor="middle" font-size="13" font-weight="700" fill="#6B6256"></text>
  </g>
`;
const mapDots = PAINTINGS.map((p, i) => {
  const { x, y } = mapXY(p.angleDeg);
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('class', 'map-dot');
  g.setAttribute('transform', `translate(${x},${y})`);
  g.setAttribute('role', 'button');
  g.setAttribute('tabindex', '0');
  g.setAttribute('aria-label', `${i + 1}. ${p.titleKey}`);
  g.innerHTML = `<circle class="dot-core" r="15"></circle><text y="1">${i + 1}</text>`;
  g.addEventListener('click', () => { closeModal(); chooseStation(i); });
  g.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closeModal(); chooseStation(i); }
  });
  mapSvg.appendChild(g);
  return g;
});
const mapEntranceLabel = mapSvg.querySelector('.map-entrance-marker text');

// --- Rendering --------------------------------------------------------------
function applyStaticI18n() {
  document.documentElement.lang = locale === 'zh-CN' ? 'zh-CN' : 'en';
  document.title = t('app.title');
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const text = t(key);
    const span = el.querySelector('span[data-i18n]');
    if (span) span.textContent = text;
    else if (el.children.length === 0) el.textContent = text;
  });
  $('title-kicker').textContent = t('app.kicker');
  $('title-name').textContent = t('app.title');
  $('title-sub').textContent = t('app.subtitle');
  $('title-foot').textContent = t('title.foot');
  $('title-keyboard').textContent = t(titleHintKey({ hasHost: Boolean(host), coarsePointer }));
  $('btn-lang').textContent = t('lang.toggle');
  $('btn-title-lang').textContent = t('lang.toggle');
  mapEntranceLabel.textContent = t('gallery.entrance');
  $('credits-body').textContent = t('legal.credits.body');
  $('privacy-body').textContent = t('legal.privacy.body');
  applyAriaI18n();
}

// Refresh assistive labels that are not driven by data-i18n text nodes.
// Marker labels inside puzzle views are refreshed by each view's setLang.
function applyAriaI18n() {
  $('museum-canvas')?.setAttribute('aria-label', t('aria.canvas'));
  $('station-dock')?.setAttribute('aria-label', t('dock.aria'));
  document.querySelectorAll('.modal-close').forEach((b) => b.setAttribute('aria-label', t('common.close')));
  document.querySelector('.coll-tabs')?.setAttribute('aria-label', t('collection.tabsAria'));
  $('map-svg')?.setAttribute('aria-label', t('collection.mapAria'));
  $('btn-lang')?.setAttribute('aria-label', t('lang.aria'));
  $('btn-title-lang')?.setAttribute('aria-label', t('lang.aria'));
  $('btn-settings')?.setAttribute('aria-label', t('settings.title'));
  $('btn-title-settings')?.setAttribute('aria-label', t('menu.settings'));
  $('btn-hint')?.setAttribute('aria-label', `${t('hud.hint')} (H)`);
  $('btn-map')?.setAttribute('aria-label', `${t('hud.map')} (M)`);
  $('btn-archive')?.setAttribute('aria-label', `${t('hud.archive')} (C)`);
  $('btn-pause')?.setAttribute('aria-label', `${t('pause.title')} (Esc)`);
  $('btn-center')?.setAttribute('aria-label', t('hud.center'));
  $('btn-turn-left')?.setAttribute('aria-label', t('hud.turnLeft'));
  $('btn-turn-right')?.setAttribute('aria-label', t('hud.turnRight'));
  $('vol-master')?.setAttribute('aria-label', t('settings.volume.master'));
  $('vol-sfx')?.setAttribute('aria-label', t('settings.volume.sfx'));
  $('vol-ambience')?.setAttribute('aria-label', t('settings.volume.ambience'));
  $('vol-music')?.setAttribute('aria-label', t('settings.volume.music'));
}

function objectiveProgressText(p) {
  const rec = state.paintings[p.id];
  const ps = rec?.puzzleState ?? {};
  if (rec?.status === 'restored') return t('gallery.stationStatus.restored');
  if (p.kind === 'find') return t('hud.findProgress', { found: ps.found?.length ?? 0, total: p.targets });
  if (p.kind === 'tiles') return t('hud.tilesProgress', { locked: ps.lockedTiles?.length ?? 0, total: p.targets });
  return t('hud.sequenceProgress', { step: ps.step ?? 0, total: p.targets });
}

function render() {
  applyStaticI18n();
  document.body.classList.toggle('at-station', currentStation >= 0);

  const restored = restoredCount(state);
  const stars = totalStars(state);
  $('hud-progress').textContent = t('gallery.progress', { restored });
  $('hud-stars').textContent = t('gallery.starsTotal', { stars });

  PAINTINGS.forEach((p, i) => {
    const b = dockButtons[i];
    b.querySelector('.dock-name').textContent = t(p.dockKey ?? p.titleKey);
    b.setAttribute('aria-label', `${i + 1}. ${t(p.titleKey)} · ${t(p.authorKey)}`);
    b.classList.toggle('selected', currentStation === i);
    b.classList.toggle('restored', state.paintings[p.id]?.status === 'restored');
    b.setAttribute('aria-pressed', String(currentStation === i));
    const dot = mapDots[i];
    dot.classList.toggle('selected', currentStation === i);
    dot.classList.toggle('restored', state.paintings[p.id]?.status === 'restored');
    dot.classList.toggle('available', state.paintings[p.id]?.status !== 'restored');
    dot.setAttribute('aria-label', `${i + 1}. ${t(p.titleKey)} — ${state.paintings[p.id]?.status === 'restored' ? t('gallery.stationStatus.restored') : t('gallery.stationStatus.available')}`);
  });

  if (currentStation >= 0) {
    const p = PAINTINGS[currentStation];
    $('hud-painting').textContent = t(p.titleKey);
    $('hud-author').textContent = t(p.authorKey);
    $('objective-bar').hidden = false;
    $('objective-text').textContent = t(objectiveKey(p), { total: p.targets });
    $('objective-progress').textContent = objectiveProgressText(p);
    $('btn-center').hidden = false;
  } else {
    $('hud-painting').textContent = t('gallery.title');
    $('hud-author').textContent = '';
    $('objective-bar').hidden = true;
    $('btn-center').hidden = true;
  }
  syncEdgeTurns();

  $('btn-continue').hidden = !hasProgress(state);
  syncSettingsUI();
  renderMapList();
  renderArchive();
  museum?.syncState?.(state);
  museum?.refreshLabels?.();
  updateStageChrome();
}

function renderMapList() {
  const list = $('map-list');
  list.innerHTML = '';
  PAINTINGS.forEach((p, i) => {
    const rec = state.paintings[p.id];
    const restored = rec?.status === 'restored';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `map-list-btn${restored ? ' restored' : ''}`;
    b.innerHTML = `
      <span class="map-no">${i + 1}</span>
      <span class="map-name"><strong></strong><small></small></span>
      <span class="map-stars">${restored ? '★'.repeat(rec.bestStars) + '☆'.repeat(3 - rec.bestStars) : ''}</span>`;
    b.querySelector('strong').textContent = t(p.titleKey);
    b.querySelector('small').textContent = restored ? t('gallery.stationStatus.restored') : t('gallery.stationStatus.available');
    b.addEventListener('click', () => { closeModal(); chooseStation(i); });
    list.appendChild(b);
  });
}

function renderArchive() {
  const grid = $('archive-grid');
  grid.innerHTML = '';
  if (state.gallery.allComplete) {
    const banner = document.createElement('div');
    banner.className = 'cert-all-banner';
    banner.innerHTML = `<span class="trophy" aria-hidden="true"><svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="#C98A1B" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" fill="#FFD23F"/><path d="M7 6H4a3 3 0 0 0 3 5M17 6h3a3 3 0 0 1-3 5"/><path d="M12 7.2l.8 1.7 1.9.2-1.4 1.3.4 1.9-1.7-.9-1.7.9.4-1.9-1.4-1.3 1.9-.2Z" fill="#C98A1B" stroke="none"/></svg></span><span><strong></strong><p></p></span>`;
    banner.querySelector('strong').textContent = t('cert.all');
    banner.querySelector('p').textContent = t('cert.all.desc');
    grid.appendChild(banner);
  }
  PAINTINGS.forEach((p) => {
    const rec = state.paintings[p.id];
    const restored = rec?.status === 'restored';
    const card = document.createElement('article');
    card.className = `cert-card${restored ? '' : ' locked'}${p.id === 'p6' && restored ? ' gold' : ''}`;
    const stars = restored ? rec.bestStars : 0;
    card.innerHTML = `
      <img class="cert-thumb" src="${p.thumb}" alt="${t(p.titleKey)}" loading="lazy">
      <span class="cert-no">${t('cert.no', { no: p.no })}</span>
      <span class="cert-name"></span>
      <span class="cert-stars" aria-label="${t('cert.stars')}">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
      <span class="cert-meta"></span>
      <span class="cert-lock">${restored ? '' : t('cert.locked')}</span>`;
    card.querySelector('.cert-name').textContent = t(p.certKey);
    const meta = card.querySelector('.cert-meta');
    if (restored) {
      const parts = [];
      if (rec.restoredAt) parts.push(t('cert.date', { date: formatDate(rec.restoredAt, locale) }));
      if (rec.bestDurationMs != null) parts.push(t('cert.time', { time: formatDurationLocal(rec.bestDurationMs) }));
      meta.textContent = parts.join(' · ');
    }
    grid.appendChild(card);
  });
}

function formatDurationLocal(ms) {
  // Local wrapper so renderArchive stays t()-only for strings.
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60), s = total % 60;
  return locale === 'en-US' ? (m > 0 ? `${m}m ${s}s` : `${s}s`) : (m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`);
}

// --- Modal management -------------------------------------------------------
const MODAL_IDS = ['settings-modal', 'pause-modal', 'collection-modal', 'credits-modal', 'privacy-modal'];
function closeAllModals() {
  MODAL_IDS.forEach((id) => { $(id).hidden = true; });
  activeModal = null;
}
function openModal(id) {
  closeAllModals();
  // The reward panel (z-60) and finale (z-70) are overlay layers too; never
  // let them stack above a modal backdrop (z-50) and block its close button.
  rewardPanel?.hide?.();
  finaleOverlay?.hide?.();
  $(id).hidden = false;
  activeModal = id;
  syncEdgeTurns();
  $(id).querySelector('button')?.focus?.();
  if (id === 'pause-modal') void audio.setPaused(true);
  // Freeze puzzle simulation + cinematic clock while any modal is open.
  puzzleStage?.setPaused?.(true);
  guide?.setPaused?.(true);
  noteActivity();
}
function closeModal() {
  const wasPause = activeModal === 'pause-modal';
  closeAllModals();
  syncEdgeTurns();
  if (wasPause) void audio.setPaused(false);
  puzzleStage?.setPaused?.(false);
  guide?.setPaused?.(false);
  settingsReturn = null;
  noteActivity();
}
function openSettings(fromPause = false) {
  settingsReturn = fromPause ? 'pause' : null;
  if (fromPause) $('pause-modal').hidden = true;
  openModal('settings-modal');
  syncSettingsUI();
}
function closeSettings() {
  $('settings-modal').hidden = true;
  if (settingsReturn === 'pause') {
    $('pause-modal').hidden = false;
    activeModal = 'pause-modal';
    // Settings was opened over pause; the stage stays frozen.
    puzzleStage?.setPaused?.(true);
    // The pause menu is still open, so the guide stays suspended too.
    guide?.setPaused?.(true);
  } else {
    activeModal = null;
    puzzleStage?.setPaused?.(false);
    guide?.setPaused?.(false);
  }
  settingsReturn = null;
  syncEdgeTurns();
}
// Returns true when the back gesture was consumed (a modal closed or the pause
// menu opened); false at the title screen with nothing to close, so the Android
// host can finish the activity.
function handleEscape() {
  if (activeModal === 'settings-modal') { closeSettings(); return true; }
  if (activeModal && activeModal !== 'pause-modal') { closeModal(); return true; }
  if (activeModal === 'pause-modal') { closeModal(); return true; }
  if (started) { openPause(); return true; }
  return false;
}
// Native Android host Back/Menu seam: LaunchActivity evaluates
// `window.__mmPause()` and finishes only when it returns false.
globalThis.__mmPause = () => handleEscape();
function openPause() { openModal('pause-modal'); }
function resumeGame() { closeModal(); }

// --- Settings UI ------------------------------------------------------------
function syncSettingsUI() {
  const s = state.settings;
  $('vol-master').value = Math.round(s.masterVolume * 100);
  $('vol-sfx').value = Math.round(s.sfxVolume * 100);
  $('vol-ambience').value = Math.round(s.ambienceVolume * 100);
  $('vol-music').value = Math.round(s.musicVolume * 100);
  $('tog-subtitles').setAttribute('aria-checked', String(s.subtitles));
  $('tog-reduced').setAttribute('aria-checked', String(s.reducedMotion));
  $('tog-contrast').setAttribute('aria-checked', String(s.highContrast));
  $('tog-haptics').setAttribute('aria-checked', String(s.haptics));
  document.querySelectorAll('#set-language button').forEach((b) =>
    b.classList.toggle('active', b.dataset.lang === locale));
  document.querySelectorAll('#set-textscale button').forEach((b) =>
    b.classList.toggle('active', Number(b.dataset.scale) === s.textScale));
  document.querySelectorAll('#set-dwell button').forEach((b) =>
    b.classList.toggle('active', Number(b.dataset.dwell) === s.dwellMs));
  document.querySelectorAll('#set-snap button').forEach((b) =>
    b.classList.toggle('active', Number(b.dataset.snap) === s.snapTurnDeg));
  document.documentElement.style.setProperty('--text-scale', String(s.textScale));
  document.body.classList.toggle('reduce-motion', s.reducedMotion);
  document.body.classList.toggle('high-contrast', s.highContrast);
}

function applySettingPatch(patch) {
  state = updateSettings(state, patch);
  audio.setVolumes(state.settings);
  if (patch.reducedMotion !== undefined) museum?.setReducedMotion?.(patch.reducedMotion);
  if (patch.dwellMs !== undefined) {
    input?.setDwellMs?.(patch.dwellMs);
    // The find hint interpolates the dwell seconds; re-render it live.
    puzzleStage?.refreshHint?.();
  }
  persist();
  syncSettingsUI();
}

$('vol-master').addEventListener('input', (e) => applySettingPatch({ masterVolume: Number(e.target.value) / 100 }));
$('vol-sfx').addEventListener('input', (e) => applySettingPatch({ sfxVolume: Number(e.target.value) / 100 }));
$('vol-ambience').addEventListener('input', (e) => applySettingPatch({ ambienceVolume: Number(e.target.value) / 100 }));
$('vol-music').addEventListener('input', (e) => applySettingPatch({ musicVolume: Number(e.target.value) / 100 }));
$('tog-subtitles').addEventListener('click', () => {
  applySettingPatch({ subtitles: !state.settings.subtitles });
  if (!state.settings.subtitles) $('subtitle').hidden = true;
});
$('tog-reduced').addEventListener('click', () => applySettingPatch({ reducedMotion: !state.settings.reducedMotion }));
$('tog-contrast').addEventListener('click', () => applySettingPatch({ highContrast: !state.settings.highContrast }));
$('tog-haptics').addEventListener('click', () => applySettingPatch({ haptics: !state.settings.haptics }));
document.querySelectorAll('#set-language button').forEach((b) =>
  b.addEventListener('click', () => changeLanguage(b.dataset.lang)));
document.querySelectorAll('#set-textscale button').forEach((b) =>
  b.addEventListener('click', () => applySettingPatch({ textScale: Number(b.dataset.scale) })));
document.querySelectorAll('#set-dwell button').forEach((b) =>
  b.addEventListener('click', () => applySettingPatch({ dwellMs: Number(b.dataset.dwell) })));
document.querySelectorAll('#set-snap button').forEach((b) =>
  b.addEventListener('click', () => applySettingPatch({ snapTurnDeg: Number(b.dataset.snap) })));
$('btn-replay-guide').addEventListener('click', replayGuide);

$('btn-reset-save').addEventListener('click', () => {
  const btn = $('btn-reset-save');
  const confirm = $('reset-confirm');
  if (!resetArmed) {
    resetArmed = true;
    confirm.hidden = false;
    btn.classList.add('armed');
    btn.textContent = t('common.confirm');
    clearTimeout(resetArmTimer);
    resetArmTimer = setTimeout(disarmReset, 4000);
    return;
  }
  clearTimeout(resetArmTimer);
  clearTimeout(finaleTimer);
  finaleTimer = null;
  clearSave(storage);
  state = createInitialState({ language: locale, reducedMotion: systemReduced });
  persist();
  disarmReset();
  closeAllModals();
  guide?.cancel();
  started = false;
  currentStation = -1;
  $('hud').hidden = true;
  $('station-dock').hidden = true;
  $('title-screen').hidden = false;
  puzzleStage?.setPaused?.(false);
  puzzleStage?.close();
  rewardPanel?.hide();
  finaleOverlay?.hide();
  museum?.goToCenter({ instant: true });
  museum?.mascotToBench?.();
  render();
  updateStageChrome();
  toast(t('settings.resetSave.done'));
});
function disarmReset() {
  resetArmed = false;
  $('reset-confirm').hidden = true;
  const btn = $('btn-reset-save');
  btn.classList.remove('armed');
  btn.textContent = t('settings.resetSave');
}

$('btn-export').addEventListener('click', async () => {
  const json = JSON.stringify(state, null, 2);
  try {
    // Host path writes through MediaStore and awaits the real write result;
    // browser path uses the Blob download. Either way the feedback is truthful.
    await saveFile({ filename: 'meme-museum-save.json', mime: 'application/json', text: json });
    toast(t('settings.exportSave.ok'));
  } catch {
    toast(t('settings.exportSave.bad'));
  }
});
$('btn-import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const v = JSON.parse(text);
    if (!v || v.schemaVersion !== 1) throw new Error('bad schema');
    state = parseSave(text);
    locale = state.language;
    state = setLanguage(state, locale);
    audio.setVolumes(state.settings);
    museum?.setReducedMotion?.(state.settings.reducedMotion);
    input?.setDwellMs?.(state.settings.dwellMs);
    document.documentElement.style.setProperty('--text-scale', String(state.settings.textScale));
    persist();
    render();
    // The mounted puzzle view keeps its old closure/state; remount it from
    // the imported save when a station bench is open.
    if (currentStation >= 0) puzzleStage?.reload();
    toast(t('settings.importSave.ok'));
  } catch {
    toast(t('settings.importSave.bad'));
  } finally {
    e.target.value = '';
  }
});

// --- Core actions -----------------------------------------------------------
function changeLanguage(next) {
  if (next !== 'zh-CN' && next !== 'en-US') return;
  locale = next;
  state = setLanguage(state, locale);
  persist();
  museum?.setLanguage?.(locale);
  puzzleStage?.setLang?.(locale);
  render();
  audio.uiTick();
}
function toggleLanguage() { changeLanguage(locale === 'zh-CN' ? 'en-US' : 'zh-CN'); }

// Settings → "Replay Intro Guide": re-run the GDD §3.2 zero-text script from
// the gallery-center beat. Works from the title settings (boots the game) and
// from in-game/pause settings (returns to center first). The scripted first
// beat targets station 1's find puzzle; a certified p1 opens the RestoredView,
// so its active run is reset with restartPainting (certificate and best stars
// are preserved) to keep the first-target / first-pinch beats playable.
function replayGuide() {
  settingsReturn = null;
  closeAllModals();
  void audio.setPaused(false);
  puzzleStage?.setPaused?.(false);
  rewardPanel?.hide?.();
  finaleOverlay?.hide?.();
  if (!started) {
    startGame(false);
    guide?.start();
    return;
  }
  if (currentStation >= 0) goCenter();
  state = restartPainting(state, PAINTINGS[0].id);
  persist();
  render();
  updateStageChrome();
  toast(t('toast.guideReplay'), 2400);
  guide?.start();
}

function startGame(continuing = false) {
  if (started) return;
  started = true;
  void audio.unlock();
  audio.startAmbience();
  audio.uiConfirm();
  $('title-screen').hidden = true;
  $('hud').hidden = false;
  $('station-dock').hidden = false;
  input?.setEnabled(true);
  // The §3.2 zero-text guide owns tutorial.intro60sDone: it is marked only
  // when the scripted beats finish (see guide onFinish), not at click time.
  const runIntroGuide = !state.tutorial.intro60sDone;
  state = bumpSession(state);
  persist();
  const lastId = state.gallery.lastStation;
  const lastIndex = PAINTINGS.findIndex((p) => p.id === lastId);
  if (continuing && lastIndex >= 0) {
    // A save whose first-60-seconds script never reached its second-line
    // checkpoint (player paused → title mid-intro) resumes the guide from the
    // gallery beat before teleporting to the last station. guide.start() enters
    // the gallery phase; chooseStation's notifyStation then transitions it to
    // the station phase normally. Completed tutorials keep the direct jump.
    if (runIntroGuide) guide?.start();
    chooseStation(lastIndex, { fromContinue: true });
    showSubtitle(t('blob.welcomeBack'), 7000);
  } else {
    museum?.goToCenter({ instant: true });
    render();
    showSubtitle(t('blob.greeting'), 10000);
    audio.chirp('giggle');
    museum?.blobPlay('giggle');
    // New players get the full first-60-seconds orchestration; returning
    // players (flag already true) only see it via Settings → Replay Guide.
    if (runIntroGuide) guide?.start();
  }
  announce(t('app.subtitle'));
}

function chooseStation(i, { fromContinue = false } = {}) {
  const p = PAINTINGS[i];
  if (!p) return;
  if (!started && !fromContinue) return;
  if (activeModal && activeModal !== 'pause-modal') return;
  // A certificate panel left open from the previous station must not float
  // over the new bench (the mid-cine commit flush inside open() may re-show
  // the just-completed painting's panel afterwards).
  rewardPanel?.hide?.();
  // The opening/hint subtitle must not linger over the freshly opened bench.
  clearTimeout(subtitleTimer);
  $('subtitle').hidden = true;
  currentStation = i;
  state = setLastStation(state, p.id);
  persist();
  input?.clearHover?.();
  museum?.goToStation(i);
  museum?.mascotAtStation(i);
  flashTransition();
  // Directional teleport sweep: pan follows the station's angle from the
  // centre camera (p1 right +0.5, p6 left -0.5, p3 hard right, p5 hard left).
  // goToStation resets the rig yaw to 0 and faces the painting, so the
  // centre-based pan is the correct station-entry cue.
  audio.teleport({ pan: stationPanForCenter(p.angleDeg) });
  render();
  puzzleStage?.open(i);
  noteActivity();
  updateStageChrome();
  guide?.notifyStation(i);
  announce(`${i + 1}. ${t(p.titleKey)}`);
}

function goCenter() {
  if (currentStation < 0) return;
  currentStation = -1;
  puzzleStage?.close();
  museum?.goToCenter();
  museum?.mascotToBench();
  flashTransition();
  audio.uiTick();
  render();
  updateStageChrome();
}

function updateStageChrome() {
  const btn = $('btn-reopen-stage');
  if (btn) btn.hidden = !(currentStation >= 0 && !puzzleStage?.isOpen);
}

function refreshObjectiveText() {
  if (currentStation < 0) return;
  const p = PAINTINGS[currentStation];
  $('objective-progress').textContent = objectiveProgressText(p);
}

function giveConcreteHint({ source = 'button', level = 1 } = {}) {
  if (currentStation < 0) return;
  // Hints only count toward the star rating while the puzzle is actively
  // playing: not during the restore cinematic (the commit derives stars from
  // hintsUsed) and not on the static RestoredView of a certified painting.
  if (puzzleStage?.phase !== 'playing') return;
  const p = PAINTINGS[currentStation];
  state = addHint(state, p.id);
  persist();
  refreshObjectiveText();
  showSubtitle(t(p.hintKey), 11000);
  audio.hint();
  museum?.hintPulse(currentStation);
  museum?.mascotPeek(currentStation);
  museum?.blobPlay('point');
  puzzleStage?.hint({ level });
  if (source === 'button') toast(t('toast.hintUsed'), 2200);
  announce(t(p.hintKey));
}

function useHint() {
  noteActivity();
  if (currentStation >= 0) {
    if (puzzleStage?.phase === 'playing') {
      giveConcreteHint({ source: 'button', level: 1 });
    } else if (!puzzleStage?.isOpen) {
      // Bench was collapsed: reopen it and deliver the hint into the fresh view.
      puzzleStage?.open(currentStation);
      updateStageChrome();
      giveConcreteHint({ source: 'button', level: 1 });
    }
    // cinematic / done: the stage hint button is disabled; ignore.
  } else {
    showSubtitle(t('hint.center'), 8000);
    audio.hint();
    museum?.blobPlay('point');
  }
}

// 20 s idle: Blob peeks from the frame and pulses the next unfinished target.
function fireIdleHint(count) {
  if (currentStation < 0) return;
  giveConcreteHint({ source: 'idle', level: count >= 2 ? 2 : 1 });
}

function frameTick(dtSeconds) {
  input?.update(dtSeconds);
  const dtMs = dtSeconds * 1000;
  // Modals/pause freeze the puzzle views and the cinematic clock (the stage
  // also has its own paused gate). Guard the dispatch so a view error can
  // never propagate into the three.js animation callback and kill the loop.
  if (!activeModal) {
    try {
      puzzleStage?.update(dtMs);
    } catch (err) {
      console.error('[MemeMuseum] puzzle stage update failed:', err);
    }
  }
  const eligible = started && currentStation >= 0 && !activeModal &&
    puzzleStage?.isOpen && puzzleStage.phase === 'playing';
  if (eligible) {
    const r = idleClock.update(dtMs);
    if (r.triggered) fireIdleHint(r.count);
  }
}

function switchCollectionTab(tab) {
  collTab = tab === 'certs' ? 'certs' : 'map';
  $('coll-pane-map').hidden = collTab !== 'map';
  $('coll-pane-certs').hidden = collTab !== 'certs';
  document.querySelectorAll('.coll-tab').forEach((b) => {
    const on = b.dataset.tab === collTab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
}
function openCollection(tab = 'map') {
  state = markPanelsViewed(state, { map: tab === 'map', archive: tab === 'certs' });
  persist();
  renderMapList();
  renderArchive();
  switchCollectionTab(tab);
  openModal('collection-modal');
  audio.uiTick();
}
function openMap() { openCollection('map'); }
function openArchive() { openCollection('certs'); }

function backToTitle() {
  clearTimeout(finaleTimer);
  finaleTimer = null;
  closeAllModals();
  guide?.cancel();
  void audio.setPaused(false);
  puzzleStage?.setPaused?.(false);
  started = false;
  currentStation = -1;
  $('hud').hidden = true;
  $('station-dock').hidden = true;
  $('title-screen').hidden = false;
  puzzleStage?.close();
  rewardPanel?.hide();
  finaleOverlay?.hide();
  museum?.goToCenter({ instant: true });
  museum?.mascotToBench?.();
  render();
  updateStageChrome();
}

function onBackground() {
  audio.interrupt();
  input?.clearHover?.();
  persist();
}

function onForeground() {
  // Returning from background/host resume: bring audio back without waiting
  // for a canvas gesture (HUD/modal clicks do not hit the canvas listeners).
  if (started) void audio.resumeByUser();
}

// --- Button wiring ----------------------------------------------------------
$('btn-start').addEventListener('click', () => startGame(false));
$('btn-continue').addEventListener('click', () => startGame(true));
$('btn-title-lang').addEventListener('click', toggleLanguage);
$('btn-lang').addEventListener('click', toggleLanguage);
$('btn-title-settings').addEventListener('click', () => openSettings(false));
$('btn-settings').addEventListener('click', () => openSettings(false));
$('settings-close').addEventListener('click', closeSettings);
$('btn-hint').addEventListener('click', useHint);
$('btn-map').addEventListener('click', openMap);
$('btn-archive').addEventListener('click', openArchive);
$('btn-pause').addEventListener('click', openPause);
$('pause-resume').addEventListener('click', resumeGame);
$('pause-settings').addEventListener('click', () => openSettings(true));
$('pause-title-btn').addEventListener('click', backToTitle);
$('pause-restart').addEventListener('click', () => {
  if (currentStation >= 0) {
    state = restartPainting(state, PAINTINGS[currentStation].id);
    persist();
    render();
    puzzleStage?.reload();
    noteActivity();
    toast(t('pause.restartDone'));
  }
  resumeGame();
});
$('collection-close').addEventListener('click', closeModal);
document.querySelectorAll('.coll-tab').forEach((b) => {
  b.addEventListener('click', () => { switchCollectionTab(b.dataset.tab); audio.uiTick(); });
});
$('credits-close').addEventListener('click', closeModal);
$('credits-ok').addEventListener('click', closeModal);
$('btn-credits').addEventListener('click', () => openModal('credits-modal'));
$('btn-privacy').addEventListener('click', () => openModal('privacy-modal'));
$('privacy-close').addEventListener('click', closeModal);
$('privacy-ok').addEventListener('click', closeModal);
$('btn-center').addEventListener('click', goCenter);
$('btn-turn-left').addEventListener('click', () => handleTurn(-1));
$('btn-turn-right').addEventListener('click', () => handleTurn(1));
$('btn-reopen-stage').addEventListener('click', () => {
  if (currentStation >= 0) { puzzleStage?.open(currentStation); noteActivity(); updateStageChrome(); }
});

// Clicking a backdrop closes the top modal (except settings? allow all).
for (const id of MODAL_IDS) {
  $(id).addEventListener('pointerdown', (e) => {
    if (e.target === $(id)) {
      if (id === 'settings-modal') closeSettings();
      else closeModal();
    }
  });
}

window.addEventListener('beforeunload', persist);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
// Any user gesture (including HUD/modal/dock clicks outside the 3D canvas)
// can unlock/resume the audio context.
document.addEventListener('pointerdown', () => { if (started) void audio.resumeByUser(); }, { passive: true });

// --- Scene + unified input --------------------------------------------------
try {
  museum = createMuseumScene({
    canvas: $('museum-canvas'),
    t,
    getLocale: () => locale,
    onFrame: (dt) => frameTick(dt),
    onXRStation: (i) => chooseStation(i),
    onSession: (session) => visibility.watch(session),
    hasFocus: visibility.available,
    onContextLost: () => toast(t('error.loadAsset')),
    onContextRestored: () => {
      toast(t('error.contextRestored'), 1200);
      // The three renderer cannot cheaply rebuild all GPU resources here;
      // reload from the persisted save (every action is persisted).
      setTimeout(() => location.reload(), 700);
    },
  });
  document.body.dataset.renderer = 'webgl';
} catch (err) {
  document.body.dataset.renderer = 'dom';
  toast(t('error.loadAsset'));
}

input = createInputController({
  canvas: $('museum-canvas'),
  ringEl: $('dwell-ring'),
  dwellMs: state.settings.dwellMs,
  reducedMotion: state.settings.reducedMotion,
  persistentRing: spatialHost,
  pick: (x, y) => museum?.pick?.(x, y) ?? -1,
  onHover: (id) => museum?.setHover?.(id),
  onActivate: (id) => chooseStation(id),
  onDwellConfirm: (id) => { audio.pinch(); chooseStation(id); },
  onDragLook: (dx, dy) => museum?.lookDrag?.(dx, dy),
  onKey: (action, payload) => routeKey(action, payload),
  onFirstGesture: () => { if (started) void audio.resumeByUser(); },
});
input.setEnabled(false); // title screen first; enabled on Start

// --- Puzzle stage + reward + finale composition -----------------------------
function handleViewComplete(p, { durationMs } = {}) {
  noteActivity();
  audio.complete();
  showSubtitle(t(p.successKey), 9000);
  guide?.notifyViewComplete(p);
  const idx = PAINTINGS.findIndex((x) => x.id === p.id);
  museum?.playRestore(idx);
  museum?.mascotCelebrate({ withHat: p.id === 'p6' });
  void durationMs;
}

function commitRestored(p, { durationMs } = {}) {
  state = completePainting(state, p.id, { durationMs: Math.max(1000, Math.round(durationMs ?? 0)) });
  persist();
  render();
  const rec = state.paintings[p.id];
  rewardPanel?.show(p, rec, { isFinal: state.gallery.allComplete });
  if (state.gallery.allComplete) {
    // Track the timer so reset / back-to-title / a later replay cannot leave
    // a stale finale popping over a fresh state.
    clearTimeout(finaleTimer);
    finaleTimer = setTimeout(() => {
      finaleTimer = null;
      museum?.finale();
      finaleOverlay?.show(state);
    }, 2600);
  }
}

function nextUnrestoredStation() {
  if (currentStation < 0) return 0;
  for (let k = 1; k <= PAINTINGS.length; k++) {
    const i = (currentStation + k) % PAINTINGS.length;
    if (state.paintings[PAINTINGS[i].id]?.status !== 'restored') return i;
  }
  return (currentStation + 1) % PAINTINGS.length;
}

puzzleStage = createPuzzleStage({
  root: $('puzzle-stage-root'),
  t,
  getLocale: () => locale,
  getState: () => state,
  audio,
  haptic,
  onPatch: (paintingId, patch) => {
    state = patchPuzzleState(state, paintingId, patch);
    persist();
    refreshObjectiveText();
    guide?.notifyPatch(paintingId, patch, state);
  },
  onActivity: noteActivity,
  onWrongAttempt: (paintingId) => {
    // GDD §6/§7: wrong sequence presses are recorded (and feed the stats) but
    // never cost stars; the view's next-target pulse is the free teaching cue.
    state = recordWrongAttempts(state, paintingId);
    persist();
  },
  onViewComplete: handleViewComplete,
  onCommitRestored: commitRestored,
  onHintButton: useHint,
  onClose: updateStageChrome,
  onReplay: (i) => {
    state = restartPainting(state, PAINTINGS[i].id);
    persist();
    render();
    puzzleStage?.open(i);
    noteActivity();
  },
  onViewCert: () => openCollection('certs'),
  // Puzzle-view speech (blob giggle on the big blob, wrong-order/spot oops):
  // route through the same subtitle + screen-reader announce channel as the
  // guide and success lines.
  onSayText: (text, ms = 4200) => {
    showSubtitle(text, ms);
    announce(text);
  },
});

rewardPanel = createRewardPanel({
  root: $('reward-root'),
  t,
  getLocale: () => locale,
  audio,
  onNext: () => {
    if (rewardPanel?.current?.isFinal) openCollection('certs');
    else chooseStation(nextUnrestoredStation());
  },
  onCollection: () => openCollection('certs'),
  onStay: () => puzzleStage?.reload(),
});

finaleOverlay = createFinaleOverlay({
  root: $('finale-root'),
  t,
  getLocale: () => locale,
  audio,
  onCollection: () => openCollection('certs'),
  onRoam: () => noteActivity(),
});

// --- Zero-text first-60-seconds guide (GDD §3.2) ---------------------------
// Resolve the real DOM cues inside the mounted puzzle bench. The find view's
// big guided blob is the scripted first target; sequence/tiles fall back to
// their next interactive marker so a replay on another station still works.
function resolveStageMarker(i, { next = false } = {}) {
  const root = $('puzzle-stage-root');
  if (!root || i < 0) return null;
  const p = PAINTINGS[i];
  if (p?.kind === 'find') {
    const markers = [...root.querySelectorAll('.find-marker')];
    // Both the first-target lock and the next-pulse must skip already-caught
    // markers: after a mid-script exit → Continue the saved run remounts with
    // p1-big already .caught, and the strong ring must not lock a collected
    // target (onboarding 问题4 / P1).
    const live = markers.filter((m) => !m.classList.contains('caught'));
    return live.find((m) => m.dataset.targetId?.endsWith('-big')) ?? live[0] ?? markers[0] ?? null;
  }
  if (p?.kind === 'sequence') {
    const markers = [...root.querySelectorAll('.seq-marker')];
    return (next
      ? markers.find((m) => !m.classList.contains('lit'))
      : markers.find((m) => m.classList.contains('is-next'))) ?? markers[0] ?? null;
  }
  return root.querySelector('.tile-piece') ?? root.querySelector('.tile-slot') ?? null;
}

const guideLayer = createGuideLayer($('app'));
const guide = createGuideDirector({
  overlay: createGuideOverlay(guideLayer),
  t,
  resolveGalleryTarget: () => dockButtons[0] ?? null,
  // Gallery beat nameplate: "从 1 号开始：蒙娜丽莎——…" (localized via the
  // strings layer; the English key reads "Start at Station 1: Mona Lisa — …").
  galleryLabelText: () => t('gallery.cueStation1', { name: t(PAINTINGS[0].titleKey) }),
  resolveFirstTarget: (i) => resolveStageMarker(i, { next: false }),
  resolveNextTarget: (i) => resolveStageMarker(i, { next: true }),
  resolveCatchTarget: (_paintingId, targetId) =>
    $('puzzle-stage-root')?.querySelector(`[data-target-id="${targetId}"]`) ?? null,
  resolveProgressAnchor: () =>
    $('puzzle-stage-root')?.querySelector('[data-role="dots"]') ?? $('objective-progress'),
  say: (key, ms = 10000) => {
    showSubtitle(t(key), ms);
    announce(t(key));
  },
  announce: (text) => announce(text),
  announceProgress: (p) => {
    if (currentStation >= 0) {
      refreshObjectiveText();
      announce($('objective-progress').textContent || objectiveProgressText(p));
    }
  },
  onGalleryCue: () => {
    museum?.hintPulse?.(0);
    museum?.blobPlay?.('point');
  },
  onStationCue: (i) => {
    museum?.hintPulse?.(i);
    museum?.blobPlay?.('point');
  },
  // Free guidance pulse (view.hintNext does not touch hintsUsed / stars).
  onPulseNext: () => { puzzleStage?.hint?.({ level: 1 }); },
  onFirstCatch: () => { haptic(20); },
  onFinish: () => {
    state = markIntroDone(state);
    persist();
  },
  // Early checkpoint after the second scripted collection line (same idempotent
  // state transition as onFinish): a player who exits to the title mid-script
  // and presses Continue re-enters the guide instead of losing the path.
  onIntroScriptDone: () => {
    state = markIntroDone(state);
    persist();
  },
});

// Show the screen-edge turn buttons only in the gallery (started, no station
// open, no modal). Inside a puzzle the arrow keys belong to the puzzle views
// (sequence/tiles keyboard protocols) and must not rotate the camera.
function syncEdgeTurns() {
  const visible = Boolean(started && currentStation < 0 && !activeModal);
  $('btn-turn-left').hidden = !visible;
  $('btn-turn-right').hidden = !visible;
}

// Single funnel for ArrowLeft/Right, A/D, the edge buttons and the QA seam.
// The station guard fixes puzzle arrow-key bubbling into camera snap-turns
// (the tiles pick-up state already stops propagation, but sequence/find and
// the gallery router must be guarded here too).
function handleTurn(dir) {
  if (!started) return;
  if (currentStation >= 0) return;
  const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  if (now - lastTurnAt < TURN_THROTTLE_MS) return;
  lastTurnAt = now;
  turnCount += 1;
  museum?.snapTurn?.(dir, state.settings.snapTurnDeg);
  audio.uiTick?.();
  haptic?.(10);
}
// Future Kotlin/DPAD seam: the Android host can call globalThis.__mmTurn(-1|1)
// through the WebView JS bridge; the same gate/throttle applies.
globalThis.__mmTurn = handleTurn;

function routeKey(action, payload) {
  if (action === 'escape') { handleEscape(); return; }
  if (!started) {
    if (action === 'confirm') startGame(false);
    return;
  }
  if (activeModal) return;
  switch (action) {
    case 'station': chooseStation(payload); break;
    case 'hint': useHint(); break;
    case 'map': openMap(); break;
    case 'archive': openArchive(); break;
    case 'language': toggleLanguage(); break;
    case 'pause': openPause(); break;
    case 'turnLeft': handleTurn(-1); break;
    case 'turnRight': handleTurn(1); break;
    case 'confirm': if (input.hovered >= 0) chooseStation(input.hovered); break;
  }
}

// --- WebXR entry (seam; immersive puzzle layer completed later) ------------
// The three puzzles and certificate UI are DOM layers and are not composited
// into an immersive session yet, so the XR entry stays hidden in this milestone
// even when the browser reports immersive-vr support (the button used to open
// a gallery where the puzzles could not be played in-headset). The Android
// host bridge currently provides only locale/save/haptic methods and no
// openXR, so the button remains hidden there too; it unhides only when a real
// openXR seam is detected.
const xrButton = $('btn-xr');
const bridge = host;
if (typeof bridge?.openXR === 'function') xrButton.hidden = false;
// Intentionally do not unhide for navigator.xr until the spatial puzzle layer
// (or a DOM-in-XR composition path) ships.
void navigator.xr;
xrButton.addEventListener('click', async () => {
  void audio.unlock();
  if (bridge && !museum?.isPresenting?.()) {
    try { bridge.openXR?.(locale, SAVE_KEY); } catch { /* host optional */ }
    return;
  }
  try { await museum?.enter?.(); }
  catch { toast(t('xr.fail')); }
});

// --- Initial paint ----------------------------------------------------------
syncSettingsUI();
render();
if (loaded.corrupted) toast(t('error.saveCorrupt'), 4200);

// Small QA/automation hook (state + action seams for headless checks).
globalThis.MemeMuseum = {
  get state() { return state; },
  get locale() { return locale; },
  start: () => startGame(false),
  continue: () => startGame(true),
  chooseStation,
  goCenter,
  useHint,
  openMap,
  openArchive,
  closeModal,
  changeLanguage,
  completePainting: (id, opts) => {
    state = completePainting(state, id, opts ?? {});
    persist();
    render();
    return state;
  },
  // Headless QA / screenshot seams for the puzzle + reward loop.
  qa: {
    start: () => startGame(false),
    chooseStation,
    goCenter,
    openCollection: (tab) => openCollection(tab ?? 'map'),
    closeModal,
    openStage: () => puzzleStage?.open(currentStation),
    closeStage: () => { puzzleStage?.close(); updateStageChrome(); },
    stage: () => ({
      open: puzzleStage?.isOpen ?? false,
      phase: puzzleStage?.phase ?? null,
      kind: puzzleStage?.viewKind ?? null,
      index: puzzleStage?.currentIndex ?? -1,
    }),
    // Solve the active puzzle through its real logic (triggers the full
    // completion → cinematic → certificate flow). Accepts an optional
    // { elapsedMs } scripted duration for the capture pipeline.
    completeStage: (opts) => puzzleStage?.qaComplete(opts),
    rewardOpen: () => rewardPanel?.isOpen ?? false,
    finaleOpen: () => finaleOverlay?.isOpen ?? false,
    showFinale: () => finaleOverlay?.show(state),
    rewardCurrent: () => rewardPanel?.current ?? null,
    state: () => state,
    locale: () => locale,
    guideState: () => guide?.snapshot() ?? null,
    guideStart: () => guide?.start(),
    guideCancel: () => guide?.cancel(),
    replayGuide,
    // Edge-turn QA seam: goes through the same station gate + 180 ms throttle
    // as keys/buttons; turnCount counts only executed turns.
    turn: (dir) => handleTurn(dir),
    turnCount: () => turnCount,
  },
};
