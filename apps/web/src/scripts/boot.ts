import { setupLinkEvents, track, trackOnce } from '../lib/analytics.ts';
import { loadMeta } from '../lib/data.ts';
import { clearPharmacyLink } from '../lib/deep-link.ts';
import { homeCity } from '../lib/home-city.ts';
import { markConnection, onConnectionChange } from '../lib/connection.ts';
import { checkedAt, formatUpdatedAt, isStale } from '../lib/freshness.ts';
import { setupInstall } from '../lib/install.ts';
import { takeNewPoster } from '../lib/poster.ts';
import { keepOfflineDataWarm, registerServiceWorker } from '../lib/pwa.ts';
import { clearShortcut } from '../lib/shortcuts.ts';
import { DATA_UPDATED_KEY, LANG_KEY, writeItem } from '../lib/storage.ts';
import { setupFeedback } from './feedback.ts';
import { setupMedicineSearch } from './medicine-search.ts';
import type { Locale } from '@pharmacy-skg/core';

/**
 * Pages are static and can be weeks old (installed PWA, cached shell), so the data's age is
 * read from /data/.../meta.json at runtime: the pages do not carry it, so a data update does not
 * change them (or the service worker's cache). It fills in the "last updated" lines and the
 * stale-data banner (shown through html[data-stale], see public/stale-check.js).
 */
function applyFreshness(updatedAt: string): void {
  const locale: Locale = document.documentElement.lang === 'en' ? 'en' : 'el';
  writeItem(DATA_UPDATED_KEY, updatedAt);
  for (const time of document.querySelectorAll<HTMLTimeElement>('time[data-updated-at]')) {
    time.dateTime = updatedAt;
    time.textContent = formatUpdatedAt(updatedAt, locale);
  }
  const stale = isStale(updatedAt, new Date());
  document.documentElement.toggleAttribute('data-stale', stale);
  if (stale) trackOnce('banner', 'stale-data-shown', { city: homeCity().id });
}

async function refreshFreshness(): Promise<void> {
  try {
    applyFreshness(checkedAt(await loadMeta(homeCity().id)));
  } catch {
    // Offline and not cached: keep what was remembered on the last visit (the banner already
    // used it), and leave the dates in the page as they are.
  }
}

/**
 * The data status page's rows (DataStatusPage.astro) are built with the data, so on a page
 * kept by the device for days they would still say "up to date": whether each is old is worked
 * out again here, from when it was checked and the clock.
 */
function markStatusRows(): void {
  const now = new Date();
  for (const row of document.querySelectorAll<HTMLElement>('tr[data-checked-at]')) {
    row.dataset['fresh'] = String(!isStale(row.dataset['checkedAt'], now));
  }
}

markConnection();
setupLinkEvents();
setupInstall();
void refreshFreshness();
markStatusRows();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void refreshFreshness();
    markStatusRows();
  }
});
onConnectionChange((online) => {
  if (online) void refreshFreshness();
});

/**
 * The footer's light / dark / auto buttons (SiteFooter.astro): public/theme.js keeps the
 * choice and applies it; the buttons show <html data-theme-choice>.
 */
function setupThemeChoice(): void {
  const control = document.querySelector<HTMLElement>('[data-theme-control]');
  const theme = window.pharmacyTheme;
  if (!control || theme === undefined) return;
  const buttons = [...control.querySelectorAll<HTMLButtonElement>('button[data-choice]')];
  const show = () => {
    const chosen = document.documentElement.dataset['themeChoice'] ?? 'light';
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset['choice'] === chosen));
    }
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const choice = button.dataset['choice'];
      if (choice === 'light' || choice === 'dark' || choice === 'auto') theme.set(choice);
    });
  }
  new MutationObserver(show).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme-choice'],
  });
  show();
  control.hidden = false;
}

setupThemeChoice();

/**
 * The language switch remembers what was chosen, so the Greek home opens in English for someone
 * who chose it (public/lang.js). Only a tap on the switch counts, never the browser's language.
 */
function rememberLanguageChoice(): void {
  document.querySelector('.switcher')?.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[hreflang]') : null;
    const choice = link?.getAttribute('hreflang');
    if (choice === 'el' || choice === 'en') writeItem(LANG_KEY, choice);
  });
}

/** Counts a poster's scan once: not again on a reload or a change of language. */
function countPosterScan(): void {
  const poster = takeNewPoster();
  if (poster !== null) track('poster-opened', { poster });
}

countPosterScan();
rememberLanguageChoice();
setupMedicineSearch();
setupFeedback();
clearShortcut();
clearPharmacyLink();
registerServiceWorker();
keepOfflineDataWarm();
