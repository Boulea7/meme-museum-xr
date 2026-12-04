#!/usr/bin/env node
// capture_store_shots.mjs — reproducible store-screenshot pipeline for
// Meme Museum: Blob Restorer (ITEM 1, candidates #1/#2/#10/#14).
//
// Zero npm dependencies: Node >= 22 ships global fetch and WebSocket, so this
// script drives Chrome over the DevTools Protocol directly. It:
//   1. serves web/ over a loopback node:http static server;
//   2. launches a fresh headless Chrome with a mkdtemp profile (never rm -rf);
//   3. injects a four-method MemeMuseumHost mock before page scripts run
//      (Map-backed saveGet/savePut with empty-string delete, no-op vibrate,
//      getLocale zh-CN; disable with --no-mock-host);
//   4. captures the nine narrative frames at 1280x720 CSS @ DSF 2
//      (2560x1440 PNG), drives the real QA seams / real CDP mouse input for
//      gallery drag, sequence lights and a tiles drag-snap, and pins the
//      certificate/finale durations to scripted real values;
//   5. converts frames 01-07 through tools/store_jpeg.py into
//      store/detail-1..7.jpg (q90, 4:2:0, optimize, no EXIF, size-checked);
//      frames 08/09 are copied as PNG to docs/media/collection-certs.png and
//      docs/media/gallery-map.png;
//   6. runs the layout collision audits (reward vs HUD/dock, dock hit-testing,
//      reward-next containment, guide-pointer vs hint line, and the stage-open
//      hiding of the duplicate global HUD #btn-hint) and exits 1 with rects
//      printed on any violation.
//
// Usage:
//   node tools/capture_store_shots.mjs                 # all frames + audits
//   node tools/capture_store_shots.mjs --audit-only    # only guide + cert audits
//   node tools/capture_store_shots.mjs --frames title  # one frame (name or 1-9)
//   node tools/capture_store_shots.mjs --frames 1,3,6,7
//   node tools/capture_store_shots.mjs --out-dir /tmp/mm-frames
//   CHROME_BIN=/path/to/Chrome STORE_PYTHON=/path/to/python node tools/capture_store_shots.mjs
//
// Environment overrides:
//   CHROME_BIN   path to a Chromium/Chrome binary (auto-detected on macOS)
//   STORE_PYTHON python interpreter with Pillow (auto-detected: the
//                vibelab-starter .venv first, then python3)
//
// This is a local evidence/asset script: it never touches the network beyond
// 127.0.0.1 and never pushes or commits anything. CI has no Chrome and does
// not run it; npm test + the file-level layout contract guard the code.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS_DIR, '..');
const WEB_DIR = path.join(ROOT, 'web');
const STORE_DIR = path.join(ROOT, 'store');
const MEDIA_DIR = path.join(ROOT, 'docs', 'media');
const MAX_JPEG_BYTES = 5 * 1024 * 1024;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { auditOnly: false, mockHost: true, outDir: null, frames: null };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const eq = token.indexOf('=');
    const key = eq >= 0 ? token.slice(0, eq) : token;
    const inline = eq >= 0 ? token.slice(eq + 1) : null;
    const nextValue = () => (inline !== null ? inline : argv[++i]);
    if (key === '--audit-only') args.auditOnly = true;
    else if (key === '--no-mock-host') args.mockHost = false;
    else if (key === '--mock-host') args.mockHost = true;
    else if (key === '--out-dir') args.outDir = nextValue();
    else if (key === '--frames') args.frames = String(nextValue() ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (key === '--help' || key === '-h') {
      console.log('Usage: node tools/capture_store_shots.mjs [--audit-only] [--frames a,b] [--out-dir DIR] [--no-mock-host]');
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${token}`);
      process.exit(2);
    }
  }
  return args;
}

const FRAMES = [
  { id: 'title', n: 1, raw: '01-title.png', detail: 'detail-1.jpg' },
  { id: 'gallery', n: 2, raw: '02-gallery.png', detail: 'detail-2.jpg' },
  { id: 'find', n: 3, raw: '03-find.png', detail: 'detail-3.jpg' },
  { id: 'sequence', n: 4, raw: '04-sequence.png', detail: 'detail-4.jpg' },
  { id: 'tiles', n: 5, raw: '05-tiles.png', detail: 'detail-5.jpg' },
  { id: 'cert', n: 6, raw: '06-cert.png', detail: 'detail-6.jpg' },
  { id: 'finale', n: 7, raw: '07-finale.png', detail: 'detail-7.jpg' },
  { id: 'collection', n: 8, raw: '08-collection-certs.png', png: 'collection-certs.png' },
  { id: 'map', n: 9, raw: '09-map.png', png: 'gallery-map.png' },
];

function selectFrames(requested, auditOnly) {
  if (auditOnly) return FRAMES.filter((f) => f.id === 'find' || f.id === 'cert');
  if (!requested || requested.length === 0) return FRAMES;
  const picked = new Set();
  for (const token of requested) {
    const byName = FRAMES.find((f) => f.id === token.toLowerCase());
    const byNum = /^\d+$/.test(token) ? FRAMES.find((f) => f.n === Number(token)) : null;
    const frame = byName ?? byNum;
    if (!frame) throw new Error(`unknown frame selector: ${token} (use names: ${FRAMES.map((f) => f.id).join(', ')}, or 1-9)`);
    picked.add(frame);
  }
  return FRAMES.filter((f) => picked.has(f));
}

// ---------------------------------------------------------------------------
// Static file server for web/
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.glb': 'model/gltf-binary',
  '.txt': 'text/plain; charset=utf-8',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        let rel = decodeURIComponent(url.pathname);
        if (rel === '/') rel = '/index.html';
        const filePath = path.normalize(path.join(rootDir, rel));
        if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) {
          res.writeHead(403);
          res.end('forbidden');
          return;
        }
        fs.readFile(filePath, (err, data) => {
          if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(`not found: ${rel}`);
            return;
          }
          res.writeHead(200, {
            'Content-Type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
            'Cache-Control': 'no-store',
          });
          res.end(data);
        });
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// ---------------------------------------------------------------------------
// Chrome discovery / launch
// ---------------------------------------------------------------------------

function findChromeBin() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

function findPython() {
  if (process.env.STORE_PYTHON && fs.existsSync(process.env.STORE_PYTHON)) return process.env.STORE_PYTHON;
  const venvPy = path.join(os.homedir(), 'Developer/Personal/vibelab-starter/.venv/bin/python');
  if (fs.existsSync(venvPy)) return venvPy;
  return 'python3';
}

async function readDevToolsPort(profileDir, chromeProc) {
  const dap = path.join(profileDir, 'DevToolsActivePort');
  for (let i = 0; i < 150; i += 1) {
    if (fs.existsSync(dap)) {
      const lines = fs.readFileSync(dap, 'utf8').trim().split(/\r?\n/);
      const port = Number(lines[0]);
      if (Number.isInteger(port) && port > 0) return port;
    }
    if (chromeProc.exitCode !== null) {
      throw new Error(`Chrome exited early (code ${chromeProc.exitCode}). stderr tail:\n${chromeProc.stderrTail}`);
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${dap}. stderr tail:\n${chromeProc.stderrTail}`);
}

