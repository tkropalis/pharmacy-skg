/**
 * When the "Did this help?" bar may appear (decision D33). Everything here stays on the device:
 * a count of visits, the last activity and when the person last answered or closed the bar.
 * Nothing about it is sent anywhere; only a tapped thumb is counted (lib/analytics.ts), and a
 * typed comment goes to the owner by email (api/feedback.ts), never into analytics.
 */
import { readItem, writeItem } from './storage.ts';
import type { KeyValueStorage } from './storage.ts';

export const FEEDBACK_KEY = 'pharmacy-skg:feedback';

/** A page load this long after the last activity starts a new visit. */
export const VISIT_GAP_MS = 30 * 60_000;
/** After an answer or a close, the bar may come back this long later. */
export const REPEAT_AFTER_MS = 30 * 24 * 60 * 60_000;
/** How long someone is on a page before the bar appears (a call or directions tap is sooner). */
export const ASK_AFTER_MS = 45_000;

export const FEEDBACK_ENDPOINT = '/api/feedback/';
export const COMMENT_MAX = 1000;
const PAGE_MAX = 200;

export type FeedbackAnswer = 'up' | 'down';
export type FeedbackTrigger = 'timer' | 'call' | 'directions';

export interface FeedbackState {
  /** Visits counted on this device, this one included. */
  readonly visits: number;
  /** The last activity (ms since the epoch), or null before the first. */
  readonly lastActive: number | null;
  /** When the bar was last answered or closed (ms since the epoch), or null if never. */
  readonly doneAt: number | null;
}

export const EMPTY_STATE: FeedbackState = { visits: 0, lastActive: null, doneAt: null };

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The stored state, or an empty one for anything missing or malformed. */
export function parseState(raw: string | null): FeedbackState {
  if (raw === null) return EMPTY_STATE;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return EMPTY_STATE;
    const record = value as Record<string, unknown>;
    const visits = finiteOrNull(record['visits']);
    return {
      visits: visits !== null && visits > 0 ? Math.floor(visits) : 0,
      lastActive: finiteOrNull(record['lastActive']),
      doneAt: finiteOrNull(record['doneAt']),
    };
  } catch {
    return EMPTY_STATE;
  }
}

/** A page load: a new visit when there was no activity in the last 30 minutes. */
export function recordLoad(state: FeedbackState, now: number): FeedbackState {
  const newVisit = state.lastActive === null || now - state.lastActive > VISIT_GAP_MS;
  return { ...state, visits: newVisit ? state.visits + 1 : state.visits, lastActive: now };
}

/** Any activity on the page keeps the visit going. */
export function recordActivity(state: FeedbackState, now: number): FeedbackState {
  return { ...state, lastActive: now };
}

/** A thumb tapped or the bar closed: not again for 30 days. */
export function recordDone(state: FeedbackState, now: number): FeedbackState {
  return { ...state, doneAt: now, lastActive: now };
}

/** Never on the first visit; again 30 days after the last answer or close. */
export function mayAsk(state: FeedbackState, now: number): boolean {
  if (state.visits < 2) return false;
  return state.doneAt === null || now - state.doneAt >= REPEAT_AFTER_MS;
}

export function loadState(storage?: KeyValueStorage | null): FeedbackState {
  return parseState(readItem(FEEDBACK_KEY, storage));
}

export function saveState(state: FeedbackState, storage?: KeyValueStorage | null): void {
  writeItem(FEEDBACK_KEY, JSON.stringify(state), storage);
}

/** The page as the comment's email names it: the pathname only, never a query. */
export function pageOf(pathname: string): string {
  const path = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return path.replace(/[\s?#].*$/, '').slice(0, PAGE_MAX);
}

/** Posts a comment to the serverless function (api/feedback.ts). Never throws. */
export async function sendFeedback(
  answer: FeedbackAnswer,
  comment: string,
  pathname: string,
): Promise<boolean> {
  try {
    const response = await fetch(FEEDBACK_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answer,
        comment: comment.trim().slice(0, COMMENT_MAX),
        page: pageOf(pathname),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
