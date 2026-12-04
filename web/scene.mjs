// Meme Museum 3D gallery core (task: web game core).
// Circular warm-white gallery (GDD §9.2): PBR terrazzo floor + stucco walls
// from web/art/env, CC0 HDRI IBL via a self-contained RGBE decoder + PMREM,
// ACES tone mapping / sRGB output, six procedural beveled frames with the PD
// paintings, per-station warm spot rigs (only the active station casts a small
// 1024 shadow map), CC0 GLB props, the original 黄团 blob and subtle dust.
// Desktop: seated centre camera, drag-to-look, click station -> eased glide
// (<600ms); reduced motion cuts instantly. WebXR controller rays share the
// same station hit volumes (immersive layer completed in a later milestone).
import * as T from './vendor/three.module.min.js';
import { PAINTINGS, stationPosition, stationViewPose } from './catalog.mjs';
import { GALLERY, PALETTE, PUZZLE } from './config.mjs';
import { createHDRDataTexture } from './hdri.mjs';
import { loadGLB } from './glb.mjs';
import { createMascotRig } from './mascot.mjs';
import { createVandalCanvas, paintVandal, loadPaintingImage } from './vandal.mjs';

const TAU = Math.PI * 2;
const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

// Soft vertical warm band texture for the restore light sweep.
function makeSweepTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, 'rgba(255,240,205,0)');
  g.addColorStop(0.42, 'rgba(255,244,214,0.35)');
  g.addColorStop(0.5, 'rgba(255,252,240,0.95)');
  g.addColorStop(0.58, 'rgba(255,244,214,0.35)');
  g.addColorStop(1, 'rgba(255,240,205,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

// Inject a subtle time-driven UV ripple into a standard material's map sample
// (GDD §4 "parallax/ripple shader" for the few-seconds alive cinematic).
function attachRippleShader(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRippleTime = uniforms.uRippleTime;
    shader.uniforms.uRippleAmp = uniforms.uRippleAmp;
    shader.vertexShader = `uniform float uRippleTime;\nuniform float uRippleAmp;\n${shader.vertexShader}`.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
       #ifdef USE_MAP
         vMapUv.x += sin(vMapUv.y * 17.0 + uRippleTime * 1.7) * 0.0022 * uRippleAmp;
         vMapUv.y += sin(vMapUv.x * 13.0 + uRippleTime * 1.25) * 0.0018 * uRippleAmp;
       #endif`,
    );
  };
}

function roundedRectShape(w, h, r) {
  const s = new T.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function softShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(74,58,32,0.34)');
  g.addColorStop(0.6, 'rgba(74,58,32,0.12)');
  g.addColorStop(1, 'rgba(74,58,32,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(c);
  return tex;
}

function dustSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,246,224,0.9)');
  g.addColorStop(0.4, 'rgba(255,246,224,0.35)');
  g.addColorStop(1, 'rgba(255,246,224,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

// Canvas nameplate: white glass card with bilingual title/author.
// Texture is 1024x256 (4:1, matching the 1.08x0.27 m plane) so the caption
// line keeps the GDD §9.6 14sp minimum-density intent at store capture scale;
// the subtitle uses a deep ink #4A443C (the old PALETTE.muted #6B6256 was too
// light at the small secondary line).
function makeNameplate(p, t) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  const redraw = () => {
    ctx.clearRect(0, 0, 1024, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.98)';
    ctx.beginPath();
    ctx.roundRect(10, 16, 1004, 224, 40);
    ctx.fill();
    ctx.strokeStyle = 'rgba(46,42,36,0.10)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '600 64px "Noto Serif SC","Songti SC",Georgia,serif';
    ctx.fillText(t(p.titleKey), 512, 104, 900);
    ctx.fillStyle = '#4A443C';
    ctx.font = '400 38px "PingFang SC","Noto Sans SC",system-ui,sans-serif';
    ctx.fillText(t(p.authorKey), 512, 182, 900);
    texture.needsUpdate = true;
  };
  redraw();
  return { texture, redraw };
}