function launchChrome(chromeBin, profileDir) {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--enable-unsafe-swiftshader',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--window-size=1280,720',
    '--force-color-profile=srgb',
    'about:blank',
  ];
  const proc = spawn(chromeBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderrTail = '';
  proc.stdout?.on('data', (chunk) => {
    proc.stderrTail = (proc.stderrTail + chunk.toString()).slice(-4000);
  });
  proc.stderr.on('data', (chunk) => {
    proc.stderrTail = (proc.stderrTail + chunk.toString()).slice(-4000);
  });
  proc.on('error', (err) => { proc.spawnError = err; });
  return proc;
}

// ---------------------------------------------------------------------------
// Minimal CDP client (global WebSocket in Node >= 22)
// ---------------------------------------------------------------------------

class CDP {
  constructor(wsUrl) {
    if (typeof WebSocket !== 'function') {
      throw new Error('This script needs Node >= 22 with the built-in global WebSocket (current: ' + process.version + ')');
    }
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', () => reject(new Error('CDP WebSocket error')));
    });
    this.ws.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.id != null && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.method ?? ''}: ${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) {
          try { fn(msg.params); } catch (err) { console.error('CDP listener error:', err); }
        }
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
  }

  async send(method, params = {}, timeoutMs = 60000) {
    await this.ready;
    const id = this.nextId += 1;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async close() {
    try { this.ws.close(); } catch { /* noop */ }
  }
}

// ---------------------------------------------------------------------------
// Page helpers
// ---------------------------------------------------------------------------

const MOCK_HOST_JS = `(() => {
  // Reproducible in-page mock of the Android MemeMuseumHost bridge contract
  // (web/host.mjs requires exactly these four methods). The Map stands in for
  // the app-private host store; savePut(key, '') deletes the key, matching
  // createHostStorageAdapter.removeItem.
  const store = new Map();
  globalThis.MemeMuseumHost = {
    getLocale: () => 'zh-CN',
    saveGet: (key) => (store.has(key) ? store.get(key) : null),
    savePut: (key, value) => {
      if (value === '' || value === null || value === undefined) store.delete(key);
      else store.set(String(key), String(value));
    },
    vibrate: () => {},
  };
})();`;

function makePage(cdp, appUrl, { mockHost }) {
  const pageErrors = [];
  cdp.on('Runtime.exceptionThrown', (p) => {
    pageErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'uncaught exception');
  });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') {
      pageErrors.push('console.error: ' + (p.args ?? []).map((a) => a.value ?? a.description ?? a.type ?? '').join(' '));
    }
  });

  async function evalJs(expression) {
    const result = await cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
      throw new Error(`page evaluation failed: ${detail}`);
    }
    return result.result?.value;
  }

  async function waitFor(expression, { timeout = 20000, interval = 120, label = 'condition' } = {}) {
    const deadline = Date.now() + timeout;
    let lastError = null;
    while (Date.now() < deadline) {
      try {
        const value = await evalJs(expression);
        if (value) return value;
      } catch (err) {
        lastError = err;
      }
      await sleep(interval);
    }
    throw new Error(`timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`);
  }

  async function loadApp() {
    await cdp.send('Page.navigate', { url: appUrl });
    await waitFor(
      `document.readyState === 'complete' && globalThis.MemeMuseum && document.getElementById('title-keyboard')`,
      { timeout: 25000, label: 'app boot (MemeMuseum seam + title node)' },
    );
    await evalJs(`document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true`);
    await sleep(350);
  }

  async function screenshot(file) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
  }

  return { cdp, evalJs, waitFor, loadApp, screenshot, pageErrors };
}

class Mouse {
  constructor(cdp) {
    this.cdp = cdp;
    this.x = 0;
    this.y = 0;
  }

