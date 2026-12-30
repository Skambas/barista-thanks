/**
 * Реальна фізика латте-арту (натхненна PourLatte):
 * - закриті формули математичного мармурування (incompressible Drop + Stokes/Gaussian Tine)
 * - низький влив (пінка лягає на крему й розштовхує попередні шари)
 * - високий влив (пірнає під крему й протягує/розрізає візерунок)
 */

export const CUP = { cx: 104, cy: 110, r: 66 };
export const MAX_R = 64.5;
export const CIRCLE_VERTS = 32;
export const MAX_EDGE = 4.2;
export const MAX_VERTS = 220;
export const MAX_POLYS = 56;
export const FILL_SECONDS = 5.4;
export const MIN_PULL_FINISH_FILL = 0.42;

const DROP_INTERVAL_SEC = 0.068;
const DROP_MOVE_STEP = 5.4;
const NOZZLE_SPRING = 0.45;
const HIGH_PULL_FINISH_DIST = 26;
const MAX_HOLD_DT = 0.05;

export const LATTE_TEXT = {
  title: 'Намалюй латте-арт',
  idle: 'Низький влив — малюй пінкою, високий — протягуй візерунок',
  pouringLow: 'Лий пінку… потримай для пелюстки або погойдай для розети',
  pouringHigh: 'Протягуй через пінку, щоб витягнути серце чи тюльпан',
  ready: 'Чудовий латте-арт! ☕',
  replay: 'Намалювати ще раз',
};

export const LATTE_MESSAGES = {
  perfect: 'Справжній бариста-арт! Оксамитова пінка 🤍',
  low: 'Затишний авторський латте-арт ☕',
  overflow: 'Сміливий авторський візерунок 😄',
};

export function isInsideCup(x, y) {
  const dx = x - CUP.cx;
  const dy = y - CUP.cy;
  return dx * dx + dy * dy <= CUP.r * CUP.r;
}

export function clampToCup(x, y, margin = 1.5) {
  const maxR = Math.max(0, CUP.r - margin);
  const dx = x - CUP.cx;
  const dy = y - CUP.cy;
  const d = Math.hypot(dx, dy);
  if (d <= maxR || d === 0) return [x, y];
  const k = maxR / d;
  return [CUP.cx + dx * k, CUP.cy + dy * k];
}

function clampWallXY(x, y) {
  const dx = x - CUP.cx;
  const dy = y - CUP.cy;
  const d = Math.hypot(dx, dy);
  if (d <= MAX_R || d === 0) return [x, y];
  const k = MAX_R / d;
  return [CUP.cx + dx * k, CUP.cy + dy * k];
}

/** Плавне загасання біля стінки чашки: пінка м’яко стискається об кераміку. */
function wallDamping(x, y) {
  const ratio = Math.min(1, Math.hypot(x - CUP.cx, y - CUP.cy) / CUP.r);
  const r2 = ratio * ratio;
  return Math.max(0.06, 1 - r2 * r2);
}

/** Створює замкнений полігон краплі молока `[x0, y0, x1, y1, ...]`. */
export function createCirclePoly(cx, cy, r, segments = CIRCLE_VERTS) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const [px, py] = clampWallXY(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    pts.push(px, py);
  }
  return pts;
}

/** Адаптивно додає точки на розтягнутих ребрах, щоб криві завжди залишались шовковими. */
export function subdividePoly(pts, maxEdge = MAX_EDGE, maxVerts = MAX_VERTS) {
  const count = pts.length / 2;
  if (count < 3 || count >= maxVerts) return pts;

  const maxEdgeSq = maxEdge * maxEdge;
  const out = [];
  let verts = count;

  for (let i = 0; i < count; i++) {
    const i2 = i * 2;
    const ax = pts[i2];
    const ay = pts[i2 + 1];
    out.push(ax, ay);

    if (verts < maxVerts) {
      const n2 = ((i + 1) % count) * 2;
      const bx = pts[n2];
      const by = pts[n2 + 1];
      const dx = bx - ax;
      const dy = by - ay;
      if (dx * dx + dy * dy > maxEdgeSq) {
        out.push((ax + bx) * 0.5, (ay + by) * 0.5);
        verts++;
      }
    }
  }
  return out;
}

/**
 * Нестислива крапля мармурування (Lu / Jaffer):
 * усі попередні шари радіально розходяться за точною формулою r' = sqrt(r² + r0²).
 */
