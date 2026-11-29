/**
 * The unsealed jar: Fick's-law exchange with room air through the open neck,
 * and the bookkeeping that keeps the mass budget closed across that boundary.
 */
import { describe, expect, it } from 'vitest';
import {
  DIFFUSIVITY_CO2_M2_S,
  DIFFUSIVITY_H2O_M2_S,
  DIFFUSIVITY_O2_M2_S,
  MOLAR_MASS_H2O,
  PPM_PER_UMOL,
  VENT_RATE_CO2_PER_MIN,
  VENT_RATE_H2O_PER_MIN,
  VENT_RATE_O2_PER_MIN,
  WILTING_POINT_MM,
} from '../src/simulation/constants';
import {
  accumulateFluxes,
  boundaryLedger,
  createInitialState,
  ledgerDrift,
  massLedger,
  step,
  stepDetailed,
  validateState,
  zeroFluxes,
  type StepFluxes,
  type TerrariumState,
} from '../src/simulation/engine';
import { expectConserved, independentTotals, randomState, seededRandom, type IndependentTotals } from './helpers';

const DAY = 1440;
const HOUR = 60;
const OPEN = { lightLevel: 1, sealed: false } as const;
const CLOSED = { lightLevel: 1, sealed: true } as const;

/** A settled jar at 02:00 on day 11, when overnight CO₂ is high. */
function settledNight(): TerrariumState {
  return step(createInitialState(), 10 * DAY - 7 * HOUR + 2 * HOUR);
}

/** Independent totals shifted by what crossed the boundary. */
function plusBoundary(before: IndependentTotals, f: StepFluxes): IndependentTotals {
  return {
    carbonUmol: before.carbonUmol + f.ventCo2,
    hydrogenUmol: before.hydrogenUmol + 2 * f.ventWater,
    oxygenUmol: before.oxygenUmol + 2 * f.ventCo2 + 2 * f.ventO2 + f.ventWater,
    co2PlusO2Ppm: before.co2PlusO2Ppm + (f.ventCo2 + f.ventO2) * PPM_PER_UMOL,
    massMg: before.massMg + (f.ventCo2 * 44.009 + f.ventO2 * 31.998 + f.ventWater * 18.015) / 1000,
  };
}

describe("Fick's-law exchange rates", () => {
  it('derive from D·A/(L·V) through the ~70 cm² neck and the 22 cm air column', () => {
    const areaM2 = (Math.PI * 0.0475 ** 2) as number; // 9.5 cm bore
    const lengthM = 0.282 - 0.0705 + 0.01; // headspace height + neck
    const volumeM3 = 0.0015;
    for (const [rate, diffusivity] of [
      [VENT_RATE_CO2_PER_MIN, DIFFUSIVITY_CO2_M2_S],
      [VENT_RATE_O2_PER_MIN, DIFFUSIVITY_O2_M2_S],
      [VENT_RATE_H2O_PER_MIN, DIFFUSIVITY_H2O_M2_S],
    ] as const) {
      expect(rate).toBeCloseTo(((diffusivity * areaM2) / (lengthM * volumeM3)) * 60, 4);
    }
    expect(areaM2 * 1e4).toBeCloseTo(70, -1);
  });

  it('equilibrate gases over hours: τ(CO₂) ≈ 49 min, water vapour fastest', () => {
    const tauCo2 = 1 / VENT_RATE_CO2_PER_MIN;
    expect(tauCo2).toBeGreaterThan(40);
    expect(tauCo2).toBeLessThan(60);
    expect(VENT_RATE_H2O_PER_MIN).toBeGreaterThan(VENT_RATE_O2_PER_MIN);
    expect(VENT_RATE_O2_PER_MIN).toBeGreaterThan(VENT_RATE_CO2_PER_MIN);
  });
});

describe('sealed boundary', () => {
  it('exchanges nothing while the cork is in', () => {
    const { fluxes } = stepDetailed(createInitialState(), 3 * DAY, CLOSED);
    expect(fluxes.ventCo2).toBe(0);
    expect(fluxes.ventO2).toBe(0);
    expect(fluxes.ventWater).toBe(0);
    expect(step(createInitialState(), DAY, CLOSED)).toEqual(step(createInitialState(), DAY));
  });

  it('rejects a seal that is not a boolean', () => {
    expect(() => step(createInitialState(), 1, { lightLevel: 1, sealed: 'no' as unknown as boolean })).toThrow(RangeError);
  });
});

