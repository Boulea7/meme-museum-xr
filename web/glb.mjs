// Minimal self-contained glTF 2.0 / GLB loader for the packed CC0 props in
// web/art/models. Supports the subset those files use: embedded BIN + JPEG/PNG
// images, PBR metallic-roughness maps (baseColor/normal/roughness), alpha mask,
// double-sided materials, TRS nodes and interleaved accessors. No external
// loader dependency — it builds geometry with the vendored three core.
import * as T from './vendor/three.module.min.js';

const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function parseGLB(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('GLB: bad magic');
  const version = view.getUint32(4, true);
  if (version !== 2) throw new Error(`GLB: unsupported version ${version}`);
  let offset = 12;
  let json = null;
  let bin = null;
  while (offset < buffer.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    offset += 8;
    const chunk = buffer.slice(offset, offset + chunkLength);
    if (chunkType === 0x4e4f534a) { // 'JSON'
      json = JSON.parse(new TextDecoder().decode(new Uint8Array(chunk)).replace(/\0+$/, '').trim());
    } else if (chunkType === 0x004e4942) { // 'BIN\0'
      bin = chunk;
    }
    offset += chunkLength;
  }
  if (!json || !bin) throw new Error('GLB: missing JSON/BIN chunk');
  return { json, bin };
}

function readAccessor(json, bin, accessorIndex) {
  const acc = json.accessors[accessorIndex];
  const bv = json.bufferViews[acc.bufferView];
  const comps = TYPE_COMPONENTS[acc.type];
  const compBytes = COMPONENT_BYTES[acc.componentType];
  const stride = bv.byteStride ?? comps * compBytes;
  const count = acc.count;
  const outLength = count * comps;
  let Typed;
  switch (acc.componentType) {
    case 5120: Typed = Int8Array; break;
    case 5121: Typed = Uint8Array; break;
    case 5122: Typed = Int16Array; break;
    case 5123: Typed = Uint16Array; break;
    case 5125: Typed = Uint32Array; break;
    case 5126: Typed = Float32Array; break;
    default: throw new Error(`GLB: unsupported componentType ${acc.componentType}`);
  }
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Typed(outLength);
  if (stride === comps * compBytes) {
    // Tight packing: one view over the BIN slice.
    const slice = new Typed(bin, base, outLength);
    out.set(slice);
  } else {
    // Interleaved: de-interleave into a compact attribute array.
    for (let i = 0; i < count; i++) {
      const row = new Typed(bin, base + i * stride, comps);
      out.set(row, i * comps);
    }
  }
  return out;
}

function blobURLForImage(json, bin, imageIndex) {
  const img = json.images[imageIndex];
  if (img.uri) return img.uri; // data: or external (not used by packed assets)
  const bv = json.bufferViews[img.bufferView];
  const bytes = new Uint8Array(bin, bv.byteOffset ?? 0, bv.byteLength);
  const blob = new Blob([bytes], { type: img.mimeType || 'image/jpeg' });
  return URL.createObjectURL(blob);
}

export async function loadGLB(url, TLib = T) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GLB fetch failed ${res.status}: ${url}`);
  const buffer = await res.arrayBuffer();
  const { json, bin } = parseGLB(buffer);
  const TextureLoader = new TLib.TextureLoader();
  const objectURLs = [];

  const textureFor = (textureIndex, colorSpace) => {
    if (textureIndex == null) return null;
    const texDef = json.textures[textureIndex];
    const url2 = blobURLForImage(json, bin, texDef.source);
    if (url2.startsWith('blob:')) objectURLs.push(url2);
    const tex = TextureLoader.load(url2);
    if (colorSpace) tex.colorSpace = TLib.SRGBColorSpace;
    tex.anisotropy = 4;
    // KHR_texture_transform with only texCoord (no scale/offset) needs nothing.
    const transform = texDef.extensions?.KHR_texture_transform;
    if (transform?.scale) tex.repeat.set(transform.scale[0], transform.scale[1]);
    if (transform?.offset) tex.offset.set(transform.offset[0], transform.offset[1]);
    return tex;
  };

  const materials = (json.materials ?? []).map((m) => {
    const pbr = m.pbrMetallicRoughness ?? {};
    const mat = new TLib.MeshStandardMaterial({
      name: m.name ?? '',
      color: new TLib.Color(...(pbr.baseColorFactor ? pbr.baseColorFactor.slice(0, 3) : [1, 1, 1])),
      metalness: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
      side: m.doubleSided ? TLib.DoubleSide : TLib.FrontSide,
    });
    if (pbr.baseColorTexture) mat.map = textureFor(pbr.baseColorTexture.index, true);
    if (pbr.metallicRoughnessTexture) {
      const mr = textureFor(pbr.metallicRoughnessTexture.index, false);
      mat.roughnessMap = mr;
      mat.metalnessMap = mr; // glTF packs roughness in G and metalness in B
    }
    if (m.normalTexture) {
      mat.normalMap = textureFor(m.normalTexture.index, false);
      mat.normalScale = new TLib.Vector2(m.normalTexture.scale ?? 1, m.normalTexture.scale ?? 1);
    }
    if (m.occlusionTexture) mat.aoMap = textureFor(m.occlusionTexture.index, false);
    if (m.alphaMode === 'MASK') {
      mat.alphaTest = m.alphaCutoff ?? 0.5;
      mat.transparent = false;
    } else if (m.alphaMode === 'BLEND') {
      mat.transparent = true;
    }
    return mat;
  });

  const buildMesh = (meshDef) => {
    const group = new TLib.Group();
    for (const prim of meshDef.primitives ?? []) {
      const geometry = new TLib.BufferGeometry();
      for (const [semantic, accIdx] of Object.entries(prim.attributes ?? {})) {
        const arr = readAccessor(json, bin, accIdx);
        const comps = TYPE_COMPONENTS[json.accessors[accIdx].type];
        geometry.setAttribute(semantic === 'TEXCOORD_0' ? 'uv' : semantic.toLowerCase(),
          new TLib.BufferAttribute(arr, comps));
      }
      if (prim.indices != null) {
        const idx = readAccessor(json, bin, prim.indices);
        geometry.setIndex(new TLib.BufferAttribute(idx, 1));
      }
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
      const material = materials[prim.material ?? 0] ?? new TLib.MeshStandardMaterial({ color: 0xffffff });
      const mesh = new TLib.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  };

  const nodes = (json.nodes ?? []).map((nodeDef) => {
    const g = new TLib.Group();
    g.name = nodeDef.name ?? '';
    if (nodeDef.matrix) {
      g.matrix.fromArray(nodeDef.matrix);
      g.matrixAutoUpdate = false;
    } else {
      if (nodeDef.translation) g.position.fromArray(nodeDef.translation);
      if (nodeDef.rotation) g.quaternion.fromArray(nodeDef.rotation);
      if (nodeDef.scale) g.scale.fromArray(nodeDef.scale);
    }
    if (nodeDef.mesh != null) g.add(buildMesh(json.meshes[nodeDef.mesh]));
    return g;
  });
  // Wire node hierarchy after all node groups exist.
  (json.nodes ?? []).forEach((nodeDef, i) => {
    for (const child of nodeDef.children ?? []) nodes[i].add(nodes[child]);
  });

  const root = new TLib.Group();
  root.name = 'glb-root';
  const sceneDef = json.scenes?.[json.scene ?? 0];
  for (const nodeIdx of sceneDef?.nodes ?? []) root.add(nodes[nodeIdx]);
  root.userData.objectURLs = objectURLs;
  return root;
}
