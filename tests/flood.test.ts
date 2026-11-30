/**
 * Flooding: pouring and syphoning through the neck, the water table, the
 * headspace that standing water displaces, soil-pore asphyxiation, submerged
 * moss, and the boundary bookkeeping that keeps the mass budget closed.
 */
import { describe, expect, it } from 'vitest';
import {
  DIFFUSIVITY_CO2_M2_S,
  FIELD_CAPACITY_MM,
  MAX_STANDING_WATER_MM,
  ML_PER_MM_SOIL_WATER,
  SOIL_WATER_CAPACITY_MM,
  UMOL_H2O_PER_ML,
  ventRatePerMinute,
} from '../src/simulation/constants';
import {
  accumulateFluxes,
  addedWaterMl,
  boundaryLedger,
  createInitialState,
  decomposerMoisture,
  equalizeHeadspace,
  headspaceGasUmol,
  ledgerDrift,
  massLedger,
  mossGasExchange,
  pourWater,
  step,
  stepDetailed,
  syphonWater,
  toInventory,
  validateState,
  zeroFluxes,
  type MassLedger,
  type StepFluxes,
  type TerrariumState,
} from '../src/simulation/engine';
import { hydrologyOf, livingLayer } from '../src/simulation/habitat';
import { independentTotals, randomState, seededRandom, type IndependentTotals } from './helpers';

const DAY = 1440;
const HOUR = 60;
const OPEN = { lightLevel: 1, sealed: false } as const;

/** A settled jar at 07:00 on day 4. */
function settled(): TerrariumState {
  return step(createInitialState(), 3 * DAY);
}

/** Pour `times` × 50 mL, totalling what crossed the neck. */
function pour(state: TerrariumState, times: number, total = zeroFluxes()): { state: TerrariumState; total: StepFluxes } {
  let s = state;
  for (let i = 0; i < times; i++) {
    const r = pourWater(s, 50);
    s = r.state;
    accumulateFluxes(total, r.fluxes);
  }
  return { state: s, total };
}

function expectBalanced(reference: MassLedger, current: MassLedger, boundary: StepFluxes, tolerance: number): void {
  for (const [key, value] of Object.entries(ledgerDrift(reference, current, boundaryLedger(boundary)))) {
    expect(Math.abs(value), key).toBeLessThan(tolerance);
  }
}

/** Independently derived totals (tests/helpers.ts), shifted by what crossed the boundary. */
function expectIndependentlyBalanced(before: IndependentTotals, after: IndependentTotals, f: StepFluxes, tolerance: number): void {
  const water = f.ventWater + f.addedWater;
  const expected = {
    carbonUmol: before.carbonUmol + f.ventCo2,
    hydrogenUmol: before.hydrogenUmol + 2 * water,
    oxygenUmol: before.oxygenUmol + 2 * f.ventCo2 + 2 * f.ventO2 + water,
    massMg: before.massMg + (f.ventCo2 * 44.009 + f.ventO2 * 31.998 + water * 18.015) / 1000,
  };
  for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
    expect(Math.abs(after[key] - expected[key]) / Math.abs(expected[key]), key).toBeLessThan(tolerance);
  }
}

/** Lowest and highest CO₂ over the next day, sampled every 10 minutes. */
function co2Swing(start: TerrariumState): { low: number; high: number; swing: number; end: TerrariumState } {
  let s = start;
  let low = Infinity;
  let high = -Infinity;
  for (let m = 0; m < DAY; m += 10) {
    s = step(s, 10);
    low = Math.min(low, s.co2Ppm);
    high = Math.max(high, s.co2Ppm);
  }
  return { low, high, swing: high - low, end: s };
}

