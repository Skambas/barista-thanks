/**
 * Справжня 2D-симуляція нестисливої рідини Нав'є–Стокса для латте-арту (натхненна PourLatte):
 * - закритий круговий домен чашки з ковзними стінками (молоко розтікається й огортає бортик)
 * - балансоване джерело/стік маси (низький влив розштовхує крему, високий пірнає й підтягує пінку)
 * - проєкція тиску Якобі + vorticity confinement + MacCormack-адвекція з min/max clamping
 * - спільна функція computePourImpulse для WebGL2/WebGL1 (latte-gl.js) та CPU fallback
 */

export const CUP = { cx: 101, cy: 111, r: 81 };
export const VIEW_SIZE = 220;
export const CUP_UV_RADIUS = 0.486;
export const FILL_SECONDS = 11.0;
export const FIXED_DT = 1 / 60;

const NOZZLE_SPRING_RATE = 16;
const MAX_STEP_DT = 0.05;
const VELOCITY_DECAY_RATE = 1.9;
const VORTICITY_STRENGTH = 5.0;
const JACOBI_ITERS = 18;

export const LATTE_TEXT = {
  title: 'Намалюй латте-арт',
  idle: 'Низький — малюй пінкою, високий — протягуй; коли готово — тисни ✓',
  pouringLow: 'Лий і злегка погойдуй — молоко саме розтікається по чашці',
  pouringHigh: 'Тягни через пінку, щоб витягнути серце чи тюльпан',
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

export function clampToCup(x, y, margin = 2) {
  const maxR = Math.max(0, CUP.r - margin);
  const dx = x - CUP.cx;
  const dy = y - CUP.cy;
  const d = Math.hypot(dx, dy);
  if (d <= maxR || d === 0) return [x, y];
  const k = maxR / d;
  return [CUP.cx + dx * k, CUP.cy + dy * k];
}

/** Перетворює координати SVG у локальний UV-простір чашки [0..1]×[0..1] (Y вниз). */
export function svgToUv(x, y) {
  return [0.5 + ((x - CUP.cx) / CUP.r) * CUP_UV_RADIUS, 0.5 + ((y - CUP.cy) / CUP.r) * CUP_UV_RADIUS];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clampVec(x, y, maxLen) {
  const len = Math.hypot(x, y);
  if (len <= maxLen || len === 0) return [x, y];
  const k = maxLen / len;
  return [x * k, y * k];
}

/**
 * Обчислює фізичний імпульс струменя молока в UV-координатах (Y вниз: vy < 0 = уперед/вгору).
 * Спільна функція для GPU (WebGL) та CPU fallback.
 */
export function computePourImpulse({ mode, u, v, vx = 0, vy = 0 }) {
  if (mode === 'high') {
    // Жива фізика високого вливу: м'яке розтікання зверху + вузький рівний шип при протяжці краю
    const [fx, fy] = clampVec(vx * 1.9, -0.45 + vy * 1.9, 2.2);
    const [pullVx, pullVy] = clampVec(vx * 0.82, vy * 0.82, 1.05);
    return {
      mode: 'high',
      u,
      v,
      fx,
      fy,
      forceRadius: 0.048,
      radialQ: 0.006,
      radialSigma: 0.055,
      pullVx,
      pullVy,
      pullSigma: 0.032,
      dyeColor: [0.58, 0.35, 0.19],
      dyeRadius: 0.016,
      dyeAlpha: 0.04,
    };
  }

  // Низький влив: делікатний тонкий струмінь із плавним розтіканням
  const [fx, fy] = clampVec(vx * 3.5, -1.1 + vy * 3.1, 3.8);
  return {
    mode: 'low',
    u,
    v,
    fx,
    fy,
    forceRadius: 0.06,
    radialQ: 0.017,
    radialSigma: 0.044,
    pullVx: 0,
    pullVy: 0,
    pullSigma: 0.05,
    dyeColor: [0.985, 0.955, 0.902],
    dyeRadius: 0.023,
    dyeAlpha: 0.36,
  };
}

/** Органічна мармурова еспресо-крема для початкового кадру. */
export function sampleInitialCrema(u, v) {
  const dx = (u - 0.5) / CUP_UV_RADIUS;
  const dy = (v - 0.5) / CUP_UV_RADIUS;
  const dist = Math.min(1, Math.hypot(dx, dy));
  const ang = Math.atan2(dy, dx);
  const swirl =
    0.5 +
    0.5 * Math.sin(dist * 7.5 + Math.sin(dx * 3.1 + dy * 2.7) * 1.45 + Math.cos(ang * 2 + dist * 4) * 0.65);
  const grain = 0.5 + 0.5 * Math.sin(dx * 11 - dy * 8.5 + swirl * 2.8);
  const tiger = clamp(swirl * 0.72 + grain * 0.28, 0, 1);

  const edge = dist * dist;
  const baseR = 0.651 + (0.278 - 0.651) * edge;
  const baseG = 0.388 + (0.137 - 0.388) * edge;
  const baseB = 0.18 + (0.055 - 0.18) * edge;

  const shift = (tiger - 0.5) * (0.26 * (1 - 0.45 * edge));
  return [
    clamp(baseR + shift * 1.05, 0.08, 0.98),
    clamp(baseG + shift * 0.68, 0.05, 0.95),
    clamp(baseB + shift * 0.36, 0.03, 0.9),
  ];
}

/**
 * Повний CPU-солвер 2D нестисливого Нав'є–Стокса (для тестів і fallback без WebGL float FBO).
 */
export function createFluidGrid(size = 88) {
  const n = size * size;
  const invSize = 1 / size;
  const h = invSize;

  const u = new Float32Array(n);
  const v = new Float32Array(n);
  const uTmp = new Float32Array(n);
  const vTmp = new Float32Array(n);
  const p = new Float32Array(n);
  const pTmp = new Float32Array(n);
  const div = new Float32Array(n);
  const curl = new Float32Array(n);

  const r = new Float32Array(n);
  const g = new Float32Array(n);
  const b = new Float32Array(n);
  const rTmp = new Float32Array(n);
  const gTmp = new Float32Array(n);
  const bTmp = new Float32Array(n);

  const rHat = new Float32Array(n);
  const gHat = new Float32Array(n);
  const bHat = new Float32Array(n);

  const mask = new Uint8Array(n);
  const radX = new Float32Array(n);
  const radY = new Float32Array(n);
  const rimFlag = new Uint8Array(n);
  let maskCount = 0;

  const rimInner = CUP_UV_RADIUS - 2.2 * invSize;
  for (let j = 0; j < size; j++) {
    const cy = (j + 0.5) * invSize - 0.5;
    for (let i = 0; i < size; i++) {
      const idx = j * size + i;
      const cx = (i + 0.5) * invSize - 0.5;
      const dist = Math.hypot(cx, cy);
      if (dist <= CUP_UV_RADIUS) {
        mask[idx] = 1;
        maskCount++;
        if (dist > 1e-6) {
          radX[idx] = cx / dist;
          radY[idx] = cy / dist;
        }
        if (dist > rimInner) rimFlag[idx] = 1;
      }
    }
  }

  let energy = 0;

  function reset() {
    u.fill(0);
    v.fill(0);
    uTmp.fill(0);
    vTmp.fill(0);
    p.fill(0);
    pTmp.fill(0);
    div.fill(0);
    curl.fill(0);
    energy = 0;

    for (let j = 0; j < size; j++) {
      const y = (j + 0.5) * invSize;
      for (let i = 0; i < size; i++) {
        const idx = j * size + i;
        const x = (i + 0.5) * invSize;
        const [cr, cg, cb] = sampleInitialCrema(x, y);
        r[idx] = cr;
        g[idx] = cg;
        b[idx] = cb;
      }
    }
  }

  function enforceWall(uf, vf) {
    for (let idx = 0; idx < n; idx++) {
      if (!mask[idx]) {
        uf[idx] = 0;
        vf[idx] = 0;
      } else if (rimFlag[idx]) {
        const nx = radX[idx];
        const ny = radY[idx];
        const dot = uf[idx] * nx + vf[idx] * ny;
        if (dot > 0) {
          uf[idx] -= dot * nx;
          vf[idx] -= dot * ny;
        }
      }
    }
  }

  function bilinear(field, x, y) {
    const fx = clamp(x * size - 0.5, 0, size - 1.001);
    const fy = clamp(y * size - 0.5, 0, size - 1.001);
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    const tx = fx - i0;
    const ty = fy - j0;
    const row0 = j0 * size + i0;
    const row1 = row0 + size;
    const a = field[row0] * (1 - tx) + field[row0 + 1] * tx;
    const c = field[row1] * (1 - tx) + field[row1 + 1] * tx;
    return a * (1 - ty) + c * ty;
  }

  function sampleClampedBounds(field, x, y) {
    const fx = clamp(x * size - 0.5, 0, size - 1.001);
    const fy = clamp(y * size - 0.5, 0, size - 1.001);
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    const row0 = j0 * size + i0;
    const row1 = row0 + size;
    const s00 = field[row0];
    const s10 = field[row0 + 1];
    const s01 = field[row1];
    const s11 = field[row1 + 1];
    return [Math.min(s00, s10, s01, s11), Math.max(s00, s10, s01, s11)];
  }

  function surfaceVel(x, y, impulse) {
    if (!impulse) return [0, 0];
    const hasRadial = Math.abs(impulse.radialQ) > 1e-6;
    const hasPull = Math.abs(impulse.pullVx) > 1e-6 || Math.abs(impulse.pullVy) > 1e-6;
    if (!hasRadial && !hasPull) return [0, 0];
    const dc = Math.hypot(x - 0.5, y - 0.5) / CUP_UV_RADIUS;
    const d2c = dc * dc;
    const wf = Math.max(0, 1 - d2c * d2c);
    if (wf <= 0) return [0, 0];
    const dx = x - impulse.u;
    const dy = y - impulse.v;
    const d2 = dx * dx + dy * dy;
    let vx = 0;
    let vy = 0;
    if (hasRadial) {
      const k = (impulse.radialQ * wf) / (d2 + impulse.radialSigma * impulse.radialSigma);
      vx += dx * k;
      vy += dy * k;
    }
    if (hasPull) {
      const w = Math.exp(-d2 / (2 * impulse.pullSigma * impulse.pullSigma)) * wf;
      vx += impulse.pullVx * w;
      vy += impulse.pullVy * w;
    }
    return [vx, vy];
  }

  function advectDyeChannel(src, hat, dst, dt, impulse) {
    for (let j = 0; j < size; j++) {
      const y = (j + 0.5) * invSize;
      for (let i = 0; i < size; i++) {
        const idx = j * size + i;
        if (!mask[idx]) {
          hat[idx] = src[idx];
          continue;
        }
        const x = (i + 0.5) * invSize;
        const [ex, ey] = surfaceVel(x, y, impulse);
        const ux = u[idx] + ex;
        const uy = v[idx] + ey;
        if (Math.abs(ux) + Math.abs(uy) < 1e-4) {
          hat[idx] = src[idx];
          continue;
        }
        hat[idx] = bilinear(src, x - ux * dt, y - uy * dt);
      }
    }
    for (let j = 0; j < size; j++) {
      const y = (j + 0.5) * invSize;
      for (let i = 0; i < size; i++) {
        const idx = j * size + i;
        if (!mask[idx]) {
          dst[idx] = src[idx];
          continue;
        }
        const x = (i + 0.5) * invSize;
        const [ex, ey] = surfaceVel(x, y, impulse);
        const ux = u[idx] + ex;
        const uy = v[idx] + ey;
        if (Math.abs(ux) + Math.abs(uy) < 1e-4) {
          dst[idx] = src[idx];
          continue;
        }
        const bx = x - ux * dt;
        const by = y - uy * dt;
        const back = bilinear(hat, x + ux * dt, y + uy * dt);
        const corrected = hat[idx] + 0.5 * (src[idx] - back);
        const [lo, hi] = sampleClampedBounds(src, bx, by);
        dst[idx] = clamp(corrected, lo, hi);
      }
    }
  }

  function step(dtSeconds, impulse = null) {
    const dt = clamp(dtSeconds, 0, MAX_STEP_DT);
    if (dt <= 0) return;

    // 1. Впорскування імпульсу та фарбування мікропінкою / кремою
    if (impulse) {
      const iu = impulse.u;
      const iv = impulse.v;
      const invForce2 = 1 / (2 * impulse.forceRadius * impulse.forceRadius);
      const invDye2 = 1 / (2 * impulse.dyeRadius * impulse.dyeRadius);
      const [dr, dg, db] = impulse.dyeColor;
      const dtRatio = dt / FIXED_DT;

      for (let j = 0; j < size; j++) {
        const y = (j + 0.5) * invSize;
        const dy = y - iv;
        const dy2 = dy * dy;
        for (let i = 0; i < size; i++) {
          const idx = j * size + i;
          if (!mask[idx]) continue;
          const x = (i + 0.5) * invSize;
          const dx = x - iu;
          const d2 = dx * dx + dy2;

          const fw = Math.exp(-d2 * invForce2);
          if (fw > 0.002) {
            u[idx] += impulse.fx * dt * fw;
            v[idx] += impulse.fy * dt * fw;
          }

          if (impulse.dyeAlpha > 1e-5) {
            const dw = Math.exp(-d2 * invDye2);
            if (dw > 0.002) {
              const alpha = clamp(1 - Math.exp(-impulse.dyeAlpha * dtRatio * dw), 0, 1);
              r[idx] += (dr - r[idx]) * alpha;
              g[idx] += (dg - g[idx]) * alpha;
              b[idx] += (db - b[idx]) * alpha;
            }
          }
        }
      }
    }

    // 2. Вихори (curl) і vorticity confinement
    for (let j = 1; j < size - 1; j++) {
      for (let i = 1; i < size - 1; i++) {
        const idx = j * size + i;
        if (!mask[idx]) {
          curl[idx] = 0;
          continue;
        }
        const vR = mask[idx + 1] ? v[idx + 1] : 0;
        const vL = mask[idx - 1] ? v[idx - 1] : 0;
        const uD = mask[idx + size] ? u[idx + size] : 0;
        const uU = mask[idx - size] ? u[idx - size] : 0;
        curl[idx] = 0.5 * (vR - vL - (uD - uU));
      }
    }

    for (let j = 1; j < size - 1; j++) {
      for (let i = 1; i < size - 1; i++) {
        const idx = j * size + i;
        if (!mask[idx]) continue;
        const cL = Math.abs(curl[idx - 1]);
        const cR = Math.abs(curl[idx + 1]);
        const cU = Math.abs(curl[idx - size]);
        const cD = Math.abs(curl[idx + size]);
        let gx = 0.5 * (cR - cL) * size;
        let gy = 0.5 * (cD - cU) * size;
        const mag = Math.hypot(gx, gy) + 1e-5;
        gx /= mag;
        gy /= mag;
        const c = curl[idx];
        u[idx] += VORTICITY_STRENGTH * gy * c * dt;
        v[idx] -= VORTICITY_STRENGTH * gx * c * dt;
      }
    }

    enforceWall(u, v);

    // 3. Чиста дивергенція нестисливої складової швидкості
    for (let j = 1; j < size - 1; j++) {
      for (let i = 1; i < size - 1; i++) {
        const idx = j * size + i;
        if (!mask[idx]) {
          div[idx] = 0;
          continue;
        }
        const uR = mask[idx + 1] ? u[idx + 1] : 0;
        const uL = mask[idx - 1] ? u[idx - 1] : 0;
        const vD = mask[idx + size] ? v[idx + size] : 0;
        const vU = mask[idx - size] ? v[idx - size] : 0;
        div[idx] = 0.5 * (uR - uL + (vD - vU)) * size;
      }
    }

    // 4. Розв'язок Пуассона для тиску методом Якобі (однорідні умови Неймана на стінці)
    const h2 = h * h;
    for (let it = 0; it < JACOBI_ITERS; it++) {
      for (let j = 1; j < size - 1; j++) {
        for (let i = 1; i < size - 1; i++) {
          const idx = j * size + i;
          if (!mask[idx]) {
            pTmp[idx] = 0;
            continue;
          }
          const pC = p[idx];
          const pL = mask[idx - 1] ? p[idx - 1] : pC;
          const pR = mask[idx + 1] ? p[idx + 1] : pC;
          const pU = mask[idx - size] ? p[idx - size] : pC;
          const pD = mask[idx + size] ? p[idx + size] : pC;
          pTmp[idx] = 0.25 * (pL + pR + pU + pD - div[idx] * h2);
        }
      }
      p.set(pTmp);
    }

    // 5. Віднімання градієнта тиску
    for (let j = 1; j < size - 1; j++) {
      for (let i = 1; i < size - 1; i++) {
        const idx = j * size + i;
        if (!mask[idx]) continue;
        const pC = p[idx];
        const pL = mask[idx - 1] ? p[idx - 1] : pC;
        const pR = mask[idx + 1] ? p[idx + 1] : pC;
        const pU = mask[idx - size] ? p[idx - size] : pC;
        const pD = mask[idx + size] ? p[idx + size] : pC;
        u[idx] -= 0.5 * (pR - pL) * size;
        v[idx] -= 0.5 * (pD - pU) * size;
      }
    }
    enforceWall(u, v);

    // 6. Напівлагранжева адвекція швидкості з в'язким загасанням
    const decay = Math.exp(-VELOCITY_DECAY_RATE * dt);
    for (let j = 0; j < size; j++) {
      const y = (j + 0.5) * invSize;
      for (let i = 0; i < size; i++) {
        const idx = j * size + i;
        if (!mask[idx]) {
          uTmp[idx] = 0;
          vTmp[idx] = 0;
          continue;
        }
        const x = (i + 0.5) * invSize;
        const bx = x - u[idx] * dt;
        const by = y - v[idx] * dt;
        uTmp[idx] = bilinear(u, bx, by) * decay;
        vTmp[idx] = bilinear(v, bx, by) * decay;
      }
    }
    u.set(uTmp);
    v.set(vTmp);
    enforceWall(u, v);

    // 7. MacCormack-адвекція кольору з Helmholtz-розкладом (u_incomp + u_expand)
    advectDyeChannel(r, rHat, rTmp, dt, impulse);
    advectDyeChannel(g, gHat, gTmp, dt, impulse);
    advectDyeChannel(b, bHat, bTmp, dt, impulse);
    r.set(rTmp);
    g.set(gTmp);
    b.set(bTmp);

    let sumSq = 0;
    for (let idx = 0; idx < n; idx++) {
      if (mask[idx]) sumSq += u[idx] * u[idx] + v[idx] * v[idx];
    }
    energy = maskCount > 0 ? sumSq / maskCount : 0;
  }

  function sampleRgb(uvx, uvy) {
    return [bilinear(r, uvx, uvy), bilinear(g, uvx, uvy), bilinear(b, uvx, uvy)];
  }

  function sampleVelocity(uvx, uvy) {
    return [bilinear(u, uvx, uvy), bilinear(v, uvx, uvy)];
  }

  function renderToImageData(imageData) {
    const data = imageData.data;
    const aaEdge = 1.6 * invSize;
    for (let j = 0; j < size; j++) {
      const y = (j + 0.5) * invSize - 0.5;
      for (let i = 0; i < size; i++) {
        const idx = j * size + i;
        const px = idx * 4;
        const x = (i + 0.5) * invSize - 0.5;
        const dist = Math.hypot(x, y);
        const alpha = clamp((CUP_UV_RADIUS - dist) / aaEdge + 0.5, 0, 1);
        if (alpha <= 0) {
          data[px] = 0;
          data[px + 1] = 0;
          data[px + 2] = 0;
          data[px + 3] = 0;
          continue;
        }

        // Легкий мікро-рельєф пінки від градієнта яскравості
        const iL = Math.max(0, i - 1);
        const iR = Math.min(size - 1, i + 1);
        const jU = Math.max(0, j - 1);
        const jD = Math.min(size - 1, j + 1);
        const lL = r[j * size + iL] * 0.3 + g[j * size + iL] * 0.59 + b[j * size + iL] * 0.11;
        const lR = r[j * size + iR] * 0.3 + g[j * size + iR] * 0.59 + b[j * size + iR] * 0.11;
        const lU = r[jU * size + i] * 0.3 + g[jU * size + i] * 0.59 + b[jU * size + i] * 0.11;
        const lD = r[jD * size + i] * 0.3 + g[jD * size + i] * 0.59 + b[jD * size + i] * 0.11;
        const relief = ((lR - lL) * -0.65 + (lU - lD) * 0.76) * 0.18;

        const normDist = dist / CUP_UV_RADIUS;
        const meniscus = Math.max(0, (normDist - 0.72) / 0.28);
        const rimShade = 1 - meniscus * meniscus * 0.38;
        const sheen = Math.max(0, 1 - Math.hypot(x + 0.15, y + 0.15) / 0.28);
        const sheenAdd = sheen * sheen * 0.12;

        data[px] = Math.round(clamp((r[idx] + relief) * rimShade + sheenAdd, 0, 1) * 255);
        data[px + 1] = Math.round(clamp((g[idx] + relief * 0.96) * rimShade + sheenAdd * 0.95, 0, 1) * 255);
        data[px + 2] = Math.round(clamp((b[idx] + relief * 0.9) * rimShade + sheenAdd * 0.85, 0, 1) * 255);
        data[px + 3] = Math.round(alpha * 255);
      }
    }
  }

  reset();
  return {
    size,
    mask,
    u,
    v,
    reset,
    step,
    sampleRgb,
    sampleVelocity,
    getEnergy: () => energy,
    renderToImageData,
  };
}

/**
 * Інтерактивна сесія латте-арту з фіксованим кроком часу та двома режимами вливу:
 * - 'low'  (низький влив): молоко ллється на поверхню, розтікається та огортає стінку чашки
 * - 'high' (високий влив): пірнає під крему, розрізає та протягує візерунок
 */
export function createLatteSession({ useCpuFluid = true, gridSize = 88 } = {}) {
  const grid = useCpuFluid ? createFluidGrid(gridSize) : null;
  let pourMode = 'low';
  let fill = 0;
  let pouring = false;
  let bx = CUP.cx;
  let by = CUP.cy;
  let tx = CUP.cx;
  let ty = CUP.cy;
  let nvx = 0;
  let nvy = 0;
  let lowPoured = false;
  let hasPoured = false;
  let autoPhase = 0;
  let lastSpeed = 0;

  function snapshot() {
    return {
      fill,
      progress: fill,
      pourMode,
      lowPoured,
      hasPoured,
      autoComplete: autoPhase >= 1,
      lastSpeed,
    };
  }

  function setPourMode(mode) {
    if (mode === 'low' || mode === 'high') {
      pourMode = mode;
    }
    return snapshot();
  }

  function startPour(x, y) {
    if (!isInsideCup(x, y)) return false;
    bx = x;
    by = y;
    tx = x;
    ty = y;
    nvx = 0;
    nvy = 0;
    pouring = true;
    lastSpeed = 24;
    return true;
  }

  function setTarget(x, y) {
    [tx, ty] = clampToCup(x, y, 2);
  }

  function step(dtSeconds = FIXED_DT) {
    const dt = clamp(dtSeconds, 0, MAX_STEP_DT);
    let impulse = null;

    if (pouring && dt > 0) {
      const k = 1 - Math.exp(-NOZZLE_SPRING_RATE * dt);
      const nx = bx + (tx - bx) * k;
      const ny = by + (ty - by) * k;
      const dx = nx - bx;
      const dy = ny - by;
      const stepDistSvg = Math.hypot(dx, dy);

      const scaleUv = CUP_UV_RADIUS / CUP.r;
      nvx = (dx / dt) * scaleUv;
      nvy = (dy / dt) * scaleUv;
      bx = nx;
      by = ny;

      lastSpeed = stepDistSvg / dt;
      fill = Math.min(1, fill + dt / FILL_SECONDS);
      hasPoured = true;

      if (pourMode === 'low') {
        lowPoured = true;
      }

      const [u, v] = svgToUv(bx, by);
      impulse = computePourImpulse({ mode: pourMode, u, v, vx: nvx, vy: nvy });
    } else {
      nvx *= 0.8;
      nvy *= 0.8;
      lastSpeed *= 0.85;
    }

    if (grid) grid.step(dt, impulse);
    return { impulse, snapshot: snapshot() };
  }

  function endPour() {
    pouring = false;
    lastSpeed = 0;
  }

  /** Клавіатурне авто-наливання: 72% погойдування низьким вливом + 28% висока протяжка вниз. */
  function advanceAuto(dtSeconds = FIXED_DT) {
    if (autoPhase >= 1) return step(dtSeconds);
    const dt = clamp(dtSeconds, 0, MAX_STEP_DT);
    const prevPhase = autoPhase;
    autoPhase = Math.min(1, autoPhase + dt / FILL_SECONDS);

    if (prevPhase === 0) {
      pourMode = 'low';
      startPour(CUP.cx, CUP.cy + 6);
    }

    if (autoPhase <= 0.72) {
      pourMode = 'low';
      const local = autoPhase / 0.72;
      const targetX = CUP.cx + Math.sin(local * Math.PI * 5.5) * 20;
      const targetY = CUP.cy + 6 - local * 20;
      setTarget(targetX, targetY);
    } else {
      if (prevPhase <= 0.72) {
        pourMode = 'high';
        bx = CUP.cx;
        by = CUP.cy - 54;
        setTarget(CUP.cx, CUP.cy - 54);
      }
      const pullT = (autoPhase - 0.72) / 0.28;
      setTarget(CUP.cx, CUP.cy - 54 + pullT * 108);
    }

    const res = step(dt);
    fill = autoPhase;
    return { impulse: res.impulse, snapshot: snapshot() };
  }

  function outcome() {
    return lowPoured || fill > 0.05 ? 'perfect' : 'low';
  }

  function reset() {
    pourMode = 'low';
    fill = 0;
    pouring = false;
    bx = CUP.cx;
    by = CUP.cy;
    tx = CUP.cx;
    ty = CUP.cy;
    nvx = 0;
    nvy = 0;
    lowPoured = false;
    hasPoured = false;
    autoPhase = 0;
    lastSpeed = 0;
    grid?.reset();
    return snapshot();
  }

  return {
    setPourMode,
    startPour,
    setTarget,
    step,
    endPour,
    advanceAuto,
    snapshot,
    outcome,
    reset,
    getGrid: () => grid,
    getNozzle: () => ({ x: bx, y: by, active: pouring }),
  };
}
