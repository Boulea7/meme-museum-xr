// The six-station catalog (GDD section 4 / 14) plus spatial and puzzle layout
// data. Pure data module: no DOM, no three, no network — safe for node --test.
//
// Spatial convention (scene.mjs): a station at angle `angleDeg` sits at
//   x = R * cos(rad), z = R * sin(rad)
// on the circular wall; its group is rotated so local +Z points into the room.
// Angles are curated so the entrance axis (z = +R, theta = 90deg) falls
// between p3 (60deg) and p4 (120deg), and the default centre camera looks at
// the front wall medallion between p1 (-60deg) and p6 (-120deg).

export const STATION_COUNT = 6;

export const PAINTINGS = [
  {
    id: 'p1',
    index: 0,
    no: 1,
    titleKey: 'p1.title',
    authorKey: 'p1.author',
    certKey: 'cert.p1',
    hintKey: 'hint.p1',
    successKey: 'success.p1',
    dockKey: 'dock.p1',
    kind: 'find',
    targets: 5,
    angleDeg: -60,
    viewDistance: 2.4,
    image: './art/paintings/mona-lisa.jpg',
    thumb: './art/paintings/mona-lisa-thumb.jpg',
    // World size of the painted canvas (metres), matched to the JPG aspect.
    art: { w: 1.02, h: 1.52 },
    frame: { tone: 'wood', accent: '#C9A876' },
    color: '#C9A876',
    accent: '#2E7D7B',
    find: [
      { id: 'p1-big', u: 0.68, v: 0.40, radiusM: 0.11, big: true, guided: true, labelKey: 'blob.giggle' },
      { id: 'p1-m1', u: 0.16, v: 0.60, radiusM: 0.085, big: false, guided: true },
      { id: 'p1-m2', u: 0.30, v: 0.69, radiusM: 0.085, big: false, guided: false },
      { id: 'p1-m3', u: 0.72, v: 0.66, radiusM: 0.085, big: false, guided: false },
      { id: 'p1-m4', u: 0.85, v: 0.55, radiusM: 0.085, big: false, guided: false },
    ],
  },
  {
    id: 'p2',
    index: 1,
    no: 2,
    titleKey: 'p2.title',
    authorKey: 'p2.author',
    certKey: 'cert.p2',
    hintKey: 'hint.p2',
    successKey: 'success.p2',
    dockKey: 'dock.p2',
    kind: 'sequence',
    targets: 5,
    angleDeg: 0,
    viewDistance: 2.4,
    image: './art/paintings/starry-night.jpg',
    thumb: './art/paintings/starry-night-thumb.jpg',
    // World size matched to the trimmed (black-matte removed) JPG aspect 2010/1592.
    art: { w: 1.62, h: 1.283 },
    frame: { tone: 'gold', accent: '#C9A24B' },
    color: '#3E5C8A',
    accent: '#F5A623',
    sequence: [
      { id: 'S1', u: 0.40, v: 0.40, note: 261.63, radiusM: 0.12, glow: 1.0 },
      { id: 'S2', u: 0.62, v: 0.22, note: 293.66, radiusM: 0.085, glow: 0.85 },
      { id: 'S3', u: 0.18, v: 0.20, note: 329.63, radiusM: 0.085, glow: 0.85 },
      { id: 'S4', u: 0.78, v: 0.52, note: 392.0, radiusM: 0.085, glow: 0.8 },
      { id: 'S5', u: 0.90, v: 0.14, note: 440.0, radiusM: 0.1, glow: 0.95 },
    ],
  },
  {
    id: 'p3',
    index: 2,
    no: 3,
    titleKey: 'p3.title',
    authorKey: 'p3.author',
    certKey: 'cert.p3',
    hintKey: 'hint.p3',
    successKey: 'success.p3',
    dockKey: 'dock.p3',
    kind: 'tiles',
    targets: 6,
    angleDeg: 60,
    viewDistance: 2.4,
    image: './art/paintings/the-scream.jpg',
    thumb: './art/paintings/the-scream-thumb.jpg',
    art: { w: 1.19, h: 1.50 },
    frame: { tone: 'wood', accent: '#B5533C' },
    color: '#B5533C',
    accent: '#E8912D',
    grid: { cols: 2, rows: 3 },
  },
  {
    id: 'p4',
    index: 3,
    no: 4,
    titleKey: 'p4.title',
    authorKey: 'p4.author',
    certKey: 'cert.p4',
    hintKey: 'hint.p4',
    successKey: 'success.p4',
    dockKey: 'dock.p4',
    kind: 'sequence',
    targets: 3,
    angleDeg: 120,
    viewDistance: 2.4,
    image: './art/paintings/girl-pearl-earring.jpg',
    thumb: './art/paintings/girl-pearl-earring-thumb.jpg',
    art: { w: 1.28, h: 1.50 },
    frame: { tone: 'gold', accent: '#4A6B57' },
    color: '#4A6B57',
    accent: '#0072B2',
    sequence: [
      { id: 'L1', u: 0.60, v: 0.56, note: 329.63, radiusM: 0.075, glow: 1.0 },
      { id: 'L2', u: 0.42, v: 0.15, note: 392.0, radiusM: 0.08, glow: 0.7 },
      { id: 'L3', u: 0.40, v: 0.84, note: 523.25, radiusM: 0.09, glow: 0.45 },
    ],
  },
  {
    id: 'p5',
    index: 4,
    no: 5,
    titleKey: 'p5.title',
    authorKey: 'p5.author',
    certKey: 'cert.p5',
    hintKey: 'hint.p5',
    successKey: 'success.p5',
    dockKey: 'dock.p5',
    kind: 'tiles',
    targets: 9,
    angleDeg: 180,
    viewDistance: 2.4,
    image: './art/paintings/great-wave.jpg',
    thumb: './art/paintings/great-wave-thumb.jpg',
    art: { w: 1.72, h: 1.19 },
    frame: { tone: 'wood', accent: '#2F6E8C' },
    color: '#2F6E8C',
    accent: '#E69F00',
    grid: { cols: 3, rows: 3 },
  },
  {
    id: 'p6',
    index: 5,
    no: 6,
    titleKey: 'p6.title',
    authorKey: 'p6.author',
    certKey: 'cert.p6',
    hintKey: 'hint.p6',
    successKey: 'success.p6',
    dockKey: 'dock.p6',
    kind: 'find',
    targets: 4,
    angleDeg: -120,
    viewDistance: 2.6,
    image: './art/paintings/birth-of-venus.jpg',
    thumb: './art/paintings/birth-of-venus-thumb.jpg',
    art: { w: 1.8, h: 1.07 },
    frame: { tone: 'gold', accent: '#C9A24B', grand: true },
    color: '#C98A9B',
    accent: '#F5A623',
    find: [
      { id: 'p6-big', u: 0.58, v: 0.74, radiusM: 0.11, big: true, guided: true },
      { id: 'p6-p1', u: 0.20, v: 0.25, radiusM: 0.08, big: false, guided: false },
      { id: 'p6-p2', u: 0.82, v: 0.30, radiusM: 0.08, big: false, guided: false },
      { id: 'p6-c1', u: 0.12, v: 0.55, radiusM: 0.08, big: false, guided: false },
    ],
  },
];

