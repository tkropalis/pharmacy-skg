import { cityAt } from '@pharmacy-skg/core';
import type { Origin } from './list.ts';
import { readItem, writeItem } from './storage.ts';
import type { KeyValueStorage } from './storage.ts';

/**
 * The poster this tab was opened from (decision D34). Its QR code leads to api/poster.ts, which
 * opens the home screen with the poster's id and position in the address's hash; public/poster.js
 * moves that into sessionStorage. It lasts as long as the tab, so the list still starts from the
 * poster after a reload (iPhones reload a page after a call) or a change of language.
 */
export const POSTER_KEY = 'pharmacy-skg:poster';

/** Three capitals or digits, without 0, O, 1 and I (scripts/poster-link.ts, api/poster.ts). */
const POSTER_ID = /^[2-9A-HJ-NP-Z]{3}$/;

export interface PosterVisit {
  readonly id: string;
  /** Null for an id without a place, or once the person chose another starting point. */
  readonly start: Origin | null;
  /** The code was scanned just now and is not counted yet. */
  readonly isNew: boolean;
}

export function tabStorage(): KeyValueStorage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function parsePoster(raw: string | null): PosterVisit | null {
  const params = new URLSearchParams(raw ?? '');
  const id = params.get('poster') ?? '';
  if (!POSTER_ID.test(id)) return null;
  const lat = Number.parseFloat(params.get('lat') ?? '');
  const lon = Number.parseFloat(params.get('lon') ?? '');
  const placed = Number.isFinite(lat) && Number.isFinite(lon) && cityAt({ lat, lon }) !== undefined;
  return { id, start: placed ? { lat, lon } : null, isNew: params.has('new') };
}

export function loadPoster(storage: KeyValueStorage | null = tabStorage()): PosterVisit | null {
  return parsePoster(readItem(POSTER_KEY, storage));
}

function save(poster: PosterVisit, storage: KeyValueStorage | null): void {
  const params = new URLSearchParams({ poster: poster.id });
  if (poster.start !== null) {
    params.set('lat', String(poster.start.lat));
    params.set('lon', String(poster.start.lon));
  }
  if (poster.isNew) params.set('new', '1');
  writeItem(POSTER_KEY, params.toString(), storage);
}

/** The poster just scanned, once: the next call, or a reload, answers null. */
export function takeNewPoster(storage: KeyValueStorage | null = tabStorage()): string | null {
  const poster = loadPoster(storage);
  if (poster === null || !poster.isNew) return null;
  save({ ...poster, isNew: false }, storage);
  return poster.id;
}

/** The person chose another starting point: a reload does not go back to the poster. */
export function leavePoster(storage: KeyValueStorage | null = tabStorage()): void {
  const poster = loadPoster(storage);
  if (poster !== null && poster.start !== null) save({ ...poster, start: null }, storage);
}
