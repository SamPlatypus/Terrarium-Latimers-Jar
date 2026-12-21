/**
 * The alpine jar: its mass budget (sealed, open, and through pours and
 * syphons), its own cool daily temperature cycle, and the cushion plant's
 * smaller daily swing of CO₂ against the moss jar's at the same light.
 */
import { describe, expect, it } from 'vitest';
import { LIGHT_LEVELS, type LightLevelName } from '../src/simulation/constants';
import { ALPINE_CLIMATE, ALPINE_JAR, CLASSIC_CLIMATE, CLASSIC_JAR, DESERT_JAR, type Climate, type CushionPlant, type JarTypeId } from '../src/simulation/jarTypes';
import {
  accumulateFluxes,
  createInitialState,
  environmentAt,
  massLedger,
  mossTurgor,
  saturationVaporUmol,
  step,
  stepDetailed,
  validateState,
  zeroFluxes,
  type Environment,
  type SimulationParams,
  type TerrariumState,
} from '../src/simulation/engine';
import { expectConserved, expectLedgerClosed, independentTotals, plusBoundary } from './helpers';
import { freshJar, play, pour, syphon, toggleSeal } from './save-harness';

const HOUR = 60;
const DAY = 1440;
const PLANT = ALPINE_JAR.plant as CushionPlant;
const alpine = (overrides: Partial<TerrariumState> = {}): TerrariumState => createInitialState({ jarType: 'alpine', ...overrides });
const sealedIn = (light: LightLevelName): SimulationParams => ({ lightLevel: LIGHT_LEVELS[light], sealed: true });

describe('the alpine jar’s mass budget', () => {
  it('starts as its type says: sealed, by a window, on damp grit over gravel, with a cushion plant, springtails and no woodlice', () => {
    const s = alpine();
    expect(s.jarType).toBe('alpine');
    expect(ALPINE_JAR.start.sealed).toBe(true);
    expect(ALPINE_JAR.start.light).toBe('window');
    expect(ALPINE_JAR.strata.map((layer) => layer.name)).toEqual(['gravel', 'grit', 'organic']);
    expect(s.soilWaterMm).toBe(ALPINE_JAR.start.soilWaterMm);
    // The cushion plant runs on the moss's pools: its fresh mass, a fifth of it dry matter.
    expect(PLANT.kind).toBe('cushion');
    expect(s.mossBiomassGrams).toBe(PLANT.baselineFreshG);
    expect(s.succulentDryGrams).toBe(0);
    expect(s.storedAcidUmol).toBe(0);
    expect(s.isopodCount).toBe(0);
    expect(s.springtailCount).toBe(ALPINE_JAR.animals.springtails);
    expect(ALPINE_JAR.animals.springtailSpecies).toBe('Folsomia quadrioculata');
    expect(ALPINE_JAR.shelter).toBeNull();
    expect(ALPINE_JAR.lichenStone).not.toBeNull();
    expect(validateState(s)).toEqual([]);
    const ledger = massLedger(s);
    const independent = independentTotals(s);
    expect(ledger.carbonUmol / independent.carbonUmol).toBeCloseTo(1, 12);
    expect(ledger.hydrogenUmol / independent.hydrogenUmol).toBeCloseTo(1, 12);
    expect(ledger.oxygenUmol / independent.oxygenUmol).toBeCloseTo(1, 12);
    expect(ledger.reactiveMassMg / independent.massMg).toBeCloseTo(1, 12);
  });

  for (const sealed of [true, false]) {
    it(`conserves mass over a simulated year ${sealed ? 'sealed' : 'open to the room'}`, () => {
      const params: SimulationParams = { lightLevel: LIGHT_LEVELS.window, sealed };
      const s0 = alpine();
      const total = zeroFluxes();
      let s = s0;
      for (let d = 0; d < 365; d++) {
        const r = stepDetailed(s, DAY, params);
        s = r.state;
        accumulateFluxes(total, r.fluxes);
        expect(validateState(s)).toEqual([]);
      }
      // The cushion plant was at work all year.
      expect(total.photosynthesis).toBeGreaterThan(5_000);
      expect(total.mossRespiration).toBeGreaterThan(2_000);
      if (sealed) {
        expect(total.ventCo2 + total.ventO2 + total.ventWater).toBe(0);
        expectConserved(independentTotals(s0), independentTotals(s), 1e-11);
      } else {
        expect(total.ventWater).toBeLessThan(0); // it dried out through the neck…
        expect(s.soilWaterMm).toBeLessThan(s0.soilWaterMm / 2);
        expectConserved(plusBoundary(independentTotals(s0), total), independentTotals(s), 1e-11); // …and every molecule is booked
      }
      expectLedgerClosed(s0, s, total, 1e-11);
    });
  }

  it('conserves mass through pours, a flood, the cork coming out and going back, and syphoning', () => {
    const jar = freshJar({ jarType: 'alpine' });
    expect(jar.sealed).toBe(true);
    const start = jar.state;
    const before = independentTotals(start);
    play(jar, 36, 10, 1); // six hours, sealed, by a window
    let poured = 0;
    for (let i = 0; i < 20 && jar.state.standingWaterMm <= 0; i++) poured += pour(jar, 50); // flood the grit
    expect(poured).toBeGreaterThan(0);
    pour(jar, 50);
    expect(jar.state.standingWaterMm).toBeGreaterThan(0);
    play(jar, 72, 10, 1); // twelve hours flooded and sealed
    toggleSeal(jar);
    play(jar, 72, 10, 1); // twelve hours flooded and open
    toggleSeal(jar);
    let syphoned = 0;
    for (let i = 0, moved = syphon(jar, 50); i < 40 && moved !== 0; i++, moved = syphon(jar, 50)) syphoned -= moved;
    expect(syphoned).toBeGreaterThan(0);
    expect(jar.state.standingWaterMm).toBe(0);
    expect(jar.state.soilWaterMm).toBeCloseTo(ALPINE_JAR.fieldCapacityMm, 9); // drained to field capacity
    play(jar, 36, 10, 1);
    expect(validateState(jar.state)).toEqual([]);
    expectLedgerClosed(start, jar.state, jar.boundary, 1e-11);
    // Independently: the headspace changed size, so compare atoms and mass, not ppm.
    const expected = plusBoundary(before, jar.boundary);
    const after = independentTotals(jar.state);
    for (const key of ['carbonUmol', 'hydrogenUmol', 'oxygenUmol', 'massMg'] as const) {
      expect(Math.abs(after[key] - expected[key]) / Math.abs(expected[key]), key).toBeLessThan(1e-11);
    }
  });

  it('drains fast: its grit and gravel hold less than half the water the moss jar’s peat holds against gravity, though more than the cushion plant needs', () => {
    expect(ALPINE_JAR.fieldCapacityMm).toBeLessThan(CLASSIC_JAR.fieldCapacityMm / 2);
    expect(ALPINE_JAR.fieldCapacityMm).toBeGreaterThan(DESERT_JAR.fieldCapacityMm);
    expect(ALPINE_JAR.saturationMm).toBeLessThan(CLASSIC_JAR.saturationMm);
    // At field capacity the cushion is fully turgid, and it starts a little drier than that.
    expect(ALPINE_JAR.fieldCapacityMm).toBeGreaterThan(PLANT.optimalSoilWaterMm);
    expect(mossTurgor(ALPINE_JAR.fieldCapacityMm, PLANT)).toBe(1);
    expect(mossTurgor(ALPINE_JAR.start.soilWaterMm, PLANT)).toBe(1);
    expect(mossTurgor(PLANT.wiltingPointMm, PLANT)).toBe(0);
  });
});

