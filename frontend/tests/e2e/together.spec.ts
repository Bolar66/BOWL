import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Two players in the same room, each in a browser of their own. The second one comes with the link of the room.

test('two players play a round of rock-paper-scissors', async ({ page: host, guest, friend }) => {
  await host.goto('/rps');
  await host.getByRole('button', { name: 'Create a room' }).click();
  await expect(host).toHaveURL(/\/room\/[A-Z0-9]{4}$/);
  // The link works in lower case, too
  const code = host.url().slice(-4);
  const { page: visitor, name } = await friend(host.url().replace(code, code.toLowerCase()));
  await expect(visitor.getByRole('img', { name: `Room code ${code.split('').join(' ')}` })).toBeVisible();
  await expect(host.getByRole('listitem').filter({ hasText: name })).toBeVisible();
  await expect(visitor.getByRole('listitem').filter({ hasText: guest })).toBeVisible();

  await host.getByRole('button', { name: /^Start/ }).click();
  for (const page of [host, visitor]) await page.getByRole('button', { name: 'I’m ready' }).click();

  // The one who picked paper wins, and both hear the same result
  const pick = async (page: Page, hand: RegExp) => {
    const button = page.getByRole('button', { name: hand });
    await expect(button).toBeEnabled({ timeout: 20_000 });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  };
  await Promise.all([pick(host, /Rock/), pick(visitor, /Paper/)]);
  await Promise.all([
    expect(host.locator('.proclamation')).toContainText(name, { timeout: 30_000 }),
    expect(visitor.locator('.proclamation')).toContainText('You win!', { timeout: 30_000 }),
  ]);
});

test('two players answer the same flag, and one comes back after closing the page', async ({ page: host, guest, friend }) => {
  await host.goto('/flag-quiz');
  await host.getByRole('button', { name: 'Create a room' }).click();
  await expect(host).toHaveURL(/\/flag-quiz\/[A-Z0-9]{4}$/);
  const { page: visitor, name } = await friend(host.url());
  await expect(visitor.getByText(`Waiting for ${guest} to start the game`)).toBeVisible();
  await host.getByRole('button', { name: 'Start the game (2 players)' }).click();

  const answer = async (page: Page) => {
    const option = page.locator('.flag-option').first();
    const input = page.getByRole('textbox');
    await expect(option.or(input)).toBeVisible({ timeout: 20_000 });
    if (await option.isVisible()) await option.click();
    else { await input.fill('Finland'); await input.press('Enter'); }
  };
  const scores = (page: Page) => page.getByRole('list', { name: 'Scores' }).getByRole('listitem');

  // The answer of one player is seen by the other, and the flag is revealed when both have answered
  await answer(visitor);
  await expect(scores(host).filter({ hasText: name }).getByRole('img', { name: 'Answered' })).toBeVisible();
  await answer(host);
  for (const page of [host, visitor]) await expect(page.locator('.flag-verdict')).toBeVisible();

  // Loading the page again brings the player back into the same game
  await visitor.reload();
  await expect(scores(visitor)).toHaveCount(2, { timeout: 20_000 });
  await answer(visitor);
  await expect(scores(host).filter({ hasText: name }).getByRole('img', { name: 'Answered' })).toBeVisible();
});

test('two players throw in turn at the same table', async ({ page: host, guest, friend }) => {
  // Slow without a graphics card: a throw is shown from beginning to end
  test.setTimeout(180_000);
  await host.goto('/shuffleboard');
  await host.getByRole('button', { name: 'Create a room' }).click();
  await expect(host).toHaveURL(/\/shuffleboard\/[A-Z0-9]{4}$/);
  const { page: visitor, name } = await friend(host.url());
  await expect(visitor.getByText(`Waiting for ${guest} to start the game`)).toBeVisible();
  await host.getByRole('button', { name: 'Start the game' }).click();

  // The draw tells who begins. The other one sees the weight go, and has the next turn.
  const spin = (page: Page) => page.getByRole('slider');
  await expect.poll(async () => (await spin(host).isEnabled()) || (await spin(visitor).isEnabled()), { timeout: 40_000 }).toBe(true);
  const [first, second] = (await spin(host).isEnabled()) ? [host, visitor] : [visitor, host];
  await first.keyboard.press('ArrowUp');
  await first.keyboard.press('Enter');
  await expect(first.getByRole('img', { name: '3 weights left' })).toBeVisible({ timeout: 20_000 });
  await expect(second.getByRole('img', { name: '3 weights left' })).toBeVisible({ timeout: 30_000 });
  await expect(spin(second)).toBeEnabled({ timeout: 40_000 });

  // The bot plays for the one who leaves
  await second.goto('/games');
  await expect(first.getByText(`Otto throws for ${second === host ? guest : name}`)).toBeVisible({ timeout: 40_000 });
});
