import { CUP, FIXED_DT, LATTE_MESSAGES, LATTE_TEXT, VIEW_SIZE, createLatteSession } from './latte-logic.js';
import { createLatteGlRenderer } from './latte-gl.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const FINISH_DELAY_MS = 1150;
const COAST_SECONDS = 1.5;
const CPU_GRID_SIZE = 120;
const MAX_SUBSTEPS = 2;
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
    el('path', { d: 'M86 14 q-4 -5 0 -10 t0 -8' }),
    el('path', { d: 'M114 13 q4 -5 0 -10 t0 -8' }),
  );
  svg.append(steam);

  // Блюдце
  svg.append(
    el('circle', {
      cx: CUP.cx,
      cy: CUP.cy,
      r: 100,
      fill: 'rgba(241,232,214,0.14)',
      stroke: 'rgba(241,232,214,0.35)',
      'stroke-width': 2,
    }),
  );

  // Ручка чашки
  svg.append(
    el('path', {
      d: `M${CUP.cx + 86} ${CUP.cy - 14} C${CUP.cx + 112} ${CUP.cy - 16} ${CUP.cx + 112} ${CUP.cy + 16} ${CUP.cx + 86} ${CUP.cy + 14}`,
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
      r: 86,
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

  return svg;
}

export function createLatteGame({ stage, hint, audio, onFinish }) {
  const ac = new AbortController();
  const { signal } = ac;

  const wrap = document.createElement('div');
  wrap.className = 'latte-wrap';

  let canvas = document.createElement('canvas');
  canvas.className = 'latte-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const displaySize = Math.min(1024, Math.round(480 * dpr));
  canvas.width = displaySize;
  canvas.height = displaySize;

  const cupSvg = buildFrameSvg();
  wrap.append(canvas, cupSvg);

  // Компактна панель керування: висота вливу, нова чашка, готово
  const controls = document.createElement('div');
  controls.className = 'latte-controls';

  const pourBtn = document.createElement('button');
  pourBtn.className = 'latte-btn latte-pour-btn';
  pourBtn.type = 'button';
  pourBtn.setAttribute('aria-pressed', 'false');
  pourBtn.setAttribute('aria-label', 'Висота вливу: низький');
  pourBtn.textContent = '⬇️ Низький';

  const resetBtn = document.createElement('button');
  resetBtn.className = 'latte-btn latte-icon-btn';
  resetBtn.type = 'button';
  resetBtn.setAttribute('aria-label', 'Нова чашка');
  resetBtn.title = 'Нова чашка';
  resetBtn.textContent = '↺';

  const doneBtn = document.createElement('button');
  doneBtn.className = 'latte-btn latte-done-btn';
  doneBtn.type = 'button';
  doneBtn.setAttribute('aria-label', 'Готово');
  doneBtn.title = 'Готово';
  doneBtn.textContent = '✓';

  controls.append(pourBtn, resetBtn, doneBtn);
  stage.replaceChildren(wrap, controls);

  let ctx2d = null;
  let offCanvas = null;
  let offCtx = null;
  let imgData = null;
  let glRenderer = null;
  let session = null;

  function setupCpuFallback() {
    glRenderer = null;
    const freshCanvas = document.createElement('canvas');
    freshCanvas.className = 'latte-canvas';
    freshCanvas.setAttribute('aria-hidden', 'true');
    freshCanvas.width = displaySize;
    freshCanvas.height = displaySize;
    canvas.replaceWith(freshCanvas);
    canvas = freshCanvas;

    ctx2d = canvas.getContext('2d');
    offCanvas = document.createElement('canvas');
    offCanvas.width = CPU_GRID_SIZE;
    offCanvas.height = CPU_GRID_SIZE;
    offCtx = offCanvas.getContext('2d');
    imgData = offCtx ? offCtx.createImageData(CPU_GRID_SIZE, CPU_GRID_SIZE) : null;
    session = createLatteSession({ useCpuFluid: true, gridSize: CPU_GRID_SIZE });
  }

  glRenderer = createLatteGlRenderer(canvas, {
    onContextLost: () => {
      if (ac.signal.aborted) return;
      setupCpuFallback();
      renderFrame();
    },
  });

  if (glRenderer) {
    session = createLatteSession({ useCpuFluid: false });
  } else {
    setupCpuFallback();
  }

  let activePointer = null;
  let pointerHolding = false;
  let autoHolding = false;
  let finished = false;
  let coastTime = 0;
  let accum = 0;
  let raf = 0;
  let lastTickT = 0;
  let timer = 0;

  const setHint = (text) => {
    hint.textContent = text;
  };

  function paintPourButton(mode) {
    const isHigh = mode === 'high';
    pourBtn.classList.toggle('is-high', isHigh);
    pourBtn.setAttribute('aria-pressed', String(isHigh));
    pourBtn.setAttribute('aria-label', isHigh ? 'Висота вливу: високий' : 'Висота вливу: низький');
    pourBtn.textContent = isHigh ? '⬆️ Високий' : '⬇️ Низький';
  }

  function paintDoneButton(hasPoured) {
    doneBtn.classList.toggle('is-ready', Boolean(hasPoured));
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

  function renderFrame() {
    const snap = session.snapshot();
    const nozzle = session.getNozzle();
    const drawNozzle = finished ? { ...nozzle, active: false } : nozzle;

    if (glRenderer) {
      glRenderer.render(drawNozzle, snap.pourMode);
      return;
    }

    const grid = session.getGrid();
    if (!ctx2d || !offCtx || !imgData || !grid) return;

    grid.renderToImageData(imgData);
    offCtx.putImageData(imgData, 0, 0);

    ctx2d.save();
    ctx2d.setTransform(displaySize / VIEW_SIZE, 0, 0, displaySize / VIEW_SIZE, 0, 0);
    ctx2d.clearRect(0, 0, VIEW_SIZE, VIEW_SIZE);
    ctx2d.imageSmoothingEnabled = true;
    ctx2d.imageSmoothingQuality = 'high';
    const cupSize = (CUP.r * 2) / 0.972;
    ctx2d.drawImage(offCanvas, CUP.cx - cupSize / 2, CUP.cy - cupSize / 2, cupSize, cupSize);

    if (drawNozzle.active) {
      if (snap.pourMode === 'high') {
        ctx2d.strokeStyle = 'rgba(68, 36, 18, 0.45)';
        ctx2d.lineWidth = 1.4;
        ctx2d.beginPath();
        ctx2d.arc(drawNozzle.x, drawNozzle.y, 2.4, 0, Math.PI * 2);
        ctx2d.stroke();
      } else {
        ctx2d.fillStyle = 'rgba(255, 250, 240, 0.68)';
        ctx2d.beginPath();
        ctx2d.arc(drawNozzle.x, drawNozzle.y, 2.0, 0, Math.PI * 2);
        ctx2d.fill();
      }
    }
    ctx2d.restore();
  }

  function stopRaf() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    lastTickT = 0;
    accum = 0;
  }

  function needsRaf() {
    return !document.hidden && !stage.hidden && (pointerHolding || autoHolding || coastTime > 0);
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
    session.endPour();
    stopSound();

    const outcome = session.outcome();
    const message = LATTE_MESSAGES[outcome];

    controls.hidden = true;
    setHint(message);
    vibrate(HAPTICS[outcome] ?? HAPTICS.perfect);
    coastTime = COAST_SECONDS;
    renderFrame();
    scheduleRaf();
    timer = setTimeout(() => onFinish({ outcome, message }), FINISH_DELAY_MS);
  }

  function tick(t) {
    raf = 0;
    if (!needsRaf()) {
      lastTickT = 0;
      accum = 0;
      return;
    }

    const frameDt = Math.min(0.05, Math.max(0, (t - lastTickT) / 1000));
    lastTickT = t;
    accum += frameDt;

    let steps = 0;

    while (accum >= FIXED_DT && steps < MAX_SUBSTEPS) {
      accum -= FIXED_DT;
      steps++;

      if (autoHolding && !finished) {
        const res = session.advanceAuto(FIXED_DT);
        glRenderer?.step(FIXED_DT, res.impulse);
        const snap = res.snapshot;
        coastTime = COAST_SECONDS;
        paintPourButton(snap.pourMode);
        paintDoneButton(snap.hasPoured);
        updateSound(snap.lastSpeed, snap.fill, snap.pourMode);
        if (snap.autoComplete) {
          finish();
          break;
        }
      } else if (pointerHolding && !finished) {
        const res = session.step(FIXED_DT);
        glRenderer?.step(FIXED_DT, res.impulse);
        const snap = res.snapshot;
        coastTime = COAST_SECONDS;
        paintDoneButton(snap.hasPoured);
        updateSound(snap.lastSpeed, snap.fill, snap.pourMode);
      } else if (coastTime > 0) {
        // Інерційне дотікання рідини після того, як палець відпущено
        coastTime = Math.max(0, coastTime - FIXED_DT);
        const res = session.step(FIXED_DT);
        glRenderer?.step(FIXED_DT, res.impulse);
      }
    }

    if (steps === MAX_SUBSTEPS && accum >= FIXED_DT) {
      accum = FIXED_DT * 0.5;
    }

    renderFrame();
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
    session.endPour();
    stopSound();
    coastTime = COAST_SECONDS;
    renderFrame();
    scheduleRaf();
  }

  function abort() {
    clearTimeout(timer);
    timer = 0;
    stopRaf();
    coastTime = 0;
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
    glRenderer?.reset();
    controls.hidden = false;
    paintPourButton(snap.pourMode);
    paintDoneButton(snap.hasPoured);
    setHint(LATTE_TEXT.idle);
    renderFrame();
  }

  function resetCup() {
    if (finished) return;
    vibrate(HAPTICS.toggle);
    reset();
  }

  function destroy() {
    abort();
    ac.abort();
    glRenderer?.destroy();
    glRenderer = null;
    stage.replaceChildren();
  }

  function release(e) {
    if (e && activePointer !== null && e.pointerId !== activePointer) return;
    activePointer = null;
    stopInteraction();
  }

  // ---- Кнопки керування (ізолюємо від малювання на чашці) ----
  for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown']) {
    controls.addEventListener(ev, (e) => e.stopPropagation(), { signal });
  }
  pourBtn.addEventListener('click', togglePourMode, { signal });
  resetBtn.addEventListener('click', resetCup, { signal });
  doneBtn.addEventListener('click', finish, { signal });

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
        coastTime = COAST_SECONDS;
        const snap = session.snapshot();
        setHint(snap.pourMode === 'high' ? LATTE_TEXT.pouringHigh : LATTE_TEXT.pouringLow);
        startSound();
        updateSound(snap.lastSpeed, snap.fill, snap.pourMode);
        vibrate(HAPTICS.start);
        renderFrame();
        scheduleRaf();
      }
    },
    { signal },
  );

  wrap.addEventListener(
    'pointermove',
    (e) => {
      if (finished || activePointer === null || e.pointerId !== activePointer) return;
      const { x, y } = toSvgCoords(e);
      if (!pointerHolding) {
        if (session.startPour(x, y)) {
          pointerHolding = true;
          coastTime = COAST_SECONDS;
          startSound();
          vibrate(HAPTICS.start);
          scheduleRaf();
        } else {
          return;
        }
      }
      session.setTarget(x, y);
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
        coastTime = COAST_SECONDS;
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

  renderFrame();
  return { reset, abort, destroy };
}