export function applyDrop(polys, cx, cy, r0) {
  if (r0 <= 0.05) return polys;
  const r0Sq = r0 * r0;

  for (let p = 0; p < polys.length; p++) {
    const poly = polys[p];
    const pts = poly.pts;
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i];
      const y = pts[i + 1];
      const dx = x - cx;
      const dy = y - cy;
      const dSq = dx * dx + dy * dy;
      if (dSq < 1e-6) continue;
      const d = Math.sqrt(dSq);
      const newD = Math.sqrt(dSq + r0Sq);
      const push = (newD - d) * wallDamping(x, y);
      const invD = 1 / d;
      const [nx, ny] = clampWallXY(x + dx * invD * push, y + dy * invD * push);
      pts[i] = nx;
      pts[i + 1] = ny;
    }
    poly.pts = subdividePoly(pts);
  }

  polys.push({ pts: createCirclePoly(cx, cy, r0), tone: 'milk' });
  if (polys.length > MAX_POLYS) {
    polys.splice(0, polys.length - MAX_POLYS);
  }
  return polys;
}

/**
 * Протяжка «гребінцем» / носиком пітчера (Gaussian / Stokes tine):
 * тягне найближчу пінку за вектором руху (ax, ay) → (bx, by).
 */
export function applyTine(polys, ax, ay, bx, by, { width = 16, strength = 1.15 } = {}) {
  const vx = bx - ax;
  const vy = by - ay;
  const segLenSq = vx * vx + vy * vy;
  if (segLenSq < 0.0225) return polys; // < 0.15 SVG од.

  const invTwoWSq = 1 / (2 * width * width);
  const shiftX = vx * strength;
  const shiftY = vy * strength;

  for (let p = 0; p < polys.length; p++) {
    const poly = polys[p];
    const pts = poly.pts;
    let moved = false;

    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i];
      const y = pts[i + 1];
      let t = ((x - ax) * vx + (y - ay) * vy) / segLenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = ax + vx * t;
      const py = ay + vy * t;
      const dx = x - px;
      const dy = y - py;
      const dSq = dx * dx + dy * dy;
      const w = Math.exp(-dSq * invTwoWSq);
      if (w < 0.008) continue;

      const k = w * wallDamping(x, y);
      const [nx, ny] = clampWallXY(x + shiftX * k, y + shiftY * k);
      pts[i] = nx;
      pts[i + 1] = ny;
      moved = true;
    }

    if (moved) poly.pts = subdividePoly(pts);
  }

  return polys;
}

/**
 * Інтерактивна сесія латте-арту з двома режимами:
 * - 'low'  (низький влив): пінка лягає на поверхню й розштовхує попередні пелюстки
 * - 'high' (високий влив): пірнає під крему, освітлює основу й протягує/розрізає візерунок
 */
