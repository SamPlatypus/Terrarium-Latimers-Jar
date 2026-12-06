/**
 * End-to-end checks for the interface: immersion, the telemetry drawer, touch
 * interactions with the fauna, the loupe, sparklines, unsealing, flooding and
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
  state(): {
    co2Ppm: number;
    simTimeMinutes: number;
    healthStatus: string;
    soilWaterMm: number;
    standingWaterMm: number;
    headspaceMl: number;
    isopodCount: number;
  };
  world(): {
    isopods: Array<{ x: number; y: number; mode: string; curl: number; wall: number }>;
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
    expect(labels).toHaveLength(5);
    expect(labels[4]).toMatch(/Water table over the last 24 hours/);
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

test.describe('health', () => {
  test('calls oxygen below 2 % an anoxic coma, in the drawer and to screen readers', async ({ page }) => {
    await open(page, 'paused&drawer&light=dark&at=360000'); // 250 days in a dark closet
    await expect(page.locator('.health-title')).toHaveText('Anoxic coma');
    await expect(page.locator('.health-detail')).toHaveText(
      'O₂ below 2 %. The animals are in an anoxic coma. They can recover if oxygen returns.',
    );
    await expect(page.locator('.health')).not.toContainText('Aerobic life has stopped');
    await expect(page.locator('#jar')).toHaveAttribute('aria-label', /lying still in an anoxic coma/);
  });
});

test.describe('flooding', () => {
  const debug = (page: Page): Promise<{ soil: number; standing: number; headspace: number; isopods: number }> =>
    page.evaluate(() => {
      const s = (window as unknown as { __latimer: Debug }).__latimer.state();
      return { soil: s.soilWaterMm, standing: s.standingWaterMm, headspace: s.headspaceMl, isopods: s.isopodCount };
    });
  const drifts = async (page: Page): Promise<number[]> =>
    (await page.locator('.log-group:last-of-type .readout-note').allTextContents()).map(parseDrift);

  test('pours fill the drainage, then the soil, then stand on it; syphoning drains it; the budget balances', async ({ page }) => {
    await open(page, 'paused&drawer');
    const pour = page.locator('#pour-water');
    const syphon = page.locator('#syphon-water');
    const start = await debug(page);
    expect(start.standing).toBe(0);

    await pour.click();
    const one = await debug(page);
    expect(one.soil - start.soil).toBeCloseTo(50 / 7.0882, 3); // 50 mL over the 70.9 cm² bore
    expect(one.standing).toBe(0);
    await expect(page.locator('#flood-chip')).toBeHidden();

    for (let i = 0; i < 5; i++) await pour.click(); // 300 mL in all
    const flooded = await debug(page);
    expect(flooded.soil).toBe(50);
    expect(flooded.standing).toBeGreaterThan(20);
    expect(flooded.headspace).toBeCloseTo(1500 - flooded.standing * 7.0882, 2); // the water took the air's room
    await expect(page.locator('#flood-chip')).toBeVisible();
    await page.waitForTimeout(500); // the water eases up; the springtails are lifted onto it
    const rafting = await page.evaluate(
      () => (window as unknown as { __latimer: Debug }).__latimer.world().springtails.filter((st) => st.zone === 'water').length,
    );
    expect(rafting).toBe(24); // all but the six on the glass
    for (const drift of await drifts(page)) expect(Math.abs(drift)).toBeLessThan(1e-11);
    await expect(page.locator('.ledger-exchange')).toContainText('Poured in 300 mL');

    for (let i = 0; i < 20 && !(await syphon.isDisabled()); i++) await syphon.click();
    const drained = await debug(page);
    expect(drained.standing).toBe(0);
    expect(drained.soil).toBeCloseTo(25, 1); // back to field capacity: capillary water stays
    expect(drained.headspace).toBe(1500);
    await expect(page.locator('#flood-chip')).toBeHidden();
    await expect(syphon).toBeDisabled();
    for (const drift of await drifts(page)) expect(Math.abs(drift)).toBeLessThan(1e-11);
  });

  test('pill bugs climb the glass above a flood, and drown in one too deep to escape', async ({ page }) => {
    // faunarate (debug only) runs the animals at 60 fauna minutes a second, so the 2-hour drowning
    // time takes 2 s. The fauna clock never outruns the playback speed, so play at 1 h/s.
    await open(page, 'at=4860&pour=260&speed=1h&faunarate=60');
    await page.waitForTimeout(2500);
    const climbed = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods);
    for (const iso of climbed) {
      expect(iso.wall).not.toBe(0);
      expect(['climbing', 'clinging']).toContain(iso.mode);
    }
    expect((await debug(page)).isopods).toBe(2);

    // A deluge: water deeper than a pill bug can grip the glass.
    await page.locator('#drawer-toggle').click();
    for (let i = 0; i < 6; i++) await page.locator('#pour-water').click();
    await page.waitForTimeout(3500);
    const after = await page.evaluate(() => (window as unknown as { __latimer: Debug }).__latimer.world().isopods.map((i) => i.mode));
    expect(after).toEqual(['drowned', 'drowned']);
    expect((await debug(page)).isopods).toBe(0); // the engine no longer counts their breath
    await expect(page.locator('.health-detail')).toContainText('2 pill bugs have drowned');
  });

  test('springtails raft on the water and spring off its surface when tapped', async ({ page }) => {
    await open(page, 'paused&pour=260');
    const level = (await debug(page)).standing / 10;
    const target = await page.evaluate(() => {
      const world = (window as unknown as { __latimer: Debug }).__latimer.world();
      return world.springtails.filter((s) => s.zone === 'water').sort((a, b) => Math.abs(a.x - 4.75) - Math.abs(b.x - 4.75))[0]!;
    });
    expect(target.y).toBeCloseTo(level, 9);
    await tap(page, await jarPoint(page, target.x, target.y));
    const hopping = await page.evaluate(
      () => (window as unknown as { __latimer: Debug }).__latimer.world().springtails.filter((s) => s.hop !== null).length,
    );
    expect(hopping).toBeGreaterThan(0);
    await page.waitForTimeout(700);
    const landed = await page.evaluate(() =>
      (window as unknown as { __latimer: Debug }).__latimer.world().springtails.filter((s) => s.zone === 'water'),
    );
    expect(landed.every((s) => s.hop === null)).toBe(true);
    for (const s of landed) expect(s.y).toBeCloseTo(level, 9); // back on the film, not through it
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

  test('keeps at least 30 frames a second with the fauna moving', async ({ page }) => {
    await open(page, 'speed=1h');
    await page.waitForTimeout(800);
    expect(await fps(page)).toBeGreaterThanOrEqual(30);
  });

  test('keeps at least 30 frames a second in a flood, with rafts, climbers and ripples', async ({ page }) => {
    await open(page, 'at=4860&pour=260&speed=10m');
    await page.waitForTimeout(800);
    expect(await fps(page)).toBeGreaterThanOrEqual(30);
  });
});

