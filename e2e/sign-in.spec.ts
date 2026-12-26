import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, E2E_PASSWORD, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Browser tests use the development branch only.');

const cookieName = '__Secure-neon-auth.session_token';

async function signIn(page: Page, who: string, password = E2E_PASSWORD!) {
  await page.goto('/');
  await page.waitForTimeout(2000); // Neon Auth refuses a sixth sign-in within 10 seconds
  await page.getByLabel('Email').fill(`${who}@example.com`);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).tap();
}

const today = (page: Page) => page.getByRole('heading', { name: 'Today' });

// One sign-in, shared by the tests that are not about signing in. It is a secret, so it stays out of the repo.
let folder: string;
const savedSignIn = () => join(folder, 'member.json');

test.beforeAll(async ({ browser }) => {
  folder = mkdtempSync(join(tmpdir(), 'cse-e2e-'));
  const page = await browser.newPage();
  await signIn(page, 'member');
  await expect(today(page)).toBeVisible();
  await page.context().storageState({ path: savedSignIn() });
  await page.close();
});
test.afterAll(() => rmSync(folder, { recursive: true, force: true }));

async function openSignedIn(page: Page) {
  await page.context().addCookies(JSON.parse(readFileSync(savedSignIn(), 'utf8')).cookies);
  await page.goto('/');
  await expect(today(page)).toBeVisible();
}

test('signs in by keyboard, survives a refresh, and signs out', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.type('member@example.com');
  await page.keyboard.press('Tab');
  await page.keyboard.type(E2E_PASSWORD!);
  await page.keyboard.press('Enter');
  await expect(today(page)).toBeVisible();
  await expect(page.getByText('Sunday, March 14, 2027')).toBeVisible();

  await page.reload();
  await expect(today(page)).toBeVisible();

  const settings = page.getByRole('link', { name: 'Settings' });
  // The plan, practice, topics, notebook, what the modules add, perhaps one more, settings.
  for (let i = 0; i < 12 && !(await settings.evaluate((a) => a === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(settings).toBeFocused();
  await page.keyboard.press('Enter');
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await expect(signOut).toBeVisible();
  // The minutes, the appearance, what the modules add, sign out.
  for (let i = 0; i < 6 && !(await signOut.evaluate((b) => b === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await expect(signOut).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('the browser holds one first-party cookie and no readable secret', async ({ page, context }) => {
  const bodies: string[] = [];
  page.on('response', async (r) => {
    if (r.url().includes('/api/')) bodies.push(await r.text().catch(() => ''));
  });
  await signIn(page, 'member');
  await expect(today(page)).toBeVisible();

  const cookies = await context.cookies();
  expect(cookies).toHaveLength(1);
  expect(cookies[0]).toMatchObject({
    name: cookieName, domain: new URL(page.url()).hostname, httpOnly: true, secure: true, sameSite: 'Lax',
  });
  const secret = decodeURIComponent(cookies[0]!.value).split('.')[0]!;
  expect(bodies.join()).not.toContain(secret);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
});

test('coming back days later extends the sign-in', async ({ page, context, browser }) => {
  await signIn(page, 'second');
  await expect(today(page)).toBeVisible();
  const before = (await context.cookies())[0]!;
  const token = decodeURIComponent(before.value).split('.')[0]!;
  const saved = await context.storageState();
  await context.close();

  // Make this sign-in two days older than it is.
  const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });
  await owner.connect();
  const aged = await owner.query(
    `update neon_auth.session set "expiresAt" = "expiresAt" - interval '2 days',
       "updatedAt" = "updatedAt" - interval '2 days', "createdAt" = "createdAt" - interval '2 days'
      where token = $1`,
    [token],
  );
  expect(aged.rowCount).toBe(1);

  const later = await browser.newContext({ storageState: saved });
  const again = await later.newPage();
  await again.goto('/');
  await expect(today(again)).toBeVisible();
  const { rows } = await owner.query(
    `select extract(epoch from "expiresAt" - now()) / 86400 as days from neon_auth.session where token = $1`,
    [token],
  );
  await owner.end();
  expect(Number(rows[0].days)).toBeGreaterThan(6.9);
  expect((await later.cookies())[0]!.expires).toBeGreaterThan(before.expires);
  await later.close();
});

test('someone who is not a member is refused', async ({ page }) => {
  await signIn(page, 'stranger');
  await expect(page.getByRole('heading', { name: 'invitation only' })).toBeVisible();
  const reply = await page.evaluate(async () => {
    const { token } = await (await fetch('/api/auth/get-session')).json();
    const r = await fetch('/api/me', { headers: { authorization: `Bearer ${token}` } });
    return { status: r.status, body: await r.json() };
  });
  expect(reply).toEqual({ status: 403, body: { error: 'not_member', requestId: expect.any(String) } });
});

test('a wrong password says so in words, and the form still works', async ({ page }) => {
  await signIn(page, 'member', 'not-the-password');
  await expect(page.getByRole('alert')).toHaveText('That email and password do not match. Try again.');
  await page.getByLabel('Password').fill(E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await expect(today(page)).toBeVisible();
});

test('a server that fails offers another try and shows the request id', async ({ page }) => {
  await openSignedIn(page);
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 503, json: { error: 'unavailable', requestId: 'abc-123' } }),
  );
  await page.reload();
  await expect(page.getByText('abc-123')).toBeVisible();
  await page.unroute('**/api/me');
  await page.getByRole('button', { name: 'Try again' }).tap();
  await expect(today(page)).toBeVisible();
});

test('sign-in tells a server failure, with its request id, from a lost connection', async ({ page }) => {
  const address = '**/api/auth/sign-in/email';
  const requestId = '3f2b8c1e-5d47-4a90-9e6b-7c1d2f3a4b5c';
  await page.route(address, (route) => route.fulfill({ status: 503, json: { error: 'unavailable', requestId } }));
  await signIn(page, 'member');
  await expect(page.getByText(requestId)).toBeVisible();
  await expect(page.getByRole('alert')).not.toContainText('connection');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `test-results/sign-in-failed-${colorScheme}.png` });
  }

  // A code that sign-in does not expect is the app's fault too, so it shows its id.
  await page.unroute(address);
  await page.route(address, (route) => route.fulfill({ status: 404, json: { error: 'not_found', requestId: 'other-id' } }));
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await expect(page.getByText('other-id')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Something went wrong in the app');

  // An answer that is not from the API, such as the host's own error page, has no id.
  await page.unroute(address);
  await page.route(address, (route) => route.fulfill({ status: 502, body: '<h1>Bad gateway</h1>' }));
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await expect(page.getByText('send this code')).toBeHidden();
  await expect(page.getByRole('alert')).toContainText('Something went wrong in the app');

  await page.unroute(address);
  await page.route(address, (route) => route.abort());
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await expect(page.getByRole('alert')).toContainText('Check your connection');

  await page.unroute(address);
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await expect(today(page)).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`fits a 375px screen in ${colorScheme}, with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await page.goto('/');
    await expect(page.getByLabel('Email')).toBeVisible();
    expect(await fits()).toBe(true);
    const button = page.getByRole('button', { name: 'Sign in' });
    expect(await button.evaluate((b) => getComputedStyle(b).transitionDuration)).toBe('0s');
    await page.screenshot({ path: `test-results/sign-in-${colorScheme}.png` });
    await openSignedIn(page);
    expect(await fits()).toBe(true);
    await page.screenshot({ path: `test-results/today-${colorScheme}.png` });
  });
}
