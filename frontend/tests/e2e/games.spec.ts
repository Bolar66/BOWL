import { expect, test } from './fixtures';

test('plays a round of rock-paper-scissors against a bot', async ({ page, guest }) => {
  expect(guest).toMatch(/^E2E/);
  await page.goto('/rps');
  await page.getByRole('button', { name: 'Create a room' }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z0-9]{4}$/);
  await expect(page.getByRole('listitem').filter({ hasText: 'You' })).toBeVisible();

  await page.getByRole('button', { name: 'Add a bot', exact: true }).click();
  // Nobody else is waited for, so the game starts at once
  await page.getByRole('button', { name: /^Start/ }).click();

  // Picks a hand with a button. When the bot has picked, the server decides the round: the winner is
  // announced in the middle of the table, and a draw starts a new try.
  const rock = page.getByRole('button', { name: /Rock/ });
  await expect(rock).toBeEnabled({ timeout: 20_000 });
  await rock.click();
  await expect(rock).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('2/2 ready')).toBeVisible({ timeout: 20_000 });
  const winner = page.locator('.proclamation');
  const draw = page.getByText('A draw. Try again!');
  await expect(winner.or(draw)).toBeVisible({ timeout: 30_000 });
  if (await winner.isVisible()) await expect(winner).toContainText(/You win!|Round winner/);
});

test('practises against the bowl, which has locked its hand before the pick', async ({ page, guest }) => {
  expect(guest).toMatch(/^E2E/);
  await page.goto('/rps');
  await page.getByRole('button', { name: /Beat the Bowl/ }).click();
  await expect(page).toHaveURL(/\/rps\/practice$/);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  for (const [i, hand] of ['Rock', 'Paper'].entries()) {
    await expect(page.getByText(`Round ${i + 1} of 30`)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/^Its hand is locked/)).toBeVisible();
    await page.getByRole('button', { name: new RegExp(hand) }).click();
    // The browser has opened the seal itself
    await expect(page.getByText('Seal opened, the hand is the same')).toBeVisible({ timeout: 20_000 });
  }
});

test('takes part in a knockout cup with two bots', async ({ page, guest }) => {
  expect(guest).toMatch(/^E2E/);
  await page.goto('/rps');
  await page.getByRole('button', { name: /Knockout/ }).click();
  await expect(page).toHaveURL(/\/knockout\/[A-Z0-9]{4}$/);
  for (const missing of ['2 more players needed', '1 more player needed']) {
    await expect(page.getByRole('button', { name: missing })).toBeDisabled();
    await page.getByRole('button', { name: 'Add a bot', exact: true }).click();
  }
  await page.getByRole('radio', { name: 'Quick, first to 1' }).click();
  await page.getByRole('button', { name: 'Draw the bracket' }).click();

  // The draw decides whether the guest watches the first match or plays in the final after it
  const guess = page.getByRole('group', { name: 'Who goes through?' }).getByRole('button').first();
  await expect(guess).toBeEnabled({ timeout: 20_000 }).catch(() => {});
  if (await guess.isVisible()) {
    await guess.click();
    await expect(guess).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/^You guessed (right!|wrong this time)$/)).toBeVisible({ timeout: 40_000 });
  } else {
    const rock = page.getByRole('button', { name: /Rock/ });
    await rock.click({ timeout: 20_000 });
    await expect(page.locator('.proclamation')).toContainText(/through|Draw/, { timeout: 30_000 });
  }
});

test('answers the first task of the Daily Bowl, and only once', async ({ page, guest }) => {
  expect(guest).toMatch(/^E2E/);
  await page.getByRole('link', { name: /Daily Bowl/ }).click();
  await expect(page).toHaveURL(/\/daily$/);
  await expect(page.getByRole('img', { name: 'The flag of the question' })).toBeVisible();
  await page.locator('.daily-answers .tv-opt').first().click();
  await expect(page.getByText(/^(Right|Not this time)$/)).toBeVisible();
  // Loading the page again does not give a second try
  await page.reload();
  await expect(page.getByText('2 of 5')).toBeVisible();
});

