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
/** Water held in a plant's tissue is weighed, not measured by volume. */
export const UMOL_H2O_PER_GRAM = 1e6 / MOLAR_MASS_H2O; // ≈ 55 509 µmol/g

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

// ─── Desert jar (Phase 5a) ───────────────────────────────────────────────────
//
// PROVISIONAL. Every rate and threshold below is a modelling assumption chosen
// to give a plausible desert jar. None is taken from a source yet, and each is
// listed under "Desert jar assumptions" in the README. The jar itself is the
// same 2 L jar as the moss jar, with the same 500 mL of substrate.

/** PROVISIONAL. Strata, floor up (cm): a thin mineral soil under sand, under a gravel top-dressing. */
export const DESERT_MINERAL_SOIL_CM = 1.2;
export const DESERT_SAND_CM = 4.6;
export const DESERT_GRAVEL_CM = SUBSTRATE_DEPTH_CM - DESERT_MINERAL_SOIL_CM - DESERT_SAND_CM; // ≈ 1.25 cm
/** PROVISIONAL. Pore space of each stratum (volume fraction). */
export const DESERT_MINERAL_SOIL_POROSITY = 0.45;
export const DESERT_SAND_POROSITY = 0.38;
export const DESERT_GRAVEL_POROSITY = 0.4;
/** PROVISIONAL. Water each stratum holds against gravity (volume fraction): far less than the moss jar's peat. */
export const DESERT_MINERAL_SOIL_FIELD_CAPACITY = 0.22;
export const DESERT_SAND_FIELD_CAPACITY = 0.07;
export const DESERT_GRAVEL_FIELD_CAPACITY = 0.03;
/** PROVISIONAL. Water in the substrate when the jar is set up (mm over the bore; field capacity is ≈ 6.2 mm). */
export const DESERT_BASELINE_SOIL_WATER_MM = 4;
/**
 * PROVISIONAL. Moist sand holds its water loosely, so the air over it would
 * saturate: its water activity is 1 − exp(−W / 0.5 mm) (1 mm for moss)…
 */
export const DESERT_SURFACE_DRYING_SCALE_MM = 0.5;
/**
 * PROVISIONAL. …but sand dries at the surface first, and the dry crust slows
 * evaporation from the moist sand beneath it to this share of the moss
 * carpet's exchange with the air. Open, the jar stays near room air: by a
 * window its daily mean humidity is about 62 % against the room's 50 %,
 * peaking near 68 %. Sealed, the air climbs to saturation over a few hours.
 * (0.04 until 0.6.1, which left the open jar at about 79 %.)
 */
export const DESERT_SURFACE_VAPOR_CONDUCTANCE = 0.006;
/** PROVISIONAL. Pouring stops once water stands this deep over the sand (mm), as in the moss jar. */
export const DESERT_MAX_STANDING_WATER_MM = 60;

/** PROVISIONAL. The jar starts open, with room air and no dew. */
export const DESERT_BASELINE_CO2_PPM = 420;
export const DESERT_BASELINE_O2_PPM = 209_500;
export const DESERT_BASELINE_RELATIVE_HUMIDITY = 50;
export const DESERT_BASELINE_CONDENSATE_ML = 0;
/** PROVISIONAL. A few dry leaves on the sand (g dry). */
export const DESERT_BASELINE_DETRITUS_G = 0.3;
/** PROVISIONAL. Decomposers work from this much substrate water… */
export const DESERT_DECOMPOSITION_DRY_LIMIT_MM = 0.5;
/** …and freely above it. The rate itself is the moss jar's. */
export const DESERT_DECOMPOSITION_MOIST_OPTIMUM_MM = 4;
/** PROVISIONAL. Above this relative humidity (%) the jar is too humid for a desert jar. */
export const DESERT_TOO_HUMID_RH = 90;
/** PROVISIONAL. Below this much substrate water (mm) the surface counts as dry, and the woodlouse stays in its burrow. */
export const DESERT_SURFACE_DRY_MM = 1.5;

// The succulent: one small rosette (an Echeveria- or Haworthia-like plant) with CAM photosynthesis.