/** The lowest and highest of one temperature over every minute of a day. */
function dayRange(climate: Climate, pick: (env: Environment) => number): [number, number] {
  let low = Infinity;
  let high = -Infinity;
  for (let m = 0; m < DAY; m++) {
    const t = pick(environmentAt(m, sealedIn('window'), climate));
    low = Math.min(low, t);
    high = Math.max(high, t);
  }
  return [low, high];
}

describe('the alpine jar’s climate', () => {
  it('runs 6–12 °C at the glass, with the soil and the air inside that range, far above freezing at every minute of the day', () => {
    const [glassLow, glassHigh] = dayRange(ALPINE_CLIMATE, (e) => e.glassTempC);
    expect(glassLow).toBeCloseTo(6, 9);
    expect(glassHigh).toBeCloseTo(12, 9);
    for (const pick of [(e: Environment) => e.substrateTempC, (e: Environment) => e.airTempC, (e: Environment) => e.roomTempC]) {
      const [low, high] = dayRange(ALPINE_CLIMATE, pick);
      expect(low).toBeGreaterThanOrEqual(6 - 1e-9);
      expect(high).toBeLessThanOrEqual(12 + 1e-9);
      expect(low).toBeGreaterThan(0);
    }
    // The soil's thermal mass damps the swing: 9 ± 2.1 °C.
    const [soilLow, soilHigh] = dayRange(ALPINE_CLIMATE, (e) => e.substrateTempC);
    expect(soilLow).toBeCloseTo(6.9, 9);
    expect(soilHigh).toBeCloseTo(11.1, 9);
  });

  it('is the alpine jar’s own: the moss and desert jars keep 18–22 °C exactly', () => {
    expect(ALPINE_JAR.climate).toBe(ALPINE_CLIMATE);
    for (const jar of [CLASSIC_JAR, DESERT_JAR]) {
      expect(jar.climate).toBe(CLASSIC_CLIMATE);
      const [low, high] = dayRange(jar.climate, (e) => e.glassTempC);
      expect(low).toBeCloseTo(18, 9);
      expect(high).toBeCloseTo(22, 9);
      for (const pick of [(e: Environment) => e.substrateTempC, (e: Environment) => e.airTempC]) {
        const [l, h] = dayRange(jar.climate, pick);
        expect(l).toBeGreaterThanOrEqual(18 - 1e-9);
        expect(h).toBeLessThanOrEqual(22 + 1e-9);
      }
    }
  });

  it('saturates with less vapour than the moss jar’s warmer air: about half as much at any hour', () => {
    for (let m = 0; m < DAY; m += HOUR) {
      const cold = saturationVaporUmol(environmentAt(m, sealedIn('window'), ALPINE_CLIMATE).airTempC);
      const warm = saturationVaporUmol(environmentAt(m, sealedIn('window'), CLASSIC_CLIMATE).airTempC);
      expect(cold / warm).toBeGreaterThan(0.45);
      expect(cold / warm).toBeLessThan(0.6);
    }
  });
});

