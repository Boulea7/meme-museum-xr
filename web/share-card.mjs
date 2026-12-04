// share-card.mjs — Ending share card (GDD §4.6 finale / task: "a share card").
// buildShareData is pure and unit-tested; drawShareCard is a canvas vector
// composition (original 黄团 + six PD thumbnails + stars/time/date) used by
// the finale overlay preview and the PNG download.
import { PAINTINGS } from './catalog.mjs';
import { restoredCount, totalStars } from './state.mjs';
import { formatDuration, formatDate } from './i18n.mjs';
import { drawBlob2D, TAU } from './vandal.mjs';

export const SHARE_W = 1080;
export const SHARE_H = 1350;

export function totalRestoredTimeMs(state) {
  return PAINTINGS.reduce((sum, p) => {
    const rec = state?.paintings?.[p.id];
    return sum + (rec?.bestDurationMs ?? rec?.lastDurationMs ?? 0);
  }, 0);
}

export function buildShareData(state, locale, t) {
  const stars = totalStars(state);
  const restored = restoredCount(state);
  const completedAt = state?.gallery?.completedAt ?? state?.updatedAt ?? new Date().toISOString();
  return {
    locale,
    kicker: t('share.kicker'),
    title: t('share.title'),
    stars,
    maxStars: PAINTINGS.length * 3,
    restored,
    total: PAINTINGS.length,
    timeText: formatDuration(totalRestoredTimeMs(state), locale),
    dateText: formatDate(completedAt, locale),
    footer: t('share.footer'),
    cta: t('share.cta'),
    paintings: PAINTINGS.map((p) => ({ id: p.id, thumb: p.thumb, name: t(p.certKey) })),
  };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rr);
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawContainThumb(ctx, img, x, y, w, h, radius) {
  // Contain fit (not cover): portrait painting thumbnails such as the Mona
  // Lisa (343x512) must stay whole inside the 270x184 cell — cover scaling
  // cropped her head and hands (270x403 target). A warm paper base fills the
  // letterbox bands; a blurred cover copy of the same art softens them.
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = '#F1E7D3';
  ctx.fillRect(x, y, w, h);
  if (img) {
    const iw = img.naturalWidth || img.width || w;
    const ih = img.naturalHeight || img.height || h;
    if ('filter' in ctx) {
      const coverScale = Math.max(w / iw, h / ih);
      const bw = iw * coverScale;
      const bh = ih * coverScale;
      ctx.save();
      ctx.filter = 'blur(14px)';
      ctx.drawImage(img, x + (w - bw) / 2, y + (h - bh) / 2, bw, bh);
      ctx.restore();
    }
    const scale = Math.min(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  ctx.restore();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(122,78,18,0.28)';
  ctx.lineWidth = 3;
  ctx.stroke();
}

// Draw the 1080×1350 share card. `images` is a Map<paintingId, HTMLImageElement>.
export function drawShareCard(canvas, data, images = new Map()) {
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm museum paper background.
  const bg = ctx.createLinearGradient(0, 0, 0, SHARE_H);
  bg.addColorStop(0, '#FDF9F0');
  bg.addColorStop(1, '#F3E8D2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);

  // Gold double frame.
  ctx.strokeStyle = '#C9A24B';
  ctx.lineWidth = 10;
  ctx.strokeRect(44, 44, SHARE_W - 88, SHARE_H - 88);
  ctx.strokeStyle = 'rgba(201,162,75,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(68, 68, SHARE_W - 136, SHARE_H - 136);

  // Blob mascot with restorer hat.
  drawBlob2D(ctx, SHARE_W / 2, 250, 118, { pose: 'celebrate', expr: 'happy', hat: true, t: 1.2 });

  // Kicker + title.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2E7D7B';
  ctx.font = '700 34px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
  ctx.fillText(data.kicker, SHARE_W / 2, 430, 900);
  ctx.fillStyle = '#2E2A24';
  ctx.font = '700 64px "Noto Serif SC","Songti SC",Georgia,serif';
  ctx.fillText(data.title, SHARE_W / 2, 500, 940);

  // Six painting thumbnails in a 3×2 grid. Cells use contain fit so the
  // portrait paintings (Mona Lisa 343x512) are never head-cropped. The
  // vertical rhythm below is re-laid out for the added invite CTA:
  // grid 556..968 (two 184 px rows + 44 gap), names at row bottom +22,
  // stars 1042, count 1098, time/date 1148, CTA 1198, footer 1252.
  const gridX = 110, gridY = 556, cellW = 270, cellH = 184, gapX = 30, gapY = 44;
  data.paintings.forEach((p, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = gridX + col * (cellW + gapX);
    const y = gridY + row * (cellH + gapY);
    drawContainThumb(ctx, images.get(p.id), x, y, cellW, cellH, 22);
    ctx.fillStyle = '#6B6256';
    ctx.font = '600 24px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
    ctx.fillText(p.name, x + cellW / 2, y + cellH + 22, cellW + 40);
  });

  // Stars + stats. The 18-star row is sized to stay inside the gold frame
  // (first/last glyph extents within ~108..972 on the 1080-wide card).
  const starY = 1042;
  const starFont = 52;
  const starStep = 48;
  ctx.font = `700 ${starFont}px Georgia,serif`;
  for (let i = 0; i < data.maxStars; i++) {
    const sx = SHARE_W / 2 - (data.maxStars - 1) * starStep / 2 + i * starStep;
    ctx.fillStyle = i < data.stars ? '#F5A623' : 'rgba(107,98,86,0.25)';
    ctx.fillText('★', sx, starY);
  }
  ctx.fillStyle = '#2E2A24';
  ctx.font = '600 32px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
  ctx.fillText(`${data.stars} / ${data.maxStars}`, SHARE_W / 2, 1098);
  ctx.fillStyle = '#6B6256';
  ctx.font = '500 28px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
  ctx.fillText(`${data.timeText} · ${data.dateText}`, SHARE_W / 2, 1148, 900);

  // Invite CTA with the public repository URL (same URL as the poster footer
  // and PRIVACY.md). Empty string (e.g. a stub locale) skips the line.
  if (data.cta) {
    ctx.fillStyle = '#1F6F6D';
    ctx.font = '600 24px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
    ctx.fillText(data.cta, SHARE_W / 2, 1198, 900);
  }

  // Footer: #6E6353 on the #F3E8D2 paper gradient is ~4.8:1 contrast
  // (the old #8A7E6B was ~3.3:1 and failed small-text readability).
  ctx.fillStyle = '#6E6353';
  ctx.font = '500 22px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
  ctx.fillText(data.footer, SHARE_W / 2, 1252, 920);

  // Decorative tiny blob dots in the lower corners, clear of the footer/CTA.
  for (const [cx, cy, r] of [[110, 1232, 20], [970, 1232, 20]]) {
    ctx.fillStyle = '#FFD23F';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#33281C';
    ctx.beginPath(); ctx.arc(cx - 8, cy - 4, 4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 8, cy - 4, 4, 0, TAU); ctx.fill();
  }
}

// Load the six thumbnails and render the card into `canvas` (browser only).
export async function renderShareCardCanvas(canvas, state, locale, t) {
  const data = buildShareData(state, locale, t);
  const images = new Map();
  await Promise.all(data.paintings.map((p) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { images.set(p.id, img); resolve(); };
    img.onerror = () => resolve();
    img.src = p.thumb;
  })));
  drawShareCard(canvas, data, images);
  return data;
}