/** PROVISIONAL. Dry matter of the rosette when the jar is set up (g, as CH₂O). */
export const SUCCULENT_BASELINE_DRY_G = 0.9;
/** PROVISIONAL. Water the leaves hold when full, per gram of dry matter (g): 12 g fresh at 0.9 g dry. */
export const SUCCULENT_WATER_CAPACITY_G_PER_G_DRY = 11.1 / 0.9;
/** PROVISIONAL. Acid the leaves can store overnight, as µmol of CO₂ per gram dry. */
export const SUCCULENT_ACID_CAPACITY_UMOL_PER_G_DRY = 300;
/** PROVISIONAL. Share of the acid store already full at 07:00 on day 1. */
export const SUCCULENT_BASELINE_ACID_FRACTION = 0.6;
/**
 * PROVISIONAL. Self-shading of the rosette, as for the moss carpet: its
 * effective photosynthetic mass is K·(1 − e^(−B/K)), so it grows towards a
 * steady size instead of without limit.
 */
export const SUCCULENT_SIZE_SATURATION_G_DRY = 1.0;
/** PROVISIONAL. Dark CO₂ uptake into acid at saturating CO₂, 20 °C (µmol CO₂ g⁻¹ dry h⁻¹). */
export const SUCCULENT_NIGHT_UPTAKE_MAX = 30;
/** PROVISIONAL. Night uptake is gated off once the light passes this (µmol m⁻² s⁻¹). */
export const SUCCULENT_NIGHT_LIGHT_LIMIT_PPFD = 10;
/** PROVISIONAL. Night uptake's CO₂ response: nothing below Γ, half-saturated this far above it (ppm). */
export const SUCCULENT_NIGHT_CO2_COMPENSATION_PPM = 5;
export const SUCCULENT_NIGHT_CO2_HALF_SATURATION_PPM = 200;
/** PROVISIONAL. Daytime release of stored acid to the sugar-making cycle at full light (µmol CO₂ g⁻¹ dry h⁻¹). */
export const SUCCULENT_DAY_FIXATION_MAX = 60;
/** PROVISIONAL. Release halves when this share of the acid store is left. */
export const SUCCULENT_ACID_HALF_SATURATION_FRACTION = 0.1;
/** PROVISIONAL. The little CO₂ taken straight from the air by day (µmol g⁻¹ dry h⁻¹), mostly late, once the acid is spent. */
export const SUCCULENT_DAY_UPTAKE_MAX = 0.5;
/** PROVISIONAL. Maintenance respiration at 20 °C (µmol CO₂ g⁻¹ dry h⁻¹), lower than the moss's 2.5. */
export const SUCCULENT_RESPIRATION = 1;
/** PROVISIONAL. Leaves are shed into litter about once every two years… */
export const SUCCULENT_TURNOVER_DAYS = 730;
/** …up to 3× faster when the stored water is nearly gone. */
export const SUCCULENT_DROUGHT_SENESCENCE_FACTOR = 2;
/** PROVISIONAL. A parched rosette goes dormant, respiring at this share of its rate. */
export const SUCCULENT_DORMANT_RESPIRATION_FRACTION = 0.1;
/** PROVISIONAL. The rosette is fully active above this share of its water store and stops below the next. */
export const SUCCULENT_HYDRATION_FULL_FRACTION = 0.6;
export const SUCCULENT_HYDRATION_EMPTY_FRACTION = 0.2;
/** PROVISIONAL. Roots refill this share of the store's shortfall per day when the substrate is moist… */
export const SUCCULENT_ROOT_REFILL_PER_DAY = 0.7;
/** …ramping up between these amounts of substrate water (mm). */
export const SUCCULENT_ROOT_DRY_MM = 0.5;
export const SUCCULENT_ROOT_MOIST_MM = 3;
/** PROVISIONAL. Water lost from the leaves per day in perfectly dry air, as a share of the store. */
export const SUCCULENT_TRANSPIRATION_PER_DAY = 0.015;
/** The rosette's height and width at its baseline size, and where it stands (cm from the inner left wall): layout only. */
export const SUCCULENT_HEIGHT_CM = 2.4;
export const SUCCULENT_WIDTH_CM = 3.8;
export const SUCCULENT_X_CM = 2.35;

// The woodlouse: one Armadillo officinalis.

