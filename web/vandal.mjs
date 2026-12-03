// vandal.mjs — runtime procedural vandalised-painting renderer (GDD §4).
//
// Each station's PD masterpiece is drawn onto a canvas at runtime, then the
// original 黄团 mascot and the per-painting meme props are painted as pure 2D
// vector art (round yellow body #FFD84D-ish with soft shading, dot eyes with
// glints, signature right-curling tuft, blush, squash-friendly proportions).
// No external meme images are ever used.
//
// Coordinate contract: edit positions are normalized UV (u → x/W, v → y/H);
// edit radii `r` are fractions of canvas WIDTH so a circle drawn with
// rPx = r * W matches the catalog world radius through
//   r = radiusM / painting.art.w
// and the matching vertical radius is radiusM / art.h (the canvas aspect is
// kept equal to art.w / art.h, which matches the shipped JPG aspects).
//
// This module touches the DOM only inside createVandalCanvas/loadPaintingImage;
// paintVandal + drawBlob2D are pure canvas-context functions and are unit
// tested with a mock 2D context in test/vandal.test.mjs.

import { PAINTINGS } from './catalog.mjs';

export const VANDAL_LONG_EDGE = 1280;

// GDD §8.3 palette (2D canvas mirrors config.PALETTE).
export const BLOB_COLORS = {
  bodyHi: '#FFED9F',
  body: '#FFD84D',
  bodyMid: '#FFD23F',
  bodyLo: '#F0B429',
  tuft: '#F7C02E',
  line: '#7A4E12',
  ink: '#33281C',
  blush: '#FF9E8A',
  gold: '#F5A623',
  goldLight: '#FFD84D',
  teal: '#2E7D7B',
  shellHi: '#F7D6E0',
  shellLo: '#E5A3BC',
  petal: '#F2B7C9',
};

export const TAU = Math.PI * 2;

export function vandalSize(painting, longEdge = VANDAL_LONG_EDGE) {
  const ar = painting.art.w / painting.art.h;
  if (ar >= 1) return { w: longEdge, h: Math.max(2, Math.round(longEdge / ar)) };
  return { w: Math.max(2, Math.round(longEdge * ar)), h: longEdge };
}

