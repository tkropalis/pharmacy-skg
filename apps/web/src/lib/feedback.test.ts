import { describe, expect, it } from 'vitest';
import {
  EMPTY_STATE,
  REPEAT_AFTER_MS,
  VISIT_GAP_MS,
  loadState,
  mayAsk,
  pageOf,
  parseState,
  recordActivity,
  recordDone,
  recordLoad,
  saveState,
} from './feedback.ts';
import type { KeyValueStorage } from './storage.ts';

const at = (iso: string) => new Date(iso).getTime();
const MON = at('2026-12-07T10:00:00+02:00');

function memoryStorage(): KeyValueStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

describe('visits', () => {
  it('counts the first page load as the first visit', () => {
    expect(recordLoad(EMPTY_STATE, MON)).toEqual({ visits: 1, lastActive: MON, doneAt: null });
  });

  it('counts a load more than 30 minutes after the last activity as a new visit', () => {
    const first = recordLoad(EMPTY_STATE, MON);
    expect(recordLoad(first, MON + VISIT_GAP_MS + 1).visits).toBe(2);
    expect(recordLoad(first, at('2026-12-08T09:00:00+02:00')).visits).toBe(2);
  });

  it('keeps loads within 30 minutes of activity in the same visit', () => {
    let state = recordLoad(EMPTY_STATE, MON);
    state = recordLoad(state, MON + 10 * 60_000);
    state = recordActivity(state, MON + 35 * 60_000);
    state = recordLoad(state, MON + 60 * 60_000);
    expect(state.visits).toBe(1);
    expect(state.lastActive).toBe(MON + 60 * 60_000);
    expect(recordLoad(state, MON + 60 * 60_000 + VISIT_GAP_MS).visits).toBe(1);
  });
});

describe('when the bar may appear', () => {
  it('never on the first visit', () => {
    const first = recordLoad(EMPTY_STATE, MON);
    expect(mayAsk(first, MON + 60 * 60_000)).toBe(false);
  });

  it('on a later visit, when it was never answered or closed', () => {
    const second = recordLoad(recordLoad(EMPTY_STATE, MON), at('2026-12-09T20:00:00+02:00'));
    expect(mayAsk(second, at('2026-12-09T20:01:00+02:00'))).toBe(true);
  });

  it('again 30 days after an answer or a close, not before', () => {
    const second = recordLoad(recordLoad(EMPTY_STATE, MON), at('2026-12-09T20:00:00+02:00'));
    const done = recordDone(second, at('2026-12-09T20:01:00+02:00'));
    expect(done.doneAt).toBe(at('2026-12-09T20:01:00+02:00'));
    expect(mayAsk(done, at('2026-12-10T09:00:00+02:00'))).toBe(false);
    expect(mayAsk(done, at('2027-01-08T20:00:00+02:00'))).toBe(false);
    expect(mayAsk(done, at('2026-12-09T20:01:00+02:00') + REPEAT_AFTER_MS)).toBe(true);
    expect(mayAsk(done, at('2027-01-09T20:02:00+02:00'))).toBe(true);
  });
});

describe('stored state', () => {
  it('reads malformed or missing values as empty', () => {
    expect(parseState(null)).toEqual(EMPTY_STATE);
    expect(parseState('not json')).toEqual(EMPTY_STATE);
    expect(parseState('[1]')).toEqual({ visits: 0, lastActive: null, doneAt: null });
    expect(parseState('{"visits":-3,"lastActive":"x","doneAt":null}')).toEqual(EMPTY_STATE);
    expect(parseState('{"visits":2.7,"lastActive":5,"doneAt":9}')).toEqual({
      visits: 2,
      lastActive: 5,
      doneAt: 9,
    });
  });

  it('round-trips through storage', () => {
    const storage = memoryStorage();
    expect(loadState(storage)).toEqual(EMPTY_STATE);
    const state = recordDone(recordLoad(EMPTY_STATE, MON), MON + 1000);
    saveState(state, storage);
    expect(loadState(storage)).toEqual(state);
  });
});

describe('pageOf', () => {
  it('keeps the pathname only', () => {
    expect(pageOf('/farmakeio/2310023026/')).toBe('/farmakeio/2310023026/');
    expect(pageOf('en/')).toBe('/en/');
    expect(pageOf('/a b?x=1')).toBe('/a');
    expect(pageOf(`/${'x'.repeat(300)}`)).toHaveLength(200);
  });
});
