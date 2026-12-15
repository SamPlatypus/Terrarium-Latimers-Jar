/**
 * Latimer's Jar — jar types.
 *
 * Everything that makes one kind of jar differ from another lives here: the
 * jar and its substrate layers (porosity, field capacity), the plant and its
 * rates, which animals live in it and how many, and how a fresh jar starts —
 * its gases, its water, its lid and where it stands. The engine, the fauna,
 * the renderer, the HUD and the save validator read a jar's type from its
 * state and take every jar-specific number from its definition.
 *
 * The classic moss jar is built from the constants the app has always used,
 * so it is the same jar it always was (tests/classic-regression.test.ts holds
 * it to version 0.5.2 bit for bit). Its definition only refers to them.
 *
 * Adding a type is mostly data: a new entry with its strata, a plant using one
 * of the plant models the engine knows (C₃ photosynthesis, as in the moss
 * carpet and the alpine cushion plant, or a CAM succulent), its animals, its
 * climate and its starting values. What is code: a new plant model, a new
 * animal behaviour, and drawing anything new. Every type so far shares the
 * same 2 L jar; the jar size is recorded here, but a type with a different jar
 * would also need the renderer and the gas basis to read it.
 */
import {
  ALPINE_BASELINE_CO2_PPM,
  ALPINE_BASELINE_CONDENSATE_ML,
  ALPINE_BASELINE_DETRITUS_G,
  ALPINE_BASELINE_O2_PPM,
  ALPINE_BASELINE_RELATIVE_HUMIDITY,
  ALPINE_BASELINE_SOIL_WATER_MM,
  ALPINE_DECOMPOSITION_DRY_LIMIT_MM,
  ALPINE_DECOMPOSITION_MOIST_OPTIMUM_MM,
  ALPINE_COMA_ENTER_O2_PPM,
  ALPINE_COMA_EXIT_O2_PPM,
  ALPINE_GRAVEL_CM,
  ALPINE_GRAVEL_FIELD_CAPACITY,
  ALPINE_GRAVEL_POROSITY,
  ALPINE_GRIT_CM,
  ALPINE_GRIT_FIELD_CAPACITY,
  ALPINE_GRIT_POROSITY,
  ALPINE_MAX_STANDING_WATER_MM,
  ALPINE_MEAN_TEMP_C,
  ALPINE_ORGANIC_CM,
  ALPINE_ORGANIC_FIELD_CAPACITY,
  ALPINE_ORGANIC_POROSITY,
  ALPINE_ROOM_AIR_RELATIVE_HUMIDITY,
  ALPINE_ROOM_AIR_TEMP_C,
  ALPINE_SPRINGTAILS_IN_SOIL,
  ALPINE_SPRINGTAILS_ON_SURFACE,
  ALPINE_SPRINGTAIL_COUNT,
  ALPINE_SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR,
  ALPINE_SUBSTRATE_TEMP_AMPLITUDE_C,
  ALPINE_SURFACE_DRYING_SCALE_MM,
  ALPINE_SURFACE_VAPOR_CONDUCTANCE,
  ALPINE_TEMP_AMPLITUDE_C,
  ALPINE_TORPOR_ENTER_O2_PPM,
  ALPINE_TORPOR_EXIT_O2_PPM,
  BASELINE_CO2_PPM,
  BASELINE_CONDENSATE_ML,
  BASELINE_DETRITUS_G,
  BASELINE_ISOPOD_COUNT,
  BASELINE_MOSS_FRESH_G,
  BASELINE_O2_PPM,
  BASELINE_RELATIVE_HUMIDITY,
  BASELINE_SOIL_WATER_MM,
  BASELINE_SPRINGTAIL_COUNT,
  BURROW_DEPTH_CM,
  BURROW_RAMP_CM,
  BURROW_X0_CM,
  BURROW_X1_CM,
  CO2_COMPENSATION_PPM,
  CO2_HALF_SATURATION_PPM,
  CUSHION_BASELINE_FRESH_G,
  CUSHION_CANOPY_SATURATION_G_DRY,
  CUSHION_CO2_COMPENSATION_PPM,
  CUSHION_CO2_HALF_SATURATION_PPM,
  CUSHION_DORMANT_RESPIRATION_FRACTION,
  CUSHION_DROUGHT_SENESCENCE_FACTOR,
  CUSHION_HEIGHT_CM,
  CUSHION_LIGHT_HALF_SATURATION_PPFD,
  CUSHION_OPTIMAL_SOIL_WATER_MM,
  CUSHION_PHOTOSYNTHESIS_MAX,
  CUSHION_RESPIRATION,
  CUSHION_TURNOVER_DAYS,
  CUSHION_WIDTH_CM,
  CUSHION_WILTING_POINT_MM,
  CUSHION_X_CM,
  DECOMPOSITION_DRY_LIMIT_MM,
  DECOMPOSITION_MOIST_OPTIMUM_MM,
  DECOMPOSITION_RATE_PER_DAY,
  DESERT_BASELINE_CO2_PPM,
  DESERT_BASELINE_CONDENSATE_ML,
  DESERT_BASELINE_DETRITUS_G,
  DESERT_BASELINE_O2_PPM,
  DESERT_BASELINE_RELATIVE_HUMIDITY,
  DESERT_BASELINE_SOIL_WATER_MM,
  DESERT_DECOMPOSITION_DRY_LIMIT_MM,
  DESERT_DECOMPOSITION_MOIST_OPTIMUM_MM,
  DESERT_GRAVEL_CM,
  DESERT_GRAVEL_FIELD_CAPACITY,
  DESERT_GRAVEL_POROSITY,
  DESERT_ISOPOD_COUNT,
  DESERT_ISOPOD_RESPIRATION_UMOL_PER_HOUR,
  DESERT_MAX_STANDING_WATER_MM,
  DESERT_MINERAL_SOIL_CM,
  DESERT_MINERAL_SOIL_FIELD_CAPACITY,
  DESERT_MINERAL_SOIL_POROSITY,
  DESERT_SAND_CM,
  DESERT_SAND_FIELD_CAPACITY,
  DESERT_SAND_POROSITY,
  DESERT_SPRINGTAIL_COUNT,
  DESERT_SURFACE_DRY_MM,
  DESERT_SURFACE_DRYING_SCALE_MM,
  DESERT_SURFACE_VAPOR_CONDUCTANCE,
  DESERT_TOO_HUMID_RH,
  FIELD_CAPACITY_MM,
  HEADSPACE_ML,
  HYPOXIC_TORPOR_ENTER_O2_PPM,
  HYPOXIC_TORPOR_EXIT_O2_PPM,
  ISOPOD_RESPIRATION_UMOL_PER_HOUR,
  LETHAL_ANOXIA_ENTER_O2_PPM,
  LETHAL_ANOXIA_EXIT_O2_PPM,
  JAR_VOLUME_L,
  LICHEN_STONE_HEIGHT_CM,
  LICHEN_STONE_X0_CM,
  LICHEN_STONE_X1_CM,
  LIGHT_HALF_SATURATION_PPFD,
  MAX_STANDING_WATER_MM,
  MOSS_CANOPY_SATURATION_G_DRY,
  MOSS_DORMANT_RESPIRATION_FRACTION,
  MOSS_DROUGHT_SENESCENCE_FACTOR,
  MOSS_O2_HALF_SATURATION_PPM,
  MOSS_OPTIMAL_SOIL_WATER_MM,
  MOSS_PHOTOSYNTHESIS_MAX,
  MOSS_RESPIRATION,
  MOSS_TURNOVER_DAYS,
  Q10_MOSS_RESPIRATION,
  Q10_PHOTOSYNTHESIS,
  ROOM_AIR_RELATIVE_HUMIDITY,
  ROOM_AIR_TEMP_C,
  ROOM_MEAN_TEMP_C,
  ROOM_TEMP_AMPLITUDE_C,
  ROOM_TEMP_PEAK_PHASE,
  SOIL_ANOXIA_ONSET_SATURATION,
  SOIL_DECOMPOSER_SHARE,
  SOIL_WATER_CAPACITY_MM,
  SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR,
  STONE_THICKNESS_CM,
  STONE_X0_CM,
  STONE_X1_CM,
  STRATA_CM,
  STRATA_FIELD_CAPACITY,
  SUBSTRATE_DEPTH_CM,
  SUBSTRATE_POROSITY,
  SUBSTRATE_TEMP_AMPLITUDE_C,
  SUBSTRATE_TEMP_LAG_PHASE,
  SUBSTRATE_VOLUME_ML,
  SUCCULENT_ACID_CAPACITY_UMOL_PER_G_DRY,
  SUCCULENT_ACID_HALF_SATURATION_FRACTION,
  SUCCULENT_BASELINE_ACID_FRACTION,
  SUCCULENT_BASELINE_DRY_G,
  SUCCULENT_DAY_FIXATION_MAX,
  SUCCULENT_DAY_UPTAKE_MAX,
  SUCCULENT_DORMANT_RESPIRATION_FRACTION,
  SUCCULENT_DROUGHT_SENESCENCE_FACTOR,
  SUCCULENT_HEIGHT_CM,
  SUCCULENT_HYDRATION_EMPTY_FRACTION,
  SUCCULENT_HYDRATION_FULL_FRACTION,
  SUCCULENT_NIGHT_CO2_COMPENSATION_PPM,
  SUCCULENT_NIGHT_CO2_HALF_SATURATION_PPM,
  SUCCULENT_NIGHT_LIGHT_LIMIT_PPFD,
  SUCCULENT_NIGHT_UPTAKE_MAX,
  SUCCULENT_RESPIRATION,
  SUCCULENT_ROOT_DRY_MM,
  SUCCULENT_ROOT_MOIST_MM,
  SUCCULENT_ROOT_REFILL_PER_DAY,
  SUCCULENT_SIZE_SATURATION_G_DRY,
  SUCCULENT_TRANSPIRATION_PER_DAY,
  SUCCULENT_TURNOVER_DAYS,
  SUCCULENT_WATER_CAPACITY_G_PER_G_DRY,
  SUCCULENT_WIDTH_CM,
  SUCCULENT_X_CM,
  SURFACE_DRYING_SCALE_MM,
  WILTING_POINT_MM,
  type LightLevelName,
} from './constants';

