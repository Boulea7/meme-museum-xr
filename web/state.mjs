// Pure game state: progress, per-painting puzzle state, stars, certificates,
// settings and schema-versioned save/load. No DOM and no localStorage access
// at module scope — a storage adapter ({getItem,setItem,removeItem}) is
// injected by app.mjs, so every rule is unit-testable with an in-memory store.
import { PAINTINGS, STATION_COUNT } from './catalog.mjs';
import { SAVE_KEY, SCHEMA_VERSION, SETTINGS_DEFAULTS } from './config.mjs';

export { SAVE_KEY, SCHEMA_VERSION };

export function starsForHints(hintsUsed) {
  if (!Number.isInteger(hintsUsed) || hintsUsed < 0) return 1;
  return hintsUsed === 0 ? 3 : hintsUsed === 1 ? 2 : 1;
}

function initialPuzzleState(kind) {
  if (kind === 'find') return { kind, found: [] };
  if (kind === 'sequence') return { kind, step: 0, lit: [] };
  return { kind, lockedTiles: [], placements: {} };
}

export function freshPainting(kind) {
  return {
    status: 'available', // locked | available | inProgress | restored
    puzzleState: initialPuzzleState(kind),
    hintsUsed: 0,
    wrongAttempts: 0,
    bestStars: 0,
    bestDurationMs: null,
    lastDurationMs: null,
    restoredAt: null,
    certificateId: null,
  };
}

export function createInitialState(options = {}) {
  const now = options.now ?? new Date().toISOString();
  // Stored settings win; the explicit reducedMotion option is only applied
  // when the caller supplies a boolean (e.g. a brand-new player's OS pref).
  const settings = { ...SETTINGS_DEFAULTS, ...(options.settings ?? {}) };
  if (typeof options.reducedMotion === 'boolean') settings.reducedMotion = options.reducedMotion;
  // Clamp settings to known-good ranges so a hand-edited save cannot break UI.
  settings.masterVolume = clamp01(settings.masterVolume, SETTINGS_DEFAULTS.masterVolume);
  settings.sfxVolume = clamp01(settings.sfxVolume, SETTINGS_DEFAULTS.sfxVolume);
  settings.ambienceVolume = clamp01(settings.ambienceVolume, SETTINGS_DEFAULTS.ambienceVolume);
  settings.musicVolume = clamp01(settings.musicVolume, SETTINGS_DEFAULTS.musicVolume);
  if (![1, 1.15, 1.3].includes(settings.textScale)) settings.textScale = 1;
  if (![400, 600, 800, 1000].includes(settings.dwellMs)) settings.dwellMs = 600;
  if (![15, 30, 45].includes(settings.snapTurnDeg)) settings.snapTurnDeg = 30;

  const paintings = {};
  for (const p of PAINTINGS) paintings[p.id] = freshPainting(p.kind);

  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    language: options.language === 'en-US' ? 'en-US' : 'zh-CN',
    settings,
    tutorial: { intro60sDone: false, guidedTargetsShown: {} },
    paintings,
    certificates: [],
    stats: { totalPlayMs: 0, sessions: 1, totalHintsUsed: 0, totalWrongAttempts: 0, gazeConfirmRatio: 0 },
    gallery: { lastStation: null, mapViewed: false, archiveViewed: false, allComplete: false, completedAt: null },
  };
}