interface Cycle {
  low: number;
  high: number;
  mean: number;
  /** CO₂ change from 06:00 to 18:00, and from 18:00 to 06:00 the next morning (ppm). */
  day: number;
  night: number;
  /** What the plant did over those 24 hours (µmol of CO₂). */
  photosynthesis: number;
  respiration: number;
}

/** Sealed, from 06:00 to 06:00 after `days` days in this light (a new jar starts at 07:00). */
function cycle(jarType: JarTypeId, light: LightLevelName, days: number): Cycle {
  const params = sealedIn(light);
  let s = step(createInitialState({ jarType }), days * DAY - HOUR, params);
  const dawn = s.co2Ppm;
  let dusk = NaN;
  let low = Infinity;
  let high = -Infinity;
  let sum = 0;
  const total = zeroFluxes();
  for (let m = 1; m <= DAY; m++) {
    const r = stepDetailed(s, 1, params);
    s = r.state;
    accumulateFluxes(total, r.fluxes);
    low = Math.min(low, s.co2Ppm);
    high = Math.max(high, s.co2Ppm);
    sum += s.co2Ppm;
    if (m === 12 * HOUR) dusk = s.co2Ppm;
  }
  return {
    low,
    high,
    mean: sum / DAY,
    day: dusk - dawn,
    night: s.co2Ppm - dusk,
    photosynthesis: total.photosynthesis,
    respiration: total.mossRespiration,
  };
}

describe('the cushion plant’s daily cycle', () => {
  it('swings sealed CO₂ by a window between about 508 and 864 ppm (±333 ppm) once settled, against the moss jar’s 625–1386 ppm (±715 ppm)', () => {
    const cold = cycle('alpine', 'window', 30);
    const moss = cycle('classic', 'window', 30);
    expect(cold.low).toBeGreaterThan(500);
    expect(cold.low).toBeLessThan(515);
    expect(cold.high).toBeGreaterThan(855);
    expect(cold.high).toBeLessThan(870);
    expect(cold.day).toBeCloseTo(-333.2, 0);
    expect(cold.night).toBeCloseTo(333.2, 0);
    expect(moss.low).toBeGreaterThan(615);
    expect(moss.low).toBeLessThan(635);
    expect(moss.high).toBeGreaterThan(1375);
    expect(moss.high).toBeLessThan(1395);
    expect(moss.day).toBeCloseTo(-715.5, 0);
    expect(moss.night).toBeCloseTo(715.5, 0);
    expect(cold.high - cold.low).toBeLessThan((moss.high - moss.low) / 2);
  });

  for (const light of ['dim', 'window', 'bright'] as const) {
    it(`swings CO₂ less than the moss jar does at the same light: ${light}`, () => {
      const cold = cycle('alpine', light, 7);
      const moss = cycle('classic', light, 7);
      expect(cold.high - cold.low).toBeLessThan(0.6 * (moss.high - moss.low));
      expect(Math.abs(cold.day)).toBeLessThan(0.6 * Math.abs(moss.day));
      // The cold slows its gas exchange: it fixes and breathes out at most 60 % as much as the moss.
      expect(cold.photosynthesis).toBeLessThan(0.6 * moss.photosynthesis);
      expect(cold.respiration).toBeLessThan(0.6 * moss.respiration);
    });
  }

  it('is in its daily rhythm from its first day by a window, where the moss jar takes about a week', () => {
    const coldFirst = cycle('alpine', 'window', 1);
    const coldSettled = cycle('alpine', 'window', 30);
    const mossFirst = cycle('classic', 'window', 1);
    const mossWeek = cycle('classic', 'window', 7);
    const mossSettled = cycle('classic', 'window', 30);
    expect(Math.abs(coldFirst.mean - coldSettled.mean)).toBeLessThan(2);
    expect(Math.abs(coldFirst.night + coldFirst.day)).toBeLessThan(1); // no net change over its first day
    expect(mossSettled.mean - mossFirst.mean).toBeGreaterThan(80); // the new moss jar climbs about 100 ppm into its rhythm…
    expect(Math.abs(mossWeek.mean - mossSettled.mean)).toBeLessThan(5); // …and is there within the week
    expect(mossSettled.night).toBeCloseTo(715.5, 0);
    expect(mossSettled.day).toBeCloseTo(-715.5, 0);
  });
});