// Cover-fit source/destination rectangle for an image into W×H.
export function coverRect(img, W, H) {
  const iw = img?.naturalWidth || img?.width || W;
  const ih = img?.naturalHeight || img?.height || H;
  const scale = Math.max(W / iw, H / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  return { scale, dx: (W - dw) / 2, dy: (H - dh) / 2, dw, dh, iw, ih };
}

export function drawCoverImage(ctx, img, W, H) {
  if (!img) return false;
  const r = coverRect(img, W, H);
  ctx.drawImage(img, r.dx, r.dy, r.dw, r.dh);
  return true;
}

// Warm placeholder shown for the first frames before the JPG decodes.
function drawPlaceholderBase(ctx, W, H, p) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#F1E8D6');
  g.addColorStop(0.55, '#EADFC8');
  g.addColorStop(1, '#E2D3B6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Soft museum vignette so edits read even without the scan.
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
  v.addColorStop(0, 'rgba(255,250,240,0)');
  v.addColorStop(1, 'rgba(94,72,40,0.18)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  void p;
}

function blobBodyGradient(ctx) {
  const g = ctx.createRadialGradient(-0.32, -0.42, 0.08, 0, 0.06, 1.28);
  g.addColorStop(0, BLOB_COLORS.bodyHi);
  g.addColorStop(0.42, BLOB_COLORS.body);
  g.addColorStop(0.78, BLOB_COLORS.bodyMid);
  g.addColorStop(1, BLOB_COLORS.bodyLo);
  return g;
}

// Draw the original 黄团 vector mascot. (cx, cy) = body centre in pixels;
// r = body half-width in pixels. All internal art is in unit space (r = 1).
export function drawBlob2D(ctx, cx, cy, r, opts = {}) {
  const o = {
    pose: 'idle', expr: 'smile', flip: false, alpha: 1, rot: 0, t: 0,
    shadow: true, blink: 0, waves: false, ...opts,
  };
  if (!(r > 0)) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha)) * (ctx.globalAlpha || 1);
  ctx.translate(cx, cy);
  if (o.rot) ctx.rotate(o.rot);
  ctx.scale(o.flip ? -r : r, r);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Soft contact shadow.
  if (o.shadow) {
    ctx.fillStyle = 'rgba(74,52,16,0.20)';
    ctx.beginPath();
    ctx.ellipse(0, 1.06, 0.92, 0.17, 0, 0, TAU);
    ctx.fill();
  }

  // Pose props that sit behind the body.
  if (o.prop === 'surfboard') drawSurfboard(ctx, o.t);
  if (o.prop === 'shell') drawShell(ctx);
  if (o.prop === 'petal') drawPetalWings(ctx, o.t);

  // Bottom wavy bumps (the blob's soft "feet").
  ctx.fillStyle = BLOB_COLORS.bodyLo;
  for (const [bx, br] of [[-0.55, 0.30], [0, 0.35], [0.55, 0.30]]) {
    ctx.beginPath();
    ctx.arc(bx, 0.78, br, 0, TAU);
    ctx.fill();
  }

  // Main pudding body.
  ctx.fillStyle = blobBodyGradient(ctx);
  ctx.beginPath();
  ctx.ellipse(0, 0.02, 1.0, 0.9, 0, 0, TAU);
  ctx.fill();

  // Lower soft shading + belly light + top highlight.
  ctx.fillStyle = 'rgba(214,150,20,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 0.72, 0.82, 0.26, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,232,154,0.55)';
  ctx.beginPath();
  ctx.ellipse(0, 0.30, 0.46, 0.30, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(-0.34, -0.46, 0.23, 0.12, -0.5, 0, TAU);
  ctx.fill();

  // Signature right-curling tuft (sways slightly with t).
  const sway = Math.sin((o.t || 0) * 3.1) * 0.05;
  ctx.strokeStyle = BLOB_COLORS.bodyLo;
  ctx.lineWidth = 0.17;
  ctx.beginPath();
  ctx.moveTo(0.10, -0.80);
  ctx.quadraticCurveTo(0.20 + sway, -1.16, 0.44 + sway * 1.4, -1.10);
  ctx.stroke();
  ctx.fillStyle = BLOB_COLORS.tuft;
  ctx.beginPath();
  ctx.arc(0.44 + sway * 1.4, -1.10, 0.12, 0, TAU);
  ctx.fill();

  // Sound waves for the Scream pose.
  if (o.waves || o.pose === 'shout') {
    ctx.strokeStyle = 'rgba(245,166,35,0.75)';
    for (let i = 0; i < 3; i++) {
      ctx.lineWidth = 0.05 - i * 0.008;
      ctx.beginPath();
      ctx.arc(-0.95, 0.05, 0.34 + i * 0.22, -0.62 * Math.PI, 0.62 * Math.PI);
      ctx.stroke();
    }
  }

  // Arms (drawn before face so hands can frame the cheeks in the shout pose).
  drawArms(ctx, o);

  // Blush.
  ctx.fillStyle = 'rgba(255,158,138,0.42)';
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(sx * 0.55, 0.12, 0.13, 0, TAU);
    ctx.fill();
  }

  // Eyes.
  const happyEyes = o.expr === 'happy' || o.pose === 'peace' || o.pose === 'giggle';
  const wink = o.expr === 'wink';
  drawEye(ctx, -0.30, -0.14, { happy: happyEyes, blink: o.blink });
  drawEye(ctx, 0.30, -0.14, { happy: happyEyes || wink, blink: o.blink });

  // Mouth.
  ctx.strokeStyle = BLOB_COLORS.line;
  ctx.fillStyle = BLOB_COLORS.line;
  if (o.expr === 'open' || o.pose === 'shout' || o.pose === 'giggle' || o.pose === 'celebrate') {
    ctx.beginPath();
    ctx.ellipse(0, 0.24, o.pose === 'shout' ? 0.17 : 0.15, o.pose === 'shout' ? 0.24 : 0.19, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,158,138,0.85)';
    ctx.beginPath();
    ctx.ellipse(0, 0.32, 0.085, 0.06, 0, 0, TAU);
    ctx.fill();
  } else if (o.expr === 'oops') {
    ctx.beginPath();
    ctx.arc(0, 0.22, 0.12, 0, TAU);
    ctx.fill();
  } else {
    ctx.lineWidth = 0.065;
    ctx.beginPath();
    ctx.arc(0, 0.15, 0.21, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }

  // Gold ear hook for the Blob-pearl edit.
  if (o.prop === 'pearl') {
    ctx.strokeStyle = '#C9A24B';
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    ctx.moveTo(0, -0.86);
    ctx.quadraticCurveTo(0.06, -1.12, 0, -1.34);
    ctx.stroke();
    ctx.fillStyle = '#E7C878';
    ctx.beginPath();
    ctx.arc(0, -1.38, 0.07, 0, TAU);
    ctx.fill();
  }

  // Mini white restorer cap (finale / share card).
  if (o.hat) drawRestorerHat(ctx);

  ctx.restore();
}

function drawEye(ctx, ex, ey, { happy = false, blink = 0 } = {}) {
  if (happy) {
    ctx.strokeStyle = BLOB_COLORS.ink;
    ctx.lineWidth = 0.075;
    ctx.beginPath();
    ctx.moveTo(ex - 0.14, ey + 0.03);
    ctx.quadraticCurveTo(ex, ey - 0.15, ex + 0.14, ey + 0.03);
    ctx.stroke();
    return;
  }
  const ry = 0.115 * (1 - Math.max(0, Math.min(1, blink)) * 0.92);
  ctx.fillStyle = BLOB_COLORS.ink;
  ctx.beginPath();
  ctx.ellipse(ex, ey, 0.115, Math.max(0.012, ry), 0, 0, TAU);
  ctx.fill();
  if (blink < 0.5) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + 0.04, ey - 0.045, 0.038, 0, TAU);
    ctx.fill();
  }
}

