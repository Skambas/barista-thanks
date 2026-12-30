/** Процедурний звук через Web Audio API без аудіофайлів. За замовчуванням вимкнено. */

const KEY = 'sound';

function getDefaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function getDefaultAudioContext() {
  try {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext || null;
  } catch {
    return null;
  }
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function setParam(param, value, time) {
  if (!param) return;
  try {
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(value, time);
    else param.value = value;
  } catch {
    /* часткова реалізація Web Audio */
  }
}

function setTarget(param, value, time, timeConstant) {
  if (!param) return;
  try {
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, time, timeConstant);
    else param.value = value;
  } catch {
    /* часткова реалізація Web Audio */
  }
}

function rampLinear(param, value, endTime) {
  if (!param) return;
  try {
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(value, endTime);
    } else {
      param.value = value;
    }
  } catch {
    /* часткова реалізація Web Audio */
  }
}

function rampExp(param, value, endTime) {
  if (!param) return;
  const safe = Math.max(0.0001, value);
  try {
    if (typeof param.exponentialRampToValueAtTime === 'function') {
      param.exponentialRampToValueAtTime(safe, endTime);
    } else {
      param.value = safe;
    }
  } catch {
    /* часткова реалізація Web Audio */
  }
}

function connectChain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) {
    nodes[i].connect(nodes[i + 1]);
  }
}

function safeDisconnect(...nodes) {
  for (const node of nodes) {
    try {
      if (node && typeof node.disconnect === 'function') node.disconnect();
    } catch {
      /* вузол уже від'єднано */
    }
  }
}

function bindCleanup(source, nodes) {
  try {
    source.onended = () => safeDisconnect(...nodes);
  } catch {
    /* часткова реалізація Web Audio */
  }
}

function startSource(source, when, offset) {
  try {
    if (offset !== undefined) source.start(when, offset);
    else source.start(when);
  } catch {
    /* часткова реалізація Web Audio */
  }
}

function stopSource(source, when) {
  try {
    if (typeof source.stop === 'function') source.stop(when);
  } catch {
    /* часткова реалізація Web Audio */
  }
}