/** One woodlouse, and no springtails. */
export const DESERT_ISOPOD_COUNT = 1;
export const DESERT_SPRINGTAIL_COUNT = 0;
/** PROVISIONAL. Taken as the pill bug's own routine respiration (µmol O₂ h⁻¹). */
export const DESERT_ISOPOD_RESPIRATION_UMOL_PER_HOUR = 0.2;
/**
 * The flat stone on the gravel, and the scrape under its left edge where the
 * woodlouse shelters: the scrape opens at BURROW_X0_CM, slopes down over
 * BURROW_RAMP_CM and runs on under the stone (cm). Layout only; the stone's
 * own volume is left out of the air space.
 */
export const STONE_X0_CM = 5.2;
export const STONE_X1_CM = 8.7;
export const STONE_THICKNESS_CM = 0.75;
export const BURROW_X0_CM = 4.3;
export const BURROW_X1_CM = 6.95;
export const BURROW_DEPTH_CM = 0.55;
export const BURROW_RAMP_CM = 0.7;

// ─── Alpine jar (Phase 5b) ───────────────────────────────────────────────────
//
// PROVISIONAL. Every rate, threshold and temperature below is a modelling
// assumption chosen to give a plausible cool, damp jar, not a sourced value.
// They are listed in the README under "Alpine jar assumptions"; change them
// there too.

/**
 * PROVISIONAL. The alpine jar stands somewhere cool, such as an unheated room:
 * 6–12 °C at the glass, warmest mid-afternoon as in the moss jar, and never
 * near freezing.
 */
export const ALPINE_MEAN_TEMP_C = 9;
export const ALPINE_TEMP_AMPLITUDE_C = 3;
/** PROVISIONAL. The substrate damps the swing by the same share as in the moss jar (1.4 of 2 °C), with the same 2-hour lag. */
export const ALPINE_SUBSTRATE_TEMP_AMPLITUDE_C = 2.1;
/** PROVISIONAL. The cool room's air, met through an open neck: 9 °C and 70 % relative humidity. */
export const ALPINE_ROOM_AIR_TEMP_C = 9;
export const ALPINE_ROOM_AIR_RELATIVE_HUMIDITY = 70;

/** PROVISIONAL. Strata, floor up (cm): gravel, then a gritty mineral soil, then a thin organic layer. */
export const ALPINE_GRAVEL_CM = 1.8;
export const ALPINE_ORGANIC_CM = 0.8;
export const ALPINE_GRIT_CM = SUBSTRATE_DEPTH_CM - ALPINE_GRAVEL_CM - ALPINE_ORGANIC_CM; // ≈ 4.45 cm
/** PROVISIONAL. Pore space of each stratum (volume fraction). */
export const ALPINE_GRAVEL_POROSITY = 0.4;
export const ALPINE_GRIT_POROSITY = 0.42;
export const ALPINE_ORGANIC_POROSITY = 0.7;
/** PROVISIONAL. Water each stratum holds against gravity (volume fraction): the grit drains fast and keeps little. */
export const ALPINE_GRAVEL_FIELD_CAPACITY = 0.04;
export const ALPINE_GRIT_FIELD_CAPACITY = 0.15;
export const ALPINE_ORGANIC_FIELD_CAPACITY = 0.4;
/** PROVISIONAL. Water in the substrate when the jar is set up (mm over the bore; field capacity is ≈ 10.6 mm). */
export const ALPINE_BASELINE_SOIL_WATER_MM = 9;
/** PROVISIONAL. The thin organic layer keeps the surface as damp to the air as the moss jar's (mm). */
export const ALPINE_SURFACE_DRYING_SCALE_MM = 1;
/** PROVISIONAL. Bare grit and a cushion trade vapour with the air half as readily as a moss carpet. */
export const ALPINE_SURFACE_VAPOR_CONDUCTANCE = 0.5;
/** PROVISIONAL. Pouring stops once water stands this deep (mm), as in the moss jar. */
export const ALPINE_MAX_STANDING_WATER_MM = 60;

/** PROVISIONAL. The jar starts sealed, its air humid and a little dew on the glass. */
export const ALPINE_BASELINE_CO2_PPM = 860;
export const ALPINE_BASELINE_O2_PPM = 209_500;
export const ALPINE_BASELINE_RELATIVE_HUMIDITY = 95;
export const ALPINE_BASELINE_CONDENSATE_ML = 0.2;
/** PROVISIONAL. Dead leaves in the cushion and the organic layer (g dry): about what the cold decomposers break down as fast as the cushion sheds. */
export const ALPINE_BASELINE_DETRITUS_G = 1.3;
/** PROVISIONAL. Decomposers work from this much substrate water… */
export const ALPINE_DECOMPOSITION_DRY_LIMIT_MM = 1.5;
/** PROVISIONAL. …and are unrestricted above this (mm). */
export const ALPINE_DECOMPOSITION_MOIST_OPTIMUM_MM = 7;

