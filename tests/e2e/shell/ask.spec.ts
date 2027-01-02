import { expect, type Page, test } from '@playwright/test';
import { queryTestDatabase } from '../../../apps/api/test/database';
import { button, createAccount, heading, homeLink, useTestAccounts } from './people';
import { database } from './playwright.config';

test.beforeEach(({ context }) => useTestAccounts(context));

const model = (page: Page) => page.getByLabel('Laptop model');
const price = (page: Page) => page.getByLabel('Price you were offered');
const question = (page: Page) => page.getByLabel('Your question');
const choice = (page: Page, name: string) => page.getByRole('radio', { name });
const sent = (page: Page) => heading(page, 'We got your question');
const form = (page: Page) => heading(page, 'Tell us about the laptop');

async function signUp(page: Page, name: string) {
  await page.goto('/sign-in?next=ask');
  await createAccount(page, name);
  await expect(form(page)).toBeVisible();
}

async function fill(page: Page, laptop: string) {
  await model(page).fill(laptop);
  await price(page).fill('Rs. 78,000/-');
  await choice(page, 'Study').check();
  await question(page).fill('Is this fair?\nThe battery is new.');
}

test('keeps the question through a refresh and sign-in, then sends it once', async ({ page }) => {
  await page.goto('/');
  await homeLink(page, 'Ask an expert').click();
  await fill(page, 'ThinkPad T480');
  await choice(page, 'Something else').check();
  await page.getByLabel('Tell us what for').fill('Video editing');
  await page.reload();
  await expect(model(page)).toHaveValue('ThinkPad T480');
  await button(page, 'Find an expert').click();

  await expect(heading(page, 'Sign in with your email')).toBeVisible();
  // Nothing from the form is in the address bar.
  expect(new URL(page.url()).search).toBe('?next=ask');
  await createAccount(page, 'Ayesha');
  await expect(price(page)).toHaveValue('Rs. 78,000/-');
  await expect(choice(page, 'Something else')).toBeChecked();
  await expect(page.getByLabel('Tell us what for')).toHaveValue('Video editing');
  await expect(question(page)).toHaveValue('Is this fair?\nThe battery is new.');

  const saving = page.waitForRequest((request) => request.method() === 'POST');
  await button(page, 'Find an expert').click();
  expect((await saving).postDataJSON()).toEqual({
    model: 'ThinkPad T480',
    offeredMinor: 7_800_000,
    purpose: 'OTHER',
    otherPurpose: 'Video editing',
    question: 'Is this fair?\nThe battery is new.',
  });
  await expect(sent(page)).toBeVisible();
  await expect(sent(page)).toBeFocused();
  // Coming back shows the request, not an empty form.
  await page.reload();
  await expect(sent(page)).toBeVisible();
  await homeLink(page, 'Go to home').click();
  await homeLink(page, 'Ask an expert').click();
  await expect(sent(page)).toBeVisible();
});

test('never sends twice when the reply is lost on a weak connection', async ({ page }) => {
  await signUp(page, 'Bilal');
  await fill(page, 'Dell 5490');
  const keys: (string | undefined)[] = [];
  await page.route('**/v1/consultations', async (route) => {
    keys.push(route.request().headers()['idempotency-key']);
    // The backend saves the first one, but the phone never hears about it.
    const response = await route.fetch();
    if (keys.length === 1) return route.abort();
    expect(response.status()).toBe(201);
    return route.fulfill({ response });
  });
  await button(page, 'Find an expert').dblclick();
  await expect(page.getByText('Something went wrong.')).toBeVisible();
  expect(keys).toHaveLength(1);
  await button(page, 'Find an expert').click();
  await expect(sent(page)).toBeVisible();
  expect(keys).toEqual([keys[0], keys[0]]);
});

test('shows the open request when another device already asked', async ({ context, page }) => {
  await signUp(page, 'Hina');
  const other = await context.newPage();
  await other.goto('/ask');
  await fill(other, 'HP 840');
  await fill(page, 'Dell 5490');
  await button(page, 'Find an expert').click();
  await expect(sent(page)).toBeVisible();
  await button(other, 'Find an expert').click();
  await expect(sent(other)).toBeVisible();
});

