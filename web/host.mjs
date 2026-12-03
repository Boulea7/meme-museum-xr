// Android Vibe Lab host bridge seam (globalThis.MemeMuseumHost).
//
// The Android host injects a minimal, safe object via
// WebView.addJavascriptInterface(bridge, 'MemeMuseumHost') with exactly four
// methods: getLocale(), saveGet(key), savePut(key, json), vibrate(ms).
// This module feature-detects that contract and adapts it to the same storage
// interface the game core already uses ({getItem, setItem, removeItem}), so
// app.mjs can choose host persistence when available and transparently fall
// back to localStorage in a browser / node test.
//
// There is intentionally no openXR wrapper: the host does not expose an XR
// seam yet and the XR entry stays hidden unless a real openXR function exists.

export const HOST_GLOBAL_NAME = 'MemeMuseumHost';

// Must match BridgePolicy.KEY_PREFIX in the Android bridge.
export const HOST_KEY_PREFIX = 'meme-museum:';
export const HOST_MAX_PAYLOAD_BYTES = 256 * 1024;
export const HOST_MAX_VIBRATE_MS = 100;

const REQUIRED_METHODS = ['getLocale', 'saveGet', 'savePut', 'vibrate'];

/**
 * Return the host bridge when the injected object implements the full minimal
 * contract, otherwise null. A partial/older bridge is treated as absent so the
 * game safely falls back to localStorage.
 */
export function getMemeMuseumHost(global = globalThis) {
  const host = global?.[HOST_GLOBAL_NAME];
  if (!host || typeof host !== 'object') return null;
  const ok = REQUIRED_METHODS.every((name) => typeof host[name] === 'function');
  return ok ? host : null;
}

/**
 * Map an Android locale tag to one of the two shipped locales. The web default
 * is Simplified Chinese; any zh* tag resolves to zh-CN, en* to en-US, and
 * unknown/empty values return null so callers keep their existing precedence
 * (?lang= > stored choice > browser/host suggestion > default).
 */
export function normalizeHostLocale(tag) {
  if (typeof tag !== 'string') return null;
  const value = tag.trim().toLowerCase();
  if (!value) return null;
  if (value.startsWith('zh')) return 'zh-CN';
  if (value.startsWith('en')) return 'en-US';
  return null;
}

/**
 * Storage adapter backed by the host bridge. Keys are the game's existing
 * `meme-museum:*` keys (the Android side enforces the prefix and a 256 KiB
 * payload cap). The bridge has no delete method: removeItem sends an empty
 * payload, which the Android store interprets as deletion.
 */
export function createHostStorageAdapter(host) {
  return {
    available: true,

    getItem(key) {
      try {
        const raw = host.saveGet(key);
        return typeof raw === 'string' ? raw : null;
      } catch {
        return null;
      }
    },

    setItem(key, value) {
      try {
        host.savePut(key, String(value));
        return true;
      } catch {
        return false;
      }
    },

    removeItem(key) {
      try {
        host.savePut(key, '');
      } catch {
        // Best effort; the save will simply remain.
      }
    },

    /**
     * Corrupt-save diagnostic backup. The bridge exposes no key enumeration
     * (unlike localStorage), so keep the newest corrupt payload under one
     * fixed diagnostic key instead of the three-key prune loop.
     */
    backupCorrupt(raw) {
      try {
        host.savePut(`${HOST_KEY_PREFIX}corrupt-backup`, String(raw));
      } catch {
        // Storage full / bridge rejected: start fresh.
      }
    },
  };
}

/**
 * Route a haptic cue through the host, clamping to the bridge's 100 ms cap.
 * Returns true when the bridge accepted the call.
 */
export function hostVibrate(host, ms) {
  if (!host || typeof host.vibrate !== 'function') return false;
  const numeric = Number(ms);
  const clamped = Number.isFinite(numeric)
    ? Math.max(0, Math.min(HOST_MAX_VIBRATE_MS, Math.round(numeric)))
    : 0;
  try {
    host.vibrate(clamped);
    return true;
  } catch {
    return false;
  }
}
