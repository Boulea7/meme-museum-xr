import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemeAudio, scheduleChirp, CHIRP_PRESETS, clampPan } from '../web/audio.mjs';

// Minimal Web Audio graph mock: records oscillator/gain construction so the
// synthesized blob voices can be tested without a real AudioContext.
function makeMockAudioContext() {
  const calls = { oscillators: 0, starts: 0, stops: 0, gains: 0, filters: 0, suspends: 0, resumes: 0, panners: 0, pannerParams: [] };
  const param = (value = 0) => ({
    value,
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
  });
  function node(kind) {
    const n = {
      kind,
      connect() { return n; },
      disconnect() {},
      gain: param(1),
      frequency: param(440),
      type: 'sine',
      threshold: param(0),
      ratio: param(0),
      attack: param(0),
      release: param(0),
      start() { calls.starts += 1; },
      stop() { calls.stops += 1; },
    };
    return n;
  }
  const ctx = {
    currentTime: 0,
    state: 'running',
    destination: {},
    calls,
    createGain() { calls.gains += 1; return node('gain'); },
    createOscillator() { calls.oscillators += 1; return node('osc'); },
    createBiquadFilter() { calls.filters += 1; return node('filter'); },
    createStereoPanner() {
      calls.panners += 1;
      const n = node('stereo-panner');
      n.pan = param(0);
      calls.pannerParams.push(n.pan);
      return n;
    },
    createBufferSource() { return node('buffer-source'); },
    createBuffer() { return { getChannelData: () => new Float32Array(8) }; },
    decodeAudioData: async () => ({ duration: 1, numberOfChannels: 1, length: 8, sampleRate: 44100 }),
    async resume() { calls.resumes += 1; this.state = 'running'; },
    async suspend() { calls.suspends += 1; this.state = 'suspended'; },
  };
  return ctx;
}

test('scheduleChirp schedules one oscillator per preset voice with envelopes', () => {
  const ctx = makeMockAudioContext();
  const out = ctx.createGain();
  const voices = scheduleChirp(ctx, out, 'giggle');
  assert.equal(voices, CHIRP_PRESETS.giggle.length);
  // 4 main oscillators + one vibrato LFO per giggle voice.
  assert.equal(ctx.calls.oscillators, CHIRP_PRESETS.giggle.length * 2);
  assert.equal(ctx.calls.starts, ctx.calls.oscillators);
  assert.equal(ctx.calls.filters, CHIRP_PRESETS.giggle.length); // lowpass per voice
  assert.equal(scheduleChirp(ctx, out, 'unknown'), 0);
  assert.equal(scheduleChirp(null, out, 'pop'), 0);
});

test('every chirp preset is schedulable', () => {
  const ctx = makeMockAudioContext();
  const out = ctx.createGain();
  for (const name of Object.keys(CHIRP_PRESETS)) {
    const before = ctx.calls.oscillators;
    const n = scheduleChirp(ctx, out, name);
    assert.ok(n >= 1, name);
    assert.ok(ctx.calls.oscillators > before, name);
  }
});

test('MemeAudio builds buses on unlock, routes chirps and applies volumes', async () => {
  const ctx = makeMockAudioContext();
  const audio = new MemeAudio({
    AudioContextCtor: class { constructor() { return ctx; } },
    fetchImpl: async () => { throw new Error('offline test'); },
  });
  assert.equal(audio.supported, true);
  await audio.unlock();
  assert.equal(audio.ctx, ctx);
  assert.ok(audio.master);
  assert.ok(audio.buses.sfx && audio.buses.ambience && audio.buses.music);
  assert.equal(audio.chirp('hint'), 2);
  audio.setVolumes({ masterVolume: 0.4, sfxVolume: 0.7 });
  assert.equal(audio.volumes.masterVolume, 0.4);
  // Missing sample buffers are safe no-ops.
  assert.doesNotThrow(() => audio.playSample('tick'));
  assert.doesNotThrow(() => audio.uiHover());
});

