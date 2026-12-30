import { GRIND, GRIND_MESSAGES, GRIND_TEXT, createGrindSession } from './grind-logic.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_SIZE = 220;
const FINISH_DELAY_MS = 1100;
const AUDIO_BURST_MS = 110;
const MOUND_TRAVEL_PX = 66;
const HAPTICS = { tap: 12, perfect: 30, low: 20, overflow: [40, 60, 40] };

const BEANS = [
  { cx: 88, cy: 58, rx: 6.5, ry: 4.2, rot: -18, fill: '#4a2b17' },
  { cx: 100, cy: 56, rx: 7, ry: 4.5, rot: 12, fill: '#5c371e' },
  { cx: 112, cy: 57, rx: 6.8, ry: 4.3, rot: -10, fill: '#3e2311' },
  { cx: 124, cy: 56, rx: 6.6, ry: 4.2, rot: 22, fill: '#52301a' },
  { cx: 134, cy: 59, rx: 6.2, ry: 4, rot: -26, fill: '#472814' },
];

const DUST_SPECS = [
  { cx: 98, cy: 128, r: 1.8, fill: '#4a2c18' },
  { cx: 105, cy: 134, r: 2.1, fill: '#5e3921' },
  { cx: 111, cy: 126, r: 1.7, fill: '#361e10' },
  { cx: 116, cy: 136, r: 2, fill: '#4a2c18' },
  { cx: 122, cy: 130, r: 1.6, fill: '#5e3921' },
];

