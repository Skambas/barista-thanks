import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { validatePhrase } from './validate.js';
import { ALLOWED_EVENTS, todayUtc } from './events.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS phrases (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  text        TEXT    NOT NULL,
  text_key    TEXT    NOT NULL UNIQUE,
  rare        INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  shown_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_stats (
  day    TEXT    NOT NULL,
  metric TEXT    NOT NULL,
  count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric)
);
`;

const METRIC_FIELD = {
  visit: 'visits',
  game_perfect: 'perfect',
  game_low: 'low',
  game_overflow: 'overflow',
  game_skipped: 'skipped',
  note_shown: 'noteShown',
  note_like: 'likes',
  share: 'shares',
  tip_click: 'tipClicks',
};

const PINNED_KEY = 'pinned_phrase_id';

function dayOffsetUtc(baseDate, offsetDays) {
  const d = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return todayUtc(d);
}

function emptyBucket() {
  return {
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
}

const toPhrase = (row) =>
  row ? { id: row.id, text: row.text, rare: Boolean(row.rare), active: Boolean(row.active) } : null;

/** Сховище фраз. Для тестів: openStore(':memory:'). */
export function openStore(file = ':memory:') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.exec(SCHEMA);

  const phraseCols = db.pragma('table_info(phrases)');
  if (!phraseCols.some((c) => c.name === 'shown_count')) {
    db.exec('ALTER TABLE phrases ADD COLUMN shown_count INTEGER NOT NULL DEFAULT 0');
  }
  if (!phraseCols.some((c) => c.name === 'likes_count')) {
    db.exec('ALTER TABLE phrases ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0');
  }

  const q = {
    insert: db.prepare('INSERT INTO phrases (text, text_key, rare) VALUES (?, ?, ?)'),
    idByKey: db.prepare('SELECT id FROM phrases WHERE text_key = ?'),
    byId: db.prepare('SELECT id, text, rare, active FROM phrases WHERE id = ?'),
    detailsById: db.prepare(
      'SELECT id, text, rare, active, shown_count, likes_count, created_at FROM phrases WHERE id = ?',
    ),
    allForBackup: db.prepare(
      'SELECT id, text, rare, active, shown_count, likes_count, created_at FROM phrases ORDER BY id',
    ),
    active: db.prepare('SELECT id, text, rare FROM phrases WHERE active = 1 ORDER BY id'),
    page: db.prepare('SELECT id, text, rare, active FROM phrases ORDER BY id LIMIT ? OFFSET ?'),
    counts: db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(active), 0) AS active FROM phrases'),
    random: db.prepare(
      'SELECT id, text, rare, active FROM phrases WHERE active = 1 ORDER BY RANDOM() LIMIT 1',
    ),
    delete: db.prepare('DELETE FROM phrases WHERE id = ?'),
    setActive: db.prepare('UPDATE phrases SET active = ? WHERE id = ?'),
    setRare: db.prepare('UPDATE phrases SET rare = ? WHERE id = ?'),
    getMeta: db.prepare('SELECT value FROM meta WHERE key = ?'),
    deleteMeta: db.prepare('DELETE FROM meta WHERE key = ?'),
    setMeta: db.prepare(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ),
    incDaily: db.prepare(
      'INSERT INTO daily_stats (day, metric, count) VALUES (?, ?, 1) ON CONFLICT(day, metric) DO UPDATE SET count = count + 1',
    ),
    incPhraseShown: db.prepare(
      'UPDATE phrases SET shown_count = shown_count + 1 WHERE id = ? AND active = 1',
    ),
    incPhraseLike: db.prepare('UPDATE phrases SET likes_count = likes_count + 1 WHERE id = ? AND active = 1'),
    dailyAll: db.prepare('SELECT day, metric, count FROM daily_stats ORDER BY day ASC, metric ASC'),
    topPhrases: db.prepare(
      'SELECT id, text, rare, active, shown_count, likes_count FROM phrases WHERE shown_count > 0 OR likes_count > 0 ORDER BY likes_count DESC, shown_count DESC, id ASC LIMIT ?',
    ),
  };

  const recordEventTx = db.transaction((type, phraseId, day) => {
    q.incDaily.run(day, type);
    if (Number.isInteger(phraseId) && phraseId > 0) {
      if (type === 'note_shown') q.incPhraseShown.run(phraseId);
      else if (type === 'note_like') q.incPhraseLike.run(phraseId);
    }
  });

  function get(id) {
    return toPhrase(q.byId.get(id));
  }

  function getPinnedId() {
    const row = q.getMeta.get(PINNED_KEY);
    if (!row) return null;
    const id = Number(row.value);
    if (!Number.isInteger(id) || id <= 0) return null;
    const phrase = get(id);
    return phrase && phrase.active ? id : null;
  }

  /** { ok: true, phrase } або { ok: false, error, ... } (див. validatePhrase, плюс 'duplicate'). */
  function add(raw, { rare = false } = {}) {
    const v = validatePhrase(raw);
    if (!v.ok) return v;
    try {
      const { lastInsertRowid } = q.insert.run(v.text, v.key, rare ? 1 : 0);
      return { ok: true, phrase: get(Number(lastInsertRowid)) };
    } catch (err) {
      if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return { ok: false, error: 'duplicate', existingId: q.idByKey.get(v.key)?.id };
      }
      throw err;
    }
  }

  return {
    add,
    get,
    getPinnedId,

    getDetails(id) {
      const row = q.detailsById.get(id);
      if (!row) return null;
      return {
        id: row.id,
        text: row.text,
        rare: Boolean(row.rare),
        active: Boolean(row.active),
        shownCount: row.shown_count,
        likesCount: row.likes_count,
        createdAt: row.created_at,
        pinned: row.id === getPinnedId(),
      };
    },

    setPinned(id) {
      const phrase = get(id);
      if (!phrase) return { ok: false, error: 'not_found' };
      if (!phrase.active) return { ok: false, error: 'inactive', phrase };
      q.setMeta.run(PINNED_KEY, String(id));
      return { ok: true, phrase };
    },

    clearPinned() {
      const existed = Boolean(q.getMeta.get(PINNED_KEY));
      q.deleteMeta.run(PINNED_KEY);
      return existed;
    },

    /** Для публічного API: лише активні (pinned: true тільки на закріпленій фразі). */
    listActive() {
      const pinnedId = getPinnedId();
      return q.active.all().map(({ id, text, rare }) => {
        const entry = { id, text, rare: Boolean(rare) };
        if (id === pinnedId) entry.pinned = true;
        return entry;
      });
    },

    /** Для бота: усі фрази, по сторінках. Номер сторінки обмежується допустимим діапазоном. */
    listPage(page = 1, pageSize = 8) {
      const { total, active } = q.counts.get();
      const pages = Math.max(1, Math.ceil(total / pageSize));
      const p = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
      const items = q.page.all(pageSize, (p - 1) * pageSize).map(toPhrase);
      return { items, total, activeCount: active, page: p, pages, pinnedId: getPinnedId() };
    },

    stats() {
      const { total, active } = q.counts.get();
      return { total, active };
    },

    exportBackup() {
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        pinnedId: getPinnedId(),
        phrases: q.allForBackup.all().map((r) => ({
          id: r.id,
          text: r.text,
          rare: Boolean(r.rare),
          active: Boolean(r.active),
          shownCount: r.shown_count,
          likesCount: r.likes_count,
          createdAt: r.created_at,
        })),
        dailyStats: q.dailyAll.all().map((r) => ({
          day: r.day,
          metric: r.metric,
          count: r.count,
        })),
      };
    },

    random() {
      return toPhrase(q.random.get());
    },

    /** Повертає видалену фразу або null, якщо такого id немає. */
    remove(id) {
      const phrase = get(id);
      if (!phrase) return null;
      if (getPinnedId() === id) q.deleteMeta.run(PINNED_KEY);
      q.delete.run(id);
      return phrase;
    },

    setActive(id, active) {
      const phrase = get(id);
      if (!phrase) return null;
      const nextActive = Boolean(active);
      q.setActive.run(nextActive ? 1 : 0, id);
      if (!nextActive && getPinnedId() === id) q.deleteMeta.run(PINNED_KEY);
      return { ...phrase, active: nextActive };
    },

    toggleRare(id) {
      const phrase = get(id);
      if (!phrase) return null;
      const rare = !phrase.rare;
      q.setRare.run(rare ? 1 : 0, id);
      return { ...phrase, rare };
    },

    /** Імпорт стартових фраз: лише раз за життя бази. Повертає кількість доданих. */
    seed(items) {
      if (q.getMeta.get('seeded')) return 0;
      let added = 0;
      db.transaction(() => {
        for (const item of items) {
          const text = typeof item === 'string' ? item : item?.text;
          if (add(text, { rare: item?.rare === true }).ok) added++;
        }
        q.setMeta.run('seeded', '1');
      })();
      return added;
    },

    /** Записує анонімну подію у daily_stats і (для note_shown з валідним phraseId) лічильник фрази. */
    recordEvent(type, { phraseId = null, day = todayUtc() } = {}) {
      if (!ALLOWED_EVENTS.has(type)) return false;
      recordEventTx(type, phraseId, day);
      return true;
    },

    /** Агрегує daily_stats за сьогодні, останні 7 і 30 днів та за весь час (UTC). */
    getStatsSummary({ now = new Date() } = {}) {
      const today = todayUtc(now);
      const from7 = dayOffsetUtc(now, -6);
      const from30 = dayOffsetUtc(now, -29);
      const summary = {
        today: emptyBucket(),
        last7Days: emptyBucket(),
        last30Days: emptyBucket(),
        allTime: emptyBucket(),
      };
      for (const row of q.dailyAll.all()) {
        if (!Object.hasOwn(METRIC_FIELD, row.metric)) continue;
        const field = METRIC_FIELD[row.metric];
        const count = row.count;
        summary.allTime[field] += count;
        if (row.day <= today) {
          if (row.day >= from30) summary.last30Days[field] += count;
          if (row.day >= from7) summary.last7Days[field] += count;
          if (row.day === today) summary.today[field] += count;
        }
      }
      for (const b of Object.values(summary)) {
        b.gamesTotal = b.perfect + b.low + b.overflow + b.skipped;
      }
      return summary;
    },

    /** Найпопулярніші фрази (за лайками, потім за показами). */
    topPhrases(limit = 5) {
      const n = Math.max(1, Math.min(50, Math.trunc(limit) || 5));
      return q.topPhrases.all(n).map((row) => ({
        id: row.id,
        text: row.text,
        rare: Boolean(row.rare),
        active: Boolean(row.active),
        shownCount: row.shown_count,
        likesCount: row.likes_count,
      }));
    },

    close() {
      db.close();
    },
  };
}
