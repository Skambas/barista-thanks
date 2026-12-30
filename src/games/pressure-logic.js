/** Чиста логіка міні-гри «Спіймай 9 бар»: без залежностей і без DOM. */

export const PRESSURE = {
  min: 0,
  max: 15,
  sweepMin: 1.5,
  sweepMax: 14.5,
  perfectMin: 7.8,
  perfectMax: 10.3,
  periodSec: 2.8,
  reducedPeriodSec: 5.6,
  startAngle: -130,
  endAngle: 130,
};

export const PRESSURE_TEXT = {
  title: 'Спіймай 9 бар',
  idle: 'Тапни по манометру, коли стрілка в золотій зоні (9 бар)',
  replay: 'Спіймати ще раз',
};

/** Переводить тиск (бар) у кут стрілки в градусах із обмеженням [min, max]. */
export function angleForPressure(bar) {
  const clamped = Math.max(PRESSURE.min, Math.min(PRESSURE.max, bar));
  const t = (clamped - PRESSURE.min) / (PRESSURE.max - PRESSURE.min);
  return PRESSURE.startAngle + t * (PRESSURE.endAngle - PRESSURE.startAngle);
}

/** Плавний косинусний пінг-понг тиску між sweepMin та sweepMax. */
export function pressureAt(elapsedSec, { reducedMotion = false, phase = 0 } = {}) {
  const period = reducedMotion ? PRESSURE.reducedPeriodSec : PRESSURE.periodSec;
  const u = (1 - Math.cos((elapsedSec / period) * Math.PI * 2 + phase)) / 2;
  return PRESSURE.sweepMin + u * (PRESSURE.sweepMax - PRESSURE.sweepMin);
}

/** Класифікує зафіксований тиск: 'perfect', 'overflow' або 'low'. */
export function outcomeForPressure(bar) {
  if (bar >= PRESSURE.perfectMin && bar <= PRESSURE.perfectMax) return 'perfect';
  if (bar > PRESSURE.perfectMax) return 'overflow';
  return 'low';
}

/** Повертає дружнє повідомлення для зафіксованого тиску. */
export function messageForPressure(bar) {
  const outcome = outcomeForPressure(bar);
  if (outcome === 'perfect') return 'Ідеальні 9 бар! Еспресо з оксамитовою кремою ☕';
  if (outcome === 'overflow') return `Ого, тиск ${bar.toFixed(1)} бар! Міцний рістрето 😄`;
  return `Ніжний м’який шот (${bar.toFixed(1)} бар) — теж смачно ☕`;
}

/**
 * Сесія манометра еспресо-машини: плавний рух стрілки, фіксація одним тапом
 * та чисте скидання для повторної спроби.
 */
export function createPressureSession({ reducedMotion = false, initialPhase = 0 } = {}) {
  let reduced = reducedMotion;
  let phase = initialPhase;
  let elapsed = 0;
  let bar = pressureAt(0, { reducedMotion: reduced, phase });
  let locked = false;
  let outcome = null;
  let message = '';

  function snapshot() {
    return {
      bar,
      angle: angleForPressure(bar),
      locked,
      inZone: bar >= PRESSURE.perfectMin && bar <= PRESSURE.perfectMax,
      outcome,
      message,
    };
  }

  function advance(dtSeconds) {
    if (locked) return snapshot();
    elapsed += Math.max(0, dtSeconds);
    bar = pressureAt(elapsed, { reducedMotion: reduced, phase });
    return snapshot();
  }

  function lock() {
    if (!locked) {
      locked = true;
      outcome = outcomeForPressure(bar);
      message = messageForPressure(bar);
    }
    return snapshot();
  }

  function reset(opts = {}) {
    if (opts.reducedMotion !== undefined) reduced = opts.reducedMotion;
    if (opts.initialPhase !== undefined) phase = opts.initialPhase;
    elapsed = 0;
    locked = false;
    outcome = null;
    message = '';
    bar = pressureAt(0, { reducedMotion: reduced, phase });
    return snapshot();
  }

  return { advance, lock, snapshot, reset };
}
