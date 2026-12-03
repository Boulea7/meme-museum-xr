// All tunables for Meme Museum core (GDD section 5 / 9 / 16).
// Pure data — no DOM, no three — safe for node --test.
// Later puzzle tasks tune gameplay here without touching logic modules.

export const SAVE_KEY = 'meme-museum:v1';
export const SCHEMA_VERSION = 1;

// Gallery geometry (metres), GDD §9.2 / §10.1.
export const GALLERY = {
  wallRadius: 6.0,
  wallHeight: 4.2,
  floorRadius: 6.06,
  stationRadius: 5.9, // station group centre (frames sit just inside the wall)
  eyeHeight: 1.5,
  artCenterY: 1.65,
  centerCamera: { x: 0, y: 1.5, z: 0.9 },
  centerTarget: { x: 0, y: 1.62, z: -1.2 },
  glideMs: 520, // < 600ms ease (task requirement)
  dragLook: { yawClamp: 0.785, pitchClamp: 0.34, yawSpeed: 0.0031, pitchSpeed: 0.0026, clickMovePx: 7 },
};

// GDD §9.3 palette.
export const PALETTE = {
  wall: '#F6F1E7',
  paper: '#F8F4EC',
  floorTint: '#EFE7D8',
  wood: '#C9A876',
  woodDark: '#A9854F',
  gold: '#C9A24B',
  goldLight: '#E7C878',
  ink: '#2E2A24',
  muted: '#6B6256',
  teal: '#2E7D7B',
  tealSoft: '#DCEBE9',
  blob: '#FFD23F',
  blobDark: '#F0B429',
  blobLight: '#FFE89A',
  blobLine: '#7A4E12',
  blush: '#FF9E8A',
  reward: '#F5A623',
  success: '#4C9A6A',
  amber: '#E8912D',
  blue: '#0072B2',
  orange: '#E69F00',
  spotWarm: '#FFE2B0',
  spotFill: '#FFF1DC',
};

// GDD §5.1 gaze dwell.
export const DWELL = {
  defaultMs: 600,
  leaveDecayMs: 300,
  options: [400, 600, 800, 1000],
  ringSizePx: 40,
};

// GDD §5.2–5.4 puzzle parameters (consumed by the puzzle layers in later tasks;
// the pure cores in puzzle.mjs already encode the snap/sequence/find rules).
export const PUZZLE = {
  find: { bigRadiusM: 0.11, miniRadiusM: 0.085, collectAnimMs: 450, minScreenPx: 48 },
  tiles: {
    grids: { p3: { cols: 2, rows: 3 }, p5: { cols: 3, rows: 3 } },
    snapRadiusM: 0.12,
    snapRadiusM3x3: 0.1,
    snapDesktopPx: 80,
    snapAnimMs: 120,
    slotGhostOpacity: 0.25,
    lockHapticMs: 20,
  },
  sequence: {
    targetRadiusM: 0.08,
    correctLightMs: 350,
    wrongShakeMs: 300,
    hintPulseMs: 1000,
    notesP2: [261.63, 293.66, 329.63, 392.0, 440.0], // C4 D4 E4 G4 A4
    notesP4: [329.63, 392.0, 523.25], // E4 G4 C5
  },
  hint: { autoAfterMs: 20000, pulseMs: 1200 },
  cinematic: { defaultMs: 5200, reducedMs: 2600, lightSweepMs: 2500 },
};

// GDD §12.1 audio bus defaults.
export const AUDIO = {
  masterVolume: 0.8,
  sfxVolume: 0.9,
  ambienceVolume: 0.5,
  musicVolume: 0.4,
  maxVoices: 16,
};

export const SETTINGS_DEFAULTS = {
  masterVolume: AUDIO.masterVolume,
  sfxVolume: AUDIO.sfxVolume,
  ambienceVolume: AUDIO.ambienceVolume,
  musicVolume: AUDIO.musicVolume,
  subtitles: true,
  reducedMotion: false,
  highContrast: false,
  textScale: 1, // 1 | 1.15 | 1.3
  dwellMs: DWELL.defaultMs,
  snapTurnDeg: 30, // 15 | 30 | 45
  smoothLocomotion: false,
  haptics: true,
  autoHintMs: PUZZLE.hint.autoAfterMs,
};

export const TEXT_SCALES = [1, 1.15, 1.3];
export const SNAP_TURNS = [15, 30, 45];