export function createAudio({ AudioContextCtor, storage } = {}) {
  const Ctx = AudioContextCtor !== undefined ? AudioContextCtor : getDefaultAudioContext();
  const store = storage !== undefined ? storage : getDefaultStorage();
  const supported = Boolean(Ctx);

  function readPref() {
    if (!store) return false;
    try {
      return store.getItem(KEY) === '1';
    } catch {
      return false;
    }
  }

  function writePref(on) {
    if (!store) return;
    try {
      store.setItem(KEY, on ? '1' : '0');
    } catch {
      /* приватний режим */
    }
  }

  let enabled = supported && readPref();
  let ctx = null;
  let noiseBuffer = null;

  // Безперервний канал наливання
  let pourFilter = null;
  let pourGain = null;

  // Безперервний канал спінювання мікропіни для лате-арту
  let latteFilter = null;
  let latteGain = null;

  // Контекст створюємо лише в обробнику жесту (вимога iOS/Chrome)
  function ensure() {
    if (!supported) return false;
    if (!ctx) {
      try {
        ctx = new Ctx();
        const sampleRate = ctx.sampleRate || 44100;
        noiseBuffer = ctx.createBuffer(1, sampleRate * 2, sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

        // Канал наливання кави (bandpass 380Hz -> 1800Hz)
        const pourSrc = ctx.createBufferSource();
        pourSrc.buffer = noiseBuffer;
        pourSrc.loop = true;
        pourFilter = ctx.createBiquadFilter();
        pourFilter.type = 'bandpass';
        pourFilter.frequency.value = 380;
        pourFilter.Q.value = 0.9;
        pourGain = ctx.createGain();
        pourGain.gain.value = 0;
        connectChain(pourSrc, pourFilter, pourGain, ctx.destination);
        pourSrc.start();

        // Окремий канал мікропіни для лате-арту зі спільним noiseBuffer
        const latteSrc = ctx.createBufferSource();
        latteSrc.buffer = noiseBuffer;
        latteSrc.loop = true;
        const latteHp = ctx.createBiquadFilter();
        latteHp.type = 'highpass';
        latteHp.frequency.value = 650;
        latteHp.Q.value = 0.7;
        latteFilter = ctx.createBiquadFilter();
        latteFilter.type = 'bandpass';
        latteFilter.frequency.value = 1100;
        latteFilter.Q.value = 1.2;
        latteGain = ctx.createGain();
        latteGain.gain.value = 0;
        connectChain(latteSrc, latteHp, latteFilter, latteGain, ctx.destination);
        latteSrc.start();
      } catch {
        ctx = null;
        noiseBuffer = null;
        pourFilter = null;
        pourGain = null;
        latteFilter = null;
        latteGain = null;
        return false;
      }
    }
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      /* ігноруємо відхилення autoplay */
    }
    return true;
  }

  function scheduleChime(outcome, startTime) {
    if (!ctx || !enabled) return;
    if (outcome === 'perfect') {
      const notes = [523.25, 659.25, 783.99];
      for (let i = 0; i < notes.length; i++) {
        const t = startTime + i * 0.075;
        const dur = i === notes.length - 1 ? 0.38 : 0.3;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
        setParam(osc.frequency, notes[i], t);
        setParam(g.gain, 0.0001, t);
        rampLinear(g.gain, i === notes.length - 1 ? 0.055 : 0.07, t + 0.012);
        rampExp(g.gain, 0.0001, t + dur);
        connectChain(osc, g, ctx.destination);
        bindCleanup(osc, [osc, g]);
        startSource(osc, t);
        stopSource(osc, t + dur + 0.01);
      }
      return;
    }
    if (outcome === 'low') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      setParam(osc.frequency, 440, startTime);
      setParam(g.gain, 0.0001, startTime);
      rampLinear(g.gain, 0.055, startTime + 0.012);
      rampExp(g.gain, 0.0001, startTime + 0.26);
      connectChain(osc, g, ctx.destination);
      bindCleanup(osc, [osc, g]);
      startSource(osc, startTime);
      stopSource(osc, startTime + 0.27);
      return;
    }
    if (outcome === 'overflow') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      setParam(osc.frequency, 520, startTime);
      rampExp(osc.frequency, 310, startTime + 0.22);
      setParam(g.gain, 0.0001, startTime);
      rampLinear(g.gain, 0.055, startTime + 0.01);
      rampExp(g.gain, 0.0001, startTime + 0.22);
      connectChain(osc, g, ctx.destination);
      bindCleanup(osc, [osc, g]);
      startSource(osc, startTime);
      stopSource(osc, startTime + 0.23);
    }
  }

  return {
    supported,
    get enabled() {
      return enabled;
    },
    setEnabled(on) {
      enabled = supported && Boolean(on);
      writePref(enabled);
      if (enabled) ensure();
      else this.stop();
    },

    // --- Наливання кави ---
    start() {
      if (!enabled || !ensure()) return;
      setTarget(pourGain.gain, 0.12, ctx.currentTime, 0.04);
    },
    /** Чим повніша склянка, тим вищий тон, як у справжньому наливанні (380Hz -> 1800Hz). */
    setLevel(level) {
      if (!ctx || !enabled || !pourFilter) return;
      setTarget(pourFilter.frequency, 380 + clamp01(level) * 1420, ctx.currentTime, 0.05);
    },
    stop() {
      if (!ctx) return;
      const now = ctx.currentTime;
      if (pourGain) setTarget(pourGain.gain, 0, now, 0.03);
      if (latteGain) setTarget(latteGain.gain, 0, now, 0.045);
    },

    // --- Лате-арт: оксамитова мікропіна ---
    startLatte() {
      if (!enabled || !ensure()) return;
      const now = ctx.currentTime;
      setTarget(latteFilter.frequency, 1100, now, 0.06);
      setTarget(latteGain.gain, 0.045, now, 0.06);
    },
    setLatteMotion(speed = 0, progress = 0) {
      if (!ctx || !enabled || !latteFilter || !latteGain) return;
      const s = clamp01(speed);
      const p = clamp01(progress);
      const now = ctx.currentTime;
      const freq = 1100 + clamp01(p * 0.7 + s * 0.3) * 1400;
      const vol = 0.045 + clamp01(s * 0.75 + p * 0.25) * 0.055;
      setTarget(latteFilter.frequency, freq, now, 0.05);
      setTarget(latteGain.gain, vol, now, 0.05);
    },
    stopLatte() {
      if (!ctx || !latteGain) return;
      setTarget(latteGain.gain, 0, ctx.currentTime, 0.055);
    },

    // --- Еспресо 9 бар ---
    playPressureTick() {
      if (!enabled || !ensure()) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      setParam(osc.frequency, 1400, now);
      setParam(g.gain, 0.0001, now);
      rampLinear(g.gain, 0.025, now + 0.003);
      rampExp(g.gain, 0.0001, now + 0.018);
      connectChain(osc, g, ctx.destination);
      bindCleanup(osc, [osc, g]);
      startSource(osc, now);
      stopSource(osc, now + 0.022);
    },
    playPressureLock(outcome, bar = 9) {
      if (!enabled || !ensure()) return;
      const now = ctx.currentTime;
      const ratio = clamp01((bar ?? 9) / 15);

      // Тонкий металевий клац клапана
      const click = ctx.createOscillator();
      const clickGain = ctx.createGain();
      click.type = 'triangle';
      setParam(click.frequency, 1800 + ratio * 600, now);
      rampExp(click.frequency, 620, now + 0.028);
      setParam(clickGain.gain, 0.0001, now);
      rampLinear(clickGain.gain, 0.045, now + 0.002);
      rampExp(clickGain.gain, 0.0001, now + 0.032);
      connectChain(click, clickGain, ctx.destination);
      bindCleanup(click, [click, clickGain]);
      startSource(click, now);
      stopSource(click, now + 0.036);

      // Пружний свист тиску еспресо (240ms)
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      const centerFreq = 900 + ratio * 1700;
      setParam(bp.frequency, centerFreq, now);
      rampExp(bp.frequency, Math.max(550, centerFreq * 0.65), now + 0.24);
      const hissGain = ctx.createGain();
      setParam(hissGain.gain, 0.0001, now);
      rampLinear(hissGain.gain, 0.085, now + 0.012);
      rampExp(hissGain.gain, 0.0001, now + 0.24);
      connectChain(src, bp, hissGain, ctx.destination);
      bindCleanup(src, [src, bp, hissGain]);
      startSource(src, now, Math.random() * 1.2);
      stopSource(src, now + 0.25);

      scheduleChime(outcome, now + 0.14);
    },

    // --- Кавомолка: хрускіт жорен ---
    playGrindCrunch(progress = 0) {
      if (!enabled || !ensure()) return;
      const now = ctx.currentTime;
      const baseFreq = 650 + clamp01(progress) * 1100;
      const offsets = [0, 0.028, 0.056, 0.084];

      for (let i = 0; i < offsets.length; i++) {
        const t = now + offsets[i];
        const dur = 0.024;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2.2;
        const jitter = (i % 2 === 0 ? 1 : -1) * (40 + i * 25);
        setParam(bp.frequency, Math.max(300, baseFreq + jitter), t);
        const g = ctx.createGain();
        setParam(g.gain, 0.0001, t);
        rampLinear(g.gain, 0.075 - i * 0.008, t + 0.003);
        rampExp(g.gain, 0.0001, t + dur);
        connectChain(src, bp, g, ctx.destination);
        bindCleanup(src, [src, bp, g]);
        startSource(src, t, Math.random() * 1.5);
        stopSource(src, t + dur + 0.004);
      }

      // М'який дерев'яний стукіт корпусу (170Hz -> 95Hz, 35ms)
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'sine';
      setParam(thud.frequency, 170, now);
      rampExp(thud.frequency, 95, now + 0.035);
      setParam(thudGain.gain, 0.0001, now);
      rampLinear(thudGain.gain, 0.055, now + 0.004);
      rampExp(thudGain.gain, 0.0001, now + 0.035);
      connectChain(thud, thudGain, ctx.destination);
      bindCleanup(thud, [thud, thudGain]);
      startSource(thud, now);
      stopSource(thud, now + 0.04);
    },

    // --- Музичний дзвіночок результату ---
    playChime(outcome) {
      if (!enabled || !ensure()) return;
      scheduleChime(outcome, ctx.currentTime);
    },

    // --- Краплинка лайку ---
    playLikePop() {
      if (!enabled || !ensure()) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      setParam(osc.frequency, 480, now);
      rampExp(osc.frequency, 820, now + 0.08);
      setParam(g.gain, 0.0001, now);
      rampLinear(g.gain, 0.05, now + 0.008);
      rampExp(g.gain, 0.0001, now + 0.09);
      connectChain(osc, g, ctx.destination);
      bindCleanup(osc, [osc, g]);
      startSource(osc, now);
      stopSource(osc, now + 0.095);
    },
  };
}
