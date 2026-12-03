// Shared tiny DOM helpers for the DOM puzzle views (puzzles/*.mjs).
// Views are mounted by puzzle-stage.mjs into the restoration bench; all game
// rules stay in the pure logic factories in the same modules.

export function el(tag, className = '', attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, String(v));
  }
  return node;
}

// SVG dwell ring used inside hit markers. Circumference of r=17 is ~106.82.
// Returns the `.marker-ring` wrapper span (the CSS hides the wrapper until the
// marker is hovered/focused and writes the progress variable on this node);
// the SVG itself fills the wrapper. Views query `.marker-ring` for --p.
export function dwellRingSvg() {
  const wrap = document.createElement('span');
  wrap.className = 'marker-ring';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.classList.add('marker-ring-svg');
  const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  track.setAttribute('class', 'mr-track');
  track.setAttribute('cx', '20'); track.setAttribute('cy', '20'); track.setAttribute('r', '17');
  const prog = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  prog.setAttribute('class', 'mr-prog');
  prog.setAttribute('cx', '20'); prog.setAttribute('cy', '20'); prog.setAttribute('r', '17');
  svg.appendChild(track);
  svg.appendChild(prog);
  wrap.appendChild(svg);
  return wrap;
}

export function clamp01(v) { return Math.max(0, Math.min(1, Number(v) || 0)); }

// Spawn a short-lived star burst at the centre of `host` (positioned element).
export function starBurst(host, { count = 8, color = '#F5A623' } = {}) {
  if (!host) return;
  for (let i = 0; i < count; i++) {
    const p = el('span', 'star-particle');
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const d = 26 + Math.random() * 30;
    p.style.setProperty('--a', `${a}rad`);
    p.style.setProperty('--d', `${d}px`);
    p.style.background = i % 3 === 0 ? '#FFD84D' : color;
    p.textContent = i % 2 === 0 ? '★' : '';
    host.appendChild(p);
    setTimeout(() => p.remove(), 560);
  }
}

export function removeAllChildren(node) {
  while (node?.firstChild) node.removeChild(node.firstChild);
}

// Size a painting canvas (intrinsic vandal resolution) to the largest box
// that fits its surface while preserving the painting aspect. Explicit px
// sizing keeps the absolutely-positioned % markers exactly aligned with the
// canvas box. Returns a handle with disconnect() for view cleanup.
export function fitCanvasToSurface(canvas, painting, surface, { margin = 12 } = {}) {
  const ar = painting.art.w / painting.art.h;
  const apply = () => {
    const aw = Math.max(80, (surface.clientWidth || 800) - margin);
    const ah = Math.max(80, (surface.clientHeight || 600) - margin);
    let w = aw;
    let h = w / ar;
    if (h > ah) { h = ah; w = h * ar; }
    canvas.style.width = `${Math.floor(w)}px`;
    canvas.style.height = `${Math.floor(h)}px`;
  };
  apply();
  let ro = null;
  if (typeof ResizeObserver !== 'undefined' && surface) {
    ro = new ResizeObserver(apply);
    ro.observe(surface);
  }
  return { refit: apply, disconnect: () => ro?.disconnect() };
}
