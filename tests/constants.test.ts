import { describe, expect, it } from 'vitest';
import * as C from '../src/simulation/constants';
import { saturationVaporPressurePa, saturationVaporUmol } from '../src/simulation/engine';

describe('gas inventory and conversions', () => {
  it('holds N_total = 0.0624 mol in the 1.5 L headspace', () => {
    expect(C.HEADSPACE_VOLUME_M3).toBe(0.0015);
    expect(C.TOTAL_GAS_UMOL).toBe(62_400);
  });

  it('agrees with the ideal-gas law at 20 °C and 1 atm to within 0.1 %', () => {
    // n = PV/RT = 101 325 Pa × 0.0015 m³ / (8.314 J mol⁻¹ K⁻¹ × 293.15 K) ≈ 0.062357 mol
    expect(C.IDEAL_GAS_TOTAL_UMOL).toBeCloseTo(62_357, 0);
    expect(Math.abs(C.IDEAL_GAS_TOTAL_UMOL - C.TOTAL_GAS_UMOL) / C.TOTAL_GAS_UMOL).toBeLessThan(1e-3);
  });

  it('uses 1 µmol = 16.03 ppm and 1 ppm = 0.0624 µmol', () => {
    expect(C.PPM_PER_UMOL).toBeCloseTo(16.03, 2);
    expect(C.UMOL_PER_PPM).toBeCloseTo(0.0624, 12);
    expect(C.PPM_PER_UMOL * C.UMOL_PER_PPM).toBeCloseTo(1, 14);
  });

  it('places the baseline atmosphere at ~62.4 µmol CO₂ and ~13 070 µmol O₂', () => {
    expect(C.ppmToUmol(C.BASELINE_CO2_PPM)).toBeCloseTo(62.4, 10);
    expect(C.ppmToUmol(C.BASELINE_O2_PPM)).toBeCloseTo(13_072.8, 6);
    expect(Math.abs(C.ppmToUmol(C.BASELINE_O2_PPM) - 13_070) / 13_070).toBeLessThan(1e-3);
    expect(C.BASELINE_O2_PPM / 1e4).toBeCloseTo(20.95, 10);
  });

  it('round-trips ppm ↔ µmol to machine precision', () => {
    for (const ppm of [0, 1e-6, 1, 45, 1000, 123_456.789, 209_500, 1e6]) {
      const back = C.umolToPpm(C.ppmToUmol(ppm));
      expect(Math.abs(back - ppm)).toBeLessThanOrEqual(Math.max(ppm, 1) * 4 * Number.EPSILON);
    }
  });
});

describe('stoichiometric molar masses', () => {
  it('derives every molar mass from the same atomic weights', () => {
    expect(C.MOLAR_MASS_CO2).toBeCloseTo(44.009, 10);
    expect(C.MOLAR_MASS_O2).toBeCloseTo(31.998, 10);
    expect(C.MOLAR_MASS_H2O).toBeCloseTo(18.015, 10);
    expect(C.MOLAR_MASS_CH2O).toBeCloseTo(30.026, 10);
  });

  it('balances photosynthesis by mass: CO₂ + H₂O = CH₂O + O₂', () => {
    const reactants = C.MOLAR_MASS_CO2 + C.MOLAR_MASS_H2O;
    const products = C.MOLAR_MASS_CH2O + C.MOLAR_MASS_O2;
    expect(Math.abs(reactants - products)).toBeLessThan(1e-12);
  });
});

describe('jar geometry', () => {
  it('is a 2.0 L jar with 1.5 L of headspace above 0.5 L of substrate', () => {
    expect(C.SUBSTRATE_VOLUME_ML).toBeCloseTo(500, 10);
    expect(C.SUBSTRATE_AREA_CM2 * C.JAR_INNER_HEIGHT_CM).toBeCloseTo(2000, 8);
    expect(C.SUBSTRATE_AREA_CM2 * C.SUBSTRATE_DEPTH_CM).toBeCloseTo(500, 8);
  });

  it('stacks the strata to exactly the substrate depth', () => {
    const total = C.STRATA_CM.drainage + C.STRATA_CM.mesh + C.STRATA_CM.charcoal + C.STRATA_CM.soil;
    expect(total).toBeCloseTo(C.SUBSTRATE_DEPTH_CM, 12);
    expect(C.STRATA_CM.soil).toBeGreaterThan(0);
  });

  it('makes the 50 mm soil-water capacity a physically possible pore volume', () => {
    const capacityMl = C.SOIL_WATER_CAPACITY_MM * C.ML_PER_MM_SOIL_WATER;
    const porosity = capacityMl / C.SUBSTRATE_VOLUME_ML;
    expect(porosity).toBeGreaterThan(0.5);
    expect(porosity).toBeLessThan(0.8); // a LECA + coir/peat mix
  });
});

