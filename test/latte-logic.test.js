import { describe, it, expect } from 'vitest';
import {
  CUP,
  MAX_EDGE,
  MAX_POLYS,
  MAX_R,
  MAX_VERTS,
  MIN_PULL_FINISH_FILL,
  applyDrop,
  applyTine,
  clampToCup,
  createCirclePoly,
  createLatteSession,
  isInsideCup,
  subdividePoly,
} from '../src/games/latte-logic.js';

function distFromCenter(x, y) {
  return Math.hypot(x - CUP.cx, y - CUP.cy);
}

describe('геометрія мармурування', () => {
  it('createCirclePoly і clampToCup тримають усі вершини всередині чашки', () => {
    const pts = createCirclePoly(CUP.cx, CUP.cy, 20);
    expect(pts.length).toBeGreaterThanOrEqual(64);
    for (let i = 0; i < pts.length; i += 2) {
      expect(isInsideCup(pts[i], pts[i + 1])).toBe(true);
      expect(distFromCenter(pts[i], pts[i + 1])).toBeLessThanOrEqual(MAX_R + 1e-6);
    }
    const [cx, cy] = clampToCup(CUP.cx + 200, CUP.cy, 1.5);
    expect(distFromCenter(cx, cy)).toBeCloseTo(CUP.r - 1.5, 5);
  });

  it('subdividePoly ділить довгі ребра й не перевищує MAX_VERTS', () => {
    const square = [90, 90, 120, 90, 120, 120, 90, 120];
    const sub = subdividePoly(square, MAX_EDGE, MAX_VERTS);
    expect(sub.length).toBeGreaterThan(square.length);
    expect(sub.length / 2).toBeLessThanOrEqual(MAX_VERTS);
  });
});

describe('applyDrop і applyTine', () => {
  it('applyDrop радіально розштовхує існуючу пінку й обмежує MAX_POLYS', () => {
    const polys = [];
    applyDrop(polys, CUP.cx, CUP.cy, 12);
    expect(polys).toHaveLength(1);
    const beforeR = Math.hypot(polys[0].pts[0] - CUP.cx, polys[0].pts[1] - CUP.cy);

    applyDrop(polys, CUP.cx, CUP.cy, 10);
    expect(polys).toHaveLength(2);
    const afterR = Math.hypot(polys[0].pts[0] - CUP.cx, polys[0].pts[1] - CUP.cy);
    expect(afterR).toBeGreaterThan(beforeR);

    for (let i = 0; i < MAX_POLYS + 10; i++) {
      applyDrop(polys, CUP.cx, CUP.cy, 6);
    }
    expect(polys).toHaveLength(MAX_POLYS);
  });

  it('applyTine тягне найближчі вершини за вектором і залишає далекі майже нерухомими', () => {
    const polys = [
      { pts: createCirclePoly(CUP.cx, CUP.cy, 12), tone: 'milk' },
      { pts: createCirclePoly(CUP.cx - 42, CUP.cy - 34, 5), tone: 'milk' },
    ];
    const nearYBefore = polys[0].pts[1];
    const farYBefore = polys[1].pts[1];

    applyTine(polys, CUP.cx, CUP.cy - 10, CUP.cx, CUP.cy + 14, { width: 14, strength: 1.2 });
    const nearYAfter = polys[0].pts[1];
    const farYAfter = polys[1].pts[1];

    expect(nearYAfter - nearYBefore).toBeGreaterThan(10);
    expect(Math.abs(farYAfter - farYBefore)).toBeLessThan(0.5);
  });
});

describe('createLatteSession (PourLatte: низький і високий влив)', () => {
  it('ігнорує старт поза чашкою', () => {
    const s = createLatteSession();
    expect(s.startPour(0, 0)).toBe(false);
    expect(s.snapshot().polyCount).toBe(0);
  });

  it('низький влив додає білі шари пінки й поступово наповнює чашку', () => {
    const s = createLatteSession();
    expect(s.startPour(CUP.cx, CUP.cy)).toBe(true);
    expect(s.snapshot().pourMode).toBe('low');
    for (let i = 0; i < 30; i++) s.holdPour(0.05);
    const snap = s.snapshot();
    expect(snap.polyCount).toBeGreaterThan(5);
    expect(snap.fill).toBeGreaterThan(0.25);
  });

  it('високий влив не додає білих плям, підсвітлює основу, деформує пінку й завершує після протяжки', () => {
    const s = createLatteSession();
    s.startPour(CUP.cx, CUP.cy);
    for (let i = 0; i < 50; i++) s.holdPour(0.05);
    expect(s.snapshot().fill).toBeGreaterThanOrEqual(MIN_PULL_FINISH_FILL);
    const countBefore = s.snapshot().polyCount;
    const fusionBefore = s.snapshot().fusion;
    const sampleYBefore = s.getPolys()[0].pts[1];

    s.endPour();
    s.setPourMode('high');
    s.startPour(CUP.cx, CUP.cy - 30);
    for (let i = 1; i <= 10; i++) {
      s.movePour(CUP.cx, CUP.cy - 30 + i * 7, 0.03);
    }
    const after = s.snapshot();
    expect(after.polyCount).toBe(countBefore);
    expect(after.fusion).toBeGreaterThan(fusionBefore);
    expect(s.getPolys()[0].pts[1]).not.toBeCloseTo(sampleYBefore, 2);

    const endRes = s.endPour();
    expect(endRes.finishAfterPull).toBe(true);
  });

  it('клавіатурне advanceAuto ллє пінку низько, потім протягує високо до complete', () => {
    const s = createLatteSession();
    let snap = s.snapshot();
    let sawHigh = false;
    for (let i = 0; i < 140; i++) {
      snap = s.advanceAuto(0.05);
      if (snap.pourMode === 'high') sawHigh = true;
    }
    expect(sawHigh).toBe(true);
    expect(snap.complete).toBe(true);
    expect(snap.polyCount).toBeGreaterThan(3);
    expect(s.outcome()).toBe('perfect');
  });

  it('reset повністю очищає чашку й повертає низький влив', () => {
    const s = createLatteSession();
    s.startPour(CUP.cx, CUP.cy);
    s.setPourMode('high');
    const fresh = s.reset();
    expect(fresh.fill).toBe(0);
    expect(fresh.fusion).toBe(0);
    expect(fresh.polyCount).toBe(0);
    expect(fresh.pourMode).toBe('low');
  });
});
