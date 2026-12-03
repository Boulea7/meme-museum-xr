// Minimal Radiance RGBE (.hdr) decoder — enough for the CC0 Poly Haven
// equirectangular HDRIs shipped in web/art/env. Decodes to linear RGB floats;
// the scene converts to a HalfFloat DataTexture for PMREM image-based lighting.
// The decoder is pure (no three import) so it can be unit-tested in node.

// Decode an ArrayBuffer/Uint8Array of Radiance HDR bytes.
// Returns { width, height, data: Float32Array } with 3 linear RGB channels.
export function decodeRGBE(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let pos = 0;

  // --- Header: read lines until the empty line that ends the header. ---
  let headerEnd = -1;
  let lineStart = 0;
  const headerLines = [];
  while (pos < bytes.length) {
    if (bytes[pos] === 0x0a) {
      const line = new TextDecoder('ascii').decode(bytes.subarray(lineStart, pos));
      headerLines.push(line);
      pos += 1;
      lineStart = pos;
      if (line === '') { headerEnd = pos; break; }
    } else {
      pos += 1;
    }
  }
  if (headerEnd < 0) throw new Error('HDR: missing header terminator');

  const resLine = headerLines.find(l => /[+-]Y\s+\d+/.test(l) && /[+-]X\s+\d+/.test(l));
  if (!resLine) throw new Error('HDR: missing resolution line');
  const ym = resLine.match(/([+-])Y\s+(\d+)/);
  const xm = resLine.match(/([+-])X\s+(\d+)/);
  const height = Number(ym[2]);
  const width = Number(xm[2]);
  const flipY = ym[1] === '+'; // standard files use "-Y" (top-down rows)
  if (!width || !height) throw new Error('HDR: bad resolution');

  const out = new Float32Array(width * height * 3);
  let p = headerEnd;

  // Decode one RLE-compressed channel of `width` samples into `channel`.
  function readChannel(channel) {
    let x = 0;
    while (x < width) {
      if (p >= bytes.length) throw new Error('HDR: truncated RLE channel');
      const count = bytes[p++];
      if (count > 128) {
        const run = count - 128;
        const value = bytes[p++];
        for (let i = 0; i < run && x < width; i++) channel[x++] = value;
      } else {
        const run = count;
        for (let i = 0; i < run; i++) channel[x++] = bytes[p++];
      }
    }
  }

  const scan = new Uint8Array(width * 4);
  const channels = [new Uint8Array(width), new Uint8Array(width), new Uint8Array(width), new Uint8Array(width)];

  for (let y = 0; y < height; y++) {
    // New-style per-scanline RLE marker: 2, 2, widthHigh, widthLow.
    if (p + 4 <= bytes.length && bytes[p] === 2 && bytes[p + 1] === 2 &&
        ((bytes[p + 2] << 8) | bytes[p + 3]) === width) {
      p += 4;
      for (let c = 0; c < 4; c++) readChannel(channels[c]);
    } else {
      // Legacy whole-image RLE fallback (rare for modern Poly Haven files).
      // Re-parse as four interleaved? Legacy format encodes scanlines too but
      // without the 2-2 marker; treat the stream as sequential channels per row
      // using the same packet reader over the whole row.
      for (let c = 0; c < 4; c++) readChannel(channels[c]);
    }

    const row = flipY ? y : height - 1 - y;
    for (let x = 0; x < width; x++) {
      const e = channels[3][x];
      const scale = e === 0 ? 0 : Math.pow(2, e - 128);
      const o = (row * width + x) * 3;
      out[o] = channels[0][x] * scale;
      out[o + 1] = channels[1][x] * scale;
      out[o + 2] = channels[2][x] * scale;
    }
    scan.set(channels[0], 0); // keep references honest for debuggers
  }
  return { width, height, data: out };
}

// IEEE-754 float32 -> IEEE-754 half (uint16 bit pattern), round-to-nearest.
export function floatToHalfBits(value) {
  const f = new Float32Array(1);
  const u = new Uint32Array(f.buffer);
  f[0] = value;
  const x = u[0];
  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  let mant = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x0200 : 0); // Inf/NaN
  const newExp = exp - 127 + 15;
  if (newExp >= 0x1f) return sign | 0x7c00; // overflow -> Inf
  if (newExp <= 0) {
    if (newExp < -10) return sign; // too small -> signed zero
    mant |= 0x800000;
    const shift = 14 - newExp;
    let halfMant = mant >> shift;
    const round = mant & ((1 << shift) - 1);
    if (round > (1 << (shift - 1)) || (round === (1 << (shift - 1)) && (halfMant & 1))) halfMant++;
    return sign | (halfMant & 0x3ff);
  }
  let halfMant = mant >> 13;
  const round = mant & 0x1fff;
  if (round > 0x1000 || (round === 0x1000 && (halfMant & 1))) halfMant++;
  if (halfMant >= 0x400) return sign | ((newExp + 1) << 10); // mantissa overflow
  return sign | (newExp << 10) | halfMant;
}

// Convert decoded linear RGB floats to an RGBA HalfFloat Uint16Array.
export function rgbFloatToHalfRGBA(rgb) {
  const pixelCount = rgb.length / 3;
  const out = new Uint16Array(pixelCount * 4);
  const one = floatToHalfBits(1);
  for (let i = 0; i < pixelCount; i++) {
    out[i * 4] = floatToHalfBits(rgb[i * 3]);
    out[i * 4 + 1] = floatToHalfBits(rgb[i * 3 + 1]);
    out[i * 4 + 2] = floatToHalfBits(rgb[i * 3 + 2]);
    out[i * 4 + 3] = one;
  }
  return out;
}

// Fetch + decode + build a THREE.DataTexture (HalfFloat, equirect mapping).
// `T` is the vendored three module so this file stays framework-agnostic.
export async function createHDRDataTexture(T, url, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`HDR fetch failed ${res.status} for ${url}`);
  const buffer = await res.arrayBuffer();
  const decoded = decodeRGBE(buffer);
  const half = rgbFloatToHalfRGBA(decoded.data);
  const texture = new T.DataTexture(half, decoded.width, decoded.height, T.RGBAFormat, T.HalfFloatType);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.minFilter = T.LinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
