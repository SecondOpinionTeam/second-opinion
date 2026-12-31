import { type Browser, expect, type Page, test } from '@playwright/test';
import { queryTestDatabase } from '../../../apps/api/test/database';
import { button, createAccount, heading, homeLink, useTestAccounts } from './people';
import { database } from './playwright.config';

const applications = '/admin/applications';
const person = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(name) });
const details = (page: Page) => page.getByRole('region', { name: 'Application' });
const notFound = (page: Page) => heading(page, 'Page not found');

async function newPerson(browser: Browser, name: string) {
  const context = await browser.newContext();
  await useTestAccounts(context);
  const page = await context.newPage();
  await page.goto('/sign-in');
  await createAccount(page, name);
  await expect(heading(page, 'Get a second opinion before you buy')).toBeVisible();
  return page;
}

const makeAdmin = (name: string) =>
  queryTestDatabase(database, `UPDATE app.profiles SET is_admin = true WHERE name = '${name}'`);

async function newAdmin(browser: Browser, name: string) {
  const page = await newPerson(browser, name);
  await makeAdmin(name);
  await page.goto(applications);
  await expect(heading(page, 'Applications')).toBeVisible();
  return page;
}

// Straight into the database, because the form has its own tests.
const apply = (name: string, days = 0) =>
  queryTestDatabase(
    database,
    `WITH person AS (
       INSERT INTO app.profiles (id, name, terms_accepted_at, expert_status)
       VALUES (gen_random_uuid(), '${name}', now(), 'WAITING') RETURNING id
     )
     , account AS (
       INSERT INTO auth.users (id, email) SELECT id, 'expert@example.test' FROM person
     )
     INSERT INTO app.expert_applications (person_id, experience, skills, earns_from_shop,
       shop_details, hours, phone, terms_accepted_at, sent_at)
     SELECT id, 'FROM_4', 'Used ThinkPads', true, 'Repairs in Hafeez Centre', '{EVENINGS}',
       '+923001234567', now(), now() - interval '${days} days' FROM person`,
  );

test('looks like a wrong address to everyone but admins', async ({ browser, page }) => {
  await page.goto('/no-such-page');
  await expect(notFound(page)).toBeVisible();
  const wrongAddress = await page.locator('body').innerText();
  const title = await page.title();

  const shopper = await newPerson(browser, 'Curious');
  for (const visitor of [page, shopper]) {
    await visitor.goto(applications);
    await expect(notFound(visitor)).toBeVisible();
    expect(await visitor.locator('body').innerText()).toBe(wrongAddress);
    expect(await visitor.title()).toBe(title);
  }
  await shopper.goto('/account');
  await expect(shopper.getByLabel('Your name')).toBeVisible();
  await expect(homeLink(shopper, 'Expert applications')).toHaveCount(0);

  // The same browser can open it once they are an admin.
  await makeAdmin('Curious');
  await shopper.reload();
  await homeLink(shopper, 'Expert applications').click();
  await expect(heading(shopper, 'Applications')).toBeVisible();
});

test('approves, suspends and brings back an expert', async ({ browser }) => {
  await apply('Approve Me');
  const page = await newAdmin(browser, 'Nadia');
  await page.setViewportSize({ width: 1360, height: 900 });
  await person(page, 'Approve Me').click();
  await expect(details(page).getByText('Repairs in Hafeez Centre')).toBeVisible();
  await expect(details(page).getByText('4 or more')).toBeVisible();
  const link = (name: RegExp) => details(page).getByRole('link', { name });
  await expect(link(/expert@/)).toHaveAttribute('href', 'mailto:expert@example.test');
  await expect(link(/0300 1234567/)).toHaveAttribute('href', 'https://wa.me/923001234567');
  await button(page, 'Approve').click();
  await expect(details(page).getByText(/^Approved by Nadia/)).toBeVisible();
  await expect(person(page, 'Approve Me')).toContainText('Approved by Nadia');

  await button(page, 'Suspend').click();
  await button(page, 'Suspend expert').click();
  await expect(page.getByText('Type the reason.')).toBeVisible();
  await page.getByLabel('Why? Only admins will see this.').fill('Promoted a shop');
  await button(page, 'Suspend expert').click();
  await expect(details(page).getByText('Promoted a shop')).toBeVisible();
  await expect(person(page, 'Approve Me')).toContainText('Suspended by Nadia');
  await button(page, 'Bring back').click();
  await expect(button(page, 'Suspend')).toBeVisible();
  await page.reload();
  await expect(details(page).getByRole('listitem')).toHaveCount(3);
});

