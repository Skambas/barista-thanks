import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, it, expect } from 'vitest';
import { openStore } from '../server/db.js';

describe('store', () => {
  it('додає фразу й віддає її в активних', () => {
    const s = openStore();
    const res = s.add('Дякую вам');
    expect(res).toMatchObject({ ok: true, phrase: { id: 1, text: 'Дякую вам', rare: false, active: true } });
    expect(s.listActive()).toEqual([{ id: 1, text: 'Дякую вам', rare: false }]);
  });

  it('відсікає дублікати за нормалізованим ключем і називає номер існуючої', () => {
    const s = openStore();
    s.add('Дякую вам!');
    expect(s.add('  дякую   ВАМ 🍪')).toEqual({ ok: false, error: 'duplicate', existingId: 1 });
    expect(s.stats().total).toBe(1);
  });

  it('повертає помилку валідації без запису в базу', () => {
    const s = openStore();
    expect(s.add('🍪')).toMatchObject({ ok: false, error: 'no_letters' });
    expect(s.stats().total).toBe(0);
  });

  it('вимкнена фраза зникає з API, але лишається в базі', () => {
    const s = openStore();
    s.add('Перша фраза');
    s.add('Друга фраза');
    expect(s.setActive(1, false)).toMatchObject({ id: 1, active: false });
    expect(s.listActive().map((p) => p.id)).toEqual([2]);
    expect(s.stats()).toEqual({ total: 2, active: 1 });
    s.setActive(1, true);
    expect(s.listActive()).toHaveLength(2);
    expect(s.setActive(99, true)).toBeNull();
  });

  it('перемикає золотий статус', () => {
    const s = openStore();
    s.add('Золота фраза');
    expect(s.toggleRare(1)).toMatchObject({ rare: true });
    expect(s.listActive()[0].rare).toBe(true);
    expect(s.toggleRare(1)).toMatchObject({ rare: false });
    expect(s.toggleRare(99)).toBeNull();
  });

  it('видаляє й повертає видалену фразу', () => {
    const s = openStore();
    s.add('Тимчасова фраза');
    expect(s.remove(1)).toMatchObject({ id: 1, text: 'Тимчасова фраза' });
    expect(s.remove(1)).toBeNull();
    expect(s.listActive()).toEqual([]);
  });

  it('стартові фрази імпортуються один раз і не повертаються після видалення', () => {
    const s = openStore();
    expect(s.seed(['Перша', { text: 'Друга', rare: true }])).toBe(2);
    expect(s.listActive()).toEqual([
      { id: 1, text: 'Перша', rare: false },
      { id: 2, text: 'Друга', rare: true },
    ]);
    s.remove(1);
    expect(s.seed(['Перша', 'Третя'])).toBe(0);
    expect(s.listActive().map((p) => p.id)).toEqual([2]);
  });

  it('пагінація обмежує номер сторінки', () => {
    const s = openStore();
    for (let i = 1; i <= 5; i++) s.add(`Фраза номер ${'я'.repeat(i)}`);
    const first = s.listPage(1, 2);
    expect(first).toMatchObject({ total: 5, activeCount: 5, page: 1, pages: 3 });
    expect(first.items.map((p) => p.id)).toEqual([1, 2]);
    expect(s.listPage(99, 2)).toMatchObject({ page: 3 });
    expect(s.listPage(99, 2).items.map((p) => p.id)).toEqual([5]);
    expect(s.listPage(-4, 2).page).toBe(1);
  });

  it('random віддає лише активні, а якщо їх немає, null', () => {
    const s = openStore();
    expect(s.random()).toBeNull();
    s.add('Єдина активна');
    s.add('Вимкнена фраза');
    s.setActive(2, false);
    for (let i = 0; i < 20; i++) expect(s.random().id).toBe(1);
    s.setActive(1, false);
    expect(s.random()).toBeNull();
  });

  it('exportBackup повертає версію, час експорту, pinnedId, всі фрази з shownCount/likesCount і dailyStats', () => {
    const s = openStore();
    s.add('Звичайна фраза');
    s.add('Золота фраза', { rare: true });
    s.add('Вимкнена фраза');
    s.setActive(3, false);
    s.setPinned(2);
    s.recordEvent('visit', { day: '2026-12-29' });
    s.recordEvent('note_shown', { phraseId: 1, day: '2026-12-29' });
    s.recordEvent('note_like', { phraseId: 1, day: '2026-12-29' });

    const backup = s.exportBackup();
    expect(backup.version).toBe(1);
    expect(backup.pinnedId).toBe(2);
    expect(backup.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(backup.phrases).toHaveLength(3);
    expect(backup.phrases[0]).toMatchObject({
      id: 1,
      text: 'Звичайна фраза',
      rare: false,
      active: true,
      shownCount: 1,
      likesCount: 1,
    });
    expect(backup.phrases[1]).toMatchObject({
      id: 2,
      text: 'Золота фраза',
      rare: true,
      active: true,
      shownCount: 0,
      likesCount: 0,
    });
    expect(backup.phrases[2]).toMatchObject({
      id: 3,
      text: 'Вимкнена фраза',
      rare: false,
      active: false,
      shownCount: 0,
      likesCount: 0,
    });
    for (const p of backup.phrases) {
      expect(typeof p.createdAt).toBe('string');
      expect(p.createdAt.length).toBeGreaterThan(0);
    }
    expect(backup.dailyStats).toEqual([
      { day: '2026-12-29', metric: 'note_like', count: 1 },
      { day: '2026-12-29', metric: 'note_shown', count: 1 },
      { day: '2026-12-29', metric: 'visit', count: 1 },
    ]);
  });

  it('recordEvent і getStatsSummary коректно агрегують періоди UTC', () => {
    const s = openStore();
    const { phrase } = s.add('Дякую!');
    expect(s.recordEvent('unknown_event')).toBe(false);

    const now = new Date('2026-04-30T12:00:00Z');
    // Сьогодні (2026-04-30)
    expect(s.recordEvent('visit', { day: '2026-04-30' })).toBe(true);
    s.recordEvent('game_perfect', { day: '2026-04-30' });
    s.recordEvent('note_shown', { phraseId: phrase.id, day: '2026-04-30' });
    s.recordEvent('note_like', { phraseId: phrase.id, day: '2026-04-30' });
    s.recordEvent('share', { day: '2026-04-30' });
    s.recordEvent('tip_click', { day: '2026-04-30' });

    // 6 днів тому (2026-04-24) — входить у last7Days
    s.recordEvent('visit', { day: '2026-04-24' });
    s.recordEvent('game_low', { day: '2026-04-24' });

    // 7 днів тому (2026-04-23) — НЕ входить у last7Days, але входить у last30Days
    s.recordEvent('game_overflow', { day: '2026-04-23' });

    // 29 днів тому (2026-04-01) — входить у last30Days
    s.recordEvent('game_skipped', { day: '2026-04-01' });

    // 30 днів тому (2026-03-31) — лише в allTime
    s.recordEvent('visit', { day: '2026-03-31' });

    // listActive() не містить shownCount або likesCount
    expect(s.listActive()).toEqual([{ id: phrase.id, text: 'Дякую!', rare: false }]);

    const summary = s.getStatsSummary({ now });
    expect(summary.today).toEqual({
      visits: 1,
      perfect: 1,
      low: 0,
      overflow: 0,
      skipped: 0,
      gamesTotal: 1,
      noteShown: 1,
      likes: 1,
      shares: 1,
      tipClicks: 1,
    });
    expect(summary.last7Days).toEqual({
      visits: 2,
      perfect: 1,
      low: 1,
      overflow: 0,
      skipped: 0,
      gamesTotal: 2,
      noteShown: 1,
      likes: 1,
      shares: 1,
      tipClicks: 1,
    });
    expect(summary.last30Days).toEqual({
      visits: 2,
      perfect: 1,
      low: 1,
      overflow: 1,
      skipped: 1,
      gamesTotal: 4,
      noteShown: 1,
      likes: 1,
      shares: 1,
      tipClicks: 1,
    });
    expect(summary.allTime).toEqual({
      visits: 3,
      perfect: 1,
      low: 1,
      overflow: 1,
      skipped: 1,
      gamesTotal: 4,
      noteShown: 1,
      likes: 1,
      shares: 1,
      tipClicks: 1,
    });
  });

  it('topPhrases сортує за likes_count DESC, shown_count DESC, id ASC і не рахує вимкнені', () => {
    const s = openStore();
    const p1 = s.add('Перша фраза').phrase;
    const p2 = s.add('Друга фраза', { rare: true }).phrase;
    const p3 = s.add('Третя фраза').phrase;
    s.add('Без показів');

    s.recordEvent('note_shown', { phraseId: p1.id });
    s.recordEvent('note_shown', { phraseId: p2.id });
    s.recordEvent('note_shown', { phraseId: p2.id });
    s.recordEvent('note_shown', { phraseId: p3.id });
    s.recordEvent('note_like', { phraseId: p1.id });

    // Вимкнена фраза не отримує нових показів і лайків
    s.setActive(p3.id, false);
    s.recordEvent('note_shown', { phraseId: p3.id });
    s.recordEvent('note_like', { phraseId: p3.id });

    expect(s.topPhrases(2)).toEqual([
      { id: p1.id, text: 'Перша фраза', rare: false, active: true, shownCount: 1, likesCount: 1 },
      { id: p2.id, text: 'Друга фраза', rare: true, active: true, shownCount: 2, likesCount: 0 },
    ]);
    expect(s.topPhrases(5)).toEqual([
      { id: p1.id, text: 'Перша фраза', rare: false, active: true, shownCount: 1, likesCount: 1 },
      { id: p2.id, text: 'Друга фраза', rare: true, active: true, shownCount: 2, likesCount: 0 },
      { id: p3.id, text: 'Третя фраза', rare: false, active: false, shownCount: 1, likesCount: 0 },
    ]);
  });

  it('setPinned / clearPinned і авто-відкріплення при вимкненні чи видаленні', () => {
    const s = openStore();
    const p1 = s.add('Фраза дня').phrase;
    const p2 = s.add('Звичайна').phrase;
    s.setActive(p2.id, false);

    expect(s.setPinned(999)).toEqual({ ok: false, error: 'not_found' });
    expect(s.setPinned(p2.id)).toMatchObject({ ok: false, error: 'inactive' });
    expect(s.setPinned(p1.id)).toMatchObject({ ok: true });
    expect(s.getPinnedId()).toBe(p1.id);
    expect(s.listActive()).toEqual([{ id: p1.id, text: 'Фраза дня', rare: false, pinned: true }]);
    expect(s.getDetails(p1.id)).toMatchObject({ id: p1.id, pinned: true, shownCount: 0, likesCount: 0 });

    s.setActive(p1.id, false);
    expect(s.getPinnedId()).toBeNull();
    s.setActive(p1.id, true);
    s.setPinned(p1.id);
    expect(s.clearPinned()).toBe(true);
    expect(s.clearPinned()).toBe(false);

    s.setPinned(p1.id);
    s.remove(p1.id);
    expect(s.getPinnedId()).toBeNull();
  });

  it('безпечно мігрує стару базу phrases без колонок shown_count і likes_count', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barista-migrate-'));
    const dbFile = path.join(dir, 'legacy.db');
    try {
      const legacy = new Database(dbFile);
      legacy.exec(`
        CREATE TABLE phrases (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          text       TEXT    NOT NULL,
          text_key   TEXT    NOT NULL UNIQUE,
          rare       INTEGER NOT NULL DEFAULT 0,
          active     INTEGER NOT NULL DEFAULT 1,
          created_at TEXT    NOT NULL DEFAULT (datetime('now'))
        );
      `);
      legacy.prepare('INSERT INTO phrases (text, text_key) VALUES (?, ?)').run('Стара фраза', 'стара фраза');
      legacy.close();

      const s = openStore(dbFile);
      try {
        expect(s.topPhrases()).toEqual([]);
        expect(s.recordEvent('note_shown', { phraseId: 1 })).toBe(true);
        expect(s.recordEvent('note_like', { phraseId: 1 })).toBe(true);
        expect(s.topPhrases()).toEqual([
          { id: 1, text: 'Стара фраза', rare: false, active: true, shownCount: 1, likesCount: 1 },
        ]);
      } finally {
        s.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
