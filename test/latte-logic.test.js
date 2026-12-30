import { describe, it, expect } from 'vitest';
import {
  CUP,
  CUP_UV_RADIUS,
  FIXED_DT,
  clampToCup,
  computePourImpulse,
  createFluidGrid,
  createLatteSession,
  isInsideCup,
  svgToUv,
} from '../src/games/latte-logic.js';

function distFromCenter(x, y) {
  return Math.hypot(x - CUP.cx, y - CUP.cy);
}

function luma(rgb) {
  return rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
}

describe('геометрія та UV-координати чашки', () => {
  it('isInsideCup, clampToCup і svgToUv працюють узгоджено', () => {
    expect(isInsideCup(CUP.cx, CUP.cy)).toBe(true);
    expect(isInsideCup(CUP.cx + CUP.r + 5, CUP.cy)).toBe(false);

    const [cx, cy] = clampToCup(CUP.cx + 200, CUP.cy, 2);
    expect(distFromCenter(cx, cy)).toBeCloseTo(CUP.r - 2, 5);

    const [u0, v0] = svgToUv(CUP.cx, CUP.cy);
    expect(u0).toBeCloseTo(0.5, 5);
    expect(v0).toBeCloseTo(0.5, 5);

    const [uR, vT] = svgToUv(CUP.cx + CUP.r, CUP.cy - CUP.r);
    expect(uR).toBeCloseTo(0.5 + CUP_UV_RADIUS, 5);
    expect(vT).toBeCloseTo(0.5 - CUP_UV_RADIUS, 5);
  });
});

describe('computePourImpulse', () => {
  it('низький влив дає додатне радіальне розтікання, потік уперед і світлу мікропінку', () => {
    const imp = computePourImpulse({ mode: 'low', u: 0.5, v: 0.56, vx: 0, vy: 0 });
    expect(imp.radialQ).toBeGreaterThan(0);
    expect(imp.fy).toBeLessThan(0);
    expect(luma(imp.dyeColor)).toBeGreaterThan(0.9);
  });

  it('високий влив поєднує мʼяке розтікання зверху, вузьку протяжку й делікатне змішування креми', () => {
    const lowImp = computePourImpulse({ mode: 'low', u: 0.5, v: 0.35, vx: 0, vy: 0.8 });
    const imp = computePourImpulse({ mode: 'high', u: 0.5, v: 0.35, vx: 0, vy: 0.8 });
    expect(imp.radialQ).toBeGreaterThan(0);
    expect(imp.radialQ).toBeLessThan(lowImp.radialQ);
    expect(imp.pullVy).toBeGreaterThan(0.4);
    expect(imp.pullSigma).toBeLessThanOrEqual(0.035);
    expect(imp.dyeAlpha).toBeGreaterThan(0);
    expect(imp.dyeAlpha).toBeLessThan(0.08);
  });
});