function drawArms(ctx, o) {
  const arm = (sx, hx, hy, { finger = false } = {}) => {
    const sx0 = sx * 0.80, sy0 = 0.02;
    ctx.strokeStyle = BLOB_COLORS.bodyLo;
    ctx.lineWidth = 0.20;
    ctx.beginPath();
    ctx.moveTo(sx0, sy0);
    ctx.quadraticCurveTo((sx0 + hx) / 2 + sx * 0.06, (sy0 + hy) / 2, hx, hy);
    ctx.stroke();
    ctx.fillStyle = BLOB_COLORS.bodyMid;
    ctx.beginPath();
    ctx.arc(hx, hy, 0.135, 0, TAU);
    ctx.fill();
    if (finger) {
      ctx.strokeStyle = BLOB_COLORS.bodyLo;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(hx - 0.05, hy - 0.10); ctx.lineTo(hx - 0.10, hy - 0.26);
      ctx.moveTo(hx + 0.05, hy - 0.10); ctx.lineTo(hx + 0.10, hy - 0.26);
      ctx.stroke();
    }
  };

  switch (o.pose) {
    case 'peace':
      arm(-1, -0.92, -0.72, { finger: true });
      arm(1, 0.92, -0.72, { finger: true });
      break;
    case 'shout':
      // Hands cupping the cheeks.
      ctx.strokeStyle = BLOB_COLORS.bodyLo;
      ctx.lineWidth = 0.2;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * 0.80, 0.05);
        ctx.quadraticCurveTo(sx * 0.72, -0.02, sx * 0.55, -0.06);
        ctx.stroke();
        ctx.fillStyle = BLOB_COLORS.bodyMid;
        ctx.beginPath();
        ctx.arc(sx * 0.55, -0.06, 0.16, 0, TAU);
        ctx.fill();
      }
      break;
    case 'surf':
      arm(-1, -1.18, -0.18);
      arm(1, 0.98 + Math.sin((o.t || 0) * 6) * 0.04, -0.55);
      break;
    case 'wave':
      arm(-1, -1.02, 0.34);
      arm(1, 0.98 + Math.sin((o.t || 0) * 10) * 0.07, -0.78);
      break;
    case 'point':
      arm(-1, -1.02, 0.34);
      ctx.strokeStyle = BLOB_COLORS.bodyLo;
      ctx.lineWidth = 0.2;
      ctx.beginPath();
      ctx.moveTo(0.80, 0.02);
      ctx.quadraticCurveTo(1.0, -0.02, 1.08, -0.04);
      ctx.stroke();
      ctx.fillStyle = BLOB_COLORS.bodyMid;
      ctx.beginPath(); ctx.arc(1.08, -0.04, 0.13, 0, TAU); ctx.fill();
      ctx.strokeStyle = BLOB_COLORS.bodyLo;
      ctx.lineWidth = 0.075;
      ctx.beginPath(); ctx.moveTo(1.16, -0.05); ctx.lineTo(1.34, -0.08); ctx.stroke();
      break;
    case 'sit':
    case 'shell':
      arm(-1, -0.46, 0.74);
      arm(1, 0.46, 0.74);
      break;
    case 'petal':
      arm(-1, -0.98, -0.34);
      arm(1, 0.98, -0.34);
      break;
    case 'peek':
      // Arms tucked behind the frame edge.
      break;
    case 'giggle':
    case 'celebrate':
      arm(-1, -0.98, -0.62);
      arm(1, 0.98, -0.62);
      break;
    default:
      arm(-1, -1.02, 0.34);
      arm(1, 1.02, 0.34);
  }
}

