// Minimal jsdom-style DOM stub for the repository DOM smoke test
// (test/dom-smoke.test.mjs). It implements just enough of the DOM surface the
// real app + puzzle views touch at boot and during the
// title → start → station → solve flow: a small HTML parser (elements,
// attributes, text, SVG namespaced nodes), a CSS-selector engine covering the
// selectors used by web/app.mjs and web/puzzle-stage.mjs, event dispatch,
// classList/dataset/style and a no-op 2D canvas context. No dependencies and
// no network; the real web/index.html is parsed so the test exercises the
// shipped markup and wiring rather than a hand-built replica.

const SVG_TAGS = new Set([
  'svg', 'circle', 'path', 'rect', 'text', 'g', 'ellipse', 'line',
  'polyline', 'polygon', 'use', 'defs', 'lineargradient', 'radialgradient',
  'stop', 'tspan', 'marker', 'clipPath',
]);
const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
  'meta', 'param', 'source', 'track', 'wbr',
]);
const RAW_TEXT_TAGS = new Set(['script', 'style']);
const SVG_NS = 'http://www.w3.org/2000/svg';
const HTML_NS = 'http://www.w3.org/1999/xhtml';

function camelToKebab(key) {
  return key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

class MiniEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? false;
    this.cancelable = init.cancelable ?? true;
    this.clientX = init.clientX ?? 0;
    this.clientY = init.clientY ?? 0;
    this.key = init.key ?? '';
    this.code = init.code ?? '';
    this.target = init.target ?? null;
    this.currentTarget = null;
    this.defaultPrevented = false;
    this._stopped = false;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stopped = true; }
}

class MiniTextNode {
  constructor(text) {
    this.nodeType = 3;
    this.textContent = text;
    this._parent = null;
  }
  get parentElement() { return this._parent?.nodeType === 1 ? this._parent : null; }
  remove() { this._parent?.removeChild?.(this); }
}

class MiniClassList {
  constructor(el) { this.el = el; this.set = new Set(); }
  add(...names) { for (const n of names) if (n) this.set.add(n); this.el._syncClassAttr(); }
  remove(...names) { for (const n of names) this.set.delete(n); this.el._syncClassAttr(); }
  toggle(name, force) {
    const has = this.set.has(name);
    const next = force === undefined ? !has : Boolean(force);
    if (next) this.add(name); else this.remove(name);
    return next;
  }
  contains(name) { return this.set.has(name); }
  toString() { return [...this.set].join(' '); }
}

class MiniStyle {
  constructor(el) { this.el = el; this.props = new Map(); }
  setProperty(name, value) { this.props.set(String(name), String(value)); }
  getPropertyValue(name) { return this.props.get(String(name)) ?? ''; }
}

function makeStyleProxy(el) {
  const store = new MiniStyle(el);
  return new Proxy(store, {
    get(target, prop) {
      if (prop === 'setProperty') return (k, v) => target.setProperty(k, v);
      if (prop === 'getPropertyValue') return (k) => target.getPropertyValue(k);
      if (typeof prop === 'symbol') return undefined;
      return target.props.has(prop) ? target.props.get(prop) : '';
    },
    set(target, prop, value) {
      target.props.set(prop, String(value));
      return true;
    },
    has(target, prop) { return target.props.has(prop); },
  });
}

// Recording/no-op 2D context: every method is a no-op function; gradients and
// a few query methods return usable stubs. Property assignments are stored.
function makeCtx2d() {
  const grad = { addColorStop() {} };
  const target = {
    canvas: null,
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    filter: 'none',
    measureText: () => ({ width: 10, actualBoundingBoxAscent: 8 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({ setTransform() {} }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)) }),
    putImageData() {},
    setTransform() {},
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    drawImage() {},
  };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (typeof prop === 'symbol') return undefined;
      return () => {};
    },
    set(t, prop, value) { t[prop] = value; return true; },
  });
}

class MiniElement {
  constructor(tagName, doc, namespaceURI = HTML_NS) {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this._lowerTag = String(tagName).toLowerCase();
    this.namespaceURI = namespaceURI;
    this._doc = doc;
    this._attrs = new Map();
    this._children = [];
    this._parent = null;
    this._listeners = new Map();
    this.classList = new MiniClassList(this);
    this.style = makeStyleProxy(this);
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.checked = false;
    this.tabIndex = 0;
    this.src = '';
    this.alt = '';
    this.decoding = '';
    this.offsetWidth = 0;
    this.offsetHeight = 0;
    this.clientWidth = 0;
    this.clientHeight = 0;
    this._dataset = null;
    this._ctx2d = null;
  }