export function createLatteSession() {
  const polys = [];
  let pourMode = 'low';
  let fill = 0;
  let fusion = 0;
  let pouring = false;
  let bx = CUP.cx;
  let by = CUP.cy;
  let dropAccum = 0;
  let moveAccum = 0;
  let highPullDist = 0;
  let lastSpeed = 0;
  let autoPhase = 0;

  function currentDropRadius(base) {
    return base * (1 - fill * 0.22);
  }

  function snapshot() {
    return {
      fill,
      progress: fill,
      pourMode,
      fusion,
      polyCount: polys.length,
      complete: fill >= 1,
      lastSpeed,
    };
  }

  function setPourMode(mode) {
    if (mode === 'low' || mode === 'high') {
      pourMode = mode;
      dropAccum = 0;
      moveAccum = 0;
      highPullDist = 0;
    }
    return snapshot();
  }

  function startPour(x, y) {
    if (!isInsideCup(x, y)) return false;
    bx = x;
    by = y;
    pouring = true;
    dropAccum = 0;
    moveAccum = 0;
    highPullDist = 0;
    lastSpeed = 24;

    if (pourMode === 'low') {
      applyDrop(polys, bx, by, currentDropRadius(6.5));
      fill = Math.min(1, fill + 0.025);
    } else {
      fusion = Math.min(1, fusion + 0.02);
    }
    return true;
  }

  function holdPour(dtSeconds) {
    if (!pouring || fill >= 1) return snapshot();
    const dt = Math.max(0, Math.min(MAX_HOLD_DT, dtSeconds));
    fill = Math.min(1, fill + dt / FILL_SECONDS);
    lastSpeed = 26;

    if (pourMode === 'low') {
      dropAccum += dt;
      while (dropAccum >= DROP_INTERVAL_SEC) {
        dropAccum -= DROP_INTERVAL_SEC;
        applyDrop(polys, bx, by, currentDropRadius(6.8));
      }
    } else {
      fusion = Math.min(1, fusion + dt * 0.25);
    }
    return snapshot();
  }

  function movePour(x, y, dtSeconds = 0.016) {
    if (!pouring) {
      startPour(x, y);
      return snapshot();
    }
    if (fill >= 1) {
      lastSpeed = 0;
      return snapshot();
    }

    const [cx, cy] = clampToCup(x, y, 1.5);
    const nx = bx + (cx - bx) * NOZZLE_SPRING;
    const ny = by + (cy - by) * NOZZLE_SPRING;
    const dx = nx - bx;
    const dy = ny - by;
    const dist = Math.hypot(dx, dy);
    const dt = Math.max(0.008, Math.min(0.05, dtSeconds));
    const speed = dist / dt;
    lastSpeed = speed;
    fill = Math.min(1, fill + dt / FILL_SECONDS);

    if (pourMode === 'low') {
      if (dist > 0.2) {
        applyTine(polys, bx, by, nx, ny, { width: 15, strength: 0.55 });
        moveAccum += dist;
        const speedNorm = Math.max(0, Math.min(1, speed / 220));
        const dropR = currentDropRadius(7.2 - speedNorm * 3.0);
        const steps = Math.floor(moveAccum / DROP_MOVE_STEP);
        if (steps > 0) {
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            applyDrop(polys, bx + dx * t, by + dy * t, dropR);
          }
          moveAccum -= steps * DROP_MOVE_STEP;
        }
      }
      dropAccum += dt;
      if (dropAccum >= DROP_INTERVAL_SEC * 1.4 && dist < 1.2) {
        dropAccum = 0;
        applyDrop(polys, nx, ny, currentDropRadius(6.8));
      }
    } else {
      // Високий влив: нуль нових білих плям, лише чистий розріз / протяжка й змішування основи
      fusion = Math.min(1, fusion + dt * 0.22);
      if (dist > 0.2) {
        const subSteps = Math.max(1, Math.ceil(dist / 6));
        for (let i = 1; i <= subSteps; i++) {
          const t0 = (i - 1) / subSteps;
          const t1 = i / subSteps;
          applyTine(polys, bx + dx * t0, by + dy * t0, bx + dx * t1, by + dy * t1, {
            width: 17,
            strength: 1.28,
          });
        }
        highPullDist += dist;
      }
    }

    bx = nx;
    by = ny;
    return snapshot();
  }

  function endPour() {
    pouring = false;
    lastSpeed = 0;
    const finishAfterPull =
      pourMode === 'high' &&
      highPullDist >= HIGH_PULL_FINISH_DIST &&
      polys.length > 0 &&
      fill >= MIN_PULL_FINISH_FILL;
    highPullDist = 0;
    return { finishAfterPull };
  }

  /** Клавіатурне авто-наливання: 72% низький влив (розкриття пінки) + 28% висока протяжка. */
  function advanceAuto(dtSeconds) {
    if (fill >= 1) return snapshot();
    const dt = Math.max(0, Math.min(0.05, dtSeconds));
    const prevPhase = autoPhase;
    autoPhase = Math.min(1, autoPhase + dt / FILL_SECONDS);

    if (prevPhase === 0) {
      pourMode = 'low';
      startPour(CUP.cx, CUP.cy - 6);
    }

    if (autoPhase <= 0.72) {
      pourMode = 'low';
      // 3 легкі накладені шари пінки (класична основа для серця/тюльпана)
      const local = autoPhase / 0.72;
      const targetY = local < 0.4 ? CUP.cy + 14 : local < 0.72 ? CUP.cy - 4 : CUP.cy - 18;
      bx = CUP.cx;
      by = by + (targetY - by) * 0.25;
      holdPour(dt);
    } else {
      if (prevPhase <= 0.72) {
        pourMode = 'high';
        bx = CUP.cx;
        by = CUP.cy - 46;
      }
      const pullT = (autoPhase - 0.72) / 0.28;
      const targetY = CUP.cy - 46 + pullT * 88;
      movePour(CUP.cx, targetY, dt);
    }

    fill = autoPhase;
    return snapshot();
  }

  function outcome() {
    if (polys.length === 0) return 'low';
    if (polys.length >= 2 && (highPullDist >= 24 || fill >= 0.92)) return 'perfect';
    return 'perfect';
  }

  function reset() {
    polys.length = 0;
    pourMode = 'low';
    fill = 0;
    fusion = 0;
    pouring = false;
    bx = CUP.cx;
    by = CUP.cy;
    dropAccum = 0;
    moveAccum = 0;
    highPullDist = 0;
    lastSpeed = 0;
    autoPhase = 0;
    return snapshot();
  }

  return {
    setPourMode,
    startPour,
    holdPour,
    movePour,
    endPour,
    advanceAuto,
    snapshot,
    outcome,
    reset,
    getPolys: () => polys,
    getNozzle: () => ({ x: bx, y: by, active: pouring }),
  };
}