describe('createFluidGrid (2D Навʼє–Стокс)', () => {
  it('низький влив фізично розтікається уперед по чашці, тримає стінки й має інерцію', () => {
    const grid = createFluidGrid(48);
    const farBefore = luma(grid.sampleRgb(0.5, 0.38));
    const sideBefore = luma(grid.sampleRgb(0.4, 0.52));

    const imp = computePourImpulse({ mode: 'low', u: 0.5, v: 0.56, vx: 0, vy: 0 });
    for (let i = 0; i < 75; i++) {
      grid.step(FIXED_DT, imp);
    }

    const farAfter = luma(grid.sampleRgb(0.5, 0.38));
    const sideAfter = luma(grid.sampleRgb(0.4, 0.52));
    expect(farAfter).toBeGreaterThan(farBefore + 0.1);
    expect(sideAfter).toBeGreaterThan(sideBefore + 0.02);

    // Поза маскою чашки швидкість завжди нульова
    for (let idx = 0; idx < grid.mask.length; idx++) {
      if (!grid.mask[idx]) {
        expect(grid.u[idx]).toBe(0);
        expect(grid.v[idx]).toBe(0);
      }
    }

    // Інерція: після зупинки вливу рідина продовжує рухатись і поступово заспокоюється
    const energyAtStop = grid.getEnergy();
    expect(energyAtStop).toBeGreaterThan(0.0005);
    grid.step(FIXED_DT, null);
    expect(grid.getEnergy()).toBeGreaterThan(energyAtStop * 0.5);
    for (let i = 0; i < 90; i++) grid.step(FIXED_DT, null);
    expect(grid.getEnergy()).toBeLessThan(energyAtStop * 0.25);
  });

  it('високий влив рухає рідину зверху й витягує вузький рівний шип із краю пінки', () => {
    // Стаціонарний високий влив справді створює рух рідини в чашці
    const stillGrid = createFluidGrid(48);
    const stillImp = computePourImpulse({ mode: 'high', u: 0.5, v: 0.5, vx: 0, vy: 0 });
    for (let i = 0; i < 20; i++) stillGrid.step(FIXED_DT, stillImp);
    expect(stillGrid.getEnergy()).toBeGreaterThan(0.00005);

    const grid = createFluidGrid(48);
    const pourImp = computePourImpulse({ mode: 'low', u: 0.5, v: 0.48, vx: 0, vy: 0 });
    for (let i = 0; i < 65; i++) grid.step(FIXED_DT, pourImp);

    const avgLuma = () => {
      let sum = 0;
      let count = 0;
      for (let j = 6; j < 42; j += 2) {
        for (let i = 6; i < 42; i += 2) {
          sum += luma(grid.sampleRgb((i + 0.5) / 48, (j + 0.5) / 48));
          count++;
        }
      }
      return sum / count;
    };

    const avgBefore = avgLuma();
    const tailCenterBefore = luma(grid.sampleRgb(0.5, 0.68));

    // Плавна протяжка від нижнього краю плями вниз у режимі високого вливу
    for (let i = 0; i < 24; i++) {
      const v = 0.56 + (i / 23) * 0.18;
      const pullImp = computePourImpulse({ mode: 'high', u: 0.5, v, vx: 0, vy: 0.55 });
      grid.step(FIXED_DT, pullImp);
    }

    const avgAfter = avgLuma();
    const tailCenterAfter = luma(grid.sampleRgb(0.5, 0.68));
    const leftFlankAfter = luma(grid.sampleRgb(0.42, 0.68));
    const rightFlankAfter = luma(grid.sampleRgb(0.58, 0.68));

    expect(avgAfter).toBeLessThanOrEqual(avgBefore + 0.02);
    expect(avgAfter).toBeGreaterThanOrEqual(avgBefore - 0.03);
    expect(tailCenterAfter).toBeGreaterThan(tailCenterBefore + 0.1);
    expect(tailCenterAfter).toBeGreaterThan(leftFlankAfter + 0.12);
    expect(tailCenterAfter).toBeGreaterThan(rightFlankAfter + 0.12);
  });
});

describe('createLatteSession (вільне малювання з кнопкою готово)', () => {
  it('ігнорує старт поза чашкою', () => {
    const s = createLatteSession({ useCpuFluid: false });
    expect(s.startPour(0, 0)).toBe(false);
    expect(s.snapshot().hasPoured).toBe(false);
  });

  it('дозволяє лити вільно без автозупинки навіть після FILL_SECONDS', () => {
    const s = createLatteSession({ useCpuFluid: false });
    expect(s.outcome()).toBe('low');
    s.startPour(CUP.cx, CUP.cy);
    let lastImpulse = null;
    for (let i = 0; i < 700; i++) {
      lastImpulse = s.step(FIXED_DT).impulse;
    }
    expect(lastImpulse).not.toBeNull();
    expect(s.snapshot().hasPoured).toBe(true);
    expect(s.snapshot().lowPoured).toBe(true);
    expect(s.outcome()).toBe('perfect');
  });

  it('клавіатурне advanceAuto проходить фазу низького вливу й високої протяжки до autoComplete', () => {
    const s = createLatteSession({ useCpuFluid: false });
    let sawHigh = false;
    let snap = s.snapshot();
    for (let i = 0; i < 700; i++) {
      const res = s.advanceAuto(FIXED_DT);
      snap = res.snapshot;
      if (snap.pourMode === 'high') sawHigh = true;
      if (snap.autoComplete) break;
    }
    expect(sawHigh).toBe(true);
    expect(snap.autoComplete).toBe(true);
    expect(snap.hasPoured).toBe(true);
    expect(s.outcome()).toBe('perfect');
  });

  it('reset повністю скидає стан і повертає низький влив', () => {
    const s = createLatteSession({ useCpuFluid: false });
    s.startPour(CUP.cx, CUP.cy);
    s.step(FIXED_DT);
    s.setPourMode('high');
    const fresh = s.reset();
    expect(fresh.fill).toBe(0);
    expect(fresh.hasPoured).toBe(false);
    expect(fresh.lowPoured).toBe(false);
    expect(fresh.pourMode).toBe('low');
    expect(s.outcome()).toBe('low');
  });
});