function vibrate(pattern) {
  try {
    if ('vibrate' in navigator) navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function prefersReducedMotion() {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

function buildGrinderSvg() {
  const svg = el('svg', {
    class: 'grind-svg',
    viewBox: `0 0 ${VIEW_SIZE} ${VIEW_SIZE}`,
    'aria-hidden': 'true',
  });

  // Градієнти та маска скляної баночки
  const defs = el('defs');

  const jarClip = el('clipPath', { id: 'grind-jar-clip' });
  jarClip.append(el('rect', { x: 72, y: 116, width: 76, height: 84, rx: 16 }));

  const brassGrad = el('linearGradient', { id: 'grind-brass-grad', x1: 0, y1: 0, x2: 1, y2: 0 });
  brassGrad.append(
    el('stop', { offset: '0%', 'stop-color': '#9b6b2f' }),
    el('stop', { offset: '28%', 'stop-color': '#e8be74' }),
    el('stop', { offset: '55%', 'stop-color': '#c79144' }),
    el('stop', { offset: '82%', 'stop-color': '#ddb064' }),
    el('stop', { offset: '100%', 'stop-color': '#7f531f' }),
  );

  const woodGrad = el('linearGradient', { id: 'grind-wood-grad', x1: 0, y1: 0, x2: 1, y2: 0 });
  woodGrad.append(
    el('stop', { offset: '0%', 'stop-color': '#6f4628' }),
    el('stop', { offset: '32%', 'stop-color': '#b07a4e' }),
    el('stop', { offset: '68%', 'stop-color': '#9e6b43' }),
    el('stop', { offset: '100%', 'stop-color': '#5c381f' }),
  );

  const coffeeGrad = el('linearGradient', { id: 'grind-coffee-grad', x1: 0, y1: 0, x2: 0, y2: 1 });
  coffeeGrad.append(
    el('stop', { offset: '0%', 'stop-color': '#633d23' }),
    el('stop', { offset: '38%', 'stop-color': '#3f2414' }),
    el('stop', { offset: '100%', 'stop-color': '#26140a' }),
  );

  defs.append(jarClip, brassGrad, woodGrad, coffeeGrad);
  svg.append(defs);

  // М’яка тінь під баночкою
  svg.append(
    el('ellipse', {
      cx: 110,
      cy: 201,
      rx: 44,
      ry: 5,
      fill: 'rgba(26, 15, 9, 0.28)',
    }),
  );

  // Фон скляної баночки
  svg.append(
    el('rect', {
      x: 72,
      y: 116,
      width: 76,
      height: 84,
      rx: 16,
      fill: 'rgba(241, 232, 214, 0.14)',
    }),
  );

  // Вміст баночки всередині clipPath
  const jarInner = el('g', { 'clip-path': 'url(#grind-jar-clip)' });

  const dustNodes = DUST_SPECS.map((d) => {
    const node = el('circle', {
      class: 'grind-dust',
      cx: d.cx,
      cy: d.cy,
      r: d.r,
      fill: d.fill,
      opacity: 0,
    });
    jarInner.append(node);
    return node;
  });

  const mound = el('path', {
    class: 'grind-mound',
    d: 'M68 150 Q90 137 110 134 Q130 137 152 150 L152 222 L68 222 Z',
    fill: 'url(#grind-coffee-grad)',
  });
  mound.style.transform = `translateY(${MOUND_TRAVEL_PX}px)`;
  jarInner.append(mound);

  svg.append(jarInner);

  // Скляний контур та відблиск баночки
  svg.append(
    el('rect', {
      x: 72,
      y: 116,
      width: 76,
      height: 84,
      rx: 16,
      fill: 'none',
      stroke: 'rgba(241, 232, 214, 0.62)',
      'stroke-width': 2.4,
    }),
    el('rect', {
      x: 81,
      y: 127,
      width: 5.5,
      height: 54,
      rx: 2.75,
      fill: 'rgba(255, 255, 255, 0.2)',
    }),
    el('line', {
      x1: 127,
      y1: 148,
      x2: 138,
      y2: 148,
      stroke: 'rgba(241, 232, 214, 0.36)',
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
    }),
    el('line', {
      x1: 130,
      y1: 166,
      x2: 138,
      y2: 166,
      stroke: 'rgba(241, 232, 214, 0.32)',
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
    }),
  );

  // Дерев’яний комір кавомолки
  svg.append(
    el('rect', {
      x: 68,
      y: 111,
      width: 84,
      height: 9,
      rx: 4,
      fill: '#6f4628',
      stroke: '#4a2d18',
      'stroke-width': 1.4,
    }),
    el('rect', {
      x: 64,
      y: 88,
      width: 92,
      height: 26,
      rx: 8,
      fill: 'url(#grind-wood-grad)',
      stroke: '#4a2d18',
      'stroke-width': 1.6,
    }),
    el('circle', {
      cx: 110,
      cy: 101,
      r: 4.2,
      fill: '#d9a452',
      stroke: '#6f4628',
      'stroke-width': 1.2,
    }),
  );

  // Зерна в латунній лійці (малюємо перед обідком, щоб акуратно западали всередину)
  const beans = BEANS.map((b) => {
    const bean = el('ellipse', {
      class: 'grind-bean',
      cx: b.cx,
      cy: b.cy,
      rx: b.rx,
      ry: b.ry,
      fill: b.fill,
      stroke: '#2b170b',
      'stroke-width': 1,
      transform: `rotate(${b.rot} ${b.cx} ${b.cy})`,
    });
    bean.style.transformBox = 'fill-box';
    bean.style.transformOrigin = 'center';
    svg.append(bean);
    return bean;
  });

  // Тепла латунна воронка зверху
  svg.append(
    el('path', {
      d: 'M62 60 L158 60 L138 88 L82 88 Z',
      fill: 'url(#grind-brass-grad)',
      stroke: '#6e471a',
      'stroke-width': 1.6,
      'stroke-linejoin': 'round',
    }),
    el('rect', {
      x: 58,
      y: 56,
      width: 104,
      height: 6.5,
      rx: 3.25,
      fill: 'url(#grind-brass-grad)',
      stroke: '#6e471a',
      'stroke-width': 1.4,
    }),
  );

  // Ручка з дерев’яною голівкою, що обертається навколо (110, 56)
  const crank = el('g', { class: 'grind-crank' });
  crank.style.transformOrigin = '110px 56px';
  crank.style.transform = 'rotate(0deg)';
  crank.append(
    el('rect', {
      x: 110,
      y: 52.5,
      width: 38,
      height: 7,
      rx: 3.5,
      fill: '#6f4628',
      stroke: '#3c2414',
      'stroke-width': 1.4,
    }),
    el('circle', {
      cx: 148,
      cy: 56,
      r: 8.5,
      fill: '#9e6b43',
      stroke: '#4a2d18',
      'stroke-width': 1.6,
    }),
    el('ellipse', {
      cx: 145.5,
      cy: 53.5,
      rx: 2.8,
      ry: 1.8,
      fill: 'rgba(255, 232, 200, 0.35)',
    }),
    el('circle', {
      cx: 110,
      cy: 56,
      r: 6.8,
      fill: '#d9a452',
      stroke: '#6e471a',
      'stroke-width': 1.4,
    }),
    el('circle', {
      cx: 110,
      cy: 56,
      r: 2.6,
      fill: '#6e471a',
    }),
  );
  svg.append(crank);

  // Акуратний лічильник під баночкою
  const counter = el('text', {
    class: 'grind-count',
    x: 110,
    y: 216,
    'text-anchor': 'middle',
    fill: 'rgba(241, 232, 214, 0.78)',
    'font-size': 12,
    'font-weight': 500,
  });
  counter.textContent = `0/${GRIND.targetTaps}`;
  svg.append(counter);

  return { svg, crank, mound, beans, dustNodes, counter };
}

export function createGrindGame({ stage, hint, audio, onFinish }) {
  const ac = new AbortController();
  const { signal } = ac;
  const session = createGrindSession();
  const ui = buildGrinderSvg();
  stage.replaceChildren(ui.svg);

  let currentAngle = 0;
  let finished = false;
  let crankRaf = 0;
  let prevCrankT = 0;
  let autoRaf = 0;
  let prevAutoT = 0;
  let autoHolding = false;
  let autoLastTaps = 0;
  let settleTimer = 0;
  let idleTimer = 0;
  let audioTimer = 0;
  let finishTimer = 0;

  const setHint = (text) => {
    hint.textContent = text;
  };

  function clearFeedbackTimers() {
    clearTimeout(settleTimer);
    clearTimeout(idleTimer);
    settleTimer = 0;
    idleTimer = 0;
  }

  function stopAudioBurst() {
    clearTimeout(audioTimer);
    audioTimer = 0;
    audio.stop();
  }

  function playCrunch(progress) {
    if (typeof audio?.playGrindCrunch === 'function') {
      audio.playGrindCrunch(progress);
      return;
    }
    clearTimeout(audioTimer);
    audio.start();
    audio.setLevel(0.2 + progress * 0.8);
    audioTimer = setTimeout(() => {
      audioTimer = 0;
      audio.stop();
    }, AUDIO_BURST_MS);
  }

  function pulseDust() {
    for (const node of ui.dustNodes) node.classList.remove('is-dusting');
    if (ui.dustNodes.length > 0) void ui.dustNodes[0].getBoundingClientRect();
    for (const node of ui.dustNodes) node.classList.add('is-dusting');
  }

  function renderVisuals(snap) {
    ui.counter.textContent = `${snap.taps}/${GRIND.targetTaps}`;

    const extra = Math.max(0, snap.taps - GRIND.targetTaps) * 0.04;
    const fill = Math.min(1.16, snap.progress + extra);
    const moundY = (1 - fill) * MOUND_TRAVEL_PX;
    ui.mound.style.transform = `translateY(${moundY.toFixed(1)}px)`;

    ui.beans.forEach((bean, i) => {
      const t = Math.max(0, Math.min(1, (snap.progress - i * 0.16) / 0.28));
      bean.style.opacity = (1 - t).toFixed(2);
      bean.style.transform = `translateY(${(t * 16).toFixed(1)}px) scale(${(1 - t * 0.35).toFixed(2)})`;
    });
  }

  function crankTick(t) {
    crankRaf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (t - prevCrankT) / 1000));
    prevCrankT = t;
    const target = session.snapshot().targetAngle;
    const diff = target - currentAngle;
    if (Math.abs(diff) < 0.3) {
      currentAngle = target;
      ui.crank.style.transform = `rotate(${currentAngle.toFixed(1)}deg)`;
      return;
    }
    const factor = 1 - Math.exp(-14 * dt);
    currentAngle += diff * factor;
    ui.crank.style.transform = `rotate(${currentAngle.toFixed(1)}deg)`;
    crankRaf = requestAnimationFrame(crankTick);
  }

  function startCrankRaf() {
    if (prefersReducedMotion()) {
      currentAngle = session.snapshot().targetAngle;
      ui.crank.style.transform = `rotate(${currentAngle.toFixed(1)}deg)`;
      return;
    }
    if (!crankRaf) {
      prevCrankT = performance.now();
      crankRaf = requestAnimationFrame(crankTick);
    }
  }

  function stopAuto() {
    autoHolding = false;
    cancelAnimationFrame(autoRaf);
    autoRaf = 0;
  }

  function finish() {
    if (finished) return;
    finished = true;
    clearFeedbackTimers();
    stopAuto();
    stopAudioBurst();
    stage.classList.add('grind-done');

    const outcome = session.outcome();
    const message = GRIND_MESSAGES[outcome];
    vibrate(HAPTICS[outcome]);
    setHint(message);
    finishTimer = setTimeout(() => {
      finishTimer = 0;
      onFinish({ outcome, message });
    }, FINISH_DELAY_MS);
  }

  function applyTap(snap) {
    clearFeedbackTimers();
    renderVisuals(snap);
    startCrankRaf();
    pulseDust();
    vibrate(HAPTICS.tap);
    playCrunch(snap.progress);

    if (snap.overGround) {
      finish();
    } else if (snap.ready) {
      setHint(GRIND_TEXT.ready);
      settleTimer = setTimeout(() => {
        settleTimer = 0;
        finish();
      }, GRIND.settleMs);
    } else if (snap.canIdleFinish) {
      setHint(GRIND_TEXT.grinding);
      idleTimer = setTimeout(() => {
        idleTimer = 0;
        finish();
      }, GRIND.idleFinishMs);
    } else {
      setHint(GRIND_TEXT.grinding);
    }
  }

  function autoTick(t) {
    autoRaf = 0;
    if (!autoHolding || finished) return;
    const dt = Math.min(0.05, Math.max(0, (t - prevAutoT) / 1000));
    prevAutoT = t;
    const snap = session.advanceAuto(dt);
    if (snap.taps !== autoLastTaps) {
      autoLastTaps = snap.taps;
      applyTap(snap);
    }
    if (snap.ready || finished) {
      autoHolding = false;
      return;
    }
    autoRaf = requestAnimationFrame(autoTick);
  }

  function abort() {
    clearFeedbackTimers();
    clearTimeout(finishTimer);
    finishTimer = 0;
    stopAuto();
    cancelAnimationFrame(crankRaf);
    crankRaf = 0;
    stopAudioBurst();
  }

  function reset() {
    abort();
    finished = false;
    stage.classList.remove('grind-done');
    const snap = session.reset();
    currentAngle = 0;
    autoLastTaps = 0;
    ui.crank.style.transform = 'rotate(0deg)';
    for (const node of ui.dustNodes) node.classList.remove('is-dusting');
    renderVisuals(snap);
    setHint(GRIND_TEXT.idle);
  }

  function destroy() {
    abort();
    ac.abort();
    stage.classList.remove('grind-done');
    stage.replaceChildren();
  }

  // ---- Вказівник / дотик ----
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (finished || e.button !== 0) return;
      e.preventDefault();
      applyTap(session.tap());
    },
    { signal },
  );

  // ---- Захист від системних жестів (iOS Safari, Android) ----
  for (const ev of ['contextmenu', 'dblclick', 'dragstart', 'selectstart']) {
    stage.addEventListener(ev, (e) => e.preventDefault(), { signal });
  }
  stage.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false, signal });

  // ---- Клавіатура: тап або утримання Space / Enter ----
  stage.addEventListener(
    'keydown',
    (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !finished) {
        e.preventDefault();
        const snap = session.tap();
        applyTap(snap);
        if (!finished && !snap.ready && !autoHolding) {
          autoHolding = true;
          autoLastTaps = snap.taps;
          prevAutoT = performance.now();
          autoRaf = requestAnimationFrame(autoTick);
        }
      }
    },
    { signal },
  );
  stage.addEventListener(
    'keyup',
    (e) => {
      if (e.key === ' ' || e.key === 'Enter') stopAuto();
    },
    { signal },
  );
  stage.addEventListener('blur', () => stopAuto(), { signal });

  // ---- Вкладка пішла у фон ----
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        stopAuto();
        stopAudioBurst();
      }
    },
    { signal },
  );
  window.addEventListener(
    'pagehide',
    () => {
      stopAuto();
      stopAudioBurst();
    },
    { signal },
  );

  renderVisuals(session.snapshot());
  return { reset, abort, destroy };
}
