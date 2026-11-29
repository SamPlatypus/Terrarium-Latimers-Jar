/**
 * End-to-end checks for the Phase 2 interface: immersion, the telemetry drawer,
 * touch interactions with the fauna, the loupe, sparklines, unsealing and
 * frame rate. A read-only debug handle (window.__latimer, present only with
 * ?debug) exposes animal positions so taps can be aimed at real targets.
 */
import { expect, test, type Page } from '@playwright/test';

const APP = new URL('../dist/index.html', import.meta.url).href;

interface Point {
  x: number;
  y: number;
}

/** Read a HUD drift such as "Δ −1.6×10⁻¹⁴" back into a number. */
function parseDrift(text: string): number {
  const superscript = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const match = /^Δ (−?)(\d\.\d)×10(⁻?)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/.exec(text.trim());
  if (!match) {
    if (text.trim() === 'Δ 0') return 0;
    throw new Error(`Unreadable drift: ${text}`);
  }
  const exponent = Number([...match[4]!].map((c) => superscript.indexOf(c)).join(''));
  return (match[1] ? -1 : 1) * Number(match[2]) * 10 ** ((match[3] ? -1 : 1) * exponent);
}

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

/** Page coordinates of a point given in jar centimetres. */
function jarPoint(page: Page, x: number, y: number): Promise<Point> {
  return page.evaluate(
    ([cx, cy]) => {
      const debug = (window as unknown as { __latimer: { renderer: { fromJarCm(x: number, y: number): Point } } })
        .__latimer;
      const p = debug.renderer.fromJarCm(cx!, cy!);
      const box = document.getElementById('jar')!.getBoundingClientRect();
      return { x: p.x + box.left, y: p.y + box.top };
    },
    [x, y],
  );
}

type Debug = {
  state(): { co2Ppm: number; simTimeMinutes: number; healthStatus: string };
  world(): {
    isopods: Array<{ x: number; mode: string; curl: number }>;
    springtails: Array<{ x: number; y: number; zone: string; hop: object | null }>;
  };
  loupe(): { active: boolean; x: number; y: number };
  sealed(): boolean;
  renderer: { layout: { insets: { top: number }; corkTop: number; scale: number; shelfY: number; width: number } };
};

test.describe('immersion', () => {
  test('opens full-screen with the drawer tucked away', async ({ page }) => {
    await open(page, 'paused');
    const viewport = page.viewportSize()!;
    const canvas = await page.locator('#jar').boundingBox();
    expect(canvas).toEqual({ x: 0, y: 0, width: viewport.width, height: viewport.height });
    await expect(page.locator('#drawer')).toBeHidden();
    await expect(page.locator('.pill')).toBeVisible();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(scroll).toBe(0);
  });

  test('slides the telemetry drawer in, and closes it from outside, the close button or Escape', async ({ page }) => {
    await open(page, 'paused');
    const viewport = page.viewportSize()!;
    const toggle = page.locator('#drawer-toggle');
    await toggle.click();
    const drawer = page.locator('#drawer');
    await expect(drawer).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await page.waitForTimeout(350);
    const box = (await drawer.boundingBox())!;
    if (test.info().project.name === 'desktop') {
      expect(box.x).toBeGreaterThan(viewport.width / 2); // a side card
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    } else {
      expect(box.width).toBeGreaterThan(viewport.width * 0.9); // a bottom card
      const pill = (await page.locator('.pill').boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(pill.y); // ends above the playback pill
      expect(box.y).toBeGreaterThan(60); // leaves a strip of jar to tap
    }

    // Tap the jar outside the card.
    await tap(page, { x: 40, y: box.y > 120 ? box.y - 30 : viewport.height / 2 });
    await expect(drawer).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.click();
    await expect(drawer).toBeVisible();
    await page.locator('#drawer-close').click();
    await expect(drawer).toBeHidden();

    await toggle.click();
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  });

  test('fits the jar between the floating controls without overflow', async ({ page }) => {
    for (const size of [
      { width: 320, height: 640 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(size);
      await open(page, 'paused');
      const layout = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.renderer.layout);
      expect(layout.width).toBe(size.width);
      expect(layout.corkTop - 1.5 * layout.scale).toBeGreaterThanOrEqual(layout.insets.top - 1);
      const pill = (await page.locator('.pill').boundingBox())!;
      expect(layout.shelfY).toBeLessThanOrEqual(pill.y);
      const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(scroll).toBe(0);
    }
  });
});

test.describe('fauna', () => {
  test('a tapped pill bug rolls into a sphere', async ({ page }) => {
    await open(page, 'paused');
    const isoX = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods[0]!.x);
    await tap(page, await jarPoint(page, isoX, 0.45));
    const iso = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods[0]!);
    expect(iso.mode).toBe('curled');
    expect(iso.curl).toBe(1);
  });

  test('a tap near springtails sends them hopping', async ({ page }) => {
    await open(page, 'paused');
    // The surface springtail furthest from both pill bugs, so the tap cannot land on a bug.
    const target = await page.evaluate(() => {
      const world = (window as unknown as { __latimer: Debug }).__latimer.world();
      const distance = (x: number): number => Math.min(...world.isopods.map((i) => Math.abs(i.x - x)));
      return world.springtails
        .filter((s) => s.zone === 'surface')
        .sort((a, b) => distance(b.x) - distance(a.x))[0]!;
    });
    await tap(page, await jarPoint(page, target.x, target.y));
    const hopping = await page.evaluate(
      () => (window as unknown as { __latimer: Debug }).__latimer.world().springtails.filter((s) => s.hop !== null).length,
    );
    expect(hopping).toBeGreaterThan(0);
    const bugs = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods.map((i) => i.mode));
    expect(bugs).not.toContain('curled');
  });

  test('crawl at night when playing', async ({ page }) => {
    await open(page, 'at=4260&speed=1h'); // 23:00
    const before = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods.map((i) => i.x));
    await page.waitForTimeout(6000);
    const after = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods.map((i) => i.x));
    const moved = after.reduce((sum, x, i) => sum + Math.abs(x - before[i]!), 0);
    expect(moved).toBeGreaterThan(0.3);
  });
});

