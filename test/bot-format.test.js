import { describe, it, expect } from 'vitest';
import {
  HELP_TEXT,
  buildBackupDocument,
  formatListPage,
  formatPhraseCard,
  formatStats,
  formatTopPhrases,
  shorten,
} from '../server/bot.js';

describe('shorten', () => {
  it('ріже по символах, разом із "…" вкладається в ліміт', () => {
    expect(shorten('привіт', 10)).toBe('привіт');
    expect(shorten('привіт світ', 6)).toBe('приві…');
    expect(shorten('😀😀😀😀', 3)).toBe('😀😀…');
  });
});

describe('formatListPage', () => {
  it('позначає вимкнені, золоті та закріплену фрази й показує сторінку', () => {
    const text = formatListPage({
      items: [
        { id: 1, text: 'Перша', rare: false, active: true },
        { id: 2, text: 'Друга', rare: true, active: false },
      ],
      total: 2,
      activeCount: 1,
      page: 1,
      pages: 1,
      pinnedId: 1,
    });
    expect(text).toContain('#1 ✅ 📌 Перша');
    expect(text).toContain('#2 ⏸ ✨ Друга');
    expect(text).toContain('📌 фраза дня');
    expect(text).toContain('Сторінка 1/1');
  });
  it('порожній список: підказка', () => {
    expect(formatListPage({ items: [], total: 0, activeCount: 0, page: 1, pages: 1 })).toContain(
      'Фраз поки немає',
    );
  });
});

describe('buildBackupDocument', () => {
  it('формує назву файлу, валідний JSON і підпис із кількістю фраз', () => {
    const backup = {
      version: 1,
      exportedAt: '2026-12-29T12:00:00.000Z',
      phrases: [
        { id: 1, text: 'Перша', rare: false, active: true, createdAt: '2026-12-01 10:00:00' },
        { id: 2, text: 'Друга', rare: true, active: false, createdAt: '2026-12-02 11:00:00' },
      ],
    };
    const doc = buildBackupDocument(backup, new Date('2026-12-29T21:30:00.000Z'));
    expect(doc.filename).toBe('barista-thanks-backup-2026-12-29.json');
    expect(doc.content.endsWith('\n')).toBe(true);
    expect(JSON.parse(doc.content)).toEqual(backup);
    expect(doc.caption).toContain('2');
    expect(doc.caption).toContain('1');
    expect(doc.caption).toContain('2026-12-29');
  });
});

describe('formatPhraseCard', () => {
  it('показує статуси, текст і лічильники показів та лайків', () => {
    const text = formatPhraseCard({
      id: 4,
      text: 'Тепла усмішка!',
      rare: true,
      active: true,
      pinned: true,
      shownCount: 9,
      likesCount: 3,
    });
    expect(text).toContain('#4 ✅ активна · ✨ золота · 📌 фраза дня');
    expect(text).toContain('Тепла усмішка!');
    expect(text).toContain('Показів: 9 · ❤️ Лайків: 3');
  });
});

describe('HELP_TEXT', () => {
  it('містить команди /backup, /stats, /top, /pin та /unpin', () => {
    expect(HELP_TEXT).toContain('/backup');
    expect(HELP_TEXT).toContain('/stats');
    expect(HELP_TEXT).toContain('/top');
    expect(HELP_TEXT).toContain('/pin');
    expect(HELP_TEXT).toContain('/unpin');
  });
});

describe('formatStats', () => {
  const empty = {
    visits: 0,
    perfect: 0,
    low: 0,
    overflow: 0,
    skipped: 0,
    gamesTotal: 0,
    noteShown: 0,
    likes: 0,
    shares: 0,
    tipClicks: 0,
  };

  it('порожня статистика: дружнє повідомлення', () => {
    expect(formatStats({ today: empty, last7Days: empty, last30Days: empty, allTime: empty })).toContain(
      'Статистики поки немає',
    );
  });

  it('форматує всі періоди з розбивкою ігор і лайками', () => {
    const today = {
      visits: 5,
      perfect: 2,
      low: 1,
      overflow: 1,
      skipped: 1,
      gamesTotal: 5,
      noteShown: 6,
      likes: 4,
      shares: 2,
      tipClicks: 1,
    };
    const text = formatStats({ today, last7Days: today, last30Days: today, allTime: today });
    expect(text).toContain('Сьогодні');
    expect(text).toContain('Останні 7 днів');
    expect(text).toContain('Останні 30 днів');
    expect(text).toContain('За весь час');
    expect(text).toContain('Візитів: 5');
    expect(text).toContain('Ігор: 5 (🎯 2 · 👌 1 · 🌊 1 · ⏭ 1)');
    expect(text).toContain('Показано: 6 · ❤️ Лайків: 4');
  });
});

describe('formatTopPhrases', () => {
  it('порожній топ: дружнє повідомлення', () => {
    expect(formatTopPhrases([])).toContain('Показів фраз поки немає');
  });

  it('форматує рейтинг, прапорці, лайки й обрізає довгий текст', () => {
    const text = formatTopPhrases([
      { id: 3, text: 'Дякую за каву', rare: true, active: true, shownCount: 7, likesCount: 5 },
      { id: 1, text: 'а'.repeat(150), rare: false, active: false, shownCount: 2, likesCount: 0 },
    ]);
    expect(text).toContain('1. #3 ✨ — ❤️ 5 · 👀 7');
    expect(text).toContain('Дякую за каву');
    expect(text).toContain('2. #1 ⏸ — ❤️ 0 · 👀 2');
    expect(text).toContain('…');
  });
});
