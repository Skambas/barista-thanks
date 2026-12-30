import { PRESSURE, PRESSURE_TEXT, angleForPressure, createPressureSession } from './pressure-logic.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_SIZE = 220;
const CX = 110;
const CY = 114;
const ARC_R = 74;
const AUDIO_BURST_MS = 220;
const FINISH_DELAY_MS = 1100;
const HAPTICS = { perfect: 30, low: 20, overflow: [40, 60, 40] };
const MAJOR_TICKS = new Set([0, 3, 6, 9, 12, 15]);
let gaugeUid = 0;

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

/** 0° спрямовано вгору (12 год), −130° ліворуч знизу, +130° праворуч знизу. */
function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function buildGaugeSvg() {
  const id = `pressure-${++gaugeUid}`;
  const dialGradId = `${id}-dial`;
  const bezelGradId = `${id}-bezel`;
  const capGradId = `${id}-cap`;

  const svg = el('svg', {
    class: 'pressure-svg',
    viewBox: `0 0 ${VIEW_SIZE} ${VIEW_SIZE}`,
    'aria-hidden': 'true',
  });

  const defs = el('defs');

  // Темний обсмажений циферблат
  const dialGrad = el('radialGradient', { id: dialGradId, cx: '46%', cy: '36%', r: '66%' });
  dialGrad.append(
    el('stop', { offset: '0%', 'stop-color': '#382316' }),
    el('stop', { offset: '100%', 'stop-color': '#24150d' }),
  );

  // Теплий кремово-латунний безель
  const bezelGrad = el('linearGradient', { id: bezelGradId, x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
  bezelGrad.append(
    el('stop', { offset: '0%', 'stop-color': '#f5ead5' }),
    el('stop', { offset: '48%', 'stop-color': '#d8b77e' }),
    el('stop', { offset: '100%', 'stop-color': '#936d3b' }),
  );

  // Латунний ковпачок у центрі стрілки
  const capGrad = el('radialGradient', { id: capGradId, cx: '34%', cy: '30%', r: '72%' });
  capGrad.append(
    el('stop', { offset: '0%', 'stop-color': '#f7e1aa' }),
    el('stop', { offset: '55%', 'stop-color': '#bd8f45' }),
    el('stop', { offset: '100%', 'stop-color': '#6e4c1e' }),
  );

  defs.append(dialGrad, bezelGrad, capGrad);
  svg.append(defs);

  // М’яка тінь корпусу та зовнішнє кремово-латунне кільце
  svg.append(
    el('circle', {
      cx: CX,
      cy: CY + 3,
      r: 97,
      fill: 'rgba(18, 9, 4, 0.36)',
    }),
    el('circle', {
      cx: CX,
      cy: CY,
      r: 96,
      fill: `url(#${bezelGradId})`,
      stroke: 'rgba(255, 246, 228, 0.55)',
      'stroke-width': 1.5,
    }),
    el('circle', {
      cx: CX,
      cy: CY,
      r: 89,
      fill: '#2b180e',
      stroke: 'rgba(72, 46, 24, 0.85)',
      'stroke-width': 2,
    }),
    el('circle', {
      cx: CX,
      cy: CY,
      r: 86,
      fill: `url(#${dialGradId})`,
    }),
  );

  // Легка декоративна дуга всередині шкали
  svg.append(
    el('path', {
      d: describeArc(CX, CY, 60, PRESSURE.startAngle, PRESSURE.endAngle),
      fill: 'none',
      stroke: 'rgba(241, 232, 214, 0.14)',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
    }),
  );

  // Базова дуга шкали 0..15 бар
  svg.append(
    el('path', {
      d: describeArc(CX, CY, ARC_R, PRESSURE.startAngle, PRESSURE.endAngle),
      fill: 'none',
      stroke: 'rgba(241, 232, 214, 0.22)',
      'stroke-width': 9,
      'stroke-linecap': 'round',
    }),
  );

  // Золота зона екстракції 7.8..10.3 бар (м’яке сяйво + чітка дуга)
  const sweetStart = angleForPressure(PRESSURE.perfectMin);
  const sweetEnd = angleForPressure(PRESSURE.perfectMax);
  svg.append(
    el('path', {
      class: 'pressure-sweet-glow',
      d: describeArc(CX, CY, ARC_R, sweetStart, sweetEnd),
      fill: 'none',
      stroke: 'rgba(242, 184, 75, 0.28)',
      'stroke-width': 16,
      'stroke-linecap': 'round',
    }),
    el('path', {
      class: 'pressure-sweet-arc',
      d: describeArc(CX, CY, ARC_R, sweetStart, sweetEnd),
      fill: 'none',
      stroke: '#f2b84b',
      'stroke-width': 9,
      'stroke-linecap': 'round',
    }),
  );

  // Червоно-іржаста зона надлишкового тиску 12..15 бар
  svg.append(
    el('path', {
      d: describeArc(CX, CY, ARC_R, angleForPressure(12), angleForPressure(15)),
      fill: 'none',
      stroke: '#c95d46',
      'stroke-width': 9,
      'stroke-linecap': 'butt',
    }),
  );

  // Поділки для цілих значень 0..15 бар
  const ticks = el('g', { class: 'pressure-ticks', 'stroke-linecap': 'round' });
  for (let bar = PRESSURE.min; bar <= PRESSURE.max; bar++) {
    const angle = angleForPressure(bar);
    const isMajor = MAJOR_TICKS.has(bar);
    const outer = polarToCartesian(CX, CY, ARC_R + 4, angle);
    const inner = polarToCartesian(CX, CY, isMajor ? ARC_R - 8 : ARC_R - 3, angle);
    const stroke = bar === 9 ? '#f7cf73' : bar >= 12 ? '#e08972' : '#f1e8d6';
    ticks.append(
      el('line', {
        x1: outer.x.toFixed(2),
        y1: outer.y.toFixed(2),
        x2: inner.x.toFixed(2),
        y2: inner.y.toFixed(2),
        stroke,
        'stroke-width': isMajor ? 2.4 : 1.3,
        'stroke-opacity': isMajor ? 0.95 : 0.62,
      }),
    );
  }
  svg.append(ticks);

  // Підписи шкали: 0, 9, 15 та BAR
  for (const label of [
    { value: 0, text: '0', fill: '#f1e8d6', size: 12, weight: '600' },
    { value: 9, text: '9', fill: '#f2b84b', size: 14, weight: '700' },
    { value: 15, text: '15', fill: '#e08972', size: 12, weight: '600' },
  ]) {
    const pos = polarToCartesian(CX, CY, 52, angleForPressure(label.value));
    const node = el('text', {
      x: pos.x.toFixed(2),
      y: pos.y.toFixed(2),
      fill: label.fill,
      'font-size': label.size,
      'font-weight': label.weight,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    node.textContent = label.text;
    svg.append(node);
  }

  const barLabel = el('text', {
    x: CX,
    y: 84,
    fill: 'rgba(241, 232, 214, 0.72)',
    'font-size': 10,
    'font-weight': '600',
    'letter-spacing': '2.2',
    'text-anchor': 'middle',
  });
  barLabel.textContent = 'BAR';
  svg.append(barLabel);

  // Скляний відблиск на верхній частині скла
  svg.append(
    el('path', {
      d: describeArc(CX, CY, 81, -68, 28),
      fill: 'none',
      stroke: 'rgba(255, 248, 234, 0.14)',
      'stroke-width': 3,
      'stroke-linecap': 'round',
    }),
  );

  // Живий цифровий показник тиску під віссю
  const readout = el('text', {
    class: 'pressure-readout',
    x: CX,
    y: 162,
    fill: '#f1e8d6',
    'font-size': 15,
    'font-weight': '700',
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
  });
  readout.textContent = `${PRESSURE.sweepMin.toFixed(1)} бар`;
  svg.append(readout);

  // Стрілка, що обертається навколо центру (110, 114)
  const needle = el('g', { class: 'pressure-needle' });
  needle.style.transformOrigin = `${CX}px ${CY}px`;
  needle.append(
    el('path', {
      d: `M ${CX - 3} ${CY + 16} L ${CX - 1.2} ${CY - 68} L ${CX} ${CY - 73} L ${CX + 1.2} ${CY - 68} L ${CX + 3} ${CY + 16} Z`,
      fill: 'rgba(18, 9, 4, 0.42)',
      transform: 'translate(1.2 1.8)',
    }),
    el('path', {
      d: `M ${CX - 3.2} ${CY + 16} L ${CX - 1.1} ${CY - 68} L ${CX} ${CY - 73} L ${CX + 1.1} ${CY - 68} L ${CX + 3.2} ${CY + 16} Z`,
      fill: '#f5ead5',
    }),
    el('path', {
      d: `M ${CX - 1.1} ${CY - 52} L ${CX} ${CY - 73} L ${CX + 1.1} ${CY - 52} Z`,
      fill: '#f2b84b',
    }),
    el('circle', {
      cx: CX,
      cy: CY + 16,
      r: 3.4,
      fill: '#d8b77e',
    }),
  );
  svg.append(needle);

  // Центральний латунний ковпачок
  svg.append(
    el('circle', {
      cx: CX,
      cy: CY,
      r: 10.5,
      fill: 'rgba(18, 9, 4, 0.45)',
    }),
    el('circle', {
      cx: CX,
      cy: CY,
      r: 9,
      fill: `url(#${capGradId})`,
      stroke: 'rgba(255, 244, 214, 0.5)',
      'stroke-width': 1,
    }),
    el('circle', {
      cx: CX - 2.3,
      cy: CY - 2.3,
      r: 2.2,
      fill: 'rgba(255, 250, 232, 0.65)',
    }),
  );

  return { svg, needle, readout };
}

export function createPressureGame({ stage, hint, audio, onFinish }) {
  const ac = new AbortController();
  const { signal } = ac;

  const ui = buildGaugeSvg();
  stage.replaceChildren(ui.svg);

  const session = createPressureSession({ reducedMotion: prefersReducedMotion() });
  let active = false;
  let locked = false;
  let wasInZone = false;
  let raf = 0;
  let prevT = 0;
  let audioTimer = 0;
  let finishTimer = 0;

  function render(snap) {
    ui.needle.style.transform = `rotate(${snap.angle.toFixed(2)}deg)`;
    ui.readout.textContent = `${snap.bar.toFixed(1)} бар`;
    ui.svg.classList.toggle('is-in-zone', snap.inZone);
    if (!locked && !wasInZone && snap.inZone) audio?.playPressureTick?.();
    wasInZone = snap.inZone;
  }

  function stopLoop() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    prevT = 0;
  }

  function tick(t) {
    raf = 0;
    if (!active || locked || document.hidden || stage.hidden) {
      prevT = 0;
      return;
    }
    const dt = prevT ? Math.min(0.05, (t - prevT) / 1000) : 0;
    prevT = t;
    render(session.advance(dt));
    raf = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (!active || locked || document.hidden || stage.hidden || raf) return;
    prevT = 0;
    raf = requestAnimationFrame(tick);
  }

  function lockGauge() {
    if (!active || locked || stage.hidden) return;
    locked = true;
    stopLoop();

    const snap = session.lock();
    render(snap);

    clearTimeout(audioTimer);
    if (typeof audio?.playPressureLock === 'function') {
      audio.playPressureLock(snap.outcome, snap.bar);
    } else {
      audio?.start();
      audio?.setLevel(snap.bar / PRESSURE.max);
      audioTimer = setTimeout(() => {
        audioTimer = 0;
        audio?.stop();
      }, AUDIO_BURST_MS);
    }

    vibrate(HAPTICS[snap.outcome]);

    stage.classList.add('pressure-locked');
    stage.classList.toggle('is-perfect', snap.outcome === 'perfect');
    stage.classList.toggle('is-overflow', snap.outcome === 'overflow');
    hint.textContent = snap.message;

    clearTimeout(finishTimer);
    finishTimer = setTimeout(() => {
      finishTimer = 0;
      onFinish({ outcome: snap.outcome, message: snap.message });
    }, FINISH_DELAY_MS);
  }

  function abort() {
    active = false;
    stopLoop();
    clearTimeout(audioTimer);
    clearTimeout(finishTimer);
    audioTimer = 0;
    finishTimer = 0;
    audio?.stop();
  }

  function reset() {
    abort();
    active = true;
    locked = false;
    wasInZone = false;
    stage.classList.remove('pressure-locked', 'is-perfect', 'is-overflow');
    render(session.reset({ reducedMotion: prefersReducedMotion(), initialPhase: 0 }));
    hint.textContent = PRESSURE_TEXT.idle;
    startLoop();
  }

  function destroy() {
    abort();
    ac.abort();
    stage.classList.remove('pressure-locked', 'is-perfect', 'is-overflow');
    stage.replaceChildren();
  }

  // ---- Вказівник / дотик ----
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || locked) return;
      e.preventDefault();
      lockGauge();
    },
    { signal },
  );

  // ---- Захист від системних жестів (iOS Safari, Android) ----
  for (const ev of ['contextmenu', 'dblclick', 'dragstart', 'selectstart']) {
    stage.addEventListener(ev, (e) => e.preventDefault(), { signal });
  }
  stage.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false, signal });

  // ---- Клавіатура: один натиск Space або Enter ----
  stage.addEventListener(
    'keydown',
    (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !locked) {
        e.preventDefault();
        lockGauge();
      }
    },
    { signal },
  );

  // ---- Пауза у фоновій вкладці ----
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    },
    { signal },
  );
  window.addEventListener(
    'pagehide',
    () => {
      stopLoop();
      clearTimeout(audioTimer);
      audioTimer = 0;
      audio?.stop();
    },
    { signal },
  );

  // Початковий статичний кадр без запуску RAF до reset()
  render(session.snapshot());
  return { reset, abort, destroy };
}
