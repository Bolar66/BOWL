import { test as base, expect, type Page } from '@playwright/test';

export interface Friend { page: Page; name: string }

// Each test plays with its own guest accounts and deletes them at the end through the user interface. It also
// checks that the pages do not crash and that the browser does not block anything because of the Content
// Security Policy (CSP).
export const test = base.extend<{ guest: string; friend: (link: string) => Promise<Friend> }>({
  guest: async ({ page }, provide) => {
    const problems = watch(page);
    await page.goto('/login');
    const name = await playAs(page, 'E2E', 'Play');
    await expect(page).toHaveURL(/\/games/);
    // The address changes a moment before the page. A test that opens another page in between has its page load interrupted.
    await expect(page.getByRole('heading', { name: /^What shall we play/ })).toBeVisible();
    await provide(name);
    await deleteAccount(page);
    expect(problems).toEqual([]);
  },

  // Another player in a browser of their own, who has no account yet and opens the link of a room
  friend: async ({ browser }, provide) => {
    const ends: (() => Promise<void>)[] = [];
    await provide(async link => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const problems = watch(page);
      await page.goto(link);
      const name = await playAs(page, 'Friend', 'Join the game');
      ends.push(async () => {
        await deleteAccount(page);
        // Checked before closing: Playwright then takes a screenshot with a style of its own, which the policy blocks
        expect(problems).toEqual([]);
        await context.close();
      });
      await expect(page).toHaveURL(link);
      return { page, name };
    });
    for (const end of ends) await end();
  },
});

function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error' && /Content[- ]Security[- ]Policy/i.test(m.text())) problems.push(`CSP: ${m.text()}`);
  });
  return problems;
}

async function playAs(page: Page, prefix: string, button: string): Promise<string> {
  const name = `${prefix}${Date.now().toString().slice(-6)}`;
  await page.getByRole('textbox', { name: 'Nickname' }).fill(name);
  await page.getByRole('button', { name: button, exact: true }).click();
  return name;
}

async function deleteAccount(page: Page) {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Delete account', exact: true }).click();
  await page.getByRole('button', { name: 'Delete account permanently' }).click();
  await expect(page).toHaveURL(/\/login/);
}

export { expect };
