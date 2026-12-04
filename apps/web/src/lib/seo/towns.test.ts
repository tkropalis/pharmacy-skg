import { readFileSync } from 'node:fs';
import { cityById } from '@pharmacy-skg/core';
import type { Pharmacies } from '@pharmacy-skg/core';
import { describe, expect, it } from 'vitest';
import { MAIN_TOWNS, isMainTown, searchPlace } from './towns.ts';

function localities(cityId: string): Set<string> {
  const url = new URL(`../../../../../data/${cityId}/pharmacies.json`, import.meta.url);
  const file = JSON.parse(readFileSync(url, 'utf8')) as Pharmacies;
  return new Set(file.pharmacies.map((pharmacy) => pharmacy.locality));
}

describe('MAIN_TOWNS', () => {
  it.each(Object.entries(MAIN_TOWNS))('%s names towns that are in its data', (cityId, towns) => {
    expect(cityById(cityId)).toBeDefined();
    const known = localities(cityId);
    for (const town of towns) expect(known).toContain(town.el);
  });
});

describe('isMainTown', () => {
  it('knows the towns the duty pages name', () => {
    expect(isMainTown('magnesia', 'Βόλος')).toBe(true);
    expect(isMainTown('magnesia', 'Νέα Ιωνία')).toBe(false);
    expect(isMainTown('thessaloniki', 'Καλαμαριά')).toBe(false);
  });
});

describe('searchPlace', () => {
  it('puts the town people search before the area', () => {
    expect(searchPlace('magnesia', 'el')).toBe('Βόλος, Μαγνησία');
    expect(searchPlace('magnesia', 'en')).toBe('Volos, Magnesia');
    expect(searchPlace('attiki', 'el')).toBe('Αθήνα, Αττική');
    expect(searchPlace('dodecanese', 'el')).toBe('Ρόδος και Κως, Δωδεκάνησα');
    expect(searchPlace('dodecanese', 'en')).toBe('Rhodes and Kos, Dodecanese');
  });

  it('keeps an area named after its town as it is', () => {
    expect(searchPlace('thessaloniki', 'el')).toBe('Θεσσαλονίκη');
    expect(searchPlace('larisa', 'en')).toBe('Larissa');
    expect(searchPlace('kozani', 'el')).toBe('Κοζάνη και Πτολεμαΐδα');
  });
});
