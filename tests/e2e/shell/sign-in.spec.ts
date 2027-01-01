import { expect, type Page, test } from '@playwright/test';
import { queryTestDatabase } from '../../../apps/api/test/database';
import { button, heading, homeLink, terms, typeCode, useTestAccounts } from './people';
import { database } from './playwright.config';

test.beforeEach(({ context }) => useTestAccounts(context));

test('creates an account, stays signed in, changes the name and signs out', async ({ page }) => {
  await page.goto('/');
  await homeLink(page, 'Sign in').click();
  await page.getByLabel('Email').fill('ayesha@example.test');
  await button(page, 'New here? Create an account').click();

  // The email typed before is still there, and never in the address bar.
  await expect(heading(page, 'Create an account')).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('ayesha@example.test');
  expect(page.url()).not.toContain('ayesha');
  await page.getByLabel('Your name').fill('Ayesha');
  await terms(page).check();
  await button(page, 'Send code').click();
  await typeCode(page);

  await expect(homeLink(page, 'Account')).toBeVisible();
  await page.reload();
  await homeLink(page, 'Account').click();
  await expect(page.getByLabel('Your name')).toHaveValue('Ayesha');
  await expect(page.getByText('ayesha@example.test')).toBeVisible();

  await page.getByLabel('Your name').fill('Ayesha Khan');
  await button(page, 'Save').click();
  await expect(page.getByText('Your name is saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Your name')).toHaveValue('Ayesha Khan');

  await button(page, 'Sign out').click();
  await expect(homeLink(page, 'Sign in')).toBeVisible();
  await page.goto('/account');
  await expect(heading(page, 'Sign in with your email')).toBeVisible();
});

test('treats an unknown email like any other and asks a new person for a name', async ({
  page,
}) => {
  const signIn = async () => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill('bilal@example.test');
    await button(page, 'Send code').click();
    await typeCode(page);
  };
  await signIn();
  await expect(heading(page, 'One last step')).toBeVisible();
  // Leaving now doesn't skip this step.
  await page.goto('/account');
  await expect(heading(page, 'One last step')).toBeVisible();
  await page.getByLabel('Your name').fill('Bilal');
  await terms(page).check();
  await button(page, 'Finish').click();
  await homeLink(page, 'Account').click();
  await button(page, 'Sign out').click();
  await expect(homeLink(page, 'Sign in')).toBeVisible();

  // The second time, the name is known. Skips the minute between two codes.
  await queryTestDatabase(database, 'DELETE FROM app.code_limits');
  await signIn();
  await expect(homeLink(page, 'Account')).toBeVisible();
});

test('explains a wrong code and lets the person go back', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('typo@example.test');
  await page.keyboard.press('Enter');
  await typeCode(page, '000000');
  await expect(page.getByLabel('6-digit code')).toHaveAccessibleDescription(/wrong or too old/);
  await expect(page.getByLabel('6-digit code')).toBeFocused();
  await button(page, 'Back').click();
  await expect(page.getByLabel('Email')).toHaveValue('typo@example.test');
});

test('signing out in one tab signs out the other', async ({ context, page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('two-tabs@example.test');
  await button(page, 'Send code').click();
  await typeCode(page);
  await page.getByLabel('Your name').fill('Sana');
  await terms(page).check();
  await button(page, 'Finish').click();
  await expect(homeLink(page, 'Account')).toBeVisible();

  const other = await context.newPage();
  await other.goto('/account');
  await button(other, 'Sign out').click();
  await expect(homeLink(page, 'Sign in')).toBeVisible();
});

test('shows each mistake under its own field', async ({ page }) => {
  await page.goto('/sign-in');
  await button(page, 'New here? Create an account').click();
  await button(page, 'Send code').click();
  const name = page.getByLabel('Your name');
  const email = page.getByLabel('Email');
  await expect(name).toHaveAccessibleDescription('Type your name.');
  await expect(name).toBeFocused();
  await expect(email).toHaveAccessibleDescription('Type your email.');
  await expect(terms(page)).toHaveAccessibleDescription('Please tick this box to continue.');

  await name.fill('Al');
  await expect(name).toHaveAccessibleDescription('');
  await email.fill('ayesha@');
  await terms(page).check();
  await button(page, 'Send code').click();
  await expect(name).toHaveAccessibleDescription('Use 3 to 60 letters.');
  await expect(email).toHaveAccessibleDescription(/like name@example.com/);

  for (const [link, title] of [
    ['Terms of Service', 'Our Terms of Service are being written'],
    ['Privacy Policy', 'Our Privacy Policy is being written'],
  ]) {
    const opened = page.waitForEvent('popup');
    await homeLink(page, link).click();
    await expect(heading(await opened, title)).toBeVisible();
  }
  // The form is still there, with everything typed.
  await expect(name).toHaveValue('Al');
});

test('makes people wait before asking for another code', async ({ context, page: first }) => {
  const ask = async (page: Page) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill('waiting@example.test');
    await button(page, 'Send code').click();
  };
  await ask(first);
  await expect(first.getByText(/You can send a new code in \d+ seconds\./)).toBeVisible();
  await expect(button(first, 'Send a new code')).toBeHidden();
  // A new tab doesn't get around it.
  const page = await context.newPage();
  await page.clock.install();
  await ask(page);
  const email = page.getByLabel('Email');
  await expect(email).toHaveAccessibleDescription('You can ask for another code in 1 minute.');
  await expect(email).toBeFocused();
  await expect(button(page, 'Send code')).toBeDisabled();
  // The limit is for one email, so another one may try.
  await email.fill('waiting-too@example.test');
  await expect(email).toHaveAccessibleDescription('');
  await expect(button(page, 'Send code')).toBeEnabled();

  await queryTestDatabase(database, 'DELETE FROM app.code_limits');
  await ask(page);
  await expect(page.getByText(/You can send a new code in/)).toBeVisible();
  await page.clock.fastForward('01:01');
  await queryTestDatabase(database, 'DELETE FROM app.code_limits');
  await button(page, 'Send a new code').click();
  await expect(page.getByText('We sent a new code.')).toBeVisible();
});

