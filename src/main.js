import '@fontsource/caveat/cyrillic-500.css';
import '@fontsource/caveat/latin-500.css';
import '@fontsource/caveat/cyrillic-700.css';
import '@fontsource/caveat/latin-700.css';
import '@fontsource/lora/cyrillic-400.css';
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/cyrillic-400-italic.css';
import '@fontsource/lora/latin-400-italic.css';
import './styles.css';
import './festive.css';

import fallbackPhrases from './phrases.json';
import { readConfig } from './config.js';
import { createPicker, fetchPhrases, sizeClass } from './phrases.js';
import { createCoffee } from './coffee-svg.js';
import { createAudio } from './audio.js';
import { initFestive } from './festive.js';
import { createGame } from './game.js';
import { TEXT } from './game-logic.js';
import { renderStory } from './story.js';
import { canShareFile, downloadFile, makeFile, shareFile } from './share.js';
import { trackEvent } from './telemetry.js';
import {
  formatCollectionProgress,
  getCollectionProgress,
  isLiked,
  markLiked,
  recordCollected,
} from './collection.js';

const $ = (id) => document.getElementById(id);
const cfg = readConfig();
trackEvent('visit');
initFestive();

/* ---------- Чайові: без URL банки кнопок немає взагалі ---------- */
if (cfg.jarUrl) {
  for (const id of ['tip', 'tip-link']) {
    const a = $(id);
    a.href = cfg.jarUrl;
    a.hidden = false;
    a.addEventListener('click', () => trackEvent('tip_click'));
  }
}