  async send(type, x, y, extra = {}) {
    await this.cdp.send('Input.dispatchMouseEvent', {
      type,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      ...extra,
    });
  }

  async moveTo(x, y, { steps = 8, hold = 16 } = {}) {
    const x0 = this.x;
    const y0 = this.y;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      await this.send('mouseMoved', x0 + (x - x0) * t, y0 + (y - y0) * t, { button: 'none', buttons: 0 });
      await sleep(hold);
    }
    this.x = x;
    this.y = y;
  }

  async click(x, y) {
    await this.moveTo(x, y, { steps: 6 });
    await sleep(60);
    await this.send('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
    await sleep(45);
    await this.send('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 });
    this.x = x;
    this.y = y;
  }

  async drag(x0, y0, x1, y1, { steps = 14, approach = true } = {}) {
    // `approach: false` skips the pre-press hover path: the CDP press lands at
    // (x0,y0) directly, so the global gaze-dwell machine never parks a target on
    // the start point for the 600 ms confirm window.
    if (approach) await this.moveTo(x0, y0, { steps: 4 });
    await sleep(70);
    await this.send('mousePressed', x0, y0, { button: 'left', buttons: 1, clickCount: 1 });
    this.x = x0; this.y = y0;
    await sleep(50);
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      await this.send('mouseMoved', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, { button: 'left', buttons: 1 });
      await sleep(26);
    }
    await sleep(70);
    await this.send('mouseReleased', x1, y1, { button: 'left', buttons: 0, clickCount: 1 });
    this.x = x1;
    this.y = y1;
  }
}

// ---------------------------------------------------------------------------
// Audit probes (evaluated in the page; return plain JSON-serializable data)
// ---------------------------------------------------------------------------

const GUIDE_AUDIT_JS = `(() => {
  const ptr = document.querySelector('.guide-pointer');
  const hint = document.querySelector('.stage-hint-line');
  const layer = document.getElementById('guide-layer');
  if (!ptr || !hint) return { ok: false, reason: 'guide pointer or hint line missing' };
  // The pointer is positioned with style.left/top and sized by layout; its
  // bob keyframe only translates it upward, so the untransformed layout box
  // is the conservative collision box.
  const lr = layer ? layer.getBoundingClientRect() : { left: 0, top: 0 };
  const p = {
    left: ptr.offsetLeft + lr.left,
    top: ptr.offsetTop + lr.top,
    right: ptr.offsetLeft + ptr.offsetWidth + lr.left,
    bottom: ptr.offsetTop + ptr.offsetHeight + lr.top,
  };
  const hb = hint.getBoundingClientRect();
  const h = { left: hb.left, top: hb.top, right: hb.right, bottom: hb.bottom };
  const overlapX = !(p.right <= h.left + 0.5 || p.left >= h.right - 0.5);
  const overlapY = !(p.bottom <= h.top + 0.5 || p.top >= h.bottom - 0.5);
  const intersects = overlapX && overlapY;
  const gap = Math.max(h.top - p.bottom, p.top - h.bottom, h.left - p.right, p.left - h.right);
  return {
    ok: ptr.classList.contains('show') && !hint.hidden && !intersects && gap >= 4,
    intersects, gap,
    pointerShow: ptr.classList.contains('show'),
    hintHidden: hint.hidden,
    pointer: p, hint: h,
  };
})()`;

// Interaction 问题7 regression probe: the find view routes pointermove through
// nearestHitFind over the live targets instead of per-marker DOM hover. In the
// p1-m1/p1-m2 60px-box overlap band a point 40% along the centre segment must
// lock p1-m1 and a point 60% must lock p1-m2 (nearest centre, not DOM order);
// leaving the wrap must clear the single .hover marker.
const FIND_HOVER_AUDIT_JS = `(() => {
  const wrap = document.querySelector('.pv-find');
  const layer = document.querySelector('.pv-overlay');
  const m1 = document.querySelector('.find-marker[data-target-id="p1-m1"]');
  const m2 = document.querySelector('.find-marker[data-target-id="p1-m2"]');
  if (!wrap || !layer || !m1 || !m2) return { ok: false, reason: 'find view or p1-m1/p1-m2 markers missing' };
  const centre = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const a = centre(m1);
  const b = centre(m2);
  const moveTo = (t) => {
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    layer.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, cancelable: true }));
    return { x: Math.round(x), y: Math.round(y), hover: document.querySelector('.find-marker.hover')?.dataset?.targetId ?? null };
  };
  const nearM1 = moveTo(0.4);
  const nearM2 = moveTo(0.6);
  wrap.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }));
  const afterLeave = document.querySelector('.find-marker.hover')?.dataset?.targetId ?? null;
  const ok = nearM1.hover === 'p1-m1' && nearM2.hover === 'p1-m2' && afterLeave === null;
  return { ok, nearM1, nearM2, afterLeave };
})()`;

