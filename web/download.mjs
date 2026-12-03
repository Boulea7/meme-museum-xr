// download.mjs — host-aware file download seam for export / share-card save.
//
// In a plain browser the game uses the classic Blob + object-URL anchor
// download (the path the node tests exercise). Inside the Android WebView the
// host registers a DownloadListener (HostDownloadListener.kt). A `blob:` URL
// is renderer-internal and cannot be read from Kotlin, so the host path encodes
// the file as a `data:` URL carrying the bytes plus `filename` and `mmtoken`
// header parameters. Kotlin writes the bytes to MediaStore.Downloads and calls
// back `window.__mmDownloadResult({token, ok, name, error})`; the promise here
// resolves only after that real write confirmation, so the UI never shows a
// false "saved" message.
import { getMemeMuseumHost } from './host.mjs';

let sequence = 0;
const pending = new Map();

/**
 * Install the single result sink on the global. The Kotlin side evaluates
 * `window.__mmDownloadResult(<json object>)` after each download.
 */
export function installDownloadResultSink(global = globalThis) {
  if (global.__mmDownloadResultInstalled) return;
  global.__mmDownloadResultInstalled = true;
  global.__mmDownloadResult = (payload) => {
    let message = payload;
    if (typeof message === 'string') {
      try {
        message = JSON.parse(message);
      } catch {
        return;
      }
    }
    const token = message?.token;
    const entry = token != null ? pending.get(token) : null;
    if (!entry) return;
    pending.delete(token);
    if (message.ok) entry.resolve(message);
    else entry.reject(new Error(message.error || 'host download failed'));
  };
}

installDownloadResultSink();

/** UTF-8 safe base64 encoding (chunked to avoid call-stack limits). */
export function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(String(text));
  return bytesToBase64(bytes);
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function dataUrlWithMeta({ mime, filename, token, base64 }) {
  const meta = `filename=${encodeURIComponent(filename)};mmtoken=${encodeURIComponent(token)}`;
  return `data:${mime};${meta};base64,${base64}`;
}

function clickAnchor(href, filename) {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** Browser path: Blob object URL with delayed revocation. */
export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  clickAnchor(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function base64FromDataUrl(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  if (/;base64$/i.test(header)) return payload;
  // Non-base64 data URL (percent-encoded text): re-encode as base64.
  return encodeUtf8Base64(decodeURIComponent(payload));
}

/**
 * Save a file. Callers provide exactly one of `text`, `blob` or `dataUrl`.
 *
 * - With the Android host bridge: routes a metadata-bearing data URL through
 *   the host DownloadListener and awaits the MediaStore write result.
 * - Without a host (browser / node): dispatches the standard Blob/data download
 *   and resolves immediately (the browser owns the actual save).
 *
 * @returns {Promise<{via: 'host'|'browser', token?: string}>}
 */
export async function saveFile(
  { filename, mime = 'application/octet-stream', text = null, blob = null, dataUrl = null } = {},
  { global = globalThis, timeoutMs = 20000 } = {},
) {
  if (!filename) throw new Error('saveFile: filename required');
  const host = getMemeMuseumHost(global);

  if (!host) {
    if (blob) {
      downloadBlob(filename, blob);
    } else if (text != null) {
      downloadBlob(filename, new Blob([text], { type: mime }));
    } else if (dataUrl) {
      clickAnchor(dataUrl, filename);
    } else {
      throw new Error('saveFile: nothing to save');
    }
    return { via: 'browser' };
  }

  let base64;
  if (dataUrl) {
    base64 = base64FromDataUrl(dataUrl);
  } else if (text != null) {
    base64 = encodeUtf8Base64(text);
  } else if (blob) {
    base64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
  } else {
    throw new Error('saveFile: nothing to save');
  }

  const token = `mmdl-${Date.now().toString(36)}-${++sequence}`;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pending.delete(token)) reject(new Error('host download timed out'));
    }, timeoutMs);
    pending.set(token, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    clickAnchor(dataUrlWithMeta({ mime, filename, token, base64 }), filename);
  });
  return { via: 'host', token };
}
