import { describe, it, expect } from 'vitest';
import {
  formatCollectionProgress,
  getCollectionProgress,
  isLiked,
  loadCollection,
  markLiked,
  recordCollected,
} from '../src/collection.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

describe('collection', () => {
  it('зберігає унікальні записки та факт золотої знахідки', () => {
    const st = makeStorage();
    recordCollected({ text: 'Перша', rare: false }, st);
    recordCollected({ text: 'Перша', rare: false }, st);
    const state = recordCollected({ text: 'Золота', rare: true }, st);
    expect(state).toEqual({ texts: ['Перша', 'Золота'], foundRare: true });
    expect(loadCollection(st)).toEqual({ texts: ['Перша', 'Золота'], foundRare: true });
  });

  it('рахує прогрес по актуальному пулу та форматує підпис', () => {
    const progress = getCollectionProgress({ texts: ['Перша', 'Видалена'], foundRare: true }, [
      'Перша',
      'Друга',
      'Третя',
    ]);
    expect(progress).toEqual({ collected: 1, total: 3, foundRare: true });
    expect(formatCollectionProgress(progress)).toBe('Зібрано 1 із 3 записок · ✨ золота знайдена');
    expect(formatCollectionProgress({ collected: 2, total: 4, foundRare: false })).toBe(
      'Зібрано 2 із 4 записок',
    );
    expect(formatCollectionProgress({ collected: 0, total: 0, foundRare: false })).toBe('');
  });

  it('безпечно обробляє зіпсований JSON або відсутній localStorage', () => {
    const broken = {
      getItem: () => '{bad json',
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadCollection(broken)).toEqual({ texts: [], foundRare: false });
    expect(recordCollected({ text: 'Ок', rare: false }, broken)).toEqual({ texts: ['Ок'], foundRare: false });
    expect(loadCollection(null)).toEqual({ texts: [], foundRare: false });
  });
});

describe('liked notes', () => {
  it('дедуплікує лайки локально', () => {
    const st = makeStorage();
    expect(isLiked('Фраза', st)).toBe(false);
    expect(markLiked('Фраза', st)).toBe(true);
    expect(isLiked('Фраза', st)).toBe(true);
    expect(markLiked('Фраза', st)).toBe(false);
  });
});
