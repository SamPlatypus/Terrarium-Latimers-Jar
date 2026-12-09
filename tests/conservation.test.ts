/**
 * Mass-conservation verification.
 *
 * Three independent lines of evidence:
 *  1. The stoichiometry table balances C, H, O atoms and mass for every reaction.
 *  2. Totals re-derived from the public state with literal physical constants
 *     (tests/helpers.ts — not the engine's own tables) stay fixed over long runs,
 *     in every light regime and from hundreds of random starting states.
 *  3. The fluxes the engine reports reconcile exactly with the pool changes.
 */
import { describe, expect, it } from 'vitest';
import { MOSS_TISSUE_WATER_PER_CH2O } from '../src/simulation/constants';
import {
  POOL_COMPOSITION,
  POOL_MOLAR_MASS,
  POOL_NAMES,
  REACTION_NAMES,
  STOICHIOMETRY,
  createInitialState,
  ledgerDrift,
  massLedger,
  step,
  stepDetailed,
  toInventory,
  validateState,
  type TerrariumState,
} from '../src/simulation/engine';
import { expectConserved, independentTotals, randomState, seededRandom } from './helpers';

const DAY = 1440;

describe('stoichiometry', () => {
  for (const reaction of REACTION_NAMES) {
    it(`${reaction} balances C, H and O atoms and mass`, () => {
      const coefs = STOICHIOMETRY[reaction];
      let carbon = 0;
      let hydrogen = 0;
      let oxygen = 0;
      let mass = 0;
      for (const pool of POOL_NAMES) {
        const coef = coefs[pool] ?? 0;
        carbon += coef * POOL_COMPOSITION[pool].C;
        hydrogen += coef * POOL_COMPOSITION[pool].H;
        oxygen += coef * POOL_COMPOSITION[pool].O;
        mass += coef * POOL_MOLAR_MASS[pool];
      }
      expect(Math.abs(carbon)).toBeLessThan(1e-12);
      expect(Math.abs(hydrogen)).toBeLessThan(1e-12);
      expect(Math.abs(oxygen)).toBeLessThan(1e-12);
      expect(Math.abs(mass)).toBeLessThan(1e-10);
    });

    it(`${reaction} is equimolar in CO₂ (free, or held as acid) and O₂ (Δ(CO₂ + acid) ≡ −ΔO₂)`, () => {
      const coefs = STOICHIOMETRY[reaction];
      expect((coefs.co2 ?? 0) + (coefs.storedAcid ?? 0) + (coefs.o2 ?? 0)).toBe(0);
    });
  }

  it('lets the succulent take CO₂ from the air at night without giving O₂ back, and give O₂ back by day without taking CO₂', () => {
    expect(STOICHIOMETRY.camUptake.co2).toBe(-1);
    expect(STOICHIOMETRY.camUptake.o2 ?? 0).toBe(0);
    expect(STOICHIOMETRY.acidFixation.o2).toBe(1);
    expect(STOICHIOMETRY.acidFixation.co2 ?? 0).toBe(0);
    // Over a full cycle, night uptake then day fixation, CO₂ and O₂ trade one for one.
    const cycle = (pool: 'co2' | 'o2' | 'storedAcid'): number =>
      (STOICHIOMETRY.camUptake[pool] ?? 0) + (STOICHIOMETRY.acidFixation[pool] ?? 0);
    expect(cycle('co2') + cycle('o2')).toBe(0);
    expect(cycle('storedAcid')).toBe(0);
  });

  it('counts living moss at fresh weight: 5 g per g of dry CH₂O', () => {
    expect(POOL_MOLAR_MASS.mossCH2O / POOL_MOLAR_MASS.detritusCH2O).toBeCloseTo(5, 12);
  });
});

describe('conversions', () => {
  it('maps the public state onto the molar inventory without loss', () => {
    const s = createInitialState();
    const inv = toInventory(s);
    expect(inv.co2).toBeCloseTo(62.4, 9);
    expect(inv.mossCH2O).toBeCloseTo((0.6 / 30.026) * 1e6, 6);
    expect(inv.detritusCH2O).toBeCloseTo((1.0 / 30.026) * 1e6, 6);
    // The engine's ledger and the independent derivation agree.
    const ledger = massLedger(s);
    const independent = independentTotals(s);
    expect(ledger.carbonUmol).toBeCloseTo(independent.carbonUmol, 6);
    expect(ledger.hydrogenUmol / independent.hydrogenUmol).toBeCloseTo(1, 12);
    expect(ledger.oxygenUmol / independent.oxygenUmol).toBeCloseTo(1, 12);
    expect(ledger.reactiveMassMg / independent.massMg).toBeCloseTo(1, 12);
  });
});

describe('single step', () => {
  it('conserves every total to ~1e-15', () => {
    const s0 = createInitialState();
    const s1 = step(s0);
    expectConserved(independentTotals(s0), independentTotals(s1), 1e-14);
    const drift = ledgerDrift(massLedger(s0), massLedger(s1));
    for (const value of Object.values(drift)) expect(Math.abs(value)).toBeLessThan(1e-14);
  });

  it('keeps CO₂ + O₂ fixed at every step: ΔCO₂ ≡ −ΔO₂', () => {
    let s = createInitialState();
    const sum0 = s.co2Ppm + s.o2Ppm;
    for (let i = 0; i < 3 * DAY; i++) {
      const next = step(s);
      const dCo2 = next.co2Ppm - s.co2Ppm;
      const dO2 = next.o2Ppm - s.o2Ppm;
      expect(Math.abs(dCo2 + dO2)).toBeLessThan(1e-9);
      s = next;
    }
    expect(Math.abs(s.co2Ppm + s.o2Ppm - sum0)).toBeLessThan(1e-8);
  });
});

