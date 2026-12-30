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

- **Етап 5 (фінальна оптимізація, залежності, Docker і документація):**
  - Оптимізовано `src/assets/logo.png` без втрати якості (indexed PNG із точним alpha-каналом, видалено `caBX`): `52 387 B` → `14 400 B` (−72.5%).
  - Оновлено мінорні/патч-залежності (`@fastify/rate-limit`, `@fastify/static`, `@fontsource/caveat`, `@fontsource/lora`, `fastify`, `grammy`, `eslint`, `globals`, `prettier`, `vite`, `vite-plugin-compression2`, `vitest`) та усунено всі 8 вразливостей (`npm audit`: `0 vulnerabilities`, зокрема 2 критичні у `vite` і `cross-spawn`). У `Dockerfile` залишено `node:22-alpine` LTS.
  - Підтягнуто `.dockerignore` (виключено `PLAN.md`) і LF-переноси в `Dockerfile`, пройдено повний smoke-тест продакшен-сервера (`/healthz`, `/`, CSP/security headers, `/api/phrases`, `POST /api/event`, `/assets/logo-*.png`) та повну multi-stage Docker-збірку (`node:22-alpine`).
  - Оновлено `README.md`: описано 4 міні-гри, процедурний звук, святковий декор, лайки/колекцію, нові команди бота (`/list` з інлайн-кнопками, `/pin`, `/unpin`, `/stats`, `/top`, `/backup`), безпеку `POST /api/event`, структуру проєкту та поради для Windows.

## Готово до публікації

Усі 5 етапів завершено й перевірено локально на гілці `main` (без `git push`). Залишилось підтвердити `git push` на GitHub, коли будеш готовий до релізу.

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