export type JarTypeId = 'classic' | 'desert' | 'alpine';

/** Every jar type, in the order the picker offers them. */
export const JAR_TYPE_IDS: readonly JarTypeId[] = ['classic', 'desert', 'alpine'];

export type StratumName = 'drainage' | 'mesh' | 'charcoal' | 'soil' | 'mineral' | 'sand' | 'gravel' | 'grit' | 'organic';

/** One layer of the substrate, as built. */
export interface StratumSpec {
  readonly name: StratumName;
  /** For people: "clay-ball drainage", "sand". */
  readonly label: string;
  readonly thicknessCm: number;
  /** Pore volume as a fraction of the stratum's volume. */
  readonly porosity: number;
  /** Capillary water held against gravity, as a fraction of the stratum's volume. */
  readonly fieldCapacity: number;
}

/** A carpet moss: photosynthesis and respiration in step with the light (C₃). */
export interface MossPlant {
  readonly kind: 'moss';
  readonly baselineFreshG: number;
  /** Gross photosynthesis at saturating light and CO₂, 20 °C (µmol CO₂ g⁻¹ dry h⁻¹). */
  readonly photosynthesisMax: number;
  readonly canopySaturationGDry: number;
  readonly lightHalfSaturationPpfd: number;
  readonly co2CompensationPpm: number;
  readonly co2HalfSaturationPpm: number;
  /** Desiccated at the wilting point, fully turgid at the optimum (mm of substrate water). */
  readonly wiltingPointMm: number;
  readonly optimalSoilWaterMm: number;
  readonly respiration: number;
  readonly turnoverDays: number;
  readonly droughtSenescenceFactor: number;
  readonly dormantRespirationFraction: number;
  readonly q10Photosynthesis: number;
  readonly q10Respiration: number;
  readonly o2HalfSaturationPpm: number;
}

