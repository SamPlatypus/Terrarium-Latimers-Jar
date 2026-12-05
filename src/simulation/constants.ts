/**
 * Latimer's Jar — physical constants, gas conversions and biological thresholds.
 *
 * Every number the engine uses lives here so the model can be audited in one
 * place. Derived values are computed (never retyped) so the conversions stay
 * mutually consistent to floating-point precision.
 *
 * Unit conventions used throughout the engine:
 *   time ........ simulated minutes
 *   gases ....... µmol in the headspace (ppm on a 62 400 µmol basis for the full 1.5 L,
 *                 scaled down while standing water takes up part of it)
 *   water ....... µmol H₂O internally; mm (soil), mL (dew) and % RH at the edges
 *   biomass ..... µmol CH₂O (carbohydrate equivalents) internally; grams at the edges
 *   temperature . °C
 */

// ─── Time ────────────────────────────────────────────────────────────────────

export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 1440;

/** Fixed integration step of the engine (simulated minutes). */
export const SIM_DT_MINUTES = 1;
/** Longest interval integrated as a single step; longer requests are subdivided. */
export const MAX_STEP_MINUTES = 1;

/** The default jar is sealed at 07:00 on day 1 (morning dew still on the glass). */
export const BASELINE_CLOCK_MINUTES = 7 * MINUTES_PER_HOUR;

// ─── Universal physical constants ────────────────────────────────────────────

export const GAS_CONSTANT_J_PER_MOL_K = 8.314462618;
export const ZERO_CELSIUS_K = 273.15;
export const STANDARD_PRESSURE_PA = 101_325;
/** Reference state for the gas inventory: 20 °C, 1 atm. */
export const REFERENCE_TEMPERATURE_C = 20;

/**
 * IUPAC abridged standard atomic weights (g/mol). Molar masses are derived from
 * these, so every reaction balances by mass exactly as well as atom-for-atom.
 */
export const ATOMIC_WEIGHT = Object.freeze({ C: 12.011, H: 1.008, O: 15.999 });

export const MOLAR_MASS_CO2 = ATOMIC_WEIGHT.C + 2 * ATOMIC_WEIGHT.O; // 44.009 g/mol
export const MOLAR_MASS_O2 = 2 * ATOMIC_WEIGHT.O; // 31.998 g/mol
export const MOLAR_MASS_H2O = 2 * ATOMIC_WEIGHT.H + ATOMIC_WEIGHT.O; // 18.015 g/mol
/** All organic matter is modelled as carbohydrate equivalents, CH₂O. */
export const MOLAR_MASS_CH2O = ATOMIC_WEIGHT.C + 2 * ATOMIC_WEIGHT.H + ATOMIC_WEIGHT.O; // 30.026 g/mol

/** Density of liquid water at 20 °C (g/mL). */
export const WATER_DENSITY_G_PER_ML = 0.9982;

export const UMOL_H2O_PER_ML = (WATER_DENSITY_G_PER_ML / MOLAR_MASS_H2O) * 1e6; // ≈ 55 409 µmol/mL
export const UMOL_CH2O_PER_GRAM = 1e6 / MOLAR_MASS_CH2O; // ≈ 33 304 µmol/g

// ─── Jar geometry ────────────────────────────────────────────────────────────

/**
 * A 2.0 L cylindrical jar with 1.5 L of air headspace. The remaining 0.5 L is
 * the substrate stack. A 9.5 cm bore makes the 50 mm soil-water capacity a
 * physically plausible ~71 % pore volume for a LECA + coir/peat substrate.
 */
export const JAR_VOLUME_L = 2.0;
export const HEADSPACE_VOLUME_L = 1.5;
export const HEADSPACE_VOLUME_M3 = HEADSPACE_VOLUME_L / 1000; // 0.0015 m³
export const SUBSTRATE_VOLUME_ML = (JAR_VOLUME_L - HEADSPACE_VOLUME_L) * 1000; // 500 mL

export const JAR_INNER_DIAMETER_CM = 9.5;
export const SUBSTRATE_AREA_CM2 = Math.PI * (JAR_INNER_DIAMETER_CM / 2) ** 2; // ≈ 70.88 cm²
export const SUBSTRATE_DEPTH_CM = SUBSTRATE_VOLUME_ML / SUBSTRATE_AREA_CM2; // ≈ 7.05 cm
export const JAR_INNER_HEIGHT_CM = (JAR_VOLUME_L * 1000) / SUBSTRATE_AREA_CM2; // ≈ 28.2 cm