function drawSurfboard(ctx, t) {
  ctx.save();
  ctx.translate(0, 1.16);
  ctx.rotate(-0.10 + Math.sin(t * 2) * 0.02);
  // Board body (capsule).
  const g = ctx.createLinearGradient(0, -0.22, 0, 0.22);
  g.addColorStop(0, '#FFE98A');
  g.addColorStop(1, '#F5C531');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.30, 0.21, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#D99A1E';
  ctx.lineWidth = 0.045;
  ctx.stroke();
  // Centre stripe.
  ctx.strokeStyle = 'rgba(230,145,45,0.85)';
  ctx.lineWidth = 0.07;
  ctx.beginPath(); ctx.moveTo(-1.05, 0); ctx.lineTo(0.72, 0); ctx.stroke();
  // Wobbly smiley on the nose.
  ctx.fillStyle = BLOB_COLORS.ink;
  ctx.beginPath(); ctx.arc(0.92, -0.05, 0.032, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(1.06, -0.05, 0.032, 0, TAU); ctx.fill();
  ctx.strokeStyle = BLOB_COLORS.line;
  ctx.lineWidth = 0.028;
  ctx.beginPath(); ctx.arc(0.99, 0.0, 0.07, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.restore();
}

function drawShell(ctx) {
  // Scallop fan behind the seated blob.
  ctx.save();
  ctx.translate(0, 1.02);
  const g = ctx.createLinearGradient(0, -1.5, 0, 0.2);
  g.addColorStop(0, BLOB_COLORS.shellHi);
  g.addColorStop(1, BLOB_COLORS.shellLo);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0.12);
  ctx.arc(0, 0.12, 1.52, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,110,145,0.7)';
  ctx.lineWidth = 0.05;
  ctx.stroke();
  // Ribs.
  ctx.strokeStyle = 'rgba(190,110,145,0.55)';
  ctx.lineWidth = 0.04;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(0, 0.12);
    ctx.quadraticCurveTo(Math.cos(a) * 0.7, 0.12 + Math.sin(a) * 0.8,
      Math.cos(a) * 1.5, 0.12 + Math.sin(a) * 1.5);
    ctx.stroke();
  }
  // Scalloped outer edge.
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 0.06;
  for (let i = 0; i < 8; i++) {
    const a0 = Math.PI + (i / 8) * Math.PI;
    const a1 = Math.PI + ((i + 1) / 8) * Math.PI;
    ctx.beginPath();
    ctx.arc(0, 0.12, 1.52, a0, a1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPetalWings(ctx, t) {
  const petals = [
    [-0.95, -0.55, -0.7], [-1.12, 0.05, -0.2], [-0.85, 0.62, 0.5],
    [0.95, -0.55, 0.7], [1.12, 0.05, 0.2], [0.85, 0.62, -0.5],
  ];
  petals.forEach(([px, py, rot], i) => {
    ctx.save();
    ctx.translate(px + Math.sin(t * 1.5 + i) * 0.03, py);
    ctx.rotate(rot);
    ctx.fillStyle = i % 2 ? 'rgba(242,183,201,0.92)' : 'rgba(247,214,224,0.95)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.20, 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,130,160,0.6)';
    ctx.lineWidth = 0.03;
    ctx.beginPath(); ctx.moveTo(0, -0.34); ctx.lineTo(0, 0.34); ctx.stroke();
    ctx.restore();
  });
}

function drawRestorerHat(ctx) {
  // Tiny white museum-restorer cap, tilted on the tuft.
  ctx.save();
  ctx.translate(0.06, -0.92);
  ctx.rotate(-0.12);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = 'rgba(46,42,36,0.18)';
  ctx.lineWidth = 0.03;
  // Brim.
  ctx.beginPath();
  ctx.ellipse(0, 0.10, 0.34, 0.09, 0, 0, TAU);
  ctx.fill(); ctx.stroke();
  // Crown.
  ctx.beginPath();
  ctx.moveTo(-0.22, 0.08);
  ctx.quadraticCurveTo(-0.24, -0.26, 0, -0.28);
  ctx.quadraticCurveTo(0.24, -0.26, 0.22, 0.08);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // Gold band.
  ctx.strokeStyle = BLOB_COLORS.gold;
  ctx.lineWidth = 0.05;
  ctx.beginPath(); ctx.moveTo(-0.21, 0.02); ctx.lineTo(0.21, 0.02); ctx.stroke();
  ctx.restore();
}

// A yellow Blob face replacing a star's centre, with the star rays kept.
export function drawStarBlob(ctx, cx, cy, r, opts = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  // Star rays.
  const spikes = opts.spikes ?? 10;
  const outer = r * 1.62;
  const inner = r * 0.66;
  const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, outer);
  g.addColorStop(0, '#FFE89A');
  g.addColorStop(0.6, BLOB_COLORS.goldLight);
  g.addColorStop(1, BLOB_COLORS.gold);
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const a = (i / (spikes * 2)) * TAU - Math.PI / 2 + (opts.t ? Math.sin(opts.t * 1.4) * 0.03 : 0);
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  // The blob face in the star heart.
  drawBlob2D(ctx, 0, 0, r * 0.66, { pose: 'idle', expr: opts.expr ?? 'happy', shadow: false, t: opts.t ?? 0 });
  ctx.restore();
}

// Tilted "Blob was here" paper sticker on the frame edge.
function drawSticker(ctx, e, W, H, lang) {
  const w = e.w * W;
  const h = e.h * H;
  const text = lang === 'en-US' ? 'Blob was here!' : '黄团到此一游';
  ctx.save();
  ctx.translate(e.u * W, e.v * H);
  ctx.rotate(e.rot ?? -0.07);
  // Paper + shadow.
  ctx.fillStyle = 'rgba(74,52,16,0.22)';
  ctx.beginPath();
  ctx.roundRect?.(-w / 2 + 3, -h / 2 + 5, w, h, h * 0.28);
  if (!ctx.roundRect) { ctx.rect(-w / 2 + 3, -h / 2 + 5, w, h); }
  ctx.fill();
  ctx.fillStyle = '#FFFDF6';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, h * 0.28);
  else ctx.rect(-w / 2, -h / 2, w, h);
  ctx.fill();
  ctx.strokeStyle = 'rgba(122,78,18,0.35)';
  ctx.lineWidth = Math.max(1.5, h * 0.03);
  ctx.stroke();
  // Mini blob icon.
  drawBlob2D(ctx, -w / 2 + h * 0.62, 0, h * 0.30, { pose: 'peace', expr: 'happy', shadow: false });
  // Label.
  ctx.fillStyle = BLOB_COLORS.line;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.40)}px "PingFang SC","Noto Sans SC",system-ui,sans-serif`;
  ctx.fillText(text, -w / 2 + h * 1.05, h * 0.02, w - h * 1.2);
  ctx.restore();
}

function drawFujiHat(ctx, e, W, H) {
  const cx = e.u * W, cy = e.v * H, r = e.r * W;
  // Little golden brim under the Blob-shaped cap.
  ctx.save();
  ctx.fillStyle = 'rgba(201,162,75,0.9)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.78, r * 1.05, r * 0.22, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  drawBlob2D(ctx, cx, cy - r * 0.12, r, { pose: 'peek', expr: 'happy', shadow: false, rot: e.rot ?? 0 });
}

function drawEdit(ctx, e, W, H, opts) {
  switch (e.kind) {
    case 'starface':
      drawStarBlob(ctx, e.u * W, e.v * H, e.r * W, { t: opts.time ?? 0, expr: e.expr });
      break;
    case 'sticker':
      drawSticker(ctx, e, W, H, opts.lang);
      break;
    case 'fujiHat':
      drawFujiHat(ctx, e, W, H);
      break;
    case 'blob':
    default:
      drawBlob2D(ctx, e.u * W, e.v * H, e.r * W, {
        pose: e.pose ?? 'idle',
        expr: e.expr ?? 'smile',
        flip: e.flip ?? false,
        rot: e.rot ?? 0,
        alpha: e.alpha ?? 1,
        t: opts.time ?? e.t ?? 0,
        prop: e.prop ?? null,
        waves: e.waves ?? false,
        hat: e.hat ?? false,
        blink: e.blink ?? 0,
        shadow: e.shadow ?? true,
      });
  }
}

// Per-painting vandal edit scripts (GDD §4.1–4.6). Coordinates mirror the
// catalog puzzle targets so the painted art and the hit markers align.
function buildEdits(p) {
  const R = (radiusM) => radiusM / p.art.w;
  switch (p.id) {
    case 'p1': // Mona Lisa — big photobomb behind her left shoulder (viewer right) + 4 minis + sticker
      return [
        { kind: 'blob', targetId: 'p1-big', u: 0.68, v: 0.40, r: R(0.11) * 1.06, pose: 'peace', expr: 'happy', rot: -0.07 },
        { kind: 'blob', targetId: 'p1-m1', u: 0.16, v: 0.60, r: R(0.085), pose: 'peek', expr: 'happy' },
        { kind: 'blob', targetId: 'p1-m2', u: 0.30, v: 0.69, r: R(0.085) * 0.95, pose: 'idle', expr: 'smile' },
        { kind: 'blob', targetId: 'p1-m3', u: 0.72, v: 0.66, r: R(0.085), pose: 'wave', expr: 'happy' },
        { kind: 'blob', targetId: 'p1-m4', u: 0.85, v: 0.55, r: R(0.085) * 0.95, pose: 'peek', expr: 'wink' },
        { kind: 'sticker', u: 0.50, v: 0.948, w: 0.40, h: 0.075, rot: -0.05 },
      ];
    case 'p2': // Starry Night — five light points become Blob faces; rider at the swirl eye; spire doodle
      return [
        { kind: 'starface', targetId: 'S1', u: 0.40, v: 0.40, r: R(0.12), expr: 'happy' },
        { kind: 'blob', targetId: 'S1-rider', u: 0.40, v: 0.375, r: R(0.12) * 0.52, pose: 'surf', expr: 'giggle', prop: 'surfboard', rot: 0.12, shadow: false },
        { kind: 'starface', targetId: 'S2', u: 0.62, v: 0.22, r: R(0.085), expr: 'happy' },
        { kind: 'starface', targetId: 'S3', u: 0.18, v: 0.20, r: R(0.085), expr: 'happy' },
        { kind: 'starface', targetId: 'S4', u: 0.78, v: 0.52, r: R(0.085), expr: 'wink' },
        { kind: 'starface', targetId: 'S5', u: 0.90, v: 0.14, r: R(0.10), expr: 'happy', spikes: 12 },
        { kind: 'blob', u: 0.155, v: 0.80, r: R(0.05), pose: 'peek', expr: 'happy' },
      ];
    case 'p3': // The Scream — Blob mimics the scream at the right; sound waves of mini Blobs
      return [
        { kind: 'blob', u: 0.74, v: 0.40, r: R(0.12) * 1.02, pose: 'shout', expr: 'open', waves: true, rot: 0.05 },
        { kind: 'blob', u: 0.28, v: 0.18, r: R(0.05), pose: 'peek', expr: 'happy' },
        { kind: 'blob', u: 0.46, v: 0.13, r: R(0.045), pose: 'idle', expr: 'smile' },
        { kind: 'blob', u: 0.60, v: 0.22, r: R(0.048), pose: 'wave', expr: 'happy' },
        { kind: 'blob', u: 0.18, v: 0.34, r: R(0.045), pose: 'peek', expr: 'wink' },
        { kind: 'blob', u: 0.87, v: 0.30, r: R(0.05), pose: 'shout', expr: 'open', waves: true },
        { kind: 'blob', u: 0.42, v: 0.55, r: R(0.04), pose: 'idle', expr: 'happy' },
      ];
    case 'p4': // Girl with a Pearl Earring — the pearl is a Blob pearl; highlights are dimmed
      return [
        { kind: 'blob', targetId: 'L1', u: 0.60, v: 0.56, r: R(0.075) * 0.92, pose: 'idle', expr: 'wink', prop: 'pearl', shadow: false },
        // Dimmed highlight smudges at L2 (turban blue) and L3 (shoulder warm light).
        { kind: 'smudge', targetId: 'L2', u: 0.42, v: 0.15, r: R(0.08) * 1.5, color: 'rgba(120,170,210,0.30)' },
        { kind: 'smudge', targetId: 'L3', u: 0.40, v: 0.84, r: R(0.09) * 1.7, color: 'rgba(255,236,200,0.34)' },
      ];
    case 'p5': // Great Wave — Blob surfing the centre crest; foam minis; Fuji gets a Blob hat
      return [
        { kind: 'blob', u: 0.56, v: 0.45, r: R(0.13) * 1.05, pose: 'surf', expr: 'giggle', prop: 'surfboard', rot: -0.10 },
        { kind: 'blob', u: 0.72, v: 0.40, r: R(0.05), pose: 'peek', expr: 'happy' },
        { kind: 'blob', u: 0.80, v: 0.47, r: R(0.045), pose: 'idle', expr: 'wink' },
        { kind: 'blob', u: 0.66, v: 0.56, r: R(0.045), pose: 'wave', expr: 'happy' },
        { kind: 'fujiHat', u: 0.50, v: 0.60, r: R(0.075) },
      ];
    case 'p6': // Birth of Venus — big Blob in the shell; petal blobs; cloak blob
      return [
        { kind: 'blob', targetId: 'p6-big', u: 0.58, v: 0.74, r: R(0.11) * 1.12, pose: 'shell', expr: 'happy', prop: 'shell' },
        { kind: 'blob', targetId: 'p6-p1', u: 0.20, v: 0.25, r: R(0.08) * 0.92, pose: 'petal', expr: 'happy', prop: 'petal' },
        { kind: 'blob', targetId: 'p6-p2', u: 0.82, v: 0.30, r: R(0.08) * 0.92, pose: 'petal', expr: 'wink', prop: 'petal' },
        { kind: 'blob', targetId: 'p6-c1', u: 0.12, v: 0.55, r: R(0.08) * 0.95, pose: 'peek', expr: 'happy' },
      ];
    default:
      return [];
  }
}

export const VANDAL_EDITS = Object.fromEntries(PAINTINGS.map((p) => [p.id, buildEdits(p)]));

// Whole-painting grade applied while vandalised (GDD §4.4: p4 looks dimmer).
export const VANDAL_TREATMENT = {
  p4: { filter: 'saturate(0.82) brightness(0.92)', overlay: 'rgba(43,32,20,0.10)' },
};

// Paint the complete vandalised scene into a 2D context at W×H.
export function paintVandal(ctx, W, H, painting, img = null, opts = {}) {
  if (!ctx || !(W > 0) || !(H > 0)) return;
  const treatment = VANDAL_TREATMENT[painting?.id];
  ctx.save();
  if (treatment?.filter && typeof ctx.filter === 'string') {
    try { ctx.filter = treatment.filter; } catch { /* unsupported */ }
  }
  const drew = drawCoverImage(ctx, img, W, H);
  if (!drew) drawPlaceholderBase(ctx, W, H, painting);
  ctx.restore();
  if (treatment?.overlay) {
    ctx.fillStyle = treatment.overlay;
    ctx.fillRect(0, 0, W, H);
  }
  for (const edit of VANDAL_EDITS[painting.id] ?? []) {
    if (edit.kind === 'smudge') {
      const cx = edit.u * W, cy = edit.v * H, r = edit.r * W;
      const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      g.addColorStop(0, edit.color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
      continue;
    }
    drawEdit(ctx, edit, W, H, opts);
  }
}

// Create an offscreen (or detached) canvas with the vandalised painting.
export function createVandalCanvas(painting, img = null, opts = {}) {
  const size = vandalSize(painting, opts.longEdge ?? VANDAL_LONG_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  paintVandal(ctx, size.w, size.h, painting, img, opts);
  return canvas;
}

// Cached HTMLImageElement loader for the PD scan (same URL as the 3D texture).
const imageCache = new Map();
export function loadPaintingImage(painting) {
  if (imageCache.has(painting.id)) return imageCache.get(painting.id);
  const promise = new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') { reject(new Error('Image unavailable')); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${painting.image}`));
    try {
      img.src = new URL(painting.image, globalThis.document?.baseURI ?? 'http://127.0.0.1/').href;
    } catch {
      img.src = painting.image;
    }
  });
  imageCache.set(painting.id, promise);
  promise.catch(() => imageCache.delete(painting.id));
  return promise;
}

