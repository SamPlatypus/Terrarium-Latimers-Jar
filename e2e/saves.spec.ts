/**
 * End-to-end checks for saving: export and import, the three save slots and
 * their confirmations, the autosave across a reload and every 30 seconds, a
 * corrupt autosave, files that must be refused, and all of it offline from
 * file://. Run on a 390 px phone and on a desktop.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

const APP = new URL('../dist/index.html', import.meta.url).href;
const AUTOSAVE_KEY = 'latimers-jar:autosave';
const BACKUP_KEY = 'latimers-jar:autosave-unreadable';

type Debug = {
  state(): { simTimeMinutes: number; standingWaterMm: number; soilWaterMm: number };
  playing(): boolean;
  jarName(): string;
  fingerprint(): string;
  exportText(): string | null;
};

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${APP}?debug${query ? `&${query}` : ''}`);
  await page.waitForFunction(() => '__latimer' in window);
  await page.waitForTimeout(200);
}

const fingerprint = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.fingerprint());
const playing = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.playing());
const simTime = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.state().simTimeMinutes);

async function openDrawer(page: Page): Promise<void> {
  if ((await page.locator('#drawer-toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('#drawer-toggle').click();
  await expect(page.locator('#drawer')).toBeVisible();
  await page.waitForTimeout(320);
}

/** "New jar" opens the picker: start a jar of this kind, replacing the old one if asked. */
async function startNewJar(page: Page, kind: 'classic' | 'desert' = 'classic'): Promise<void> {
  await page.locator('#reset-jar').click();
  await expect(page.locator('#jar-picker')).toBeVisible();
  await page.locator(`#jar-type-${kind}`).check();
  await page.locator('#jar-picker-start').click();
  const replace = page.locator('#jar-picker-replace');
  if (await replace.isVisible()) await replace.click();
  await expect(page.locator('#jar-picker')).toBeHidden();
}

async function rename(page: Page, name: string): Promise<void> {
  const field = page.locator('#jar-name');
  await field.fill(name);
  await field.press('Enter');
}

/** Change the jar so a load or import has something to undo: water in, a few hours on. */
async function disturb(page: Page, hours = 3): Promise<void> {
  await page.locator('#pour-water').click();
  for (let i = 0; i < hours; i++) await page.locator('#step-hour').click();
}

async function expectTouchSized(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'the control should be on screen').not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
}

/** What Export writes for the jar now, to tamper with. */
async function exportedText(page: Page): Promise<string> {
  const text = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.exportText());
  expect(text).not.toBeNull();
  return text!;
}

