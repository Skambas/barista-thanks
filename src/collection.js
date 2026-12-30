/** Локальна колекція записок і вподобань у localStorage: без акаунтів і трекінгу. */

export const COLLECTION_KEY = 'barista-collection';
export const LIKED_KEY = 'barista-liked';
export const MAX_STORED = 500;

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readJson(storage, key, fallback) {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* приватний режим або переповнений localStorage */
  }
}

export function loadCollection(storage = defaultStorage()) {
  const data = readJson(storage, COLLECTION_KEY, null);
  if (!data || typeof data !== 'object') return { texts: [], foundRare: false };
  const texts = Array.isArray(data.texts)
    ? data.texts.filter((t) => typeof t === 'string' && t.length > 0).slice(-MAX_STORED)
    : [];
  return { texts: [...new Set(texts)], foundRare: data.foundRare === true };
}

export function recordCollected(item, storage = defaultStorage()) {
  const state = loadCollection(storage);
  const text = typeof item === 'string' ? item : item?.text;
  if (typeof text !== 'string' || !text.trim()) return state;
  const rare = typeof item === 'object' && item?.rare === true;

  if (!state.texts.includes(text)) {
    state.texts.push(text);
    if (state.texts.length > MAX_STORED) state.texts.splice(0, state.texts.length - MAX_STORED);
  }
  if (rare) state.foundRare = true;

  writeJson(storage, COLLECTION_KEY, state);
  return state;
}

export function getCollectionProgress(state, poolTexts) {
  const texts = Array.isArray(state?.texts) ? state.texts : [];
  const unique = new Set(texts);
  const foundRare = state?.foundRare === true;
  if (!Array.isArray(poolTexts) || poolTexts.length === 0) {
    return { collected: unique.size, total: unique.size, foundRare };
  }
  const poolUnique = new Set(poolTexts.filter((t) => typeof t === 'string' && t.length > 0));
  let collected = 0;
  for (const t of poolUnique) {
    if (unique.has(t)) collected++;
  }
  return { collected, total: poolUnique.size, foundRare };
}

export function formatCollectionProgress({ collected, total, foundRare }) {
  if (!total || total <= 0) return '';
  return `Зібрано ${collected} із ${total} записок${foundRare ? ' · ✨ золота знайдена' : ''}`;
}

function loadLiked(storage = defaultStorage()) {
  const data = readJson(storage, LIKED_KEY, []);
  if (!Array.isArray(data)) return [];
  return data.filter((t) => typeof t === 'string' && t.length > 0).slice(-MAX_STORED);
}

export function isLiked(text, storage = defaultStorage()) {
  if (typeof text !== 'string' || !text) return false;
  return loadLiked(storage).includes(text);
}

/** Повертає true, якщо лайк новий (уперше для цієї фрази), і false, якщо вже лайкнуто. */
export function markLiked(text, storage = defaultStorage()) {
  if (typeof text !== 'string' || !text) return false;
  const list = loadLiked(storage);
  if (list.includes(text)) return false;
  list.push(text);
  if (list.length > MAX_STORED) list.splice(0, list.length - MAX_STORED);
  writeJson(storage, LIKED_KEY, list);
  return true;
}
