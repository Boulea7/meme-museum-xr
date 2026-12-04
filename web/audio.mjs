// Meme Museum audio engine (GDD section 12).
// - CC0 samples from web/audio decoded into AudioBuffers (ambience loop + UI).
// - 黄团's "voice" is fully synthesized with Web Audio oscillators (GDD §8.5):
//   zero voice assets, language-independent chirps/giggles.
// - Buses: master -> destination; sfx / ambience / music -> master with the
//   four settings volumes. Context is created lazily on the first user gesture.
import { AUDIO } from './config.mjs';

// Clamp a stereo pan value to the Web Audio [-1, 1] range; non-finite input
// (undefined / NaN) becomes centre.
export function clampPan(pan) {
  const n = Number(pan);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-1, Math.min(1, n));
}

export const SAMPLE_FILES = {
  tick: './audio/ui-tick.ogg',
  confirm: './audio/ui-confirm.ogg',
  pluck: './audio/blob-pluck.ogg',
  pop: './audio/blob-pop.ogg',
  hintChime: './audio/hint-wind-chime.ogg',
  chimeTree: './audio/restore-chime-tree.ogg',
  certBell: './audio/certificate-little-bell.ogg',
  kalimba: './audio/restore-kalimba-two-notes.ogg',
  stinger: './audio/restore-completion-stinger.ogg',
  ambience: './audio/ambience-gallery-loop.ogg',
  ding1: './audio/ding-step-1.ogg',
  ding2: './audio/ding-step-2.ogg',
  ding3: './audio/ding-step-3.ogg',
  ding4: './audio/ding-step-4.ogg',
};

// Chirp presets from GDD §8.5. Each voice is a pitched envelope; `bell` voices
// use a long exponential decay, `blip` voices a short one.
export const CHIRP_PRESETS = {
  idle: [{ type: 'sine', from: 520, to: 520, dur: 0.06, gain: 0.04, delay: 0 }],
  peek: [{ type: 'triangle', from: 480, to: 720, dur: 0.12, gain: 0.08, delay: 0 }],
  giggle: [
    { type: 'sine', from: 620, to: 620, dur: 0.07, gain: 0.09, delay: 0, vibrato: true },
    { type: 'sine', from: 760, to: 760, dur: 0.07, gain: 0.09, delay: 0.12, vibrato: true },
    { type: 'sine', from: 680, to: 680, dur: 0.07, gain: 0.09, delay: 0.17, vibrato: true },
    { type: 'sine', from: 880, to: 880, dur: 0.1, gain: 0.09, delay: 0.22, vibrato: true },
  ],
  hint: [
    { type: 'sine', from: 660, to: 660, dur: 0.09, gain: 0.09, delay: 0 },
    { type: 'sine', from: 880, to: 880, dur: 0.12, gain: 0.09, delay: 0.09 },
  ],
  oops: [{ type: 'triangle', from: 300, to: 240, dur: 0.15, gain: 0.06, delay: 0 }],
  celebrate: [
    { type: 'sine', from: 523.25, to: 523.25, dur: 0.5, gain: 0.1, delay: 0, bell: true },
    { type: 'sine', from: 659.25, to: 659.25, dur: 0.5, gain: 0.1, delay: 0.1, bell: true },
    { type: 'sine', from: 783.99, to: 783.99, dur: 0.5, gain: 0.1, delay: 0.2, bell: true },
    { type: 'sine', from: 1046.5, to: 1046.5, dur: 0.7, gain: 0.11, delay: 0.3, bell: true },
  ],
  pop: [{ type: 'sine', from: 800, to: 1200, dur: 0.12, gain: 0.1, delay: 0 }],
  step: [{ type: 'sine', from: 200, to: 200, dur: 0.04, gain: 0.05, delay: 0 }],
};

