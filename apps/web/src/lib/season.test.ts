import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const read = (path: string) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');
const source = read('public/theme.js');

/** Runs public/theme.js on a page opened at `iso`; the clock then moves with vi's timers. */
function open(iso: string) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(iso));
  const element = (attributes: Map<string, string>) => ({
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
  });
  const html = new Map<string, string>();
  const icon = new Map([['href', '/favicon.svg']]);
  const document = {
    documentElement: element(html),
    querySelector: (selector: string) =>
      selector.startsWith('link[rel="icon"]') ? element(icon) : null,
    addEventListener: () => {},
    visibilityState: 'visible',
  };
  const window = { addEventListener: () => {} };
  const localStorage = { getItem: () => null };
  new Function('document', 'window', 'localStorage', source)(document, window, localStorage);
  return {
    season: () => html.get('data-season') ?? null,
    icon: () => decodeURIComponent(icon.get('href') ?? ''),
  };
}

// The first and last second of each day in Athens, two hours ahead of UTC in winter.
const BOUNDARIES: [string, string | null][] = [
  ['2026-12-14T21:59:59Z', null],
  ['2026-12-14T22:00:00Z', 'christmas'],
  ['2026-12-30T21:59:59Z', 'christmas'],
  ['2026-12-30T22:00:00Z', 'new-year'],
  ['2026-12-31T22:00:00Z', 'new-year'],
  ['2027-01-06T21:59:59Z', 'new-year'],
  ['2027-01-06T22:00:00Z', null],
];

describe('the holiday logo (public/theme.js)', () => {
  const zone = process.env.TZ;

  afterEach(() => {
    vi.useRealTimers();
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it.each(BOUNDARIES)('%s: %s', (iso, season) => {
    expect(open(iso).season()).toBe(season);
  });

  it.each([
    ['Pacific/Auckland', -13],
    ['America/Los_Angeles', 8],
  ])('goes by the date in Athens on a device in %s', (timeZone, hoursBehindUtc) => {
    process.env.TZ = timeZone;
    expect(new Date('2026-12-25T10:00:00Z').getTimezoneOffset()).toBe(hoursBehindUtc * 60);
    for (const [iso, season] of BOUNDARIES) expect(open(iso).season(), iso).toBe(season);
  });

  it('comes back every year, and only then', () => {
    for (const year of [2027, 2028, 2035]) {
      expect(open(`${year}-12-25T10:00:00Z`).season()).toBe('christmas');
      expect(open(`${year}-01-01T10:00:00Z`).season()).toBe('new-year');
      for (let month = 1; month <= 11; month += 1) {
        const day = `${year}-${String(month).padStart(2, '0')}-15T10:00:00Z`;
        expect(open(day).season(), day).toBeNull();
      }
    }
  });

  it('changes, and goes back to the usual logo and tab icon, in a tab left open', () => {
    const page = open('2026-12-30T21:59:30Z');
    expect(page.season()).toBe('christmas');
    const christmas = page.icon();
    expect(christmas).toMatch(/^data:image\/svg\+xml,<svg /);

    vi.advanceTimersByTime(60_000);
    expect(page.season()).toBe('new-year');
    expect(page.icon()).toMatch(/^data:image\/svg\+xml,<svg /);
    expect(page.icon()).not.toBe(christmas);

    vi.setSystemTime(new Date('2027-01-06T21:59:30Z'));
    vi.advanceTimersByTime(60_000);
    expect(page.season()).toBeNull();
    expect(page.icon()).toBe('/favicon.svg');
  });

  it('draws the same hats in the tab icon as on the logo, over the usual mark', () => {
    const header = read('src/components/SiteHeader.astro');
    const mark = read('public/favicon.svg').match(/<rect.*(?=<\/svg>)/)?.[0] ?? 'no mark';
    for (const [season, iso] of [
      ['christmas', '2026-12-25T10:00:00Z'],
      ['new-year', '2027-01-01T10:00:00Z'],
    ] as const) {
      const icon = open(iso).icon();
      expect(icon).toContain(mark);
      const hat = header.match(new RegExp(`<g class="${season}"[^]*?</g>`))?.[0] ?? '';
      const drawn = [...hat.matchAll(/ (?:d|transform)="[^"]+"/g)].map(([attribute]) => attribute);
      expect(drawn.length).toBeGreaterThan(2);
      for (const attribute of drawn) expect(icon).toContain(attribute);
    }
  });
});
