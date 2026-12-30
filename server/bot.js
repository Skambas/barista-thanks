import { Bot, InlineKeyboard, InputFile } from 'grammy';
import { parseId } from './validate.js';

const PAGE_SIZE = 8;
const PREVIEW_LEN = 110;
const REFUSAL_EVERY_MS = 60_000;

export const HELP_TEXT = [
  'Привіт! Я керую подяками для сторінки з кавою ☕',
  '',
  'Щоб додати фразу, просто надішли її мені повідомленням (або /add текст).',
  '',
  '/list: усі фрази по сторінках',
  '/random: показати випадкову, як на листочку',
  '/off 12: тимчасово вимкнути фразу №12',
  '/on 12: увімкнути назад',
  '/gold 12: зробити фразу золотою (рідкісною) або зняти це',
  '/pin 12: закріпити фразу дня (показується першою)',
  '/unpin: відкріпити фразу дня',
  '/del 12: видалити назавжди',
  '/stats: статистика за сьогодні, 7 і 30 днів',
  '/top: найпопулярніші фрази',
  '/backup: завантажити бекап фраз і статистики (JSON)',
  '',
  'Зміни з’являються на сайті приблизно за хвилину.',
].join('\n');

const COMMANDS = [
  { command: 'add', description: 'Додати фразу' },
  { command: 'list', description: 'Усі фрази' },
  { command: 'random', description: 'Показати випадкову' },
  { command: 'off', description: 'Вимкнути фразу за номером' },
  { command: 'on', description: 'Увімкнути фразу за номером' },
  { command: 'gold', description: 'Золота (рідкісна) фраза' },
  { command: 'pin', description: 'Закріпити фразу дня' },
  { command: 'unpin', description: 'Відкріпити фразу дня' },
  { command: 'del', description: 'Видалити фразу' },
  { command: 'stats', description: 'Статистика за періоди' },
  { command: 'top', description: 'Найпопулярніші фрази' },
  { command: 'backup', description: 'Завантажити бекап JSON' },
  { command: 'help', description: 'Довідка' },
];

export function shorten(text, max) {
  const chars = Array.from(text);
  return chars.length <= max
    ? text
    : `${chars
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;
}

export function formatListPage({ items, total, activeCount, page, pages, pinnedId = null }) {
  if (total === 0) return 'Фраз поки немає. Надішли першу повідомленням ✍️';
  const lines = items.map(
    (p) =>
      `#${p.id} ${p.active ? '✅' : '⏸'}${p.rare ? ' ✨' : ''}${p.id === pinnedId ? ' 📌' : ''} ${shorten(p.text, PREVIEW_LEN)}`,
  );
  const legend = pinnedId
    ? `Сторінка ${page}/${pages}  ·  ✅ активна  ⏸ вимкнена  ✨ золота  📌 фраза дня`
    : `Сторінка ${page}/${pages}  ·  ✅ активна  ⏸ вимкнена  ✨ золота`;
  return [`Фраз: ${total}, активних: ${activeCount}`, '', lines.join('\n\n'), '', legend].join('\n');
}

export function formatPhraseCard(phrase) {
  const flags = [
    phrase.active ? '✅ активна' : '⏸ вимкнена',
    ...(phrase.rare ? ['✨ золота'] : []),
    ...(phrase.pinned ? ['📌 фраза дня'] : []),
  ].join(' · ');
  return [
    `#${phrase.id} ${flags}`,
    '',
    phrase.text,
    '',
    `👀 Показів: ${phrase.shownCount ?? 0} · ❤️ Лайків: ${phrase.likesCount ?? 0}`,
  ].join('\n');
}

export function buildBackupDocument(backup, now = new Date()) {
  const date = now.toISOString().slice(0, 10);
  const phrases = backup.phrases ?? [];
  const total = phrases.length;
  const active = phrases.filter((p) => p.active).length;
  const statsDays = new Set((backup.dailyStats ?? []).map((r) => r.day)).size;
  const statsPart = statsDays > 0 ? `, днів статистики: ${statsDays}` : '';
  return {
    filename: `barista-thanks-backup-${date}.json`,
    content: `${JSON.stringify(backup, null, 2)}\n`,
    caption: `Бекап фраз (${date}): усього ${total}, активних ${active}${statsPart}`,
  };
}