/**
 * A cushion plant (the alpine jar's mossy saxifrage): a low dome of tiny leafy
 * rosettes rooted in the grit. Its carbon goes through the same C₃
 * photosynthesis, respiration and dieback as the moss carpet, with its own
 * rates, and is counted in the same pool (fresh mass at 20 % dry matter).
 */
export interface CushionPlant extends Omit<MossPlant, 'kind'> {
  readonly kind: 'cushion';
  /** Drawn size at the baseline fresh mass, and where it stands (cm from the inner left wall): layout only. */
  readonly heightCm: number;
  readonly widthCm: number;
  readonly xCm: number;
}

/** The plants that photosynthesise in step with the light, through the moss model. */
export type C3Plant = MossPlant | CushionPlant;

/**
 * A succulent rosette with crassulacean acid metabolism (CAM): it takes CO₂
 * from the air at night and stores it as acid, then fixes it by day behind
 * closed pores, and it draws on water stored in its leaves.
 */
export interface SucculentPlant {
  readonly kind: 'succulent';
  readonly baselineDryG: number;
  /** Water the full leaves hold per gram dry (g). */
  readonly waterCapacityGPerGDry: number;
  /** Acid the leaves can store, as µmol CO₂ per gram dry. */
  readonly acidCapacityUmolPerGDry: number;
  readonly baselineAcidFraction: number;
  /** Self-shading: effective photosynthetic mass K·(1 − e^(−B/K)) (g dry). */
  readonly sizeSaturationGDry: number;
  /** CO₂ taken into acid in the dark at saturating CO₂, 20 °C (µmol CO₂ g⁻¹ dry h⁻¹). */
  readonly nightUptakeMax: number;
  readonly nightLightLimitPpfd: number;
  readonly nightCo2CompensationPpm: number;
  readonly nightCo2HalfSaturationPpm: number;
  /** Stored acid released and fixed at saturating light (µmol CO₂ g⁻¹ dry h⁻¹). */
  readonly dayFixationMax: number;
  readonly lightHalfSaturationPpfd: number;
  readonly acidHalfSaturationFraction: number;
  /** CO₂ taken straight from the air by day, once the acid is spent (µmol CO₂ g⁻¹ dry h⁻¹). */
  readonly dayUptakeMax: number;
  readonly dayCo2CompensationPpm: number;
  readonly dayCo2HalfSaturationPpm: number;
  readonly respiration: number;
  readonly turnoverDays: number;
  readonly droughtSenescenceFactor: number;
  readonly dormantRespirationFraction: number;
  /** Fully active above this share of its water store, stopped below the empty share. */
  readonly hydrationFullFraction: number;
  readonly hydrationEmptyFraction: number;
  /** Share of the store's shortfall the roots refill per day in moist substrate. */
  readonly rootRefillPerDay: number;
  readonly rootDryMm: number;
  readonly rootMoistMm: number;
  /** Share of the store lost per day to perfectly dry air. */
  readonly transpirationPerDay: number;
  readonly q10Photosynthesis: number;
  readonly q10Respiration: number;
  readonly o2HalfSaturationPpm: number;
  /** Drawn size at the baseline dry mass, and where it stands (cm from the inner left wall). */
  readonly heightCm: number;
  readonly widthCm: number;
  readonly xCm: number;
}

export type Plant = MossPlant | CushionPlant | SucculentPlant;
export type PlantKind = Plant['kind'];

/** Whether a jar's plant goes through the moss model (the moss carpet, or the cushion plant). */
export function isC3Plant(plant: Plant): plant is C3Plant {
  return plant.kind !== 'succulent';
}

export type IsopodSpecies = 'Armadillidium vulgare' | 'Armadillo officinalis';
export type SpringtailSpecies = 'Folsomia candida' | 'Folsomia quadrioculata';