const CERT_AUDIT_JS = `(() => {
  const rect = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
  };
  const hud = document.getElementById('hud');
  const reward = document.getElementById('reward-panel');
  const dock = document.getElementById('station-dock');
  const next = reward?.querySelector('.reward-next');
  const rr = rect(reward), hr = rect(hud), dr = rect(dock), nr = rect(next);
  const buttons = [...document.querySelectorAll('.dock-btn')].map((b) => {
    const bR = b.getBoundingClientRect();
    const cx = bR.left + bR.width / 2;
    const cy = bR.top + bR.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return {
      name: b.querySelector('.dock-name')?.textContent ?? '',
      rect: rect(b),
      cx: Math.round(cx * 10) / 10, cy: Math.round(cy * 10) / 10,
      inViewport: cx >= 0 && cy >= 0 && cx <= window.innerWidth && cy <= window.innerHeight,
      hitTag: hit?.tagName ?? null,
      hitClass: typeof hit?.getAttribute === 'function' ? (hit.getAttribute('class') ?? '') : '',
      hitInsideButton: Boolean(hit && b.contains(hit)),
    };
  });
  const rewardContainsNext = Boolean(rr && nr &&
    nr.left >= rr.left - 0.5 && nr.right <= rr.right + 0.5 &&
    nr.top >= rr.top - 0.5 && nr.bottom <= rr.bottom + 0.5);
  const nextInViewport = Boolean(nr && nr.top >= 0 && nr.bottom <= window.innerHeight && nr.left >= 0 && nr.right <= window.innerWidth);
  return {
    vw: window.innerWidth, vh: window.innerHeight,
    reward: rr, hud: hr, dock: dr, next: nr,
    panelScroll: reward ? { scrollTop: reward.scrollTop, clientHeight: reward.clientHeight, scrollHeight: reward.scrollHeight } : null,
    rewardVsHud: Boolean(rr && hr && rr.top >= hr.bottom - 0.5),
    horizontalSeparation: Boolean(rr && dr && rr.left >= dr.right - 0.5),
    verticalSeparation: Boolean(rr && dr && (rr.bottom <= dr.top - 0.5 || rr.top >= dr.bottom + 0.5)),
    rewardInViewport: Boolean(rr && rr.top >= -0.5 && rr.bottom <= window.innerHeight + 0.5),
    rewardContainsNext, nextInViewport,
    dockButtons: buttons,
  };
})()`;

// ---------------------------------------------------------------------------
// Frame scenarios
// ---------------------------------------------------------------------------

async function frameTitle(ctx) {
  const { page } = ctx;
  await page.loadApp();
  await sleep(1000); // title-in animation + webfont settle
  const info = await page.evalJs(`(() => {
    const el = document.getElementById('title-keyboard');
    const card = document.querySelector('.title-card');
    const cs = getComputedStyle(el);
    return {
      text: el.textContent,
      fontSize: cs.fontSize,
      lineHeight: cs.lineHeight,
      hintHeight: el.getBoundingClientRect().height,
      cardHeight: card.getBoundingClientRect().height,
      cardBottom: card.getBoundingClientRect().bottom,
      viewportH: window.innerHeight,
      bodySpatialHost: document.body.classList.contains('spatial-host'),
    };
  })()`);
  ctx.log(`  title hint: "${info.text}" (${info.fontSize}, hintH=${Math.round(info.hintHeight)}px, cardBottom=${Math.round(info.cardBottom)}/${info.viewportH}, spatialHost=${info.bodySpatialHost})`);
  return info;
}

async function frameGallery(ctx) {
  const { page, mouse } = ctx;
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(
    `document.getElementById('title-screen').hidden === true && document.getElementById('station-dock').hidden === false`,
    { label: 'gallery started' },
  );
  await sleep(1400); // scene boot + painting textures + gallery guide cue
  // Real CDP mouse move + drag-look exercise. Choreography is dwell-safe:
  // the ray never rests on a station for the 600 ms gaze-confirm window
  // (no hover approach before presses; every release is followed immediately
  // by a move to the neutral upper wall). Two opposite 80 px drags cancel
  // the camera yaw so the hero frame keeps the central six-station overview.
  await mouse.moveTo(640, 120, { steps: 12 });
  await sleep(200);
  await mouse.drag(640, 460, 560, 460, { steps: 10, approach: false });
  await mouse.moveTo(640, 120, { steps: 10 });
  await sleep(120);
  await mouse.drag(640, 460, 720, 460, { steps: 10, approach: false });
  await mouse.moveTo(640, 120, { steps: 10 });
  await sleep(1200); // guide cue / texture settle with the ray on neutral wall
  const stageState = await page.evalJs(`MemeMuseum.qa.stage()`);
  if (stageState.open) {
    ctx.failures.push({ frame: '02-gallery', check: 'gallery frame must not open a station stage', detail: stageState });
  }
  const state = await page.evalJs(`({ renderer: document.body.dataset.renderer ?? null, dockButtons: document.querySelectorAll('.dock-btn').length, stageOpen: MemeMuseum.qa.stage().open })`);
  ctx.log(`  gallery renderer=${state.renderer}, dockButtons=${state.dockButtons}, stageOpen=${state.stageOpen}`);
}

