import { expect, test } from './fixtures';

// A place near the corner of a card in the own hand. The outermost cards are tilted, so the very corner is beside the card.
const CORNER = { x: 16, y: 20 };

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
  const rock = page.getByRole('button', { name: /Rock/ });
  await expect(guess.or(rock)).toBeVisible({ timeout: 30_000 });
  if (await guess.isVisible()) {
    await guess.click();
    await expect(guess).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/^You guessed (right!|wrong this time)$/)).toBeVisible({ timeout: 40_000 });
  } else {
    await rock.click();
    await expect(page.locator('.proclamation')).toContainText(/through|Draw/, { timeout: 30_000 });
  }
});

test('plays a turn of Last Card against bots', async ({ page, guest }) => {
  test.setTimeout(120_000);
  expect(guest).toMatch(/^E2E/);
  await page.goto('/last-card');
  await page.getByRole('button', { name: /Play solo/ }).click();
  await expect(page).toHaveURL(/\/last-card\/[A-Z0-9]{4}$/);
  // The guide opens by itself for a new player
  const guide = page.getByRole('dialog', { name: 'How to play' });
  await expect(guide.getByRole('heading', { name: 'Get rid of your cards' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'Deal the cards' }).click();

  // On the own turn the cards that fit can be thrown. If there is none, one is drawn or the cards of a +2 or +4 are taken.
  const hand = page.getByRole('list', { name: 'Your cards' });
  const draw = page.getByRole('button', { name: /^(Draw|Take \d+)$/ });
  await expect(draw).toBeVisible({ timeout: 60_000 });
  const before = await hand.getByRole('button').count();
  const fits = hand.locator('button[aria-disabled="false"]');
  if (await fits.count() > 0) {
    // The corner of a card is never under the one beside it
    await fits.first().click({ position: CORNER });
    const colour = page.getByRole('dialog', { name: 'Choose a colour' }).getByRole('button', { name: 'Green' });
    if (await colour.isVisible()) await colour.click();
  } else await draw.click();
  await expect(hand.getByRole('button')).not.toHaveCount(before);

  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Leave the game' }).click();
  await page.getByRole('button', { name: 'Leave the game' }).click();
  await expect(page).toHaveURL(/\/last-card$/);
});

test('plays the first round of 52 against bots', async ({ page, guest }) => {
  test.setTimeout(120_000);
  expect(guest).toMatch(/^E2E/);
  await page.getByRole('link', { name: /Card Table/ }).click();
  await page.getByRole('link', { name: /^52/ }).click();
  await page.getByRole('button', { name: /Play solo/ }).click();
  await expect(page).toHaveURL(/\/fifty-two\/[A-Z0-9]{4}$/);
  // The guide opens by itself for a new player
  const guide = page.getByRole('dialog', { name: 'How to play' });
  await expect(guide.getByRole('heading', { name: 'First to 52 points' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'Deal the cards' }).click();

  const hand = page.getByRole('list', { name: 'Your cards' }).getByRole('button');
  await expect(page.getByRole('button', { name: 'Keep all' })).toBeVisible({ timeout: 60_000 });
  await expect(hand).toHaveCount(5);
  // A quick look at the hands does not stop the game
  await page.getByRole('button', { name: 'Hands and tricks' }).click();
  await expect(page.getByRole('region', { name: 'Hands and tricks' }).getByText('Full house')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Hands and tricks' })).toBeHidden();
  // The corner of a card is never under the one beside it
  await hand.nth(3).click({ position: CORNER });
  await expect(hand.nth(3)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Change 1' }).click();

  // If there is a hand to tell, it is told. Somebody wins the round, unless nobody has anything.
  const tell = page.getByRole('button', { name: /^Tell: / });
  const result = page.getByText(/ wins? the round$|^Nobody told a hand$/);
  // The result is on the screen only for a moment, so what was seen first is read at once and not looked for again.
  const first = await tell.or(result).first().textContent({ timeout: 40_000 });
  if (first?.startsWith('Tell: ')) {
    await tell.click();
    await expect(result).toBeVisible({ timeout: 40_000 });
  }

  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Leave the game' }).click();
  await page.getByRole('button', { name: 'Leave the game' }).click();
  await expect(page).toHaveURL(/\/fifty-two$/);
});

test('plays a hand of Texas Hold’em against a bot', async ({ page, guest }) => {
  test.setTimeout(150_000);
  expect(guest).toMatch(/^E2E/);
  await page.getByRole('link', { name: /Card Table/ }).click();
  await page.getByRole('link', { name: /^Texas Hold/ }).click();
  await page.getByRole('button', { name: /Play solo/ }).click();
  await expect(page).toHaveURL(/\/holdem\/[A-Z0-9]{4}$/);
  // The guide opens by itself for a new player
  const guide = page.getByRole('dialog', { name: 'How to play' });
  await expect(guide.getByRole('heading', { name: 'Two cards of your own' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  // Two players are enough, and the hand is quicker
  for (let left = 2; left > 0; left--) {
    await page.getByRole('button', { name: /^Remove/ }).first().click();
    await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(left);
  }
  await page.getByRole('button', { name: 'Deal the cards' }).click();

  // Every decision is a check or a call until somebody gets the pot
  const pay = page.getByRole('button', { name: /^(Check|Call|All in)(?! or)/ });
  const next = page.getByText(/^The next hand comes soon$|^The results come next$/);
  await expect(pay.or(next).first()).toBeVisible({ timeout: 60_000 });
  if (await pay.isVisible()) {
    // The hint opens only when it is asked
    const hint = page.getByRole('region', { name: 'Hint from the bowl' });
    await expect(hint).toBeHidden();
    await page.getByRole('button', { name: 'Need a hint? Tap me.' }).click();
    await expect(hint.getByText(/% to win$/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(hint).toBeHidden();
  }
  // The result is on the screen only for a moment. If a slow computer misses it, the next hand is played.
  await expect(async () => {
    if (await pay.isVisible()) await pay.click({ timeout: 10_000 });
    await expect(page.getByText(/ wins? [\d,]+$| share [\d,]+$/)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 90_000 });

  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Leave the game' }).click();
  await page.getByRole('button', { name: 'Leave the game' }).click();
  await expect(page).toHaveURL(/\/holdem$/);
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

test('makes a puppet, which becomes the profile picture', async ({ page, guest }) => {
  test.setTimeout(120_000);
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Make a puppet' }).click();
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Hat', exact: true }).click();
  await page.getByRole('button', { name: 'Crown' }).click();
  await expect(page.getByRole('button', { name: 'Crown' })).toHaveAttribute('aria-pressed', 'true');
  // The small pictures of the hats are drawn one by one
  await expect(page.locator('.puppet-pic canvas').first()).toBeVisible();
  await save.click();

  // The page of the profile shows it, and it has been saved on the server
  await expect(page).toHaveURL(/\/profile/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: guest })).toBeVisible();
  await expect(page.locator('.profile-header .avatar-img')).toHaveCSS('background-image', /^url\("data:image\/jpeg/);
  await page.getByRole('link', { name: 'Edit puppet' }).click();
  await page.getByRole('button', { name: 'Hat', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Crown' })).toHaveAttribute('aria-pressed', 'true');
});
