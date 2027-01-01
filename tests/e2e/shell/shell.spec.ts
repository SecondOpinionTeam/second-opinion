import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { requestErrorSchema } from '../../../packages/contracts/src/errors';
import { searching } from '../../../packages/contracts/test/fixtures';

const offerPath = '/v1/pilot-offer';

function freeOffer(page: Page) {
  return page.getByRole('status').filter({ hasText: 'Free.' });
}

function pageWidth(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth);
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
  await expect(freeOffer(page)).toBeVisible();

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
    await expect(
      page.getByRole('heading', { level: 1, name: 'Get a second opinion before you buy' }),
    ).toBeVisible();
    await expect(freeOffer(page)).toHaveText('Free. No card needed.');
    await expect(page.getByText(/Rs|499|planned|for now/i)).toHaveCount(0);
    expect(await pageWidth(page)).toBeLessThanOrEqual(width);

    // Each link opens its page, which leads back home.
    const ask = ['Ask an expert', 'Tell us about the laptop'];
    const apply = ['Become an expert', 'Expert applications aren’t open yet'];
    const links = width >= 1024 ? [apply, ask] : [ask, apply];
    const signIn = page.getByRole('link', { name: 'Sign in' });
    const order = ['Sign in', 'Ask an expert', 'Become an expert'];
    if (width >= 1024) order.unshift(order.pop() as string);
    await expect(page.getByRole('link')).toHaveText(order);
    for (const [label, title] of links) {
      await page.goto('/');
      await expect(signIn).toBeVisible();
      for (let press = 0; press <= order.indexOf(label); press++) await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: label })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page).toHaveTitle(`${label} | Second Opinion`);
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      const home = page.getByRole('link', { name: 'Go to home' });
      await home.or(page.getByRole('button', { name: 'Back' })).click();
      await expect(freeOffer(page)).toBeVisible();
    }
    const boxes = page.locator('input, textarea, dialog, [popover]').filter({ visible: true });
    await expect(boxes).toHaveCount(0);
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
  const offer = freeOffer(page);
  await expect(page.getByRole('status').filter({ hasText: 'Checking the price…' })).toBeVisible();
  release();
  const retry = page.getByRole('button', { name: 'Try again' });
  const offerError = page.getByRole('main').getByRole('alert');
  await expect(offerError).toHaveText('We couldn’t check the price.');
  await expect(offer).toHaveCount(0);
  await retry.focus();
  const unavailable = page.waitForResponse(offerPath);
  await page.keyboard.press('Enter');
  expect((await unavailable).status()).toBe(503);
  await expect(offerError).toBeVisible();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(offer).toHaveText('Free. No card needed.');
  await expect(offerError).toHaveCount(0);
  expect(attempt).toBe(3);
});