async function frameFind(ctx) {
  const { page, mouse, audits } = ctx;
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(`document.getElementById('title-screen').hidden === true`, { label: 'started' });
  await sleep(300);
  // Explicitly drive the guide to the same scripted station step as a player.
  await page.evalJs(`MemeMuseum.qa.guideStart()`);
  await page.evalJs(`MemeMuseum.qa.chooseStation(0)`);
  await page.waitFor(
    `MemeMuseum.qa.stage().open === true && MemeMuseum.qa.stage().kind === 'find'`,
    { timeout: 12000, label: 'p1 find stage' },
  );
  await page.waitFor(
    `MemeMuseum.qa.guideState().phase === 'station' && document.querySelector('.guide-pointer.show') !== null`,
    { timeout: 8000, label: 'station guide pointer' },
  );
  await sleep(1000); // 620ms cue arm + layout + a bob cycle
  // Rest the virtual ray on a neutral exposed canvas strip (left of the card).
  await mouse.moveTo(40, 400, { steps: 6 });
  await sleep(350);
  const guide = await page.evalJs(GUIDE_AUDIT_JS);
  audits.push({ frame: '03-find', name: 'guide-pointer vs stage-hint-line', ok: guide.ok, detail: guide });
  if (!guide.ok) {
    ctx.failures.push({ frame: '03-find', check: 'guide clearance', detail: guide });
    ctx.log(`  AUDIT FAIL guide: ${JSON.stringify(guide)}`);
  } else {
    ctx.log(`  guide audit ok: gap=${guide.gap.toFixed(1)}px pointer=${JSON.stringify(guide.pointer)} hint=${JSON.stringify(guide.hint)}`);
  }
  // Glass P2-11: with the bench open the global HUD hint button must be
  // display:none (the stage header owns the hint action, same useHint path),
  // so detail-3 no longer shows two twin lightbulbs.
  const hintDisplay = await page.evalJs(`(() => {
    const el = document.querySelector('#btn-hint');
    return el ? getComputedStyle(el).display : 'missing';
  })()`);
  const hintHidden = hintDisplay === 'none';
  audits.push({ frame: '03-find', name: 'global HUD #btn-hint hidden under body.stage-open', ok: hintHidden, detail: { display: hintDisplay } });
  if (!hintHidden) {
    ctx.failures.push({ frame: '03-find', check: 'body.stage-open must hide #btn-hint', detail: { display: hintDisplay } });
    ctx.log(`  AUDIT FAIL hud-hint: getComputedStyle(#btn-hint).display=${hintDisplay}`);
  } else {
    ctx.log(`  hud-hint audit ok: #btn-hint display=${hintDisplay} while stage open`);
  }

  // Interaction 问题7: deterministic nearest-centre hover arbitration in the
  // p1-m1/p1-m2 overlap band (synthetic pointermove through the real listener).
  const hoverAudit = await page.evalJs(FIND_HOVER_AUDIT_JS);
  audits.push({ frame: '03-find', name: 'find overlap nearest-centre hover arbitration', ok: hoverAudit.ok, detail: hoverAudit });
  if (!hoverAudit.ok) {
    ctx.failures.push({ frame: '03-find', check: 'find hover arbitration p1-m1/p1-m2', detail: hoverAudit });
    ctx.log(`  AUDIT FAIL find-hover: ${JSON.stringify(hoverAudit)}`);
  } else {
    ctx.log(`  find-hover audit ok: t0.4=${hoverAudit.nearM1.hover} t0.6=${hoverAudit.nearM2.hover} leave=${hoverAudit.afterLeave ?? 'null'}`);
  }
}

async function frameSequence(ctx) {
  const { page, mouse } = ctx;
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(`document.getElementById('title-screen').hidden === true`, { label: 'started' });
  // The mid-puzzle hero frame focuses on the lit sequence; the scripted guide
  // cue is covered by frame 03's dedicated guide shot.
  await page.evalJs(`MemeMuseum.qa.guideCancel()`);
  await page.evalJs(`MemeMuseum.qa.chooseStation(1)`);
  await page.waitFor(
    `MemeMuseum.qa.stage().open === true && MemeMuseum.qa.stage().kind === 'sequence'`,
    { timeout: 12000, label: 'p2 sequence stage' },
  );
  await page.waitFor(`document.querySelectorAll('.seq-marker').length >= 5`, { timeout: 10000, label: 'seq markers' });
  await sleep(900);
  // Light three lamps through REAL CDP clicks on the real marker rects,
  // following the view's own is-next cue (the correct order).
  for (let i = 0; i < 3; i += 1) {
    const marker = await page.evalJs(`(() => {
      const el = document.querySelector('.seq-marker.is-next') || document.querySelector('.seq-marker:not(.lit)');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: el.dataset.targetId };
    })()`);
    if (!marker) throw new Error('sequence: no next marker found for click ' + (i + 1));
    await mouse.click(marker.x, marker.y);
    await sleep(420);
  }
  await sleep(800);
  const lit = await page.evalJs(`document.querySelectorAll('.seq-marker.lit').length`);
  ctx.log(`  sequence mid-frame: ${lit} lamps lit via real CDP clicks`);
  if (lit < 3) ctx.failures.push({ frame: '04-sequence', check: 'real clicks lit lamps', detail: { lit } });
}

