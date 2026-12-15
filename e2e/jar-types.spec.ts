/**
 * End-to-end checks for jar types: the "New jar" picker with its three kinds
 * (by touch, mouse and keyboard, asking before it replaces unsaved progress),
 * the desert jar's too-humid status, the alpine jar's cool, sealed start,
 * desert, alpine and moss files opening as their own kind, and the desert and
 * alpine jars' frame rates at the top speed. Run on a 390 px phone and on a
 * desktop.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

const APP = new URL('../dist/index.html', import.meta.url).href;

type Debug = {
  jarType(): 'classic' | 'desert' | 'alpine';
  sealed(): boolean;
  unsaved(): boolean;
  pickerOpen(): boolean;
  fingerprint(): string;
  exportText(): string | null;
};

const debug = <T>(page: Page, read: (d: Debug) => T): Promise<T> =>
  page.evaluate(`(${read.toString()})(window.__latimer)`) as Promise<T>;
const jarKind = (page: Page): Promise<string> => debug(page, (d) => d.jarType());
const unsaved = (page: Page): Promise<boolean> => debug(page, (d) => d.unsaved());
const fingerprint = (page: Page): Promise<string> => debug(page, (d) => d.fingerprint());

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${APP}?debug${query ? `&${query}` : ''}`);
  await page.waitForFunction(() => '__latimer' in window);
  await page.waitForTimeout(200);
}

async function openDrawer(page: Page): Promise<void> {
  if ((await page.locator('#drawer-toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('#drawer-toggle').click();
  await expect(page.locator('#drawer')).toBeVisible();
  await page.waitForTimeout(320);
}

/** "New jar" opens the picker: start a jar of this kind, replacing the old one if asked. */
async function startNewJar(page: Page, kind: 'classic' | 'desert' | 'alpine'): Promise<void> {
  await page.locator('#reset-jar').click();
  await expect(page.locator('#jar-picker')).toBeVisible();
  await page.locator(`#jar-type-${kind}`).check();
  await page.locator('#jar-picker-start').click();
  const replace = page.locator('#jar-picker-replace');
  if (await replace.isVisible()) await replace.click();
  await expect(page.locator('#jar-picker')).toBeHidden();
}

async function expectTouchSized(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, 'the control should be on screen').not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
}

