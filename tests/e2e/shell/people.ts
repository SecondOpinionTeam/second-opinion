import { type BrowserContext, expect, type Page } from '@playwright/test';
import { testCode } from '../../../apps/api/test/accounts';
import { accountsURL } from './playwright.config';

// The built website calls the accounts service it was built with. Sends those calls to the stand-in.
export async function useTestAccounts(context: BrowserContext) {
  await context.route('**/auth/v1/**', async (route) => {
    const { pathname, search } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: accountsURL + pathname + search }) });
  });
}

export const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const homeLink = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
export const terms = (page: Page) => page.getByRole('checkbox', { name: /I have read and agree/ });

export async function typeCode(page: Page, code = testCode) {
  await expect(heading(page, 'Check your email')).toBeVisible();
  await page.getByLabel('6-digit code').fill(code);
  await button(page, 'Sign in').click();
}

// From the sign-in page, until the person is signed in.
export async function createAccount(page: Page, name: string) {
  await button(page, 'New here? Create an account').click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(`${name}-${crypto.randomUUID()}@example.test`);
  await terms(page).check();
  await button(page, 'Send code').click();
  await typeCode(page);
}
