/**
 * Soil-pore hydrology: capillary water up to field capacity, then a water
 * table rising from the clay-ball drainage through the soil to standing water.
 */
import { describe, expect, it } from 'vitest';
import {
  BASELINE_SOIL_WATER_MM,
  FIELD_CAPACITY_MM,
  ML_PER_MM_SOIL_WATER,
  SOIL_WATER_CAPACITY_MM,
  STRATA_CM,
  SUBSTRATE_DEPTH_CM,
  SUBSTRATE_POROSITY,
  SUBSTRATE_VOLUME_ML,
} from '../src/simulation/constants';
import {
  HYDRAULIC_STRATA,
  freeWaterForTableCm,
  headspaceForStanding,
  hydrologyOf,
  livingLayer,
  soilAeration,
  soilPoreSaturation,
  splitBedWater,
  submergedFraction,
  waterTableHeightCm,
} from '../src/simulation/habitat';

const BORE_CM2 = Math.PI * 4.75 ** 2; // 9.5 cm bore, independently of the engine
const POUR_MM = 50 / ML_PER_MM_SOIL_WATER; // +50 mL as a depth over the bore

describe('pore space', () => {
  it('gives every stratum the same ≈ 71 % porosity, so the stack holds exactly 50 mm', () => {
    expect(SUBSTRATE_POROSITY).toBeCloseTo(0.709, 3);
    const poreMl = HYDRAULIC_STRATA.reduce((sum, s) => sum + s.porosity * s.thicknessCm * BORE_CM2, 0);
    expect(poreMl / SUBSTRATE_VOLUME_ML).toBeCloseTo(SUBSTRATE_POROSITY, 9);
    expect((poreMl / BORE_CM2) * 10).toBeCloseTo(SOIL_WATER_CAPACITY_MM, 9);
  });

  it('stacks drainage, mesh, charcoal and soil from the floor to the surface', () => {
    expect(HYDRAULIC_STRATA.map((s) => s.name)).toEqual(['drainage', 'mesh', 'charcoal', 'soil']);
    expect(HYDRAULIC_STRATA[0]!.bottomCm).toBe(0);
    for (let i = 1; i < HYDRAULIC_STRATA.length; i++) {
      expect(HYDRAULIC_STRATA[i]!.bottomCm).toBeCloseTo(HYDRAULIC_STRATA[i - 1]!.topCm, 12);
    }
    expect(HYDRAULIC_STRATA.at(-1)!.topCm).toBeCloseTo(SUBSTRATE_DEPTH_CM, 12);
  });

  it('holds 25 mm against gravity at field capacity, most of it in the soil', () => {
    const fc = HYDRAULIC_STRATA.reduce((sum, s) => sum + s.fieldCapacity * s.thicknessCm * 10, 0);
    expect(fc).toBeCloseTo(FIELD_CAPACITY_MM, 12);
    const soil = HYDRAULIC_STRATA.at(-1)!;
    expect(soil.fieldCapacity).toBeGreaterThan(0.45);
    expect(soil.fieldCapacity).toBeLessThan(soil.porosity);
    // At field capacity the soil is under the 80 % saturation at which it starts to suffocate.
    expect(soilPoreSaturation(FIELD_CAPACITY_MM)).toBeCloseTo(soil.fieldCapacity / soil.porosity, 12);
    expect(soilPoreSaturation(FIELD_CAPACITY_MM)).toBeLessThan(0.8);
    // The drained pores of all four strata are exactly the water between field capacity and saturation.
    const free = HYDRAULIC_STRATA.reduce((sum, s) => sum + s.freeCapacityMm, 0);
    expect(free).toBeCloseTo(SOIL_WATER_CAPACITY_MM - FIELD_CAPACITY_MM, 12);
  });
});

