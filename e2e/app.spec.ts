import { expect, test as base, type Locator, type Page } from '@playwright/test';

/** Every test also fails on console errors and uncaught exceptions. */
const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await use(page);
    expect(errors).toEqual([]);
  },
});

// Tuesday: the old weekday logic would have offered Pull
const NOW = new Date('2026-12-29T15:00:00-05:00');

async function open(page: Page, at = NOW) {
  await page.clock.install({ time: at });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}
const btn = (p: Page | Locator, name: string | RegExp) => p.getByRole('button', { name });
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const sheet = (page: Page) => page.getByRole('dialog').last();
const tick = async (page: Page, ms = 400) => page.clock.runFor(ms);

async function chooseSplit(page: Page, name: string | RegExp) {
  await btn(page, /Choose a split|Change to a ready-made split/).click();
  await btn(sheet(page), name).click();
  await btn(sheet(page), 'Use this split').click();
  await tick(page);
}
async function newSplit(page: Page, name: string | RegExp = /^PPL \+/) {
  await open(page);
  await btn(page, 'Choose a split').click();
  await btn(sheet(page), name).click();
  await btn(sheet(page), 'Use this split').click();
  await tick(page);
  await tab(page, 'Home').click();
}
/** Start whatever is offered, log one set of a new exercise, finish. */
async function trainNext(page: Page, exercise = 'Thing') {
  await page.locator('.hero .btn--primary').click();
  await btn(page, 'Add exercise to this workout').click();
  await sheet(page).getByLabel('Search exercises').fill(exercise);
  const hit = sheet(page).locator('.list-row').first();
  if (await hit.isVisible()) await hit.click();
  else {
    await btn(sheet(page), /^Create/).click();
    await btn(sheet(page), 'Create and add').click();
  }
  await tick(page);
  await page.getByLabel(/^Set 1 (lb|kg)$/).fill('100');
  await page.getByLabel('Set 1 Reps').fill('8');
  await btn(page, 'Complete set 1').click();
  await finish(page);
}
async function finish(page: Page) {
  await btn(page, 'Finish').first().click();
  const ok = btn(page, 'Finish and save');
  await ok.or(btn(page, 'Done')).first().waitFor();
  if (await ok.isVisible()) await ok.click();
  await tick(page);
  await btn(page, 'Done').click();
  await tick(page);
}
async function withSample(page: Page) {
  await open(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await btn(page, /Load sample data/).click();
  await tick(page, 7000);
}
const hero = (page: Page) => page.locator('.hero__title');

async function drag(page: Page, from: Locator, to: Locator, past = 12) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  const x = a.x + a.width / 2;
  const down = b.y > a.y;
  await page.mouse.move(x, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(x, b.y + b.height / 2 + (down ? past : -past), { steps: 5 });
  await page.mouse.up();
  await tick(page);
}
const readSlots = (page: Page) => page.locator('.sortable .slot-row__main').evaluateAll((els) => els.map((e) => (e.querySelector('.slot-row__name') ?? e).childNodes[0].textContent!.trim()));

test.describe('next workout follows the last one', () => {
  test('PPLRULR goes round in order, whatever the weekday', async ({ page }) => {
    test.setTimeout(60_000);
    await newSplit(page);
    for (const day of ['Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Push']) {
      await expect(hero(page)).toHaveText(day);
      await expect(page.locator('.split-slot.is-next .split-slot__name')).toHaveText(day);
      await trainNext(page);
    }
    await expect(page.locator('.hero__why')).toContainText('You did Push today');
  });

  test('a day trained twice in the split keeps its place', async ({ page }) => {
    test.setTimeout(60_000);
    await newSplit(page, /Legs, twice/);
    for (const day of ['Push', 'Pull', 'Legs', 'Push']) {
      await expect(hero(page)).toHaveText(day);
      await trainNext(page);
    }
    // second Push is slot 5 of 7, so Pull in slot 5 is next, not slot 2
    await expect(page.locator('.split-strip li').nth(4).locator('.is-next')).toHaveCount(1);
  });

  test('training out of order moves the split on from what was done', async ({ page }) => {
    await newSplit(page);
    await page.locator('.list-row', { hasText: 'Legs' }).click();
    await btn(sheet(page), 'Start Legs').click();
    await btn(page, 'Home').click();
    await expect(btn(page, 'Resume Legs')).toBeVisible();
    await btn(page, 'Resume Legs').click();
    await btn(page, 'Home').click();
    await trainNext(page);
    await expect(hero(page)).toHaveText('Upper');
  });

  test('rest day is suggested but never blocks; skipping does not move the split', async ({ page }) => {
    await newSplit(page);
    for (let i = 0; i < 3; i++) await trainNext(page);
    await expect(page.locator('.hero__why')).not.toContainText('rest day');
    await page.clock.setSystemTime(new Date('2026-12-30T10:00:00-05:00'));
    await page.reload();
    await expect(page.locator('.hero__why')).toContainText('You did Legs yesterday. Today is a rest day in your split, and Upper comes after it.');
    await expect(btn(page, 'Start Upper')).toBeEnabled();
    await btn(page, 'Skip today').click();
    await btn(sheet(page), 'Mark as skipped').click();
    await tick(page);
    await expect(page.locator('.hero__links')).toContainText('Skipped today');
    await expect(hero(page)).toHaveText('Upper');
    await btn(page, 'Undo').click();
    await btn(page, 'Log rest day').click();
    await expect(hero(page)).toHaveText('Upper');
  });

  test('a discarded workout does not count', async ({ page }) => {
    await newSplit(page);
    await btn(page, 'Start Push').click();
    await btn(page, 'More').click();
    await btn(sheet(page), 'Discard workout').click();
    await tick(page);
    const hold = btn(page, /Hold to discard/);
    await hold.click();
    await expect(btn(page, 'Keep holding to confirm')).toBeVisible();
    await hold.or(btn(page, 'Keep holding to confirm')).focus();
    await page.keyboard.down('Space');
    await tick(page, 1000);
    await page.keyboard.up('Space');
    await expect(hero(page)).toHaveText('Push');
    await expect(btn(page, 'Start Push')).toBeVisible();
  });

  test('the old weekday schedule turns into a split by itself', async ({ page }) => {
    await withSample(page);
    await tab(page, 'Routine').click();
    await expect.poll(() => readSlots(page)).toEqual(['Push', 'Pull', 'Legs', 'Rest day', 'Upper Body', 'Lower Body', 'Rest day']);
  });
});

test.describe('editing the split', () => {
  test('ready-made split reuses days, keeps the others, and can be undone', async ({ page }) => {
    await withSample(page);
    await tab(page, 'Routine').click();
    await chooseSplit(page, /^Upper Lower/);
    await expect.poll(() => readSlots(page)).toEqual(['Upper Body', 'Lower Body', 'Rest day']);
    await expect(page.locator('.section', { hasText: 'Not in your split' }).locator('.list-row')).toHaveCount(3);
    await expect(page.locator('.slot-row', { hasText: 'Upper Body' })).toContainText('5 exercises');
    await btn(page, 'Undo').click();
    await expect.poll(() => readSlots(page)).toHaveLength(7);
    await chooseSplit(page, /One body part/);
    await expect(page.locator('.slot-row', { hasText: 'Chest' })).toContainText('No exercises yet');
    await btn(page, 'Undo').click();
    await expect(page.getByText('Not in your split')).toHaveCount(0);
  });

  test('drag, add, repeat and remove; survives a restart', async ({ page }) => {
    await newSplit(page, /^Push Pull Legs 3/);
    await tab(page, 'Routine').click();
    const grips = page.locator('.drag-handle');
    await drag(page, grips.nth(0), grips.nth(2));
    await expect.poll(() => readSlots(page)).toEqual(['Pull', 'Legs', 'Push', 'Rest day']);
    await btn(page, 'Rest day').last().click();
    await btn(page, 'Training day').click();
    await sheet(page).locator('.list-row', { hasText: 'Pull' }).click();
    await tick(page);
    await expect.poll(() => readSlots(page)).toEqual(['Pull', 'Legs', 'Push', 'Rest day', 'Rest day', 'Pull']);
    await btn(page, 'Remove this rest day').first().click();
    await page.locator('.drag-handle').last().press('ArrowUp');
    await expect(page.locator('.drag-handle').nth(3)).toBeFocused();
    await expect.poll(() => readSlots(page)).toEqual(['Pull', 'Legs', 'Push', 'Pull', 'Rest day']);
    await tick(page, 1000);
    await page.reload();
    await tab(page, 'Routine').click();
    await expect.poll(() => readSlots(page)).toEqual(['Pull', 'Legs', 'Push', 'Pull', 'Rest day']);
  });

  test('holding a row at the bottom edge scrolls to the end and stops', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await withSample(page);
    await tab(page, 'Routine').click();
    const size = () => page.locator('#scroller').evaluate((e) => [e.scrollHeight, e.scrollTop + e.clientHeight]);
    const [height] = await size();
    const b = (await page.locator('.drag-handle').first().boundingBox())!;
    await page.mouse.move(b.x + 20, b.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + 20, 560, { steps: 5 });
    await tick(page, 4000);
    expect((await size())[1]).toBeLessThanOrEqual(height + 1);
    await page.mouse.up();
    await expect.poll(async () => (await readSlots(page)).slice(-2)).toEqual(['Rest day', 'Push']);
  });

  test('a tall row can be dragged to the very end and the very top', async ({ page }) => {
    await newSplit(page, /^Push Pull Legs 3/);
    await tab(page, 'Routine').click();
    await btn(page, 'Training day').click();
    const long = 'Upper body with a very long name that wraps onto several lines on a phone';
    await sheet(page).getByLabel('New day').fill(long);
    await btn(sheet(page), 'Create training day').click();
    await btn(page, 'Back').click();
    const grips = page.locator('.drag-handle');
    await expect(grips).toHaveCount(5);
    await drag(page, grips.nth(4), grips.nth(0), 30);
    await expect.poll(async () => (await readSlots(page))[0]).toBe(long);
    await drag(page, grips.nth(0), grips.nth(4), 40);
    await expect.poll(async () => (await readSlots(page))[4]).toBe(long);
  });

  test('repeating the day just done keeps the next workout; an archived day returns to its place', async ({ page }) => {
    await newSplit(page, /^Push Pull Legs 3/);
    await trainNext(page);
    await expect(hero(page)).toHaveText('Pull');
    await tab(page, 'Routine').click();
    await btn(page, 'Training day').click();
    await sheet(page).locator('.list-row', { hasText: 'Push' }).click();
    await tick(page);
    await expect(page.locator('.slot-row', { hasText: 'Next' })).toContainText('Pull');
    await btn(page, 'More for Legs').click();
    await btn(sheet(page), 'Archive day').click();
    await tick(page);
    await btn(page, 'Rest day').last().click();
    await btn(page, /Archived/).click();
    await btn(page, 'Restore').click();
    await expect.poll(() => readSlots(page)).toEqual(['Push', 'Pull', 'Legs', 'Rest day', 'Push', 'Rest day']);
    await btn(page, 'More for Pull').click();
    await btn(sheet(page), 'Delete day').click();
    await tick(page);
    await btn(page, 'Hold to delete day').click();
    await expect(btn(page, 'Keep holding to confirm')).toBeVisible();
    await btn(page, 'Keep day').click();
    await expect.poll(() => readSlots(page)).toContain('Pull');
  });

  test('new, copied, archived and restored days', async ({ page }) => {
    await newSplit(page, /^Push Pull Legs 3/);
    await tab(page, 'Routine').click();
    await btn(page, 'Training day').click();
    await sheet(page).getByLabel('New day').fill('Arms');
    await btn(sheet(page), 'Create training day').click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Arms');
    await btn(page, 'Back').click();
    await expect.poll(() => readSlots(page)).toEqual(['Push', 'Pull', 'Legs', 'Rest day', 'Arms']);
    await btn(page, 'More for Push').click();
    await btn(sheet(page), 'Copy as a new day').click();
    await expect.poll(() => readSlots(page)).toEqual(['Push', 'Push (copy)', 'Pull', 'Legs', 'Rest day', 'Arms']);
    await tick(page);
    await btn(page, 'More for Pull').click();
    await btn(sheet(page), 'Archive day').click();
    await expect.poll(() => readSlots(page)).toEqual(['Push', 'Push (copy)', 'Legs', 'Rest day', 'Arms']);
    await tick(page);
    await btn(page, /Archived/).click();
    await btn(page, 'Restore').click();
    await expect.poll(() => readSlots(page)).toEqual(['Push', 'Push (copy)', 'Pull', 'Legs', 'Rest day', 'Arms']);
  });
});