export interface Animals {
  /** Woodlice at the start (they can only drown, never breed). */
  readonly isopods: number;
  /** Which woodlouse, or null in a jar without any. */
  readonly isopodSpecies: IsopodSpecies | null;
  /** What people call one of them, and several: "pill bug", "pill bugs". */
  readonly isopodNoun: { readonly one: string; readonly many: string };
  /** Routine respiration at 20 °C (µmol O₂ per animal per hour). */
  readonly isopodRespirationUmolPerHour: number;
  readonly springtails: number;
  readonly springtailSpecies: SpringtailSpecies;
  readonly springtailRespirationUmolPerHour: number;
  /**
   * Where the springtails live, by number: the first `springtailsOnSurface`
   * over the surface, the next `springtailsInSoil` down in the soil's pores,
   * and the rest on the glass.
   */
  readonly springtailsOnSurface: number;
  readonly springtailsInSoil: number;
  /** The O₂ levels at which the animals go still in torpor or fall into an anoxic coma, and come round again. */
  readonly oxygen: OxygenThresholds;
}

/**
 * The O₂ levels (ppm) at which a jar's animals go still in torpor and fall
 * into an anoxic coma, and the higher levels at which they come round again.
 * The gaps stop them flickering in and out while O₂ hovers at a threshold.
 */
export interface OxygenThresholds {
  readonly torporEnterPpm: number;
  readonly torporExitPpm: number;
  readonly comaEnterPpm: number;
  readonly comaExitPpm: number;
}

/** The moss jar's thresholds (12/13 % and 2/3 % O₂), which the desert jar's woodlouse shares. */
export const CLASSIC_OXYGEN: OxygenThresholds = Object.freeze({
  torporEnterPpm: HYPOXIC_TORPOR_ENTER_O2_PPM,
  torporExitPpm: HYPOXIC_TORPOR_EXIT_O2_PPM,
  comaEnterPpm: LETHAL_ANOXIA_ENTER_O2_PPM,
  comaExitPpm: LETHAL_ANOXIA_EXIT_O2_PPM,
});

/** PROVISIONAL. The alpine jar's cold-tolerant springtails (10/11 % and 1.5/2.5 % O₂). */
export const ALPINE_OXYGEN: OxygenThresholds = Object.freeze({
  torporEnterPpm: ALPINE_TORPOR_ENTER_O2_PPM,
  torporExitPpm: ALPINE_TORPOR_EXIT_O2_PPM,
  comaEnterPpm: ALPINE_COMA_ENTER_O2_PPM,
  comaExitPpm: ALPINE_COMA_EXIT_O2_PPM,
});

/** The flat stone on the surface and the scrape beneath its edge where a woodlouse shelters (cm). */
export interface Shelter {
  readonly stoneX0: number;
  readonly stoneX1: number;
  readonly stoneThicknessCm: number;
  /** The scrape opens at burrowX0, slopes down over burrowRampCm and runs on under the stone to burrowX1. */
  readonly burrowX0: number;
  readonly burrowX1: number;
  /** Floor of the burrow below the surface (cm, positive). */
  readonly burrowDepthCm: number;
  readonly burrowRampCm: number;
}

/** A stone lying on the surface with no burrow under it: the alpine jar's lichen-crusted stone (cm). */
export interface LichenStone {
  readonly x0: number;
  readonly x1: number;
  readonly heightCm: number;
}

export interface Decomposers {
  readonly ratePerDay: number;
  readonly dryLimitMm: number;
  readonly moistOptimumMm: number;
  /** Share of decomposer activity in the substrate; the rest is in the litter on it. */
  readonly soilShare: number;
  readonly anoxiaOnsetSaturation: number;
}

/**
 * Where the jar stands: its daily temperature cycle and the room air an open
 * neck trades with. Temperatures are a pure function of the time of day, so a
 * state's relative humidity always maps to a definite amount of vapour.
 */
export interface Climate {
  /** Daily mean temperature of the glass and the substrate (°C). */
  readonly meanTempC: number;
  /** Half the daily swing at the glass, which tracks the room (°C)… */
  readonly glassAmplitudeC: number;
  /** …warmest at this phase of the day (0.625 is 15:00). */
  readonly peakPhase: number;
  /** The substrate's thermal mass damps the swing to this (°C) and delays it by this share of a day. */
  readonly substrateAmplitudeC: number;
  readonly substrateLagPhase: number;
  /** The room air that comes in through an open neck: its temperature (°C) and relative humidity (%). */
  readonly roomAirTempC: number;
  readonly roomAirRelativeHumidity: number;
}

/** How a fresh jar of this type starts. */
export interface JarStart {
  readonly co2Ppm: number;
  readonly o2Ppm: number;
  readonly soilWaterMm: number;
  readonly relativeHumidity: number;
  readonly condensedWaterMl: number;
  readonly detritusGrams: number;
  readonly sealed: boolean;
  readonly light: LightLevelName;
}