/** Substrate strata, bottom to top (cm). Must sum to SUBSTRATE_DEPTH_CM. */
export const STRATA_CM = Object.freeze({
  drainage: 2.2, // expanded-clay (LECA) false bottom
  mesh: 0.1, // separation mesh
  charcoal: 0.6, // activated-charcoal band
  soil: SUBSTRATE_DEPTH_CM - 2.2 - 0.1 - 0.6, // coir / peat / bark mix (≈ 4.15 cm)
});

// ─── Gas inventory & conversions ─────────────────────────────────────────────

/** N_total: moles of gas in the headspace at 20 °C, 1 atm — 0.0624 mol. */
export const TOTAL_GAS_UMOL = 62_400;
/** 1 ppm = 0.0624 µmol. */
export const UMOL_PER_PPM = TOTAL_GAS_UMOL / 1e6;
/** 1 µmol = 16.0256… ppm (quoted to 4 s.f. as 16.03 ppm). */
export const PPM_PER_UMOL = 1e6 / TOTAL_GAS_UMOL;
/** Ideal-gas cross-check, n = PV/RT at the reference state (≈ 62 357 µmol, 0.07 % below N_total). */
export const IDEAL_GAS_TOTAL_UMOL =
  ((STANDARD_PRESSURE_PA * HEADSPACE_VOLUME_M3) /
    (GAS_CONSTANT_J_PER_MOL_K * (REFERENCE_TEMPERATURE_C + ZERO_CELSIUS_K))) *
  1e6;

/** The full headspace in millilitres. Standing water takes room from it; the air keeps 41.6 µmol per mL. */
export const HEADSPACE_ML = HEADSPACE_VOLUME_L * 1000;
export const AIR_UMOL_PER_ML = TOTAL_GAS_UMOL / HEADSPACE_ML;

export const ppmToUmol = (ppm: number): number => ppm * UMOL_PER_PPM;
export const umolToPpm = (umol: number): number => umol / UMOL_PER_PPM;

export const BASELINE_CO2_PPM = 1000; // ≈ 62.4 µmol
export const BASELINE_O2_PPM = 209_500; // ≈ 13 073 µmol (20.95 %)

// ─── Water pools ─────────────────────────────────────────────────────────────

export const SOIL_WATER_CAPACITY_MM = 50;
export const WILTING_POINT_MM = 8;
export const BASELINE_SOIL_WATER_MM = 32;
/** Soil water is a depth over the substrate surface: 1 mm ≈ 7.09 mL. */
export const ML_PER_MM_SOIL_WATER = SUBSTRATE_AREA_CM2 / 10;
export const UMOL_H2O_PER_MM_SOIL_WATER = ML_PER_MM_SOIL_WATER * UMOL_H2O_PER_ML;

/** Dew on the inner glass never exceeds this; any surplus runs straight down to the soil. */
export const CONDENSATE_MAX_ML = 1.2;
/** Above this film, droplets coalesce and begin to run down the glass. */
export const CONDENSATE_BEADING_ML = 0.5;
/** e-folding time for droplets above the beading threshold to drain into the soil. */
export const CONDENSATE_RUNOFF_TIME_MIN = 45;
export const BASELINE_CONDENSATE_ML = 0.3;
export const BASELINE_RELATIVE_HUMIDITY = 97;

// ─── Hydrology: capillary water, the water table and flooding ───────────────

/**
 * Every stratum shares the substrate's ≈ 71 % porosity, so its pores hold
 * exactly the 50 mm saturation capacity: 354 mL of the 500 mL stack.
 */
export const SUBSTRATE_POROSITY = (SOIL_WATER_CAPACITY_MM * ML_PER_MM_SOIL_WATER) / SUBSTRATE_VOLUME_ML; // ≈ 0.709

/**
 * Field capacity: the water the whole stack holds against gravity (mm). Pour
 * in more and the surplus drains to the bottom, where it stands as a water
 * table that rises through the clay balls, the charcoal and the soil.
 */
export const FIELD_CAPACITY_MM = 25;

