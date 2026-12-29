import { LOCALES } from '@pharmacy-skg/core';
import { localizedPath } from '../src/i18n/routes.ts';
import { t } from '../src/i18n/index.ts';
import { POSITION } from './constants.ts';
import { expect, test, waitForRows } from './support.ts';

/** What api/poster.ts redirects to: a poster at Aristotelous Square (decision D34). */
const HASH = `#poster=K7M&lat=${POSITION.latitude}&lon=${POSITION.longitude}`;

test.describe('a poster’s QR code', () => {
  test.use({ autoLocate: false });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { va: (...args: unknown[]) => void; events: unknown[] };
      w.events = [];
      w.va = (...args) => w.events.push(args);
      window.addEventListener(
        'click',
        (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest('a[href^="tel:"]')) event.preventDefault();
        },
        true,
      );
    });
  });

  const events = async (page: import('@playwright/test').Page, name: string) => {
    const all = await page.evaluate(
      () => (window as unknown as { events: [string, { name: string; data: unknown }][] }).events,
    );
    return all.filter(([, event]) => event.name === name).map(([, event]) => event.data);
  };

  for (const locale of LOCALES) {
    test(`opens the list from the poster and cleans the address (${locale})`, async ({ page }) => {
      await page.goto(localizedPath(locale, 'home') + HASH);
      await waitForRows(page);
      await expect(page.locator('.origin-chip')).toContainText(t(locale).app.origin.nearPoster);
      expect(new URL(page.url()).hash).toBe('');
      expect(await events(page, 'poster-opened')).toEqual([{ poster: 'K7M' }]);
    });
  }

  test('a call is counted for the poster, and a reload starts there without a new scan', async ({
    page,
  }) => {
    await page.goto(`/${HASH}`);
    await waitForRows(page);
    await page.locator('ol.rows > li.row a[href^="tel:"]').first().click();
    await expect
      .poll(() => events(page, 'poster-action'))
      .toEqual([{ poster: 'K7M', action: 'call' }]);

    await page.reload();
    await waitForRows(page);
    await expect(page.locator('.origin-chip')).toContainText(t('el').app.origin.nearPoster);
    expect(await events(page, 'poster-opened')).toEqual([]);
  });

  test('removing it stays removed after a reload', async ({ page }) => {
    await page.goto(`/${HASH}`);
    await waitForRows(page);
    await page.locator('.origin-chip').click();
    await page.locator('.current-origin button').click();
    await expect(page.locator('.origin-chip')).toHaveCount(0);
    await page.reload();
    await waitForRows(page);
    await expect(page.locator('.origin-chip')).toHaveCount(0);
  });
});
