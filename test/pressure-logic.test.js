import { describe, it, expect } from 'vitest';
import {
  PRESSURE,
  PRESSURE_TEXT,
  angleForPressure,
  createPressureSession,
  messageForPressure,
  outcomeForPressure,
  pressureAt,
} from '../src/games/pressure-logic.js';

describe('PRESSURE constants & text', () => {
  it('містить коректні межі тиску та тексти українською', () => {
    expect(PRESSURE.min).toBe(0);
    expect(PRESSURE.max).toBe(15);
    expect(PRESSURE.perfectMin).toBe(7.8);
    expect(PRESSURE.perfectMax).toBe(10.3);
    expect(PRESSURE_TEXT.title).toBe('Спіймай 9 бар');
    expect(PRESSURE_TEXT.replay).toBe('Спіймати ще раз');
  });
});

describe('angleForPressure', () => {
  it('лінійно переводить граничні та середні значення тиску у кути', () => {
    expect(angleForPressure(0)).toBe(-130);
    expect(angleForPressure(7.5)).toBe(0);
    expect(angleForPressure(15)).toBe(130);
  });

  it('обмежує значення поза діапазоном [min, max]', () => {
    expect(angleForPressure(-5)).toBe(-130);
    expect(angleForPressure(-0.01)).toBe(-130);
    expect(angleForPressure(15.01)).toBe(130);
    expect(angleForPressure(42)).toBe(130);
  });
});

describe('pressureAt', () => {
  it('завжди залишається в межах [sweepMin, sweepMax]', () => {
    for (let i = 0; i <= 120; i++) {
      const bar = pressureAt(i * 0.1);
      expect(bar).toBeGreaterThanOrEqual(PRESSURE.sweepMin - 1e-9);
      expect(bar).toBeLessThanOrEqual(PRESSURE.sweepMax + 1e-9);
    }
  });

  it('плавно рухається вгору і вниз за повний період', () => {
    const start = pressureAt(0);
    const quarter = pressureAt(PRESSURE.periodSec / 4);
    const peak = pressureAt(PRESSURE.periodSec / 2);
    const threeQuarter = pressureAt((PRESSURE.periodSec * 3) / 4);
    const end = pressureAt(PRESSURE.periodSec);

    expect(start).toBeCloseTo(PRESSURE.sweepMin, 5);
    expect(quarter).toBeCloseTo((PRESSURE.sweepMin + PRESSURE.sweepMax) / 2, 5);
    expect(peak).toBeCloseTo(PRESSURE.sweepMax, 5);
    expect(threeQuarter).toBeCloseTo((PRESSURE.sweepMin + PRESSURE.sweepMax) / 2, 5);
    expect(end).toBeCloseTo(PRESSURE.sweepMin, 5);
  });

  it('враховує reducedMotion із повільнішим періодом', () => {
    expect(pressureAt(PRESSURE.reducedPeriodSec / 2, { reducedMotion: true })).toBeCloseTo(
      PRESSURE.sweepMax,
      5,
    );
    expect(pressureAt(PRESSURE.periodSec / 2, { reducedMotion: true })).toBeCloseTo(
      (PRESSURE.sweepMin + PRESSURE.sweepMax) / 2,
      5,
    );
    expect(pressureAt(PRESSURE.reducedPeriodSec, { reducedMotion: true })).toBeCloseTo(PRESSURE.sweepMin, 5);
  });
});

describe('outcomeForPressure та messageForPressure', () => {
  it('коректно визначає low, perfect (включно з краями 7.8 та 10.3) і overflow', () => {
    expect(outcomeForPressure(1.5)).toBe('low');
    expect(outcomeForPressure(7.79)).toBe('low');
    expect(outcomeForPressure(7.8)).toBe('perfect');
    expect(outcomeForPressure(9.0)).toBe('perfect');
    expect(outcomeForPressure(10.3)).toBe('perfect');
    expect(outcomeForPressure(10.31)).toBe('overflow');
    expect(outcomeForPressure(14.5)).toBe('overflow');
  });

  it('повертає очікувані повідомлення з форматуванням до 1 знаку', () => {
    expect(messageForPressure(9.0)).toBe('Ідеальні 9 бар! Еспресо з оксамитовою кремою ☕');
    expect(messageForPressure(12.34)).toBe('Ого, тиск 12.3 бар! Міцний рістрето 😄');
    expect(messageForPressure(4.56)).toBe('Ніжний м’який шот (4.6 бар) — теж смачно ☕');
  });
});

describe('createPressureSession', () => {
  it('advance рухає стрілку та оновлює inZone, lock фіксує стан', () => {
    const session = createPressureSession({ reducedMotion: false, initialPhase: 0 });
    const init = session.snapshot();
    expect(init.bar).toBeCloseTo(PRESSURE.sweepMin, 5);
    expect(init.locked).toBe(false);
    expect(init.inZone).toBe(false);
    expect(init.outcome).toBeNull();
    expect(init.message).toBe('');

    // Чверть періоду -> рівно середина (8.0 бар, усередині золотої зони 7.8..10.3)
    const mid = session.advance(PRESSURE.periodSec / 4);
    expect(mid.bar).toBeCloseTo(8.0, 5);
    expect(mid.angle).toBeCloseTo(angleForPressure(8.0), 5);
    expect(mid.inZone).toBe(true);
    expect(mid.locked).toBe(false);

    // Ігнорує від’ємне dt
    const same = session.advance(-1);
    expect(same.bar).toBeCloseTo(8.0, 5);

    const lockedSnap = session.lock();
    expect(lockedSnap.locked).toBe(true);
    expect(lockedSnap.outcome).toBe('perfect');
    expect(lockedSnap.message).toBe(messageForPressure(lockedSnap.bar));

    // Подальший advance після lock не змінює тиск
    const frozen = session.advance(0.7);
    expect(frozen.bar).toBe(lockedSnap.bar);
    expect(frozen.angle).toBe(lockedSnap.angle);
    expect(frozen.locked).toBe(true);
    expect(frozen.outcome).toBe('perfect');
  });

  it('reset розблоковує сесію та оновлює параметри', () => {
    const session = createPressureSession({ reducedMotion: false, initialPhase: 0 });
    session.advance(PRESSURE.periodSec / 2);
    const locked = session.lock();
    expect(locked.outcome).toBe('overflow');

    const fresh = session.reset({ reducedMotion: true, initialPhase: 0 });
    expect(fresh.locked).toBe(false);
    expect(fresh.outcome).toBeNull();
    expect(fresh.message).toBe('');
    expect(fresh.bar).toBeCloseTo(PRESSURE.sweepMin, 5);

    // Перевіряємо, що новий reducedMotion застосовано
    const afterQuarterFast = session.advance(PRESSURE.periodSec / 2);
    expect(afterQuarterFast.bar).toBeCloseTo((PRESSURE.sweepMin + PRESSURE.sweepMax) / 2, 5);
  });
});
