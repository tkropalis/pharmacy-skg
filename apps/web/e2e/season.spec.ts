import { APP_NAME } from '../src/config.ts';
import { expect, test } from './support.ts';

test.describe('at the end of the holidays', () => {
  // Half a minute before 7 January in Athens.
  test.use({ now: '2027-01-06T23:59:30+02:00' });

  test('the logo loses its hat by itself, and nothing moves', async ({ page }) => {
    await page.goto('/plirofories/');
    const html = page.locator('html');
    const brand = page.locator('.brand');
    const icon = page.locator('link[rel="icon"][type="image/svg+xml"]');
    await expect(html).toHaveAttribute('data-season', 'new-year');
    await expect(brand).toHaveAccessibleName(APP_NAME.el);
    await expect(brand.locator('.new-year')).toBeVisible();
    await expect(brand.locator('.christmas')).toBeHidden();
    await expect(icon).toHaveAttribute('href', /^data:image\/svg/);
    const before = await brand.boundingBox();

    await page.clock.fastForward('01:00');
    await expect(html).not.toHaveAttribute('data-season');
    await expect(brand.locator('.hats')).toBeHidden();
    await expect(icon).toHaveAttribute('href', '/favicon.svg');
    expect(await brand.boundingBox()).toEqual(before);
  });
});
