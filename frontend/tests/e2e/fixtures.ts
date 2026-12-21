import { test as base, expect, type Page } from '@playwright/test';

// Each test plays with its own guest account and deletes it at the end through the user interface. It also
// checks that the page does not crash and that the browser does not block anything because of the Content
// Security Policy (CSP).
export const test = base.extend<{ guest: string }>({
  guest: async ({ page }, provide) => {
    const problems: string[] = [];
    page.on('pageerror', e => problems.push(`page error: ${e.message}`));
    page.on('console', m => {
      if (m.type() === 'error' && /Content[- ]Security[- ]Policy/i.test(m.text())) problems.push(`CSP: ${m.text()}`);
    });

    const name = `E2E${Date.now().toString().slice(-6)}`;
    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Nimimerkki' }).fill(name);
    await page.getByRole('button', { name: 'Pelaa' }).click();
    await expect(page).toHaveURL(/\/pelit/);

    await provide(name);

    await deleteAccount(page);
    expect(problems).toEqual([]);
  },
});

async function deleteAccount(page: Page) {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Poista tili' }).click();
  await page.getByRole('button', { name: 'Poista tili pysyvästi' }).click();
  await expect(page).toHaveURL(/\/login/);
}

export { expect };
