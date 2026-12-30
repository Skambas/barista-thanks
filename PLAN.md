# План розвитку проєкту `barista-thanks`

**Статус:** гілка `main`, локальні зміни закомічені локально (без `git push` на GitHub).

## Що вже зроблено

- **Етап 1 (гігієна та надійність):**
  - Додано `.gitattributes` (LF закінчення рядків для Linux/Docker).
  - Прибрано невикористаний код у `src/story.js` (0 попереджень ESLint).
  - Додано `busy_timeout = 5000` у SQLite та резервне копіювання `exportBackup()` (`server/db.js`).
  - Додано команду `/backup` у Telegram-боті (`server/bot.js`).
- **Етап 2 (приватна анонімна статистика):**
  - Без cookies, IP-адрес та персональних даних.
  - `POST /api/event` (`server/events.js`, `server/app.js`) з жорсткою валідацією та rate limit.
  - Таблиця `daily_stats` і безпечні міграції `shown_count` / `likes_count` для наявної БД (`server/db.js`).
  - Клієнтська телеметрія (`src/telemetry.js`).
  - Команди `/stats` і `/top` у Telegram-боті.
- **Етап 3 (4 модульні міні-гри з lazy-loading):**
  - `☕ Налити` (`src/game.js`) — основна гра (завантажується одразу).
  - `🤍 Латте` (`src/games/latte.js`, `src/games/latte-logic.js`, `src/games/latte-gl.js`) — 2D-симуляція рідини Нав'є–Стокса на WebGL (`160×160` швидкість/тиск, `1024×1024` текстура з MacCormack-адвекцією, автоматичний CPU fallback), збільшена чашка (`#latte-stage`), делікатний струмінь, вільне малювання без кільця-таймера та компактна панель із 3 кнопок (`⬇️ Низький / ⬆️ Високий`, `↺`, `✓`).
  - `🎯 9 бар` (`src/games/pressure.js`, `src/games/pressure-logic.js`) — манометр із золотою зоною 7.8–10.3 бар.
  - `🫘 Помел` (`src/games/grind.js`, `src/games/grind-logic.js`) — ручна кавомолка.
- **Етап 4 (фічі для гостей і баристи):**
  - Кнопка лайка записки (`❤️ Сподобалось`) з локальною дедуплікацією.
  - Локальна колекція записок у `localStorage` (`src/collection.js`).
  - Чисто-CSS конфеті для рідкісних (золотих) записок.
  - Штамп на картці для Stories (`src/story.js`).
  - Команди `/pin` і `/unpin` («Фраза дня») та інлайн-кнопки керування в `/list`.
- **Додатково:**
  - Новорічний вайб (`src/festive.js`, `src/festive.css`) — легкий Canvas-сніг і верхня гірлянда без кнопок-перемикачів, які перекривають текст.
  - Процедурні Web Audio звуки (`src/audio.js`) під кожну міні-гру.

## Що залишилось (Етап 5 — фінальна оптимізація та Docker)

1. Стиснути `src/assets/logo.png` (зараз ~52 КБ).
2. Перевірити та оновити мінорні/патч-залежності (`fastify`, `@fastify/static`, `eslint`, `vite`, `vitest`) і прогнати `npm audit`; залишити Node 22 LTS у `Dockerfile`.
3. Перевірити `Dockerfile` та продакшен-збірку (`npm run build && npm start` або Docker build).
4. Оновити `README.md` (опис 4 міні-ігор і нових команд бота `/stats`, `/top`, `/pin`, `/unpin`, `/backup`).
5. Запушити зміни на GitHub після фінальної перевірки та підтвердження користувача.

## Локальний запуск (Windows)

- **API без Telegram-бота** (щоб уникнути `409 Conflict` із продакшен-ботом):
  ```powershell
  $env:TELEGRAM_BOT_TOKEN=' '; npm run dev:server
  ```
  Працює на порту `3000`.
- **Фронтенд (Vite):**
  ```powershell
  npm run dev -- --port 3001
  ```
  Відкривати `http://localhost:3001` (порт `5173` часто заблоковано Hyper-V/WSL).
- **Перевірки:**
  ```powershell
  npm test
  npm run lint
  npm run format:check
  npm run build
  ```

## Ключові обмеження проєкту

- Суворий CSP: жодних `innerHTML`, `<style>`, inline `style=""`.
- Приватність: жодного трекінгу, cookies або зберігання IP/PII.
- Сумісність із Linux Docker (`node:22-alpine`): LF закінчення рядків і безпечні міграції SQLite.
- Не пушити в GitHub без явного запиту користувача.
