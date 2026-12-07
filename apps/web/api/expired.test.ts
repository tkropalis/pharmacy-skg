import { describe, expect, it } from 'vitest';
import { athensDate, handle } from './expired.ts';

// 23:30 UTC on 4 Dec 2026 is 01:30 on 5 Dec in Athens.
const now = new Date('2026-12-04T23:30:00Z');

function get(query: string): Response {
  return handle(new Request(`https://example.test/api/expired?${query}`), now);
}

describe('GET /api/expired', () => {
  it('counts the day in Athens, not in UTC', () => {
    expect(athensDate(now)).toBe('2026-12-05');
  });

  it('sends a day that has passed to the city’s page for today, for good', () => {
    const response = get('lang=el&city=attiki&date=2026-11-08');
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/efimeries/attiki/');
  });

  it('keeps English in English', () => {
    const response = get('lang=en&city=larisa&date=2026-11-08');
    expect(response.headers.get('location')).toBe('/en/duty/larisa/');
  });

  it('sends yesterday and later days there only for now, since their list may still come', () => {
    for (const date of ['2026-12-04', '2026-12-05', '2027-01-10']) {
      const response = get(`lang=el&city=attiki&date=${date}`);
      expect(response.status).toBe(302);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(get('lang=el&city=attiki&date=2026-12-03').status).toBe(301);
  });

  it('answers 404 to anything that is not a city and a date', () => {
    for (const query of [
      'lang=el&city=attiki',
      'lang=fr&city=attiki&date=2026-11-08',
      'lang=el&city=..%2Fapi&date=2026-11-08',
      'lang=el&city=Attiki&date=2026-11-08',
      'lang=el&city=attiki&date=8-11-2026',
    ]) {
      expect(get(query).status).toBe(404);
    }
  });
});