test('interrupt suspends the context and suppresses voices until a user resume', async () => {
  const ctx = makeMockAudioContext();
  const audio = new MemeAudio({
    AudioContextCtor: class { constructor() { return ctx; } },
    fetchImpl: async () => { throw new Error('offline test'); },
  });
  await audio.unlock();
  audio.interrupt();
  assert.equal(audio.interrupted, true);
  assert.equal(ctx.calls.suspends, 1);
  assert.equal(audio.chirp('pop'), 0);
  await audio.resumeByUser();
  assert.equal(audio.interrupted, false);
  assert.equal(audio.chirp('pop'), 1);
});

test('setPaused suspends and resumes without the interrupt flag', async () => {
  const ctx = makeMockAudioContext();
  const audio = new MemeAudio({
    AudioContextCtor: class { constructor() { return ctx; } },
    fetchImpl: async () => { throw new Error('offline test'); },
  });
  await audio.unlock();
  await audio.setPaused(true);
  assert.equal(ctx.state, 'suspended');
  await audio.setPaused(false);
  assert.equal(ctx.state, 'running');
  assert.equal(audio.interrupted, false);
});

test('clampPan bounds values to [-1, 1] and treats non-finite as centre', () => {
  assert.equal(clampPan(0.5), 0.5);
  assert.equal(clampPan(2), 1);
  assert.equal(clampPan(-2), -1);
  assert.equal(clampPan(1), 1);
  assert.equal(clampPan(-1), -1);
  assert.equal(clampPan(Number.NaN), 0);
  assert.equal(clampPan(undefined), 0);
});

test('panned chirp/blip route through one StereoPanner with clamped pan values', async () => {
  const ctx = makeMockAudioContext();
  const audio = new MemeAudio({
    AudioContextCtor: class { constructor() { return ctx; } },
    fetchImpl: async () => { throw new Error('offline test'); },
  });
  await audio.unlock();

  // 'pop' is a single-voice preset: exactly one panner for pan 0.5.
  assert.equal(audio.chirp('pop', { pan: 0.5 }), 1);
  assert.equal(ctx.calls.panners, 1);
  assert.ok(Math.abs(ctx.calls.pannerParams[0].value - 0.5) < 1e-9);

  // Out-of-range pans are clamped at the panner parameter.
  audio.chirp('pop', { pan: 2 });
  assert.equal(ctx.calls.pannerParams.at(-1).value, 1);
  audio.chirp('pop', { pan: -2 });
  assert.equal(ctx.calls.pannerParams.at(-1).value, -1);

  // pan 0 and omitted pan never create a panner (unpanned node graph unchanged).
  const pannersBefore = ctx.calls.panners;
  audio.chirp('pop', { pan: 0 });
  audio.chirp('pop');
  assert.equal(ctx.calls.panners, pannersBefore);

  // The teleport sweep is a blip and carries the station pan through the same route.
  audio.teleport({ pan: 0.25 });
  assert.equal(ctx.calls.panners, pannersBefore + 1);
  assert.ok(Math.abs(ctx.calls.pannerParams.at(-1).value - 0.25) < 1e-9);
  // Default teleport (no pan) stays centre and creates no panner.
  audio.teleport();
  assert.equal(ctx.calls.panners, pannersBefore + 1);
});

test('panned routing degrades to the bus when StereoPanner is unavailable', async () => {
  const ctx = makeMockAudioContext();
  delete ctx.createStereoPanner;
  const audio = new MemeAudio({
    AudioContextCtor: class { constructor() { return ctx; } },
    fetchImpl: async () => { throw new Error('offline test'); },
  });
  await audio.unlock();
  assert.doesNotThrow(() => audio.chirp('pop', { pan: 0.5 }));
  assert.doesNotThrow(() => audio.blip({ pan: 0.5 }));
  assert.doesNotThrow(() => audio.teleport({ pan: -0.5 }));
  assert.equal(ctx.calls.panners, 0);
});
