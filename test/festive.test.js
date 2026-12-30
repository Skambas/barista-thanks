import { describe, it, expect } from 'vitest';
import { createSnowflakes, stepSnowflakes } from '../src/festive.js';

function makeSeqRng(values) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('createSnowflakes', () => {
  it('створює валідні сніжинки в межах полотна та діапазонів', () => {
    const flakes = createSnowflakes(40, 360, 640, makeSeqRng([0, 0.25, 0.5, 0.75, 1]));
    expect(flakes).toHaveLength(40);
    for (const f of flakes) {
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x).toBeLessThanOrEqual(360);
      expect(f.y).toBeGreaterThanOrEqual(0);
      expect(f.y).toBeLessThanOrEqual(640);
      expect(f.r).toBeGreaterThanOrEqual(1.2);
      expect(f.r).toBeLessThanOrEqual(3.2);
      expect(f.vy).toBeGreaterThanOrEqual(14);
      expect(f.vy).toBeLessThanOrEqual(38);
      expect(f.vx).toBeGreaterThanOrEqual(-6);
      expect(f.vx).toBeLessThanOrEqual(6);
      expect(f.phase).toBeGreaterThanOrEqual(0);
      expect(f.phase).toBeLessThanOrEqual(Math.PI * 2);
      expect(f.alpha).toBeGreaterThanOrEqual(0.25);
      expect(f.alpha).toBeLessThanOrEqual(0.72);
    }
    expect(createSnowflakes(0, 360, 640)).toEqual([]);
  });

  it('досягає меж діапазонів при екстремальних значеннях rng', () => {
    const [minFlake] = createSnowflakes(1, 400, 800, () => 0);
    expect(minFlake).toEqual({ x: 0, y: 0, r: 1.2, vy: 14, vx: -6, phase: 0, alpha: 0.25 });

    const [maxFlake] = createSnowflakes(1, 400, 800, () => 1);
    expect(maxFlake.x).toBe(400);
    expect(maxFlake.y).toBe(800);
    expect(maxFlake.r).toBeCloseTo(3.2, 6);
    expect(maxFlake.vy).toBeCloseTo(38, 6);
    expect(maxFlake.vx).toBeCloseTo(6, 6);
    expect(maxFlake.phase).toBeCloseTo(Math.PI * 2, 6);
    expect(maxFlake.alpha).toBeCloseTo(0.72, 6);
  });
});

describe('stepSnowflakes', () => {
  it('рухає сніжинку вниз і оновлює фазу та горизонтальний зсув', () => {
    const flakes = [{ x: 100, y: 50, r: 2, vy: 20, vx: 4, phase: 0, alpha: 0.5 }];
    const dt = 0.5;
    stepSnowflakes(flakes, dt, 400, 600);
    expect(flakes[0].phase).toBeCloseTo(0.45, 6);
    expect(flakes[0].y).toBeCloseTo(60, 6);
    expect(flakes[0].x).toBeCloseTo(100 + (4 + Math.sin(0.45) * 8) * dt, 6);
  });

  it('переносить сніжинки через нижній, лівий і правий краї', () => {
    const flakes = [
      { x: 120, y: 201, r: 2, vy: 20, vx: 0, phase: 0, alpha: 0.5 },
      { x: -2, y: 50, r: 2, vy: 10, vx: -6, phase: 0, alpha: 0.5 },
      { x: 301, y: 50, r: 2, vy: 10, vx: 6, phase: 0, alpha: 0.5 },
    ];
    stepSnowflakes(flakes, 0.2, 300, 200);
    expect(flakes[0].y).toBe(-2);
    expect(flakes[1].x).toBe(302);
    expect(flakes[2].x).toBe(-2);
  });

  it('ігнорує некоректний або нульовий крок часу', () => {
    const flakes = [{ x: 50, y: 50, r: 2, vy: 20, vx: 3, phase: 1, alpha: 0.4 }];
    stepSnowflakes(flakes, 0, 300, 200);
    stepSnowflakes(flakes, -1, 300, 200);
    stepSnowflakes(flakes, Number.NaN, 300, 200);
    expect(flakes[0]).toEqual({ x: 50, y: 50, r: 2, vy: 20, vx: 3, phase: 1, alpha: 0.4 });
  });
});
