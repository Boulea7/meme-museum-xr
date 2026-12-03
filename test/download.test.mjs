// Tests for the host-aware download seam (web/download.mjs): UTF-8 base64
// encoding and the Android-host data-URL protocol with the
// __mmDownloadResult callback correlation. The browser Blob path is the
// unchanged anchor flow and is exercised indirectly by the DOM smoke suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeUtf8Base64, saveFile } from '../web/download.mjs';

test('encodeUtf8Base64 round-trips multibyte text', () => {
  const text = '抽象名画馆 · 黄团修复师 ✅';
  const b64 = encodeUtf8Base64(text);
  assert.equal(Buffer.from(b64, 'base64').toString('utf8'), text);
});

test('host saveFile sends a metadata data URL and resolves only after the host callback', async () => {
  const anchors = [];
  const originalDocument = globalThis.document;
  const originalHost = globalThis.MemeMuseumHost;

  globalThis.document = {
    createElement(tag) {
      return {
        tag,
        href: '',
        download: '',
        rel: '',
        clicked: false,
        click() {
          this.clicked = true;
          anchors.push(this);
        },
        remove() {},
      };
    },
    body: { appendChild() {} },
  };
  // Full bridge contract so getMemeMuseumHost() accepts the fake host.
  globalThis.MemeMuseumHost = {
    getLocale: () => 'zh-CN',
    saveGet: () => null,
    savePut: () => true,
    vibrate() {},
  };

  try {
    const pending = saveFile({
      filename: 'meme-museum-save.json',
      mime: 'application/json',
      text: '{"schemaVersion":1,"language":"zh-CN"}',
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(anchors.length, 1, 'one anchor download dispatched');
    const href = anchors[0].href;
    assert.ok(href.startsWith('data:application/json;'), 'data URL with JSON mime');
    assert.match(href, /filename=meme-museum-save\.json/);
    const tokenMatch = href.match(/mmtoken=([^;]+);base64,(.+)$/);
    assert.ok(tokenMatch, 'token and base64 payload present');
    const token = decodeURIComponent(tokenMatch[1]);
    const decoded = Buffer.from(tokenMatch[2], 'base64').toString('utf8');
    assert.equal(decoded, '{"schemaVersion":1,"language":"zh-CN"}');
    assert.equal(anchors[0].download, 'meme-museum-save.json');

    // The promise must not resolve before the Kotlin write confirmation.
    let resolved = false;
    pending.then(() => { resolved = true; });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(resolved, false, 'awaits host result');

    globalThis.__mmDownloadResult({ token, ok: true, name: 'meme-museum-save.json' });
    const result = await pending;
    assert.equal(result.via, 'host');
    assert.equal(result.token, token);
  } finally {
    globalThis.document = originalDocument;
    if (originalHost === undefined) delete globalThis.MemeMuseumHost;
    else globalThis.MemeMuseumHost = originalHost;
  }
});

test('host saveFile rejects when the host reports a write failure', async () => {
  const anchors = [];
  const originalDocument = globalThis.document;
  const originalHost = globalThis.MemeMuseumHost;
  globalThis.document = {
    createElement() {
      return {
        href: '', download: '', click() { anchors.push(this); }, remove() {},
      };
    },
    body: { appendChild() {} },
  };
  globalThis.MemeMuseumHost = {
    getLocale: () => 'en-US', saveGet: () => null, savePut: () => true, vibrate() {},
  };

  try {
    const pending = saveFile({ filename: 'share.png', mime: 'image/png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const token = decodeURIComponent(anchors[0].href.match(/mmtoken=([^;]+);base64/)[1]);
    globalThis.__mmDownloadResult({ token, ok: false, error: 'MediaStore insert failed' });
    await assert.rejects(pending, /MediaStore insert failed/);
  } finally {
    globalThis.document = originalDocument;
    if (originalHost === undefined) delete globalThis.MemeMuseumHost;
    else globalThis.MemeMuseumHost = originalHost;
  }
});
