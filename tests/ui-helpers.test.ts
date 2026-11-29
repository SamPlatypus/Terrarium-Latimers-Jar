import { describe, expect, it } from 'vitest';
import { formatClock, formatDrift, formatFixed, formatTrend, healthCopy } from '../src/components/hud';
import { computeJarLayout, lensFor } from '../src/render/jarCanvas';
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

  it('places the loupe in the headspace on a narrow stage and beside the jar on a wide one', () => {
    const narrow = computeJarLayout(175, 640);
    const inside = lensFor(narrow, 1)!;
    expect(inside.cx - inside.r).toBeGreaterThanOrEqual(narrow.innerLeft - narrow.wall);
    expect(inside.cx + inside.r).toBeLessThanOrEqual(narrow.innerRight + narrow.wall);
    expect(inside.cy + inside.r).toBeLessThan(narrow.surfaceY);
    expect(inside.cy - inside.r).toBeGreaterThan(narrow.innerTop);

    const wide = computeJarLayout(1040, 900);
    const beside = lensFor(wide, 1)!;
    expect(beside.cx + beside.r).toBeLessThan(wide.innerLeft - wide.wall);
    expect(beside.cx - beside.r).toBeGreaterThanOrEqual(0);
    for (const lens of [inside, beside]) {
      expect(lens.zoom).toBeGreaterThanOrEqual(2);
      expect(lens.zoom).toBeLessThanOrEqual(4.5);
    }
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

  it('names the fauna in every health status', () => {
    for (const o2Ppm of [209_500, 100_000, 10_000]) {
      const copy = healthCopy(createInitialState({ o2Ppm }));
      expect(copy.detail).toContain('2 isopods');
      expect(copy.detail).toContain('30 springtails');
    }
    expect(healthCopy(createInitialState({ o2Ppm: 10_000 })).title).toBe('Lethal anoxia');
  });
});
