import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import mongoose from 'mongoose';
import { User } from '../../server/src/models/user.model.js';
import { createJwtService } from '../../server/src/services/jwt.service.js';

const base = 'http://localhost:4418/api';
const password = 'TestTrainingPass123';
let token;

test.beforeAll(async () => {
  await mongoose.connect(process.env.KRIKBUZZ_E2E_MONGO);
  try {
    const admin =
      (await User.findOne({ email: 'phase-eight-admin@example.test' })) ??
      (await User.create({
        name: 'E2E administrator',
        email: 'phase-eight-admin@example.test',
        passwordHash: 'fixture',
        role: 'admin',
      }));
    token = createJwtService({
      secret: process.env.KRIKBUZZ_E2E_JWT,
      expiresIn: '1h',
    }).sign({ id: admin.id, role: 'admin' });
  } finally {
    await mongoose.disconnect();
  }
});

async function simulate(request) {
  const response = await request.post(`${base}/matches/demo/simulate`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { operation: 'delivery' },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).ball;
}

async function credentials(page, email) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
}

test('account flow, predictions, real deliveries, replay, leaderboard, chat and match Q&A', async ({
  page,
  request,
  context,
}) => {
  const email = `phase8-${Date.now()}@example.test`;
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Test fan');
  await credentials(page, email);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/matches\/demo$/);
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('link', { name: 'Log in', exact: true }).first().click();
  await credentials(page, email);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'My profile' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '0-5', exact: true }).click();
  await expect(page.getByText('You predicted 0-5 runs.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: '0-5', exact: true }),
  ).toBeDisabled();
  const first = await simulate(request);
  await expect(page.locator('#commentary li')).toHaveCount(1);
  await expect(page.locator('.team-score').first()).toContainText(
    `${first.score.runs}/${first.score.wickets}`,
  );
  await context.setOffline(true);
  await expect(page.getByText(/You’re offline/)).toBeVisible();
  for (let i = 0; i < 8; i += 1) await simulate(request);
  await context.setOffline(false);
  await expect(page.locator('#commentary li')).toHaveCount(9);
  await expect(
    page.getByRole('table', { name: 'Current match rankings' }),
  ).toContainText('Test fan');
  await page.getByLabel('Message').fill('I will find you and hurt you.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('rejected');
  await expect(page.locator('.chat-list')).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Current run rate?', exact: true })
    .click();
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText(/The current run rate is/)).toBeVisible();
  await page.getByRole('link', { name: 'My profile' }).click();
  await expect(
    page.getByRole('heading', { name: 'Prediction history' }),
  ).toBeVisible();
  await expect(page.getByText(/Over 1 · 0-5 runs/)).toBeVisible();
  await page.goto('/admin');
  await expect(
    page.getByRole('heading', { name: 'Administrator access required' }),
  ).toBeVisible();
});

test('renders actual match pages at all responsive widths with keyboard navigation and themes', async ({
  page,
}, testInfo) => {
  const images = testInfo.outputPath('screenshots');
  await mkdir(images, { recursive: true });
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Matches', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /open match centre/i }),
    ).toBeVisible();
    await page.getByRole('link', { name: /open match centre/i }).click();
    await expect(page.getByRole('heading', { name: /vs/i })).toBeVisible();
    await expect(page.locator('.scoreboard').getByRole('status')).toHaveText(
      'Live',
    );
    await expect(
      page
        .locator('html')
        .evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).resolves.toBe(true);
    if (width < 600) {
      await page.getByRole('button', { name: 'Menu' }).focus();
      await page.keyboard.press('Enter');
      await expect(
        page
          .getByRole('navigation', { name: 'Main' })
          .getByRole('link', { name: 'Matches' }),
      ).toBeVisible();
      await page.keyboard.press('Enter');
    }
    await page.screenshot({ path: `${images}/match-${width}.png` });
  }
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: `${images}/match-dark.png` });
});

test('shows loading and recoverable API errors', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/matches', async (route) => {
    await gate;
    await route.fulfill({
      status: 503,
      headers: { 'Access-Control-Allow-Origin': 'http://localhost:5188' },
      json: { error: { message: 'Match service unavailable' } },
    });
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Loading');
  release();
  await expect(page.getByRole('alert')).toContainText(
    'Match service unavailable',
  );
  await page.unroute('**/api/matches');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(
    page.getByRole('link', { name: /open match centre/i }),
  ).toBeVisible();
  await page.goto('/unknown');
  await expect(
    page.getByRole('heading', { name: 'Page not found' }),
  ).toBeVisible();
});
