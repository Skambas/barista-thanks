import { CUP, LATTE_MESSAGES, LATTE_TEXT, createLatteSession } from './latte-logic.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const VIEW_SIZE = 220;
const RING_R = 86;
const RING_CIRC = 2 * Math.PI * RING_R;
const FINISH_DELAY_MS = 1100;
const HOLD_IDLE_MS = 28;
const HAPTICS = { start: 8, toggle: 10, perfect: 30, low: 20 };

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

function buildFrameSvg() {
  const svg = el('svg', {
    class: 'latte-svg',
    viewBox: `0 0 ${VIEW_SIZE} ${VIEW_SIZE}`,
    'aria-hidden': 'true',
  });

  // Пара (зверху над чашкою)
  const steam = el('g', {
    class: 'latte-steam',
    fill: 'none',
    stroke: '#f1e8d6',
    'stroke-width': 2.5,
    'stroke-linecap': 'round',
  });
  steam.append(
    el('path', { d: 'M88 30 q-5 -7 0 -14 t0 -12' }),
    el('path', { d: 'M118 28 q5 -7 0 -14 t0 -12' }),
  );
  svg.append(steam);

  // Блюдце
  svg.append(
    el('circle', {
      cx: CUP.cx,
      cy: CUP.cy,
      r: 96,
      fill: 'rgba(241,232,214,0.14)',
      stroke: 'rgba(241,232,214,0.35)',
      'stroke-width': 2,
    }),
  );

  // Золоте кільце заповнення чашки
  const ring = el('circle', {
    class: 'latte-ring',
    cx: CUP.cx,
    cy: CUP.cy,
    r: RING_R,
    fill: 'none',
    stroke: '#f2b84b',
    'stroke-width': 4,
    'stroke-linecap': 'round',
    'stroke-dasharray': RING_CIRC.toFixed(2),
    'stroke-dashoffset': RING_CIRC.toFixed(2),
    transform: `rotate(-90 ${CUP.cx} ${CUP.cy})`,
  });
  svg.append(ring);

  // Ручка чашки
  svg.append(
    el('path', {
      d: `M${CUP.cx + 71} ${CUP.cy - 14} C${CUP.cx + 101} ${CUP.cy - 16} ${CUP.cx + 101} ${CUP.cy + 16} ${CUP.cx + 71} ${CUP.cy + 14}`,
      fill: 'none',
      stroke: '#f1e8d6',
      'stroke-width': 10,
      'stroke-linecap': 'round',
    }),
  );

  // Відкритий керамічний бортик чашки (середина прозора, видно Canvas із рідиною)
  svg.append(
    el('circle', {
      cx: CUP.cx,
      cy: CUP.cy,
      r: 71,
      fill: 'none',
      stroke: '#f1e8d6',
      'stroke-width': 10,
    }),
    el('circle', {
      cx: CUP.cx,
      cy: CUP.cy,
      r: CUP.r,
      fill: 'none',
      stroke: 'rgba(255,255,255,0.28)',
      'stroke-width': 2,
    }),
  );

  return { svg, ring };
}

/** Плавний замкнений сплайн через середні точки ребер. */
function traceSmoothClosedPoly(ctx, pts) {
  const len = pts.length;
  if (len < 6) return;
  const lastX = pts[len - 2];
  const lastY = pts[len - 1];
  const firstX = pts[0];
  const firstY = pts[1];
  ctx.beginPath();
  ctx.moveTo((lastX + firstX) * 0.5, (lastY + firstY) * 0.5);
  for (let i = 0; i < len; i += 2) {
    const x = pts[i];
    const y = pts[i + 1];
    const ni = (i + 2) % len;
    const mx = (x + pts[ni]) * 0.5;
    const my = (y + pts[ni + 1]) * 0.5;
    ctx.quadraticCurveTo(x, y, mx, my);
  }
  ctx.closePath();
}