const DRAINAGE_FIELD_CAPACITY = 0.08;
const CHARCOAL_FIELD_CAPACITY = 0.25;
/**
 * Field capacity of each stratum as a volumetric fraction. Coarse clay balls
 * drain almost dry and charcoal keeps a little; the coir/peat soil holds the
 * rest of the 25 mm (≈ 52 % by volume, 74 % of its pore space).
 */
export const STRATA_FIELD_CAPACITY = Object.freeze({
  drainage: DRAINAGE_FIELD_CAPACITY,
  mesh: 0,
  charcoal: CHARCOAL_FIELD_CAPACITY,
  soil:
    (FIELD_CAPACITY_MM / 10 - DRAINAGE_FIELD_CAPACITY * STRATA_CM.drainage - CHARCOAL_FIELD_CAPACITY * STRATA_CM.charcoal) /
    STRATA_CM.soil,
});

/** Soil microbes begin to suffocate once this share of the soil's pores is water-filled; at 1 the soil is anoxic. */
export const SOIL_ANOXIA_ONSET_SATURATION = 0.8;
/** Half of decomposer activity is in the soil; the rest is in the leaf litter lying on it. */
export const SOIL_DECOMPOSER_SHARE = 0.5;
/** O₂ diffuses ~10 000× slower through water (2 × 10⁻⁵ cm² s⁻¹) than through air. */
export const DIFFUSIVITY_O2_IN_WATER_M2_S = 2.0e-9;
/** Under water, moss trades CO₂ and O₂ only through that slow diffusion: 85 % less exchange. */
export const SUBMERGED_GAS_EXCHANGE_REDUCTION = 0.85;

/** One pour or syphon from the drawer moves this much water (mL). */
export const POUR_INCREMENT_ML = 50;
/** Pouring stops once water stands this deep over the soil (mm); the jar keeps 72 % of its air. */
export const MAX_STANDING_WATER_MM = 60;

// ─── Humidity & vapour exchange ──────────────────────────────────────────────

/** Magnus–Tetens saturation vapour pressure over water (Alduchov & Eskridge 1996). */
export const MAGNUS_A_PA = 610.94;
export const MAGNUS_B = 17.625;
export const MAGNUS_C_DEG = 243.04;

/**
 * Vapour exchange conductances, expressed as the fraction of the headspace
 * saturation deficit closed per minute. The air reaches equilibrium with the
 * glass in ~15 s and with the moss/soil surface in ~1 min — far faster than
 * the 1-minute step, which is why the engine integrates them implicitly.
 */
export const SURFACE_VAPOR_EXCHANGE_PER_MIN = 1.0;
export const GLASS_VAPOR_EXCHANGE_PER_MIN = 4.0;
/**
 * The bulk air is mixed by the same convection that carries vapour, so its
 * temperature is the conductance-weighted mean of the glass and the substrate.
 */
export const AIR_GLASS_WEIGHT =
  GLASS_VAPOR_EXCHANGE_PER_MIN / (GLASS_VAPOR_EXCHANGE_PER_MIN + SURFACE_VAPOR_EXCHANGE_PER_MIN);
/** Surface water activity a_w = 1 − exp(−W / scale): ≈ 1 when moist, → 0 as the soil dries out. */
export const SURFACE_DRYING_SCALE_MM = 1.0;

// ─── Thermal forcing (a pure function of the time of day) ────────────────────

/** Room temperature swings 18–22 °C, peaking mid-afternoon. The glass tracks the room. */
export const ROOM_MEAN_TEMP_C = 20;
export const ROOM_TEMP_AMPLITUDE_C = 2;
export const ROOM_TEMP_PEAK_PHASE = 0.625; // 15:00
/** The substrate's thermal mass damps and delays the swing: glass is warmer by day, cooler by night. */
export const SUBSTRATE_TEMP_AMPLITUDE_C = 1.4;
export const SUBSTRATE_TEMP_LAG_PHASE = 2 / 24; // 2 hours

// ─── Light ───────────────────────────────────────────────────────────────────

export const SUNRISE_PHASE = 0.25; // 06:00
export const SUNSET_PHASE = 0.75; // 18:00
/** Noon photon flux of bright indirect window light (µmol photons m⁻² s⁻¹). */
export const PEAK_PPFD = 150;

