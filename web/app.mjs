// Composition root for Meme Museum core: boot, UI rendering, action router,
// persistence, audio/lifecycle wiring and the render-loop frame hook.
// Pattern follows pico-space-pro-kit/examples/echo-garden/web/app.mjs (MIT).
import { PAINTINGS, objectiveKey } from './catalog.mjs';
import {
  SAVE_KEY, createInitialState, loadGame, persistGame, clearSave,
  createLocalStorageAdapter, setLanguage, updateSettings, setLastStation,
  markIntroDone, markPanelsViewed, addHint, restartPainting, hasProgress,
  restoredCount, totalStars, parseSave, completePainting, patchPuzzleState,
} from './state.mjs';
import { translate, resolveLocale, formatDate } from './i18n.mjs';
import { watchVisibility } from './lifecycle.mjs';
import { createMuseumScene } from './scene.mjs';
import { createInputController } from './input.mjs';
import { MemeAudio } from './audio.mjs';
import { createPuzzleStage } from './puzzle-stage.mjs';
import { createRewardPanel, createFinaleOverlay } from './reward.mjs';
import { createIdleHintClock } from './mascot.mjs';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const storage = createLocalStorageAdapter(globalThis);
const systemReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// --- Save / locale ---------------------------------------------------------
const loaded = loadGame(storage);
let state = loaded.state;
if (loaded.corrupted && loaded.raw) {
  storage.backupCorrupt?.(loaded.raw);
}
if (!loaded.raw) state = updateSettings(state, { reducedMotion: systemReduced });

let locale = resolveLocale(location.search, state.language, navigator.language);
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

function noteActivity() { idleClock.noteActivity(); }
function haptic(ms = 20) {
  if (!state.settings.haptics) return;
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

const visibility = watchVisibility(document, window, onBackground);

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
  $('title-keyboard').textContent = t('hint.keyboard');
  $('btn-lang').textContent = t('lang.toggle');
  $('btn-title-lang').textContent = t('lang.toggle');
  mapEntranceLabel.textContent = t('gallery.entrance');
  $('credits-body').textContent = t('legal.credits.body');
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
    b.querySelector('.dock-name').textContent = t(p.titleKey);
    b.setAttribute('aria-label', `${i + 1}. ${t(p.titleKey)}，${t(p.authorKey)}`);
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
    banner.innerHTML = `<span class="trophy" aria-hidden="true">🏆</span><span><strong></strong><p></p></span>`;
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
const MODAL_IDS = ['settings-modal', 'pause-modal', 'collection-modal', 'credits-modal'];
function closeAllModals() {
  MODAL_IDS.forEach((id) => { $(id).hidden = true; });
  activeModal = null;
}
function openModal(id) {
  closeAllModals();
  $(id).hidden = false;
  activeModal = id;
  $(id).querySelector('button')?.focus?.();
  if (id === 'pause-modal') void audio.setPaused(true);
  noteActivity();
}
function closeModal() {
  const wasPause = activeModal === 'pause-modal';
  closeAllModals();
  if (wasPause) void audio.setPaused(false);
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
  } else {
    activeModal = null;
  }
  settingsReturn = null;
}
function handleEscape() {
  if (activeModal === 'settings-modal') { closeSettings(); return; }
  if (activeModal && activeModal !== 'pause-modal') { closeModal(); return; }
  if (activeModal === 'pause-modal') { closeModal(); return; }
  if (started) openPause();
}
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
  if (patch.dwellMs !== undefined) input?.setDwellMs?.(patch.dwellMs);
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
  clearSave(storage);
  state = createInitialState({ language: locale, reducedMotion: systemReduced });
  persist();
  disarmReset();
  closeAllModals();
  started = false;
  currentStation = -1;
  $('hud').hidden = true;
  $('title-screen').hidden = false;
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

$('btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'meme-museum-save.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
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

function startGame(continuing = false) {
  if (started) return;
  started = true;
  void audio.unlock();
  audio.startAmbience();
  audio.uiConfirm();
  $('title-screen').hidden = true;
  $('hud').hidden = false;
  input?.setEnabled(true);
  state = markIntroDone(state);
  persist();
  const lastId = state.gallery.lastStation;
  const lastIndex = PAINTINGS.findIndex((p) => p.id === lastId);
  if (continuing && lastIndex >= 0) {
    chooseStation(lastIndex, { fromContinue: true });
    showSubtitle(t('blob.welcomeBack'), 7000);
  } else {
    museum?.goToCenter({ instant: true });
    render();
    showSubtitle(t('blob.greeting'), 10000);
    audio.chirp('giggle');
    museum?.blobPlay('giggle');
  }
  announce(t('app.subtitle'));
}

function chooseStation(i, { fromContinue = false } = {}) {
  const p = PAINTINGS[i];
  if (!p) return;
  if (!started && !fromContinue) return;
  if (activeModal && activeModal !== 'pause-modal') return;
  currentStation = i;
  state = setLastStation(state, p.id);
  persist();
  input?.clearHover?.();
  museum?.goToStation(i);
  museum?.mascotAtStation(i);
  flashTransition();
  audio.teleport();
  render();
  puzzleStage?.open(i);
  noteActivity();
  updateStageChrome();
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
    giveConcreteHint({ source: 'button', level: 1 });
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
  puzzleStage?.update(dtMs);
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
  closeAllModals();
  void audio.setPaused(false);
  started = false;
  currentStation = -1;
  $('hud').hidden = true;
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
$('btn-center').addEventListener('click', goCenter);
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
    setTimeout(() => {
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
  },
  onActivity: noteActivity,
  onWrongHint: (paintingId) => {
    // GDD §5.4: the auto next-target pulse after a wrong sequence press counts
    // as one concrete hint toward the star rating.
    state = addHint(state, paintingId);
    persist();
    refreshObjectiveText();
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
    case 'turnLeft': museum?.snapTurn?.(-1, state.settings.snapTurnDeg); break;
    case 'turnRight': museum?.snapTurn?.(1, state.settings.snapTurnDeg); break;
    case 'confirm': if (input.hovered >= 0) chooseStation(input.hovered); break;
  }
}

// --- WebXR entry (seam; immersive layer completed later) -------------------
const xrButton = $('btn-xr');
const bridge = globalThis.MemeMuseumHost ?? null;
if (bridge) xrButton.hidden = false;
if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr')
    .then((ok) => { if (ok) xrButton.hidden = false; })
    .catch(() => { /* desktop mode */ });
}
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
    // completion → cinematic → certificate flow).
    completeStage: () => puzzleStage?.qaComplete(),
    rewardOpen: () => rewardPanel?.isOpen ?? false,
    finaleOpen: () => finaleOverlay?.isOpen ?? false,
    showFinale: () => finaleOverlay?.show(state),
    rewardCurrent: () => rewardPanel?.current ?? null,
    state: () => state,
    locale: () => locale,
  },
};