test.describe('during a workout', () => {
  const start = async (page: Page, day = 'Push') => {
    await withSample(page);
    await page.locator('.list-row', { hasText: day }).first().click();
    await btn(sheet(page), `Start ${day}`).click();
    await tick(page);
  };
  const order = (page: Page) => page.locator('.ex-chip__name').allTextContents();

  test('drag exercises into a new order; sets, open exercise and rest carry on', async ({ page }) => {
    await start(page);
    const before = await order(page);
    await btn(page, 'Complete set 1').click();
    await expect(page.locator('.rest-timer')).toBeVisible();
    await btn(page, 'Reorder').click();
    await tick(page);
    const grips = sheet(page).locator('.drag-handle');
    await drag(page, grips.nth(0), grips.nth(2));
    await btn(sheet(page), 'Close').click();
    await tick(page);
    const want = [before[1], before[2], before[0], ...before.slice(3)];
    expect(await order(page)).toEqual(want);
    await expect(page.locator('.logger__name')).toHaveText(before[0]);
    await expect(btn(page, 'Undo set 1')).toBeVisible();
    await expect(page.locator('.rest-timer')).toBeVisible();
    await tick(page, 1000);
    await page.reload();
    await expect(page.locator('.logger__name')).toHaveText(before[0]);
    expect(await order(page)).toEqual(want);
    await btn(page, 'Home').click();
    expect((await page.locator('.resume-bar').boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await tab(page, 'Routine').click();
    await page.locator('.slot-row__main', { hasText: 'Push' }).click();
    await expect(page.getByRole('heading', { name: 'Edit day' })).toBeVisible();
    await expect.poll(() => readSlots(page)).toEqual(before);
  });

  test('lb and kg switch at any time without changing what is stored', async ({ page }) => {
    await start(page);
    const w = (u: string, n = 1) => page.getByLabel(`Set ${n} ${u}`, { exact: true });
    await w('lb').fill('135');
    await btn(page, 'Complete set 1').click();
    const reps = await page.getByLabel('Set 1 Reps').inputValue();
    await btn(page, 'kg').click();
    await expect(w('kg')).toHaveValue('61.23');
    await expect(page.locator('.prev-perf__value')).toContainText('kg');
    await btn(page, 'lb').click();
    await expect(w('lb')).toHaveValue('135');
    // half-typed number, then switch: it was 100 lb and must stay 100 lb
    await w('lb', 2).fill('100');
    await btn(page, 'kg').click();
    await expect(w('kg', 2)).toHaveValue('45.36');
    await w('kg', 3).fill('50');
    await btn(page, 'lb').click();
    await expect(w('lb', 2)).toHaveValue('100');
    await expect(w('lb', 3)).toHaveValue('110.23');
    await expect(page.getByLabel('Set 1 Reps')).toHaveValue(reps);
    // stays for the next exercise and the rest of the app
    await btn(page, 'kg').click();
    await btn(page, /^Next:/).click();
    await expect(w('kg')).toBeVisible();
  });

  test('an exercise with its own unit switches alone', async ({ page }) => {
    await withSample(page);
    await tab(page, 'Routine').click();
    await page.getByRole('link', { name: 'Exercises' }).click();
    await page.getByLabel('Search exercises').fill('benhc pres');
    await page.locator('.list-row', { hasText: 'Barbell Bench Press' }).click();
    await btn(sheet(page), 'kg').click();
    await btn(sheet(page), 'Save').click();
    await tab(page, 'Home').click();
    await page.locator('.list-row', { hasText: 'Push' }).click();
    await btn(sheet(page), 'Start Push').click();
    await expect(page.getByLabel('Set 1 kg')).toBeVisible();
    await expect(page.getByText('This exercise has its own unit')).toBeVisible();
    await btn(page, 'lb').click();
    await btn(page, 'kg').click();
    await btn(page, /^Next:/).click();
    await expect(page.getByLabel('Set 1 lb')).toBeVisible();
  });

  test('no unit switch where there is no weight', async ({ page }) => {
    await start(page, 'Pull');
    await expect(page.locator('.logger__name')).toHaveText('Pull-Up');
    await expect(page.locator('.unit-switch')).toHaveCount(0);
  });

  test('rest timer is right after the phone was locked', async ({ page }) => {
    await start(page);
    await btn(page, 'Complete set 1').click();
    await expect(page.locator('.rest-timer__time')).toHaveText(/^(3:00|2:59)$/);
    await tick(page, 1000);
    await page.clock.fastForward(100_000);
    await expect(page.locator('.rest-timer__time')).toHaveText(/^1:1\d$/);
    await page.clock.fastForward(100_000);
    await expect(page.locator('.rest-timer')).toContainText('Rest is over');
  });

  test('undo, add, remove, apply, skip, pause', async ({ page }) => {
    await start(page);
    await btn(page, 'Complete set 1').click();
    await btn(page, 'Undo set 1').click();
    await expect(btn(page, 'Complete set 1')).toBeVisible();
    await btn(page, 'Add set').click();
    await expect(page.locator('.set-row')).toHaveCount(6);
    await btn(page, 'Set 5 options').click();
    await btn(sheet(page), 'Remove set').click();
    await tick(page);
    await expect(page.locator('.set-row')).toHaveCount(5);
    await page.getByLabel('Set 1 lb').fill('222');
    await btn(page, 'Apply set 1 to remaining').click();
    await expect(page.getByLabel('Set 4 lb')).toHaveValue('222');
    await btn(page, 'Exercise options').click();
    await btn(sheet(page), 'Skip exercise').click();
    await tick(page);
    await btn(page, 'Unskip').click();
    await btn(page, 'More').click();
    await btn(sheet(page), 'Pause workout timer').click();
    await tick(page);
    const t = await page.locator('.workout-head__timer').textContent();
    await tick(page, 60_000);
    expect(await page.locator('.workout-head__timer').textContent()).toBe(t);
    await btn(page, /Tap to resume/).click();
  });

  test('finish, see the summary, edit history, delete by holding', async ({ page }) => {
    await start(page);
    await btn(page, 'Complete set 1').click();
    await btn(page, 'Finish').click();
    await btn(page, 'Finish and save').click();
    await expect(page.getByRole('heading', { name: 'Push done' })).toBeVisible();
    await expect(page.getByText('Next in your split: Pull.')).toBeVisible();
    await btn(page, 'Review workout').click();
    await btn(page, 'Edit').click();
    await page.getByLabel('Set 1 lb').fill('200');
    await btn(page, 'Done editing').click();
    await expect(page.locator('.ro-set').first()).toContainText('200');
    await btn(page, 'Edit').click();
    await btn(page, 'Delete workout').click();
    await tick(page);
    const b = (await btn(page, 'Hold to delete workout').boundingBox())!;
    await page.mouse.move(b.x + 40, b.y + 20);
    await page.mouse.down();
    await tick(page, 1000);
    await page.mouse.up();
    await expect(page.getByText('Workout deleted')).toBeVisible();
  });
});

test.describe('layout', () => {
  test('solid strip covers the top of every page; nothing scrolls sideways at 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await withSample(page);
    const check = async (where: string) => {
      const r = await page.evaluate(() => {
        const band = document.getElementById('top-band')!;
        const cs = getComputedStyle(band);
        const b = band.getBoundingClientRect();
        // the fixed strip must not sit inside anything transformed
        let transformed = false;
        for (let p = band.parentElement; p; p = p.parentElement) if (getComputedStyle(p).transform !== 'none') transformed = true;
        const wide = [...document.querySelectorAll<HTMLElement>('.app-scroll, .screen__scroll, .sheet__body')].filter((e) => e.scrollWidth > e.clientWidth).length;
        const clipped = [...document.querySelectorAll<HTMLElement>('.page *, .workout *')].filter((e) => {
          if (e.closest('.ex-strip, .split-strip, .bottom-nav, svg')) return false;
          const q = e.getBoundingClientRect();
          return q.width > 0 && (q.right > innerWidth + 1 || q.left < -1);
        }).map((e) => e.className);
        const small = [...document.querySelectorAll<HTMLElement>('button, a')].filter((e) => {
          const q = e.getBoundingClientRect();
          return q.width > 0 && !e.closest('.calendar__grid') && (q.height < 43.5 || q.width < 43.5);
        }).map((e) => `${e.className}|${e.textContent}`);
        const nav = document.querySelector('.bottom-nav__inner')?.getBoundingClientRect();
        return { pos: cs.position, top: b.top, h: b.height, w: b.width, bg: cs.backgroundColor, transformed, wide, clipped, small, navBottom: nav?.bottom ?? 0, vh: innerHeight, over: document.documentElement.scrollWidth - innerWidth };
      });
      expect(r, where).toMatchObject({ pos: 'fixed', top: 0, w: 360, bg: 'rgb(33, 33, 33)', transformed: false, wide: 0, clipped: [], small: [], over: 0 });
      expect(r.h).toBeGreaterThan(10);
      expect(r.navBottom).toBeLessThanOrEqual(r.vh);
    };
    await check('home');
    for (const t of ['Routine', 'Progress', 'History']) {
      await tab(page, t).click();
      await tick(page);
      await check(t);
    }
    await page.locator('.log-icon--completed').first().click();
    await tick(page);
    await check('session');
    await btn(page, 'Edit').click();
    await check('session edit');
    await tab(page, 'Progress').click();
    await page.locator('.list-row', { hasText: 'Bench' }).first().click();
    await tick(page);
    await check('exercise');
    await tab(page, 'Routine').click();
    await page.locator('.slot-row__main').first().click();
    await tick(page);
    await check('day');
    await tab(page, 'Home').click();
    await page.getByRole('link', { name: 'Settings' }).click();
    await tick(page);
    await check('settings');
    await tab(page, 'Home').click();
    await page.locator('.hero .btn--primary').click();
    await tick(page);
    await btn(page, 'Complete set 1').click();
    await tick(page);
    await check('workout');
    await btn(page, 'Reorder').click();
    await tick(page);
    await check('reorder');
  });

  test('status bar is not translucent', async ({ page }) => {
    await open(page);
    await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content', 'default');
  });
});
