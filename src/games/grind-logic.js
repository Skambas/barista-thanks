/** Чиста логіка міні-гри «Змели кавові зерна»: без залежностей і без DOM. */

export const GRIND = {
  targetTaps: 8,
  minFinishTaps: 4,
  overGrindTaps: 12,
  degPerTap: 52,
  settleMs: 480,
  idleFinishMs: 1400,
  autoTapIntervalSec: 0.24,
};

export const GRIND_TEXT = {
  title: 'Змели кавові зерна',
  idle: 'Тапай по кавомолці, щоб намолоти каву',
  grinding: 'Хрум-хрум… ще кілька обертів!',
  ready: 'Готово! Ароматний свіжий помел 🫘',
  more: 'Ще пару тапів — зерна майже змелені',
  replay: 'Змолоти ще раз',
};

export const GRIND_MESSAGES = {
  perfect: 'Свіжий помел готовий! Аромат на всю кав’ярню 🫘',
  low: 'Крупний помел для фільтру — теж смачно ☕',
  overflow: 'Ого, аж у пил! Вийде міцна кава по-турецьки 😄',
};

export function outcomeForTaps(taps) {
  if (taps >= GRIND.overGrindTaps) return 'overflow';
  if (taps >= GRIND.targetTaps) return 'perfect';
  return 'low';
}

export function createGrindSession() {
  let taps = 0;
  let targetAngle = 0;
  let autoAcc = 0;

  function snapshot() {
    return {
      taps,
      progress: Math.min(1, taps / GRIND.targetTaps),
      targetAngle,
      ready: taps >= GRIND.targetTaps,
      overGround: taps >= GRIND.overGrindTaps,
      canIdleFinish: taps >= GRIND.minFinishTaps && taps < GRIND.targetTaps,
    };
  }

  function tap() {
    taps += 1;
    targetAngle += GRIND.degPerTap;
    return snapshot();
  }

  function advanceAuto(dtSeconds) {
    if (taps >= GRIND.targetTaps) return snapshot();
    autoAcc += Math.max(0, dtSeconds);
    while (autoAcc + 1e-9 >= GRIND.autoTapIntervalSec && taps < GRIND.targetTaps) {
      autoAcc = Math.max(0, autoAcc - GRIND.autoTapIntervalSec);
      tap();
    }
    if (taps >= GRIND.targetTaps) autoAcc = 0;
    return snapshot();
  }

  function outcome() {
    return outcomeForTaps(taps);
  }

  function reset() {
    taps = 0;
    targetAngle = 0;
    autoAcc = 0;
    return snapshot();
  }

  return { tap, advanceAuto, snapshot, outcome, reset };
}