describe('pouring', () => {
  it('moves exactly 50 mL of liquid water across the boundary', () => {
    const s0 = settled();
    const { state: s1, fluxes } = pourWater(s0, 50);
    expect(addedWaterMl(fluxes)).toBeCloseTo(50, 9);
    expect(fluxes.addedWater).toBeCloseTo(50 * UMOL_H2O_PER_ML, 3);
    expect(s1.soilWaterMm - s0.soilWaterMm).toBeCloseTo(50 / ML_PER_MM_SOIL_WATER, 9);
    expect(s1.simTimeMinutes).toBe(s0.simTimeMinutes);
    expectBalanced(massLedger(s0), massLedger(s1), fluxes, 1e-14);
    expectIndependentlyBalanced(independentTotals(s0), independentTotals(s1), fluxes, 1e-14);
  });

  it('tops dry soil up to field capacity before any water table forms', () => {
    const dry = createInitialState({ soilWaterMm: 10 });
    const wetter = pourWater(dry, 50).state;
    expect(wetter.soilWaterMm).toBeCloseTo(10 + 50 / ML_PER_MM_SOIL_WATER, 9);
    expect(hydrologyOf(wetter.soilWaterMm).freeMm).toBe(0);
    expect(wetter.standingWaterMm).toBe(0);
  });

  it('fills the drainage, then the soil pores, then stands on the surface', () => {
    let s = settled();
    const seen: string[] = [hydrologyOf(s.soilWaterMm).stratum];
    let level = hydrologyOf(s.soilWaterMm).levelCm;
    for (let i = 0; i < 6; i++) {
      s = pourWater(s, 50).state;
      const h = hydrologyOf(s.soilWaterMm, s.standingWaterMm);
      expect(h.levelCm).toBeGreaterThan(level);
      level = h.levelCm;
      if (seen.at(-1) !== h.stratum) seen.push(h.stratum);
    }
    expect(seen[0]).toBe('drainage');
    expect(seen.at(-1)).toBe('surface');
    expect(seen.indexOf('soil')).toBeGreaterThan(0);
    // 128 mL saturates the baseline stack; the remaining 172 mL stands 2.4 cm deep.
    expect(s.soilWaterMm).toBe(SOIL_WATER_CAPACITY_MM);
    expect(s.standingWaterMm / 10).toBeCloseTo((300 - (50 - 32) * ML_PER_MM_SOIL_WATER) / 70.88, 2);
  });

  it('pushes the displaced headspace air out of the neck without changing its composition', () => {
    const s0 = pour(settled(), 2).state; // still below the surface
    expect(s0.standingWaterMm).toBe(0);
    expect(s0.headspaceMl).toBe(1500);
    const { state: s1, fluxes } = pourWater(s0, 150);
    expect(s1.standingWaterMm).toBeGreaterThan(0);
    const displacedMl = s1.standingWaterMm * ML_PER_MM_SOIL_WATER;
    expect(s1.headspaceMl).toBeCloseTo(1500 - displacedMl, 9);
    expect(headspaceGasUmol(s1)).toBeCloseTo((62_400 * s1.headspaceMl) / 1500, 6);
    // Mole fractions are untouched: the air leaving is the jar's own air.
    expect(s1.co2Ppm).toBeCloseTo(s0.co2Ppm, 9);
    expect(s1.o2Ppm).toBeCloseTo(s0.o2Ppm, 7);
    expect(s1.relativeHumidity).toBeCloseTo(s0.relativeHumidity, 9);
    // …but the micromoles that left are booked: 41.6 µmol of air per mL displaced.
    const before = toInventory(s0);
    expect(fluxes.ventCo2).toBeCloseTo((-before.co2 * displacedMl) / 1500, 9);
    expect(fluxes.ventO2).toBeCloseTo((-before.o2 * displacedMl) / 1500, 6);
    expect(fluxes.ventWater).toBeLessThan(0);
    expectBalanced(massLedger(s0), massLedger(s1), fluxes, 1e-14);
    expectIndependentlyBalanced(independentTotals(s0), independentTotals(s1), fluxes, 1e-14);
  });

  it(`stops once water stands ${MAX_STANDING_WATER_MM / 10} cm deep`, () => {
    const start = settled();
    const { state, fluxes } = pourWater(start, 5000);
    expect(state.standingWaterMm).toBeCloseTo(MAX_STANDING_WATER_MM, 9);
    expect(addedWaterMl(fluxes)).toBeCloseTo((50 - start.soilWaterMm + MAX_STANDING_WATER_MM) * ML_PER_MM_SOIL_WATER, 6);
    expect(state.headspaceMl).toBeCloseTo(1500 - MAX_STANDING_WATER_MM * ML_PER_MM_SOIL_WATER, 9);
    const again = pourWater(state, 50);
    expect(again.fluxes.addedWater).toBe(0);
    expect(again.state).toEqual(state);
    expect(validateState(state)).toEqual([]);
  });

  it('rejects a volume that is not a finite, non-negative number', () => {
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => pourWater(settled(), bad)).toThrow(RangeError);
      expect(() => syphonWater(settled(), bad)).toThrow(RangeError);
    }
  });
});