  // --- attributes / properties -------------------------------------------
  get id() { return this._attrs.get('id') ?? ''; }
  set id(v) { this.setAttribute('id', String(v)); }
  get className() { return [...this.classList.set].join(' '); }
  set className(v) {
    this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean));
    this._attrs.set('class', this.className);
  }
  get dataset() {
    if (!this._dataset) {
      const el = this;
      this._dataset = new Proxy({}, {
        get(_t, key) {
          if (typeof key !== 'string') return undefined;
          return el.getAttribute(`data-${camelToKebab(key)}`);
        },
        set(_t, key, value) {
          el.setAttribute(`data-${camelToKebab(key)}`, String(value));
          return true;
        },
        has(_t, key) { return el.hasAttribute(`data-${camelToKebab(key)}`); },
      });
    }
    return this._dataset;
  }
  _syncClassAttr() { this._attrs.set('class', this.className); }
  setAttribute(name, value) {
    const k = String(name);
    const v = value == null ? '' : String(value);
    this._attrs.set(k, v);
    if (k === 'class') this.classList.set = new Set(v.split(/\s+/).filter(Boolean));
    if (k === 'hidden') this.hidden = true;
    if (k === 'disabled') this.disabled = true;
  }
  getAttribute(name) { return this._attrs.has(String(name)) ? this._attrs.get(String(name)) : null; }
  hasAttribute(name) { return this._attrs.has(String(name)); }
  removeAttribute(name) {
    const k = String(name);
    this._attrs.delete(k);
    if (k === 'class') this.classList.set = new Set();
    if (k === 'hidden') this.hidden = false;
    if (k === 'disabled') this.disabled = false;
  }

  // --- tree ---------------------------------------------------------------
  get children() { return this._children.filter((n) => n.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this._children[0] ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get parentElement() { return this._parent?.nodeType === 1 ? this._parent : null; }
  get isConnected() { return Boolean(this._parent); }
  get textContent() {
    return this._children.map((n) => (n.nodeType === 3 ? n.textContent : n.textContent)).join('');
  }
  set textContent(value) {
    this._children = [];
    if (value != null && value !== '') this._appendNode(new MiniTextNode(String(value)));
  }
  get innerHTML() {
    return this._children.map((n) => (n.nodeType === 3 ? n.textContent : `<${n._lowerTag}>…</${n._lowerTag}>`)).join('');
  }
  set innerHTML(html) {
    this._children = [];
    const nodes = parseNodes(String(html ?? ''), this._doc);
    for (const n of nodes) this._appendNode(n);
  }
  _appendNode(node) {
    if (node._parent) node._parent.removeChild(node);
    node._parent = this;
    this._children.push(node);
    return node;
  }
  appendChild(node) { return this._appendNode(node); }
  append(...nodes) { for (const n of nodes) this._appendNode(n); }
  removeChild(node) {
    const i = this._children.indexOf(node);
    if (i >= 0) this._children.splice(i, 1);
    node._parent = null;
    return node;
  }
  remove() { this._parent?.removeChild?.(this); }
  replaceChildren(...nodes) {
    this._children = [];
    for (const n of nodes) this._appendNode(n);
  }

  // --- geometry / canvas --------------------------------------------------
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  getContext(type) {
    if (String(type).includes('2d')) {
      if (!this._ctx2d) this._ctx2d = makeCtx2d();
      return this._ctx2d;
    }
    // No WebGL in the stub: three's WebGLRenderer constructor throws and the
    // app's boot try/catch falls back to the DOM renderer path.
    return null;
  }
  // Canvas encoding is not implemented in the stub; return a fixed 1x1 PNG
  // data URL so view construction that derives crop URLs (tiles.mjs) does not
  // throw in headless tests. Pixels are never decoded by the stub.
  toDataURL() {
    return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  }
  focus() {}
  blur() {}

  // --- events -------------------------------------------------------------
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
  dispatchEvent(event) {
    const path = [];
    let n = this;
    while (n) { path.push(n); n = n._parent; }
    if (!event.target) event.target = this;
    for (const node of path) {
      if (event._stopped) break;
      event.currentTarget = node;
      const fns = node._listeners?.get(event.type);
      if (fns) for (const fn of [...fns]) fn.call(node, event);
    }
    return !event.defaultPrevented;
  }
  click() { this.dispatchEvent(new MiniEvent('click', { bubbles: true })); }

  // --- selectors ----------------------------------------------------------
  querySelector(sel) { return selectAll(sel, this, true)[0] ?? null; }
  querySelectorAll(sel) { return selectAll(sel, this, false); }
  closest(sel) {
    let n = this;
    while (n && n.nodeType === 1) {
      if (matchesSelector(n, sel)) return n;
      n = n._parent;
    }
    return null;
  }
  matches(sel) { return matchesSelector(this, sel); }
}

class MiniDocument extends MiniElement {
  constructor() {
    super('#document', null, HTML_NS);
    this.nodeType = 9;
    this._doc = this;
    this.hidden = false;
    this.title = '';
    this.baseURI = 'http://127.0.0.1:8080/';
    this.documentElement = null;
    this.body = null;
  }
  createElement(tag) { return new MiniElement(tag, this, HTML_NS); }
  createElementNS(ns, tag) { return new MiniElement(tag, this, ns ?? HTML_NS); }
  createTextNode(text) { return new MiniTextNode(String(text)); }
  createDocumentFragment() {
    const f = new MiniElement('#document-fragment', this, HTML_NS);
    f.nodeType = 11;
    return f;
  }
  getElementById(id) {
    let found = null;
    walkElements(this, (el) => { if (!found && el._attrs.get('id') === id) found = el; });
    return found;
  }
  querySelector(sel) { return selectAll(sel, this, true)[0] ?? null; }
  querySelectorAll(sel) { return selectAll(sel, this, false); }
}

class MiniEventTarget {
  constructor() { this._listeners = new Map(); }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
  dispatchEvent(event) {
    event.currentTarget = this;
    const fns = this._listeners?.get(event.type);
    if (fns) for (const fn of [...fns]) fn.call(this, event);
    return !event.defaultPrevented;
  }
}

// --- tiny HTML parser -------------------------------------------------------

function createNodeForTag(doc, tag) {
  const lower = tag.toLowerCase();
  if (SVG_TAGS.has(lower)) return doc.createElementNS(SVG_NS, lower);
  return doc.createElement(lower);
}

function parseNodes(html, doc) {
  const fragment = doc.createDocumentFragment();
  const stack = [fragment];
  let i = 0;
  const s = String(html);
  while (i < s.length) {
    if (s.startsWith('<!--', i)) {
      const end = s.indexOf('-->', i + 4);
      i = end < 0 ? s.length : end + 3;
      continue;
    }
    if (s.startsWith('<!', i) || s.startsWith('<?', i)) {
      const end = s.indexOf('>', i);
      i = end < 0 ? s.length : end + 1;
      continue;
    }
    if (s[i] !== '<') {
      const next = s.indexOf('<', i);
      const text = next < 0 ? s.slice(i) : s.slice(i, next);
      if (text) stack[stack.length - 1]._appendNode(new MiniTextNode(text));
      i = next < 0 ? s.length : next;
      continue;
    }
    const openMatch = /^<\/?([a-zA-Z][a-zA-Z0-9-]*)/.exec(s.slice(i));
    if (!openMatch) {
      stack[stack.length - 1]._appendNode(new MiniTextNode(s[i]));
      i += 1;
      continue;
    }
    const isClose = s[i + 1] === '/';
    const tag = openMatch[1];
    let j = i + openMatch[0].length;
    const attrs = new Map();
    let selfClose = false;
    while (j < s.length) {
      while (j < s.length && /\s/.test(s[j])) j += 1;
      if (s[j] === '>') { j += 1; break; }
      if (s[j] === '/') {
        if (s[j + 1] === '>') { selfClose = true; j += 2; }
        else j += 1;
        continue;
      }
      const nameMatch = /^[a-zA-Z_:][a-zA-Z0-9_:.-]*/.exec(s.slice(j));
      if (!nameMatch) { j += 1; continue; }
      const name = nameMatch[0];
      j += name.length;
      while (j < s.length && /\s/.test(s[j])) j += 1;
      let value = '';
      if (s[j] === '=') {
        j += 1;
        while (j < s.length && /\s/.test(s[j])) j += 1;
        if (s[j] === '"' || s[j] === "'") {
          const q = s[j];
          const end = s.indexOf(q, j + 1);
          value = s.slice(j + 1, end < 0 ? s.length : end);
          j = end < 0 ? s.length : end + 1;
        } else {
          const vm = /^[^\s>]+/.exec(s.slice(j));
          value = vm ? vm[0] : '';
          j += value.length;
        }
      }
      attrs.set(name, value);
    }
    if (isClose) {
      for (let k = stack.length - 1; k > 0; k -= 1) {
        if (stack[k]._lowerTag === tag.toLowerCase()) { stack.length = k; break; }
      }
      i = j;
      continue;
    }
    const node = createNodeForTag(doc, tag);
    for (const [k, v] of attrs) node.setAttribute(k, v);
    stack[stack.length - 1]._appendNode(node);
    const lower = tag.toLowerCase();
    if (!selfClose && !VOID_TAGS.has(lower)) stack.push(node);
    if (RAW_TEXT_TAGS.has(lower) && !selfClose) {
      const closeRe = new RegExp(`</${tag}[^>]*>`, 'i');
      const rest = s.slice(j);
      const cm = closeRe.exec(rest);
      if (cm) {
        if (cm.index > 0) node._appendNode(new MiniTextNode(rest.slice(0, cm.index)));
        j += cm.index + cm[0].length;
      } else {
        node._appendNode(new MiniTextNode(rest));
        j = s.length;
      }
      stack.pop();
    }
    i = j;
  }
  // Return a snapshot: callers move these nodes into another parent while
  // iterating, and moving mutates the fragment's live child array.
  return [...fragment._children];
}

// --- CSS selector engine (subset used by the app) ---------------------------

function parseCompound(token) {
  const c = { tag: null, ids: [], classes: [], attrs: [], pseudos: [] };
  let i = 0;
  if (token[i] === '*') { c.tag = '*'; i += 1; }
  else if (/[a-zA-Z]/.test(token[i] ?? '')) {
    const m = /^[a-zA-Z][\w-]*/.exec(token.slice(i));
    c.tag = m[0].toLowerCase();
    i += m[0].length;
  }
  while (i < token.length) {
    const ch = token[i];
    if (ch === '#') {
      const m = /^#([\w-]+)/.exec(token.slice(i));
      c.ids.push(m[1]); i += m[0].length;
    } else if (ch === '.') {
      const m = /^\.([\w-]+)/.exec(token.slice(i));
      c.classes.push(m[1]); i += m[0].length;
    } else if (ch === '[') {
      const end = token.indexOf(']', i);
      const inner = token.slice(i + 1, end < 0 ? token.length : end);
      i = end < 0 ? token.length : end + 1;
      const am = /^([\w-:]+)(?:([~|^$*]?=)(?:"([^"]*)"|'([^']*)'|([^\s\]]+)))?/.exec(inner);
      if (am) c.attrs.push({ name: am[1], op: am[2] ?? null, value: am[3] ?? am[4] ?? am[5] ?? null });
    } else if (ch === ':') {
      const m = /^:([\w-]+)(?:\(([^)]*)\))?/.exec(token.slice(i));
      if (m) { c.pseudos.push({ name: m[1], arg: m[2] ?? null }); i += m[0].length; }
      else i += 1;
    } else {
      i += 1;
    }
  }
  return c;
}