describe('long runs', () => {
  const regimes: Array<[string, number]> = [
    ['window light', 1],
    ['bright light', 1.8],
    ['dim light', 0.5],
    ['darkness (runs to anoxia)', 0],
  ];

  for (const [label, lightLevel] of regimes) {
    it(`conserves mass over a simulated year in ${label}`, () => {
      const s0 = createInitialState();
      const before = independentTotals(s0);
      let s: TerrariumState = s0;
      for (let d = 0; d < 365; d++) {
        s = step(s, DAY, { lightLevel });
        expect(validateState(s)).toEqual([]);
      }
      expectConserved(before, independentTotals(s), 1e-11);
      const drift = ledgerDrift(massLedger(s0), massLedger(s));
      for (const value of Object.values(drift)) expect(Math.abs(value)).toBeLessThan(1e-11);
    });
  }

  it('conserves mass across 30 days of one-minute steps (state round-trip every step)', () => {
    const s0 = createInitialState();
    let s = s0;
    for (let i = 0; i < 30 * DAY; i++) s = step(s);
    expectConserved(independentTotals(s0), independentTotals(s), 1e-11);
  });

  it('conserves mass when the light changes from step to step', () => {
    const rand = seededRandom(7);
    const s0 = createInitialState();
    let s = s0;
    for (let i = 0; i < 4000; i++) s = step(s, 7 + Math.floor(rand() * 90), { lightLevel: rand() * 2 });
    expectConserved(independentTotals(s0), independentTotals(s), 1e-11);
  });
});

describe('random starting states', () => {
  it('conserves mass and stays valid from 200 random jars', () => {
    const rand = seededRandom(20_261_129);
    for (let trial = 0; trial < 200; trial++) {
      const s0 = randomState(rand);
      const lightLevel = [0, 0.5, 1, 1.8][trial % 4]!;
      let s = s0;
      for (let chunk = 0; chunk < 8; chunk++) {
        s = step(s, 360, { lightLevel });
        const problems = validateState(s);
        expect(problems, `trial ${trial}: ${problems.join('; ')}`).toEqual([]);
      }
      expectConserved(independentTotals(s0), independentTotals(s), 1e-11);
    }
  });

  it('never drives a pool negative, even from empty or near-empty pools', () => {
    const extremes: Array<Partial<TerrariumState>> = [
      { detritusGrams: 0 },
      { detritusGrams: 1e-12, isopodCount: 5, springtailCount: 99 },
      { mossBiomassGrams: 0 },
      { co2Ppm: 0 },
      { o2Ppm: 0, co2Ppm: 210_000 },
      { soilWaterMm: 0, condensedWaterMl: 0, relativeHumidity: 0 },
      { soilWaterMm: 1e-9, relativeHumidity: 0, condensedWaterMl: 0 },
      { soilWaterMm: 50, condensedWaterMl: 1.2, relativeHumidity: 100 },
    ];
    for (const overrides of extremes) {
      const s0 = createInitialState(overrides);
      let s = s0;
      for (let i = 0; i < 2 * DAY; i += 15) {
        s = step(s, 15);
        expect(validateState(s), JSON.stringify(overrides)).toEqual([]);
      }
      expectConserved(independentTotals(s0), independentTotals(s), 1e-11);
    }
  });
});

describe('flux accounting', () => {
  it('reports fluxes that reconcile exactly with the change in every pool', () => {
    const s0 = createInitialState();
    const { state: s1, fluxes: f } = stepDetailed(s0, 2 * DAY);
    const a = toInventory(s0);
    const b = toInventory(s1);
    const close = (actual: number, expected: number): void => {
      expect(Math.abs(actual - expected)).toBeLessThan(1e-6 * Math.max(1, Math.abs(expected)));
    };
    const respired = f.mossRespiration + f.decomposition + f.faunaRespiration;

    close(b.co2 - a.co2, respired - f.photosynthesis);
    close(b.o2 - a.o2, f.photosynthesis - respired);
    close(b.mossCH2O - a.mossCH2O, f.photosynthesis - f.mossRespiration - f.senescence);
    close(b.detritusCH2O - a.detritusCH2O, f.senescence - f.decomposition - f.faunaRespiration);
    close(b.vapor - a.vapor, f.evaporation - f.condensation);
    close(b.condensate - a.condensate, f.condensation - f.runoff);
    const tissue = MOSS_TISSUE_WATER_PER_CH2O;
    close(
      b.soilWater - a.soilWater,
      -f.evaporation +
        f.runoff -
        (1 + tissue) * f.photosynthesis +
        (1 + tissue) * f.mossRespiration +
        tissue * f.senescence +
        f.decomposition +
        f.faunaRespiration,
    );
    expect(f.minutes).toBe(2 * DAY);
  });
});