test('answers a question in the solo flag quiz', async ({ page, guest }) => {
  expect(guest).toMatch(/^E2E/);
  await page.goto('/flag-quiz');
  await page.getByRole('button', { name: /Play solo/ }).click();
  await expect(page).toHaveURL(/\/flag-quiz\/[A-Z0-9]{4}$/);
  await page.getByRole('button', { name: 'Start', exact: true }).click();

  // The level can ask with options or by typing; either way of answering is fine
  const option = page.locator('.flag-option').first();
  const input = page.getByRole('textbox');
  await expect(option.or(input)).toBeVisible({ timeout: 20_000 });
  if (await option.isVisible()) await option.click();
  else { await input.fill('Finland'); await input.press('Enter'); }

  await expect(page.locator('.flag-verdict')).toBeVisible({ timeout: 20_000 });
});

test('picks a topic and answers in the trivia show', async ({ page, guest }) => {
  test.setTimeout(90_000);
  expect(guest).toMatch(/^E2E/);
  await page.goto('/trivia');
  await page.getByRole('button', { name: /Play solo/ }).click();
  await expect(page).toHaveURL(/\/trivia\/[A-Z0-9]{4}$/);
  // The guide opens by itself for a new player
  const guide = page.getByRole('dialog', { name: 'How to play' });
  await guide.getByRole('button', { name: 'Next' }).click();
  await expect(guide.getByRole('heading', { name: 'Every topic has a pot' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'Start the show' }).click();

  await page.locator('.tv-topic').first().click({ timeout: 30_000 });

  // The desk rises when the host has read the question. Any kind of question may come.
  const desk = page.locator('.tv-desk.up');
  await expect(desk).toBeVisible({ timeout: 30_000 });
  const lock = desk.getByRole('button', { name: 'Lock it in' });
  if (await lock.isVisible()) {
    // Only as many taps as the button needs: the 3D studio is slow without a graphics card, and the clock is running
    while (await lock.isDisabled()) await desk.locator('.tv-opt[aria-pressed="false"]').first().click();
    await lock.click();
  } else await desk.locator('.tv-opt').first().click();

  // The desk goes down, and the next topic can be picked after the right answer has been shown
  await expect(desk).toBeHidden({ timeout: 10_000 });
  // The host explains the right answer on a card (the plain version of the show has it on the page)
  await expect(page.locator('.tv-card p, .tv-flat-fact')).toHaveText(/\S.{30,}/, { timeout: 15_000 });
  await expect(page.getByText('2/10')).toBeVisible({ timeout: 40_000 });
});

test('throws a weight against the bot in shuffleboard', async ({ page, guest }) => {
  // Slow without a graphics card, above all when the bot begins and its throw is shown first
  test.setTimeout(150_000);
  expect(guest).toMatch(/^E2E/);
  await page.goto('/shuffleboard');
  await page.getByRole('button', { name: /Play solo/ }).click();
  await expect(page).toHaveURL(/\/shuffleboard\/[A-Z0-9]{4}$/);
  await page.getByRole('button', { name: 'Start the game' }).click();

  // The table takes a moment to appear without a graphics card. Then a pull back throws the weight.
  const spin = page.getByRole('slider');
  await expect(spin).toBeEnabled({ timeout: 80_000 });
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height * 0.66);
  await page.mouse.down();
  await page.mouse.move(width / 2, height * 0.66 + 90, { steps: 6 });
  await page.mouse.up();
  await expect(spin).toBeDisabled();
  await expect(page.getByRole('img', { name: '3 weights left' }).first()).toBeVisible({ timeout: 30_000 });

  // The pause stops the table, and the rules are there
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Rules' }).click();
  await expect(page.getByText('One that hangs over the end is worth 4.')).toBeVisible();
});