/**
 * Light-placement presets: multipliers on the daylight curve. Below roughly
 * 0.45 the moss can no longer fix as much carbon as the jar respires, so a
 * "dim" jar settles at ~1 % CO₂ and a dark one slowly suffocates.
 */
export const LIGHT_LEVELS = Object.freeze({
  dark: 0,
  dim: 0.5,
  window: 1,
  bright: 1.8,
});
export type LightLevelName = keyof typeof LIGHT_LEVELS;

// ─── Moss (carpet moss, e.g. Hypnum) ─────────────────────────────────────────

export const BASELINE_MOSS_FRESH_G = 3.0;
/** 3.0 g fresh ≈ 0.6 g dry. */
export const MOSS_DRY_MATTER_FRACTION = 0.2;
/** Water held in moss tissue per µmol of dry CH₂O (≈ 6.67 µmol); it moves with the biomass. */
export const MOSS_TISSUE_WATER_PER_CH2O =
  ((1 - MOSS_DRY_MATTER_FRACTION) / MOSS_DRY_MATTER_FRACTION) * (MOLAR_MASS_CH2O / MOLAR_MASS_H2O);

/** Gross photosynthesis at saturating light and CO₂, 20 °C (µmol CO₂ g⁻¹ dry h⁻¹). */
export const MOSS_PHOTOSYNTHESIS_MAX = 53;
/** Self-shading: effective photosynthetic mass = K·(1 − e^(−B/K)). */
export const MOSS_CANOPY_SATURATION_G_DRY = 1.5;
export const LIGHT_HALF_SATURATION_PPFD = 100;
/** CO₂ compensation floor: the moss fixes nothing below this. */
export const CO2_COMPENSATION_PPM = 60;
/** Half-saturation of fixation, measured above Γ*. */
export const CO2_HALF_SATURATION_PPM = 500;
/** Below the wilting point the moss desiccates; it is fully turgid above this. */
export const MOSS_OPTIMAL_SOIL_WATER_MM = 20;

/** Dark (maintenance) respiration at 20 °C (µmol CO₂ g⁻¹ dry h⁻¹). */
export const MOSS_RESPIRATION = 2.5;
/** Lower stems die back into litter; living mass turns over about once a year. */
export const MOSS_TURNOVER_DAYS = 365;
/** Senescence multiplier at full desiccation: rate × (1 + factor × drought). */
export const MOSS_DROUGHT_SENESCENCE_FACTOR = 2;
/** A desiccated moss goes dormant, respiring at this fraction of its hydrated rate. */
export const MOSS_DORMANT_RESPIRATION_FRACTION = 0.1;

// ─── Detritus & decomposers ──────────────────────────────────────────────────

export const BASELINE_DETRITUS_G = 1.0;
/** First-order microbial decay of moss litter at 20 °C (moss litter is notoriously recalcitrant). */
export const DECOMPOSITION_RATE_PER_DAY = 0.0012825;
/** Microbial activity ramps up from this soil water… */
export const DECOMPOSITION_DRY_LIMIT_MM = 2;
/** …is unrestricted above this, and chokes off as the pores flood (SOIL_ANOXIA_ONSET_SATURATION). */
export const DECOMPOSITION_MOIST_OPTIMUM_MM = 14;

// ─── Fauna (2 isopods and 30 springtails; isopods can drown in a flood) ──────

export const BASELINE_ISOPOD_COUNT = 2;
export const BASELINE_SPRINGTAIL_COUNT = 30;
/** Routine respiration at 20 °C, µmol O₂ per animal per hour (≈ 25 mg isopod, ≈ 0.07 mg springtail). */
export const ISOPOD_RESPIRATION_UMOL_PER_HOUR = 0.2;
export const SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR = 0.004;
/** Detritivores feed on litter; intake (and so respiration) halves at this much detritus. */
export const FAUNA_FOOD_HALF_SATURATION_G = 0.05;
/** Metabolic depression during hypoxic torpor. Aerobic metabolism stops in an anoxic coma. */
export const TORPOR_METABOLIC_FACTOR = 0.3;
/**
 * A pill bug kept under water this long (fauna minutes) drowns, for good.
 * Provisional modelling assumption: terrestrial isopods are thought to tolerate
 * submersion for hours, but the exact figure still needs a scientific source.
 */