test('rejects with a reason on a phone', async ({ browser }) => {
  await apply('Reject Me');
  const page = await newAdmin(browser, 'Omar');
  await page.setViewportSize({ width: 320, height: 640 });
  await person(page, 'Reject Me').click();
  // One thing at a time: the list makes room for the person.
  await expect(button(page, 'Reject')).toBeVisible();
  await expect(person(page, 'Reject Me')).toBeHidden();
  await button(page, 'Reject').click();
  await button(page, 'Cancel').click();
  await expect(button(page, 'Approve')).toBeVisible();
  await button(page, 'Reject').click();
  await page.getByLabel('Why? The expert will see this.').fill('Which laptops?');
  await button(page, 'Reject application').click();
  await expect(details(page).getByText('Which laptops?')).toBeVisible();
  await expect(button(page, 'Approve')).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(320);
  await button(page, 'Back').click();
  await expect(person(page, 'Reject Me')).toContainText('Rejected by Omar');
});

test('opens the first person on a laptop, and a menu on a phone', async ({ browser }) => {
  // Waits the longest, so this one is always the first.
  await apply('Longest Waiting', 30);
  const page = await newAdmin(browser, 'Farah');
  const menu = page.getByRole('navigation', { name: 'Admin' });
  await page.setViewportSize({ width: 1360, height: 900 });
  const name = details(page).getByRole('heading', { name: 'Longest Waiting' });
  await expect(name).toBeVisible();
  await expect(menu.getByText('Farah')).toBeVisible();
  // On a slow connection, an admin sees the shape of the page instead of nothing.
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/admin/applications', async (route) => {
    await waiting;
    await route.continue();
  });
  await page.reload();
  await expect(heading(page, 'Applications')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'One moment…' })).toHaveCount(2);
  release();
  await expect(name).toBeVisible();
  await expect(page.getByText('One moment…')).toHaveCount(0);
  // Deciding must not jump to the next person.
  await button(page, 'Approve').click();
  await expect(details(page).getByText(/^Approved by Farah/)).toBeVisible();
  await expect(person(page, 'Longest Waiting')).toContainText('Approved by Farah');
  await expect(name).toBeVisible();

  await page.setViewportSize({ width: 320, height: 640 });
  await expect(menu).toBeHidden();
  await expect(details(page)).toBeHidden();
  await button(page, 'Menu').click();
  await expect(menu.getByRole('link', { name: 'Account' })).toBeVisible();
  await button(page, 'Sign out').click();
  await expect(heading(page, 'Get a second opinion before you buy')).toBeVisible();
  await page.goto(applications);
  await expect(notFound(page)).toBeVisible();
});

test('shows the latest when another admin was faster', async ({ browser }) => {
  await apply('Two Admins');
  const [first, second] = [await newAdmin(browser, 'Fast'), await newAdmin(browser, 'Slow')];
  for (const page of [first, second]) await person(page, 'Two Admins').click();
  await expect(button(second, 'Reject')).toBeVisible();
  await button(first, 'Approve').click();
  await expect(details(first).getByText(/^Approved by Fast/)).toBeVisible();

  await button(second, 'Reject').click();
  await second.getByLabel('Why? The expert will see this.').fill('Too slow');
  await button(second, 'Reject application').click();
  await expect(second.getByText('This has just changed. Here is the latest.')).toBeVisible();
  await expect(details(second).getByText(/^Approved by Fast/)).toBeVisible();
  await expect(second.getByText('Too slow')).toHaveCount(0);
});
