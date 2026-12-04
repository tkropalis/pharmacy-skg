import { expect, test, waitForRows } from './support.ts';

/**
 * The custom events (lib/analytics.ts). Vercel's script is only in builds made on Vercel, so
 * `window.va` is replaced here by a recorder; tel: links are kept from leaving the page.
 */
test.describe('custom events', () => {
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

  const sent = (page: import('@playwright/test').Page) =>
    page.evaluate(() => (window as unknown as { events: [string, unknown][] }).events);

  test('a call is counted with the pharmacy and the list, and the city once', async ({ page }) => {
    await page.goto('/');
    await waitForRows(page);
    const row = page.locator('ol.rows > li.row:has(a[href^="tel:"])').first();
    const id = await row.getAttribute('data-pharmacy-id');
    expect(id).toBeTruthy();
    await row.locator('a[href^="tel:"]').first().click();

    await expect
      .poll(() => sent(page))
      .toContainEqual(['event', { name: 'call', data: { pharmacy: id, from: 'list' } }]);
    const events = await sent(page);
    const opened = events.filter(([, e]) => (e as { name: string }).name === 'city-opened');
    expect(opened).toEqual([['event', { name: 'city-opened', data: { city: 'thessaloniki' } }]]);
  });

  test('nothing about the position or the area is sent', async ({ page }) => {
    await page.goto('/');
    await waitForRows(page);
    await page.locator('ol.rows > li.row a[href^="tel:"]').first().click();
    const text = JSON.stringify(await sent(page));
    expect(text).not.toMatch(/"(lat|lon|area|query)"/);
  });
});
