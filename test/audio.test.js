import { describe, it, expect, vi } from 'vitest';
import { createAudio } from '../src/audio.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((k) => (map.has(k) ? map.get(k) : null)),
    setItem: vi.fn((k, v) => {
      map.set(k, String(v));
    }),
  };
}

function makeFakeAudioParam(initial = 0) {
  return {
    value: initial,
    setValueAtTime: vi.fn(function (v) {
      this.value = v;
    }),
    setTargetAtTime: vi.fn(function (v) {
      this.value = v;
    }),
    linearRampToValueAtTime: vi.fn(function (v) {
      this.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn(function (v) {
      this.value = v;
    }),
  };
}

function makeFakeAudioContextClass(state = 'suspended') {
  const created = {
    instances: 0,
    buffers: [],
    bufferSources: [],
    filters: [],
    gains: [],
    oscillators: [],
    resumed: 0,
  };

  class FakeAudioContext {
    constructor() {
      created.instances += 1;
      this.sampleRate = 48000;
      this.currentTime = 1.5;
      this.state = state;
      this.destination = { kind: 'destination', connect: vi.fn(), disconnect: vi.fn() };
    }

    resume() {
      created.resumed += 1;
      this.state = 'running';
      return Promise.resolve();
    }

    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      const buf = {
        channels,
        length,
        sampleRate,
        getChannelData: () => data,
      };
      created.buffers.push(buf);
      return buf;
    }

    createBufferSource() {
      const node = {
        kind: 'bufferSource',
        buffer: null,
        loop: false,
        onended: null,
        connections: [],
        connect: vi.fn(function (dest) {
          this.connections.push(dest);
          return dest;
        }),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      created.bufferSources.push(node);
      return node;
    }

    createBiquadFilter() {
      const node = {
        kind: 'biquadFilter',
        type: 'lowpass',
        frequency: makeFakeAudioParam(350),
        Q: makeFakeAudioParam(1),
        connections: [],
        connect: vi.fn(function (dest) {
          this.connections.push(dest);
          return dest;
        }),
        disconnect: vi.fn(),
      };
      created.filters.push(node);
      return node;
    }

    createGain() {
      const node = {
        kind: 'gain',
        gain: makeFakeAudioParam(1),
        connections: [],
        connect: vi.fn(function (dest) {
          this.connections.push(dest);
          return dest;
        }),
        disconnect: vi.fn(),
      };
      created.gains.push(node);
      return node;
    }

    createOscillator() {
      const node = {
        kind: 'oscillator',
        type: 'sine',
        frequency: makeFakeAudioParam(440),
        onended: null,
        connections: [],
        connect: vi.fn(function (dest) {
          this.connections.push(dest);
          return dest;
        }),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      created.oscillators.push(node);
      return node;
    }
  }

  return { FakeAudioContext, created };
}

describe('createAudio — unsupported environment', () => {
  it('reports supported=false and safely no-ops every method', () => {
    const storage = makeStorage({ sound: '1' });
    const audio = createAudio({ AudioContextCtor: null, storage });

    expect(audio.supported).toBe(false);
    expect(audio.enabled).toBe(false);

    audio.setEnabled(true);
    expect(audio.enabled).toBe(false);
    expect(storage.setItem).toHaveBeenCalledWith('sound', '0');

    expect(() => {
      audio.start();
      audio.setLevel(0.5);
      audio.stop();
      audio.startLatte();
      audio.setLatteMotion(0.5, 0.5);
      audio.stopLatte();
      audio.playPressureTick();
      audio.playPressureLock('perfect', 9);
      audio.playPressureLock('low', 4);
      audio.playPressureLock('overflow', 15);
      audio.playGrindCrunch(0.5);
      audio.playChime('perfect');
      audio.playChime('low');
      audio.playChime('overflow');
      audio.playLikePop();
    }).not.toThrow();
  });
});

describe('createAudio — preference persistence', () => {
  it('defaults to disabled and persists toggles under sound key', () => {
    const storage = makeStorage();
    const { FakeAudioContext, created } = makeFakeAudioContextClass();
    const audio = createAudio({ AudioContextCtor: FakeAudioContext, storage });

    expect(audio.supported).toBe(true);
    expect(audio.enabled).toBe(false);
    expect(storage.getItem).toHaveBeenCalledWith('sound');
    expect(created.instances).toBe(0);

    audio.setEnabled(true);
    expect(audio.enabled).toBe(true);
    expect(storage.setItem).toHaveBeenCalledWith('sound', '1');
    expect(created.instances).toBe(1);
    expect(created.resumed).toBe(1);

    audio.setEnabled(false);
    expect(audio.enabled).toBe(false);
    expect(storage.setItem).toHaveBeenCalledWith('sound', '0');
  });

  it('restores enabled=true from storage without eagerly creating AudioContext', () => {
    const storage = makeStorage({ sound: '1' });
    const { FakeAudioContext, created } = makeFakeAudioContextClass();
    const audio = createAudio({ AudioContextCtor: FakeAudioContext, storage });

    expect(audio.enabled).toBe(true);
    expect(created.instances).toBe(0);

    audio.start();
    expect(created.instances).toBe(1);
  });

  it('handles throwing storage gracefully', () => {
    const brokenStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const { FakeAudioContext } = makeFakeAudioContextClass();
    const audio = createAudio({ AudioContextCtor: FakeAudioContext, storage: brokenStorage });

    expect(audio.enabled).toBe(false);
    expect(() => audio.setEnabled(true)).not.toThrow();
    expect(audio.enabled).toBe(true);
  });
});

describe('createAudio — procedural sounds and node graph', () => {
  it('shares one noise buffer across pour and latte continuous channels', () => {
    const storage = makeStorage();
    const { FakeAudioContext, created } = makeFakeAudioContextClass();
    const audio = createAudio({ AudioContextCtor: FakeAudioContext, storage });
    audio.setEnabled(true);

    expect(created.buffers).toHaveLength(1);
    expect(created.bufferSources).toHaveLength(2);
    expect(created.bufferSources[0].buffer).toBe(created.buffers[0]);
    expect(created.bufferSources[1].buffer).toBe(created.buffers[0]);
    expect(created.bufferSources[0].loop).toBe(true);
    expect(created.bufferSources[1].loop).toBe(true);

    const pourFilter = created.filters[0];
    const pourGain = created.gains[0];
    const latteHp = created.filters[1];
    const latteFilter = created.filters[2];
    const latteGain = created.gains[1];

    expect(pourFilter.type).toBe('bandpass');
    expect(latteHp.type).toBe('highpass');
    expect(latteFilter.type).toBe('bandpass');

    // Pour controls
    audio.start();
    expect(pourGain.gain.setTargetAtTime).toHaveBeenCalledWith(0.12, 1.5, 0.04);

    for (const val of [-1, 0, 0.5, 1, 99]) {
      audio.setLevel(val);
    }
    const levelCalls = pourFilter.frequency.setTargetAtTime.mock.calls.map((c) => c[0]);
    expect(levelCalls).toEqual([380, 380, 1090, 1800, 1800]);

    // Latte controls
    audio.startLatte();
    expect(latteGain.gain.setTargetAtTime).toHaveBeenCalledWith(0.045, 1.5, 0.06);

    for (const val of [-1, 0, 0.5, 1, 15, 99]) {
      audio.setLatteMotion(val, val);
    }
    const latteFreqCalls = latteFilter.frequency.setTargetAtTime.mock.calls.map((c) => c[0]);
    const latteGainCalls = latteGain.gain.setTargetAtTime.mock.calls.map((c) => c[0]);
    for (const f of latteFreqCalls) {
      expect(f).toBeGreaterThanOrEqual(1100);
      expect(f).toBeLessThanOrEqual(2500);
    }
    for (const v of latteGainCalls) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(0.1001);
    }

    audio.stopLatte();
    expect(latteGain.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 1.5, 0.055);

    // stop() silences both channels
    audio.start();
    audio.startLatte();
    audio.stop();
    expect(pourGain.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 1.5, 0.03);
    expect(latteGain.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 1.5, 0.045);
  });

  it('creates and cleans up one-shot nodes for pressure, grind, chimes, and like pop', () => {
    const storage = makeStorage();
    const { FakeAudioContext, created } = makeFakeAudioContextClass('running');
    const audio = createAudio({ AudioContextCtor: FakeAudioContext, storage });
    audio.setEnabled(true);

    // Pressure tick
    audio.playPressureTick();
    expect(created.oscillators).toHaveLength(1);
    const tickOsc = created.oscillators[0];
    expect(tickOsc.type).toBe('sine');
    expect(tickOsc.frequency.setValueAtTime).toHaveBeenCalledWith(1400, 1.5);
    expect(typeof tickOsc.onended).toBe('function');
    tickOsc.onended();
    expect(tickOsc.disconnect).toHaveBeenCalledTimes(1);

    // Pressure lock across all outcomes and edge bar values
    const baseOscCount = created.oscillators.length;
    const baseSrcCount = created.bufferSources.length;
    audio.playPressureLock('perfect', 9);
    expect(created.oscillators.length).toBe(baseOscCount + 4); // valve click + 3-note arpeggio
    expect(created.bufferSources.length).toBe(baseSrcCount + 1); // espresso hiss

    const lockSrc = created.bufferSources[created.bufferSources.length - 1];
    expect(typeof lockSrc.onended).toBe('function');
    lockSrc.onended();
    expect(lockSrc.disconnect).toHaveBeenCalledTimes(1);

    for (const outcome of ['perfect', 'low', 'overflow']) {
      for (const bar of [-1, 0, 0.5, 1, 15, 99]) {
        expect(() => audio.playPressureLock(outcome, bar)).not.toThrow();
      }
    }

    // Grind crunch across edge progress values
    const grindSrcBefore = created.bufferSources.length;
    const grindOscBefore = created.oscillators.length;
    audio.playGrindCrunch(0.5);
    expect(created.bufferSources.length).toBe(grindSrcBefore + 4); // 4 staggered micro-bursts
    expect(created.oscillators.length).toBe(grindOscBefore + 1); // woody low thud
    for (const p of [-1, 0, 0.5, 1, 15, 99]) {
      expect(() => audio.playGrindCrunch(p)).not.toThrow();
    }

    // Chimes for each outcome
    const chimeBefore = created.oscillators.length;
    audio.playChime('perfect');
    expect(created.oscillators.length).toBe(chimeBefore + 3);
    audio.playChime('low');
    expect(created.oscillators.length).toBe(chimeBefore + 4);
    audio.playChime('overflow');
    expect(created.oscillators.length).toBe(chimeBefore + 5);
    expect(() => audio.playChime('unknown')).not.toThrow();

    // Like heart pop
    const popBefore = created.oscillators.length;
    audio.playLikePop();
    expect(created.oscillators.length).toBe(popBefore + 1);
    const popOsc = created.oscillators[created.oscillators.length - 1];
    expect(popOsc.frequency.setValueAtTime).toHaveBeenCalledWith(480, 1.5);
    expect(popOsc.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(820, 1.58);
    expect(typeof popOsc.onended).toBe('function');
    popOsc.onended();
    expect(popOsc.disconnect).toHaveBeenCalledTimes(1);
  });

  it('never creates nodes when disabled', () => {
    const storage = makeStorage();
    const { FakeAudioContext, created } = makeFakeAudioContextClass();
    const audio = createAudio({ AudioContextCtor: FakeAudioContext, storage });

    audio.start();
    audio.setLevel(0.5);
    audio.stop();
    audio.startLatte();
    audio.setLatteMotion(0.5, 0.5);
    audio.stopLatte();
    audio.playPressureTick();
    audio.playPressureLock('perfect', 9);
    audio.playGrindCrunch(0.5);
    audio.playChime('perfect');
    audio.playLikePop();

    expect(created.instances).toBe(0);
  });

  it('survives partial Web Audio mocks without throwing', () => {
    class MinimalCtx {
      constructor() {
        this.currentTime = 0;
        this.sampleRate = 22050;
        this.state = 'running';
        this.destination = {};
      }
      createBuffer(_c, len) {
        return { getChannelData: () => new Float32Array(len) };
      }
      createBufferSource() {
        return { connect() {}, start() {} };
      }
      createBiquadFilter() {
        return { type: 'bandpass', frequency: { value: 0 }, Q: { value: 1 }, connect() {} };
      }
      createGain() {
        return { gain: { value: 0 }, connect() {} };
      }
      createOscillator() {
        return { type: 'sine', frequency: { value: 0 }, connect() {}, start() {} };
      }
    }

    const audio = createAudio({ AudioContextCtor: MinimalCtx, storage: null });
    audio.setEnabled(true);
    expect(() => {
      audio.start();
      audio.setLevel(0.5);
      audio.startLatte();
      audio.setLatteMotion(0.7, 0.4);
      audio.playPressureTick();
      audio.playPressureLock('perfect', 9);
      audio.playGrindCrunch(0.3);
      audio.playChime('low');
      audio.playChime('overflow');
      audio.playLikePop();
      audio.stopLatte();
      audio.stop();
    }).not.toThrow();
  });
});