// Wall medallion with the original blob face (default centre view).
function makeMedallionTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  x.clearRect(0, 0, 512, 512);
  // gold ring
  x.strokeStyle = PALETTE.gold;
  x.lineWidth = 18;
  x.beginPath(); x.arc(256, 256, 214, 0, TAU); x.stroke();
  // blob body
  x.fillStyle = PALETTE.blob;
  x.beginPath(); x.ellipse(256, 286, 150, 132, 0, 0, TAU); x.fill();
  // tuft
  x.strokeStyle = PALETTE.blobDark;
  x.lineWidth = 26; x.lineCap = 'round';
  x.beginPath(); x.moveTo(268, 160); x.quadraticCurveTo(300, 96, 352, 118); x.stroke();
  // eyes
  x.fillStyle = PALETTE.ink;
  for (const ex of [206, 306]) {
    x.beginPath(); x.arc(ex, 268, 20, 0, TAU); x.fill();
    x.fillStyle = '#fff';
    x.beginPath(); x.arc(ex + 7, 260, 6, 0, TAU); x.fill();
    x.fillStyle = PALETTE.ink;
  }
  // smile + blush
  x.strokeStyle = PALETTE.blobLine;
  x.lineWidth = 10;
  x.beginPath(); x.arc(256, 296, 44, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
  x.fillStyle = 'rgba(255,158,138,0.4)';
  for (const bx of [168, 344]) { x.beginPath(); x.arc(bx, 300, 22, 0, TAU); x.fill(); }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function createMuseumScene({
  canvas,
  t,
  getLocale = () => 'zh-CN',
  onFrame,
  onXRStation,
  onSession,
  hasFocus = () => true,
  onContextLost,
  onContextRestored,
} = {}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFramebufferScaleFactor(0.92);

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new T.Scene();
  scene.background = new T.Color(PALETTE.wall);
  const rig = new T.Group();
  scene.add(rig);
  const camera = new T.PerspectiveCamera(46, 1, 0.07, 80);
  rig.add(camera);

  let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  // --- Lighting rig: global soft GI approximation -------------------------
  scene.add(new T.HemisphereLight('#FFF4E0', '#C9B89E', 0.55));
  scene.add(new T.AmbientLight('#FFF6E8', 0.16));
  const ceilingA = new T.PointLight('#FFF6E8', 6, 12, 2);
  ceilingA.position.set(-2.6, 3.9, 1.2);
  scene.add(ceilingA);
  const ceilingB = new T.PointLight('#FFF6E8', 6, 12, 2);
  ceilingB.position.set(2.6, 3.9, -1.6);
  scene.add(ceilingB);

  // --- Image-based lighting from the CC0 HDRI (with procedural fallback) --
  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  (async () => {
    try {
      const tex = await createHDRDataTexture(T, './art/env/hdri-white-studio-06-1k.hdr');
      const env = pmrem.fromEquirectangular(tex);
      scene.environment = env.texture;
      tex.dispose();
    } catch {
      const envScene = new T.Scene();
      envScene.background = new T.Color('#F6F1E7');
      const box = new T.Mesh(new T.BoxGeometry(20, 12, 20),
        new T.MeshBasicMaterial({ color: '#F8F4EC', side: T.BackSide }));
      envScene.add(box);
      for (const [x, y, z, c, s] of [
        [0, 5.5, 0, '#FFFFFF', 6], [-6, 2, 0, '#FFF1DC', 4], [6, 2, 0, '#FFFFFF', 4],
        [0, 2, -6, '#FFE9C8', 4], [0, 2, 6, '#FFFFFF', 4],
      ]) {
        const panel = new T.Mesh(new T.PlaneGeometry(s, s), new T.MeshBasicMaterial({ color: c }));
        panel.position.set(x, y, z);
        panel.lookAt(0, 1.5, 0);
        envScene.add(panel);
      }
      const rt = pmrem.fromScene(envScene, 0.04);
      scene.environment = rt.texture;
    }
  })();

  // --- PBR textures --------------------------------------------------------
  const texLoader = new T.TextureLoader();
  function pbrTexture(url, { srgb = false, repeatX = 1, repeatY = 1 } = {}) {
    const tex = texLoader.load(url);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAniso;
    if (srgb) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  const floorMap = pbrTexture('./art/env/floor-terrazzo-warm_color.jpg', { srgb: true, repeatX: 3, repeatY: 3 });
  const floorNormal = pbrTexture('./art/env/floor-terrazzo-warm_normal.jpg', { repeatX: 3, repeatY: 3 });
  const floorRough = pbrTexture('./art/env/floor-terrazzo-warm_rough.jpg', { repeatX: 3, repeatY: 3 });
  const floor = new T.Mesh(
    new T.CircleGeometry(GALLERY.floorRadius, 80),
    new T.MeshStandardMaterial({
      map: floorMap, normalMap: floorNormal, normalScale: new T.Vector2(0.35, 0.35),
      roughnessMap: floorRough, roughness: 1, metalness: 0.02, envMapIntensity: 0.5,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMap = pbrTexture('./art/env/wall-stucco-warm-white_color.jpg', { srgb: true, repeatX: 6, repeatY: 2 });
  const wallNormal = pbrTexture('./art/env/wall-stucco-warm-white_normal.jpg', { repeatX: 6, repeatY: 2 });
  const wallRough = pbrTexture('./art/env/wall-stucco-warm-white_rough.jpg', { repeatX: 6, repeatY: 2 });
  const wall = new T.Mesh(
    new T.CylinderGeometry(GALLERY.wallRadius, GALLERY.wallRadius, GALLERY.wallHeight, 80, 1, true),
    new T.MeshStandardMaterial({
      map: wallMap, normalMap: wallNormal, normalScale: new T.Vector2(0.25, 0.25),
      roughnessMap: wallRough, roughness: 0.95, metalness: 0, side: T.BackSide, envMapIntensity: 0.3,
    }),
  );
  wall.position.y = GALLERY.wallHeight / 2;
  wall.receiveShadow = true;
  scene.add(wall);

  // Ceiling + warm cove ring.
  const ceiling = new T.Mesh(new T.CircleGeometry(GALLERY.floorRadius, 80),
    new T.MeshStandardMaterial({ color: PALETTE.paper, roughness: 0.96, side: T.DoubleSide, envMapIntensity: 0.2 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = GALLERY.wallHeight;
  scene.add(ceiling);
  const cove = new T.Mesh(new T.TorusGeometry(5.55, 0.045, 10, 96),
    new T.MeshBasicMaterial({ color: '#FFF2D2' }));
  cove.rotation.x = Math.PI / 2;
  cove.position.y = GALLERY.wallHeight - 0.08;
  scene.add(cove);

  // Light oak baseboard ring.
  const baseboard = new T.Mesh(
    new T.CylinderGeometry(5.97, 5.97, 0.16, 80, 1, true),
    new T.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.55, metalness: 0.05, side: T.DoubleSide, envMapIntensity: 0.6 }),
  );
  baseboard.position.y = 0.08;
  scene.add(baseboard);

  const contactShadowTex = softShadowTexture();
  function contactShadow(radius, x, z, opacity = 1) {
    const m = new T.Mesh(new T.PlaneGeometry(radius * 2, radius * 2),
      new T.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, z);
    scene.add(m);
    return m;
  }

  // --- Entrance portal (theta = 90deg, between p3 and p4) ------------------
  const entrance = new T.Group();
  const ea = Math.PI / 2;
  const ep = stationPosition({ angleDeg: 90 }, GALLERY.stationRadius);
  entrance.position.set(ep.x, 0, ep.z);
  entrance.rotation.y = -ea - Math.PI / 2;
  const archMat = new T.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.5, metalness: 0.08, envMapIntensity: 0.7 });
  for (const sx of [-1, 1]) {
    const pillar = new T.Mesh(new T.BoxGeometry(0.22, 2.3, 0.24), archMat);
    pillar.position.set(sx * 1.12, 1.15, 0);
    pillar.castShadow = true;
    entrance.add(pillar);
  }
  const arch = new T.Mesh(new T.TorusGeometry(1.12, 0.11, 12, 40, Math.PI), archMat);
  arch.position.y = 2.3;
  arch.castShadow = true;
  entrance.add(arch);
  const doorGlow = new T.Mesh(new T.PlaneGeometry(2.0, 2.7),
    new T.MeshBasicMaterial({ color: '#FFE7C2' }));
  doorGlow.position.set(0, 1.35, -0.02);
  entrance.add(doorGlow);
  const entranceLight = new T.PointLight('#FFD9A0', 10, 7, 2);
  entranceLight.position.set(0, 2.2, 0.6);
  entrance.add(entranceLight);
  scene.add(entrance);

  // --- Front wall medallion with the blob face (theta = -90deg) -----------
  const medallion = new T.Group();
  const mp = stationPosition({ angleDeg: -90 }, GALLERY.stationRadius);
  medallion.position.set(mp.x, 0, mp.z);
  const medDisc = new T.Mesh(new T.CylinderGeometry(0.72, 0.72, 0.06, 48),
    new T.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.6, roughness: 0.32, envMapIntensity: 1.1 }));
  medDisc.rotation.x = Math.PI / 2;
  medDisc.position.y = 2.35;
  medallion.add(medDisc);
  const medFace = new T.Mesh(new T.CircleGeometry(0.66, 48),
    new T.MeshBasicMaterial({ map: makeMedallionTexture(), transparent: true }));
  medFace.position.set(0, 2.35, 0.04);
  medallion.add(medFace);
  scene.add(medallion);

  // --- Central circular oak bench (GDD §9.2, diameter ~2.2m) --------------
  const bench = new T.Group();
  const seat = new T.Mesh(new T.TorusGeometry(1.02, 0.15, 16, 72),
    new T.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.48, metalness: 0.06, envMapIntensity: 0.7 }));
  seat.rotation.x = Math.PI / 2;
  seat.position.y = 0.46;
  seat.castShadow = true;
  seat.receiveShadow = true;
  bench.add(seat);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const leg = new T.Mesh(new T.CylinderGeometry(0.05, 0.06, 0.42, 12),
      new T.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.6 }));
    leg.position.set(Math.cos(a) * 0.86, 0.21, Math.sin(a) * 0.86);
    leg.castShadow = true;
    bench.add(leg);
  }
  scene.add(bench);
  contactShadow(1.35, 0, 0, 0.8);

  // --- The original 黄团 mascot rig (bench home + frame peek anchors) -----
  const mascot = createMascotRig({ reducedMotion });
  scene.add(mascot.group);
  contactShadow(0.32, 0.55, 0.55, 0.7);

  // --- CC0 props (GLB, loaded async; failures never break the gallery) ----
  function placeModel(model, { angleDeg, radius = 5.2, targetHeight = 1, rotY = 0, shadowRadius = 0.5 }) {
    const wrap = new T.Group();
    const box = new T.Box3().setFromObject(model);
    const h = Math.max(0.001, box.max.y - box.min.y);
    model.scale.setScalar(targetHeight / h);
    model.position.y -= box.min.y * (targetHeight / h);
    wrap.add(model);
    const p = stationPosition({ angleDeg }, radius);
    wrap.position.set(p.x, 0, p.z);
    wrap.rotation.y = -((angleDeg * Math.PI) / 180) - Math.PI / 2 + rotY;
    scene.add(wrap);
    contactShadow(shadowRadius, p.x, p.z, 0.8);
    return wrap;
  }
  (async () => {
    try {
      const plant = await loadGLB('./art/models/plant-potted-02.glb');
      placeModel(plant, { angleDeg: -75, radius: 5.05, targetHeight: 1.15, shadowRadius: 0.55 });
      const plant2 = plant.clone(true);
      placeModel(plant2, { angleDeg: -105, radius: 5.05, targetHeight: 1.15, shadowRadius: 0.55 });
    } catch { /* props are optional */ }
    try {
      const shrub = await loadGLB('./art/models/plant-planter-kenney.glb');
      placeModel(shrub, { angleDeg: 78, radius: 5.15, targetHeight: 0.75, shadowRadius: 0.4 });
      const shrub2 = shrub.clone(true);
      placeModel(shrub2, { angleDeg: 102, radius: 5.15, targetHeight: 0.75, shadowRadius: 0.4 });
    } catch { /* props are optional */ }
    try {
      const bust = await loadGLB('./art/models/bust-marble.glb');
      const pedestal = new T.Mesh(new T.CylinderGeometry(0.26, 0.34, 0.92, 28),
        new T.MeshStandardMaterial({ color: '#EFE9DC', roughness: 0.7, envMapIntensity: 0.4 }));
      pedestal.position.set(0, 0.46, 4.35);
      pedestal.castShadow = true;
      scene.add(pedestal);
      bust.position.set(0, 0.92, 4.35);
      bust.scale.setScalar(0.9);
      scene.add(bust);
      contactShadow(0.5, 0, 4.35, 0.8);
    } catch { /* props are optional */ }
    try {
      const woodenBench = await loadGLB('./art/models/bench-painted-wooden.glb');
      placeModel(woodenBench, { angleDeg: 30, radius: 5.35, targetHeight: 0.9, rotY: Math.PI / 2, shadowRadius: 1.1 });
    } catch { /* props are optional */ }
  })();

  // --- Subtle ambient dust motes ------------------------------------------
  const dustCount = 130;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = Math.sqrt(Math.random()) * 5.4;
    const a = Math.random() * TAU;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = 0.3 + Math.random() * 3.5;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const dustGeo = new T.BufferGeometry();
  dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3));
  const dust = new T.Points(dustGeo, new T.PointsMaterial({
    map: dustSpriteTexture(), color: '#FFF6E0', size: 0.045, transparent: true,
    opacity: 0.4, depthWrite: false, sizeAttenuation: true,
  }));
  scene.add(dust);

  // --- Six station rigs ----------------------------------------------------
  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2();
  const tmpQuat = new T.Quaternion();
  const targets = [];
  const items = PAINTINGS.map((p, i) => {
    const group = new T.Group();
    const pos = stationPosition(p, GALLERY.stationRadius);
    const a = (p.angleDeg * Math.PI) / 180;
    group.position.set(pos.x, 0, pos.z);
    group.rotation.y = -a - Math.PI / 2;

    const outerW = p.art.w + 0.27;
    const outerH = p.art.h + 0.27;
    const centerY = GALLERY.artCenterY;

    // White mat board.
    const matBoard = new T.Mesh(new T.PlaneGeometry(p.art.w + 0.1, p.art.h + 0.1),
      new T.MeshStandardMaterial({ color: '#FBF8F1', roughness: 0.92, envMapIntensity: 0.25 }));
    matBoard.position.set(0, centerY, 0.0);
    matBoard.receiveShadow = true;
    group.add(matBoard);

    // Procedural beveled frame ring (extruded rounded rectangle with hole).
    const outer = roundedRectShape(outerW, outerH, 0.05);
    const hole = roundedRectShape(p.art.w + 0.1, p.art.h + 0.1, 0.02);
    outer.holes.push(hole);
    const frameGeo = new T.ExtrudeGeometry(outer, {
      depth: 0.07, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018,
      bevelSegments: 3, curveSegments: 10,
    });
    frameGeo.translate(0, 0, -0.035);
    const isGold = p.frame.tone === 'gold';
    const frameMat = new T.MeshStandardMaterial({
      color: isGold ? PALETTE.gold : PALETTE.wood,
      metalness: isGold ? 0.55 : 0.12,
      roughness: isGold ? 0.32 : 0.5,
      envMapIntensity: 1.0,
      emissive: new T.Color(p.accent), emissiveIntensity: 0,
    });
    const frame = new T.Mesh(frameGeo, frameMat);
    frame.position.y = centerY;
    frame.castShadow = true;
    frame.receiveShadow = true;
    group.add(frame);

    // The PD painting. The live map is the runtime vandalised CanvasTexture
    // (procedural Blob edits); the original scan stays loaded for the restore
    // crossfade and for restored stations.
    const originalTex = texLoader.load(p.image);
    originalTex.colorSpace = T.SRGBColorSpace;
    originalTex.anisotropy = maxAniso;
    const vandalLang = { lang: getLocale(), image: null };
    const vandalCanvas = createVandalCanvas(p, null, { lang: vandalLang.lang });
    const vandalTex = new T.CanvasTexture(vandalCanvas);
    vandalTex.colorSpace = T.SRGBColorSpace;
    vandalTex.anisotropy = maxAniso;
    const rippleUniforms = { uRippleTime: { value: 0 }, uRippleAmp: { value: 0 } };
    const artMat = new T.MeshStandardMaterial({
      map: vandalTex, roughness: 0.88, metalness: 0, envMapIntensity: 0.22,
    });
    attachRippleShader(artMat, rippleUniforms);
    const artMesh = new T.Mesh(new T.PlaneGeometry(p.art.w, p.art.h), artMat);
    artMesh.position.set(0, centerY, 0.014);
    artMesh.receiveShadow = true;
    group.add(artMesh);
    // Decode the PD scan and repaint the vandal canvas with the real artwork.
    loadPaintingImage(p).then((img) => {
      vandalLang.image = img;
      paintVandal(vandalCanvas.getContext('2d'), vandalCanvas.width, vandalCanvas.height, p, img, { lang: vandalLang.lang });
      vandalTex.needsUpdate = true;
    }).catch(() => { /* placeholder vandal art remains */ });

    // Restore crossfade overlay (original map, faded in over the vandal map).
    const restoreOverlay = new T.Mesh(new T.PlaneGeometry(p.art.w, p.art.h),
      new T.MeshStandardMaterial({
        map: originalTex, roughness: 0.88, metalness: 0, envMapIntensity: 0.22,
        transparent: true, opacity: 0, depthWrite: false,
      }));
    restoreOverlay.position.set(0, centerY, 0.02);
    restoreOverlay.visible = false;
    group.add(restoreOverlay);
    attachRippleShader(restoreOverlay.material, rippleUniforms);

    // Warm light-sweep band.
    const sweep = new T.Mesh(new T.PlaneGeometry(p.art.w * 0.42, p.art.h * 1.08),
      new T.MeshBasicMaterial({
        map: makeSweepTexture(), transparent: true, opacity: 0,
        blending: T.AdditiveBlending, depthWrite: false,
      }));
    sweep.position.set(-p.art.w * 0.8, centerY, 0.035);
    sweep.visible = false;
    group.add(sweep);

    // Mascot peek anchor just behind the top frame rail (local +X = viewer right).
    // The anchor sits low enough and the rig is scaled small so only the
    // head/tuft peek into the safe band above the DOM bench card instead of a
    // giant cropped yellow dome colliding with the HUD.
    const peekAnchor = new T.Object3D();
    const peekX = (p.id === 'p1' ? 0.30 : p.id === 'p6' ? 0.22 : 0.26);
    peekAnchor.position.set(peekX, centerY + outerH / 2 - 0.30, -0.02);
    group.add(peekAnchor);

    // Wall nameplate (hidden while its station bench is open; the stage header
    // already carries title/author and the plate otherwise clips under dock).
    const plate = makeNameplate(p, t);
    const plateMesh = new T.Mesh(new T.PlaneGeometry(1.08, 0.27),
      new T.MeshBasicMaterial({ map: plate.texture, transparent: true, side: T.DoubleSide }));
    plateMesh.position.set(0, centerY - outerH / 2 - 0.24, 0.03);
    group.add(plateMesh);

    // Floor guide ring (state colour / breathing).
    const ringMat = new T.MeshBasicMaterial({
      color: '#F6E7C8', transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false,
    });
    const ring = new T.Mesh(new T.RingGeometry(0.5, 0.585, 56), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.016, 1.18);
    group.add(ring);

    // Warm spot rig: key (shadow only when active) + soft fill.
    const key = new T.SpotLight(PALETTE.spotWarm, 14, 14, 0.42, 0.7, 2);
    key.position.set(0, 3.35, 1.35);
    key.target.position.set(0, centerY, 0);
    key.castShadow = false;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 10;
    group.add(key, key.target);
    const fill = new T.SpotLight(PALETTE.spotFill, 4, 12, 0.62, 1, 2);
    fill.position.set(0, 2.9, 1.9);
    fill.target.position.set(0, centerY, 0);
    group.add(fill, fill.target);

    // Visible track fixture aimed at the painting.
    const fixture = new T.Mesh(new T.CylinderGeometry(0.06, 0.09, 0.22, 14),
      new T.MeshStandardMaterial({ color: '#6E5A3A', metalness: 0.7, roughness: 0.35 }));
    fixture.position.copy(key.position);
    const aimDir = new T.Vector3(0, centerY, 0).sub(key.position).normalize();
    fixture.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), aimDir);
    group.add(fixture);
    const rail = new T.Mesh(new T.BoxGeometry(outerW + 0.5, 0.05, 0.05),
      new T.MeshStandardMaterial({ color: '#8A7448', metalness: 0.6, roughness: 0.4 }));
    rail.position.set(0, 3.62, 0.7);
    group.add(rail);

    // Generous invisible hit volume covering frame + nameplate.
    const hit = new T.Mesh(new T.BoxGeometry(outerW + 0.25, outerH + 0.55, 0.7),
      new T.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, centerY - 0.12, 0.12);
    hit.userData.station = i;
    group.add(hit);
    targets.push(hit);

    scene.add(group);
    return {
      p, i, group, frameMat, artMesh, artMat, plate, plateMesh, ring, ringMat, key, fill,
      originalTex, vandalTex, vandalCanvas, vandalLang, rippleUniforms,
      restoreOverlay, sweep, peekAnchor, fx: null,
      hover: 0, pulse: 0, selected: false, restored: false, active: false,
    };
  });

  // --- Camera rig: centre pose + eased station glides + drag look ----------
  const camPos = new T.Vector3(GALLERY.centerCamera.x, GALLERY.centerCamera.y, GALLERY.centerCamera.z);
  const camTarget = new T.Vector3(GALLERY.centerTarget.x, GALLERY.centerTarget.y, GALLERY.centerTarget.z);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  let yaw = 0, pitch = 0;
  let tween = null;
  let activeStation = -1;
  let hoveredStation = -1;

  function applyCameraOrientation() {
    camera.lookAt(camTarget);
    camera.rotateY(yaw);
    camera.rotateX(pitch);
  }

  function flyTo(position, target, instant = false) {
    yaw = 0; pitch = 0;
    if (instant || reducedMotion) {
      camPos.copy(position);
      camTarget.copy(target);
      camera.position.copy(camPos);
      applyCameraOrientation();
      tween = null;
      return;
    }
    tween = {
      fromPos: camera.position.clone(),
      toPos: position.clone(),
      fromTarget: camTarget.clone(),
      toTarget: target.clone(),
      t: 0,
      dur: GALLERY.glideMs / 1000,
    };
  }

  function goToStation(i, { instant = false } = {}) {
    const p = PAINTINGS[i];
    if (!p) return;
    const pose = stationViewPose(p, GALLERY.stationRadius, GALLERY.eyeHeight, GALLERY.artCenterY);
    flyTo(new T.Vector3(pose.position.x, pose.position.y, pose.position.z),
      new T.Vector3(pose.target.x, pose.target.y, pose.target.z), instant);
    setActiveStation(i);
  }

  function goToCenter({ instant = false } = {}) {
    flyTo(new T.Vector3(GALLERY.centerCamera.x, GALLERY.centerCamera.y, GALLERY.centerCamera.z),
      new T.Vector3(GALLERY.centerTarget.x, GALLERY.centerTarget.y, GALLERY.centerTarget.z), instant);
    setActiveStation(-1);
  }

  function setActiveStation(i) {
    activeStation = i;
    items.forEach((it, idx) => {
      const active = idx === i;
      it.active = active;
      // Only the active rig's two spot lights stay in the shader light loop;
      // inactive rigs are culled from compilation/loop cost on mobile GPUs.
      it.key.visible = active;
      it.fill.visible = active;
      if (active) {
        // Tuned down from 62/17 so the warm spot does not blow out the
        // artwork or wash out the saturated yellow vandal edits under ACES.
        it.key.intensity = 36;
        it.key.castShadow = true;
        it.fill.intensity = 10;
      } else {
        it.key.intensity = it.restored ? 18 : 12;
        it.key.castShadow = false;
        it.fill.intensity = 4;
        // Release the shadow map of a deactivated rig (at most one live map).
        if (it.key.shadow.map) { it.key.shadow.map.dispose(); it.key.shadow.map = null; }
      }
      // The wall nameplate duplicates the stage header while the bench is open
      // and its low position clips under the dock for landscape paintings.
      if (it.plateMesh) it.plateMesh.visible = !active;
      it.selected = active;
    });
  }

  function lookDrag(dxPx, dyPx) {
    yaw = Math.max(-GALLERY.dragLook.yawClamp, Math.min(GALLERY.dragLook.yawClamp,
      yaw - dxPx * GALLERY.dragLook.yawSpeed));
    pitch = Math.max(-GALLERY.dragLook.pitchClamp, Math.min(GALLERY.dragLook.pitchClamp,
      pitch - dyPx * GALLERY.dragLook.pitchSpeed));
  }

  function snapTurn(dir, degrees = 30) {
    const rad = (degrees * Math.PI) / 180;
    yaw = Math.max(-1.1, Math.min(1.1, yaw + dir * rad));
  }

  // --- Picking (shared by mouse input and XR rays) -------------------------
  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0].object.userData.station : -1;
  }

  function setHover(i) { hoveredStation = i; }

  // --- Restore cinematic: crossfade + ripple shader + light sweep ----------
  function startRestoreFx(it, { sweepOnly = false } = {}) {
    it.fx = {
      t: 0,
      dur: reducedMotion ? PUZZLE.cinematic.reducedMs / 1000 : PUZZLE.cinematic.defaultMs / 1000,
      sweepOnly,
      finalized: false,
    };
    if (!sweepOnly) {
      it.restoreOverlay.visible = true;
      it.restoreOverlay.material.opacity = 0;
    }
    it.sweep.visible = true;
    it.sweep.material.opacity = 0;
    it.rippleUniforms.uRippleAmp.value = 0;
  }

  function updateRestoreFx(it, dt) {
    const fx = it.fx;
    if (!fx) return;
    fx.t += dt;
    const k = Math.min(1, fx.t / fx.dur);
    it.rippleUniforms.uRippleTime.value += dt;
    it.rippleUniforms.uRippleAmp.value = Math.sin(Math.PI * k) * (reducedMotion ? 0.25 : 1);
    if (!fx.sweepOnly) {
      it.restoreOverlay.material.opacity = easeInOutCubic(Math.min(1, Math.max(0, (fx.t - 0.2) / 1.6)));
    }
    const sp = Math.min(1, Math.max(0, (fx.t - 0.35) / 2.5));
    it.sweep.position.x = -it.p.art.w * 0.8 + easeInOutCubic(sp) * it.p.art.w * 1.6;
    it.sweep.material.opacity = Math.sin(Math.PI * sp) * 0.85;
    if (k >= 1 && !fx.finalized) {
      fx.finalized = true;
      if (!fx.sweepOnly) {
        it.artMesh.material.map = it.originalTex;
        it.artMesh.material.needsUpdate = true;
        it.restoreOverlay.visible = false;
        it.restoreOverlay.material.opacity = 0;
      }
      it.sweep.visible = false;
      it.sweep.material.opacity = 0;
      it.rippleUniforms.uRippleAmp.value = 0;
      it.fx = null;
    }
  }

  function peekWorldPosition(it) {
    const v = new T.Vector3();
    it.peekAnchor.getWorldPosition(v);
    return v;
  }

  // --- Finale: warm all gallery lights + staggered sweeps ------------------
  let finale = null;
  function startFinale() {
    finale = { t: 0, swept: new Set() };
    mascot.celebrate({ withHat: true, giggle: true });
  }
  function updateFinale(dt) {
    if (!finale) return;
    finale.t += dt;
    const warm = Math.min(1, finale.t / 3.2);
    cove.material.color.lerpColors(new T.Color('#FFF2D2'), new T.Color('#FFD27A'), warm);
    ceilingA.intensity = 6 + warm * 10;
    ceilingB.intensity = 6 + warm * 10;
    items.forEach((it, i) => {
      if (!finale.swept.has(i) && finale.t > 0.4 + i * 0.45) {
        finale.swept.add(i);
        startRestoreFx(it, { sweepOnly: true });
      }
    });
    if (finale.t > 7) finale = null;
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onContextLost?.(); });
  canvas.addEventListener('webglcontextrestored', () => { onContextRestored?.(); });

  // --- WebXR controllers (ray + select), same hit volumes ------------------
  const beamGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, -1)]);
  const beamMat = new T.LineBasicMaterial({ color: PALETTE.teal, transparent: true, opacity: 0.7 });
  const controllers = [0, 1].map((idx) => {
    const controller = renderer.xr.getController(idx);
    const beam = new T.Line(beamGeo, beamMat);
    beam.scale.z = 2.6;
    beam.visible = false;
    controller.add(beam);
    rig.add(controller);
    controller.addEventListener('connected', (e) => { controller.userData.source = e.data; beam.visible = true; });
    controller.addEventListener('disconnected', () => { controller.userData.source = null; beam.visible = false; });
    controller.addEventListener('select', () => {
      const hit = aimController(controller);
      if (hit) onXRStation?.(hit.object.userData.station);
    });
    return { controller, beam };
  });

  function aimController(controller) {
    controller.getWorldPosition(raycaster.ray.origin);
    controller.getWorldQuaternion(tmpQuat);
    raycaster.ray.direction.set(0, 0, -1).applyQuaternion(tmpQuat);
    const hits = raycaster.intersectObjects(targets, false);
    return hits[0] ?? null;
  }

  let centerNext = false;
  const poseDir = new T.Vector3();
  const poseQuat = new T.Quaternion();
  const rigBase = new T.Vector3();
  renderer.xr.addEventListener('sessionstart', () => {
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    centerNext = true;
    onSession?.(renderer.xr.getSession());
  });
  renderer.xr.addEventListener('sessionend', () => {
    rig.rotation.set(0, 0, 0);
    rig.position.set(0, 0, 0);
    controllers.forEach(({ beam }) => { beam.visible = false; });
    resize();
  });

  // --- Resize --------------------------------------------------------------
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const resizeObserver = new ResizeObserver(() => { if (!renderer.xr.isPresenting) resize(); });
  resizeObserver.observe(canvas);
  resize();
  setActiveStation(-1);

  // --- Frame loop ----------------------------------------------------------
  let previous = 0;
  let frameErrorLogged = false;
  renderer.setAnimationLoop((ms, frame) => {
    // Never let a per-frame view/game error escape the callback: the vendored
    // three r174 driver reschedules the next rAF only after this callback
    // returns, so a thrown error would permanently kill the frame chain (and
    // with it every frame-driven puzzle commit).
    try {
      if (!hasFocus()) { previous = ms; return; }
      const dt = Math.min(0.05, (ms - previous) * 0.001 || 0);
      previous = ms;
      const time = ms * 0.001;

      // Camera glide tween.
      if (tween) {
        tween.t += dt / tween.dur;
        const k = easeInOutCubic(Math.min(1, tween.t));
        camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
        camTarget.lerpVectors(tween.fromTarget, tween.toTarget, k);
        if (tween.t >= 1) tween = null;
      }
      applyCameraOrientation();

      // Blob life (mascot rig: bench/frame anchor glide + squash states).
      mascot.update(dt, time);
      updateFinale(dt);

      // Dust drift (slow rotation; frozen amplitude under reduced motion).
      dust.rotation.y += dt * (reducedMotion ? 0.002 : 0.012);
      dust.position.y = Math.sin(time * 0.25) * 0.05 * (reducedMotion ? 0.2 : 1);

      // Station highlight / ring / light pulse / restore FX animation.
      items.forEach((it, i) => {
        updateRestoreFx(it, dt);
        if (finale) {
          const warm = Math.min(1, finale.t / 3.2);
          it.key.intensity = (it.active ? 36 : it.restored ? 18 : 12) + warm * 26;
          it.fill.intensity = (it.active ? 10 : 4) + warm * 8;
        }
        const wantHover = i === hoveredStation ? 1 : 0;
        it.hover += (wantHover - it.hover) * Math.min(1, dt * 12);
        it.pulse = Math.max(0, it.pulse - dt * 1.4);
        it.frameMat.emissiveIntensity = it.hover * 0.32 + it.pulse * 0.5;
        const ringPulse = reducedMotion ? 0 : 0.1 * Math.sin(time * 1.6 + i);
        if (it.restored) {
          it.ringMat.color.set(PALETTE.teal);
          it.ringMat.opacity = 0.72 + it.hover * 0.2 + it.pulse * 0.2;
        } else if (it.selected || i === activeStation) {
          it.ringMat.color.set(PALETTE.teal);
          it.ringMat.opacity = 0.6 + ringPulse + it.hover * 0.25 + it.pulse * 0.3;
        } else {
          it.ringMat.color.set('#F6E7C8');
          it.ringMat.opacity = 0.4 + ringPulse + it.hover * 0.3 + it.pulse * 0.3;
        }
        const s = 1 + it.hover * 0.1 + it.pulse * 0.18;
        it.ring.scale.setScalar(s);
      });

      // XR pose alignment + controller beams.
      if (renderer.xr.isPresenting && frame) {
        if (centerNext) {
          const pose = frame.getViewerPose(renderer.xr.getReferenceSpace());
          if (pose) {
            const p = pose.transform.position, o = pose.transform.orientation;
            poseDir.set(0, 0, -1).applyQuaternion(poseQuat.set(o.x, o.y, o.z, o.w));
            rig.rotation.y = Math.atan2(poseDir.x, -poseDir.z);
            rigBase.set(p.x, p.y, p.z).applyQuaternion(rig.quaternion);
            rig.position.set(-rigBase.x, 1.5 - rigBase.y, -rigBase.z);
            rig.updateMatrixWorld(true);
            centerNext = false;
          }
        }
        for (const { controller, beam } of controllers) {
          if (!controller.userData.source) { beam.visible = false; continue; }
          const hit = aimController(controller);
          beam.visible = true;
          beam.scale.z = hit ? Math.min(4, hit.distance) : 2.6;
        }
      }

      renderer.render(scene, camera);
      onFrame?.(dt, time);
    } catch (err) {
      if (!frameErrorLogged) {
        frameErrorLogged = true;
        console.error('[MemeMuseum] frame loop error (loop kept alive):', err);
      }
    }
  });

  return {
    pick: pickAt,
    setHover,
    // Current gallery rig yaw (radians); station fly-to resets it to 0. Used
    // by yaw-relative spatial audio routing (catalog.stationPanRelative).
    getYaw: () => yaw,
    goToStation,
    goToCenter,
    setActiveStation,
    lookDrag,
    snapTurn,
    hintPulse(i) { const it = items[i]; if (it) it.pulse = 1; },
    blobPlay(mode) { mascot.blob.play(mode); },
    // Mascot staging for the puzzle loop. Small scale + lowered anchor keeps
    // the peek inside the safe band and clear of the top HUD pills.
    mascotAtStation(i) {
      const it = items[i];
      if (it) mascot.setAnchorWorld(peekWorldPosition(it), 0.22);
    },
    mascotPeek(i) {
      const it = items[i];
      if (it) mascot.peekAt(peekWorldPosition(it), { scale: 0.22 });
    },
    mascotToBench() { mascot.goBench(); },
    mascotCelebrate({ withHat = false } = {}) { mascot.celebrate({ withHat }); },
    // Restore cinematic on the wall painting (crossfade + ripple + sweep).
    playRestore(i) { const it = items[i]; if (it) startRestoreFx(it); },
    finale() { startFinale(); },
    setLanguage(locale) {
      items.forEach((it) => {
        it.vandalLang.lang = locale;
        paintVandal(it.vandalCanvas.getContext('2d'), it.vandalCanvas.width, it.vandalCanvas.height,
          it.p, it.vandalLang.image, { lang: locale });
        it.vandalTex.needsUpdate = true;
      });
    },
    setReducedMotion(v) { reducedMotion = Boolean(v); mascot.setReducedMotion(v); },
    refreshLabels() { items.forEach(it => it.plate.redraw()); },
    syncState(state) {
      items.forEach((it, i) => {
        const id = PAINTINGS[i].id;
        const restored = Boolean(state?.paintings?.[id]?.status === 'restored');
        it.restored = restored;
        // A restored station (e.g. after reload) shows the original scan at once;
        // an in-flight restore FX owns the map swap until it finalises.
        if (restored && !it.fx && it.artMesh.material.map !== it.originalTex) {
          it.artMesh.material.map = it.originalTex;
          it.artMesh.material.needsUpdate = true;
        }
      });
    },
    isPresenting: () => renderer.xr.isPresenting,
    async enter() {
      if (!navigator.xr) throw new Error('WebXR not available');
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['hand-tracking'] });
      onSession?.(session);
      try { await renderer.xr.setSession(session); }
      catch (err) { await session.end().catch(() => {}); throw err; }
    },
    async exit() { await renderer.xr.getSession()?.end(); },
    dispose() {
      resizeObserver.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
    },
  };
}