export interface JarType {
  readonly id: JarTypeId;
  /** For the picker: "Classic moss jar". */
  readonly name: string;
  /** For the picker: one line. */
  readonly description: string;
  /** The jar: total volume (L), substrate (mL) and the air over it (mL). */
  readonly jarVolumeL: number;
  readonly substrateVolumeMl: number;
  readonly headspaceMl: number;
  readonly substrateDepthCm: number;
  /** The substrate from the jar floor up. */
  readonly strata: readonly StratumSpec[];
  /** The stratum whose flooded pores choke the decomposers in the substrate. */
  readonly aerationStratum: StratumName;
  /** Water the substrate holds when every pore is full (mm over the bore). */
  readonly saturationMm: number;
  /** Water the substrate holds against gravity (mm). */
  readonly fieldCapacityMm: number;
  /** Surface water activity a_w = 1 − exp(−W / scale). */
  readonly surfaceDryingScaleMm: number;
  /** How readily the surface trades vapour with the air, as a share of the moss carpet's (1). */
  readonly surfaceVaporConductance: number;
  readonly maxStandingWaterMm: number;
  readonly decomposers: Decomposers;
  readonly plant: Plant;
  readonly animals: Animals;
  readonly start: JarStart;
  /** Its daily temperature cycle and the room air around it. */
  readonly climate: Climate;
  /** The stone and burrow, for jars that have one. */
  readonly shelter: Shelter | null;
  /** A lichen-crusted stone, for jars that have one: scenery only. */
  readonly lichenStone: LichenStone | null;
  /** Above this relative humidity (%), a "too humid" status shows; null for jars that like it humid. */
  readonly tooHumidAboveRh: number | null;
  /** Below this much substrate water (mm), the surface counts as dry for the animals; null if never. */
  readonly surfaceDryBelowMm: number | null;
}

/** Water held by a stack of strata (mm over the bore): every pore, or the capillary share. */
function strataWaterMm(strata: readonly StratumSpec[], share: 'porosity' | 'fieldCapacity'): number {
  let mm = 0;
  for (const s of strata) mm += s[share] * s.thicknessCm * 10;
  return mm;
}

/** A heated room: 18–22 °C at the glass, warmest mid-afternoon, with 20 °C, 50 % RH air. */
export const CLASSIC_CLIMATE: Climate = Object.freeze({
  meanTempC: ROOM_MEAN_TEMP_C,
  glassAmplitudeC: ROOM_TEMP_AMPLITUDE_C,
  peakPhase: ROOM_TEMP_PEAK_PHASE,
  substrateAmplitudeC: SUBSTRATE_TEMP_AMPLITUDE_C,
  substrateLagPhase: SUBSTRATE_TEMP_LAG_PHASE,
  roomAirTempC: ROOM_AIR_TEMP_C,
  roomAirRelativeHumidity: ROOM_AIR_RELATIVE_HUMIDITY,
});

const MOSS: MossPlant = Object.freeze({
  kind: 'moss',
  baselineFreshG: BASELINE_MOSS_FRESH_G,
  photosynthesisMax: MOSS_PHOTOSYNTHESIS_MAX,
  canopySaturationGDry: MOSS_CANOPY_SATURATION_G_DRY,
  lightHalfSaturationPpfd: LIGHT_HALF_SATURATION_PPFD,
  co2CompensationPpm: CO2_COMPENSATION_PPM,
  co2HalfSaturationPpm: CO2_HALF_SATURATION_PPM,
  wiltingPointMm: WILTING_POINT_MM,
  optimalSoilWaterMm: MOSS_OPTIMAL_SOIL_WATER_MM,
  respiration: MOSS_RESPIRATION,
  turnoverDays: MOSS_TURNOVER_DAYS,
  droughtSenescenceFactor: MOSS_DROUGHT_SENESCENCE_FACTOR,
  dormantRespirationFraction: MOSS_DORMANT_RESPIRATION_FRACTION,
  q10Photosynthesis: Q10_PHOTOSYNTHESIS,
  q10Respiration: Q10_MOSS_RESPIRATION,
  o2HalfSaturationPpm: MOSS_O2_HALF_SATURATION_PPM,
});

const CLASSIC_STRATA: readonly StratumSpec[] = Object.freeze(
  (['drainage', 'mesh', 'charcoal', 'soil'] as const).map((name) =>
    Object.freeze({
      name,
      label: { drainage: 'clay-ball drainage', mesh: 'mesh', charcoal: 'charcoal', soil: 'soil' }[name],
      thicknessCm: STRATA_CM[name],
      porosity: SUBSTRATE_POROSITY,
      fieldCapacity: STRATA_FIELD_CAPACITY[name],
    }),
  ),
);

/** The moss jar of every earlier version, built from the same constants. */
export const CLASSIC_JAR: JarType = Object.freeze({
  id: 'classic',
  name: 'Classic moss jar',
  description: 'A sealed jar of carpet moss on leaf litter, with pill bugs and springtails.',
  jarVolumeL: JAR_VOLUME_L,
  substrateVolumeMl: SUBSTRATE_VOLUME_ML,
  headspaceMl: HEADSPACE_ML,
  substrateDepthCm: SUBSTRATE_DEPTH_CM,
  strata: CLASSIC_STRATA,
  aerationStratum: 'soil',
  saturationMm: SOIL_WATER_CAPACITY_MM,
  fieldCapacityMm: FIELD_CAPACITY_MM,
  surfaceDryingScaleMm: SURFACE_DRYING_SCALE_MM,
  surfaceVaporConductance: 1,
  maxStandingWaterMm: MAX_STANDING_WATER_MM,
  decomposers: Object.freeze({
    ratePerDay: DECOMPOSITION_RATE_PER_DAY,
    dryLimitMm: DECOMPOSITION_DRY_LIMIT_MM,
    moistOptimumMm: DECOMPOSITION_MOIST_OPTIMUM_MM,
    soilShare: SOIL_DECOMPOSER_SHARE,
    anoxiaOnsetSaturation: SOIL_ANOXIA_ONSET_SATURATION,
  }),
  plant: MOSS,
  animals: Object.freeze({
    isopods: BASELINE_ISOPOD_COUNT,
    isopodSpecies: 'Armadillidium vulgare',
    isopodNoun: Object.freeze({ one: 'pill bug', many: 'pill bugs' }),
    isopodRespirationUmolPerHour: ISOPOD_RESPIRATION_UMOL_PER_HOUR,
    springtails: BASELINE_SPRINGTAIL_COUNT,
    springtailSpecies: 'Folsomia candida',
    springtailRespirationUmolPerHour: SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR,
    springtailsOnSurface: 17,
    springtailsInSoil: 7,
    oxygen: CLASSIC_OXYGEN,
  }),
  start: Object.freeze({
    co2Ppm: BASELINE_CO2_PPM,
    o2Ppm: BASELINE_O2_PPM,
    soilWaterMm: BASELINE_SOIL_WATER_MM,
    relativeHumidity: BASELINE_RELATIVE_HUMIDITY,
    condensedWaterMl: BASELINE_CONDENSATE_ML,
    detritusGrams: BASELINE_DETRITUS_G,
    sealed: true,
    light: 'window',
  }),
  climate: CLASSIC_CLIMATE,
  shelter: null,
  lichenStone: null,
  tooHumidAboveRh: null,
  surfaceDryBelowMm: null,
});

