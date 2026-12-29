import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { searching } from '../../../packages/contracts/test/fixtures';

const offerPath = '/v1/pilot-offer';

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
    display: 'standalone',
    start_url: '/',
    scope: '/',
  });
  for (const size of [192, 512]) {
    const icon = manifest.icons.find((item: { sizes: string }) => item.sizes === `${size}x${size}`);
    const image = await page.request.get(icon.src);
    expect(image.headers()['content-type']).toContain('image/png');
    const png = await image.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  }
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
    await expect(page.getByText('Free during pilot')).toBeVisible();
    await expect(page.locator('s')).toHaveText('Rs. 499');
    await expect(page.locator('s')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(page.getByText('Planned price', { exact: false })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );

    const prepare = page.getByRole('button', { name: 'Prepare my question' });
    for (
      let i = 0;
      i < 8 && !(await prepare.evaluate((node) => document.activeElement === node));
      i++
    ) {
      await page.keyboard.press('Tab');
    }
    await expect(prepare).toBeFocused();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Prepare your question' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByRole('radio', { name: 'Specs' })).toBeChecked();
    await expect(dialog.locator('blockquote')).toContainText('processor');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(prepare).toBeFocused();
    await expect(page.locator('body')).not.toHaveAttribute('data-permission-requested', 'yes');
    await expect(page.locator('input[autocomplete^="cc-"]')).toHaveCount(0);
    expect(requests.filter((url) => /checkout|payment|stripe|notification/i.test(url))).toEqual([]);
  });
}

test('offers expert and sign-in information without collecting credentials', async ({ page }) => {
  await page.goto('/');
  for (const name of ['For experts', 'Sign in']) {
    const button = page.getByRole('button', { name });
    await button.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').locator('input')).toHaveCount(0);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(button).toBeFocused();
  }
});

test('a shopper can copy their chosen question', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: 'Prepare my question' }).click();
  await page.getByText('Condition', { exact: true }).click();
  await page.getByRole('button', { name: 'Copy question' }).click();
  await expect(page.getByText('Copied to your clipboard.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('battery');
});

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
  await expect(page.getByRole('status')).toHaveText('Checking the pilot offer…');
  release();
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Free during pilot')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Prepare my question' })).toHaveCount(0);
  await retry.click();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByText('Free during pilot')).toBeVisible();
  expect(attempt).toBe(3);
});