// The cushion plant: a mossy saxifrage (Saxifraga hypnoides). Its carbon goes
// through the moss's C₃ photosynthesis, respiration and dieback, with these
// rates, and is counted like the moss at 20 % dry matter.

/** PROVISIONAL. Fresh mass of the cushion when the jar is set up (g): 0.8 g dry. */
export const CUSHION_BASELINE_FRESH_G = 4;
/** PROVISIONAL. Gross photosynthesis at saturating light and CO₂, 20 °C (µmol CO₂ g⁻¹ dry h⁻¹). */
export const CUSHION_PHOTOSYNTHESIS_MAX = 40;
/** PROVISIONAL. Self-shading inside the dense cushion: effective mass K·(1 − e^(−B/K)) (g dry). */
export const CUSHION_CANOPY_SATURATION_G_DRY = 1;
/** PROVISIONAL. Light at which photosynthesis is half its maximum (µmol m⁻² s⁻¹). */
export const CUSHION_LIGHT_HALF_SATURATION_PPFD = 120;
/** PROVISIONAL. No net CO₂ fixation below this (ppm)… */
export const CUSHION_CO2_COMPENSATION_PPM = 50;
/** PROVISIONAL. …and half-saturated this far above it (ppm). */
export const CUSHION_CO2_HALF_SATURATION_PPM = 400;
/** PROVISIONAL. Wilting below this much substrate water and fully turgid above the next (mm). */
export const CUSHION_WILTING_POINT_MM = 3;
export const CUSHION_OPTIMAL_SOIL_WATER_MM = 7;
/** PROVISIONAL. Maintenance respiration at 20 °C (µmol CO₂ g⁻¹ dry h⁻¹). */
export const CUSHION_RESPIRATION = 2;
/** PROVISIONAL. Leaves die back into the cushion about once every three years. */
export const CUSHION_TURNOVER_DAYS = 1095;
/** PROVISIONAL. Dieback multiplier at full wilting, and respiration share when dormant, as for the moss. */
export const CUSHION_DROUGHT_SENESCENCE_FACTOR = 2;
export const CUSHION_DORMANT_RESPIRATION_FRACTION = 0.1;
/** The cushion's height and width at its baseline size, and where it stands (cm from the inner left wall): layout only. */
export const CUSHION_HEIGHT_CM = 1.5;
export const CUSHION_WIDTH_CM = 4.2;
export const CUSHION_X_CM = 3.1;

// The animals: springtails only (Folsomia quadrioculata), no woodlice.

/** PROVISIONAL. 36 springtails. */
export const ALPINE_SPRINGTAIL_COUNT = 36;
/** PROVISIONAL. Smaller than the moss jar's springtails, so a little less routine respiration each (µmol O₂ h⁻¹ at 20 °C). */
export const ALPINE_SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR = 0.003;
/** PROVISIONAL. Where they live: 14 on the surface, 16 down in the grit's pores, the other 6 on the glass. */
export const ALPINE_SPRINGTAILS_ON_SURFACE = 14;
export const ALPINE_SPRINGTAILS_IN_SOIL = 16;
/**
 * PROVISIONAL. The springtails' torpor and coma thresholds: in the cold they
 * need less oxygen, so they stay active down to 10 % O₂ (recovering above
 * 11 %) and fall into an anoxic coma only below 1.5 % (recovering above 2.5 %).
 * The moss jar's animals use 12/13 % and 2/3 %.
 */
export const ALPINE_TORPOR_ENTER_O2_PPM = 100_000;
export const ALPINE_TORPOR_EXIT_O2_PPM = 110_000;
export const ALPINE_COMA_ENTER_O2_PPM = 15_000;
export const ALPINE_COMA_EXIT_O2_PPM = 25_000;

/** The lichen-crusted stone on the surface (cm): scenery, with no burrow under it. Layout only. */
export const LICHEN_STONE_X0_CM = 5.9;
export const LICHEN_STONE_X1_CM = 8.85;
export const LICHEN_STONE_HEIGHT_CM = 1.25;
