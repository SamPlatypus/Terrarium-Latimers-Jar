import { expect } from 'vitest';
import { PPM_PER_UMOL } from '../src/simulation/constants';
import {
  airTemperatureC,
  boundaryLedger,
  classifyHealth,
  createInitialState,
  jarOf,
  ledgerDrift,
  massLedger,
  saturationVaporUmol,
  type HealthStatus,
  type StepFluxes,
  type TerrariumState,
} from '../src/simulation/engine';

/** Deterministic PRNG (mulberry32) so property-style tests are reproducible. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Conserved totals re-derived from the public state with literal physical
 * constants — deliberately independent of the engine's own conversion tables.
 */
export interface IndependentTotals {
  carbonUmol: number;
  hydrogenUmol: number;
  oxygenUmol: number;
  co2PlusO2Ppm: number;
  massMg: number;
}

export function independentTotals(s: TerrariumState): IndependentTotals {
  // N_total = 62 400 µmol in the full 1.5 L; standing water leaves less air (and less room for vapour).
  const airShare = s.headspaceMl / 1500;
  const umolPerPpm = (62_400 * airShare) / 1e6;
  const mlPerMm = (Math.PI * 4.75 ** 2) / 10; // 9.5 cm bore
  const waterUmolPerMl = (0.9982 / 18.015) * 1e6;

  const co2 = s.co2Ppm * umolPerPpm;
  const o2 = s.o2Ppm * umolPerPpm;
  const vapor = (s.relativeHumidity / 100) * saturationVaporUmol(airTemperatureC(s.dayNightPhase, jarOf(s).climate)) * airShare;
  // Water in the substrate's pores plus any standing on it.
  const soil = (s.soilWaterMm + s.standingWaterMm) * mlPerMm * waterUmolPerMl;
  const dew = s.condensedWaterMl * waterUmolPerMl;
  const mossDryUmol = ((s.mossBiomassGrams * 0.2) / 30.026) * 1e6; // CH₂O in 20 % dry matter
  const mossTissueWaterUmol = ((s.mossBiomassGrams * 0.8) / 18.015) * 1e6; // the other 80 %
  const detritusUmol = (s.detritusGrams / 30.026) * 1e6;
  // The succulent (desert jar; all zero in the moss jar): dry matter as CH₂O, the
  // water in its leaves, and the CO₂ it holds as acid (one C and two O per µmol).
  const succulentDryUmol = (s.succulentDryGrams / 30.026) * 1e6;
  const leafWaterUmol = (s.succulentWaterGrams / 18.015) * 1e6;
  const acid = s.storedAcidUmol;

  const water = vapor + soil + dew + mossTissueWaterUmol + leafWaterUmol;
  const organic = mossDryUmol + detritusUmol + succulentDryUmol;
  return {
    carbonUmol: co2 + acid + organic,
    hydrogenUmol: 2 * water + 2 * organic,
    oxygenUmol: 2 * co2 + 2 * acid + 2 * o2 + water + organic,
    co2PlusO2Ppm: s.co2Ppm + s.o2Ppm + acid / umolPerPpm,
    massMg: ((co2 + acid) * 44.009 + o2 * 31.998 + water * 18.015 + organic * 30.026) / 1000,
  };
}

/** Assert every conserved total matches to a relative tolerance (absolute near zero). */
export function expectConserved(before: IndependentTotals, after: IndependentTotals, relTol: number): void {
  for (const key of Object.keys(before) as Array<keyof IndependentTotals>) {
    const a = before[key];
    const b = after[key];
    const scale = Math.max(Math.abs(a), 1);
    expect(Math.abs(b - a) / scale, `${key}: ${a} → ${b}`).toBeLessThanOrEqual(relTol);
  }
}

/** Independent totals shifted by what crossed the neck: gases, and water poured in or syphoned out. */
export function plusBoundary(before: IndependentTotals, f: StepFluxes): IndependentTotals {
  const water = f.ventWater + f.addedWater;
  return {
    carbonUmol: before.carbonUmol + f.ventCo2,
    hydrogenUmol: before.hydrogenUmol + 2 * water,
    oxygenUmol: before.oxygenUmol + 2 * f.ventCo2 + 2 * f.ventO2 + water,
    co2PlusO2Ppm: before.co2PlusO2Ppm + (f.ventCo2 + f.ventO2) * PPM_PER_UMOL,
    massMg: before.massMg + (f.ventCo2 * 44.009 + f.ventO2 * 31.998 + water * 18.015) / 1000,
  };
}

export function expectLedgerClosed(reference: TerrariumState, now: TerrariumState, boundary: StepFluxes, tolerance: number): void {
  for (const [key, value] of Object.entries(ledgerDrift(massLedger(reference), massLedger(now), boundaryLedger(boundary)))) {
    expect(Math.abs(value), key).toBeLessThan(tolerance);
  }
}

/** A random but valid terrarium, spanning far beyond the baseline. */
export function randomState(rand: () => number): TerrariumState {
  const o2Ppm = rand() * 250_000;
  const health: HealthStatus = classifyHealth(o2Ppm);
  return createInitialState({
    simTimeMinutes: Math.floor(rand() * 10 * 1440),
    co2Ppm: rand() < 0.1 ? 0 : rand() * 60_000,
    o2Ppm,
    soilWaterMm: rand() < 0.1 ? 0 : rand() * 50,
    relativeHumidity: rand() * 100,
    condensedWaterMl: rand() * 1.2,
    mossBiomassGrams: rand() < 0.1 ? 0 : rand() * 10,
    detritusGrams: rand() < 0.1 ? 0 : rand() * 5,
    isopodCount: Math.floor(rand() * 6),
    springtailCount: Math.floor(rand() * 100),
    healthStatus: health,
  });
}