async function frameTiles(ctx) {
  const { page, mouse } = ctx;
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(`document.getElementById('title-screen').hidden === true`, { label: 'started' });
  // Keep the drag-snap hero frame free of the guide director's second-pulse cue.
  await page.evalJs(`MemeMuseum.qa.guideCancel()`);
  await page.evalJs(`MemeMuseum.qa.chooseStation(2)`);
  await page.waitFor(
    `MemeMuseum.qa.stage().open === true && MemeMuseum.qa.stage().kind === 'tiles'`,
    { timeout: 12000, label: 'p3 tiles stage' },
  );
  await page.waitFor(`document.querySelectorAll('.tiles-tray .tile-piece').length >= 1 && document.querySelector('.tiles-board').getBoundingClientRect().width > 0`, { timeout: 10000, label: 'tiles tray + board' });
  await sleep(1100);
  // Pick the first tray piece, derive its home cell from its tile id
  // (t0..t5 row-major over the p3 2x3 grid), and perform one real drag that
  // ends at the home slot centre so the view's own snap logic locks it.
  const drag = await page.evalJs(`(() => {
    const piece = document.querySelector('.tiles-tray .tile-piece');
    if (!piece) return null;
    const tileId = piece.dataset.tileId;
    const pr = piece.getBoundingClientRect();
    const board = document.querySelector('.tiles-board').getBoundingClientRect();
    const m = /^t(\\d+)$/.exec(tileId ?? '');
    const idx = m ? Number(m[1]) : 0;
    const cols = 2, rows = 3;
    const col = idx % cols, row = Math.floor(idx / cols);
    return {
      tileId,
      sx: pr.left + pr.width / 2, sy: pr.top + pr.height / 2,
      hx: board.left + ((col + 0.5) / cols) * board.width,
      hy: board.top + ((row + 0.5) / rows) * board.height,
    };
  })()`);
  if (!drag) throw new Error('tiles: no tray piece found');
  ctx.log(`  tiles drag ${drag.tileId} from (${Math.round(drag.sx)},${Math.round(drag.sy)}) to home (${Math.round(drag.hx)},${Math.round(drag.hy)})`);
  await mouse.drag(drag.sx, drag.sy, drag.hx, drag.hy);
  await sleep(1200); // snap animation + lock commit
  const locked = await page.evalJs(`document.querySelectorAll('.tile-piece.locked').length`);
  ctx.log(`  tiles after real drag: ${locked} locked piece(s)`);
  if (locked < 1) ctx.failures.push({ frame: '05-tiles', check: 'real drag snapped a tile', detail: { locked } });
}

async function frameCert(ctx) {
  const { page, audits } = ctx;
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(`document.getElementById('title-screen').hidden === true`, { label: 'started' });
  await page.evalJs(`MemeMuseum.qa.chooseStation(0)`);
  await page.waitFor(
    `MemeMuseum.qa.stage().open === true && MemeMuseum.qa.stage().kind === 'find'`,
    { timeout: 12000, label: 'p1 find stage' },
  );
  const solved = await page.evalJs(`MemeMuseum.qa.completeStage({ elapsedMs: 192000 })`);
  if (solved !== true) throw new Error('cert: qa.completeStage did not drive the active view');
  await page.waitFor(`MemeMuseum.qa.rewardOpen() === true`, { timeout: 16000, label: 'reward panel open' });
  await page.waitFor(
    `document.querySelector('[data-reward="time"]') && document.querySelector('[data-reward="time"]').textContent === '3 分 12 秒'`,
    { timeout: 6000, label: 'certificate duration text 3 分 12 秒' },
  );
  await sleep(2300); // panel slide 460ms + star pop stagger (~1.2s) + settle
  const audit = await page.evalJs(CERT_AUDIT_JS);
  audits.push({ frame: '06-cert', name: 'reward/dock/hud geometry + hit-test', ok: computeCertAuditOk(audit), detail: audit });
  evaluateCertAudit(ctx, audit);
  const timeText = await page.evalJs(`document.querySelector('[data-reward="time"]').textContent`);
  ctx.log(`  cert time text="${timeText}" reward=${JSON.stringify(audit.reward)} dock=${JSON.stringify(audit.dock)}`);
  ctx.log(`  cert audit: hudSep=${audit.rewardVsHud} hSep=${audit.horizontalSeparation} vSep=${audit.verticalSeparation} nextInside=${audit.rewardContainsNext} nextViewport=${audit.nextInViewport} scroll=${JSON.stringify(audit.panelScroll)}`);
  for (const b of audit.dockButtons) {
    if (!b.inViewport || !b.hitInsideButton) {
      ctx.failures.push({ frame: '06-cert', check: `dock button ${b.name} hit/viewport`, detail: b });
      ctx.log(`  AUDIT FAIL dock button ${b.name}: ${JSON.stringify(b)}`);
    }
  }
}

function computeCertAuditOk(a) {
  return Boolean(
    a.rewardVsHud
    && (a.horizontalSeparation || a.verticalSeparation)
    && a.rewardInViewport
    && a.rewardContainsNext
    && a.nextInViewport
    && a.dockButtons.every((b) => b.inViewport && b.hitInsideButton),
  );
}

function evaluateCertAudit(ctx, a) {
  const checks = [
    ['reward.top >= hud.bottom - 0.5', a.rewardVsHud],
    ['reward separated from dock (horizontal or vertical)', a.horizontalSeparation || a.verticalSeparation],
    ['reward inside viewport', a.rewardInViewport],
    ['.reward-next fully inside .reward-panel', a.rewardContainsNext],
    ['.reward-next inside viewport', a.nextInViewport],
    ['every .dock-btn in viewport and elementFromPoint hits the button', a.dockButtons.every((b) => b.inViewport && b.hitInsideButton)],
  ];
  for (const [name, ok] of checks) {
    if (!ok) ctx.failures.push({ frame: '06-cert', check: name, detail: a });
  }
}

const FINALE_DURATIONS = [192000, 168000, 236000, 145000, 205000, 178000]; // sum 1124000 = 18m44s
const FINALE_DATES = [
  '2026-12-04T10:02:00+08:00',
  '2026-12-04T10:06:00+08:00',
  '2026-12-04T10:10:00+08:00',
  '2026-12-04T10:14:00+08:00',
  '2026-12-04T10:18:00+08:00',
  '2026-12-04T10:22:00+08:00',
];