function parseSelector(sel) {
  return String(sel).split(',').map((group) =>
    group.trim().split(/\s+/).filter(Boolean).map(parseCompound));
}

function compoundMatches(el, c) {
  if (c.tag && c.tag !== '*' && el._lowerTag !== c.tag) return false;
  for (const id of c.ids) if (el._attrs.get('id') !== id) return false;
  for (const cls of c.classes) if (!el.classList.contains(cls)) return false;
  for (const a of c.attrs) {
    if (!el.hasAttribute(a.name)) return false;
    if (a.op) {
      const v = el.getAttribute(a.name) ?? '';
      if (a.op === '=') { if (v !== a.value) return false; }
      else if (a.op === '^=') { if (!v.startsWith(a.value)) return false; }
      else if (a.op === '$=') { if (!v.endsWith(a.value)) return false; }
      else if (a.op === '*=') { if (!v.includes(a.value)) return false; }
      else if (a.op === '~=') { if (!v.split(/\s+/).includes(a.value)) return false; }
      else if (a.op === '|=') { if (v !== a.value && !v.startsWith(`${a.value}-`)) return false; }
    }
  }
  for (const p of c.pseudos) {
    if (p.name === 'first-child') {
      const pe = el.parentElement?.children ?? [];
      if (pe[0] !== el) return false;
    } else if (p.name === 'last-child') {
      const pe = el.parentElement?.children ?? [];
      if (pe[pe.length - 1] !== el) return false;
    } else if (p.name === 'checked') {
      if (!el.checked) return false;
    } else if (p.name === 'disabled') {
      if (!el.disabled) return false;
    }
  }
  return true;
}

