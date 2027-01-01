import { expect, type Page, test } from '@playwright/test';
import { queryTestDatabase } from '../../../apps/api/test/database';
import { button, createAccount, heading, homeLink, useTestAccounts } from './people';
import { database } from './playwright.config';

test.beforeEach(({ context }) => useTestAccounts(context));

const title = 'Help people choose the right laptop';
const skills = (page: Page) => page.getByLabel('What can you help with?');
const shopDetails = (page: Page) => page.getByLabel('Which shop, and what do you do there?');
const phone = (page: Page) => page.getByLabel(/WhatsApp number/);
const choice = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const time = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
const terms = (page: Page) => page.getByRole('checkbox', { name: /I agree to the expert terms/ });
const checking = (page: Page) => heading(page, 'We’re checking your application');

async function startApplying(page: Page, name: string) {
  await page.goto('/');
  await homeLink(page, 'Become an expert').click();
  await expect(heading(page, title)).toBeVisible();
  await homeLink(page, 'Continue').click();
  await createAccount(page, name);
  await expect(skills(page)).toBeVisible();
}

async function fill(page: Page) {
  await choice(page, '4 or more').check();
  await skills(page).fill('Used ThinkPads.\nBattery faults.');
  await choice(page, 'Yes').check();
  await shopDetails(page).fill('Repairs at a shop in Hafeez Centre');
  await phone(page).fill('0300-1234567');
  await time(page, 'Mornings').check();
  await time(page, 'Evenings').check();
}

test('saves a draft, finishes it later and sends it', async ({ page }) => {
  await startApplying(page, 'Bilal');
  // Even an unfinished one can be saved.
  await skills(page).fill('Used ThinkPads');
  // Only the button that was pressed shows that it is working.
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/me/application', async (route) => {
    await waiting;
    await route.continue();
  });
  await button(page, 'Save and finish later').click();
  await expect(button(page, 'Save and finish later')).toHaveAttribute('aria-busy', 'true');
  await expect(button(page, 'Send application')).toBeDisabled();
  release();
  await expect(page.getByText('Saved. You can close this page')).toBeVisible();
  await page.reload();
  await expect(skills(page)).toHaveValue('Used ThinkPads');

  await fill(page);
  await button(page, 'Save and finish later').click();
  await expect(page.getByText('Saved. You can close this page')).toBeVisible();
  await button(page, 'Back').click();
  await homeLink(page, 'Become an expert').click();
  await expect(choice(page, '4 or more')).toBeChecked();
  await expect(skills(page)).toHaveValue('Used ThinkPads.\nBattery faults.');
  await expect(shopDetails(page)).toHaveValue('Repairs at a shop in Hafeez Centre');
  await expect(phone(page)).toHaveValue('0300 1234567');
  await expect(time(page, 'Mornings')).toBeChecked();
  await expect(time(page, 'Afternoons')).not.toBeChecked();

  // Changed their mind about the mornings.
  await time(page, 'Mornings').uncheck();
  await terms(page).check();
  const sending = page.waitForRequest((request) => request.method() === 'POST');
  await button(page, 'Send application').click();
  expect((await sending).postDataJSON()).toEqual({
    experience: 'FROM_4',
    skills: 'Used ThinkPads.\nBattery faults.',
    earnsFromShop: true,
    shopDetails: 'Repairs at a shop in Hafeez Centre',
    hours: ['EVENINGS'],
    phone: '+923001234567',
    acceptsTerms: true,
  });
  await expect(checking(page)).toBeFocused();
  await expect(page.getByText(/^Sent on \d/)).toBeVisible();
  await page.reload();
  await expect(checking(page)).toBeVisible();
});