describe('the water table', () => {
  it('keeps a shallow reservoir in the clay balls of the baseline jar', () => {
    const h = hydrologyOf(BASELINE_SOIL_WATER_MM);
    expect(h.stratum).toBe('drainage');
    expect(h.capillaryMm).toBe(FIELD_CAPACITY_MM);
    expect(h.freeMm).toBeCloseTo(BASELINE_SOIL_WATER_MM - FIELD_CAPACITY_MM, 12);
    expect(h.tableCm).toBeCloseTo((7 / 10 / (SUBSTRATE_POROSITY - 0.08)), 9);
    expect(h.tableCm).toBeLessThan(STRATA_CM.drainage);
    expect(h.levelCm).toBeCloseTo(h.tableCm - SUBSTRATE_DEPTH_CM, 12);
    expect(h.standingCm).toBe(0);
  });

  it('has no table at all below field capacity: the water is all capillary', () => {
    for (const mm of [0, 8, 20, FIELD_CAPACITY_MM]) {
      const h = hydrologyOf(mm);
      expect(h.freeMm).toBe(0);
      expect(h.capillaryMm).toBe(mm);
      expect(h.stratum).toBe('none');
      expect(h.levelCm).toBe(-SUBSTRATE_DEPTH_CM);
    }
  });

  it('rises 1.12 cm in the clay balls for every 50 mL poured past field capacity', () => {
    const h = hydrologyOf(FIELD_CAPACITY_MM + POUR_MM);
    // 50 mL spread over the bore through the clay balls' drained pores (φ − θ_fc = 0.629).
    expect(h.tableCm).toBeCloseTo(50 / (BORE_CM2 * (SUBSTRATE_POROSITY - 0.08)), 6);
    expect(h.tableCm).toBeCloseTo(1.122, 3);
    expect(h.freeMl).toBeCloseTo(50, 9);
  });

  it('fills the drainage first, then the mesh and charcoal, then the soil pores, then the surface', () => {
    const order = ['none', 'drainage', 'mesh', 'charcoal', 'soil', 'surface'];
    let soil = FIELD_CAPACITY_MM;
    let standing = 0;
    let lastRank = 0;
    let lastLevel = hydrologyOf(soil).levelCm;
    const seen: string[] = [];
    for (let pour = 0; pour < 12; pour++) {
      const split = splitBedWater(soil + standing + POUR_MM / 5); // 10 mL at a time
      soil = split.soilWaterMm;
      standing = split.standingWaterMm;
      const h = hydrologyOf(soil, standing);
      const rank = order.indexOf(h.stratum);
      expect(rank).toBeGreaterThanOrEqual(lastRank);
      expect(h.levelCm).toBeGreaterThan(lastLevel);
      lastRank = rank;
      lastLevel = h.levelCm;
      if (seen.at(-1) !== h.stratum) seen.push(h.stratum);
    }
    for (let pour = 0; pour < 40; pour++) {
      const split = splitBedWater(soil + standing + POUR_MM);
      soil = split.soilWaterMm;
      standing = split.standingWaterMm;
      const h = hydrologyOf(soil, standing);
      expect(order.indexOf(h.stratum)).toBeGreaterThanOrEqual(lastRank);
      expect(h.levelCm).toBeGreaterThan(lastLevel);
      lastRank = order.indexOf(h.stratum);
      lastLevel = h.levelCm;
      if (seen.at(-1) !== h.stratum) seen.push(h.stratum);
    }
    expect(seen).toEqual(['drainage', 'mesh', 'charcoal', 'soil', 'surface']);
  });

  it('needs 177 mL past field capacity to saturate the stack, then 70.9 mL per centimetre of standing water', () => {
    const toSaturate = (SOIL_WATER_CAPACITY_MM - FIELD_CAPACITY_MM) * ML_PER_MM_SOIL_WATER;
    expect(toSaturate).toBeCloseTo(177.2, 1);
    expect(hydrologyOf(SOIL_WATER_CAPACITY_MM).levelCm).toBeCloseTo(0, 12);
    const flooded = hydrologyOf(SOIL_WATER_CAPACITY_MM, 10);
    expect(flooded.stratum).toBe('surface');
    expect(flooded.standingCm).toBe(1);
    expect(flooded.standingMl).toBeCloseTo(BORE_CM2, 9);
    expect(flooded.standingMl).toBeCloseTo(70.9, 1);
    expect(flooded.levelCm).toBe(1);
    expect(flooded.soilSaturation).toBe(1);
  });

  it('inverts exactly: the free water for a table height gives back that height', () => {
    for (let mm = 0; mm <= SOIL_WATER_CAPACITY_MM - FIELD_CAPACITY_MM; mm += 0.37) {
      const height = waterTableHeightCm(mm);
      expect(freeWaterForTableCm(height)).toBeCloseTo(mm, 9);
    }
    expect(waterTableHeightCm(1e6)).toBe(SUBSTRATE_DEPTH_CM);
  });

  it('splits bed water into substrate and standing water at saturation', () => {
    expect(splitBedWater(30)).toEqual({ soilWaterMm: 30, standingWaterMm: 0 });
    expect(splitBedWater(62.5)).toEqual({ soilWaterMm: 50, standingWaterMm: 12.5 });
    expect(splitBedWater(-1)).toEqual({ soilWaterMm: 0, standingWaterMm: 0 });
  });

  it('takes the room standing water needs from the headspace', () => {
    expect(headspaceForStanding(0)).toBe(1500);
    expect(headspaceForStanding(10)).toBeCloseTo(1500 - BORE_CM2, 9);
  });
});