function chainMatches(el, compounds) {
  if (!compoundMatches(el, compounds[compounds.length - 1])) return false;
  let cur = el.parentElement;
  for (let k = compounds.length - 2; k >= 0; k -= 1) {
    let found = null;
    let n = cur;
    while (n && n.nodeType === 1) {
      if (compoundMatches(n, compounds[k])) { found = n; break; }
      n = n.parentElement;
    }
    if (!found) return false;
    cur = found.parentElement;
  }
  return true;
}

function matchesSelector(el, sel) {
  if (!el || el.nodeType !== 1) return false;
  return parseSelector(sel).some((group) => chainMatches(el, group));
}

function walkElements(root, fn) {
  const kids = root._children ?? [];
  for (const n of kids) {
    if (n.nodeType === 1) {
      fn(n);
      walkElements(n, fn);
    }
  }
}

function selectAll(sel, root, firstOnly) {
  const groups = parseSelector(sel);
  const out = [];
  walkElements(root, (el) => {
    if (out.length && firstOnly) return;
    if (groups.some((g) => chainMatches(el, g))) out.push(el);
  });
  return firstOnly ? out.slice(0, 1) : out;
}

// --- environment installation ----------------------------------------------

class MiniImage {
  constructor() {
    this.onload = null;
    this.onerror = null;
    this.decoding = '';
    this._src = '';
  }
  set src(v) {
    this._src = String(v);
    // The stub has no network/image decoder: fail asynchronously so view
    // placeholder paths (and their .catch) run exactly like a broken image.
    setTimeout(() => { try { this.onerror?.(new Error(`mini image unavailable: ${this._src}`)); } catch { /* noop */ } }, 0);
  }
  get src() { return this._src; }
  addEventListener() {}
  removeEventListener() {}
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
  };
}