const DESERT_STRATA: readonly StratumSpec[] = Object.freeze([
  Object.freeze({
    name: 'mineral',
    label: 'mineral soil',
    thicknessCm: DESERT_MINERAL_SOIL_CM,
    porosity: DESERT_MINERAL_SOIL_POROSITY,
    fieldCapacity: DESERT_MINERAL_SOIL_FIELD_CAPACITY,
  }),
  Object.freeze({
    name: 'sand',
    label: 'sand',
    thicknessCm: DESERT_SAND_CM,
    porosity: DESERT_SAND_POROSITY,
    fieldCapacity: DESERT_SAND_FIELD_CAPACITY,
  }),
  Object.freeze({
    name: 'gravel',
    label: 'gravel',
    thicknessCm: DESERT_GRAVEL_CM,
    porosity: DESERT_GRAVEL_POROSITY,
    fieldCapacity: DESERT_GRAVEL_FIELD_CAPACITY,
  }),
] as const);

const SUCCULENT: SucculentPlant = Object.freeze({
  kind: 'succulent',
  baselineDryG: SUCCULENT_BASELINE_DRY_G,
  waterCapacityGPerGDry: SUCCULENT_WATER_CAPACITY_G_PER_G_DRY,
  acidCapacityUmolPerGDry: SUCCULENT_ACID_CAPACITY_UMOL_PER_G_DRY,
  baselineAcidFraction: SUCCULENT_BASELINE_ACID_FRACTION,
  sizeSaturationGDry: SUCCULENT_SIZE_SATURATION_G_DRY,
  nightUptakeMax: SUCCULENT_NIGHT_UPTAKE_MAX,
  nightLightLimitPpfd: SUCCULENT_NIGHT_LIGHT_LIMIT_PPFD,
  nightCo2CompensationPpm: SUCCULENT_NIGHT_CO2_COMPENSATION_PPM,
  nightCo2HalfSaturationPpm: SUCCULENT_NIGHT_CO2_HALF_SATURATION_PPM,
  dayFixationMax: SUCCULENT_DAY_FIXATION_MAX,
  lightHalfSaturationPpfd: LIGHT_HALF_SATURATION_PPFD,
  acidHalfSaturationFraction: SUCCULENT_ACID_HALF_SATURATION_FRACTION,
  dayUptakeMax: SUCCULENT_DAY_UPTAKE_MAX,
  dayCo2CompensationPpm: CO2_COMPENSATION_PPM,
  dayCo2HalfSaturationPpm: CO2_HALF_SATURATION_PPM,
  respiration: SUCCULENT_RESPIRATION,
  turnoverDays: SUCCULENT_TURNOVER_DAYS,
  droughtSenescenceFactor: SUCCULENT_DROUGHT_SENESCENCE_FACTOR,
  dormantRespirationFraction: SUCCULENT_DORMANT_RESPIRATION_FRACTION,
  hydrationFullFraction: SUCCULENT_HYDRATION_FULL_FRACTION,
  hydrationEmptyFraction: SUCCULENT_HYDRATION_EMPTY_FRACTION,
  rootRefillPerDay: SUCCULENT_ROOT_REFILL_PER_DAY,
  rootDryMm: SUCCULENT_ROOT_DRY_MM,
  rootMoistMm: SUCCULENT_ROOT_MOIST_MM,
  transpirationPerDay: SUCCULENT_TRANSPIRATION_PER_DAY,
  q10Photosynthesis: Q10_PHOTOSYNTHESIS,
  q10Respiration: Q10_MOSS_RESPIRATION,
  o2HalfSaturationPpm: MOSS_O2_HALF_SATURATION_PPM,
  heightCm: SUCCULENT_HEIGHT_CM,
  widthCm: SUCCULENT_WIDTH_CM,
  xCm: SUCCULENT_X_CM,
});

