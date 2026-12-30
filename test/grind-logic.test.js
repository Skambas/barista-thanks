import { describe, it, expect } from 'vitest';
import { GRIND, createGrindSession, outcomeForTaps } from '../src/games/grind-logic.js';

describe('outcomeForTaps', () => {
  it('повертає low до targetTaps, perfect до overGrindTaps-1 і overflow від overGrindTaps', () => {
    expect(outcomeForTaps(0)).toBe('low');
    expect(outcomeForTaps(GRIND.targetTaps - 1)).toBe('low');
    expect(outcomeForTaps(GRIND.targetTaps)).toBe('perfect');
    expect(outcomeForTaps(GRIND.overGrindTaps - 1)).toBe('perfect');
    expect(outcomeForTaps(GRIND.overGrindTaps)).toBe('overflow');
    expect(outcomeForTaps(GRIND.overGrindTaps + 5)).toBe('overflow');
  });
});

describe('createGrindSession', () => {
  it('tap() збільшує taps і targetAngle, обмежує progress до 1 і виставляє прапорці станів', () => {
    const s = createGrindSession();
    expect(s.snapshot()).toEqual({
      taps: 0,
      progress: 0,
      targetAngle: 0,
      ready: false,
      overGround: false,
      canIdleFinish: false,
    });

    let snap = s.snapshot();
    for (let i = 1; i <= GRIND.overGrindTaps + 1; i++) {
      snap = s.tap();
      expect(snap.taps).toBe(i);
      expect(snap.targetAngle).toBe(i * GRIND.degPerTap);
      expect(snap.progress).toBe(Math.min(1, i / GRIND.targetTaps));
      expect(snap.canIdleFinish).toBe(i >= GRIND.minFinishTaps && i < GRIND.targetTaps);
      expect(snap.ready).toBe(i >= GRIND.targetTaps);
      expect(snap.overGround).toBe(i >= GRIND.overGrindTaps);
    }

    expect(snap.progress).toBe(1);
    expect(s.outcome()).toBe('overflow');
  });

  it('advanceAuto(dt) зупиняється рівно на targetTaps із результатом perfect', () => {
    const s = createGrindSession();
    let snap = s.snapshot();
    for (let i = 0; i < 120; i++) {
      snap = s.advanceAuto(0.05);
    }
    expect(snap.taps).toBe(GRIND.targetTaps);
    expect(snap.progress).toBe(1);
    expect(snap.ready).toBe(true);
    expect(snap.overGround).toBe(false);
    expect(snap.canIdleFinish).toBe(false);
    expect(s.outcome()).toBe('perfect');
  });

  it('advanceAuto(dt) ігнорує від’ємний dt і коректно накопичує інтервали', () => {
    const s = createGrindSession();
    expect(s.advanceAuto(-1).taps).toBe(0);
    expect(s.advanceAuto(GRIND.autoTapIntervalSec * 0.5).taps).toBe(0);
    expect(s.advanceAuto(GRIND.autoTapIntervalSec * 0.5).taps).toBe(1);
  });

  it('reset() повертає сесію до чистого нульового стану', () => {
    const s = createGrindSession();
    for (let i = 0; i < GRIND.targetTaps; i++) s.tap();
    expect(s.outcome()).toBe('perfect');

    const resetSnap = s.reset();
    expect(resetSnap).toEqual({
      taps: 0,
      progress: 0,
      targetAngle: 0,
      ready: false,
      overGround: false,
      canIdleFinish: false,
    });
    expect(s.outcome()).toBe('low');

    // Перевіряємо, що після reset накопичувач autoAcc також скинутий
    expect(s.advanceAuto(GRIND.autoTapIntervalSec * 0.9).taps).toBe(0);
  });
});
