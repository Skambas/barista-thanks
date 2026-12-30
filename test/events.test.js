import { describe, it, expect } from 'vitest';
import { ALLOWED_EVENTS, todayUtc, validateEvent } from '../server/events.js';

describe('todayUtc', () => {
  it('повертає дату YYYY-MM-DD в UTC', () => {
    expect(todayUtc(new Date('2026-04-09T23:59:59Z'))).toBe('2026-04-09');
    expect(todayUtc(new Date('2026-04-10T00:00:00Z'))).toBe('2026-04-10');
    expect(todayUtc()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('validateEvent', () => {
  it('приймає всі дозволені події без phraseId', () => {
    for (const type of ALLOWED_EVENTS) {
      expect(validateEvent({ type })).toEqual({ ok: true, type, phraseId: null });
    }
  });

  it('приймає валідний phraseId для note_shown та note_like', () => {
    for (const type of ['note_shown', 'note_like']) {
      expect(validateEvent({ type, phraseId: 1 })).toEqual({
        ok: true,
        type,
        phraseId: 1,
      });
      expect(validateEvent({ type, phraseId: 1_000_000_000 })).toEqual({
        ok: true,
        type,
        phraseId: 1_000_000_000,
      });
    }
  });

  it('відхиляє phraseId для інших подій', () => {
    expect(validateEvent({ type: 'visit', phraseId: 1 })).toEqual({ ok: false, error: 'invalid_event' });
    expect(validateEvent({ type: 'share', phraseId: undefined })).toEqual({
      ok: false,
      error: 'invalid_event',
    });
  });

  it('відхиляє некоректні phraseId для note_shown і note_like', () => {
    for (const type of ['note_shown', 'note_like']) {
      for (const phraseId of [0, -1, 1.5, 1_000_000_001, '1', null, undefined, NaN, Infinity, true, {}]) {
        expect(validateEvent({ type, phraseId })).toEqual({
          ok: false,
          error: 'invalid_event',
        });
      }
    }
  });

  it('відхиляє невідомі типи, зайві ключі та необ’єкти', () => {
    for (const bad of [
      null,
      undefined,
      [],
      'visit',
      123,
      true,
      {},
      { type: 'unknown' },
      { type: '__proto__' },
      { type: 123 },
      { type: 'visit', extra: 'x' },
      { type: 'note_shown', phraseId: 1, extra: 2 },
    ]) {
      expect(validateEvent(bad)).toEqual({ ok: false, error: 'invalid_event' });
    }
  });
});