/** A dry, open jar: sand and gravel over a thin mineral soil, one succulent, one woodlouse under a stone. */
export const DESERT_JAR: JarType = Object.freeze({
  id: 'desert',
  name: 'Desert jar',
  description: 'An open jar of sand and gravel, with a succulent and a woodlouse under a stone.',
  jarVolumeL: JAR_VOLUME_L,
  substrateVolumeMl: SUBSTRATE_VOLUME_ML,
  headspaceMl: HEADSPACE_ML,
  substrateDepthCm: SUBSTRATE_DEPTH_CM,
  strata: DESERT_STRATA,
  aerationStratum: 'sand',
  saturationMm: strataWaterMm(DESERT_STRATA, 'porosity'),
  fieldCapacityMm: strataWaterMm(DESERT_STRATA, 'fieldCapacity'),
  surfaceDryingScaleMm: DESERT_SURFACE_DRYING_SCALE_MM,
  surfaceVaporConductance: DESERT_SURFACE_VAPOR_CONDUCTANCE,
  maxStandingWaterMm: DESERT_MAX_STANDING_WATER_MM,
  decomposers: Object.freeze({
    ratePerDay: DECOMPOSITION_RATE_PER_DAY,
    dryLimitMm: DESERT_DECOMPOSITION_DRY_LIMIT_MM,
    moistOptimumMm: DESERT_DECOMPOSITION_MOIST_OPTIMUM_MM,
    soilShare: SOIL_DECOMPOSER_SHARE,
    anoxiaOnsetSaturation: SOIL_ANOXIA_ONSET_SATURATION,
  }),
  plant: SUCCULENT,
  animals: Object.freeze({
    isopods: DESERT_ISOPOD_COUNT,
    isopodSpecies: 'Armadillo officinalis',
    isopodNoun: Object.freeze({ one: 'woodlouse', many: 'woodlice' }),
    isopodRespirationUmolPerHour: DESERT_ISOPOD_RESPIRATION_UMOL_PER_HOUR,
    springtails: DESERT_SPRINGTAIL_COUNT,
    springtailSpecies: 'Folsomia candida',
    springtailRespirationUmolPerHour: SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR,
    springtailsOnSurface: 17,
    springtailsInSoil: 7,
    oxygen: CLASSIC_OXYGEN,
  }),
  start: Object.freeze({
    co2Ppm: DESERT_BASELINE_CO2_PPM,
    o2Ppm: DESERT_BASELINE_O2_PPM,
    soilWaterMm: DESERT_BASELINE_SOIL_WATER_MM,
    relativeHumidity: DESERT_BASELINE_RELATIVE_HUMIDITY,
    condensedWaterMl: DESERT_BASELINE_CONDENSATE_ML,
    detritusGrams: DESERT_BASELINE_DETRITUS_G,
    sealed: false,
    light: 'bright',
  }),
  // The desert jar stands in the same heated room as the moss jar.
  climate: CLASSIC_CLIMATE,
  shelter: Object.freeze({
    stoneX0: STONE_X0_CM,
    stoneX1: STONE_X1_CM,
    stoneThicknessCm: STONE_THICKNESS_CM,
    burrowX0: BURROW_X0_CM,
    burrowX1: BURROW_X1_CM,
    burrowDepthCm: BURROW_DEPTH_CM,
    burrowRampCm: BURROW_RAMP_CM,
  }),
  lichenStone: null,
  tooHumidAboveRh: DESERT_TOO_HUMID_RH,
  surfaceDryBelowMm: DESERT_SURFACE_DRY_MM,
});

/** Somewhere cool: 6–12 °C at the glass, with 9 °C, 70 % RH air (every value provisional). */
export const ALPINE_CLIMATE: Climate = Object.freeze({
  meanTempC: ALPINE_MEAN_TEMP_C,
  glassAmplitudeC: ALPINE_TEMP_AMPLITUDE_C,
  peakPhase: ROOM_TEMP_PEAK_PHASE,
  substrateAmplitudeC: ALPINE_SUBSTRATE_TEMP_AMPLITUDE_C,
  substrateLagPhase: SUBSTRATE_TEMP_LAG_PHASE,
  roomAirTempC: ALPINE_ROOM_AIR_TEMP_C,
  roomAirRelativeHumidity: ALPINE_ROOM_AIR_RELATIVE_HUMIDITY,
});

const ALPINE_STRATA: readonly StratumSpec[] = Object.freeze([
  Object.freeze({
    name: 'gravel',
    label: 'gravel',
    thicknessCm: ALPINE_GRAVEL_CM,
    porosity: ALPINE_GRAVEL_POROSITY,
    fieldCapacity: ALPINE_GRAVEL_FIELD_CAPACITY,
  }),
  Object.freeze({
    name: 'grit',
    label: 'gritty mineral soil',
    thicknessCm: ALPINE_GRIT_CM,
    porosity: ALPINE_GRIT_POROSITY,
    fieldCapacity: ALPINE_GRIT_FIELD_CAPACITY,
  }),
  Object.freeze({
    name: 'organic',
    label: 'organic layer',
    thicknessCm: ALPINE_ORGANIC_CM,
    porosity: ALPINE_ORGANIC_POROSITY,
    fieldCapacity: ALPINE_ORGANIC_FIELD_CAPACITY,
  }),
] as const);

