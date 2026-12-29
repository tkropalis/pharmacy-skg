import { afterEach, describe, expect, it, vi } from 'vitest';
import { parsePoster } from '../src/lib/poster.ts';
import { handle } from './poster.ts';

const POSTERS = '{"K7M":[40.6326,22.9409],"X2X":"moved"}';

function locationOf(id: string, table: string | undefined = POSTERS): string | null {
  const response = handle(new Request(`https://frmk.app/api/poster?id=${id}`), { POSTERS: table });
  expect(response.status).toBe(302);
  expect(response.headers.get('cache-control')).toBe('no-store');
  return response.headers.get('location');
}

afterEach(() => vi.restoreAllMocks());

describe('GET /api/poster', () => {
  it('opens the app where the poster hangs, in capitals or not', () => {
    const expected = 'https://farmakeiotwra.gr/#poster=K7M&lat=40.6326&lon=22.9409';
    expect(locationOf('K7M')).toBe(expected);
    expect(locationOf('k7m')).toBe(expected);
  });

  it('writes what the app reads', () => {
    const hash = new URL(locationOf('K7M') ?? '').hash.slice(1);
    expect(parsePoster(hash)).toEqual({
      id: 'K7M',
      start: { lat: 40.6326, lon: 22.9409 },
      isNew: false,
    });
  });

  it('still opens the app, and says which poster, when its place is unknown', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const home = 'https://farmakeiotwra.gr/#poster=';
    expect(locationOf('Z9Z')).toBe(`${home}Z9Z`);
    expect(locationOf('X2X')).toBe(`${home}X2X`);
    expect(locationOf('K7M', '')).toBe(`${home}K7M`);
    expect(locationOf('K7M', 'not json')).toBe(`${home}K7M`);
  });

  it('opens the plain home screen for anything that is not an id', () => {
    for (const id of ['', 'K7', 'K0M', 'K7M9', '%26lat%3D1', 'api']) {
      expect(locationOf(id)).toBe('https://farmakeiotwra.gr/');
    }
  });
});
