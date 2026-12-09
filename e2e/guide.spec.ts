/**
 * End-to-end checks for the field guide: the Guide toggle beside the loupe,
 * cards for whatever a tap lands on (with the animals left alone), "Right now"
 * kept up to date, every way a card closes, the bottom sheet and the side
 * panel, the Guide index from the keyboard, an axe check with a card open, and
 * all of it offline from file://. Run on a 390 px phone and on a desktop.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const APP = new URL('../dist/index.html', import.meta.url).href;
/** A jar saved by version 0.4.0, before the guide existed. */
const FIXTURE = decodeURIComponent(new URL('../tests/fixtures/phase-4a.jar.json', import.meta.url).pathname);

interface Point {
  x: number;
  y: number;
}

type Debug = {
  state(): { simTimeMinutes: number };
  world(): {
    isopods: Array<{ id: number; mode: string; curl: number }>;
    springtails: Array<{ id: number; hop: object | null }>;
  };
  exportText(): string | null;
  renderer: {
    layout: {
      width: number;
      height: number;
      centerX: number;
      innerLeft: number;
      innerTop: number;
      surfaceY: number;
      wall: number;
    };
  };
  guide(): { active: boolean; open: string | null; pan: { dx: number; dy: number } };
  guideHit(x: number, y: number): string[];
  guideMarks(): Array<{ key: string; x: number; y: number; drowned: boolean }>;
};

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${APP}?debug${query ? `&${query}` : ''}`);
  await page.waitForFunction(() => '__latimer' in window);
  await page.waitForTimeout(300);
}

/** Tap with a finger on touch projects, click with a mouse elsewhere. */
async function tap(page: Page, p: Point): Promise<void> {
  if (test.info().project.use.hasTouch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

const guideState = (page: Page): Promise<ReturnType<Debug['guide']>> =>
  page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.guide());

const world = (page: Page): Promise<ReturnType<Debug['world']>> =>
  page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world());

const simTime = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.state().simTimeMinutes);

/** What a guide tap at this page point would land on, most important first. */
const hitAt = (page: Page, p: Point): Promise<string[]> =>
  page.evaluate(([x, y]) => {
    const box = document.getElementById('jar')!.getBoundingClientRect();
    return (window as unknown as { __latimer: Debug }).__latimer.guideHit(x! - box.left, y! - box.top);
  }, [p.x, p.y]);

/** Where an animal is drawn now, in page px (the canvas may have slid aside for a card). */
const animalAt = (page: Page, key: string): Promise<Point> =>
  page.evaluate((want) => {
    const box = document.getElementById('jar')!.getBoundingClientRect();
    const mark = (window as unknown as { __latimer: Debug }).__latimer.guideMarks().find((m) => m.key === want)!;
    return { x: mark.x + box.left, y: mark.y + box.top };
  }, key);

/** A springtail whose drawn body a tap would land on before anything else. */
const loneSpringtail = (page: Page): Promise<{ key: string; at: Point }> =>
  page.evaluate(() => {
    const debug = (window as unknown as { __latimer: Debug }).__latimer;
    const box = document.getElementById('jar')!.getBoundingClientRect();
    const mark = debug.guideMarks().find((m) => m.key.startsWith('springtail:') && debug.guideHit(m.x, m.y)[0] === m.key)!;
    return { key: mark.key, at: { x: mark.x + box.left, y: mark.y + box.top } };
  });

/**
 * The whole page pixel inside the jar where a guide tap lands first on
 * something whose key starts with `first` (and, if given, also lists something
 * whose key starts with `also`), with the most room to spare either way. Whole
 * pixels, because a touch reports its position only to float32 precision.
 */
const pointOn = (page: Page, first: string, also?: string): Promise<Point | null> =>
  page.evaluate(
    ([want, under]) => {
      const debug = (window as unknown as { __latimer: Debug }).__latimer;
      const L = debug.renderer.layout;
      const box = document.getElementById('jar')!.getBoundingClientRect();
      const fits = (x: number, y: number): boolean => {
        const hit = debug.guideHit(x - box.left, y - box.top);
        return hit[0]?.startsWith(want!) === true && (!under || hit.some((key) => key.startsWith(under)));
      };
      let best = { x: 0, y: 0, room: -1 };
      for (let y = Math.ceil(box.top + L.innerTop); y < box.top + L.height; y++) {
        for (let x = Math.ceil(box.left + L.innerLeft); x < box.left + 2 * L.centerX - L.innerLeft; x++) {
          if (!fits(x, y)) continue;
          let room = 0;
          while (room < 12) {
            const d = room + 1;
            if (!(fits(x - d, y) && fits(x + d, y) && fits(x, y - d) && fits(x, y + d))) break;
            room = d;
          }
          if (room > best.room) best = { x, y, room };
        }
      }
      return best.room >= 0 ? { x: best.x, y: best.y } : null;
    },
    [first, also ?? ''],
  );

/**
 * A whole page pixel straight above an animal where a tap opens a part of the
 * jar, not an animal, and still offers this one under "Also here": the middle
 * of that stretch.
 */
const justAbove = (page: Page, key: string): Promise<Point | null> =>
  page.evaluate((want) => {
    const debug = (window as unknown as { __latimer: Debug }).__latimer;
    const box = document.getElementById('jar')!.getBoundingClientRect();
    const mark = debug.guideMarks().find((m) => m.key === want)!;
    const x = Math.round(box.left + mark.x);
    const run: number[] = [];
    for (let y = Math.round(box.top + mark.y); y > box.top + mark.y - 40; y--) {
      const hit = debug.guideHit(x - box.left, y - box.top);
      if (hit[0] !== undefined && !hit[0].includes(':') && hit.includes(want)) run.push(y);
    }
    return run.length > 0 ? { x, y: run[Math.floor(run.length / 2)]! } : null;
  }, key);

/** An "Also here" button by its whole label (so "Springtail 1" is not "Springtail 12"). */
const chip = (page: Page, label: string) => page.locator('.guide-chip').filter({ hasText: new RegExp(`^${label}$`) });

/** The middle of the headspace, in page px. */
const headspace = (page: Page): Promise<Point> =>
  page.evaluate(() => {
    const L = (window as unknown as { __latimer: Debug }).__latimer.renderer.layout;
    const box = document.getElementById('jar')!.getBoundingClientRect();
    return { x: L.centerX + box.left, y: (L.innerTop + L.surfaceY) / 2 + box.top };
  });

/** A point on the backdrop just left of the glass, level with the headspace. */
const outside = (page: Page): Promise<Point> =>
  page.evaluate(() => {
    const L = (window as unknown as { __latimer: Debug }).__latimer.renderer.layout;
    const box = document.getElementById('jar')!.getBoundingClientRect();
    return { x: L.innerLeft - L.wall - 24 + box.left, y: (L.innerTop + L.surfaceY) / 2 + box.top };
  });

/** Open the Air card from a tap in the headspace. */
async function openAir(page: Page): Promise<void> {
  const air = await headspace(page);
  expect(await hitAt(page, air)).toEqual(['air']);
  await tap(page, air);
  await expect(page.locator('#guide-title')).toHaveText('Air');
}

/** Let the jar finish sliding clear of a card that has just opened. */
const settle = (page: Page): Promise<void> => page.waitForTimeout(350);

async function openDrawer(page: Page): Promise<void> {
  await page.locator('#drawer-toggle').click();
  await expect(page.locator('#drawer')).toBeVisible();
  await page.waitForTimeout(320);
}

async function closeDrawer(page: Page): Promise<void> {
  await page.locator('#drawer-close').click();
  await expect(page.locator('#drawer')).toBeHidden();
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

/** The canvas's own size, which a card must never change. */
const canvasSize = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const canvas = document.getElementById('jar') as HTMLCanvasElement;
    const L = (window as unknown as { __latimer: Debug }).__latimer.renderer.layout;
    return [canvas.clientWidth, canvas.clientHeight, canvas.width, canvas.height, L.width, L.height];
  });

/** Whether a tap at the middle of this control would reach it (nothing drawn over it). */
const reachable = (page: Page, selector: string): Promise<boolean> =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)!;
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top !== null && el.contains(top);
  }, selector);

test.describe('field guide', () => {
  test('the Guide toggle sits beside the loupe, and the two take turns', async ({ page }) => {
    await open(page, 'paused');
    const guide = page.locator('#guide-toggle');
    const loupe = page.locator('#loupe-toggle');
    await expect(guide).toHaveAttribute('aria-pressed', 'false');
    await expect(loupe).toHaveAttribute('aria-pressed', 'false');
    expect(await guide.evaluate((el) => el.previousElementSibling?.id)).toBe('loupe-toggle');
    await expect(guide).toHaveAccessibleName('Guide');
    const box = (await guide.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(guide.locator('.fab-check')).toBeHidden();

    await guide.click();
    await expect(guide).toHaveAttribute('aria-pressed', 'true');
    // A tick marks the one that is on, so the state never rests on colour alone.
    await expect(guide.locator('.fab-check')).toBeVisible();
    await expect(loupe.locator('.fab-check')).toBeHidden();
    expect((await guideState(page)).active).toBe(true);

    // Turning one on turns the other off in the same task, before another frame is drawn.
    const swap = (id: string): Promise<Array<string | null>> =>
      page.evaluate((button) => {
        document.getElementById(button)!.click();
        return ['loupe-toggle', 'guide-toggle'].map((t) => document.getElementById(t)!.getAttribute('aria-pressed'));
      }, id);
    expect(await swap('loupe-toggle')).toEqual(['true', 'false']);
    await expect(loupe.locator('.fab-check')).toBeVisible();
    await expect(guide.locator('.fab-check')).toBeHidden();
    expect(await swap('guide-toggle')).toEqual(['false', 'true']);

    // G and L from the keyboard do the same.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('l');
    await expect(loupe).toHaveAttribute('aria-pressed', 'true');
    await expect(guide).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('g');
    await expect(guide).toHaveAttribute('aria-pressed', 'true');
    await expect(loupe).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('g');
    await expect(guide).toHaveAttribute('aria-pressed', 'false');
    expect((await guideState(page)).active).toBe(false);
  });

  test('a guide tap on a pill bug opens its card, and the bug is left alone', async ({ page }) => {
    await open(page, 'paused&guide');
    const before = (await world(page)).isopods[0]!;
    const bug = await animalAt(page, 'pillbug:0');
    expect((await hitAt(page, bug))[0]).toBe('pillbug:0');
    await tap(page, bug);
    await expect(page.locator('#guide-card')).toBeVisible();
    await expect(page.locator('#guide-title')).toHaveText('Pill bug 1');
    await expect(page.locator('#guide-title')).toBeFocused();
    await expect(page.locator('#guide-card .guide-heading')).toHaveText(['What it is', 'Right now', 'In this model']);
    for (const id of ['#guide-what', '#guide-now', '#guide-model']) await expect(page.locator(id)).not.toBeEmpty();
    await expect(page.locator('#guide-what')).toContainText('crustacean');
    expect((await guideState(page)).open).toBe('pillbug:0');

    // No curl, no hop: a guide tap is not a poke.
    const after = await world(page);
    expect(after.isopods[0]!.mode).toBe(before.mode);
    expect(after.isopods[0]!.curl).toBe(before.curl);
    expect(after.isopods.map((i) => i.mode)).not.toContain('curled');
    expect(after.springtails.filter((s) => s.hop !== null)).toHaveLength(0);
  });

  test('a guide tap on a springtail opens a springtail card, and none hop', async ({ page }) => {
    await open(page, 'paused&guide');
    const target = await loneSpringtail(page);
    await tap(page, target.at);
    const id = Number(target.key.split(':')[1]);
    await expect(page.locator('#guide-title')).toHaveText(`Springtail ${id + 1}`);
    await expect(page.locator('#guide-what')).toContainText('furcula');
    expect((await guideState(page)).open).toBe(target.key);
    const after = await world(page);
    expect(after.springtails.filter((s) => s.hop !== null)).toHaveLength(0);
    expect(after.isopods.map((i) => i.mode)).not.toContain('curled');
  });

  test('at least half of the moss opens Moss, not an animal living in it', async ({ page }) => {
    await open(page, 'paused&guide');
    // Every whole canvas pixel the moss is drawn on (under the animals too), and those where a tap opens Moss itself.
    const { moss, first } = await page.evaluate(() => {
      const debug = (window as unknown as { __latimer: Debug }).__latimer;
      const L = debug.renderer.layout;
      let moss = 0;
      let first = 0;
      for (let y = Math.floor(L.innerTop); y < L.height; y++) {
        for (let x = Math.floor(L.innerLeft); x < 2 * L.centerX - L.innerLeft; x++) {
          const hit = debug.guideHit(x + 0.5, y + 0.5);
          if (!hit.includes('moss')) continue;
          moss++;
          if (hit[0] === 'moss') first++;
        }
      }
      return { moss, first };
    });
    const share = (100 * first) / moss;
    const note = `${share.toFixed(1)} % of the moss (${first} of ${moss} px) opens Moss`;
    test.info().annotations.push({ type: 'moss share', description: note });
    console.log(`${test.info().project.name}: ${note}`);
    expect(moss).toBeGreaterThan(2000);
    expect(share).toBeGreaterThanOrEqual(50);
  });

  test('a tap just off an animal opens what is there, with the animal one chip away', async ({ page }) => {
    await open(page, 'paused&guide');
    // Beside a springtail in the moss: the moss opens, and the springtail is offered.
    const nearSpringtail = await pointOn(page, 'moss', 'springtail:');
    expect(nearSpringtail, 'some of the moss should be just off a springtail').not.toBeNull();
    const springtailKey = (await hitAt(page, nearSpringtail!)).find((key) => key.startsWith('springtail:'))!;
    const springtailName = `Springtail ${Number(springtailKey.split(':')[1]) + 1}`;
    await tap(page, nearSpringtail!);
    await expect(page.locator('#guide-title')).toHaveText('Moss');
    await expect(chip(page, springtailName)).toBeVisible();
    expect((await chip(page, springtailName).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await chip(page, springtailName).click();
    await expect(page.locator('#guide-title')).toHaveText(springtailName);
    expect((await guideState(page)).open).toBe(springtailKey);

    // Just above a pill bug, past the 8 px round its body but inside the 44 px square: the same.
    await open(page, 'paused&guide');
    const nearBug = await justAbove(page, 'pillbug:0');
    expect(nearBug, 'a tap just above the pill bug should still offer it').not.toBeNull();
    const under = await hitAt(page, nearBug!);
    await tap(page, nearBug!);
    await expect(page.locator('#guide-card')).toBeVisible();
    expect((await guideState(page)).open).toBe(under[0]);
    await chip(page, 'Pill bug 1').click();
    await expect(page.locator('#guide-title')).toHaveText('Pill bug 1');
    expect((await guideState(page)).open).toBe('pillbug:0');
  });

  test('moss and standing water open their own cards', async ({ page }) => {
    await open(page, 'paused&guide');
    const moss = await pointOn(page, 'moss');
    expect(moss, 'some of the moss should be clear of the animals').not.toBeNull();
    await tap(page, moss!);
    await expect(page.locator('#guide-title')).toHaveText('Moss');
    await expect(page.locator('#guide-what')).toContainText('spores');
    expect((await guideState(page)).open).toBe('moss');

    await open(page, 'paused&guide&pour=260');
    const water = await pointOn(page, 'water');
    expect(water, 'some of the water should be clear of the rafting springtails').not.toBeNull();
    await tap(page, water!);
    await expect(page.locator('#guide-title')).toHaveText('Standing water');
    await expect(page.locator('#guide-now')).toContainText('Water stands');
    expect((await world(page)).springtails.filter((s) => s.hop !== null)).toHaveLength(0);
  });

  test('a tap in the headspace opens Air; only a tap outside the jar closes the card', async ({ page }) => {
    await open(page, 'paused&guide');
    await openAir(page);
    await expect(page.locator('#guide-now')).toContainText('Oxygen:');
    await settle(page);

    const away = await outside(page);
    expect(await hitAt(page, away)).toEqual([]);
    await tap(page, away);
    await expect(page.locator('#guide-card')).toBeHidden();
    expect(await guideState(page)).toEqual({ active: true, open: null, pan: { dx: 0, dy: 0 } });
    await expect(page.locator('#guide-toggle')).toHaveAttribute('aria-pressed', 'true');
  });

  test('the card keeps up with the running jar, at most once a second, and never mutters numbers', async ({ page }) => {
    await open(page, 'speed=1h&guide');
    await openAir(page);
    const started = await simTime(page);
    const first = await page.locator('#guide-now').textContent();
    const log = await page.evaluate(
      () =>
        new Promise<{ changes: number[]; spoken: string[] }>((resolve) => {
          const shown = document.getElementById('guide-now')!;
          const live = document.getElementById('guide-live')!;
          const changes: number[] = [];
          const spoken: string[] = [];
          const watchShown = new MutationObserver(() => changes.push(performance.now()));
          watchShown.observe(shown, { childList: true, characterData: true, subtree: true });
          const watchLive = new MutationObserver(() => {
            if (live.textContent) spoken.push(live.textContent);
          });
          watchLive.observe(live, { childList: true, characterData: true, subtree: true });
          setTimeout(() => {
            watchShown.disconnect();
            watchLive.disconnect();
            resolve({ changes, spoken });
          }, 3500);
        }),
    );
    expect(log.changes.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < log.changes.length; i++) expect(log.changes[i]! - log.changes[i - 1]!).toBeGreaterThan(900);
    expect(await page.locator('#guide-now').textContent()).not.toBe(first);
    // The air stayed fresh, so the numbers moved but nothing was announced.
    expect(log.spoken).toEqual([]);
    // The jar ran on behind the card.
    expect(await simTime(page)).toBeGreaterThan(started + 120);
    await expect(page.locator('#guide-card')).toBeVisible();
  });

  test('a card closes with X, Escape, Guide off, and when a jar is reset, loaded or imported', async ({ page }) => {
    await open(page, 'paused&guide');
    const card = page.locator('#guide-card');

    await openAir(page);
    await page.locator('#guide-close').click();
    await expect(card).toBeHidden();
    await expect(page.locator('#guide-toggle')).toBeFocused();

    await openAir(page);
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(page.locator('#guide-toggle')).toHaveAttribute('aria-pressed', 'true'); // only the card went

    await openAir(page);
    await page.locator('#guide-toggle').click();
    await expect(card).toBeHidden();
    await expect(page.locator('#guide-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect((await guideState(page)).open).toBeNull();
    await page.locator('#guide-toggle').click();

    // A jar to load back.
    await openDrawer(page);
    await page.locator('#slot-1-save').click();
    await expect(page.locator('#slot-1-meta')).toContainText('Day 1');
    await closeDrawer(page);

    const replacements: Array<[string, () => Promise<void>]> = [
      ['reset', () => startNewJar(page)],
      [
        'load',
        async () => {
          await page.locator('#slot-1-load').click();
          await page.locator('#slot-1-confirm').click();
          await expect(page.locator('#save-status')).toContainText('Loaded');
        },
      ],
      [
        'import',
        async () => {
          // A file from version 0.4.0 opens unchanged.
          const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#import-jar').click()]);
          await chooser.setFiles(FIXTURE);
          await expect(page.locator('#save-status')).toHaveText('Opened “Flooded kitchen jar”. It’s paused: press play to carry on.');
        },
      ],
    ];
    for (const [how, replace] of replacements) {
      await openAir(page);
      await openDrawer(page);
      await expect(card, `the card stays open under the drawer until the ${how}`).toBeAttached();
      expect((await guideState(page)).open).toBe('air');
      await replace();
      expect((await guideState(page)).open, `a ${how} closes the card`).toBeNull();
      await closeDrawer(page);
      await expect(card).toBeHidden();
      expect((await guideState(page)).active).toBe(true);
    }
    // The imported jar is flooded: its water has a card too.
    const water = await pointOn(page, 'water');
    await tap(page, water!);
    await expect(page.locator('#guide-title')).toHaveText('Standing water');
  });

  test('a card leaves the jar full-screen: a sheet of at most 45 % on a phone, a side panel on a desktop', async ({ page }) => {
    await open(page, 'paused&guide');
    const viewport = page.viewportSize()!;
    const size = await canvasSize(page);
    await tap(page, await animalAt(page, 'pillbug:0'));
    const card = page.locator('#guide-card');
    await expect(card).toBeVisible();
    await settle(page);
    const box = (await card.boundingBox())!;
    const bug = await animalAt(page, 'pillbug:0');
    const pan = (await guideState(page)).pan;

    if (test.info().project.name === 'desktop') {
      expect(box.x).toBe(0);
      expect(box.width).toBeGreaterThanOrEqual(320);
      expect(box.width).toBeLessThanOrEqual(400);
      expect(bug.x).toBeGreaterThan(box.x + box.width); // the ringed bug is in view beside the panel
      expect(pan.dy).toBe(0);
    } else {
      const maxHeight = await card.evaluate((el) => parseFloat(getComputedStyle(el).maxHeight));
      expect(maxHeight).toBeCloseTo(viewport.height * 0.45, 0);
      expect(box.height).toBeLessThanOrEqual(viewport.height * 0.45 + 0.5);
      expect(box.width).toBe(viewport.width);
      expect(await page.locator('.guide-body').evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
      const pill = (await page.locator('.pill').boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(pill.y);
      expect(bug.y).toBeLessThan(box.y); // the jar slid up so the ringed bug shows above the sheet
      expect(pan.dx).toBe(0);
    }

    // Still immersion: the canvas kept its size, the drawer stayed shut, the floating controls work.
    expect(await canvasSize(page)).toEqual(size);
    await expect(page.locator('#drawer')).toBeHidden();
    await expect(page.locator('#drawer-toggle')).toHaveAttribute('aria-expanded', 'false');
    for (const selector of ['#guide-toggle', '#loupe-toggle', '#drawer-toggle', '#play-toggle', '#guide-close']) {
      expect(await reachable(page, selector), `${selector} should be reachable`).toBe(true);
    }
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(scroll).toBe(0);
  });

  test('the Guide index opens cards from the keyboard, and focus goes back where it came from', async ({ page }) => {
    await open(page, 'paused');
    const index = page.locator('#guide-index');
    await expect(index).toBeHidden(); // only while the guide is on

    const toggle = page.locator('#guide-toggle');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    // A card opened by a tap hands focus back to the Guide toggle.
    await openAir(page);
    await expect(page.locator('#guide-title')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#guide-card')).toBeHidden();
    await expect(toggle).toBeFocused();

    // The index is two Tabs on from the toggle, past Telemetry.
    await page.keyboard.press('Tab');
    await expect(page.locator('#drawer-toggle')).toBeFocused();
    await page.keyboard.press('Tab');
    const items = page.getByRole('navigation', { name: 'Guide index' }).getByRole('button');
    await expect(items).toHaveText([
      'Pill bug 1',
      'Pill bug 2',
      'Springtails',
      'Moss',
      'Leaf litter',
      'Standing water',
      'Soil',
      'Drainage layers',
      'Dew on the glass',
      'Air',
      'Cork',
    ]);
    await expect(items.first()).toBeFocused();
    // Shown while it holds focus, with buttons big enough to tap.
    expect((await index.boundingBox())!.width).toBeGreaterThan(200);
    expect((await items.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // Enter opens the card and focus moves to its heading; Escape brings it back to the item.
    await page.keyboard.press('Enter');
    await expect(page.locator('#guide-card')).toBeVisible();
    await expect(page.locator('#guide-title')).toBeFocused();
    await expect(page.locator('#guide-title')).toHaveText('Pill bug 1');
    expect((await guideState(page)).open).toBe('pillbug:0');
    await page.keyboard.press('Escape');
    await expect(page.locator('#guide-card')).toBeHidden();
    await expect(items.first()).toBeFocused();

    // Space opens another; the close button sends focus back to that item too.
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    await expect(items.nth(5)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(page.locator('#guide-title')).toHaveText('Standing water');
    await expect(page.locator('#guide-now')).toContainText('no standing water');
    await page.keyboard.press('Tab');
    await expect(page.locator('#guide-close')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#guide-card')).toBeHidden();
    await expect(items.nth(5)).toBeFocused();

    // With no card open, Escape turns the guide off: the index goes, and focus lands on the toggle.
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(index).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test('a card stays with its pill bug as it drowns', async ({ page }) => {
    // faunarate (debug only) runs the animals at 60 fauna minutes a second: the 2-hour drowning takes 2 s.
    await open(page, 'paused&guide&speed=1h&faunarate=60&pour=600');
    await page.locator('.guide-index-item').nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#guide-title')).toHaveText('Pill bug 2');
    const spoken = page.evaluate(
      () =>
        new Promise<Array<{ at: number; text: string }>>((resolve) => {
          const live = document.getElementById('guide-live')!;
          const heard: Array<{ at: number; text: string }> = [];
          const watch = new MutationObserver(() => {
            if (live.textContent) heard.push({ at: performance.now(), text: live.textContent });
            if (live.textContent?.includes('drowned')) {
              watch.disconnect();
              resolve(heard);
            }
          });
          watch.observe(live, { childList: true, characterData: true, subtree: true });
        }),
    );
    await page.locator('#play-toggle').click();
    await page.waitForFunction(
      () => (window as unknown as { __latimer: Debug }).__latimer.world().isopods.find((i) => i.id === 1)?.mode === 'drowned',
      undefined,
      { timeout: 10_000 },
    );
    await expect(page.locator('#guide-now')).toContainText('It drowned after 2 hours under water', { timeout: 2500 });
    await expect(page.locator('#guide-now')).toContainText('cannot be undone');
    await expect(page.locator('#guide-card')).toBeVisible();
    await expect(page.locator('#guide-title')).toHaveText('Pill bug 2');
    expect((await guideState(page)).open).toBe('pillbug:1');
    await expect(page.locator('.guide-index-item').nth(1)).toHaveText('Pill bug 2 (drowned)');

    // Screen readers hear each change of state, ten seconds apart at most once.
    const heard = await spoken;
    expect(heard.at(-1)!.text).toBe('Pill bug 2: drowned.');
    for (let i = 1; i < heard.length; i++) expect(heard[i]!.at - heard[i - 1]!.at).toBeGreaterThan(9_900);
  });

  test('axe finds no serious problems with a card open, in light and dark', async ({ page }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await open(page, 'paused&guide');
      await tap(page, await animalAt(page, 'pillbug:0'));
      await expect(page.locator('#guide-card')).toBeVisible();
      await settle(page);
      const withCard = await new AxeBuilder({ page }).analyze();
      // And with the Guide index showing.
      await page.keyboard.press('Escape');
      await page.locator('.guide-index-item').first().focus();
      const withIndex = await new AxeBuilder({ page }).analyze();
      for (const result of [withCard, withIndex]) {
        const serious = result.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => `${colorScheme}: ${v.id} on ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
        expect(serious).toEqual([]);
      }
    }
  });

  test('fits at 320 px wide and at 200 % zoom', async ({ page }) => {
    // 200 % zoom of a 1280 × 900 window leaves 640 × 450 CSS px.
    for (const size of [
      { width: 320, height: 640 },
      { width: 640, height: 450 },
    ]) {
      await page.setViewportSize(size);
      await open(page, 'paused&guide');
      await tap(page, await animalAt(page, 'pillbug:0'));
      const card = page.locator('#guide-card');
      await expect(card).toBeVisible();
      await settle(page);
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.height).toBeLessThanOrEqual(size.height * 0.45 + 0.5);
      const close = (await page.locator('#guide-close').boundingBox())!;
      expect(close.width).toBeGreaterThanOrEqual(44);
      expect(close.height).toBeGreaterThanOrEqual(44);
      expect(close.x + close.width).toBeLessThanOrEqual(size.width);
      expect(await reachable(page, '#guide-close')).toBe(true);
      expect(await reachable(page, '#guide-toggle')).toBe(true);
      const overflow = await page.evaluate(() => {
        const body = document.querySelector('.guide-body')!;
        return [document.documentElement.scrollWidth - document.documentElement.clientWidth, body.scrollWidth - body.clientWidth];
      });
      expect(overflow).toEqual([0, 0]);
      // A long card scrolls inside the sheet, down to its last line.
      const body = page.locator('.guide-body');
      await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await expect(page.locator('#guide-model')).toBeInViewport();
    }
  });

  test('works offline from file://, and the guide never reaches a save', async ({ page, context }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await context.route(/^https?:/, (route) => route.abort());
    await context.setOffline(true);
    await open(page, 'paused&guide');
    expect(page.url().startsWith('file://')).toBe(true);
    await tap(page, await animalAt(page, 'pillbug:0'));
    await expect(page.locator('#guide-title')).toHaveText('Pill bug 1');
    await page.keyboard.press('ArrowRight'); // an hour on, so there is something to autosave

    const exported = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.exportText());
    expect(exported).not.toBeNull();
    expect(exported).not.toMatch(/guide|loupe|inspect/i);
    await openDrawer(page);
    await page.locator('#slot-2-save').click();
    await expect(page.locator('#slot-2-meta')).toContainText('Day 1');

    // Leave (which writes the autosave) and come back without ?guide: it starts off.
    await open(page, 'paused');
    const stored = await page.evaluate(() => Object.keys(localStorage).map((key) => [key, localStorage.getItem(key) ?? '']));
    expect(stored.map(([key]) => key)).toEqual(expect.arrayContaining(['latimers-jar:autosave', 'latimers-jar:slot-2']));
    for (const [key, value] of stored) expect(value, key).not.toMatch(/guide|loupe|inspect/i);
    expect((await guideState(page)).active).toBe(false);
    await expect(page.locator('#guide-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect(requests.filter((url) => !/^(file|data|blob):/.test(url))).toEqual([]);
  });
});