describe('water and humidity', () => {
  it('orders the soil-water landmarks: wilting point < baseline < capacity', () => {
    expect(C.WILTING_POINT_MM).toBe(8);
    expect(C.SOIL_WATER_CAPACITY_MM).toBe(50);
    expect(C.BASELINE_SOIL_WATER_MM).toBeGreaterThan(C.WILTING_POINT_MM);
    expect(C.BASELINE_SOIL_WATER_MM).toBeLessThan(C.SOIL_WATER_CAPACITY_MM);
  });

  it('lets dew bead and run before it reaches the 1.2 mL ceiling', () => {
    expect(C.CONDENSATE_MAX_ML).toBe(1.2);
    expect(C.CONDENSATE_BEADING_ML).toBeLessThan(C.CONDENSATE_MAX_ML);
    expect(C.BASELINE_CONDENSATE_ML).toBeLessThanOrEqual(C.CONDENSATE_MAX_ML);
  });

  it('computes saturation vapour pressure of ~2.34 kPa at 20 °C', () => {
    expect(saturationVaporPressurePa(20) / 1000).toBeCloseTo(2.33, 1);
    expect(saturationVaporPressurePa(0)).toBeCloseTo(610.94, 6);
    expect(saturationVaporPressurePa(25)).toBeGreaterThan(saturationVaporPressurePa(20));
  });

  it('saturates the headspace with ~1436 µmol (≈ 25.9 mg) of vapour at 20 °C', () => {
    const umol = saturationVaporUmol(20);
    expect(umol).toBeGreaterThan(1420);
    expect(umol).toBeLessThan(1450);
    expect((umol * C.MOLAR_MASS_H2O) / 1000).toBeCloseTo(25.9, 0);
  });

  it('weights the bulk air temperature towards the fast-exchanging glass', () => {
    expect(C.AIR_GLASS_WEIGHT).toBeCloseTo(0.8, 12);
  });
});

describe('biology', () => {
  it('starts the moss at 3.0 g fresh ≈ 0.6 g dry', () => {
    expect(C.BASELINE_MOSS_FRESH_G * C.MOSS_DRY_MATTER_FRACTION).toBeCloseTo(0.6, 12);
  });

  it('stores 4 g of tissue water per g of dry moss', () => {
    const waterGramsPerDryGram = (C.MOSS_TISSUE_WATER_PER_CH2O * C.MOLAR_MASS_H2O) / C.MOLAR_MASS_CH2O;
    expect(waterGramsPerDryGram).toBeCloseTo(4, 12);
  });

  it('fixes the fauna at 2 isopods and 30 springtails', () => {
    expect(C.BASELINE_ISOPOD_COUNT).toBe(2);
    expect(C.BASELINE_SPRINGTAIL_COUNT).toBe(30);
  });

  it('orders the O₂ thresholds with hysteresis bands below the baseline atmosphere', () => {
    expect(C.LETHAL_ANOXIA_ENTER_O2_PPM).toBeLessThan(C.LETHAL_ANOXIA_EXIT_O2_PPM);
    expect(C.LETHAL_ANOXIA_EXIT_O2_PPM).toBeLessThan(C.HYPOXIC_TORPOR_ENTER_O2_PPM);
    expect(C.HYPOXIC_TORPOR_ENTER_O2_PPM).toBeLessThan(C.HYPOXIC_TORPOR_EXIT_O2_PPM);
    expect(C.HYPOXIC_TORPOR_EXIT_O2_PPM).toBeLessThan(C.BASELINE_O2_PPM);
  });

  it('keeps the photocompensation point well below the baseline CO₂', () => {
    expect(C.CO2_COMPENSATION_PPM).toBeGreaterThan(0);
    expect(C.CO2_COMPENSATION_PPM).toBeLessThan(C.BASELINE_CO2_PPM / 10);
  });

  it('runs the day/night clock from midnight through noon', () => {
    expect(C.SUNRISE_PHASE).toBeLessThan(0.5);
    expect(C.SUNSET_PHASE).toBeGreaterThan(0.5);
    expect((C.SUNRISE_PHASE + C.SUNSET_PHASE) / 2).toBeCloseTo(0.5, 12);
    expect(C.BASELINE_CLOCK_MINUTES).toBe(420);
  });
});