describe('syphoning', () => {
  it('draws standing water first, then the water table, and never capillary water', () => {
    const flooded = pour(settled(), 6).state;
    const standing = flooded.standingWaterMm;
    const first = syphonWater(flooded, 50);
    expect(addedWaterMl(first.fluxes)).toBeCloseTo(-50, 9);
    expect(first.state.standingWaterMm).toBeCloseTo(standing - 50 / ML_PER_MM_SOIL_WATER, 9);
    expect(first.state.soilWaterMm).toBe(SOIL_WATER_CAPACITY_MM);

    const drained = syphonWater(first.state, 10_000);
    expect(drained.state.standingWaterMm).toBe(0);
    expect(drained.state.soilWaterMm).toBeCloseTo(FIELD_CAPACITY_MM, 9);
    expect(hydrologyOf(drained.state.soilWaterMm).freeMm).toBeCloseTo(0, 9);
    const nothing = syphonWater(drained.state, 50);
    expect(nothing.fluxes.addedWater).toBe(0);
    expect(nothing.state).toEqual(drained.state);
  });

  it('draws room air back in as the water falls', () => {
    const flooded = pour(settled(), 6).state;
    const { state, fluxes } = syphonWater(flooded, 100);
    const arrivedMl = state.headspaceMl - flooded.headspaceMl;
    expect(arrivedMl).toBeCloseTo(100, 6);
    // Room air: 420 ppm CO₂, 20.95 % O₂ at 41.6 µmol per mL.
    expect(fluxes.ventCo2).toBeCloseTo(420e-6 * 41.6 * arrivedMl, 6);
    expect(fluxes.ventO2).toBeCloseTo(0.2095 * 41.6 * arrivedMl, 4);
    expect(fluxes.ventWater).toBeGreaterThan(0);
    expectBalanced(massLedger(flooded), massLedger(state), fluxes, 1e-14);
    expectIndependentlyBalanced(independentTotals(flooded), independentTotals(state), fluxes, 1e-14);
  });
});

