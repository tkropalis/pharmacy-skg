/**
 * Custom events for Vercel Web Analytics (decision D16): anonymous, cookieless counts of what
 * people do. Every event and its data is listed here, at most two properties each (the Pro
 * plan's limit). Never a position, an area, a medicine query or anything typed. Pharmacy ids
 * and cities are counted for an internal view of where the app is used, never shown publicly.
 * Outside Vercel builds the analytics script is absent and `track` does nothing.
 */
import { track as send } from '@vercel/analytics';
import { EMERGENCY_NUMBERS } from '../config.ts';
import type { DirectionsApp } from './directions.ts';
import { loadPoster } from './poster.ts';

/** Where a call or a directions link was tapped. */
export type EventSource =
  'list' | 'card' | 'favourites' | 'pharmacy-page' | 'nearby' | 'duty-page' | 'area-page' | 'other';

export interface Events {
  call: { readonly pharmacy: string; readonly from: EventSource };
  directions: { readonly pharmacy: string; readonly app: DirectionsApp };
  'emergency-call': { readonly number: string };
  'open-app': { readonly from: EventSource };
  'city-opened': { readonly city: string };
  'duty-filter': { readonly to: 'duty' | 'all' };
  'upcoming-duty-shown': { readonly city: string };
  'next-to-open-shown': { readonly city: string };
  locate: { readonly result: 'found' | 'denied' | 'unavailable' | 'unsupported' };
  'area-chosen': { readonly city: string };
  'closed-report': { readonly result: 'sent' | 'failed'; readonly pharmacy: string };
  'stale-data-shown': { readonly city: string };
  install: { readonly result: 'prompted' | 'installed' };
  favourite: { readonly action: 'add' | 'remove'; readonly pharmacy: string };
  share: { readonly pharmacy: string };
  'medicine-search': { readonly results: 'some' | 'none' };
  'medicine-opened': Readonly<Record<string, never>>;
  /** A thumb on the "Did this help?" bar, and what brought the bar up. Never the comment. */
  feedback: {
    readonly answer: 'up' | 'down';
    readonly from: 'timer' | 'call' | 'directions';
  };
  /** The "Did this help?" bar appeared, and what brought it up. */
  'feedback-shown': { readonly from: 'timer' | 'call' | 'directions' };
  /** The bar's X: before a thumb ('ask') or after one, leaving the comment ('comment'). */
  'feedback-closed': { readonly stage: 'ask' | 'comment' };
  /** A poster's QR code was scanned (decision D34): the poster's id, never where it hangs. */
  'poster-opened': { readonly poster: string };
  /** A call or directions in a tab opened from a poster, beside the usual event. */
  'poster-action': { readonly poster: string; readonly action: 'call' | 'directions' };
}

export type EventName = keyof Events;

/** Sends one event. Safe to call anywhere in the browser; a failure never reaches the page. */
export function track<K extends EventName>(name: K, data: Events[K]): void {
  if (typeof window === 'undefined') return;
  try {
    send(name, data);
  } catch {
    // Counting must never break the app.
  }
}

/** Sends an event once per page view for the same key (a section shown, a city opened). */
const sent = new Set<string>();
export function trackOnce<K extends EventName>(key: string, name: K, data: Events[K]): void {
  const id = `${name}|${key}`;
  if (sent.has(id)) return;
  sent.add(id);
  track(name, data);
}

const SOURCES: readonly EventSource[] = [
  'list',
  'card',
  'favourites',
  'pharmacy-page',
  'nearby',
  'duty-page',
  'area-page',
];

function sourceOf(value: string | undefined): EventSource {
  return SOURCES.find((source) => source === value) ?? 'other';
}

const digitsOf = (text: string) => text.replace(/\D/g, '');
const EMERGENCY = new Set(Object.values(EMERGENCY_NUMBERS).map(digitsOf));

/** Which maps app a directions link opens, from its address. */
export function directionsAppOf(href: string): DirectionsApp | null {
  let host: string;
  try {
    host = new URL(href).hostname;
  } catch {
    return null;
  }
  if (host === 'maps.apple.com') return 'apple';
  if (host === 'waze.com' || host.endsWith('.waze.com')) return 'waze';
  if (/(^|\.)google\.[a-z.]+$/.test(host) && href.includes('/maps')) return 'google';
  return null;
}

/** What the nearest marked ancestors of a tapped link say (data-pharmacy-id, data-event-from). */
export interface LinkContext {
  readonly href: string;
  readonly pharmacy: string | undefined;
  readonly from: string | undefined;
  /** An explicit data-event on the link itself, for links that are not calls or directions. */
  readonly event: string | undefined;
}

export type LinkEvent =
  | { readonly name: 'call'; readonly data: Events['call'] }
  | { readonly name: 'directions'; readonly data: Events['directions'] }
  | { readonly name: 'emergency-call'; readonly data: Events['emergency-call'] }
  | { readonly name: 'open-app'; readonly data: Events['open-app'] };

/** The event a tapped link stands for, or null for links that are not counted. */
export function eventForLink(link: LinkContext): LinkEvent | null {
  const from = sourceOf(link.from);
  if (link.event === 'open-app') return { name: 'open-app', data: { from } };
  if (link.href.startsWith('tel:')) {
    const number = digitsOf(link.href);
    if (EMERGENCY.has(number)) return { name: 'emergency-call', data: { number } };
    return link.pharmacy ? { name: 'call', data: { pharmacy: link.pharmacy, from } } : null;
  }
  const app = directionsAppOf(link.href);
  if (app !== null && link.pharmacy) {
    return { name: 'directions', data: { pharmacy: link.pharmacy, app } };
  }
  return null;
}

/**
 * Counts calls, directions and links into the app on every page with one listener: the links
 * need no code of their own, only `data-pharmacy-id` and `data-event-from` on an ancestor.
 */
export function setupLinkEvents(root: Document = document): void {
  root.addEventListener('click', (event) => {
    const found = linkEventOfClick(event);
    if (!found) return;
    track(found.name, found.data);
    if (found.name !== 'call' && found.name !== 'directions') return;
    const poster = loadPoster();
    if (poster !== null) track('poster-action', { poster: poster.id, action: found.name });
  });
}

/** The event a click on a page stands for, from the link it landed on (null for none). */
export function linkEventOfClick(event: Event): LinkEvent | null {
  const target = event.target instanceof Element ? event.target : null;
  const link = target?.closest<HTMLAnchorElement>('a[href]');
  if (!link) return null;
  return eventForLink({
    href: link.href,
    pharmacy: link.closest<HTMLElement>('[data-pharmacy-id]')?.dataset['pharmacyId'],
    from: link.closest<HTMLElement>('[data-event-from]')?.dataset['eventFrom'],
    event: link.dataset['event'],
  });
}
