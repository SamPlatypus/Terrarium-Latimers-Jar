import { describe, expect, it } from 'vitest';
import { formatClock, formatDrift, formatFixed, formatTrend, healthCopy } from '../src/components/hud';
import { closeBadge, computeJarLayout, loupeGeometry } from '../src/render/jarCanvas';
import { JAR_INNER_DIAMETER_CM, JAR_INNER_HEIGHT_CM, SUBSTRATE_DEPTH_CM } from '../src/simulation/constants';
import { createInitialState } from '../src/simulation/engine';

describe('jar layout', () => {
  const sizes: Array<[number, number]> = [
    [175, 640], // phone column
    [1040, 900], // desktop stage
    [130, 420], // small phone
    [600, 300], // short landscape
  ];

  for (const [width, height] of sizes) {
    it(`keeps true proportions and fits inside ${width}×${height}`, () => {
      const L = computeJarLayout(width, height);
      const innerWidth = L.innerRight - L.innerLeft;
      expect(innerWidth / (L.innerBottom - L.innerTop)).toBeCloseTo(JAR_INNER_DIAMETER_CM / JAR_INNER_HEIGHT_CM, 9);
      expect(L.innerBottom - L.surfaceY).toBeCloseTo(SUBSTRATE_DEPTH_CM * L.scale, 9);
      expect(L.innerLeft - L.wall).toBeGreaterThanOrEqual(0);
      expect(L.innerRight + L.wall).toBeLessThanOrEqual(width);
      expect(L.corkTop).toBeGreaterThanOrEqual(0);
      expect(L.shelfY).toBeLessThanOrEqual(height);
    });
  }

  it('stacks the strata in order from the cork down to the base', () => {
    const L = computeJarLayout(400, 900);
    const ys = [L.corkTop, L.mouthTop, L.innerTop, L.surfaceY, L.charcoalTop, L.meshTop, L.drainageTop, L.innerBottom, L.shelfY];
    for (let i = 1; i < ys.length; i++) expect(ys[i]!).toBeGreaterThan(ys[i - 1]!);
  });

  it('annotates the strata only when there is room beside the jar', () => {
    expect(computeJarLayout(175, 640).labels).toBe(false);
    expect(computeJarLayout(1040, 900).labels).toBe(true);
  });

  it('keeps the jar clear of the floating controls', () => {
    const insets = { top: 64, right: 0, bottom: 78, left: 0 };
    for (const [width, height] of [
      [390, 844],
      [320, 640],
      [1440, 900],
    ] as const) {
      const L = computeJarLayout(width, height, insets);
      expect(L.corkTop - 1.5 * L.scale).toBeGreaterThanOrEqual(insets.top);
      expect(L.shelfY).toBeLessThanOrEqual(height - insets.bottom);
      expect(L.innerRight - L.innerLeft).toBeGreaterThan(width * 0.25 > 120 ? 120 : 60);
    }
  });

  it('floats the loupe above the point it inspects, inside the screen', () => {
    const L = computeJarLayout(390, 844, { top: 64, right: 0, bottom: 78, left: 0 });
    const focus = { fx: L.centerX, fy: L.surfaceY - 10 };
    const lens = loupeGeometry(L, focus);
    expect(lens.cy).toBeLessThan(focus.fy - lens.r); // the finger never covers the view
    expect(lens.cx - lens.r).toBeGreaterThanOrEqual(0);
    expect(lens.cx + lens.r).toBeLessThanOrEqual(L.width);
    expect(lens.zoom).toBeGreaterThanOrEqual(2);
    expect(lens.zoom).toBeLessThanOrEqual(4.5);
    expect(lens.fx).toBe(focus.fx);
  });

  it('drops the loupe below its point near the top, clear of the floating controls', () => {
    const L = computeJarLayout(390, 844, { top: 64, right: 0, bottom: 78, left: 0 });
    const lens = loupeGeometry(L, { fx: 20, fy: 90 });
    expect(lens.cy).toBeGreaterThan(90);
    expect(lens.cy - lens.r).toBeGreaterThanOrEqual(8);
    expect(lens.cx - lens.r).toBeGreaterThanOrEqual(8);
  });

  it('puts the close badge on the rim with a finger-sized target', () => {
    const lens = loupeGeometry(computeJarLayout(1440, 900), { fx: 700, fy: 600 });
    const badge = closeBadge(lens);
    expect(Math.hypot(badge.x - lens.cx, badge.y - lens.cy)).toBeCloseTo(lens.r, 9);
    expect(badge.hit * 2).toBeGreaterThanOrEqual(44);
  });
});

describe('HUD formatting', () => {
  it('writes conservation drift in scientific notation', () => {
    expect(formatDrift(0)).toBe('0');
    expect(formatDrift(3.14e-15)).toBe('3.1×10⁻¹⁵');
    expect(formatDrift(-2e-12)).toBe('−2.0×10⁻¹²');
  });

  it('reads the clock as day and 24-hour time', () => {
    expect(formatClock(420)).toEqual({ day: 'Day 1', time: '07:00' });
    expect(formatClock(1440 * 41 + 23 * 60 + 5)).toEqual({ day: 'Day 42', time: '23:05' });
  });

  it('describes the CO₂ trend', () => {
    expect(formatTrend(null)).toBe('');
    expect(formatTrend(0.2)).toBe('steady');
    expect(formatTrend(58.4)).toBe('↑ 58 ppm/h');
    expect(formatTrend(-1234)).toBe('↓ 1,234 ppm/h');
  });

  it('never prints negative zero', () => {
    expect(formatFixed(-0.0001, 2)).toBe('0.00');
    expect(formatFixed(-1.5, 1)).toBe('-1.5');
  });

  it('names the fauna while they are active or in torpor', () => {
    for (const o2Ppm of [209_500, 100_000]) {
      const copy = healthCopy(createInitialState({ o2Ppm }));
      expect(copy.detail).toContain('2 pill bugs');
      expect(copy.detail).toContain('30 springtails');
    }
  });

  it('says the animals in an anoxic coma can recover if oxygen returns', () => {
    const copy = healthCopy(createInitialState({ o2Ppm: 10_000 }));
    expect(copy.title).toBe('Anoxic coma');
    expect(copy.detail).toBe('O₂ below 2 %. The animals are in an anoxic coma. They can recover if oxygen returns.');
    expect(copy.detail).not.toContain('Aerobic life has stopped');
    expect(healthCopy(createInitialState({ o2Ppm: 10_000 }), 1).detail).toBe(
      'O₂ below 2 %. The animals are in an anoxic coma. They can recover if oxygen returns. A pill bug has drowned.',
    );
  });
});