/* ---------- Фрази ---------- */
const SEEN_KEY = 'seen-phrases';
const loadSeen = () => {
  try {
    const v = JSON.parse(sessionStorage.getItem(SEEN_KEY));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const saveSeen = (list) => {
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
};

let currentPool = fallbackPhrases.map((p) => (typeof p === 'string' ? p : p.text)).filter(Boolean);
let currentNote = null;
let lastStamp = '';

let picker = createPicker(fallbackPhrases, { seen: loadSeen() });
fetchPhrases().then((list) => {
  if (list) {
    currentPool = list.map((p) => p.text);
    picker = createPicker(list, { seen: loadSeen() });
  }
});

/* ---------- Картинка для сторіз: готуємо заздалегідь, щоб share йшов із жесту ---------- */
const shareBtn = $('share');
const SHARE_LABEL = {
  preparing: 'Готую картинку…',
  share: 'Поділитись у сторіз',
  save: 'Зберегти картинку',
};
let storyFile = null;
let storyToken = 0; // застарілі результати відкидаємо
let sharing = false;

const idle = (fn) =>
  'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 700);

function cancelStory() {
  storyToken++;
  storyFile = null;
}

function prepareStory(item) {
  const token = ++storyToken;
  storyFile = null;
  shareBtn.hidden = false;
  shareBtn.disabled = true;
  shareBtn.textContent = SHARE_LABEL.preparing;

  idle(async () => {
    if (token !== storyToken) return; // гість уже натиснув "Ще одна"
    try {
      const blob = await renderStory({
        phrase: item.text,
        rare: item.rare,
        signature: cfg.signature,
        cafeName: cfg.cafeName,
        cafeInstagram: cfg.cafeInstagram,
        stamp: lastStamp,
      });
      if (token !== storyToken) return;
      storyFile = makeFile(blob);
      shareBtn.textContent = canShareFile(storyFile) ? SHARE_LABEL.share : SHARE_LABEL.save;
      shareBtn.disabled = false;
    } catch {
      if (token === storyToken) shareBtn.hidden = true; // краще без кнопки, ніж зламана
    }
  });
}

shareBtn.addEventListener('click', async () => {
  if (!storyFile || sharing) return;
  const file = storyFile;
  trackEvent('share');

  if (!canShareFile(file)) {
    downloadFile(file); // підпис кнопки вже каже "Зберегти картинку", тож без повідомлень
    return;
  }
  sharing = true;
  try {
    await shareFile(file); // navigator.share викликається синхронно, без await до нього
  } catch {
    downloadFile(file); // меню не відкрилось: тихо зберігаємо
  } finally {
    sharing = false;
  }
});

/* ---------- Листочок ---------- */
const noteEl = $('note');
const noteWrap = $('note-wrap');
const confettiEl = $('confetti');
const likeBtn = $('like');
const collectionEl = $('collection');

function paintLike(liked) {
  likeBtn.textContent = liked ? '❤️' : '🤍';
  likeBtn.classList.toggle('is-liked', liked);
  likeBtn.setAttribute('aria-pressed', String(liked));
}

function paintCollection(state) {
  const text = formatCollectionProgress(getCollectionProgress(state, currentPool));
  collectionEl.textContent = text;
  collectionEl.hidden = !text;
}

function triggerConfetti(rare) {
  confettiEl.classList.remove('is-burst');
  if (!rare) return;
  void confettiEl.offsetWidth;
  confettiEl.classList.add('is-burst');
}

function tornEdge() {
  const jag = (max) => Math.random() * max;
  const top = [];
  const bottom = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * 100;
    top.push(`${x.toFixed(2)}% ${jag(3.2).toFixed(2)}%`);
    bottom.push(`${(100 - x).toFixed(2)}% ${(100 - jag(3.2)).toFixed(2)}%`);
  }
  return `polygon(${top.join(',')},${bottom.join(',')})`;
}

function showNote() {
  const item = picker.next() ?? { text: 'Дякую! 🤍', rare: false };
  currentNote = item;
  saveSeen(picker.seen());
  trackEvent('note_shown', item.id ? { phraseId: item.id } : {});

  const phrase = $('phrase');
  phrase.textContent = item.text; // тільки textContent, без innerHTML
  phrase.className = `phrase ${sizeClass(item.text)}`.trim();
  $('sign').textContent = cfg.signature;

  paintLike(isLiked(item.text));
  paintCollection(recordCollected(item));

  noteEl.classList.toggle('rare', item.rare);
  noteWrap.classList.toggle('is-rare', item.rare);
  noteEl.style.clipPath = tornEdge();

  noteEl.classList.remove('drop');
  void noteEl.offsetWidth; // перезапуск анімації
  noteEl.classList.add('drop');
  triggerConfetti(item.rare);

  prepareStory(item);
}

likeBtn.addEventListener('click', () => {
  if (!currentNote) return;
  if (!markLiked(currentNote.text)) return;
  paintLike(true);
  audio.playLikePop?.();
  try {
    if ('vibrate' in navigator) navigator.vibrate(15);
  } catch {
    /* ignore */
  }
  trackEvent('note_like', currentNote.id ? { phraseId: currentNote.id } : {});
});

/* ---------- Екрани ---------- */
const gameSection = $('game');
const resultSection = $('result');
const stage = $('stage');

function showResult(caption) {
  $('caption').textContent = caption;
  gameSection.hidden = true;
  resultSection.hidden = false;
  showNote();
  window.scrollTo(0, 0);
  resultSection.focus({ preventScroll: true });
}

/* ---------- Звук ---------- */
const audio = createAudio();
const soundBtn = $('sound');
function paintSound() {
  soundBtn.textContent = audio.enabled ? '🔊' : '🔇';
  soundBtn.setAttribute('aria-pressed', String(audio.enabled));
}
if (audio.supported) {
  paintSound();
  soundBtn.addEventListener('click', () => {
    audio.setEnabled(!audio.enabled);
    paintSound();
  });
} else {
  soundBtn.hidden = true;
}

/* ---------- Ігри (наливання одразу, решта — ліниво через import()) ---------- */
const MODE_KEY = 'game-mode';
const VALID_MODES = new Set(['pour', 'latte', 'pressure', 'grind']);
const MODE_META = {
  pour: { title: 'Налий собі кави', replay: 'Налити ще раз' },
  latte: { title: 'Намалюй латте-арт', replay: 'Намалювати ще раз' },
  pressure: { title: 'Спіймай 9 бар', replay: 'Спіймати ще раз' },
  grind: { title: 'Змели кавові зерна', replay: 'Змолоти ще раз' },
};

const gameTitle = $('game-title');
const hintEl = $('hint');
const replayBtn = $('replay');

const stageEls = {
  pour: stage,
  latte: $('latte-stage'),
  pressure: $('pressure-stage'),
  grind: $('grind-stage'),
};
const modeButtons = {
  pour: $('mode-pour'),
  latte: $('mode-latte'),
  pressure: $('mode-pressure'),
  grind: $('mode-grind'),
};

const STORY_STAMPS = {
  pour: 'Ідеальна порція ☕',
  latte: 'Ідеальний латте-арт 🤍',
  pressure: 'Ідеальні 9 бар 🎯',
  grind: 'Свіжий помел 🫘',
};

const onGameFinish = ({ outcome, message }) => {
  lastStamp = outcome === 'perfect' ? STORY_STAMPS[currentMode] || '' : '';
  if (currentMode !== 'pressure') audio.playChime?.(outcome);
  trackEvent(`game_${outcome}`);
  showResult(message);
};

const games = {
  pour: createGame({
    stage,
    hint: hintEl,
    coffee: createCoffee(stage),
    audio,
    onFinish: onGameFinish,
  }),
};

const loaders = {
  latte: async () => {
    const { createLatteGame } = await import('./games/latte.js');
    return createLatteGame({ stage: stageEls.latte, hint: hintEl, audio, onFinish: onGameFinish });
  },
  pressure: async () => {
    const { createPressureGame } = await import('./games/pressure.js');
    return createPressureGame({ stage: stageEls.pressure, hint: hintEl, audio, onFinish: onGameFinish });
  },
  grind: async () => {
    const { createGrindGame } = await import('./games/grind.js');
    return createGrindGame({ stage: stageEls.grind, hint: hintEl, audio, onFinish: onGameFinish });
  },
};

let currentMode = 'pour';
let activeGame = games.pour;
let switchToken = 0;

function saveMode(mode) {
  try {
    sessionStorage.setItem(MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

function loadMode() {
  try {
    const saved = sessionStorage.getItem(MODE_KEY);
    return VALID_MODES.has(saved) ? saved : 'pour';
  } catch {
    return 'pour';
  }
}

function paintModeUi(mode) {
  const meta = MODE_META[mode];
  gameTitle.textContent = meta.title;
  replayBtn.textContent = meta.replay;
  for (const [key, btn] of Object.entries(modeButtons)) {
    const selected = key === mode;
    btn.classList.toggle('is-active', selected);
    btn.setAttribute('aria-selected', String(selected));
    stageEls[key].hidden = !selected;
  }
}

async function setMode(mode) {
  if (!VALID_MODES.has(mode)) return;
  const token = ++switchToken;
  activeGame.abort();

  if (!games[mode] && loaders[mode]) {
    try {
      const instance = await loaders[mode]();
      if (token !== switchToken) {
        instance.abort();
        return;
      }
      games[mode] = instance;
    } catch {
      return;
    }
  }
  if (token !== switchToken) return;

  currentMode = mode;
  activeGame = games[mode];
  saveMode(mode);
  paintModeUi(mode);
  activeGame.reset();
}

for (const [mode, btn] of Object.entries(modeButtons)) {
  btn.addEventListener('click', () => {
    if (mode !== currentMode) setMode(mode);
  });
}

const initialMode = loadMode();
if (initialMode !== 'pour') {
  setMode(initialMode);
}

$('skip').addEventListener('click', () => {
  switchToken++;
  activeGame.abort();
  lastStamp = '';
  trackEvent('game_skipped');
  showResult(TEXT.skipped);
});
$('again').addEventListener('click', () => {
  lastStamp = '';
  showNote();
});
replayBtn.addEventListener('click', () => {
  cancelStory();
  lastStamp = '';
  resultSection.hidden = true;
  gameSection.hidden = false;
  activeGame.reset();
  stageEls[currentMode].focus({ preventScroll: true });
});