test.describe('loupe', () => {
  test('drags without disturbing the animals and closes without leaving marks', async ({ page }) => {
    await open(page, 'paused');
    const viewport = page.viewportSize()!;
    const clip = { x: 0, y: 0, width: viewport.width, height: viewport.height };
    const before = await page.screenshot({ clip });

    await page.locator('#loupe-toggle').click();
    await expect(page.locator('#loupe-toggle')).toHaveAttribute('aria-pressed', 'true');
    // Start the drag right on a pill bug: the loupe must move, the bug must not curl.
    const isoX = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods[1]!.x);
    const start = await jarPoint(page, isoX, 0.45);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(start.x - k * 6, start.y - k * 30);
    await page.mouse.up();
    const loupe = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.loupe());
    expect(loupe.active).toBe(true);
    expect(loupe.y).toBeGreaterThan(5); // dragged up into the headspace
    const bugs = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods.map((i) => i.mode));
    expect(bugs).not.toContain('curled');

    // Close it from its badge.
    const badge = await page.evaluate(() => {
      const d = (window as unknown as {
        __latimer: Debug & {
          renderer: {
            fromJarCm(x: number, y: number): Point;
            loupeGeometry(v: { fx: number; fy: number }): { cx: number; cy: number; r: number };
          };
        };
      }).__latimer;
      const l = d.loupe();
      const p = d.renderer.fromJarCm(l.x, l.y);
      const g = d.renderer.loupeGeometry({ fx: p.x, fy: p.y });
      return { x: g.cx + g.r * Math.SQRT1_2, y: g.cy - g.r * Math.SQRT1_2 };
    });
    await tap(page, badge);
    await expect(page.locator('#loupe-toggle')).toHaveAttribute('aria-pressed', 'false');
    await page.waitForTimeout(100);
    const after = await page.screenshot({ clip });
    expect(after.equals(before)).toBe(true);
  });
});

test.describe('telemetry', () => {
  test('draws 24 h and 7 d sparklines from the history', async ({ page }) => {
    await open(page, 'paused&drawer&at=15000');
    const labels = await page.locator('.trend-chart').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
    expect(labels).toHaveLength(4);
    expect(labels[0]).toMatch(/CO₂ over the last 24 hours: from [\d,]+ to [\d,]+ ppm/);
    await page.locator('label[for="trend-window-7d"]').click();
    const week = await page.locator('.trend-chart').first().getAttribute('aria-label');
    expect(week).toMatch(/over the last 7 days/);
  });
});

test.describe('unsealing', () => {
  test('vents CO₂ to the room while open and reseals cleanly', async ({ page }) => {
    await open(page, 'at=14520&paused'); // 02:00, CO₂ high after the night
    const high = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.state().co2Ppm);
    expect(high).toBeGreaterThan(1000);
    await page.locator('#drawer-toggle').click();
    const seal = page.locator('#seal-switch');
    await seal.click();
    await expect(seal).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('.pill-chip')).toBeVisible();
    // Advance six simulated hours.
    for (let i = 0; i < 6; i++) await page.locator('#step-hour').click();
    const vented = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.state().co2Ppm);
    expect(vented).toBeLessThan(600);
    expect(vented).toBeGreaterThan(300);
    await seal.click();
    await expect(seal).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.pill-chip')).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.sealed())).toBe(true);
    // The ledger still balances, net of what crossed the neck.
    await page.waitForTimeout(200);
    const notes = await page.locator('.log-group:last-of-type .readout-note').allTextContents();
    expect(notes).toHaveLength(3);
    for (const note of notes) expect(Math.abs(parseDrift(note))).toBeLessThan(1e-11);
    await expect(page.locator('.ledger-exchange')).toContainText('Through the neck since sealing');
  });
});

test.describe('performance', () => {
  test('keeps at least 30 frames a second with the fauna moving', async ({ page }) => {
    await open(page, 'speed=1h');
    await page.waitForTimeout(800);
    const fps = await page.evaluate(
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
    expect(fps).toBeGreaterThanOrEqual(30);
  });
});

