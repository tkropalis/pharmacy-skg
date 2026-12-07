import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  addDays,
  averageMetrics,
  athensDay,
  buildReport,
  byDateRows,
  inspectionRow,
  INSPECTED_URLS,
  resubmitListedSitemap,
  sitemapRows,
  summarizeDates,
  topPages,
  topQueries,
} from './report.ts';
import type { Client } from './search-console.ts';

function fixture(name: string) {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
}

describe('dates', () => {
  it('adds days across a month end', () => {
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
  });

  it('names the Athens day, not the UTC one', () => {
    expect(athensDay(new Date('2026-12-06T22:30:00Z'))).toBe('2026-12-07');
  });
});

describe('summarizeDates', () => {
  const rows = byDateRows(fixture('by-date'));

  it('picks the newest date as latestDay', () => {
    const summary = summarizeDates(rows);
    expect(summary.latestDay).toBe('2026-12-04');
    expect(summary.day.clicks).toBe(50 + 29);
  });

  it('keeps the 28 days ending on latestDay', () => {
    const { byDate } = summarizeDates(rows);
    expect(byDate).toHaveLength(28);
    expect(byDate[0]?.date).toBe('2026-11-07');
    expect(byDate.at(-1)?.date).toBe('2026-12-04');
  });

  it('averages the 7 days before latestDay', () => {
    const { baseline7 } = summarizeDates(rows);
    // days index 22..28: clicks 72..78, impressions 1220..1280
    expect(baseline7.clicks).toBeCloseTo(75);
    expect(baseline7.impressions).toBeCloseTo(1250);
    expect(baseline7.position).toBeCloseTo(8);
  });

  it('is zeros and null for no data', () => {
    const summary = summarizeDates([]);
    expect(summary.latestDay).toBeNull();
    expect(summary.day.clicks).toBe(0);
    expect(summary.byDate).toEqual([]);
  });
});

describe('averageMetrics', () => {
  it('weights position by impressions', () => {
    const avg = averageMetrics([
      { clicks: 10, impressions: 100, ctr: 0.1, position: 2 },
      { clicks: 0, impressions: 300, ctr: 0, position: 10 },
    ]);
    expect(avg.position).toBeCloseTo(8);
    expect(avg.ctr).toBeCloseTo(10 / 400);
    expect(avg.clicks).toBe(5);
  });
});

describe('shaping', () => {
  it('sorts queries and pages by impressions', () => {
    expect(topQueries(fixture('queries'))[0]?.query).toBe('φαρμακεία ανοιχτά τώρα');
    expect(topPages(fixture('pages'))[0]?.page).toBe('https://farmakeiotwra.gr/');
    expect(topQueries(fixture('queries'), 2)).toHaveLength(2);
  });

  it('turns sitemap strings into numbers', () => {
    expect(sitemapRows(fixture('sitemaps'))).toEqual([
      {
        path: 'https://farmakeiotwra.gr/sitemap.xml',
        lastSubmitted: '2026-12-01T08:00:00.000Z',
        lastDownloaded: '2026-12-06T04:10:00.000Z',
        isPending: false,
        errors: 2,
        warnings: 0,
      },
    ]);
  });

  it('reads the index status and tolerates a missing one', () => {
    const row = inspectionRow('https://farmakeiotwra.gr/', fixture('inspection'));
    expect(row.verdict).toBe('PASS');
    expect(row.coverageState).toBe('Submitted and indexed');
    expect(inspectionRow('u', {}).verdict).toBeNull();
  });
});

function mockClient(overrides: Partial<Client> = {}): Client {
  return {
    searchAnalytics: vi.fn(async (body) =>
      body.dimensions[0] === 'query'
        ? fixture('queries')
        : body.dimensions[0] === 'page'
          ? fixture('pages')
          : fixture('by-date'),
    ),
    listSitemaps: vi.fn(async () => fixture('sitemaps')),
    submitSitemap: vi.fn(async () => undefined),
    inspectUrl: vi.fn(async () => fixture('inspection')),
    ...overrides,
  };
}

describe('resubmitListedSitemap', () => {
  const listed = sitemapRows(fixture('sitemaps'));

  it('refuses a sitemap the API does not list', async () => {
    const client = mockClient();
    await expect(
      resubmitListedSitemap(client, listed, 'https://farmakeiotwra.gr/other.xml'),
    ).rejects.toThrow(/not one of the sitemaps/);
    expect(client.submitSitemap).not.toHaveBeenCalled();
  });

  it('submits a listed one', async () => {
    const client = mockClient();
    const url = 'https://farmakeiotwra.gr/sitemap.xml';
    expect(await resubmitListedSitemap(client, listed, url)).toBe(url);
    expect(client.submitSitemap).toHaveBeenCalledWith(url);
  });
});

describe('buildReport', () => {
  const now = new Date('2026-12-07T05:00:00Z');

  it('assembles every field and only reads without the flag', async () => {
    const client = mockClient();
    const report = await buildReport(client, { site: 'sc-domain:farmakeiotwra.gr', now });
    expect(report.latestDay).toBe('2026-12-04');
    expect(report.inspections).toHaveLength(INSPECTED_URLS.length);
    expect(report.topQueries28.length).toBeGreaterThan(0);
    expect(report.resubmitted).toBeNull();
    expect(client.submitSitemap).not.toHaveBeenCalled();
  });

  it('records a resubmit and queries final data only through the client', async () => {
    const client = mockClient();
    const url = 'https://farmakeiotwra.gr/sitemap.xml';
    const report = await buildReport(client, { site: 's', now, resubmit: url });
    expect(report.resubmitted).toBe(url);
  });

  it('fails on an unlisted resubmit', async () => {
    await expect(
      buildReport(mockClient(), { site: 's', now, resubmit: 'https://x.test/a.xml' }),
    ).rejects.toThrow(/not one of the sitemaps/);
  });
});