// Rippled cover draw used by the restore cinematic (strip displacement).
export function drawRippledCover(ctx, img, W, H, time, amp = 1, alpha = 1) {
  if (!img) return;
  const iw = img.naturalWidth || img.width || W;
  const ih = img.naturalHeight || img.height || H;
  const stripH = Math.max(4, Math.round(H / 160));
  const offsetMax = Math.max(0, amp) * Math.min(14, W * 0.012);
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let y = 0; y < H; y += stripH) {
    const sh = Math.min(stripH + 1, H - y);
    const phase = (y / H) * 16 + time * 2.1;
    const offset = Math.sin(phase) * offsetMax + Math.sin(phase * 0.47 + time * 1.3) * offsetMax * 0.4;
    const sy = (y / H) * ih;
    const sH = (sh / H) * ih + 1;
    ctx.drawImage(img, 0, sy, iw, sH, offset, y, W, sh);
  }
  ctx.restore();
}

// Warm light-sweep band (GDD §5.5): progress 0..1 left→right.
export function drawSweepBand(ctx, W, H, progress, opacity = 1) {
  const p = Math.max(0, Math.min(1, progress));
  const bandW = W * 0.34;
  const x = -bandW * 0.6 + p * (W + bandW * 1.2);
  const g = ctx.createLinearGradient(x - bandW / 2, 0, x + bandW / 2, 0);
  g.addColorStop(0, 'rgba(255,240,205,0)');
  g.addColorStop(0.42, `rgba(255,244,214,${0.10 * opacity})`);
  g.addColorStop(0.5, `rgba(255,252,240,${0.62 * opacity})`);
  g.addColorStop(0.58, `rgba(255,244,214,${0.10 * opacity})`);
  g.addColorStop(1, 'rgba(255,240,205,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(x - bandW / 2, 0, bandW, H);
  ctx.restore();
}

export function easeInOutCubic(k) {
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}
