import { expect, test } from './fixtures';

test('plays a round of rock-paper-scissors against a bot', async ({ page, guest }) => {
  expect(guest).toMatch(/^E2E/);
  await page.goto('/kpsl');
  await page.getByRole('button', { name: 'Luo huone' }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z0-9]{4}$/);
  await expect(page.getByRole('listitem').filter({ hasText: 'Sinä' })).toBeVisible();

  await page.getByRole('button', { name: 'Lisää botti', exact: true }).click();
  await page.getByRole('button', { name: /^Aloita/ }).click();
  await page.getByRole('button', { name: 'Olen valmis' }).click();

  // Picks a hand with a button. When the bot has picked, the server decides the round: the winner is
  // announced in the middle of the table, and a draw starts a new try.
  const rock = page.getByRole('button', { name: /Kivi/ });
  await expect(rock).toBeEnabled({ timeout: 20_000 });
  await rock.click();
  await expect(rock).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('2/2 valmiina')).toBeVisible({ timeout: 20_000 });
  const winner = page.locator('.proclamation');
  const draw = page.getByText('Tasapeli — uusi yritys!');
  await expect(winner.or(draw)).toBeVisible({ timeout: 30_000 });
  if (await winner.isVisible()) await expect(winner).toContainText(/Voitit!|Kierroksen voittaja/);
});

test('answers a question in the solo flag quiz', async ({ page, guest }) => {
  expect(guest).toMatch(/^E2E/);
  await page.goto('/lippu');
  await page.getByRole('button', { name: /Yksinpeli/ }).click();
  await expect(page).toHaveURL(/\/lippu\/[A-Z0-9]{4}$/);
  await page.getByRole('button', { name: 'Aloita', exact: true }).click();

  // The level can ask with options or by typing; either way of answering is fine
  const option = page.locator('.flag-option').first();
  const input = page.getByRole('textbox');
  await expect(option.or(input)).toBeVisible({ timeout: 20_000 });
  if (await option.isVisible()) await option.click();
  else { await input.fill('Suomi'); await input.press('Enter'); }

  await expect(page.locator('.flag-verdict')).toBeVisible({ timeout: 20_000 });
});