test('says when nobody was free, and keeps the question for another try', async ({ page }) => {
  await page.clock.install();
  await signUp(page, 'Omar');
  await fill(page, 'Only Omar has this laptop');
  await button(page, 'Find an expert').click();
  await expect(sent(page)).toBeVisible();

  await queryTestDatabase(
    database,
    `UPDATE app.consultations SET created_at = created_at - interval '2 minutes',
       connect_by = connect_by - interval '2 minutes' WHERE model = 'Only Omar has this laptop'`,
  );
  await page.clock.fastForward('02:01');
  await expect(heading(page, 'No expert is free right now')).toBeVisible();
  await button(page, 'Try again').click();
  await expect(model(page)).toHaveValue('Only Omar has this laptop');
  await button(page, 'Find an expert').click();
  await expect(sent(page)).toBeVisible();
});

test('shows each mistake under its own field', async ({ page }) => {
  await page.goto('/ask');
  await price(page).fill('cheap');
  await button(page, 'Find an expert').click();
  await expect(model(page)).toHaveAccessibleDescription('Type the laptop model.');
  await expect(model(page)).toBeFocused();
  await expect(price(page)).toHaveAccessibleDescription(/whole rupees/);
  const purpose = page.getByRole('radiogroup', { name: 'What will you use it for?' });
  await expect(purpose).toHaveAccessibleDescription('Choose one.');
  await expect(question(page)).toHaveAccessibleDescription('Type your question.');

  await fill(page, 'Dell 5490');
  for (const field of [model(page), price(page), purpose, question(page)]) {
    await expect(field).toHaveAccessibleDescription('');
  }
  await expect(page.getByLabel('Tell us what for')).toBeHidden();
  // The options also work with the arrow keys.
  await choice(page, 'Study').focus();
  for (let press = 0; press < 3; press++) await page.keyboard.press('ArrowRight');
  await expect(choice(page, 'Something else')).toBeChecked();
  await expect(page.getByLabel('Tell us what for')).toBeVisible();
});

test('signing out clears the question for the next person', async ({ page }) => {
  await signUp(page, 'Sana');
  await fill(page, 'Private laptop');
  await button(page, 'Back').click();
  await homeLink(page, 'Account').click();
  await button(page, 'Sign out').click();
  await expect(homeLink(page, 'Sign in')).toBeVisible();
  await homeLink(page, 'Ask an expert').click();
  await expect(model(page)).toHaveValue('');
  await expect(choice(page, 'Study')).not.toBeChecked();
});

test('signing out in one tab clears the question in the others', async ({ context, page }) => {
  await signUp(page, 'Asma');
  await fill(page, 'Private laptop');
  const other = await context.newPage();
  await other.goto('/account');
  await button(other, 'Sign out').click();
  await expect(homeLink(other, 'Sign in')).toBeVisible();
  // Nothing is left on the open page, and nothing in what its tab remembers.
  await expect(model(page)).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain('Private');

  await other.goto('/sign-in');
  await createAccount(other, 'Bilal');
  await expect(homeLink(other, 'Account')).toBeVisible();
  await page.reload();
  await expect(form(page)).toBeVisible();
  await expect(model(page)).toHaveValue('');
  await page.goto('/');
  await page.goBack();
  await expect(model(page)).toHaveValue('');
});

test('never gives one person the draft of another', async ({ page }) => {
  await signUp(page, 'Farhan');
  await fill(page, 'Dell 5490');
  // A tab that was asleep when someone else signed in still remembers the old draft.
  await page.evaluate(() => {
    const key = 'second-opinion-question';
    const draft = JSON.parse(sessionStorage.getItem(key) ?? '{}');
    draft.model = 'Private laptop';
    draft.owner = crypto.randomUUID();
    sessionStorage.setItem(key, JSON.stringify(draft));
  });
  await page.reload();
  await expect(form(page)).toBeVisible();
  await expect(model(page)).toHaveValue('');
});

test('starts a new search when the lost one is already over', async ({ page }) => {
  await signUp(page, 'Cyra');
  await fill(page, 'Only Cyra has this laptop');
  // The request arrives, but the phone never hears about it until its two minutes are over.
  await page.route(
    '**/v1/consultations',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await button(page, 'Find an expert').click();
  await expect(page.getByText('Something went wrong.')).toBeVisible();
  await queryTestDatabase(
    database,
    `UPDATE app.consultations SET created_at = created_at - interval '2 minutes',
       connect_by = connect_by - interval '2 minutes' WHERE model = 'Only Cyra has this laptop'`,
  );
  await button(page, 'Find an expert').click();
  await expect(sent(page)).toBeVisible();
});

for (const width of [320, 1360]) {
  test(`fits the screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.goto('/ask');
    await choice(page, 'Something else').check();
    await button(page, 'Find an expert').click();
    await expect(question(page)).toHaveAccessibleDescription('Type your question.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}
