import { describe, expect, it } from 'vitest';
import { directionsAppOf, eventForLink } from './analytics.ts';
import { directionsUrl } from './directions.ts';

const link = (href: string, extra: { pharmacy?: string; from?: string; event?: string } = {}) =>
  eventForLink({ href, pharmacy: extra.pharmacy, from: extra.from, event: extra.event });

describe('eventForLink', () => {
  it('counts a call with the pharmacy and where it was tapped', () => {
    expect(link('tel:2310222071', { pharmacy: '2310222071', from: 'list' })).toEqual({
      name: 'call',
      data: { pharmacy: '2310222071', from: 'list' },
    });
  });

  it('counts the emergency numbers apart, and never a call without a pharmacy', () => {
    expect(link('tel:166')).toEqual({ name: 'emergency-call', data: { number: '166' } });
    expect(link('tel:2107793777', { pharmacy: 'x' })).toEqual({
      name: 'emergency-call',
      data: { number: '2107793777' },
    });
    expect(link('tel:2310000000')).toBeNull();
  });

  it('names the maps app of every directions link the app builds', () => {
    const target = { lat: 40.6, lon: 22.9 };
    for (const app of ['google', 'apple', 'waze'] as const) {
      expect(directionsAppOf(directionsUrl(app, target))).toBe(app);
      expect(link(directionsUrl(app, target), { pharmacy: 'p1' })).toEqual({
        name: 'directions',
        data: { pharmacy: 'p1', app },
      });
    }
  });

  it('counts links into the app, and nothing else', () => {
    expect(link('https://farmakeiotwra.gr/', { event: 'open-app', from: 'duty-page' })).toEqual({
      name: 'open-app',
      data: { from: 'duty-page' },
    });
    expect(link('https://farmakeiotwra.gr/sxetika/', { pharmacy: 'p1' })).toBeNull();
    expect(link('https://www.google.com/search?q=x', { pharmacy: 'p1' })).toBeNull();
  });

  it('reads an unknown source as other', () => {
    expect(link('tel:2310222071', { pharmacy: 'p', from: 'somewhere' })).toMatchObject({
      data: { from: 'other' },
    });
  });
});