describe('the boundary budget', () => {
  it('closes to 1e-14 across any sequence of pours and syphons', () => {
    const rand = seededRandom(31_337);
    const s0 = settled();
    let s = s0;
    const total = zeroFluxes();
    for (let i = 0; i < 40; i++) {
      const r = rand() < 0.6 ? pourWater(s, rand() * 120) : syphonWater(s, rand() * 120);
      s = r.state;
      accumulateFluxes(total, r.fluxes);
      expect(validateState(s)).toEqual([]);
      expectBalanced(massLedger(s0), massLedger(s), total, 1e-14);
    }
    expectIndependentlyBalanced(independentTotals(s0), independentTotals(s), total, 1e-14);
  });

  it('holds strictly over a sealed day after a flood (< 1e-14), and over a sealed month (< 1e-13)', () => {
    const flooded = pour(settled(), 6).state;
    const sealedLedger = massLedger(flooded);
    let s = flooded;
    for (let m = 0; m < DAY; m++) {
      const r = stepDetailed(s, 1);
      s = r.state;
      expect(r.fluxes.ventCo2 + r.fluxes.ventO2 + r.fluxes.ventWater + r.fluxes.addedWater).toBe(0);
    }
    expectBalanced(sealedLedger, massLedger(s), zeroFluxes(), 1e-14);
    expect(s.headspaceMl).toBe(flooded.headspaceMl); // a sealed jar keeps its air
    for (let d = 1; d < 30; d++) s = step(s, DAY);
    expectBalanced(sealedLedger, massLedger(s), zeroFluxes(), 1e-13);
    expectIndependentlyBalanced(independentTotals(flooded), independentTotals(s), zeroFluxes(), 1e-13);
  });

  it('keeps the budget closed while floods, syphons and the cork come and go at random', () => {
    const rand = seededRandom(77_001);
    for (let trial = 0; trial < 40; trial++) {
      const s0 = randomState(rand);
      const before = independentTotals(s0);
      const reference = massLedger(s0);
      const total = zeroFluxes();
      let s = s0;
      for (let chunk = 0; chunk < 10; chunk++) {
        const roll = rand();
        const r =
          roll < 0.3
            ? pourWater(s, rand() * 200)
            : roll < 0.45
              ? syphonWater(s, rand() * 200)
              : roll < 0.55
                ? equalizeHeadspace(s)
                : stepDetailed(s, 30 + Math.floor(rand() * 240), { lightLevel: rand() * 2, sealed: rand() < 0.5 });
        s = r.state;
        accumulateFluxes(total, r.fluxes);
        expect(validateState(s), `trial ${trial}`).toEqual([]);
      }
      expectBalanced(reference, massLedger(s), total, 1e-11);
      expectIndependentlyBalanced(before, independentTotals(s), total, 1e-11);
    }
  });

  it('settles the air space when the cork moves after evaporation has lowered the flood', () => {
    const flooded = pour(settled(), 6).state;
    // A week open to 50 % RH room air: some standing water evaporates, the sealed-in air space lags.
    const dried = step(flooded, 7 * DAY, OPEN);
    expect(dried.standingWaterMm).toBeLessThan(flooded.standingWaterMm);
    expect(dried.headspaceMl).toBe(flooded.headspaceMl);
    const { state, fluxes } = equalizeHeadspace(dried);
    expect(state.headspaceMl).toBeCloseTo(1500 - dried.standingWaterMm * ML_PER_MM_SOIL_WATER, 9);
    expect(fluxes.ventO2).toBeGreaterThan(0); // room air came in
    expect(fluxes.addedWater).toBe(0);
    expectBalanced(massLedger(dried), massLedger(state), fluxes, 1e-14);
    // A jar that is not flooded is left exactly as it was.
    const dry = settled();
    expect(equalizeHeadspace(dry).state).toEqual(dry);
  });
});

describe('soil-pore asphyxiation', () => {
  it('leaves decomposition untouched up to field capacity and below 80 % pore saturation', () => {
    expect(decomposerMoisture(32)).toBe(1);
    expect(decomposerMoisture(FIELD_CAPACITY_MM)).toBe(1);
    expect(hydrologyOf(42).soilSaturation).toBeLessThan(0.8);
    expect(decomposerMoisture(42)).toBe(1);
  });

  it('chokes the soil half of decomposition off as the pores flood, and the litter half under standing water', () => {
    let last = 1;
    for (let mm = 42; mm <= SOIL_WATER_CAPACITY_MM; mm += 0.25) {
      const d = decomposerMoisture(mm);
      expect(d).toBeLessThanOrEqual(last + 1e-12);
      last = d;
    }
    expect(decomposerMoisture(SOIL_WATER_CAPACITY_MM)).toBeCloseTo(0.5, 12); // only the litter still breathes
    expect(decomposerMoisture(SOIL_WATER_CAPACITY_MM, 0)).toBe(0); // and under water it stops too
  });

  it('halts detrital CO₂ from waterlogged soil and drowned litter', () => {
    const night = step(settled(), 15 * HOUR); // 22:00, no photosynthesis to confuse things
    const dry = stepDetailed(night, 2 * HOUR).fluxes;
    const saturated = stepDetailed(pourWater(night, (50 - night.soilWaterMm) * ML_PER_MM_SOIL_WATER).state, 2 * HOUR).fluxes;
    const flooded = stepDetailed(pour(night, 6).state, 2 * HOUR).fluxes;
    expect(dry.decomposition).toBeGreaterThan(0);
    expect(saturated.decomposition / dry.decomposition).toBeGreaterThan(0.4);
    expect(saturated.decomposition / dry.decomposition).toBeLessThan(0.6);
    expect(flooded.decomposition).toBe(0);
  });
});

