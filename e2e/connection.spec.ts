import { expect, test, type Page } from '@playwright/test';

test.use({ baseURL: 'http://localhost:4321' });

const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', email: 'me@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp })}.c2ln`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user };
};

/** mode: ok = normal server, hang = never answers, down = no route to it */
async function server(page: Page) {
  const s = { mode: 'ok' as 'ok' | 'hang' | 'down', delay: 0, log: [] as string[] };
  await page.route('https://fake.supabase.test/**', async (route) => {
    if (s.mode === 'hang') return;
    if (s.mode === 'down') return route.abort('internetdisconnected');
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const req = route.request();
    s.log.push(`${req.method()} ${new URL(req.url()).pathname}`);
    if (s.delay) await new Promise((r) => setTimeout(r, s.delay));
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (req.url().includes('/token')) return route.fulfill({ status: 200, headers: cors, json: session() });
    return route.fulfill({ status: req.method() === 'POST' ? 201 : 200, headers: cors, json: [] });
  });
  return s;
}
async function signIn(page: Page) {
  await page.goto('/');
  await page.getByLabel('Email').fill('me@example.com');
  await page.getByLabel('Password', { exact: true }).fill('secret1');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await page.waitForTimeout(500);
}
const expireLogin = (page: Page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('liftlog-auth')!);
    localStorage.setItem('liftlog-auth', JSON.stringify({ ...s, expires_at: 1 }));
  });

test('opens at once even when the login needs renewing and the server never answers', async ({ page }) => {
  const s = await server(page);
  await signIn(page);
  await expireLogin(page);
  s.mode = 'hang';
  const t = Date.now();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  expect(Date.now() - t).toBeLessThan(2500);
  await expect(page.locator('#boot')).toHaveCount(0);
});

test('no connection: still signed in, says so, and recovers by itself', async ({ page, context }) => {
  const s = await server(page);
  await signIn(page);
  await expect(page.locator('.offline-notice')).toHaveCount(0);
  await expireLogin(page);
  s.mode = 'down';
  await page.reload();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await context.setOffline(true);
  const notice = page.locator('.offline-notice');
  await expect(notice).toContainText('No internet');
  await notice.click();
  await expect(page.getByRole('dialog')).toContainText('Workouts, sets and your history all work without it');
  await page.getByRole('button', { name: 'Close' }).last().click();
  s.mode = 'ok';
  await context.setOffline(false);
  await expect(notice).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByLabel('Email')).toHaveCount(0);
});

test('wifi without internet is told apart from no wifi', async ({ page }) => {
  const s = await server(page);
  await signIn(page);
  s.mode = 'down';
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('.offline-notice')).toContainText("Can't reach the server", { timeout: 15_000 });
  s.mode = 'ok';
  await page.locator('.offline-notice').click();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('dialog')).toContainText('Your changes are syncing');
});

test('signing out still leads to the sign-in page, also after reopening', async ({ page }) => {
  await server(page);
  await signIn(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('a login the server refuses leads to the sign-in page', async ({ page }) => {
  const s = await server(page);
  await signIn(page);
  await expireLogin(page);
  await page.route('**/token**', (r) => r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }));
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(s.mode).toBe('ok');
});

test('sign-in page: offline screen, and errors on each field', async ({ page, context }) => {
  await server(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByLabel('Email')).toBeFocused();
  await expect(page.getByText('Enter your email.')).toBeVisible();
  await page.getByLabel('Email').fill('me@');
  await page.getByLabel('Password', { exact: true }).fill('abc');
  await page.getByLabel('Password', { exact: true }).blur();
  await expect(page.getByText('That email looks incomplete')).toBeVisible();
  await expect(page.getByText('at least 6 characters')).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole('heading', { name: 'No internet' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByLabel('Email')).toHaveValue('me@');
});

test('loading screen explains itself when the app cannot load', async ({ page }) => {
  await server(page);
  await page.route('**/assets/index-*.js', (r) => r.abort());
  await page.goto('/');
  await expect(page.locator('#boot')).toContainText("LiftLog couldn't load");
  await page.unroute('**/assets/index-*.js');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('a page that was not downloaded says so instead of going blank', async ({ page }) => {
  await server(page);
  await signIn(page);
  await page.route('**/assets/ProgressScreen-*.js', (r) => r.abort());
  await page.getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByRole('heading', { name: "This page couldn't load" })).toBeVisible();
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
});

test('signing out works while the server is out of reach', async ({ page }) => {
  const s = await server(page);
  await signIn(page);
  s.mode = 'down';
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('says so when the server never answers, and coming back online shows no wrong notice', async ({ page, context }) => {
  const s = await server(page);
  await signIn(page);
  await expireLogin(page);
  s.mode = 'hang';
  await page.reload();
  await expect(page.locator('.offline-notice')).toContainText("Can't reach the server", { timeout: 8000 });

  s.mode = 'ok';
  await page.reload();
  await expect(page.locator('.offline-notice')).toHaveCount(0);
  await page.waitForTimeout(1000);
  await context.setOffline(true);
  await expect(page.locator('.offline-notice')).toContainText('No internet');
  s.delay = 300;
  await context.setOffline(false);
  for (let i = 0; i < 10; i++) {
    expect(await page.locator('.offline-notice').count()).toBe(0);
    await page.waitForTimeout(100);
  }
});

test('sync recovers after its code failed to load once', async ({ page }) => {
  const s = await server(page);
  await signIn(page);
  await page.route('**/assets/dist-*.js', (r) => r.abort());
  await page.reload();
  await expect(page.locator('.offline-notice')).toBeVisible();
  await page.unroute('**/assets/dist-*.js');
  s.log = [];
  await page.locator('.offline-notice').click();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => s.log.length, { timeout: 10_000 }).toBeGreaterThan(0);
});

test('reopening the app cancels a pending rest alert, with a fresh and an expired login', async ({ page }) => {
  await page.addInitScript(() => {
    // an iPhone with notifications turned on
    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    Object.defineProperty(window, 'Notification', { value: Object.assign(class {}, { permission: 'granted' }), configurable: true });
  });
  const s = await server(page);
  await signIn(page);
  const cancels = () => s.log.filter((x) => x === 'DELETE /rest/v1/notification_schedule').length;
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const open = indexedDB.open('liftlog');
        open.onsuccess = () => {
          const tx = open.result.transaction('meta', 'readwrite');
          tx.objectStore('meta').put(true, 'notifyEnabled');
          tx.oncomplete = () => done();
        };
      }),
  );
  s.log = [];
  await page.reload();
  await expect.poll(cancels).toBeGreaterThan(0);
  await expireLogin(page);
  s.log = [];
  await page.reload();
  await expect.poll(cancels).toBeGreaterThan(0);
});
