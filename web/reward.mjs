// reward.mjs — Certificate side panel + all-complete finale / share card.
//
// The reward panel is the "second spatial window" seed (GDD §4.1/§4.6 and the
// task brief): a white liquid-glass side panel that slides in after the
// restore cinematic with the awarded 修复证书 (title, painter, year, animated
// stars, date, time). The finale overlay hosts the share card canvas and the
// save-PNG action. Pure data shaping lives in share-card.mjs / state.mjs.
import { formatDate, formatDuration } from './i18n.mjs';
import { el } from './puzzles/view-util.mjs';
import { renderShareCardCanvas } from './share-card.mjs';
import { saveFile } from './download.mjs';

function starRow(stars, { animate = false } = {}) {
  const row = el('span', 'cert-stars-big', { role: 'img', 'aria-label': `★${stars}/3` });
  for (let i = 0; i < 3; i++) {
    const s = el('span', `cert-star${i < stars ? ' on' : ''}`, { text: i < stars ? '★' : '☆', 'aria-hidden': 'true' });
    if (animate && i < stars) s.style.animationDelay = `${0.25 + i * 0.22}s`;
    row.appendChild(s);
  }
  return row;
}

export function createRewardPanel({ root, t, getLocale, audio, onNext, onCollection, onStay } = {}) {
  const panel = el('aside', 'reward-panel glass-panel', { id: 'reward-panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'reward-title', hidden: 'hidden' });
  panel.innerHTML = `
    <header class="reward-header">
      <span class="reward-kicker" data-reward="kicker"></span>
      <button type="button" class="icon-btn modal-close reward-close">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    </header>
    <div class="reward-cert" data-reward="cert">
      <div class="reward-cert-top">
        <img class="reward-thumb" data-reward="thumb" alt="">
        <div class="reward-cert-id">
          <span class="reward-no" data-reward="no"></span>
          <h3 id="reward-title" class="reward-name" data-reward="name"></h3>
        </div>
      </div>
      <div class="reward-stars-line" data-reward="stars"></div>
      <dl class="reward-meta">
        <div><dt data-i18n="cert.painterLabel"></dt><dd data-reward="artist"></dd></div>
        <div><dt data-i18n="cert.yearLabel"></dt><dd data-reward="year"></dd></div>
        <div><dt data-i18n="cert.dateLabel"></dt><dd data-reward="date"></dd></div>
        <div><dt data-i18n="cert.durationLabel"></dt><dd data-reward="time"></dd></div>
      </dl>
    </div>
    <div class="reward-actions">
      <button type="button" class="btn-primary reward-next" data-reward="next"></button>
      <button type="button" class="btn-secondary reward-collection" data-reward="collection"></button>
      <button type="button" class="btn-ghost reward-stay" data-reward="stay"></button>
    </div>
  `;
  root.appendChild(panel);

  const q = (sel) => panel.querySelector(sel);
  q('.reward-close').addEventListener('click', () => { hide(); onStay?.(); });
  q('[data-reward="next"]').addEventListener('click', () => { audio?.uiConfirm?.(); hide(); onNext?.(); });
  q('[data-reward="collection"]').addEventListener('click', () => { audio?.uiTick?.(); hide(); onCollection?.(); });
  q('[data-reward="stay"]').addEventListener('click', () => { audio?.uiTick?.(); hide(); onStay?.(); });

  let current = null;

  function show(painting, rec, { isFinal = false } = {}) {
    current = { painting, rec, isFinal };
    const locale = getLocale?.() ?? 'zh-CN';
    panel.classList.toggle('gold', Boolean(isFinal || painting.id === 'p6'));
    q('.reward-close').setAttribute('aria-label', t('common.close'));
    q('[data-reward="kicker"]').textContent = t('cert.awardHeading');
    q('[data-reward="no"]').textContent = t('cert.no', { no: painting.no });
    q('[data-reward="name"]').textContent = t(painting.certKey);
    const thumb = q('[data-reward="thumb"]');
    thumb.src = painting.thumb;
    thumb.alt = t(painting.titleKey);
    const stars = rec?.bestStars ?? rec?.stars ?? 1;
    const starsLine = q('[data-reward="stars"]');
    starsLine.innerHTML = '';
    starsLine.appendChild(starRow(stars, { animate: true }));
    q('[data-reward="artist"]').textContent = t(`${painting.id}.artist`);
    q('[data-reward="year"]').textContent = t(`${painting.id}.year`);
    q('[data-reward="date"]').textContent = formatDate(rec?.restoredAt ?? new Date().toISOString(), locale);
    const ms = rec?.bestDurationMs ?? rec?.lastDurationMs ?? 0;
    q('[data-reward="time"]').textContent = ms > 0 ? formatDuration(ms, locale) : '—';
    q('[data-reward="next"]').textContent = isFinal ? t('finale.collection') : t('cert.next');
    q('[data-reward="collection"]').textContent = t('cert.collection');
    q('[data-reward="stay"]').textContent = t('cert.stay');
    panel.querySelectorAll('[data-i18n]').forEach((dt) => { dt.textContent = t(dt.getAttribute('data-i18n')); });

    panel.hidden = false;
    // Restart the slide-in animation.
    panel.classList.remove('show');
    void panel.offsetWidth;
    requestAnimationFrame(() => panel.classList.add('show'));
    audio?.certificate?.();
    document.body.classList.add('reward-open');
  }

  function hide() {
    panel.classList.remove('show');
    panel.hidden = true;
    document.body.classList.remove('reward-open');
    current = null;
  }

  return {
    el: panel,
    show,
    hide,
    get isOpen() { return !panel.hidden; },
    get current() { return current; },
  };
}

export function createFinaleOverlay({ root, t, getLocale, audio, onCollection, onRoam } = {}) {
  const backdrop = el('div', 'modal-backdrop finale-backdrop', { id: 'finale-modal', hidden: 'hidden' });
  const card = el('section', 'modal glass-panel finale-card', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'finale-title' });
  card.innerHTML = `
    <button type="button" class="icon-btn modal-close finale-close">
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    </button>
    <p class="finale-kicker" data-f="kicker"></p>
    <h2 id="finale-title" class="finale-heading" data-f="heading"></h2>
    <p class="finale-body" data-f="body"></p>
    <div class="finale-share-frame">
      <canvas class="finale-share-canvas" width="540" height="675" aria-label="share card preview"></canvas>
    </div>
    <div class="finale-actions">
      <button type="button" class="btn-primary" data-f="share"></button>
      <button type="button" class="btn-secondary" data-f="save"></button>
      <button type="button" class="btn-ghost" data-f="collection"></button>
      <button type="button" class="btn-ghost" data-f="roam"></button>
    </div>
    <p class="finale-saved" data-f="saved" hidden></p>
  `;
  backdrop.appendChild(card);
  root.appendChild(backdrop);

  const q = (sel) => card.querySelector(sel);
  let stateRef = null;

  const SHARE_FILENAME = 'meme-museum-restorer-share.png';

  async function renderPreview(state) {
    const canvas = q('.finale-share-canvas');
    // renderShareCardCanvas paints the full 1080×1350 card into the backing
    // store; CSS (.finale-share-canvas) scales the whole card to a contained
    // thumbnail so the preview never crops the design.
    await renderShareCardCanvas(canvas, state, getLocale?.() ?? 'zh-CN', t);
  }

  // Render the full-resolution share card to a PNG Blob via an offscreen
  // canvas (the on-screen preview canvas is only 540×675 backing store).
  async function renderCardBlob() {
    const off = document.createElement('canvas');
    await renderShareCardCanvas(off, stateRef, getLocale?.() ?? 'zh-CN', t);
    const blob = await new Promise((resolve, reject) => {
      off.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('canvas.toBlob returned null'))),
        'image/png',
      );
    });
    return blob;
  }

  function showSavedNote() {
    const savedNote = q('[data-f="saved"]');
    savedNote.textContent = t('finale.shareSaved');
    savedNote.hidden = false;
  }

  function showErrorNote() {
    const savedNote = q('[data-f="saved"]');
    savedNote.textContent = t('error.loadAsset');
    savedNote.hidden = false;
  }

  async function saveImage() {
    if (!stateRef) return;
    const saveBtn = q('[data-f="save"]');
    if (saveBtn) saveBtn.disabled = true;
    try {
      const blob = await renderCardBlob();
      // In the Android host this awaits the MediaStore write confirmation;
      // in a browser it dispatches the normal PNG download.
      await saveFile({ filename: SHARE_FILENAME, mime: 'image/png', blob });
      showSavedNote();
      audio?.certificate?.();
    } catch {
      showErrorNote();
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  // "Share with friends": use the Web Share Level 2 files API when the
  // browser/host supports sharing a PNG File; otherwise fall back to the same
  // host-aware save path as the explicit save button. A user-cancelled share
  // sheet (AbortError) is silent.
  async function shareImage() {
    if (!stateRef) return;
    const shareBtn = q('[data-f="share"]');
    if (shareBtn) shareBtn.disabled = true;
    try {
      const blob = await renderCardBlob();
      const file = new File([blob], SHARE_FILENAME, { type: 'image/png' });
      const nav = globalThis.navigator;
      if (typeof nav?.canShare === 'function' && nav.canShare({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: t('share.title') });
        } catch (err) {
          if (err?.name === 'AbortError') return;
          throw err;
        }
      } else {
        await saveFile({ filename: SHARE_FILENAME, mime: 'image/png', blob });
        showSavedNote();
        audio?.certificate?.();
      }
    } catch {
      showErrorNote();
    } finally {
      if (shareBtn) shareBtn.disabled = false;
    }
  }

  q('.finale-close').addEventListener('click', () => { hide(); onRoam?.(); });
  q('[data-f="share"]').addEventListener('click', () => { void shareImage(); });
  q('[data-f="save"]').addEventListener('click', () => { void saveImage(); });
  q('[data-f="collection"]').addEventListener('click', () => { hide(); onCollection?.(); });
  q('[data-f="roam"]').addEventListener('click', () => { hide(); onRoam?.(); });
  backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) { hide(); onRoam?.(); } });

  function show(state) {
    stateRef = state;
    q('.finale-close').setAttribute('aria-label', t('common.close'));
    q('[data-f="kicker"]').textContent = t('finale.kicker');
    q('[data-f="heading"]').textContent = t('finale.heading');
    q('[data-f="body"]').textContent = t('finale.body');
    q('[data-f="share"]').textContent = t('finale.shareFriend');
    q('[data-f="save"]').textContent = t('finale.save');
    q('[data-f="collection"]').textContent = t('finale.collection');
    q('[data-f="roam"]').textContent = t('finale.roam');
    q('[data-f="saved"]').hidden = true;
    q('[data-f="saved"]').textContent = '';
    backdrop.hidden = false;
    card.classList.remove('finale-in');
    void card.offsetWidth;
    card.classList.add('finale-in');
    void renderPreview(state);
  }

  function hide() { backdrop.hidden = true; }

  return { el: backdrop, show, hide, get isOpen() { return !backdrop.hidden; } };
}