async function exportedText(page: Page): Promise<string> {
  const text = await debug(page, (d) => d.exportText());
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

test.describe('the New jar picker', () => {
  test('offers every kind with its name, a line and a drawing, the current kind chosen, and fits the screen', async ({ page }) => {
    await open(page, 'paused');
    await openDrawer(page);
    await page.locator('#reset-jar').click();
    const dialog = page.locator('#jar-picker');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#jar-picker-title')).toHaveText('Start a new jar');
    const options = page.locator('.picker-option');
    await expect(options).toHaveCount(3);
    await expect(options.nth(0).locator('.picker-name')).toHaveText('Classic moss jar');
    await expect(options.nth(1).locator('.picker-name')).toHaveText('Desert jar');
    await expect(options.nth(2).locator('.picker-name')).toHaveText('Alpine jar');
    for (let i = 0; i < 3; i++) {
      await expect(options.nth(i).locator('.picker-description')).not.toBeEmpty();
      await expect(options.nth(i).locator('svg.picker-preview')).toBeVisible();
      await expectTouchSized(options.nth(i)); // the whole row is the tap target
    }
    await expect(page.locator('#jar-type-classic')).toBeChecked();
    await expect(page.locator('#jar-type-classic')).toBeFocused();
    await expectTouchSized(page.locator('#jar-picker-start'));
    await expectTouchSized(page.locator('#jar-picker-cancel'));

    // All of it on screen, with no sideways scrolling.
    const viewport = page.viewportSize()!;
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const results = await new AxeBuilder({ page }).include('#jar-picker').analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

    // Tapping a row chooses it; Cancel leaves the jar as it was.
    const before = await fingerprint(page);
    await options.nth(1).locator('.picker-name').click();
    await expect(page.locator('#jar-type-desert')).toBeChecked();
    await options.nth(2).locator('.picker-name').click();
    await expect(page.locator('#jar-type-alpine')).toBeChecked();
    await page.locator('#jar-picker-cancel').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#reset-jar')).toBeFocused();
    expect(await fingerprint(page)).toBe(before);
    expect(await jarKind(page)).toBe('classic');
  });

  test('works from the keyboard: Enter opens it, arrows choose, Tab reaches Start and Replace, Escape backs out', async ({ page }) => {
    await open(page, 'speed=1h'); // playing, so the jar has progress to lose
    await openDrawer(page);
    await expect.poll(() => unsaved(page)).toBe(true);
    const dialog = page.locator('#jar-picker');

    await page.locator('#reset-jar').focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#jar-type-classic')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#drawer')).toBeVisible(); // Escape closed the picker only
    await expect(page.locator('#reset-jar')).toBeFocused();
    expect(await jarKind(page)).toBe('classic');

    await page.keyboard.press('Enter');
    await expect(page.locator('#jar-type-classic')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#jar-type-desert')).toBeFocused();
    await expect(page.locator('#jar-type-desert')).toBeChecked();
    // On to the alpine jar, the last of the three, and back.
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#jar-type-alpine')).toBeFocused();
    await expect(page.locator('#jar-type-alpine')).toBeChecked();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('#jar-type-desert')).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(page.locator('#jar-picker-cancel')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#jar-picker-start')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#jar-picker-confirm')).toBeVisible();
    await expect(page.locator('#jar-picker-back')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#jar-picker-replace')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    expect(await jarKind(page)).toBe('desert');
    await expect(page.locator('#reset-jar')).toBeFocused();
    await expect(page.locator('#announcer')).toHaveText('A new desert jar has started, open to the room.');
  });

  test('asks before replacing progress that is in no slot or file, and not once it is saved', async ({ page }) => {
    await open(page, 'paused');
    await openDrawer(page);
    expect(await unsaved(page)).toBe(false); // a fresh jar has nothing to lose
    await page.locator('#step-hour').click();
    expect(await unsaved(page)).toBe(true);
    const before = await fingerprint(page);

    await page.locator('#reset-jar').click();
    await page.locator('#jar-type-desert').check();
    await page.locator('#jar-picker-start').click();
    const confirm = page.locator('#jar-picker-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('Replace the jar you have now?');
    await expect(confirm).toContainText('It has changes that aren’t in a save slot or an exported file, so they will be lost.');
    await expect(page.locator('#jar-picker-start')).toBeHidden();
    await expect(page.locator('#jar-type-classic')).toBeDisabled();
    await expectTouchSized(page.locator('#jar-picker-back'));
    await expectTouchSized(page.locator('#jar-picker-replace'));

    // Going back, then cancelling, changes nothing.
    await page.locator('#jar-picker-back').click();
    await expect(confirm).toBeHidden();
    await expect(page.locator('#jar-type-desert')).toBeEnabled();
    await page.locator('#jar-picker-cancel').click();
    await expect(page.locator('#jar-picker')).toBeHidden();
    expect(await fingerprint(page)).toBe(before);
    expect(await jarKind(page)).toBe('classic');

    // Saved to a slot, it goes straight through, and the slot keeps the moss jar.
    await page.locator('#slot-1-save').click();
    await expect(page.locator('#slot-1-meta')).toContainText('Day 1');
    expect(await unsaved(page)).toBe(false);
    await page.locator('#reset-jar').click();
    await page.locator('#jar-type-desert').check();
    await page.locator('#jar-picker-start').click();
    await expect(page.locator('#jar-picker')).toBeHidden();
    expect(await jarKind(page)).toBe('desert');
    await page.locator('#slot-1-load').click();
    await page.locator('#slot-1-confirm').click();
    await expect(page.locator('#save-status')).toContainText('Loaded');
    expect(await jarKind(page)).toBe('classic');
    expect(await fingerprint(page)).toBe(before);
  });
});

test.describe('the desert jar', () => {
  test('starts open in bright light, and says it is too humid once the cork goes in', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await open(page, 'jar=desert&paused');
    expect(await jarKind(page)).toBe('desert');
    expect(await debug(page, (d) => d.sealed())).toBe(false);
    await expect(page.locator('#humid-chip')).toBeHidden();
    await openDrawer(page);
    await expect(page.locator('#seal-switch')).toHaveAttribute('aria-checked', 'true'); // "Unseal jar": on
    await expect(page.locator('#light-bright')).toBeChecked();
    await expect(page.locator('#humid-status')).toBeHidden();

    await page.locator('#seal-switch').click();
    expect(await debug(page, (d) => d.sealed())).toBe(true);
    // The dry crust lets vapour up slowly: a few hours after the cork goes in, the air is too humid.
    for (let i = 0; i < 5; i++) await page.locator('#step-hour').click();
    await expect(page.locator('#humid-status')).toBeVisible();
    await expect(page.locator('#humid-status')).toContainText(/^Too humid for a desert jar: humidity is \d+ %\. Lift the cork to let it dry out\.$/);
    await expect(page.locator('#humid-chip')).toBeVisible();
    await expect(page.locator('#humid-chip')).toHaveText('Too humid');

    // Cork out, and a few hours later the air is dry enough again.
    await page.locator('#seal-switch').click();
    for (let i = 0; i < 3; i++) await page.locator('#step-hour').click();
    await expect(page.locator('#humid-status')).toBeHidden();
    await expect(page.locator('#humid-chip')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('a desert file opened in a moss jar brings back the desert jar, and the reverse; an unknown kind is refused', async ({ page }) => {
    await open(page, 'jar=desert&paused');
    await openDrawer(page);
    await page.locator('#step-hour').click();
    const desertText = await exportedText(page);
    const desertPrint = await fingerprint(page);
    await startNewJar(page, 'classic');
    expect(await jarKind(page)).toBe('classic');
    const mossText = await exportedText(page);
    const mossPrint = await fingerprint(page);

    await importPayload(page, 'dry.jar.json', desertText);
    await expect(page.locator('#save-status')).toContainText('Opened');
    expect(await jarKind(page)).toBe('desert');
    expect(await fingerprint(page)).toBe(desertPrint);

    await importPayload(page, 'mossy.jar.json', mossText);
    await expect(page.locator('#save-status')).toContainText('Opened');
    expect(await jarKind(page)).toBe('classic');
    expect(await fingerprint(page)).toBe(mossPrint);

    const unknown = JSON.parse(desertText) as Record<string, unknown>;
    unknown['jarType'] = 'tropical';
    await importPayload(page, 'tropical.jar.json', JSON.stringify(unknown));
    await expect(page.locator('#save-status')).toHaveText(
      'This jar file is for a kind of jar this version of the app doesn’t have, so it couldn’t be opened.',
    );
    expect(await fingerprint(page)).toBe(mossPrint);
  });
});

test.describe('the alpine jar', () => {
  const readoutNum = (page: Page, label: string): Locator =>
    page.locator('.readout', { has: page.locator('.readout-label', { hasText: new RegExp(`^${label}$`) }) }).locator('.readout-num');

  test('starts sealed by a window, cool and above freezing, with a cushion plant where the moss was', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await open(page, 'jar=alpine&paused');
    expect(await jarKind(page)).toBe('alpine');
    expect(await debug(page, (d) => d.sealed())).toBe(true);
    await openDrawer(page);
    await expect(page.locator('#seal-switch')).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('#light-window')).toBeChecked();
    await expect(readoutNum(page, 'Cushion plant')).toHaveText(/^\d+\.\d\d$/);
    await expect(page.locator('.readout-label', { hasText: /^Moss$/ })).toHaveCount(0);
    // Through a day, the air stays between 6 and 12 °C.
    const temps: number[] = [];
    for (let i = 0; i < 24; i++) {
      temps.push(Number(await readoutNum(page, 'Air').innerText()));
      await page.locator('#step-hour').click();
    }
    expect(Math.min(...temps)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...temps)).toBeLessThanOrEqual(12);
    expect(Math.max(...temps) - Math.min(...temps)).toBeGreaterThan(4);
    await page.locator('#seal-switch').click();
    await expect(page.locator('.control-note', { hasText: /^Open:/ })).toHaveText(/ 9 °C, 70 % RH room air\.$/);
    expect(errors).toEqual([]);
  });

  test('an alpine file opened in a moss jar brings back the alpine jar; the picker starts one', async ({ page }) => {
    await open(page, 'jar=alpine&paused');
    await openDrawer(page);
    await page.locator('#step-hour').click();
    const alpineText = await exportedText(page);
    const alpinePrint = await fingerprint(page);
    await startNewJar(page, 'classic');
    expect(await jarKind(page)).toBe('classic');
    await importPayload(page, 'cold.jar.json', alpineText);
    await expect(page.locator('#save-status')).toContainText('Opened');
    expect(await jarKind(page)).toBe('alpine');
    expect(await fingerprint(page)).toBe(alpinePrint);

    await startNewJar(page, 'alpine');
    expect(await jarKind(page)).toBe('alpine');
    await expect(page.locator('#announcer')).toHaveText('A new alpine jar has started, sealed.');
  });
});

test.describe('performance', () => {
  const fps = (page: Page): Promise<number> =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let frames = 0;
          const t0 = performance.now();
          const tick = (t: number): void => {
            frames++;
            if (t - t0 < 2000) requestAnimationFrame(tick);
            else resolve((frames * 1000) / (t - t0));
          };
          requestAnimationFrame(tick);
        }),
    );

  test('runs the desert and alpine jars at the top speed within 10 % of the moss jar’s frame rate', async ({ page }) => {
    const rates: Record<'classic' | 'desert' | 'alpine', number[]> = { classic: [], desert: [], alpine: [] };
    for (let round = 0; round < 2; round++) {
      for (const kind of ['classic', 'desert', 'alpine'] as const) {
        await open(page, `speed=1mo${kind === 'classic' ? '' : `&jar=${kind}`}`);
        await page.waitForTimeout(800);
        rates[kind].push(await fps(page));
      }
    }
    const classic = Math.max(...rates.classic);
    const desert = Math.max(...rates.desert);
    const alpine = Math.max(...rates.alpine);
    const list = (kind: keyof typeof rates): string => rates[kind].map((r) => r.toFixed(1)).join(', ');
    console.log(`[${test.info().project.name}] fps at 1 mo/s: moss ${list('classic')}; desert ${list('desert')}; alpine ${list('alpine')}`);
    expect(desert).toBeGreaterThanOrEqual(0.9 * classic);
    expect(alpine).toBeGreaterThanOrEqual(0.9 * classic);
    expect(desert).toBeGreaterThanOrEqual(30);
    expect(alpine).toBeGreaterThanOrEqual(30);
  });
});