export const PAINTING_BY_ID = Object.fromEntries(PAINTINGS.map(p => [p.id, p]));

export function stationAngleRad(painting) {
  return (painting.angleDeg * Math.PI) / 180;
}

function clampPan(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-1, Math.min(1, v));
}

// Stereo pan for the station teleport cue from the gallery CENTRE camera
// (config.mjs GALLERY.centerCamera (0,1.5,0.9) → centerTarget (0,1.62,-1.2),
// forward ≈ -Z; +X is the viewer's right). A station at angle a sits at
// x = R cos a (stationPosition), so cos(a) is the directional pan:
// p1 (-60°) → +0.5 (right, matches detail-2's Mona Lisa on the right wall),
// p6 (-120°) → -0.5 (left), p3 (0°) → +1, p5 (180°) → -1 (opposite pairs
// invert). Values are clamped to the Web Audio [-1, 1] pan range.
export function stationPanForCenter(angleDeg) {
  return clampPan(Math.cos((Number(angleDeg) * Math.PI) / 180));
}

// Pan in a camera frame rotated by yawRad (radians): the station direction
// relative to the current view is cos(angleRad - yawRad). Reserved for
// yaw-aware routing; station entry resets the rig yaw to 0 (scene.flyTo), so
// chooseStation uses stationPanForCenter.
export function stationPanRelative(angleDeg, yawRad) {
  const angleRad = (Number(angleDeg) * Math.PI) / 180;
  return clampPan(Math.cos(angleRad - Number(yawRad || 0)));
}

// World position of a station group centre on the wall ring.
export function stationPosition(painting, radius = 5.9) {
  const a = stationAngleRad(painting);
  return { x: radius * Math.cos(a), z: radius * Math.sin(a) };
}

// Seated viewpoint in front of a station (GDD §10.1: 2.4m, p6 2.6m).
export function stationViewPose(painting, stationRadius = 5.9, eyeHeight = 1.5, artCenterY = 1.65) {
  const a = stationAngleRad(painting);
  const camR = stationRadius - painting.viewDistance;
  return {
    position: { x: camR * Math.cos(a), y: eyeHeight, z: camR * Math.sin(a) },
    target: { x: stationRadius * Math.cos(a), y: artCenterY, z: stationRadius * Math.sin(a) },
  };
}

export const KIND_KEYS = {
  find: 'hud.objective.find',
  tiles: 'hud.objective.tiles',
  sequence: 'hud.objective.sequence',
};

export function objectiveKey(painting) {
  return KIND_KEYS[painting.kind] ?? 'hud.objective.find';
}