/** Choose a file with this name and content in the import picker. */
async function importPayload(page: Page, name: string, text: string): Promise<void> {
  await page.evaluate(
    ([fileName, content]) => {
      const input = document.getElementById('import-file') as HTMLInputElement;
      const files = new DataTransfer();
      files.items.add(new File([content!], fileName!, { type: 'application/json' }));
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
    [name, text],
  );
}

test.describe('saves', () => {
  test('export then import brings the jar back in the UI', async ({ page }) => {
    await open(page, 'paused');
    await openDrawer(page);
    await rename(page, 'Kitchen jar');
    await disturb(page);
    const saved = await fingerprint(page);
    // Three hours on from 07:00 on day 1.
    await expect(page.locator('.clock-time')).toHaveText('10:00');

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export-jar').click()]);
    expect(download.suggestedFilename()).toBe('kitchen-jar.jar.json');
    await expect(page.locator('#save-status')).toHaveText('Exported “Kitchen jar” as kitchen-jar.jar.json.');
    const file = await download.path();

    // Start again, under another name.
    await startNewJar(page);
    await rename(page, 'Something else');
    expect(await fingerprint(page)).not.toBe(saved);

    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#import-jar').click()]);
    await chooser.setFiles(file);
    await expect(page.locator('#save-status')).toHaveText('Opened “Kitchen jar”. It’s paused: press play to carry on.');
    expect(await fingerprint(page)).toBe(saved);
    await expect(page.locator('#jar-name')).toHaveValue('Kitchen jar');
    await expect(page.locator('.clock-day')).toHaveText('Day 1');
    await expect(page.locator('.clock-time')).toHaveText('10:00');
    expect(await playing(page)).toBe(false);
  });

  test('slots save, load and delete, asking first', async ({ page }) => {
    await open(page, 'paused');
    await openDrawer(page);
    await expect(page.locator('#slot-1-name')).toHaveText('Slot 1');
    await expect(page.locator('#slot-1-meta')).toHaveText('Empty');
    await expect(page.locator('#slot-1-load')).toBeDisabled();
    await expect(page.locator('#slot-1-delete')).toBeDisabled();

    // An empty slot saves at once.
    await rename(page, 'Alpha');
    const alpha = await fingerprint(page);
    await page.locator('#slot-1-save').click();
    await expect(page.locator('#save-status')).toHaveText('Saved “Alpha” to slot 1.');
    await expect(page.locator('#slot-1-name')).toHaveText('Alpha');
    await expect(page.locator('#slot-1-meta')).toContainText('Day 1 · saved');
    await expect(page.locator('#slot-1-meta time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);

    // An occupied one asks first; Cancel keeps it.
    await disturb(page);
    await rename(page, 'Beta');
    const beta = await fingerprint(page);
    await page.locator('#slot-1-save').click();
    await expect(page.locator('#slot-1-question')).toHaveText('Replace “Alpha” in slot 1 with this jar?');
    await expect(page.locator('#slot-1-cancel')).toBeFocused();
    for (const id of ['#jar-name', '#slot-1-cancel', '#slot-1-confirm', '#slot-2-save', '#slot-2-load', '#slot-2-delete', '#export-jar', '#import-jar']) {
      await expectTouchSized(page.locator(id));
    }
    await page.locator('#slot-1-cancel').click();
    await expect(page.locator('#slot-1-question')).toBeHidden();
    await expect(page.locator('#slot-1-save')).toBeFocused();
    await expect(page.locator('#slot-1-name')).toHaveText('Alpha');

    // Escape answers no as well, without closing the drawer.
    await page.locator('#slot-1-save').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#slot-1-question')).toBeHidden();
    await expect(page.locator('#drawer')).toBeVisible();

    // Saving Beta into slot 2, then loading Alpha back over it while running.
    await page.locator('#slot-2-save').click();
    await expect(page.locator('#slot-2-name')).toHaveText('Beta');
    await page.locator('#play-toggle').click();
    expect(await playing(page)).toBe(true);
    await page.locator('#slot-1-load').click();
    await expect(page.locator('#slot-1-question')).toHaveText('Load “Alpha”? It will replace the jar you have now.');
    await page.locator('#slot-1-confirm').click();
    await expect(page.locator('#save-status')).toHaveText('Loaded “Alpha” from slot 1. It’s paused: press play to carry on.');
    expect(await playing(page)).toBe(false);
    expect(await fingerprint(page)).toBe(alpha);
    await expect(page.locator('#jar-name')).toHaveValue('Alpha');

    // Load Beta from slot 2, then let it replace Alpha in slot 1.
    await page.locator('#slot-2-load').click();
    await page.locator('#slot-2-confirm').click();
    expect(await fingerprint(page)).toBe(beta);
    expect(await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.jarName())).toBe('Beta');
    await page.locator('#slot-1-save').click();
    await page.locator('#slot-1-confirm').click();
    await expect(page.locator('#slot-1-name')).toHaveText('Beta');

    // Deleting asks too.
    await page.locator('#slot-2-delete').click();
    await expect(page.locator('#slot-2-question')).toHaveText('Delete “Beta” from slot 2? This can’t be undone.');
    await page.locator('#slot-2-cancel').click();
    await expect(page.locator('#slot-2-name')).toHaveText('Beta');
    await page.locator('#slot-2-delete').click();
    await page.locator('#slot-2-confirm').click();
    await expect(page.locator('#save-status')).toHaveText('Slot 2 is empty now.');
    await expect(page.locator('#slot-2-meta')).toHaveText('Empty');
    await expect(page.locator('#slot-2-save')).toBeFocused();

    // Nothing spills sideways at this width.
    const overflow = await page.evaluate(() => {
      const body = document.querySelector('.drawer-body')!;
      return [document.documentElement.scrollWidth - document.documentElement.clientWidth, body.scrollWidth - body.clientWidth];
    });
    expect(overflow).toEqual([0, 0]);
  });

  test('slots keep a jar across a reload, and the names stay text', async ({ page }) => {
    page.on('dialog', () => {
      throw new Error('a jar name ran as markup');
    });
    await open(page, 'paused');
    await openDrawer(page);
    await rename(page, '<img src=x onerror=alert(1)> jar');
    await page.locator('#slot-3-save').click();
    await page.reload();
    await page.waitForFunction(() => '__latimer' in window);
    await openDrawer(page);
    await expect(page.locator('#slot-3-name')).toHaveText('<img src=x onerror=alert(1)> jar');
    expect(await page.locator('#saves img').count()).toBe(0);
  });

  test('the autosave survives a reload', async ({ page }) => {
    await open(page, 'paused');
    await openDrawer(page);
    await rename(page, 'Reload jar');
    await disturb(page, 2);
    const before = await fingerprint(page);
    // Leaving the page (pagehide) writes the autosave.
    await page.reload();
    await page.waitForFunction(() => '__latimer' in window);
    expect(await fingerprint(page)).toBe(before);
    expect(await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.jarName())).toBe('Reload jar');
    await openDrawer(page);
    await expect(page.locator('#jar-name')).toHaveValue('Reload jar');
    await expect(page.locator('#autosave-note')).toHaveText(
      'Your jar is saved in this browser every 30 seconds while it runs, and whenever you leave.',
    );
  });

  test('the autosave is written every 30 seconds while the jar runs', async ({ page }) => {
    const t0 = new Date('2026-12-06T10:00:00Z').getTime();
    await page.clock.install({ time: t0 });
    await page.goto(`${APP}?debug&speed=1d`);
    expect(await page.evaluate(() => '__latimer' in window)).toBe(true);
    // Stop the clock a few seconds after launch. From here time only jumps: each jump runs the
    // next animation frame (the jar moves on) and then any timer that fell due, once.
    await page.clock.pauseAt(t0 + 5_000);
    expect(await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY)).toBeNull();
    await page.clock.fastForward(20_000);
    expect(await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY)).toBeNull();
    await page.clock.fastForward(10_000);
    const first = await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY);
    expect(first).not.toBeNull();
    expect(JSON.parse(first!).format).toBe('latimers-jar');
    await page.clock.fastForward(30_000);
    const second = await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY);
    expect(JSON.parse(second!).state.simTimeMinutes).toBeGreaterThan(JSON.parse(first!).state.simTimeMinutes);
  });

  test('a corrupt autosave is kept aside, with a notice and a fresh jar', async ({ page }) => {
    const corrupt = '{"format":"latimers-jar","schemaVersion":1,"name":"oops","state":{"pools":{"co2Ppm":-5}}}';
    const warnings: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'warning') warnings.push(message.text());
    });
    // Planted from a running page, where a jar standing still writes no autosave over it, so the
    // next launch finds it. (Not from an init script: in these runs, a file:// page whose init
    // script touched storage sometimes lost everything it stored once it was left.)
    await open(page, 'paused');
    await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [AUTOSAVE_KEY, corrupt]);
    await page.reload();
    await page.waitForFunction(() => '__latimer' in window);
    const notice = page.locator('#save-notice');
    await expect(notice).toBeVisible();
    await expect(notice.locator('.save-notice-text')).toHaveText(
      'Your saved jar looked damaged, so a fresh jar has started. The old save was kept in this browser, just in case.',
    );
    await expect(notice).toHaveAttribute('role', 'alert');
    expect(await simTime(page)).toBe(7 * 60); // a fresh jar starts at 07:00 on day 1
    expect(await page.evaluate((key) => localStorage.getItem(key), BACKUP_KEY)).toBe(corrupt);
    expect(await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY)).toBeNull();
    expect(warnings.some((text) => text.includes('[saves] the autosave could not be opened'))).toBe(true);
    // The friendly text never carries the technical detail.
    await expect(notice).not.toContainText('co2Ppm');

    await expectTouchSized(page.locator('#save-notice-dismiss'));
    await page.locator('#save-notice-dismiss').click();
    await expect(notice).toHaveCount(0);

    // Once only: the next launch is an ordinary one.
    await page.reload();
    await page.waitForFunction(() => '__latimer' in window);
    await expect(page.locator('#save-notice')).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), BACKUP_KEY)).toBe(corrupt);
  });

  test('an invalid file gets a friendly message and the jar is left exactly as it was', async ({ page }) => {
    await open(page, 'paused');
    await openDrawer(page);
    await rename(page, 'Precious');
    await disturb(page, 1);
    const good = await exportedText(page);
    const before = await fingerprint(page);

    const tampered = JSON.parse(good) as { state: { pools: { o2Ppm: number } }; schemaVersion: number };
    tampered.state.pools.o2Ppm = -1;
    const newer = JSON.parse(good) as { schemaVersion: number };
    newer.schemaVersion += 1; // one past this version's
    const cases: Array<[string, string, string]> = [
      ['notes.jar.json', 'Dear diary, today the moss grew.', 'This jar file looks damaged and couldn’t be opened.'],
      ['tampered.jar.json', JSON.stringify(tampered), 'This jar file looks damaged and couldn’t be opened.'],
      ['future.jar.json', JSON.stringify(newer), 'This jar was made by a newer version of the app. Update the app to open it.'],
      ['photo.json', JSON.stringify({ format: 'photo-album', schemaVersion: 1 }), 'This file isn’t a Latimer’s Jar save.'],
      ['huge.jar.json', ' '.repeat(1024 * 1024 + 1), 'This file is too big to be a jar file.'],
    ];
    for (const [name, text, message] of cases) {
      await importPayload(page, name, text);
      await expect(page.locator('#save-status')).toHaveText(message);
      await expect(page.locator('#save-status')).toHaveAttribute('data-tone', 'problem');
      expect(await fingerprint(page)).toBe(before);
    }
    await expect(page.locator('#jar-name')).toHaveValue('Precious');
  });

  test('a refused file never stops a running jar', async ({ page }) => {
    await open(page, 'speed=1h');
    await openDrawer(page);
    await rename(page, 'Running');
    const started = await simTime(page);
    await importPayload(page, 'broken.jar.json', '{"format":"latimers-jar"');
    await expect(page.locator('#save-status')).toHaveText('This jar file looks damaged and couldn’t be opened.');
    expect(await playing(page)).toBe(true);
    await page.waitForTimeout(400);
    expect(await simTime(page)).toBeGreaterThan(started);
    await expect(page.locator('#jar-name')).toHaveValue('Running');
  });

  test('everything works offline, from file://', async ({ page, context }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await context.route(/^https?:/, (route) => route.abort());
    await context.setOffline(true);
    await open(page, 'paused');
    expect(page.url().startsWith('file://')).toBe(true);
    await openDrawer(page);
    await rename(page, 'Offline jar');
    await page.locator('#slot-1-save').click();
    await expect(page.locator('#slot-1-name')).toHaveText('Offline jar');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export-jar').click()]);
    expect(download.suggestedFilename()).toBe('offline-jar.jar.json');
    const text = await exportedText(page);
    await startNewJar(page);
    await importPayload(page, 'offline-jar.jar.json', text);
    await expect(page.locator('#save-status')).toHaveText('Opened “Offline jar”. It’s paused: press play to carry on.');
    await page.reload();
    await page.waitForFunction(() => '__latimer' in window);
    expect(await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.jarName())).toBe('Offline jar');
    expect(requests.filter((url) => !/^(file|data|blob):/.test(url))).toEqual([]);
  });

  test('a shared jar in the address leaves the saved one alone', async ({ page }) => {
    await open(page, 'paused');
    await openDrawer(page);
    await rename(page, 'Mine');
    await disturb(page, 1);
    const mine = await fingerprint(page);
    await page.goto(`${APP}?debug&paused&at=20000`);
    await page.waitForFunction(() => '__latimer' in window);
    expect(await simTime(page)).toBe(20_000);
    await openDrawer(page);
    await expect(page.locator('#autosave-note')).toHaveText(
      'Autosave is off for this shared jar, so the jar saved in this browser stays as it was.',
    );
    await page.locator('#step-hour').click();
    await page.goto(`${APP}?debug&paused`);
    await page.waitForFunction(() => '__latimer' in window);
    expect(await fingerprint(page)).toBe(mine);
  });
});