function formatBucket(label, b) {
  return [
    label,
    `👀 Візитів: ${b.visits}`,
    `☕ Ігор: ${b.gamesTotal} (🎯 ${b.perfect} · 👌 ${b.low} · 🌊 ${b.overflow} · ⏭ ${b.skipped})`,
    `💌 Показано: ${b.noteShown} · ❤️ Лайків: ${b.likes ?? 0}`,
    `📲 Поділились: ${b.shares} · 🫙 Банка: ${b.tipClicks}`,
  ].join('\n');
}

export function formatStats(summary) {
  const { today, last7Days, last30Days, allTime } = summary;
  const isEmpty =
    allTime.visits === 0 &&
    allTime.gamesTotal === 0 &&
    allTime.noteShown === 0 &&
    (allTime.likes ?? 0) === 0 &&
    allTime.shares === 0 &&
    allTime.tipClicks === 0;
  if (isEmpty) return 'Статистики поки немає 📊 Щойно гості зайдуть на сторінку, тут з’являться цифри.';
  return [
    'Статистика ☕ (без cookies і персональних даних)',
    '',
    formatBucket('Сьогодні', today),
    '',
    formatBucket('Останні 7 днів', last7Days),
    '',
    formatBucket('Останні 30 днів', last30Days),
    '',
    formatBucket('За весь час', allTime),
    '',
    '🎯 ідеально · 👌 не доверху · 🌊 через край · ⏭ пропущено',
  ].join('\n');
}

export function formatTopPhrases(items) {
  if (!items || items.length === 0) {
    return 'Показів фраз поки немає 📊 Щойно гості почнуть відкривати листочки, тут з’явиться топ.';
  }
  const lines = items.map(
    (p, i) =>
      `${i + 1}. #${p.id}${p.active ? '' : ' ⏸'}${p.rare ? ' ✨' : ''} — ❤️ ${p.likesCount ?? 0} · 👀 ${p.shownCount}\n${shorten(p.text, PREVIEW_LEN)}`,
  );
  return ['Найпопулярніші фрази 🏆', '', lines.join('\n\n')].join('\n');
}

function listKeyboard(items, page, pages) {
  const kb = new InlineKeyboard();
  if (items.length > 0) {
    items.forEach((p, idx) => {
      kb.text(`#${p.id}`, `p:view:${p.id}:${page}`);
      if (idx % 4 === 3 && idx < items.length - 1) kb.row();
    });
    if (page > 1 || page < pages) kb.row();
  }
  if (page > 1) kb.text('‹ Назад', `list:${page - 1}`);
  if (page < pages) kb.text('Далі ›', `list:${page + 1}`);
  return kb;
}

function phraseCardKeyboard(phrase, page, { confirmDelete = false } = {}) {
  const kb = new InlineKeyboard();
  if (confirmDelete) {
    return kb
      .text('✅ Так, видалити', `p:del:${phrase.id}:${page}`)
      .text('‹ Скасувати', `p:view:${phrase.id}:${page}`);
  }
  return kb
    .text(phrase.active ? '⏸ Вимкнути' : '✅ Увімкнути', `p:toggle:${phrase.id}:${page}`)
    .text(phrase.rare ? 'Зняти ✨' : '✨ Золота', `p:gold:${phrase.id}:${page}`)
    .row()
    .text(phrase.pinned ? 'Відкріпити 📌' : '📌 Фраза дня', `p:pin:${phrase.id}:${page}`)
    .text('🗑 Видалити', `p:askdel:${phrase.id}:${page}`)
    .row()
    .text('‹ До списку', `list:${page}`);
}

/**
 * Telegram-бот на long polling (публічний webhook не потрібен).
 * admins: Set числових Telegram ID. Усім іншим бот ввічливо відмовляє.
 */