test('says saved only for what was really saved', async ({ page }) => {
  await startApplying(page, 'Dania');
  await skills(page).fill('Old text');
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/me/application', async (route) => {
    await waiting;
    await route.continue();
  });
  await button(page, 'Save and finish later').click();
  await skills(page).fill('New text');
  release();
  await expect(page.getByText('Your latest changes aren’t saved yet.')).toBeVisible();
  await expect(page.getByText('Saved. You can close this page')).toBeHidden();

  await button(page, 'Save and finish later').click();
  await expect(page.getByText('Saved. You can close this page')).toBeVisible();
  await expect(page.getByText('Your latest changes aren’t saved yet.')).toBeHidden();
  await page.reload();
  await expect(skills(page)).toHaveValue('New text');
});

test('never says saved when a save failed, until it works again', async ({ page }) => {
  await startApplying(page, 'Faisal');
  const saved = page.getByText('Saved. You can close this page');
  await skills(page).fill('First text');
  await button(page, 'Save and finish later').click();
  await expect(saved).toBeVisible();

  // The second save never arrives.
  await skills(page).fill('Second text');
  await page.route('**/v1/me/application', (route) => route.abort(), { times: 1 });
  await button(page, 'Save and finish later').click();
  await expect(page.getByText('Something went wrong.')).toBeVisible();
  await expect(saved).toBeHidden();
  await expect(skills(page)).toHaveValue('Second text');

  await button(page, 'Save and finish later').click();
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(skills(page)).toHaveValue('Second text');
});

test('says what is missing and sends nothing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await startApplying(page, 'Hira');
  let sent = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST') sent += 1;
  });
  await button(page, 'Send application').click();
  await expect(page.getByText('Choose one.')).toHaveCount(2);
  await expect(page.getByText('Tell us what you can help with.')).toBeVisible();
  await expect(page.getByText('Choose at least one.')).toBeVisible();
  await expect(page.getByText('Type your WhatsApp number.')).toBeVisible();
  await expect(page.getByText('Tick the box to agree.')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: /Years of experience/ })).toBeFocused();

  await fill(page);
  await phone(page).fill('0300 123');
  await button(page, 'Save and finish later').click();
  await expect(page.getByText('Type a mobile number, such as 0300 1234567.')).toBeVisible();
  await phone(page).fill('0300 1234567');
  await shopDetails(page).fill('');
  await terms(page).check();
  await button(page, 'Send application').click();
  await expect(page.getByText('Tell us which shop, and what you do there.')).toBeVisible();
  await expect(shopDetails(page)).toBeFocused();
  expect(sent).toBe(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(320);

  // Without a shop there is nothing to explain.
  await choice(page, 'No').check();
  await expect(shopDetails(page)).toHaveCount(0);
  await button(page, 'Send application').click();
  await expect(checking(page)).toBeVisible();
});

test('lets a rejected expert correct it and send it again', async ({ context, page }) => {
  await startApplying(page, 'Usman');
  await fill(page);
  await terms(page).check();
  // The reply gets lost, so they tap again.
  await page.route(
    '**/v1/me/application',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await button(page, 'Send application').click();
  await expect(page.getByText('Something went wrong.')).toBeVisible();
  await button(page, 'Send application').click();
  await expect(checking(page)).toBeVisible();

  // As the approval of experts (#52) will do it.
  const feedback = 'Tell us which laptops you know best.';
  const decide = (status: string) =>
    queryTestDatabase(
      database,
      `WITH person AS (
         UPDATE app.profiles SET expert_status = '${status}' WHERE name = 'Usman' RETURNING id
       )
       UPDATE app.expert_applications SET feedback = '${feedback}'
       WHERE person_id IN (SELECT id FROM person)`,
    );
  await decide('REJECTED');
  const other = await context.newPage();
  await other.goto('/apply');
  await expect(heading(other, 'Please change your application')).toBeVisible();
  await expect(other.getByText(feedback)).toBeVisible();
  await skills(other).fill('Dells and HPs');
  await terms(other).check();
  await button(other, 'Send application').click();
  await expect(checking(other)).toBeVisible();

  await decide('APPROVED');
  await page.reload();
  await expect(heading(page, 'You’re approved')).toBeVisible();
  await expect(page.getByText(feedback)).toHaveCount(0);
});