describe('submerged moss', () => {
  it('cuts moss gas exchange by 85 % once the carpet is under water', () => {
    expect(mossGasExchange(0)).toBe(1);
    expect(mossGasExchange(1)).toBeCloseTo(0.15, 12);
    const s = settled();
    const layer = livingLayer(s.detritusGrams, s.mossBiomassGrams);
    const deepMm = (layer.canopyTopCm + 0.5) * 10;
    const normal = stepDetailed(s, DAY).fluxes;
    const underWater = createInitialState({
      simTimeMinutes: s.simTimeMinutes,
      co2Ppm: s.co2Ppm,
      o2Ppm: s.o2Ppm,
      relativeHumidity: s.relativeHumidity,
      condensedWaterMl: s.condensedWaterMl,
      mossBiomassGrams: s.mossBiomassGrams,
      detritusGrams: s.detritusGrams,
      soilWaterMm: 50,
      standingWaterMm: deepMm,
    });
    const drowned = stepDetailed(underWater, DAY).fluxes;
    expect(drowned.photosynthesis / normal.photosynthesis).toBeGreaterThan(0.08);
    expect(drowned.photosynthesis / normal.photosynthesis).toBeLessThan(0.2);
    expect(drowned.mossRespiration / normal.mossRespiration).toBeGreaterThan(0.08);
    expect(drowned.mossRespiration / normal.mossRespiration).toBeLessThan(0.2);
  });

  it('damps the daily CO₂/O₂ cycle while it is drowned, and the cycle returns once syphoned', () => {
    const normal = co2Swing(settled());
    const flooded = pour(settled(), 7).state; // ≈ 3 cm of standing water over a 1.65 cm canopy
    expect(flooded.standingWaterMm / 10).toBeGreaterThan(livingLayer(1, 3).canopyTopCm);
    const drowned = co2Swing(flooded);
    expect(drowned.swing).toBeLessThan(normal.swing * 0.3);
    // The O₂ trace mirrors CO₂ mole for mole, so it is damped by exactly as much.

    let recovered = syphonWater(drowned.end, 10_000).state;
    recovered = step(recovered, 5 * DAY);
    expect(co2Swing(recovered).swing).toBeGreaterThan(normal.swing * 0.7);
  });
});

describe('flooded states', () => {
  it('are created saturated beneath their standing water, with that much less air', () => {
    const s = createInitialState({ standingWaterMm: 10 });
    expect(s.soilWaterMm).toBe(SOIL_WATER_CAPACITY_MM);
    expect(s.headspaceMl).toBeCloseTo(1500 - 10 * ML_PER_MM_SOIL_WATER, 9);
    expect(validateState(s)).toEqual([]);
  });

  it('reject impossible combinations', () => {
    const bad: Array<Partial<TerrariumState>> = [
      { standingWaterMm: 5, soilWaterMm: 30 },
      { standingWaterMm: -1 },
      { headspaceMl: 0 },
      { headspaceMl: 1600 },
      { standingWaterMm: 250 },
      { headspaceMl: Number.NaN },
    ];
    for (const overrides of bad) expect(() => createInitialState(overrides), JSON.stringify(overrides)).toThrow(RangeError);
  });

  it('vent faster through the shorter, smaller air column over standing water', () => {
    const full = ventRatePerMinute(DIFFUSIVITY_CO2_M2_S);
    const shallow = ventRatePerMinute(DIFFUSIVITY_CO2_M2_S, 1500 - 1e-9);
    const flooded = ventRatePerMinute(DIFFUSIVITY_CO2_M2_S, 1100);
    expect(shallow).toBeCloseTo(full, 6);
    expect(flooded).toBeGreaterThan(full * 1.5);
    const open = step(pour(settled(), 7).state, 3 * HOUR, OPEN);
    expect(Math.abs(open.co2Ppm - 420)).toBeLessThan(100);
  });
});