export const ISOPOD_DROWNING_MINUTES = 120;

// ─── Temperature & oxygen sensitivity ────────────────────────────────────────

export const Q10_PHOTOSYNTHESIS = 1.5;
export const Q10_MOSS_RESPIRATION = 2.0;
export const Q10_DECOMPOSITION = 2.2;
export const Q10_FAUNA = 2.0;

/**
 * Apparent O₂ half-saturation of each aerobic process (ppm). Rates are
 * normalised to 1 at BASELINE_O2_PPM and fall towards zero as O₂ is exhausted.
 */
export const MOSS_O2_HALF_SATURATION_PPM = 20_000;
export const MICROBE_O2_HALF_SATURATION_PPM = 30_000;
export const FAUNA_O2_HALF_SATURATION_PPM = 15_000;

// ─── Health thresholds (O₂, with hysteresis) ─────────────────────────────────

/** Isopods and springtails become torpid below 12 % O₂ and recover above 13 %. */
export const HYPOXIC_TORPOR_ENTER_O2_PPM = 120_000;
export const HYPOXIC_TORPOR_EXIT_O2_PPM = 130_000;
/** Below 2 % O₂ the animals fall into an anoxic coma, recovering once O₂ is back above 3 %. */
export const LETHAL_ANOXIA_ENTER_O2_PPM = 20_000;
export const LETHAL_ANOXIA_EXIT_O2_PPM = 30_000;

// ─── Room air and the unsealed jar ───────────────────────────────────────────

/** The room the jar stands in, as seen through an open mouth. */
export const ROOM_AIR_TEMP_C = 20;
export const ROOM_AIR_CO2_PPM = 420;
export const ROOM_AIR_O2_PPM = 209_500;
export const ROOM_AIR_RELATIVE_HUMIDITY = 50;

/** With the cork out the whole 9.5 cm bore is open: ≈ 70 cm². */
export const NECK_APERTURE_AREA_CM2 = SUBSTRATE_AREA_CM2;
export const HEADSPACE_HEIGHT_CM = JAR_INNER_HEIGHT_CM - SUBSTRATE_DEPTH_CM; // ≈ 21.2 cm
export const NECK_LENGTH_CM = 1.0;
/** Gas leaving the moss must diffuse up the whole air column and out through the neck. */
export const VENT_PATH_LENGTH_CM = HEADSPACE_HEIGHT_CM + NECK_LENGTH_CM; // ≈ 22.2 cm

/** Binary diffusion coefficients in air at 20 °C, 1 atm (m² s⁻¹). */
export const DIFFUSIVITY_CO2_M2_S = 1.6e-5;
export const DIFFUSIVITY_O2_M2_S = 2.0e-5;
export const DIFFUSIVITY_H2O_M2_S = 2.5e-5;

/**
 * Fick's first law through the open neck, lumped over the air column:
 * F = D·A·(c_room − c_jar)/L. Dividing by the headspace volume gives each gas a
 * relaxation rate D·A/(L·V). Returned per minute.
 */
export function ventRatePerMinute(diffusivityM2PerS: number, headspaceMl: number = HEADSPACE_ML): number {
  const areaM2 = NECK_APERTURE_AREA_CM2 / 1e4;
  // Standing water shortens the air column (and so the path) and shrinks the volume.
  const pathCm = headspaceMl === HEADSPACE_ML ? VENT_PATH_LENGTH_CM : headspaceMl / SUBSTRATE_AREA_CM2 + NECK_LENGTH_CM;
  const volumeM3 = headspaceMl === HEADSPACE_ML ? HEADSPACE_VOLUME_M3 : headspaceMl / 1e6;
  return ((diffusivityM2PerS * areaM2) / ((pathCm / 100) * volumeM3)) * MINUTES_PER_HOUR;
}

export const VENT_RATE_CO2_PER_MIN = ventRatePerMinute(DIFFUSIVITY_CO2_M2_S); // τ ≈ 49 min
export const VENT_RATE_O2_PER_MIN = ventRatePerMinute(DIFFUSIVITY_O2_M2_S); // τ ≈ 39 min
export const VENT_RATE_H2O_PER_MIN = ventRatePerMinute(DIFFUSIVITY_H2O_M2_S); // τ ≈ 31 min
