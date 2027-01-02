import { readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inLocality, queryLocality, thessaloniki } from './thessaloniki.ts';

describe('queryLocality', () => {
  it('searches Θεσσαλονίκη as the municipality, other localities by name', () => {
    expect(queryLocality('Θεσσαλονίκη')).toBe('Δήμος Θεσσαλονίκης');
    expect(queryLocality('Καλαμαριά')).toBe('Καλαμαριά');
  });
});

describe('inLocality', () => {
  it('rejects a street of the same name in another municipality', () => {
    const kalamaria = '17, Κομνηνών, Κέντρο, Δήμος Καλαμαριάς, Θεσσαλονίκη, Θέρμη';
    expect(inLocality({ displayName: kalamaria }, 'Θεσσαλονίκη')).toBe(false);
    expect(inLocality({ displayName: kalamaria }, 'Καλαμαριά')).toBe(true);
    expect(
      inLocality(
        { displayName: 'Κομνηνών, Λουλουδάδικα, 1η Κοινότητα Θεσσαλονίκης, Δήμος Θεσσαλονίκης' },
        'Θεσσαλονίκη',
      ),
    ).toBe(true);
  });
});

describe('fetchDutyLists', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports a PDF that names no pharmacies as nothing published, and reads the others', async () => {
    const files: Readonly<Record<string, string>> = {
      'https://www.thess.guide/Εφημερίες_06-10-2026.pdf': '2026-10-06_metro.pdf',
      'https://www.thess.guide/Εφημερίες_02-01-2027.pdf': '2027-01-02_metro.pdf',
    };
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const file = files[decodeURIComponent(String(input))];
      if (file) {
        const pdf = await readFile(new URL(`../../fixtures/fsth/${file}`, import.meta.url));
        return new Response(new Uint8Array(pdf));
      }
      return Response.json(
        Object.keys(files).map((source_url) => ({
          source_url,
          date_gmt: '2027-01-01T04:39:50',
          mime_type: 'application/pdf',
        })),
      );
    });

    const { items, failures } = await thessaloniki.fetchDutyLists({
      today: '2027-01-02',
      since: '2026-12-30',
      knownSources: new Set(),
      extendedFiles: new Map(),
      listedLocations: new Map(),
      roster: null,
      log: () => undefined,
    });

    expect(items.map(({ list }) => list.date)).toEqual(['2026-10-06']);
    // Not an "unreadable" code: update/city.ts would fail the run for it.
    expect(failures.map(({ code }) => code)).toEqual(['empty-list']);
  });
});