// Schedule a chirp preset onto an AudioContext-like graph. Pure with respect
// to the graph: it only calls ctx.create* and starts/stops oscillators.
// Returns the number of oscillator voices scheduled.
export function scheduleChirp(ctx, out, name, { when = 0, volume = 1, onVoiceEnd = null } = {}) {
  const preset = CHIRP_PRESETS[name];
  if (!preset || !ctx || !out) return 0;
  const t0 = ctx.currentTime + when;
  let voices = 0;
  for (const v of preset) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter ? ctx.createBiquadFilter() : null;
    osc.type = v.type || 'sine';
    const start = t0 + (v.delay || 0);
    const decay = v.bell ? v.dur : Math.min(0.18, v.dur + 0.06);
    osc.frequency.setValueAtTime(v.from, start);
    if (v.to && v.to !== v.from) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, v.to), start + v.dur);
    }
    const peak = (v.gain ?? 0.08) * volume;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    if (filter) {
      filter.type = 'lowpass';
      filter.frequency.value = 2400;
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }
    env.connect(out);
    if (v.vibrato && ctx.createOscillator) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 6.5;
      lfoGain.gain.value = 12;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(start);
      lfo.stop(start + decay + 0.05);
      // Release the LFO graph once its oscillator has stopped.
      lfo.onended = () => { try { lfoGain.disconnect(); } catch { /* noop */ } };
    }
    osc.start(start);
    osc.stop(start + decay + 0.05);
    // Disconnect the per-voice gain/filter graph after the voice ends so long
    // sessions do not accumulate live AudioNode edges.
    osc.onended = () => {
      try { env.disconnect(); } catch { /* noop */ }
      try { filter?.disconnect?.(); } catch { /* noop */ }
      try { onVoiceEnd?.(); } catch { /* noop */ }
    };
    voices += 1;
  }
  return voices;
}

export class MemeAudio {
  constructor({ AudioContextCtor, fetchImpl } = {}) {
    this.AudioContextCtor = AudioContextCtor ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
    this.fetchImpl = fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.ctx = null;
    this.master = null;
    this.buses = {};
    this.buffers = new Map();
    this.samplesPromise = null;
    this.ambienceSource = null;
    this.ambienceWanted = false;
    this.interrupted = false;
    this.paused = false;
    this.volumes = {
      masterVolume: AUDIO.masterVolume,
      sfxVolume: AUDIO.sfxVolume,
      ambienceVolume: AUDIO.ambienceVolume,
      musicVolume: AUDIO.musicVolume,
    };
  }

  get supported() { return Boolean(this.AudioContextCtor); }

  // Create the graph on first user gesture.
  ensureContext() {
    if (this.ctx || !this.AudioContextCtor) return this.ctx;
    const ctx = new this.AudioContextCtor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volumes.masterVolume;
    this.master.connect(ctx.destination);
    for (const bus of ['sfx', 'ambience', 'music']) {
      const g = ctx.createGain();
      g.gain.value = this.volumes[`${bus}Volume`] ?? 0.5;
      g.connect(this.master);
      this.buses[bus] = g;
    }
    return ctx;
  }