export function createBot({ token, admins, store, signature, log }) {
  const bot = new Bot(token);
  const lastRefusal = new Map();

  // ---- Доступ: лише whitelist ----
  bot.use(async (ctx, next) => {
    const uid = ctx.from?.id;
    if (uid && admins.has(uid)) return next();
    // Чужим відповідаємо лише в приватному чаті й не частіше разу на хвилину
    if (uid && ctx.chat?.type === 'private' && ctx.message) {
      const now = Date.now();
      if (now - (lastRefusal.get(uid) ?? 0) > REFUSAL_EVERY_MS) {
        if (lastRefusal.size > 1000) lastRefusal.clear();
        lastRefusal.set(uid, now);
        await ctx.reply(
          `Вибач, цей бот приватний 🙈 Він слухається лише власника.\n\nТвій Telegram ID: ${uid}\n(якщо ти власник, додай його в ADMIN_TELEGRAM_IDS і перезапусти сервіс)`,
        );
      }
    }
  });

  // ---- Додавання ----
  async function addPhrase(ctx, raw) {
    const res = store.add(raw);
    if (res.ok) {
      const { id, text } = res.phrase;
      return ctx.reply(`Додано ✅ #${id}\n\n${text}\n\nПомилилась? /del ${id}`);
    }
    switch (res.error) {
      case 'empty':
        return ctx.reply('Напиши фразу після /add або просто надішли її окремим повідомленням 🙂');
      case 'too_long':
        return ctx.reply(`Задовга 🙈 ${res.length} символів, а можна до ${res.max}. Скороти, будь ласка.`);
      case 'no_letters':
        return ctx.reply('Тут зовсім немає слів, самі смайлики не підійдуть 🙂');
      case 'duplicate':
        return ctx.reply(`Така (або дуже схожа) фраза вже є: #${res.existingId} 🙂`);
      default:
        return ctx.reply('Не вийшло додати цю фразу.');
    }
  }

  bot.command(['start', 'help'], (ctx) => ctx.reply(HELP_TEXT));
  bot.command('add', (ctx) => addPhrase(ctx, ctx.match));

  async function safeEdit(ctx, text, reply_markup) {
    try {
      await ctx.editMessageText(text, { reply_markup });
    } catch (err) {
      if (!String(err?.description ?? err).includes('not modified')) throw err;
    }
  }

  // ---- Список з пагінацією та інлайн-картками ----
  bot.command('list', async (ctx) => {
    const data = store.listPage(parseId(ctx.match) ?? 1, PAGE_SIZE);
    await ctx.reply(formatListPage(data), {
      reply_markup: data.total > 0 ? listKeyboard(data.items, data.page, data.pages) : undefined,
    });
  });

  bot.callbackQuery(/^list:(\d{1,4})$/, async (ctx) => {
    const data = store.listPage(Number(ctx.match[1]), PAGE_SIZE);
    await safeEdit(
      ctx,
      formatListPage(data),
      data.total > 0 ? listKeyboard(data.items, data.page, data.pages) : undefined,
    );
    await ctx.answerCallbackQuery();
  });

  bot.callbackQuery(/^p:(view|toggle|gold|pin|askdel|del):(\d{1,9}):(\d{1,4})$/, async (ctx) => {
    const [, action, idRaw, pageRaw] = ctx.match;
    const id = Number(idRaw);
    const page = Number(pageRaw);

    if (action === 'del') {
      const removed = store.remove(id);
      if (!removed) return ctx.answerCallbackQuery('Фразу не знайдено');
      const data = store.listPage(page, PAGE_SIZE);
      await safeEdit(
        ctx,
        formatListPage(data),
        data.total > 0 ? listKeyboard(data.items, data.page, data.pages) : undefined,
      );
      return ctx.answerCallbackQuery(`Видалено #${id}`);
    }

    if (action === 'toggle') {
      const cur = store.get(id);
      if (!cur) return ctx.answerCallbackQuery('Фразу не знайдено');
      store.setActive(id, !cur.active);
    } else if (action === 'gold') {
      if (!store.toggleRare(id)) return ctx.answerCallbackQuery('Фразу не знайдено');
    } else if (action === 'pin') {
      const cur = store.getDetails(id);
      if (!cur) return ctx.answerCallbackQuery('Фразу не знайдено');
      if (cur.pinned) {
        store.clearPinned();
      } else {
        const res = store.setPinned(id);
        if (!res.ok) return ctx.answerCallbackQuery('Спочатку увімкни фразу');
      }
    }

    const details = store.getDetails(id);
    if (!details) return ctx.answerCallbackQuery('Фразу не знайдено');
    const confirmDelete = action === 'askdel';
    const text = confirmDelete
      ? `Точно видалити фразу #${id} назавжди?\n\n${shorten(details.text, 200)}`
      : formatPhraseCard(details);
    await safeEdit(ctx, text, phraseCardKeyboard(details, page, { confirmDelete }));
    return ctx.answerCallbackQuery();
  });

  // ---- Дії за номером ----
  const withId = (ctx, command, action) => {
    const id = parseId(ctx.match);
    if (!id) return ctx.reply(`Вкажи номер фрази, наприклад: ${command} 12`);
    return action(id);
  };
  const notFound = (id) => `Фрази #${id} немає. Номери дивись у /list`;

  bot.command('del', (ctx) =>
    withId(ctx, '/del', async (id) => {
      const phrase = store.remove(id);
      if (!phrase) return ctx.reply(notFound(id));
      return ctx.reply(
        `Видалено #${id}:\n${shorten(phrase.text, 200)}\n\nНа майбутнє: /off лише вимикає, а не видаляє.`,
      );
    }),
  );

  bot.command('off', (ctx) =>
    withId(ctx, '/off', async (id) => {
      const phrase = store.setActive(id, false);
      return ctx.reply(phrase ? `Вимкнено ⏸ #${id}. Повернути: /on ${id}` : notFound(id));
    }),
  );

  bot.command('on', (ctx) =>
    withId(ctx, '/on', async (id) => {
      const phrase = store.setActive(id, true);
      return ctx.reply(phrase ? `Увімкнено ✅ #${id}` : notFound(id));
    }),
  );

  bot.command('gold', (ctx) =>
    withId(ctx, '/gold', async (id) => {
      const phrase = store.toggleRare(id);
      if (!phrase) return ctx.reply(notFound(id));
      return ctx.reply(
        phrase.rare
          ? `✨ #${id} тепер золота. Вона випадатиме рідко, десь у кожному двадцятому листочку.`
          : `#${id} більше не золота.`,
      );
    }),
  );

  bot.command('pin', (ctx) =>
    withId(ctx, '/pin', async (id) => {
      const res = store.setPinned(id);
      if (!res.ok) {
        if (res.error === 'inactive') return ctx.reply(`Фраза #${id} вимкнена. Спочатку увімкни: /on ${id}`);
        return ctx.reply(notFound(id));
      }
      return ctx.reply(`📌 Фразу #${id} закріплено як фразу дня. Вона випадатиме гостям першою.`);
    }),
  );

  bot.command('unpin', (ctx) => {
    const cleared = store.clearPinned();
    return ctx.reply(cleared ? 'Фразу дня відкріплено.' : 'Зараз немає закріпленої фрази дня.');
  });

  // ---- Статистика ----
  bot.command('stats', (ctx) => ctx.reply(formatStats(store.getStatsSummary())));
  bot.command('top', (ctx) => ctx.reply(formatTopPhrases(store.topPhrases(5))));

  // ---- Як це виглядатиме ----
  bot.command('random', async (ctx) => {
    const phrase = store.random();
    if (!phrase) return ctx.reply('Активних фраз немає. Надішли першу повідомленням ✍️');
    return ctx.reply(`🎲 #${phrase.id}${phrase.rare ? ' ✨ золота' : ''}\n\n${phrase.text}\n\n${signature}`);
  });

  // ---- Бекап ----
  bot.command('backup', async (ctx) => {
    const doc = buildBackupDocument(store.exportBackup());
    return ctx.replyWithDocument(new InputFile(Buffer.from(doc.content, 'utf8'), doc.filename), {
      caption: doc.caption,
    });
  });

  // ---- Звичайне повідомлення: нова фраза ----
  bot.on('message:text', (ctx) => {
    if (ctx.message.text.startsWith('/')) return ctx.reply('Не знаю такої команди 🤔 Дивись /help');
    return addPhrase(ctx, ctx.message.text);
  });
  bot.on('message', (ctx) => ctx.reply('Я розумію лише текст 🙂'));

  bot.catch((err) => {
    log.error({ err: err.error?.message ?? String(err.error ?? err) }, 'Помилка в обробнику бота');
  });

  return {
    start() {
      bot
        .start({
          drop_pending_updates: true, // старі команди, надіслані поки сервіс був вимкнений, не виконуємо
          onStart: async (me) => {
            log.info(`Telegram-бот @${me.username} запущено`);
            try {
              await bot.api.setMyCommands(COMMANDS);
            } catch {
              /* меню команд не критичне */
            }
          },
        })
        .catch((err) =>
          log.error({ err: err?.message ?? String(err) }, 'Бот не запустився: перевір TELEGRAM_BOT_TOKEN'),
        );
    },
    async stop() {
      await bot.stop();
    },
  };
}
