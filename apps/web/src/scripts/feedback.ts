import type { Locale } from '@pharmacy-skg/core';
import { linkEventOfClick } from '../lib/analytics.ts';
import { isOnline } from '../lib/connection.ts';
import {
  ASK_AFTER_MS,
  loadState,
  mayAsk,
  recordActivity,
  recordLoad,
  saveState,
} from '../lib/feedback.ts';
import type { FeedbackTrigger } from '../lib/feedback.ts';

/** How often activity is written down, at most. */
const ACTIVITY_EVERY_MS = 60_000;
/** How often a bar that was due but held back (a dialog, offline) tries again. */
const RETRY_MS = 5000;

/** Something already covers the page: a dialog, the update notice, or the page is not in view. */
function covered(): boolean {
  return (
    document.visibilityState !== 'visible' ||
    document.querySelector('dialog[open], [aria-modal="true"]') !== null ||
    document.documentElement.classList.contains('has-update-toast')
  );
}

/**
 * The "Did this help?" bar (decision D33), on every page. Counts visits on the device, then on
 * a later visit shows the bar after 45 seconds on the page or right after a Call or Directions
 * tap, whichever is first; never over a dialog or offline. The bar's code loads only then.
 */
export function setupFeedback(): void {
  const locale: Locale = document.documentElement.lang === 'en' ? 'en' : 'el';
  let saved = Date.now();
  saveState(recordLoad(loadState(), saved));

  // Activity keeps the visit going (a new visit is a load 30 minutes after the last activity).
  const touch = (force = false) => {
    const now = Date.now();
    if (!force && now - saved < ACTIVITY_EVERY_MS) return;
    saved = now;
    saveState(recordActivity(loadState(), now));
  };
  for (const type of ['pointerdown', 'keydown'] as const) {
    document.addEventListener(type, () => touch(), { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') touch(true);
  });

  if (!mayAsk(loadState(), Date.now())) return;

  let shown = false;
  let held: FeedbackTrigger | null = null;
  let retry: number | undefined;

  const show = (from: FeedbackTrigger) => {
    if (shown) return;
    // Another tab may have been answered or closed since this page loaded.
    if (!mayAsk(loadState(), Date.now())) {
      shown = true;
      return;
    }
    if (!isOnline() || covered()) {
      held ??= from;
      retry ??= window.setInterval(() => {
        if (held !== null) show(held);
      }, RETRY_MS);
      return;
    }
    shown = true;
    window.clearInterval(retry);
    window.clearTimeout(timer);
    void import('../components/feedback/mount.tsx')
      .then(({ showFeedbackBar }) => showFeedbackBar(locale, from))
      .catch(() => {
        // Offline before the chunk was cached: the bar simply does not show this time.
      });
  };

  const timer = window.setTimeout(() => show('timer'), ASK_AFTER_MS);
  document.addEventListener('click', (event) => {
    const found = linkEventOfClick(event);
    if (found?.name === 'call' || found?.name === 'directions') {
      const from = found.name;
      // After the tap has done its work (the dialer, the maps app).
      window.setTimeout(() => show(from), 0);
    }
  });
}