test('counts down the minutes when an hour of codes is used up', async ({ page }) => {
  await page.clock.install();
  await page.goto('/sign-in');
  // Answers like after three codes, with 2 minutes and 5 seconds to go.
  await page.route('**/auth/v1/otp**', (route) =>
    route.fulfill({ status: 429, json: { code: 429, msg: 'TOO_MANY_CODES' } }),
  );
  await page.route('**/v1/sign-in/codes/wait', (route) =>
    route.fulfill({ json: { waitSeconds: 125 } }),
  );
  const email = page.getByLabel('Email');
  await email.fill('used-up@example.test');
  await button(page, 'Send code').click();
  await expect(email).toHaveAccessibleDescription('You can ask for another code in 3 minutes.');
  await page.clock.fastForward('00:10');
  await expect(email).toHaveAccessibleDescription('You can ask for another code in 2 minutes.');
  await page.clock.fastForward('01:00');
  await expect(email).toHaveAccessibleDescription('You can ask for another code in 1 minute.');
  await expect(button(page, 'Send code')).toBeDisabled();
  await page.clock.fastForward('01:00');
  await expect(email).toHaveAccessibleDescription('');
  await expect(button(page, 'Send code')).toBeEnabled();
});

test('starts fresh for the next person on the same browser', async ({ page }) => {
  await page.goto('/');
  for (const person of ['Hina', 'Omar']) {
    await homeLink(page, 'Sign in').click();
    await expect(heading(page, 'Sign in with your email')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveValue('');
    // Leaving the page clears it too.
    await page.getByLabel('Email').fill('left@example.test');
    await button(page, 'Back').click();
    await homeLink(page, 'Sign in').click();
    await expect(page.getByLabel('Email')).toHaveValue('');
    await button(page, 'New here? Create an account').click();
    await expect(page.getByLabel('Your name')).toHaveValue('');
    await expect(terms(page)).not.toBeChecked();
    await page.getByLabel('Your name').fill(person);
    await page.getByLabel('Email').fill(`${person}@example.test`);
    await terms(page).check();
    await button(page, 'Send code').click();
    await typeCode(page);

    await homeLink(page, 'Account').click();
    await expect(page.getByLabel('Your name')).toHaveValue(person);
    await button(page, 'Sign out').click();
    await expect(homeLink(page, 'Sign in')).toBeVisible();
  }
});

test('keeps waiting for the code when the page loads again', async ({ page }) => {
  await page.goto('/sign-in');
  await button(page, 'New here? Create an account').click();
  await page.getByLabel('Your name').fill('Bisma');
  await page.getByLabel('Email').fill('reload@example.test');
  await terms(page).check();
  await button(page, 'Send code').click();
  await page.getByLabel('6-digit code').fill('12');
  await page.reload();

  await expect(heading(page, 'Check your email')).toBeVisible();
  await expect(page.getByText('reload@example.test')).toBeVisible();
  await expect(page.getByText(/You can send a new code in/)).toBeVisible();
  await expect(page.getByLabel('6-digit code')).toHaveValue('');
  await expect(page.getByLabel('6-digit code')).toBeFocused();

  // Back keeps what was typed, but ends the waiting.
  await button(page, 'Back').click();
  await expect(page.getByLabel('Your name')).toHaveValue('Bisma');
  await expect(terms(page)).toBeChecked();
  await button(page, 'Send code').click();
  await page.reload();

  // The name typed before is saved, without asking again.
  await typeCode(page);
  await homeLink(page, 'Account').click();
  await expect(page.getByLabel('Your name')).toHaveValue('Bisma');
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('forgets the email once its code is too old', async ({ page }) => {
  await page.clock.install();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('old-code@example.test');
  await button(page, 'Send code').click();
  await expect(heading(page, 'Check your email')).toBeVisible();
  await page.clock.fastForward('10:01');
  await page.reload();
  await expect(heading(page, 'Sign in with your email')).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('');
});

test('says when the email could not be sent, and lets the person try again', async ({ page }) => {
  await page.goto('/sign-in');
  const email = page.getByLabel('Email');
  await email.fill(`refused-${crypto.randomUUID()}@example.test`);
  for (let i = 0; i < 2; i++) {
    await button(page, 'Send code').click();
    await expect(email).toHaveAccessibleDescription(/We couldn’t send the email/);
    await expect(button(page, 'Send code')).toBeEnabled();
  }
  await email.fill(`fine-${crypto.randomUUID()}@example.test`);
  await button(page, 'Send code').click();
  await expect(heading(page, 'Check your email')).toBeVisible();
});

test('still shows the right wait after the page loads again', async ({ page }) => {
  await page.clock.install();
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('used-up-later@example.test');
  await button(page, 'Send code').click();
  await expect(heading(page, 'Check your email')).toBeVisible();
  // Meanwhile, another device used up the other two codes.
  await queryTestDatabase(
    database,
    `UPDATE app.code_limits SET sent_at = ARRAY[now() - interval '50 minutes',
       now() - interval '40 minutes', now() - interval '30 minutes']`,
  );
  await page.clock.fastForward('01:01');
  await button(page, 'Send a new code').click();
  const wait = page.getByText('You can send a new code in 10 minutes.');
  await expect(wait).toBeVisible();
  await page.reload();
  await expect(wait).toBeVisible();
});
