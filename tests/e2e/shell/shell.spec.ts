import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { requestErrorSchema } from '../../../packages/contracts/src/errors';
import { searching } from '../../../packages/contracts/test/fixtures';

const offerPath = '/v1/pilot-offer';

function priceOffer(page: Page) {
  return page.getByRole('status').filter({ hasText: 'Planned price' });
}

test('production scripts exclude the synthetic fixtures and test adapter', () => {
  for (const folder of ['server', 'static']) {
    const dir = join('apps/web/.next', folder);
    const scripts = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((file) =>
      file.endsWith('.js'),
    );
    expect(scripts.length).toBeGreaterThan(0);
    for (const file of scripts) {
      const bundle = readFileSync(join(dir, file), 'utf8');
      expect(bundle.includes(searching.id), file).toBe(false);
      expect(bundle.includes('SYNTHETIC_OFFER_TEST'), file).toBe(false);
    }
  }
});

test('serves the public pilot offer and a standalone manifest with usable icons', async ({
  page,
}) => {
  await page.goto('/');
  const response = await page.request.get(offerPath);
  expect(await response.json()).toEqual(searching.pricing);
  const link = page.locator('link[rel="manifest"]');
  await expect(link).toHaveAttribute('href', '/manifest.webmanifest');
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({
    name: 'Second Opinion',
    description: 'Five-minute calls with laptop experts.',
    display: 'standalone',
    start_url: '/',
    scope: '/',
  });
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    manifest.description,
  );
  const touchIcon = page.locator('link[rel="apple-touch-icon"]');
  await expect(touchIcon).toHaveAttribute('href', '/icons/apple-touch-icon.png');
  const touchPng = await (await page.request.get('/icons/apple-touch-icon.png')).body();
  expect([touchPng.readUInt32BE(16), touchPng.readUInt32BE(20)]).toEqual([180, 180]);
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((item: { sizes: string }) => item.sizes === `${size}x${size}`);
    const image = await page.request.get(icon.src);
    expect(image.headers()['content-type']).toContain('image/png');
    const png = await image.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  }
});

test('passes /v1 requests on to the backend, errors included', async ({ page }) => {
  const shown = page.waitForResponse(offerPath);
  await page.goto('/');
  expect((await shown).status()).toBe(200);
  await expect(priceOffer(page)).toBeVisible();

  const missing = await page.request.get('/v1/nothing-here?secret=1');
  expect(missing.status()).toBe(404);
  expect(requestErrorSchema.parse(await missing.json()).code).toBe('NOT_FOUND');
});

for (const width of [320, 390, 768, 1360]) {
  test(`shows the free offer and supports keyboard navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    const requests: string[] = [];
    page.on('request', (req) => requests.push(req.url()));
    await page.addInitScript(() => {
      Object.defineProperty(Notification, 'requestPermission', {
        value: () => {
          document.body.dataset.permissionRequested = 'yes';
          return Promise.resolve('denied');
        },
      });
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Second Opinion' })).toBeVisible();
    const offer = priceOffer(page);
    await expect(offer.getByText('Free for now', { exact: true })).toBeVisible();
    await expect(offer).toHaveText('Planned price Rs. 499 Free for now', {
      useInnerText: true,
    });
    await expect(offer.locator('s')).toHaveText('Rs. 499');
    await expect(offer.locator('s')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(offer.getByText('Planned price', { exact: false })).toBeVisible();
    for (const [label, message] of [
      ['Sign in', 'Sign-in and live calls aren’t available yet.'],
      ['For experts', 'Expert applications aren’t open yet.'],
    ]) {
      const control = page.getByText(label, { exact: true });
      const info = page.getByText(message);
      await page.keyboard.press('Tab');
      await expect(control).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(info).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.keyboard.press('Space');
      await expect(info).toBeHidden();
    }
    await expect(page.locator('input, textarea, dialog, [popover]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /question/i })).toHaveCount(0);
    await expect(page.locator('body')).not.toHaveAttribute('data-permission-requested', 'yes');
    expect(requests.filter((url) => /checkout|payment|stripe|notification/i.test(url))).toEqual([]);
  });
}

test('shows loading, rejects a nonzero charge and recovers on retry', async ({ page }) => {
  // The test-only adapter lives in the browser harness. No production mock switch.
  let release!: () => void;
  const loading = new Promise<void>((resolve) => {
    release = resolve;
  });
  let attempt = 0;
  await page.route(offerPath, async (route) => {
    await loading;
    const price = searching.pricing;
    attempt++;
    if (attempt === 1) return route.fulfill({ json: { ...price, dueMinor: 1 } });
    if (attempt === 2) return route.fulfill({ status: 503, body: 'SYNTHETIC_OFFER_TEST' });
    return route.fulfill({ json: price });
  });
  await page.goto('/');
  const offer = priceOffer(page);
  await expect(page.getByRole('status').filter({ hasText: 'Checking the offer…' })).toBeVisible();
  release();
  const retry = page.getByRole('button', { name: 'Try again' });
  const offerError = page.getByRole('main').getByRole('alert');
  await expect(offerError).toHaveText('We couldn’t confirm the offer.');
  await expect(offer).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  const unavailable = page.waitForResponse(offerPath);
  await page.keyboard.press('Enter');
  expect((await unavailable).status()).toBe(503);
  await expect(offerError).toBeVisible();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(offer.getByText('Free for now', { exact: true })).toBeVisible();
  await expect(offerError).toHaveCount(0);
  expect(attempt).toBe(3);
});