function defineGlobal(key, value) {
  try {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  } catch {
    globalThis[key] = value;
  }
}

// Install the stub environment and parse the shipped index.html. Call once
// per test-file process before dynamically importing web/app.mjs.
export function installMiniDom({ html = '', reducedMotion = false } = {}) {
  const doc = new MiniDocument();
  if (html) {
    const nodes = parseNodes(html, doc);
    for (const n of nodes) doc._appendNode(n);
    doc.documentElement = doc.children.find((n) => n._lowerTag === 'html') ?? null;
    doc.body = doc.documentElement?.querySelector('body') ?? doc.querySelector('body');
  }
  const win = new MiniEventTarget();
  win.matchMedia = (query) => ({
    matches: reducedMotion && String(query).includes('reduced-motion'),
    media: String(query),
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  });
  win.devicePixelRatio = 1;
  win.innerWidth = 1280;
  win.innerHeight = 720;
  win.scrollTo = () => {};

  const storage = memoryStorage();

  defineGlobal('document', doc);
  defineGlobal('window', win);
  defineGlobal('location', {
    search: '',
    hash: '',
    href: 'http://127.0.0.1:8080/',
    origin: 'http://127.0.0.1:8080',
    protocol: 'http:',
    host: '127.0.0.1:8080',
    hostname: '127.0.0.1',
    port: '8080',
    pathname: '/',
  });
  defineGlobal('navigator', {
    language: 'zh-CN',
    languages: ['zh-CN'],
    userAgent: 'mini-dom-smoke-test',
    vibrate() { return false; },
    xr: undefined,
  });
  defineGlobal('localStorage', storage);
  defineGlobal('requestAnimationFrame', (cb) => setTimeout(() => cb(performance.now()), 0));
  defineGlobal('cancelAnimationFrame', (id) => clearTimeout(id));
  defineGlobal('ResizeObserver', class {
    constructor(cb) { this.cb = cb; }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  defineGlobal('Image', MiniImage);

  return { doc, win, storage, MiniEvent, MiniElement };
}

export { MiniEvent, MiniElement, MiniEventTarget, parseNodes };