async function frameFinale(ctx) {
  const { page } = ctx;
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(`document.getElementById('title-screen').hidden === true`, { label: 'started' });
  for (let i = 0; i < 6; i += 1) {
    const id = `p${i + 1}`;
    await page.evalJs(
      `MemeMuseum.completePainting(${JSON.stringify(id)}, { durationMs: ${FINALE_DURATIONS[i]}, now: ${JSON.stringify(FINALE_DATES[i])} })`,
    );
  }
  const totals = await page.evalJs(`(() => {
    const s = MemeMuseum.state;
    const sum = Object.values(s.paintings).reduce((acc, p) => acc + (p.bestDurationMs ?? 0), 0);
    return { sum, completedAt: s.gallery.completedAt, allComplete: s.gallery.allComplete };
  })()`);
  if (totals.sum !== 1124000) {
    ctx.failures.push({ frame: '07-finale', check: 'six durations sum to 18m44s', detail: totals });
  }
  ctx.log(`  finale totals: sum=${totals.sum} (expect 1124000), completedAt=${totals.completedAt}, all=${totals.allComplete}`);
  await page.evalJs(`MemeMuseum.qa.showFinale()`);
  await page.waitFor(`MemeMuseum.qa.finaleOpen() === true`, { timeout: 8000, label: 'finale open' });
  // The share card is a canvas painted after six thumbnails decode; wait for
  // the async render and the finale-in animation.
  await sleep(2800);
  const canvasInfo = await page.evalJs(`(() => {
    const c = document.querySelector('.finale-share-canvas');
    if (!c) return null;
    const ctx2 = c.getContext('2d');
    const data = ctx2 ? ctx2.getImageData(c.width / 2, c.height / 2, 1, 1).data : null;
    return { w: c.width, h: c.height, centerPixel: data ? [...data] : null };
  })()`);
  ctx.log(`  finale share canvas=${JSON.stringify(canvasInfo)}`);

  // Export the canvas master itself (1080x1350, independent of the page
  // screenshot crop) to docs/media/share-card-full.png. The canvas is not
  // tainted: all thumbnails are same-origin files served from web/.
  try {
    const dataUrl = await page.evalJs(`(() => {
      const c = document.querySelector('.finale-share-canvas');
      return c ? c.toDataURL('image/png') : '';
    })()`);
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
      throw new Error('finale share canvas toDataURL returned no PNG data URL');
    }
    const sharePng = path.join(MEDIA_DIR, 'share-card-full.png');
    fs.writeFileSync(sharePng, Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64'));
    ctx.log(`  -> ${path.relative(ROOT, sharePng)} (${(fs.statSync(sharePng).size / 1024).toFixed(0)} KiB PNG)`);
  } catch (err) {
    ctx.failures.push({ frame: '07-finale', check: 'export share-card-full.png', detail: String(err?.message ?? err) });
    ctx.log(`  SHARE CARD EXPORT FAIL: ${String(err?.stack ?? err)}`);
  }
}

async function frameCollection(ctx) {
  const { page } = ctx;
  // The certificate wall is a 3x2 grid inside a max-height scroll area; a
  // taller capture viewport lets all six cards render without a half-cut row.
  // These docs/media PNGs are evidence assets, not the 2560x1440 store set.
  await ctx.setViewport(1280, 1000);
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(`document.getElementById('title-screen').hidden === true`, { label: 'started' });
  for (let i = 0; i < 6; i += 1) {
    await page.evalJs(
      `MemeMuseum.completePainting('p${i + 1}', { durationMs: ${FINALE_DURATIONS[i]}, now: ${JSON.stringify(FINALE_DATES[i])} })`,
    );
  }
  await page.evalJs(`MemeMuseum.qa.openCollection('certs')`);
  await page.waitFor(
    `document.getElementById('collection-modal').hidden === false && document.querySelectorAll('#archive-grid .cert-card:not(.locked)').length === 6`,
    { timeout: 10000, label: 'cert wall with six restored cards' },
  );
  await sleep(1400); // certificate thumbnails
  const cards = await page.evalJs(`[...document.querySelectorAll('#archive-grid .cert-card')].map(c => c.querySelector('.cert-meta')?.textContent ?? '')`);
  ctx.log(`  collection cert wall cards: ${cards.length}; first meta="${cards[0] ?? ''}"`);
}

async function frameMap(ctx) {
  const { page } = ctx;
  // Taller viewport keeps all six map-list rows inside the modal fold.
  await ctx.setViewport(1280, 1000);
  await page.loadApp();
  await page.evalJs(`MemeMuseum.qa.start()`);
  await page.waitFor(`document.getElementById('title-screen').hidden === true`, { label: 'started' });
  await page.evalJs(`MemeMuseum.qa.openCollection('map')`);
  await page.waitFor(
    `document.getElementById('collection-modal').hidden === false && document.querySelectorAll('#map-svg .map-dot').length === 6`,
    { timeout: 10000, label: 'gallery map with six dots' },
  );
  await sleep(900);
}

const SCENARIOS = {
  title: frameTitle,
  gallery: frameGallery,
  find: frameFind,
  sequence: frameSequence,
  tiles: frameTiles,
  cert: frameCert,
  finale: frameFinale,
  collection: frameCollection,
  map: frameMap,
};

// ---------------------------------------------------------------------------
// Asset conversion
// ---------------------------------------------------------------------------

