import { describe, expect, it } from 'vitest';
import { leavePoster, loadPoster, parsePoster, POSTER_KEY, takeNewPoster } from './poster.ts';
import type { KeyValueStorage } from './storage.ts';

const SCANNED = 'poster=K7M&lat=40.6326&lon=22.9409&new=1';
const PLACE = { lat: 40.6326, lon: 22.9409 };

function storageWith(value: string): KeyValueStorage {
  const map = new Map([[POSTER_KEY, value]]);
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, next) => void map.set(key, next),
    removeItem: (key) => void map.delete(key),
  };
}

describe('the poster a tab was opened from', () => {
  it('starts from the poster, and ignores a place no area covers', () => {
    expect(parsePoster(SCANNED)).toEqual({ id: 'K7M', start: PLACE, isNew: true });
    expect(parsePoster('poster=K7M&lat=48.85&lon=2.35')?.start).toBeNull();
    expect(parsePoster('poster=K7M&lat=abc&lon=22.9')?.start).toBeNull();
    expect(parsePoster('poster=K7M')).toEqual({ id: 'K7M', start: null, isNew: false });
  });

  it('is nothing without a proper id', () => {
    for (const raw of [null, '', 'poster=', 'poster=k7m', 'poster=O7M', 'poster=K7M9']) {
      expect(parsePoster(raw)).toBeNull();
    }
  });

  it('is counted once, and still starts from the poster after a reload', () => {
    const storage = storageWith(SCANNED);
    expect(takeNewPoster(storage)).toBe('K7M');
    expect(takeNewPoster(storage)).toBeNull();
    expect(loadPoster(storage)?.start).toEqual(PLACE);
  });

  it('keeps the id but not the place once another starting point is chosen', () => {
    const storage = storageWith(SCANNED);
    leavePoster(storage);
    expect(loadPoster(storage)).toEqual({ id: 'K7M', start: null, isNew: true });
  });

  it('is nothing where the browser blocks storage', () => {
    expect(loadPoster(null)).toBeNull();
    expect(takeNewPoster(null)).toBeNull();
  });
});