const CUSHION: CushionPlant = Object.freeze({
  kind: 'cushion',
  baselineFreshG: CUSHION_BASELINE_FRESH_G,
  photosynthesisMax: CUSHION_PHOTOSYNTHESIS_MAX,
  canopySaturationGDry: CUSHION_CANOPY_SATURATION_G_DRY,
  lightHalfSaturationPpfd: CUSHION_LIGHT_HALF_SATURATION_PPFD,
  co2CompensationPpm: CUSHION_CO2_COMPENSATION_PPM,
  co2HalfSaturationPpm: CUSHION_CO2_HALF_SATURATION_PPM,
  wiltingPointMm: CUSHION_WILTING_POINT_MM,
  optimalSoilWaterMm: CUSHION_OPTIMAL_SOIL_WATER_MM,
  respiration: CUSHION_RESPIRATION,
  turnoverDays: CUSHION_TURNOVER_DAYS,
  droughtSenescenceFactor: CUSHION_DROUGHT_SENESCENCE_FACTOR,
  dormantRespirationFraction: CUSHION_DORMANT_RESPIRATION_FRACTION,
  q10Photosynthesis: Q10_PHOTOSYNTHESIS,
  q10Respiration: Q10_MOSS_RESPIRATION,
  o2HalfSaturationPpm: MOSS_O2_HALF_SATURATION_PPM,
  heightCm: CUSHION_HEIGHT_CM,
  widthCm: CUSHION_WIDTH_CM,
  xCm: CUSHION_X_CM,
});

/** A cool, sealed jar: gritty soil over gravel, a cushion plant, a lichen-crusted stone and springtails. */
export const ALPINE_JAR: JarType = Object.freeze({
  id: 'alpine',
  name: 'Alpine jar',
  description: 'A cool, sealed jar of grit and gravel, with a cushion plant, a lichen-crusted stone and springtails.',
  jarVolumeL: JAR_VOLUME_L,
  substrateVolumeMl: SUBSTRATE_VOLUME_ML,
  headspaceMl: HEADSPACE_ML,
  substrateDepthCm: SUBSTRATE_DEPTH_CM,
  strata: ALPINE_STRATA,
  aerationStratum: 'organic',
  saturationMm: strataWaterMm(ALPINE_STRATA, 'porosity'),
  fieldCapacityMm: strataWaterMm(ALPINE_STRATA, 'fieldCapacity'),
  surfaceDryingScaleMm: ALPINE_SURFACE_DRYING_SCALE_MM,
  surfaceVaporConductance: ALPINE_SURFACE_VAPOR_CONDUCTANCE,
  maxStandingWaterMm: ALPINE_MAX_STANDING_WATER_MM,
  decomposers: Object.freeze({
    ratePerDay: DECOMPOSITION_RATE_PER_DAY,
    dryLimitMm: ALPINE_DECOMPOSITION_DRY_LIMIT_MM,
    moistOptimumMm: ALPINE_DECOMPOSITION_MOIST_OPTIMUM_MM,
    soilShare: SOIL_DECOMPOSER_SHARE,
    anoxiaOnsetSaturation: SOIL_ANOXIA_ONSET_SATURATION,
  }),
  plant: CUSHION,
  animals: Object.freeze({
    isopods: 0,
    isopodSpecies: null,
    isopodNoun: Object.freeze({ one: 'woodlouse', many: 'woodlice' }),
    isopodRespirationUmolPerHour: 0,
    springtails: ALPINE_SPRINGTAIL_COUNT,
    springtailSpecies: 'Folsomia quadrioculata',
    springtailRespirationUmolPerHour: ALPINE_SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR,
    springtailsOnSurface: ALPINE_SPRINGTAILS_ON_SURFACE,
    springtailsInSoil: ALPINE_SPRINGTAILS_IN_SOIL,
    oxygen: ALPINE_OXYGEN,
  }),
  start: Object.freeze({
    co2Ppm: ALPINE_BASELINE_CO2_PPM,
    o2Ppm: ALPINE_BASELINE_O2_PPM,
    soilWaterMm: ALPINE_BASELINE_SOIL_WATER_MM,
    relativeHumidity: ALPINE_BASELINE_RELATIVE_HUMIDITY,
    condensedWaterMl: ALPINE_BASELINE_CONDENSATE_ML,
    detritusGrams: ALPINE_BASELINE_DETRITUS_G,
    sealed: true,
    light: 'window',
  }),
  climate: ALPINE_CLIMATE,
  shelter: null,
  lichenStone: Object.freeze({ x0: LICHEN_STONE_X0_CM, x1: LICHEN_STONE_X1_CM, heightCm: LICHEN_STONE_HEIGHT_CM }),
  tooHumidAboveRh: null,
  surfaceDryBelowMm: null,
});

export const JAR_TYPES: Readonly<Record<JarTypeId, JarType>> = Object.freeze({
  classic: CLASSIC_JAR,
  desert: DESERT_JAR,
  alpine: ALPINE_JAR,
});

export function isJarTypeId(value: unknown): value is JarTypeId {
  return typeof value === 'string' && (JAR_TYPE_IDS as readonly string[]).includes(value);
}

/**
 * Whether the air is too humid for this kind of jar: the desert jar's "Too
 * humid for a desert jar" status. Nothing rots or moulds in the model; this is
 * only a warning. Always false for jars that like it humid.
 */
export function isTooHumid(jar: JarType, relativeHumidity: number): boolean {
  return jar.tooHumidAboveRh !== null && relativeHumidity > jar.tooHumidAboveRh;
}

/** The definition of a jar type. Throws for an unknown id: callers validate untrusted ids first. */
export function jarType(id: JarTypeId): JarType {
  const type = Object.prototype.hasOwnProperty.call(JAR_TYPES, id) ? JAR_TYPES[id] : undefined;
  if (!type) throw new RangeError(`Unknown jar type ${JSON.stringify(id)}`);
  return type;
}