function convertToDetailJpeg(pythonBin, rawPng, outJpg) {
  const tool = path.join(TOOLS_DIR, 'store_jpeg.py');
  const result = spawnSync(pythonBin, [
    '-I', tool,
    '--input', rawPng,
    '--output', outJpg,
    '--quality', '90',
    '--expect-w', '2560',
    '--expect-h', '1440',
  ], { encoding: 'utf8' });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    throw new Error(`store_jpeg.py failed (exit ${result.status}) for ${rawPng}`);
  }
  const bytes = fs.statSync(outJpg).size;
  if (bytes > MAX_JPEG_BYTES) throw new Error(`${outJpg} is ${bytes} bytes > 5 MiB`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const frames = selectFrames(args.frames, args.auditOnly);
  const outDir = args.outDir ? path.resolve(args.outDir) : fs.mkdtempSync(path.join(os.tmpdir(), 'mm-capture-frames-'));
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(STORE_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });

  const chromeBin = findChromeBin();
  if (!chromeBin) {
    console.error('ERROR: Chrome/Chromium not found. Set CHROME_BIN or install Google Chrome.');
    return 2;
  }
  const pythonBin = findPython();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-capture-profile-'));

  console.log(`[capture] repo root : ${ROOT}`);
  console.log(`[capture] frames    : ${frames.map((f) => f.id).join(', ')}${args.auditOnly ? ' (audit-only)' : ''}`);
  console.log(`[capture] raw out   : ${outDir}`);
  console.log(`[capture] chrome    : ${chromeBin}`);
  console.log(`[capture] python   : ${pythonBin}${pythonBin === 'python3' ? ' (Pillow required; set STORE_PYTHON)' : ''}`);
  console.log(`[capture] mock host : ${args.mockHost ? 'on (zh-CN four-method bridge)' : 'off'}`);

  const server = await startStaticServer(WEB_DIR);
  const port = server.address().port;
  const appUrl = `http://127.0.0.1:${port}/index.html`;
  console.log(`[capture] static    : ${appUrl} (web/)`);

  const chromeProc = launchChrome(chromeBin, profileDir);
  let cdp = null;
  const failures = [];
  const audits = [];
  let exitCode = 0;

  try {
    const devtoolsPort = await readDevToolsPort(profileDir, chromeProc);
    console.log(`[capture] CDP port  : ${devtoolsPort}`);
    let targets = null;
    for (let i = 0; i < 50; i += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`);
        targets = await res.json();
        if (Array.isArray(targets) && targets.length > 0) break;
      } catch { /* endpoint not ready */ }
      await sleep(100);
    }
    const pageTarget = (targets ?? []).find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      ?? (targets ?? []).find((t) => t.webSocketDebuggerUrl);
    if (!pageTarget) throw new Error('No CDP page target found in /json/list');

    cdp = new CDP(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 2, mobile: false });
    if (args.mockHost) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK_HOST_JS });
    }

    const page = makePage(cdp, appUrl, { mockHost: args.mockHost });
    const mouse = new Mouse(cdp);
    const ctx = {
      cdp, page, mouse, outDir, failures, audits,
      setViewport: (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 2, mobile: false,
      }),
      log: (msg) => console.log(msg),
    };

    for (const frame of frames) {
      const rawPng = path.join(outDir, frame.raw);
      console.log(`[frame ${frame.n}/9] ${frame.id} …`);
      try {
        await SCENARIOS[frame.id](ctx);
        await page.screenshot(rawPng);
        const pngBytes = fs.statSync(rawPng).size;
        console.log(`  shot ${frame.raw} (${(pngBytes / 1024).toFixed(0)} KiB PNG)`);

        if (!args.auditOnly) {
          if (frame.detail) {
            const outJpg = path.join(STORE_DIR, frame.detail);
            convertToDetailJpeg(pythonBin, rawPng, outJpg);
            console.log(`  -> ${path.relative(ROOT, outJpg)}`);
          } else if (frame.png) {
            const outPng = path.join(MEDIA_DIR, frame.png);
            fs.copyFileSync(rawPng, outPng);
            console.log(`  -> ${path.relative(ROOT, outPng)}`);
          }
        }
      } catch (err) {
        console.error(`  FRAME ${frame.id} FAILED: ${err.stack ?? err.message}`);
        failures.push({ frame: frame.id, check: 'scenario', detail: String(err.message ?? err) });
        exitCode = 1;
      }
    }

    // Page errors are diagnostic; surface them but only fail via assertions.
    if (page.pageErrors.length > 0) {
      const unique = [...new Set(page.pageErrors)].slice(0, 12);
      console.log(`[capture] page console/exceptions (${page.pageErrors.length} total, showing up to 12):`);
      for (const e of unique) console.log(`  page: ${e.slice(0, 500)}`);
    }

    if (failures.length > 0) {
      exitCode = 1;
      console.error('\n[capture] AUDIT/ORCHESTRATION FAILURES:');
      for (const f of failures) {
        console.error(`- [${f.frame}] ${f.check}`);
        console.error(`  ${JSON.stringify(f.detail, null, 2)}`);
      }
    } else {
      console.log('\n[capture] all frame orchestration and layout audits passed.');
    }
    console.log(`[capture] audits recorded: ${audits.length} (${audits.map((a) => `${a.frame}:${a.ok ? 'ok' : 'FAIL'}`).join(', ')})`);
  } catch (err) {
    console.error(`[capture] FATAL: ${err.stack ?? err.message}`);
    if (chromeProc.stderrTail) console.error(`Chrome stderr tail:\n${chromeProc.stderrTail}`);
    exitCode = 1;
  } finally {
    if (cdp) await cdp.close();
    try { chromeProc.kill('SIGTERM'); } catch { /* noop */ }
    // Give Chrome a moment to exit, then force if needed.
    await sleep(300);
    if (chromeProc.exitCode === null) {
      try { chromeProc.kill('SIGKILL'); } catch { /* noop */ }
    }
    server.close();
  }
  return exitCode;
}

main().then((code) => process.exit(code ?? 0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
