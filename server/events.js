/** Чиста логіка валідації анонімних подій статистики. Без зовнішніх залежностей. */

export const ALLOWED_EVENTS = new Set([
  'visit',
  'game_perfect',
  'game_low',
  'game_overflow',
  'game_skipped',
  'note_shown',
  'note_like',
  'share',
  'tip_click',
]);

const PHRASE_ID_EVENTS = new Set(['note_shown', 'note_like']);
const ALLOWED_KEYS = new Set(['type', 'phraseId']);
const MAX_PHRASE_ID = 1_000_000_000;

/** Поточна (або задана) дата у форматі 'YYYY-MM-DD' в UTC. */
export function todayUtc(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * Валідує тіло POST /api/event.
 * Дозволені лише поля type та (необов'язково, тільки для note_shown) phraseId.
 */
export function validateEvent(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'invalid_event' };
  }
  for (const key of Object.keys(body)) {
    if (!ALLOWED_KEYS.has(key)) return { ok: false, error: 'invalid_event' };
  }
  if (typeof body.type !== 'string' || !ALLOWED_EVENTS.has(body.type)) {
    return { ok: false, error: 'invalid_event' };
  }
  let phraseId = null;
  if (Object.hasOwn(body, 'phraseId')) {
    if (!PHRASE_ID_EVENTS.has(body.type)) return { ok: false, error: 'invalid_event' };
    const id = body.phraseId;
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > MAX_PHRASE_ID) {
      return { ok: false, error: 'invalid_event' };
    }
    phraseId = id;
  }
  return { ok: true, type: body.type, phraseId };
}