function drawCrema(ctx, fusion) {
  const f = Math.max(0, Math.min(1, fusion));
  const c0r = Math.round(156 + f * 32);
  const c0g = Math.round(106 + f * 34);
  const c0b = Math.round(66 + f * 28);
  const c1r = Math.round(109 + f * 32);
  const c1g = Math.round(67 + f * 30);
  const c1b = Math.round(40 + f * 24);
  const c2r = Math.round(62 + f * 24);
  const c2g = Math.round(33 + f * 20);
  const c2b = Math.round(16 + f * 14);

  const g = ctx.createRadialGradient(CUP.cx - 8, CUP.cy - 10, 4, CUP.cx, CUP.cy, CUP.r);
  g.addColorStop(0, `rgb(${c0r}, ${c0g}, ${c0b})`);
  g.addColorStop(0.6, `rgb(${c1r}, ${c1g}, ${c1b})`);
  g.addColorStop(1, `rgb(${c2r}, ${c2g}, ${c2b})`);
  ctx.fillStyle = g;
  ctx.fillRect(CUP.cx - CUP.r, CUP.cy - CUP.r, CUP.r * 2, CUP.r * 2);
}

function drawDepthOverlay(ctx) {
  // Об’ємна тінь біля внутрішнього бортика чашки
  const edge = ctx.createRadialGradient(CUP.cx, CUP.cy, CUP.r * 0.68, CUP.cx, CUP.cy, CUP.r);
  edge.addColorStop(0, 'rgba(38, 18, 8, 0)');
  edge.addColorStop(1, 'rgba(32, 15, 6, 0.42)');
  ctx.fillStyle = edge;
  ctx.fillRect(CUP.cx - CUP.r, CUP.cy - CUP.r, CUP.r * 2, CUP.r * 2);

  // М’який теплий відблиск на поверхні рідини
  const sheen = ctx.createRadialGradient(CUP.cx - 22, CUP.cy - 22, 2, CUP.cx - 18, CUP.cy - 18, 36);
  sheen.addColorStop(0, 'rgba(255, 238, 214, 0.16)');
  sheen.addColorStop(1, 'rgba(255, 238, 214, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(CUP.cx - CUP.r, CUP.cy - CUP.r, CUP.r * 2, CUP.r * 2);
}

export function createLatteGame({ stage, hint, audio, onFinish }) {
  const ac = new AbortController();
  const { signal } = ac;

  const wrap = document.createElement('div');
  wrap.className = 'latte-wrap';

  const canvas = document.createElement('canvas');
  canvas.className = 'latte-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const displaySize = Math.round(VIEW_SIZE * dpr);
  canvas.width = displaySize;
  canvas.height = displaySize;
  const ctx = canvas.getContext('2d');

  const ui = buildFrameSvg();
  wrap.append(canvas, ui.svg);

  // Єдина проста кнопка: низький влив (малювання пінкою) ↔ високий влив (протяжка)
  const pourBtn = document.createElement('button');
  pourBtn.className = 'latte-pour-btn';
  pourBtn.type = 'button';
  pourBtn.setAttribute('aria-pressed', 'false');
  pourBtn.textContent = '⬇️ Низький влив';

  stage.replaceChildren(wrap, pourBtn);

  const session = createLatteSession();
  let activePointer = null;
  let pointerHolding = false;
  let autoHolding = false;
  let finished = false;
  let raf = 0;
  let lastTickT = 0;
  let lastMoveT = 0;
  let timer = 0;

  const setHint = (text) => {
    hint.textContent = text;
  };

  function paintPourButton(mode) {
    const isHigh = mode === 'high';
    pourBtn.classList.toggle('is-high', isHigh);
    pourBtn.setAttribute('aria-pressed', String(isHigh));
    pourBtn.textContent = isHigh ? '⬆️ Високий влив' : '⬇️ Низький влив';
  }

  function startSound() {
    if (typeof audio?.startLatte === 'function') audio.startLatte();
    else audio?.start?.();
  }

  function updateSound(speed, fill, mode) {
    const pitchedSpeed = mode === 'high' ? Math.max(85, speed * 1.35) : speed;
    if (typeof audio?.setLatteMotion === 'function') audio.setLatteMotion(pitchedSpeed, fill);
    else audio?.setLevel?.(fill);
  }

  function stopSound() {
    if (typeof audio?.stopLatte === 'function') audio.stopLatte();
    else audio?.stop?.();
  }

  function toSvgCoords(e) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: -1, y: -1 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW_SIZE,
      y: ((e.clientY - rect.top) / rect.height) * VIEW_SIZE,
    };
  }

  function drawFrame() {
    if (!ctx) return;
    const snap = session.snapshot();
    const polys = session.getPolys();
    const nozzle = session.getNozzle();

    ctx.save();
    ctx.setTransform(displaySize / VIEW_SIZE, 0, 0, displaySize / VIEW_SIZE, 0, 0);
    ctx.clearRect(0, 0, VIEW_SIZE, VIEW_SIZE);

    ctx.beginPath();
    ctx.arc(CUP.cx, CUP.cy, CUP.r, 0, Math.PI * 2);
    ctx.clip();

    // 1. Насичена еспресо-крема (м’яко світлішає під час високого вливу)
    drawCrema(ctx, snap.fusion);

    // 2. Векторно-чіткі мармурові шари мікропінки
    if (polys.length > 0) {
      ctx.save();
      ctx.shadowColor = 'rgba(182, 132, 84, 0.5)';
      ctx.shadowBlur = 4.5;
      ctx.fillStyle = '#fbf5ea';
      for (let i = 0; i < polys.length; i++) {
        traceSmoothClosedPoly(ctx, polys[i].pts);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Делікатна точка струменя під пальцем (тільки під час лиття)
    if (nozzle.active && !finished) {
      ctx.save();
      if (snap.pourMode === 'high') {
        ctx.strokeStyle = 'rgba(68, 36, 18, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(nozzle.x, nozzle.y, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 250, 240, 0.68)';
        ctx.beginPath();
        ctx.arc(nozzle.x, nozzle.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Глибина бортика й відблиск поверхні
    drawDepthOverlay(ctx);
    ctx.restore();
  }

  function updateRing(snap) {
    ui.ring.setAttribute('stroke-dashoffset', (RING_CIRC * (1 - snap.fill)).toFixed(2));
  }

  function stopRaf() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    lastTickT = 0;
  }

  function needsRaf() {
    return !finished && !document.hidden && !stage.hidden && (pointerHolding || autoHolding);
  }

  function scheduleRaf() {
    if (!raf && needsRaf()) {
      lastTickT = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }

  function finish() {
    if (finished) return;
    finished = true;
    pointerHolding = false;
    autoHolding = false;
    activePointer = null;
    stopRaf();
    session.endPour();
    stopSound();

    const outcome = session.outcome();
    const message = LATTE_MESSAGES[outcome];

    pourBtn.hidden = true;
    ui.ring.setAttribute('stroke-dashoffset', '0');
    drawFrame();
    setHint(message);
    vibrate(HAPTICS[outcome] ?? HAPTICS.perfect);
    timer = setTimeout(() => onFinish({ outcome, message }), FINISH_DELAY_MS);
  }

  function tick(t) {
    raf = 0;
    if (!needsRaf()) {
      lastTickT = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (t - lastTickT) / 1000));
    lastTickT = t;

    if (autoHolding) {
      const snap = session.advanceAuto(dt);
      paintPourButton(snap.pourMode);
      updateRing(snap);
      updateSound(snap.lastSpeed, snap.fill, snap.pourMode);
      drawFrame();
      if (snap.complete) {
        finish();
        return;
      }
    } else if (pointerHolding && t - lastMoveT >= HOLD_IDLE_MS) {
      const snap = session.holdPour(dt);
      updateRing(snap);
      updateSound(snap.lastSpeed, snap.fill, snap.pourMode);
      drawFrame();
      if (snap.complete) {
        finish();
        return;
      }
    }

    if (needsRaf()) raf = requestAnimationFrame(tick);
  }

  function togglePourMode() {
    if (finished) return;
    const cur = session.snapshot().pourMode;
    const next = cur === 'low' ? 'high' : 'low';
    session.setPourMode(next);
    paintPourButton(next);
    vibrate(HAPTICS.toggle);
    setHint(next === 'high' ? LATTE_TEXT.pouringHigh : LATTE_TEXT.pouringLow);
  }

  function stopInteraction() {
    if (!pointerHolding && !autoHolding) return;
    pointerHolding = false;
    autoHolding = false;
    const { finishAfterPull } = session.endPour();
    stopSound();
    drawFrame();
    if (finishAfterPull) finish();
  }

  function abort() {
    clearTimeout(timer);
    timer = 0;
    stopRaf();
    pointerHolding = false;
    autoHolding = false;
    activePointer = null;
    session.endPour();
    stopSound();
  }

  function reset() {
    abort();
    finished = false;
    const snap = session.reset();
    pourBtn.hidden = false;
    paintPourButton(snap.pourMode);
    updateRing(snap);
    setHint(LATTE_TEXT.idle);
    drawFrame();
  }

  function destroy() {
    abort();
    ac.abort();
    stage.replaceChildren();
  }

  function release(e) {
    if (e && activePointer !== null && e.pointerId !== activePointer) return;
    activePointer = null;
    stopInteraction();
  }

  // ---- Перемикач низький/високий влив (ізолюємо від малювання) ----
  for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown']) {
    pourBtn.addEventListener(ev, (e) => e.stopPropagation(), { signal });
  }
  pourBtn.addEventListener('click', togglePourMode, { signal });

  // ---- Вказівник / дотик ----
  wrap.addEventListener(
    'pointerdown',
    (e) => {
      if (finished || e.button !== 0 || activePointer !== null) return;
      e.preventDefault();
      activePointer = e.pointerId;
      try {
        wrap.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      const { x, y } = toSvgCoords(e);
      if (session.startPour(x, y)) {
        pointerHolding = true;
        lastMoveT = performance.now();
        const snap = session.snapshot();
        setHint(snap.pourMode === 'high' ? LATTE_TEXT.pouringHigh : LATTE_TEXT.pouringLow);
        startSound();
        updateSound(snap.lastSpeed, snap.fill, snap.pourMode);
        vibrate(HAPTICS.start);
        updateRing(snap);
        drawFrame();
        if (snap.complete) {
          finish();
          return;
        }
        scheduleRaf();
      }
    },
    { signal },
  );

  wrap.addEventListener(
    'pointermove',
    (e) => {
      if (finished || activePointer === null || e.pointerId !== activePointer) return;
      const now = performance.now();
      const { x, y } = toSvgCoords(e);
      if (!pointerHolding) {
        if (session.startPour(x, y)) {
          pointerHolding = true;
          lastMoveT = now;
          startSound();
          vibrate(HAPTICS.start);
        } else {
          return;
        }
      }
      const dt = Math.max(0.008, Math.min(0.05, (now - lastMoveT) / 1000));
      lastMoveT = now;
      const snap = session.movePour(x, y, dt);
      updateRing(snap);
      updateSound(snap.lastSpeed, snap.fill, snap.pourMode);
      drawFrame();
      if (snap.complete) {
        finish();
        return;
      }
      scheduleRaf();
    },
    { signal },
  );

  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    wrap.addEventListener(ev, release, { signal });
  }

  // ---- Захист від системних жестів (iOS Safari, Android) ----
  for (const ev of ['contextmenu', 'dblclick', 'dragstart', 'selectstart']) {
    wrap.addEventListener(ev, (e) => e.preventDefault(), { signal });
  }
  wrap.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false, signal });

  // ---- Клавіатура: пробіл/Enter для наливання, Shift для перемикання висоти ----
  stage.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Shift' && !e.repeat) {
        togglePourMode();
        return;
      }
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !finished) {
        e.preventDefault();
        if (autoHolding) return;
        autoHolding = true;
        setHint(LATTE_TEXT.pouringLow);
        startSound();
        vibrate(HAPTICS.start);
        scheduleRaf();
      }
    },
    { signal },
  );
  stage.addEventListener(
    'keyup',
    (e) => {
      if (e.key === ' ' || e.key === 'Enter') stopInteraction();
    },
    { signal },
  );
  stage.addEventListener('blur', () => stopInteraction(), { signal });

  // ---- Вкладка пішла у фон ----
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        release();
        stopRaf();
      }
    },
    { signal },
  );
  window.addEventListener('pagehide', () => release(), { signal });

  drawFrame();
  return { reset, abort, destroy };
}