describe('unsealing', () => {
  it('vents CO₂ towards 420 ppm gradually, over several hours', () => {
    const start = settledNight();
    expect(start.co2Ppm).toBeGreaterThan(1000);
    const gap = start.co2Ppm - 420;
    const afterOneHour = step(start, HOUR, OPEN);
    const covered = (start.co2Ppm - afterOneHour.co2Ppm) / gap;
    expect(covered).toBeGreaterThan(0.45); // well under way…
    expect(covered).toBeLessThan(0.85); // …but not instant
    const afterThreeHours = step(start, 3 * HOUR, OPEN);
    expect(Math.abs(afterThreeHours.co2Ppm - 420)).toBeLessThan(100);
  });

  it('brings O₂ to the room’s 20.95 %', () => {
    const open = step(settledNight(), 6 * HOUR, OPEN);
    expect(Math.abs(open.o2Ppm - 209_500)).toBeLessThan(300);
  });

  it('loses water vapour to the 50 % RH room and slowly dries the soil', () => {
    let s = createInitialState();
    const total = zeroFluxes();
    let previous = s.soilWaterMm;
    for (let d = 0; d < 30; d++) {
      const r = stepDetailed(s, DAY, OPEN);
      s = r.state;
      accumulateFluxes(total, r.fluxes);
      expect(s.soilWaterMm).toBeLessThan(previous); // a little drier every day
      previous = s.soilWaterMm;
    }
    const lostGrams = (-total.ventWater * MOLAR_MASS_H2O) / 1e6;
    expect(lostGrams).toBeGreaterThan(10); // ~0.5 g a day
    expect(lostGrams).toBeLessThan(40);
    expect(32 - s.soilWaterMm).toBeGreaterThan(1);
  });

  it('desiccates past the wilting point if left open long enough', () => {
    const s = step(createInitialState(), 365 * DAY, OPEN);
    expect(s.soilWaterMm).toBeLessThan(WILTING_POINT_MM);
    expect(s.mossBiomassGrams).toBeLessThan(1.5);
    expect(validateState(s)).toEqual([]);
  });

  it('closes the mass budget across the open neck to ~1e-15', () => {
    const s0 = settledNight();
    const before = massLedger(s0);
    const independentBefore = independentTotals(s0);
    const total = zeroFluxes();
    let s = s0;
    for (let i = 0; i < 10 * 24; i++) {
      const r = stepDetailed(s, HOUR, OPEN);
      s = r.state;
      accumulateFluxes(total, r.fluxes);
    }
    const after = massLedger(s);
    // Without the boundary term the totals have clearly moved…
    expect(Math.abs(ledgerDrift(before, after).carbonUmol)).toBeGreaterThan(1e-5);
    // …and with it, nothing is unaccounted for.
    for (const value of Object.values(ledgerDrift(before, after, boundaryLedger(total)))) {
      expect(Math.abs(value)).toBeLessThan(1e-11);
    }
    expectConserved(plusBoundary(independentBefore, total), independentTotals(s), 1e-11);
  });

  it('restores strict conservation once re-sealed, and the jar recovers', () => {
    const vented = step(settledNight(), 2 * DAY, OPEN);
    const sealedLedger = massLedger(vented);
    const independentSealed = independentTotals(vented);
    let s = vented;
    let co2Sum = 0;
    for (let d = 0; d < 60; d++) {
      const r = stepDetailed(s, DAY, CLOSED);
      s = r.state;
      expect(r.fluxes.ventCo2 + r.fluxes.ventO2 + r.fluxes.ventWater).toBe(0);
    }
    for (let m = 0; m < DAY; m += 10) {
      s = step(s, 10, CLOSED);
      co2Sum += s.co2Ppm;
    }
    for (const value of Object.values(ledgerDrift(sealedLedger, massLedger(s)))) {
      expect(Math.abs(value)).toBeLessThan(1e-11);
    }
    expectConserved(independentSealed, independentTotals(s), 1e-11);
    const co2Mean = co2Sum / (DAY / 10);
    expect(co2Mean).toBeGreaterThan(800);
    expect(co2Mean).toBeLessThan(1300);
  });

  it('keeps the budget closed while the cork goes in and out at random', () => {
    const rand = seededRandom(424_242);
    for (let trial = 0; trial < 60; trial++) {
      const s0 = randomState(rand);
      const before = independentTotals(s0);
      const total = zeroFluxes();
      let s = s0;
      for (let chunk = 0; chunk < 12; chunk++) {
        const params = { lightLevel: rand() * 2, sealed: rand() < 0.5 };
        const r = stepDetailed(s, 30 + Math.floor(rand() * 240), params);
        s = r.state;
        accumulateFluxes(total, r.fluxes);
        expect(validateState(s), `trial ${trial}`).toEqual([]);
      }
      expectConserved(plusBoundary(before, total), independentTotals(s), 1e-11);
    }
  });
});
