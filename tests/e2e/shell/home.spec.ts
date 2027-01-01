import { expect, type Page, test } from '@playwright/test';
import { queryTestDatabase } from '../../../apps/api/test/database';
import { button, createAccount, heading, homeLink, typeCode, useTestAccounts } from './people';
import { database } from './playwright.config';

test.beforeEach(({ context }) => useTestAccounts(context));

const shopperHome = (page: Page) => heading(page, 'Get a second opinion before you buy');
const adminHome = (page: Page) => heading(page, 'Applications');
const expertHome = (page: Page) => heading(page, 'You’re approved');
const change = (name: string, what: string) =>
  queryTestDatabase(database, `UPDATE app.profiles SET ${what} WHERE name = '${name}'`);

async function signUp(page: Page, name: string) {
  await page.goto('/sign-in');
  await createAccount(page, name);
  await expect(shopperHome(page)).toBeVisible();
}

test('takes admins to the applications instead of the shopper’s home', async ({ page }) => {
  await signUp(page, 'Hamza');
  await change('Hamza', 'is_admin = true');
  await page.goto('/');
  await expect(adminHome(page)).toBeVisible();
  await page.goto('/ask');
  await expect(adminHome(page)).toBeVisible();
  await homeLink(page, 'Account').click();
  await expect(heading(page, 'Your account')).toBeVisible();
  const email = await page.getByRole('definition').innerText();
  await button(page, 'Back').click();
  await expect(adminHome(page)).toBeVisible();

  // Straight after signing in too.
  await button(page, 'Sign out').click();
  await expect(shopperHome(page)).toBeVisible();
  await homeLink(page, 'Sign in').click();
  await page.getByLabel('Email').fill(email);
  // They just had a code. Nobody wants to wait a minute here.
  await page.route('**/v1/sign-in/codes', (route) => route.fulfill({ json: { waitSeconds: 60 } }));
  await button(page, 'Send code').click();
  await typeCode(page);
  await expect(adminHome(page)).toBeVisible();

  // Before any of our scripts have loaded, the shopper's home is already hidden.
  await page.route('**/_next/static/**/*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#shopper-home')).toBeAttached();
  await expect(shopperHome(page)).toBeHidden();
  await page.unroute('**/_next/static/**/*.js');

  await change('Hamza', 'is_admin = false');
  await page.goto('/');
  await expect(shopperHome(page)).toBeVisible();
  await expect(page).toHaveURL('/');
});

test('starts from the shopper’s home when an admin’s sign-in has ended', async ({ page }) => {
  await signUp(page, 'Danish');
  await change('Danish', 'is_admin = true');
  await page.goto('/');
  await expect(adminHome(page)).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('second-opinion-sign-in'));
  await page.goto('/');
  await expect(shopperHome(page)).toBeVisible();
  await expect(homeLink(page, 'Sign in')).toBeVisible();
});

test('gives approved experts their own home, where they can ask another expert', async ({
  page,
}) => {
  // Not an expert, so nothing to see.
  await page.goto('/expert');
  await expect(shopperHome(page)).toBeVisible();
  await signUp(page, 'Hiba');
  await page.goto('/expert');
  await expect(shopperHome(page)).toBeVisible();

  await change('Hiba', `expert_status = 'WAITING'`);
  await page.goto('/');
  await expect(homeLink(page, 'Your application')).toBeVisible();
  await expect(homeLink(page, 'Ask an expert')).toBeVisible();

  await change('Hiba', `expert_status = 'APPROVED'`);
  await page.goto('/');
  await expect(expertHome(page)).toBeVisible();
  await homeLink(page, 'Ask another expert').click();
  await expect(heading(page, 'Tell us about the laptop')).toBeVisible();
  await button(page, 'Back').click();
  await expect(expertHome(page)).toBeVisible();

  await change('Hiba', `expert_status = 'SUSPENDED'`);
  await page.goto('/apply');
  await expect(heading(page, 'Your expert account is paused')).toBeVisible();
  await expect(page).toHaveURL('/expert');
});