function clamp01(v, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

function clone(state) {
  return structuredCloneSafe(state);
}

// structuredClone exists in Node 17+ and all modern browsers; keep a JSON
// fallback for older WebViews.
function structuredCloneSafe(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

export function restoredCount(state) {
  return PAINTINGS.filter(p => state?.paintings?.[p.id]?.status === 'restored').length;
}

export function totalStars(state) {
  return PAINTINGS.reduce((sum, p) => sum + (state?.paintings?.[p.id]?.bestStars ?? 0), 0);
}

export function hasProgress(state) {
  return restoredCount(state) > 0 || (state.stats?.totalHintsUsed ?? 0) > 0 ||
    (state.gallery?.lastStation != null) || (state.stats?.sessions ?? 1) > 1;
}

export function setLanguage(state, language) {
  if (language !== 'zh-CN' && language !== 'en-US') return state;
  const next = clone(state);
  next.language = language;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function updateSettings(state, patch = {}) {
  const next = clone(state);
  const s = next.settings;
  if (typeof patch.masterVolume === 'number') s.masterVolume = clamp01(patch.masterVolume, s.masterVolume);
  if (typeof patch.sfxVolume === 'number') s.sfxVolume = clamp01(patch.sfxVolume, s.sfxVolume);
  if (typeof patch.ambienceVolume === 'number') s.ambienceVolume = clamp01(patch.ambienceVolume, s.ambienceVolume);
  if (typeof patch.musicVolume === 'number') s.musicVolume = clamp01(patch.musicVolume, s.musicVolume);
  for (const key of ['subtitles', 'reducedMotion', 'highContrast', 'smoothLocomotion', 'haptics']) {
    if (typeof patch[key] === 'boolean') s[key] = patch[key];
  }
  if ([1, 1.15, 1.3].includes(patch.textScale)) s.textScale = patch.textScale;
  if ([400, 600, 800, 1000].includes(patch.dwellMs)) s.dwellMs = patch.dwellMs;
  if ([15, 30, 45].includes(patch.snapTurnDeg)) s.snapTurnDeg = patch.snapTurnDeg;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function setLastStation(state, paintingId) {
  const next = clone(state);
  next.gallery.lastStation = PAINTINGS.some(p => p.id === paintingId) ? paintingId : null;
  const rec = next.paintings[paintingId];
  if (rec && rec.status === 'available') rec.status = 'inProgress';
  next.updatedAt = new Date().toISOString();
  return next;
}

export function markIntroDone(state) {
  const next = clone(state);
  next.tutorial.intro60sDone = true;
  return next;
}

export function markPanelsViewed(state, { map = false, archive = false } = {}) {
  const next = clone(state);
  if (map) next.gallery.mapViewed = true;
  if (archive) next.gallery.archiveViewed = true;
  return next;
}

// A concrete hint (active button or idle probe) counts toward the star rating.
export function addHint(state, paintingId, now = new Date().toISOString()) {
  const rec = state?.paintings?.[paintingId];
  if (!rec) return state;
  const next = clone(state);
  const r = next.paintings[paintingId];
  r.hintsUsed += 1;
  if (r.status === 'available') r.status = 'inProgress';
  next.stats.totalHintsUsed += 1;
  next.updatedAt = now;
  return next;
}

export function recordWrongAttempts(state, paintingId) {
  const rec = state?.paintings?.[paintingId];
  if (!rec) return state;
  const next = clone(state);
  next.paintings[paintingId].wrongAttempts += 1;
  next.stats.totalWrongAttempts += 1;
  return next;
}

// Merge a puzzle-layer progress patch (found ids / lit sequence / locked tiles).
export function patchPuzzleState(state, paintingId, puzzlePatch) {
  const rec = state?.paintings?.[paintingId];
  if (!rec || !puzzlePatch || typeof puzzlePatch !== 'object') return state;
  const next = clone(state);
  const r = next.paintings[paintingId];
  r.puzzleState = { ...r.puzzleState, ...puzzlePatch };
  if (r.status === 'available') r.status = 'inProgress';
  return next;
}

// Reset the current run of one painting (pause menu "restart this painting"
// or the RestoredView "Restore Again" replay). The puzzle state is fresh and
// the record goes back to inProgress so the puzzle remounts; best stars, best
// time and the issued certificate id are kept so a replay can improve them
// (GDD §7: replay refreshes star rating / best time).
export function restartPainting(state, paintingId) {
  const painting = PAINTINGS.find(p => p.id === paintingId);
  const rec = state?.paintings?.[paintingId];
  if (!painting || !rec) return state;
  const next = clone(state);
  next.paintings[paintingId] = {
    ...freshPainting(painting.kind),
    bestStars: rec.bestStars,
    bestDurationMs: rec.bestDurationMs,
    certificateId: rec.certificateId,
    status: 'inProgress',
    restoredAt: rec.restoredAt,
  };
  return next;
}

// Count a new app session (Start / Continue). The stats.sessions gate in
// hasProgress() otherwise stays dead because the initial state already has 1.
export function bumpSession(state) {
  if (!state || typeof state !== 'object') return state;
  const next = clone(state);
  next.stats = next.stats && typeof next.stats === 'object' ? next.stats : {
    totalPlayMs: 0, sessions: 0, totalHintsUsed: 0, totalWrongAttempts: 0, gazeConfirmRatio: 0,
  };
  next.stats.sessions = Math.max(1, Math.floor(Number(next.stats.sessions) || 1)) + 1;
  next.updatedAt = new Date().toISOString();
  return next;
}

// Complete a painting: derive stars from hints used, keep best stars, append
// the certificate record and flip all-complete when every station is restored.
export function completePainting(state, paintingId, { durationMs = null, now = new Date().toISOString() } = {}) {
  const painting = PAINTINGS.find(p => p.id === paintingId);
  const rec = state?.paintings?.[paintingId];
  if (!painting || !rec) return state;
  const next = clone(state);
  const r = next.paintings[paintingId];
  const stars = starsForHints(r.hintsUsed);
  r.status = 'restored';
  r.bestStars = Math.max(r.bestStars ?? 0, stars);
  r.lastDurationMs = Number.isFinite(durationMs) ? Math.max(0, Math.round(durationMs)) : r.lastDurationMs;
  if (r.bestDurationMs == null || (r.lastDurationMs != null && r.lastDurationMs < r.bestDurationMs)) {
    r.bestDurationMs = r.lastDurationMs;
  }
  r.restoredAt = now;
  const certId = `cert.${painting.id}`;
  r.certificateId = certId;
  if (!next.certificates.some(c => c.id === certId)) {
    next.certificates.push({
      id: certId,
      paintingId,
      stars,
      durationMs: r.lastDurationMs ?? 0,
      issuedAt: now,
    });
  } else {
    const cert = next.certificates.find(c => c.id === certId);
    cert.stars = r.bestStars;
    cert.durationMs = r.bestDurationMs ?? cert.durationMs;
    cert.issuedAt = now;
  }
  if (restoredCount(next) === STATION_COUNT) {
    next.gallery.allComplete = true;
    next.gallery.completedAt = now;
    if (!next.certificates.some(c => c.id === 'cert.all')) {
      next.certificates.push({ id: 'cert.all', paintingId: null, stars: 3, durationMs: 0, issuedAt: now });
    }
  }
  next.updatedAt = now;
  return next;
}

// ---------------------------------------------------------------------------
// Persistence: defensive parse + serialize + storage adapter helpers.
// ---------------------------------------------------------------------------

export function serializeSave(state) {
  return JSON.stringify(state);
}

// Keep string-id arrays unique and (optionally) restricted to a known catalog
// vocabulary. The live puzzle cores already filter/clamp; this is the
// persistence boundary for imported or hand-edited saves so a bloated
// puzzleState cannot grow HUD counters or dot rows without bound.
function uniqueStringIds(values, allowed) {
  const out = [];
  const seen = new Set();
  for (const v of Array.isArray(values) ? values : []) {
    if (typeof v !== 'string') continue;
    if (allowed && !allowed.has(v)) continue;
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

// Rebuild one painting's puzzleState from untrusted save data with the same
// bounded shape freshPainting() creates for the catalog kind.
function sanitizePuzzleState(painting, src) {
  const base = initialPuzzleState(painting.kind);
  if (!src || typeof src !== 'object') return base;
  if (painting.kind === 'find') {
    const allowed = new Set((painting.find ?? []).map((t) => t.id));
    return { kind: 'find', found: uniqueStringIds(src.found, allowed).slice(0, painting.targets) };
  }
  if (painting.kind === 'sequence') {
    const allowed = new Set((painting.sequence ?? []).map((s) => s.id));
    const lit = uniqueStringIds(src.lit, allowed).slice(0, painting.targets);
    const step = Number.isInteger(src.step)
      ? Math.max(0, Math.min(painting.targets, src.step))
      : lit.length;
    return { kind: 'sequence', step, lit };
  }
  // Tiles ids are the grid-generated t0..t(N-1) vocabulary; the catalog
  // target count (6 for p3, 9 for p5) is the hard cap.
  const lockedTiles = uniqueStringIds(src.lockedTiles, null).slice(0, painting.targets);
  const placements = {};
  if (src.placements && typeof src.placements === 'object' && !Array.isArray(src.placements)) {
    for (const [key, pos] of Object.entries(src.placements)) {
      if (Object.keys(placements).length >= painting.targets) break;
      const col = Number(pos?.col);
      const row = Number(pos?.row);
      if (typeof key === 'string' && Number.isFinite(col) && Number.isFinite(row)) {
        placements[key] = { col, row };
      }
    }
  }
  return { kind: 'tiles', lockedTiles, placements };
}

// Any bad JSON, wrong schema or oversized payload yields a fresh state.
export function parseSave(raw, options = {}) {
  const fallback = createInitialState(options);
  if (typeof raw !== 'string' || raw.length > 200000) return fallback;
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    return fallback;
  }
  if (!v || typeof v !== 'object' || v.schemaVersion !== SCHEMA_VERSION) return fallback;

  const base = createInitialState({
    language: v.language === 'en-US' ? 'en-US' : 'zh-CN',
    settings: v.settings && typeof v.settings === 'object' ? v.settings : {},
    reducedMotion: options.reducedMotion,
    now: typeof v.updatedAt === 'string' ? v.updatedAt : undefined,
  });

  // Sanitise per-painting records against the known catalog.
  for (const p of PAINTINGS) {
    const src = v.paintings?.[p.id];
    if (!src || typeof src !== 'object') continue;
    const dst = base.paintings[p.id];
    if (['locked', 'available', 'inProgress', 'restored'].includes(src.status)) dst.status = src.status;
    if (Number.isInteger(src.hintsUsed) && src.hintsUsed >= 0) dst.hintsUsed = src.hintsUsed;
    if (Number.isInteger(src.wrongAttempts) && src.wrongAttempts >= 0) dst.wrongAttempts = src.wrongAttempts;
    if (Number.isInteger(src.bestStars) && src.bestStars >= 0) dst.bestStars = Math.min(3, src.bestStars);
    if (typeof src.bestDurationMs === 'number' && src.bestDurationMs >= 0) dst.bestDurationMs = src.bestDurationMs;
    if (typeof src.lastDurationMs === 'number' && src.lastDurationMs >= 0) dst.lastDurationMs = src.lastDurationMs;
    if (typeof src.restoredAt === 'string') dst.restoredAt = src.restoredAt;
    if (typeof src.certificateId === 'string') dst.certificateId = src.certificateId;
    dst.puzzleState = sanitizePuzzleState(p, src.puzzleState);
  }

  if (Array.isArray(v.certificates)) {
    base.certificates = v.certificates
      .filter(c => c && typeof c.id === 'string' && (c.id === 'cert.all' || PAINTINGS.some(p => `cert.${p.id}` === c.id)))
      .map(c => ({
        id: c.id,
        paintingId: PAINTINGS.some(p => p.id === c.paintingId) ? c.paintingId : null,
        stars: Number.isInteger(c.stars) ? Math.min(3, Math.max(1, c.stars)) : 1,
        durationMs: typeof c.durationMs === 'number' && c.durationMs >= 0 ? c.durationMs : 0,
        issuedAt: typeof c.issuedAt === 'string' ? c.issuedAt : new Date().toISOString(),
      }));
  }

  if (v.stats && typeof v.stats === 'object') {
    for (const key of ['totalPlayMs', 'sessions', 'totalHintsUsed', 'totalWrongAttempts']) {
      if (Number.isFinite(v.stats[key]) && v.stats[key] >= 0) base.stats[key] = Math.floor(v.stats[key]);
    }
    if (Number.isFinite(v.stats.gazeConfirmRatio)) base.stats.gazeConfirmRatio = Math.min(1, Math.max(0, v.stats.gazeConfirmRatio));
  }

  if (v.gallery && typeof v.gallery === 'object') {
    base.gallery.lastStation = PAINTINGS.some(p => p.id === v.gallery.lastStation) ? v.gallery.lastStation : null;
    base.gallery.mapViewed = v.gallery.mapViewed === true;
    base.gallery.archiveViewed = v.gallery.archiveViewed === true;
    base.gallery.allComplete = v.gallery.allComplete === true;
    if (typeof v.gallery.completedAt === 'string') base.gallery.completedAt = v.gallery.completedAt;
  }
  if (v.tutorial && typeof v.tutorial === 'object') {
    base.tutorial.intro60sDone = v.tutorial.intro60sDone === true;
    if (v.tutorial.guidedTargetsShown && typeof v.tutorial.guidedTargetsShown === 'object') {
      base.tutorial.guidedTargetsShown = v.tutorial.guidedTargetsShown;
    }
  }
  if (typeof v.createdAt === 'string') base.createdAt = v.createdAt;
  return base;
}

// Read through an adapter. Returns { state, corrupted, raw }. A corrupt payload
// is backed up under a timestamped key by the app-level adapter when possible.
export function loadGame(storage, options = {}) {
  let raw = null;
  try {
    raw = storage?.getItem?.(SAVE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw == null) return { state: createInitialState(options), corrupted: false, raw: null };
  const state = parseSave(raw, options);
  const corrupted = (() => {
    try {
      const v = JSON.parse(raw);
      return !v || typeof v !== 'object' || v.schemaVersion !== SCHEMA_VERSION;
    } catch {
      return true;
    }
  })();
  return { state, corrupted, raw };
}

export function persistGame(state, storage) {
  try {
    storage?.setItem?.(SAVE_KEY, serializeSave(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage) {
  try {
    storage?.removeItem?.(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}

// Browser localStorage adapter with safe access and corrupt-backup support.
export function createLocalStorageAdapter(win = globalThis) {
  const ls = win?.localStorage;
  return {
    available: Boolean(ls),
    getItem(key) {
      try { return ls.getItem(key); } catch { return null; }
    },
    setItem(key, value) {
      try { ls.setItem(key, value); return true; } catch { return false; }
    },
    removeItem(key) {
      try { ls.removeItem(key); } catch { /* ignore */ }
    },
    backupCorrupt(raw) {
      try {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        ls.setItem(`${SAVE_KEY}:corrupt-${stamp}`, raw);
        // Prune older corrupt backups so repeated bad saves cannot accumulate
        // unbounded localStorage keys; keep the three newest.
        const keys = [];
        for (let i = 0; i < ls.length; i++) {
          const k = ls.key(i);
          if (k && k.startsWith(`${SAVE_KEY}:corrupt-`)) keys.push(k);
        }
        keys.sort(); // ISO-like stamps sort chronologically
        for (const oldKey of keys.slice(0, Math.max(0, keys.length - 3))) {
          try { ls.removeItem(oldKey); } catch { /* ignore */ }
        }
      } catch { /* storage full / blocked: start fresh */ }
    },
  };
}
