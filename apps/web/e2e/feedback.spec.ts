import { t } from '../src/i18n/index.ts';
import type { Page } from '@playwright/test';
import { NOW } from './constants.ts';
import { expect, test, waitForRows } from './support.ts';

const text = t('el').app;
const FEEDBACK_KEY = 'pharmacy-skg:feedback';

/**
 * A device that was here two hours before the test's clock: this page load is its second
 * visit. Set only once, so a reload keeps what the page itself stored.
 */
async function secondVisit(page: Page): Promise<void> {
  await page.addInitScript(
    ({ key, lastActive }) => {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify({ visits: 1, lastActive, doneAt: null }));
      }
    },
    { key: FEEDBACK_KEY, lastActive: new Date(NOW).getTime() - 2 * 60 * 60_000 },
  );
}

/** Taps the first row's Directions; the maps app is kept from opening. */
async function tapDirections(page: Page): Promise<void> {
  const rows = await waitForRows(page);
  await rows
    .first()
    .getByRole('link', { name: new RegExp(`^${text.row.directions}`) })
    .first()
    .click();
}

const bar = (page: Page) => page.getByRole('group', { name: text.feedback.question });

test.describe('"Σας βοήθησε;" bar', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.addEventListener(
        'click',
        (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest('[data-pharmacy-id] a[target="_blank"]')) event.preventDefault();
        },
        true,
      );
    });
  });

  test('shows on the first visit after 45 seconds', async ({ page }) => {
    await page.goto('/');
    await waitForRows(page);
    await expect(page.locator('.feedback-bar')).toHaveCount(0);
    await page.clock.fastForward(46_000);
    await expect(bar(page)).toBeVisible();
  });

  test('shows after Directions on a later visit; a thumb, then a comment is sent', async ({
    page,
  }) => {
    await secondVisit(page);
    let body: Record<string, unknown> | null = null;
    await page.route('**/api/feedback/', async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 201, json: { ok: true } });
    });
    await page.goto('/');
    await expect(page.locator('.feedback-bar')).toHaveCount(0);
    await tapDirections(page);

    await expect(bar(page)).toBeVisible();
    await expect(bar(page).getByText(text.feedback.question)).toBeVisible();
    await bar(page).getByRole('button', { name: text.feedback.up }).click();

    await expect(bar(page).getByText(text.feedback.thanks)).toBeVisible();
    const field = bar(page).getByRole('textbox', { name: text.feedback.placeholder });
    await field.fill('Βρήκα αμέσως ανοιχτό φαρμακείο.');
    // Nothing typed leaves the device before Send.
    expect(body).toBeNull();
    await bar(page).getByRole('button', { name: text.feedback.send }).click();

    await expect(bar(page).getByRole('status')).toHaveText(text.feedback.sent);
    await expect(
      bar(page).locator('.feedback-question', { hasText: text.feedback.sent }),
    ).toBeVisible();
    expect(body).toEqual({ answer: 'up', comment: 'Βρήκα αμέσως ανοιχτό φαρμακείο.', page: '/' });
    await page.clock.fastForward(3000);
    await expect(page.locator('.feedback-bar')).toHaveCount(0);
  });

  test('a failed send keeps the text and offers Send again', async ({ page }) => {
    await secondVisit(page);
    await page.route('**/api/feedback/', (route) =>
      route.fulfill({ status: 503, json: { ok: false, error: 'unavailable' } }),
    );
    await page.goto('/');
    await tapDirections(page);
    await bar(page).getByRole('button', { name: text.feedback.down }).click();
    const field = bar(page).getByRole('textbox', { name: text.feedback.placeholder });
    await field.fill('Λείπει ένα φαρμακείο.');
    await bar(page).getByRole('button', { name: text.feedback.send }).click();

    await expect(bar(page).getByRole('status')).toHaveText(text.feedback.failed);
    await expect(
      bar(page).locator('.feedback-status', { hasText: text.feedback.failed }),
    ).toBeVisible();
    await expect(field).toHaveValue('Λείπει ένα φαρμακείο.');
    await expect(bar(page).getByRole('button', { name: text.feedback.send })).toBeEnabled();
  });

  test('shows after 45 seconds; Close hides it, and it stays hidden on reload', async ({
    page,
  }) => {
    await secondVisit(page);
    await page.goto('/');
    await waitForRows(page);
    await page.clock.fastForward(30_000);
    await expect(page.locator('.feedback-bar')).toHaveCount(0);
    await page.clock.fastForward(16_000);
    await expect(bar(page)).toBeVisible();

    await bar(page).getByRole('button', { name: text.feedback.close }).click();
    await expect(page.locator('.feedback-bar')).toHaveCount(0);

    await page.reload();
    await waitForRows(page);
    await page.clock.fastForward(60_000);
    await tapDirections(page);
    await expect(page.locator('.feedback-bar')).toHaveCount(0);
  });
});