  async unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.interrupted = false;
    if (!this.samplesPromise) this.samplesPromise = this.loadSamples();
    try {
      if (ctx.state !== 'running') await ctx.resume();
    } catch { /* a later gesture can resume */ }
    if (this.ambienceWanted) this.startAmbience();
  }

  async loadSamples() {
    const entries = Object.entries(SAMPLE_FILES);
    await Promise.allSettled(entries.map(async ([name, url]) => {
      try {
        const res = await this.fetchImpl(url);
        if (!res.ok) throw new Error(`${res.status}`);
        const arr = await res.arrayBuffer();
        const buf = await this.decode(arr);
        if (buf) this.buffers.set(name, buf);
      } catch {
        // Missing/undecodable sample: synth fallbacks keep the game audible.
      }
    }));
  }

  decode(arrayBuffer) {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    if (typeof ctx.decodeAudioData === 'function') {
      try {
        return ctx.decodeAudioData(arrayBuffer);
      } catch {
        return new Promise((resolve) => {
          ctx.decodeAudioData(arrayBuffer, resolve, () => resolve(null));
        });
      }
    }
    return Promise.resolve(null);
  }

  setVolumes(patch = {}) {
    Object.assign(this.volumes, patch);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master?.gain.setTargetAtTime(this.volumes.masterVolume, now, 0.02);
    for (const bus of ['sfx', 'ambience', 'music']) {
      this.buses[bus]?.gain.setTargetAtTime(this.volumes[`${bus}Volume`], now, 0.02);
    }
  }

  // Pause-menu / visibility suspension. A manual resume is a user gesture and
  // clears the background-interrupted flag so audio can come back even when
  // the foreground callback has not run yet.
  async setPaused(paused) {
    this.paused = paused;
    if (!this.ctx) return;
    try {
      if (paused) await this.ctx.suspend();
      else {
        this.interrupted = false;
        await this.ctx.resume();
      }
    } catch { /* ignore */ }
  }

  // Page hidden / host background: freeze everything; resume only on a gesture.
  interrupt() {
    this.interrupted = true;
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  async resumeByUser() {
    this.interrupted = false;
    return this.unlock();
  }

  startAmbience() {
    this.ambienceWanted = true;
    const ctx = this.ctx;
    const buffer = this.buffers.get('ambience');
    if (!ctx || !buffer || this.ambienceSource) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(this.buses.ambience);
    src.start();
    this.ambienceSource = src;
  }

  // Route a one-shot voice into a StereoPanner before its bus. A nonzero,
  // finite pan creates the panner (clamped to [-1, 1]) only when the context
  // implements createStereoPanner; pan 0 / missing support returns the bus
  // node itself so the graph and node counts stay identical to the unpanned
  // path. Callers disconnect the returned panner when the voice ends (never
  // the bus itself).
  pannedOut(bus = 'sfx', pan = 0) {
    const ctx = this.ctx;
    const busNode = this.buses[bus] ?? this.master;
    const p = clampPan(pan);
    if (p !== 0 && ctx && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = p;
      panner.connect(busNode);
      return panner;
    }
    return busNode;
  }

  // True when `routed` is a freshly created panner rather than the bus node.
  _isPanner(routed, bus) {
    return routed !== (this.buses[bus] ?? this.master);
  }

  playSample(name, { bus = 'sfx', volume = 1, rate = 1, pan = 0 } = {}) {
    const ctx = this.ctx;
    if (!ctx || this.interrupted || ctx.state !== 'running') return;
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    const routed = this.pannedOut(bus, pan);
    g.connect(routed);
    src.start();
    src.onended = () => {
      try { g.disconnect(); } catch { /* noop */ }
      if (this._isPanner(routed, bus)) { try { routed.disconnect(); } catch { /* noop */ } }
    };
  }

  chirp(name, opts = {}) {
    if (!this.ctx || this.interrupted || this.ctx.state !== 'running') return 0;
    if (!CHIRP_PRESETS[name]) return 0;
    const pan = opts.pan ?? 0;
    const routed = this.pannedOut('sfx', pan);
    const panner = this._isPanner(routed, 'sfx') ? routed : null;
    // The preset may schedule several staggered voices; disconnect the shared
    // panner only after the last main voice's onended.
    let remaining = 0;
    const voices = scheduleChirp(this.ctx, routed, name, {
      ...opts,
      onVoiceEnd: panner ? () => {
        remaining -= 1;
        if (remaining <= 0) { try { panner.disconnect(); } catch { /* noop */ } }
      } : null,
    });
    remaining = voices;
    return voices;
  }

  // Generic short synth blip (UI hover / confirm).
  blip({ from = 1200, to = from, dur = 0.03, gain = 0.03, type = 'sine', delay = 0, pan = 0 } = {}) {
    const ctx = this.ctx;
    if (!ctx || this.interrupted || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.02);
    osc.connect(env);
    const routed = this.pannedOut('sfx', pan);
    env.connect(routed);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
    osc.onended = () => {
      try { env.disconnect(); } catch { /* noop */ }
      if (this._isPanner(routed, 'sfx')) { try { routed.disconnect(); } catch { /* noop */ } }
    };
  }

  // A soft upward teleport sweep (GDD §12.2). `pan` places the station cue
  // left/right according to its angle from the centre camera (catalog
  // stationPanForCenter); 0 keeps the default centre routing.
  teleport({ pan = 0 } = {}) {
    this.blip({ from: 300, to: 900, dur: 0.25, gain: 0.05, type: 'sine', pan });
  }

  uiHover() { this.blip({ from: 1200, dur: 0.03, gain: 0.025 }); }
  uiTick() { this.playSample('tick', { volume: 0.55 }); this.blip({ from: 880, dur: 0.05, gain: 0.04 }); }
  uiConfirm() { this.playSample('confirm', { volume: 0.8 }); this.blip({ from: 880, to: 1320, dur: 0.09, gain: 0.05 }); }
  pinch() { this.playSample('pluck', { volume: 0.9 }); this.chirp('pop', { volume: 0.7 }); }
  hint() { this.chirp('hint'); this.playSample('hintChime', { volume: 0.85 }); }
  oops() { this.chirp('oops'); }
  giggle() { this.chirp('giggle'); this.playSample('pop', { volume: 0.5, rate: 1.1 }); }
  stepDing(step = 0) { this.playSample(`ding${(step % 4) + 1}`, { volume: 0.9 }); }
  complete() {
    this.chirp('celebrate');
    this.playSample('chimeTree', { volume: 0.9 });
    setTimeout(() => this.playSample('stinger', { volume: 0.8 }), 350);
  }
  certificate() { this.playSample('certBell', { volume: 0.9 }); }

  dispose() {
    try { this.ambienceSource?.stop(); } catch { /* noop */ }
    this.ctx?.close?.().catch(() => {});
    this.ctx = null;
  }
}