describe('pore saturation and aeration', () => {
  it('saturates the soil linearly as the table climbs through it', () => {
    const soil = HYDRAULIC_STRATA.at(-1)!;
    const atBottom = FIELD_CAPACITY_MM + freeWaterForTableCm(soil.bottomCm);
    const atMiddle = FIELD_CAPACITY_MM + freeWaterForTableCm((soil.bottomCm + soil.topCm) / 2);
    const fc = soil.fieldCapacity / soil.porosity;
    expect(soilPoreSaturation(atBottom)).toBeCloseTo(fc, 12);
    expect(soilPoreSaturation(atMiddle)).toBeCloseTo((fc + 1) / 2, 12);
    expect(soilPoreSaturation(SOIL_WATER_CAPACITY_MM)).toBeCloseTo(1, 12);
  });

  it('chokes soil respiration off above 80 % saturation, to nothing when every pore is flooded', () => {
    expect(soilAeration(BASELINE_SOIL_WATER_MM)).toBe(1);
    expect(soilAeration(FIELD_CAPACITY_MM)).toBe(1);
    let last = 1;
    let crossed = false;
    for (let mm = FIELD_CAPACITY_MM; mm <= SOIL_WATER_CAPACITY_MM; mm += 0.05) {
      const a = soilAeration(mm);
      expect(a).toBeLessThanOrEqual(last + 1e-12);
      if (soilPoreSaturation(mm) <= 0.8) expect(a).toBe(1);
      else crossed = true;
      last = a;
    }
    expect(crossed).toBe(true);
    expect(soilAeration(SOIL_WATER_CAPACITY_MM)).toBe(0);
  });
});

describe('the living layer', () => {
  it('stacks litter, moss base, typical top and the tallest cushion', () => {
    const layer = livingLayer(1, 3);
    expect(layer.litterCm).toBeCloseTo(0.44, 9);
    expect(layer.mossBaseCm).toBeLessThan(layer.litterTopCm);
    expect(layer.litterTopCm).toBeLessThan(layer.mossTopCm);
    expect(layer.mossTopCm).toBeLessThan(layer.canopyTopCm);
    expect(layer.canopyTopCm).toBeCloseTo(layer.mossBaseCm + 1.25 * 1.2 * 0.9375, 9);
  });

  it('measures how much of a band lies under water', () => {
    expect(submergedFraction(-1, 0, 1)).toBe(0);
    expect(submergedFraction(0.25, 0, 1)).toBe(0.25);
    expect(submergedFraction(3, 0, 1)).toBe(1);
    expect(submergedFraction(1, 1, 1)).toBe(1);
  });
});
