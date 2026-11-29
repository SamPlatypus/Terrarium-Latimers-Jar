/**
 * Latimer's Jar — headless numerical model of a sealed terrarium.
 *
 * The jar is a closed system: nothing enters or leaves except light. The model
 * therefore tracks a fixed inventory of matter moving between seven pools:
 *
 *   gas ........ CO₂, O₂, water vapour            (headspace)
 *   liquid ..... soil water, dew on the glass
 *   organic .... living moss (with its tissue water), detritus
 *
 * While sealed, matter moves only through two kinds of transfer, each of which
 * subtracts from one pool exactly what it adds to another:
 *
 *  1. Element-balanced reactions (photosynthesis, respiration, senescence,
 *     decomposition), integrated explicitly and passed through a
 *     positivity-preserving flux limiter. Every reaction is equimolar in CO₂
 *     and O₂, so CO₂ + O₂ is invariant (ΔCO₂ ≡ −ΔO₂, mole for mole).
 *  2. Physical water transfers (evaporation, condensation, dew run-off). The
 *     air equilibrates with the glass within seconds — far faster than the
 *     one-minute step — so vapour exchange is solved implicitly (backward
 *     Euler), which is unconditionally stable and cannot overshoot.
 *
 * Carbon, hydrogen and oxygen atoms, CO₂ + O₂, and total mass are conserved to
 * floating-point precision; `massLedger()` exposes the totals so this can be
 * verified at any time (see tests/conservation.test.ts).
 *
 * Unsealed (`params.sealed === false`), CO₂, O₂ and water vapour also diffuse
 * through the open neck to and from room air (Fick's first law). Every
 * micromole that crosses is reported in StepFluxes (ventCo2, ventO2,
 * ventWater), so the budget still closes exactly: see boundaryLedger().
 */
import {
  AIR_GLASS_WEIGHT,
  BASELINE_CLOCK_MINUTES,
  BASELINE_CO2_PPM,
  BASELINE_CONDENSATE_ML,
  BASELINE_DETRITUS_G,
  BASELINE_ISOPOD_COUNT,
  BASELINE_MOSS_FRESH_G,
  BASELINE_O2_PPM,
  BASELINE_RELATIVE_HUMIDITY,
  BASELINE_SOIL_WATER_MM,
  BASELINE_SPRINGTAIL_COUNT,
  CO2_COMPENSATION_PPM,
  CO2_HALF_SATURATION_PPM,
  CONDENSATE_BEADING_ML,
  CONDENSATE_MAX_ML,
  CONDENSATE_RUNOFF_TIME_MIN,
  DECOMPOSITION_DRY_LIMIT_MM,
  DECOMPOSITION_MOIST_OPTIMUM_MM,
  DECOMPOSITION_RATE_PER_DAY,
  FAUNA_FOOD_HALF_SATURATION_G,
  FAUNA_O2_HALF_SATURATION_PPM,
  GAS_CONSTANT_J_PER_MOL_K,
  GLASS_VAPOR_EXCHANGE_PER_MIN,
  HEADSPACE_VOLUME_M3,
  HYPOXIC_TORPOR_ENTER_O2_PPM,
  HYPOXIC_TORPOR_EXIT_O2_PPM,
  ISOPOD_RESPIRATION_UMOL_PER_HOUR,
  LETHAL_ANOXIA_ENTER_O2_PPM,
  LETHAL_ANOXIA_EXIT_O2_PPM,
  LIGHT_HALF_SATURATION_PPFD,
  LIGHT_LEVELS,
  MAGNUS_A_PA,
  MAGNUS_B,
  MAGNUS_C_DEG,
  MAX_STEP_MINUTES,
  MICROBE_O2_HALF_SATURATION_PPM,
  MINUTES_PER_DAY,
  MINUTES_PER_HOUR,
  MOLAR_MASS_CH2O,
  MOLAR_MASS_CO2,
  MOLAR_MASS_H2O,
  MOLAR_MASS_O2,
  MOSS_CANOPY_SATURATION_G_DRY,
  MOSS_DORMANT_RESPIRATION_FRACTION,
  MOSS_DROUGHT_SENESCENCE_FACTOR,
  MOSS_DRY_MATTER_FRACTION,
  MOSS_O2_HALF_SATURATION_PPM,
  MOSS_OPTIMAL_SOIL_WATER_MM,
  MOSS_PHOTOSYNTHESIS_MAX,
  MOSS_RESPIRATION,
  MOSS_TISSUE_WATER_PER_CH2O,
  MOSS_TURNOVER_DAYS,
  PEAK_PPFD,
  Q10_DECOMPOSITION,
  Q10_FAUNA,
  Q10_MOSS_RESPIRATION,
  Q10_PHOTOSYNTHESIS,
  REFERENCE_TEMPERATURE_C,
  ROOM_AIR_CO2_PPM,
  ROOM_AIR_O2_PPM,
  ROOM_AIR_RELATIVE_HUMIDITY,
  ROOM_AIR_TEMP_C,
  ROOM_MEAN_TEMP_C,
  ROOM_TEMP_AMPLITUDE_C,
  ROOM_TEMP_PEAK_PHASE,
  SIM_DT_MINUTES,
  SOIL_WATER_CAPACITY_MM,
  SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR,
  SUBSTRATE_TEMP_AMPLITUDE_C,
  SUBSTRATE_TEMP_LAG_PHASE,
  SUNRISE_PHASE,
  SUNSET_PHASE,
  SURFACE_DRYING_SCALE_MM,
  SURFACE_VAPOR_EXCHANGE_PER_MIN,
  TORPOR_METABOLIC_FACTOR,
  UMOL_CH2O_PER_GRAM,
  UMOL_H2O_PER_ML,
  UMOL_H2O_PER_MM_SOIL_WATER,
  VENT_RATE_CO2_PER_MIN,
  VENT_RATE_H2O_PER_MIN,
  VENT_RATE_O2_PER_MIN,
  WATERLOGGING_ONSET_MM,
  WATERLOGGING_SUPPRESSION,
  WILTING_POINT_MM,
  ZERO_CELSIUS_K,
  ppmToUmol,
  umolToPpm,
} from './constants';

// ─── Public state ────────────────────────────────────────────────────────────

export type HealthStatus = 'optimal' | 'hypoxic_torpor' | 'lethal_anoxia';

export const HEALTH_STATUSES: readonly HealthStatus[] = ['optimal', 'hypoxic_torpor', 'lethal_anoxia'];

export interface TerrariumState {
  simTimeMinutes: number;
  dayNightPhase: number; // 0.0 (midnight) to 0.5 (noon) to 1.0 (midnight)
  // Gas Pools
  co2Ppm: number; // Baseline: ~1000 ppm (~62.4 µmol)
  o2Ppm: number; // Baseline: ~209,500 ppm (~13,070 µmol / 20.95%)
  // Water Pools
  soilWaterMm: number; // Capacity: max 50.0 mm, wilting point 8.0 mm
  relativeHumidity: number; // 0.0 to 100.0%
  condensedWaterMl: number; // 0.0 to 1.2 mL (dew on inner glass)
  // Biomass & Trophic Pools
  mossBiomassGrams: number; // Baseline: ~3.0 g fresh weight (~0.6 g dry weight)
  detritusGrams: number; // dry weight of litter
  isopodCount: number; // Fixed at 2 for Phase 1
  springtailCount: number; // Fixed at 30 for Phase 1
  // Health & Diagnostic State
  healthStatus: HealthStatus;
}

/** External forcing and boundary conditions. */
export interface SimulationParams {
  /** Multiplier on the daylight curve: 0 = dark closet, 1 = bright indirect window light. */
  readonly lightLevel: number;
  /**
   * Whether the cork is in (default). Sealed, only light crosses the glass;
   * unsealed, CO₂, O₂ and water vapour diffuse to and from the room.
   */
  readonly sealed?: boolean;
}

export const DEFAULT_PARAMS: SimulationParams = Object.freeze({ lightLevel: LIGHT_LEVELS.window, sealed: true });

// ─── Pools & stoichiometry ───────────────────────────────────────────────────

export type PoolName =
  | 'co2'
  | 'o2'
  | 'vapor'
  | 'soilWater'
  | 'condensate'
  | 'mossCH2O'
  | 'detritusCH2O';

export const POOL_NAMES: readonly PoolName[] = [
  'co2',
  'o2',
  'vapor',
  'soilWater',
  'condensate',
  'mossCH2O',
  'detritusCH2O',
];

/** The canonical, molar view of a state. All values are µmol. */
export type Inventory = Record<PoolName, number>;

export type ReactionName =
  | 'photosynthesis'
  | 'mossRespiration'
  | 'senescence'
  | 'decomposition'
  | 'faunaRespiration';

export const REACTION_NAMES: readonly ReactionName[] = [
  'photosynthesis',
  'mossRespiration',
  'senescence',
  'decomposition',
  'faunaRespiration',
];

const TISSUE = MOSS_TISSUE_WATER_PER_CH2O;

/**
 * Stoichiometric coefficients (µmol of pool per µmol of reaction extent).
 * Living moss carries TISSUE µmol of water per µmol CH₂O, so moss growth draws
 * that water from the soil and dieback/respiration returns it.
 *
 *   photosynthesis    CO₂ + H₂O(+tissue) → CH₂O(moss) + O₂
 *   mossRespiration   CH₂O(moss) + O₂     → CO₂ + H₂O(+tissue)
 *   senescence        CH₂O(moss)          → CH₂O(detritus) + tissue H₂O
 *   decomposition     CH₂O(detritus) + O₂ → CO₂ + H₂O      (microbes)
 *   faunaRespiration  CH₂O(detritus) + O₂ → CO₂ + H₂O      (isopods, springtails)
 */
export const STOICHIOMETRY: Readonly<Record<ReactionName, Readonly<Partial<Record<PoolName, number>>>>> =
  Object.freeze({
    photosynthesis: Object.freeze({ co2: -1, soilWater: -(1 + TISSUE), o2: 1, mossCH2O: 1 }),
    mossRespiration: Object.freeze({ mossCH2O: -1, o2: -1, co2: 1, soilWater: 1 + TISSUE }),
    senescence: Object.freeze({ mossCH2O: -1, detritusCH2O: 1, soilWater: TISSUE }),
    decomposition: Object.freeze({ detritusCH2O: -1, o2: -1, co2: 1, soilWater: 1 }),
    faunaRespiration: Object.freeze({ detritusCH2O: -1, o2: -1, co2: 1, soilWater: 1 }),
  });

export interface ElementCounts {
  readonly C: number;
  readonly H: number;
  readonly O: number;
}

/** Atoms per µmol of each pool (living moss includes its tissue water). */
export const POOL_COMPOSITION: Readonly<Record<PoolName, ElementCounts>> = Object.freeze({
  co2: { C: 1, H: 0, O: 2 },
  o2: { C: 0, H: 0, O: 2 },
  vapor: { C: 0, H: 2, O: 1 },
  soilWater: { C: 0, H: 2, O: 1 },
  condensate: { C: 0, H: 2, O: 1 },
  mossCH2O: { C: 1, H: 2 + 2 * TISSUE, O: 1 + TISSUE },
  detritusCH2O: { C: 1, H: 2, O: 1 },
});

/** Grams per mol of each pool (living moss is counted at fresh weight). */
export const POOL_MOLAR_MASS: Readonly<Record<PoolName, number>> = Object.freeze({
  co2: MOLAR_MASS_CO2,
  o2: MOLAR_MASS_O2,
  vapor: MOLAR_MASS_H2O,
  soilWater: MOLAR_MASS_H2O,
  condensate: MOLAR_MASS_H2O,
  mossCH2O: MOLAR_MASS_CH2O + TISSUE * MOLAR_MASS_H2O,
  detritusCH2O: MOLAR_MASS_CH2O,
});

/** The stoichiometry table flattened for the hot loop: per reaction, the pools it touches. */
const FLAT_REACTIONS: ReadonlyArray<{ readonly pools: readonly PoolName[]; readonly coefs: readonly number[] }> =
  REACTION_NAMES.map((name) => {
    const terms = Object.entries(STOICHIOMETRY[name]) as Array<[PoolName, number]>;
    return { pools: terms.map(([pool]) => pool), coefs: terms.map(([, coef]) => coef) };
  });

/** Per consumed pool: the reactions drawing on it and how much each takes per unit extent. */
const FLAT_CONSUMERS: ReadonlyArray<{
  readonly pool: PoolName;
  readonly reactions: readonly number[];
  readonly coefs: readonly number[];
}> = POOL_NAMES.map((pool) => {
  const reactions: number[] = [];
  const coefs: number[] = [];
  REACTION_NAMES.forEach((name, r) => {
    const coef = STOICHIOMETRY[name][pool];
    if (coef !== undefined && coef < 0) {
      reactions.push(r);
      coefs.push(-coef);
    }
  });
  return { pool, reactions, coefs };
}).filter((entry) => entry.reactions.length > 0);

// ─── Environment (forcing) ───────────────────────────────────────────────────

export interface Environment {
  /** Time of day, 0 = midnight, 0.5 = noon. */
  readonly phase: number;
  /** Clear-sky daylight curve, 0–1, before the placement multiplier. */
  readonly daylight: number;
  /** Photosynthetic photon flux density at the moss (µmol m⁻² s⁻¹). */
  readonly ppfd: number;
  readonly roomTempC: number;
  readonly glassTempC: number;
  readonly substrateTempC: number;
  readonly airTempC: number;
}

/** Time of day for an absolute simulation time (0 = midnight of day 1). */
export function phaseOf(simTimeMinutes: number): number {
  const m = simTimeMinutes % MINUTES_PER_DAY;
  return (m < 0 ? m + MINUTES_PER_DAY : m) / MINUTES_PER_DAY;
}

export interface ClockReading {
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}

/** Calendar view of the simulation clock: day 1 starts at simTimeMinutes = 0. */
export function clockOf(simTimeMinutes: number): ClockReading {
  const day = Math.floor(simTimeMinutes / MINUTES_PER_DAY);
  const minuteOfDay = Math.floor(simTimeMinutes - day * MINUTES_PER_DAY);
  return {
    day: day + 1,
    hour: Math.floor(minuteOfDay / MINUTES_PER_HOUR),
    minute: minuteOfDay % MINUTES_PER_HOUR,
  };
}

/** Daylight curve: a half-sine from sunrise to sunset peaking at noon. */
export function daylightFraction(phase: number): number {
  if (phase <= SUNRISE_PHASE || phase >= SUNSET_PHASE) return 0;
  return Math.sin((Math.PI * (phase - SUNRISE_PHASE)) / (SUNSET_PHASE - SUNRISE_PHASE));
}

/** The glass is thin and tracks the room: 18 °C before dawn, 22 °C mid-afternoon. */
export function glassTemperatureC(phase: number): number {
  return ROOM_MEAN_TEMP_C + ROOM_TEMP_AMPLITUDE_C * Math.cos(2 * Math.PI * (phase - ROOM_TEMP_PEAK_PHASE));
}

/** The substrate's thermal mass damps and delays the daily swing. */
export function substrateTemperatureC(phase: number): number {
  return (
    ROOM_MEAN_TEMP_C +
    SUBSTRATE_TEMP_AMPLITUDE_C *
      Math.cos(2 * Math.PI * (phase - ROOM_TEMP_PEAK_PHASE - SUBSTRATE_TEMP_LAG_PHASE))
  );
}

/** Bulk headspace air: conductance-weighted mean of the glass and the substrate. */
export function airTemperatureC(phase: number): number {
  return mixAirTemperature(glassTemperatureC(phase), substrateTemperatureC(phase));
}

function mixAirTemperature(glassTempC: number, substrateTempC: number): number {
  return AIR_GLASS_WEIGHT * glassTempC + (1 - AIR_GLASS_WEIGHT) * substrateTempC;
}

/**
 * Forcing at a moment in time. Temperatures depend on the time of day only, so
 * a state's relative humidity maps to a definite amount of vapour no matter
 * which light level the jar is placed in.
 */
export function environmentAt(simTimeMinutes: number, params: SimulationParams = DEFAULT_PARAMS): Environment {
  const phase = phaseOf(simTimeMinutes);
  const daylight = daylightFraction(phase);
  return {
    phase,
    daylight,
    ppfd: PEAK_PPFD * daylight * params.lightLevel,
    roomTempC: glassTemperatureC(phase),
    glassTempC: glassTemperatureC(phase),
    substrateTempC: substrateTemperatureC(phase),
    airTempC: airTemperatureC(phase),
  };
}

/** Saturation vapour pressure over liquid water (Pa). */
export function saturationVaporPressurePa(tempC: number): number {
  return MAGNUS_A_PA * Math.exp((MAGNUS_B * tempC) / (tempC + MAGNUS_C_DEG));
}

/** Water vapour the 1.5 L headspace holds at saturation (µmol); ≈ 1436 µmol (25.9 mg) at 20 °C. */
export function saturationVaporUmol(tempC: number): number {
  return (
    ((saturationVaporPressurePa(tempC) * HEADSPACE_VOLUME_M3) /
      (GAS_CONSTANT_J_PER_MOL_K * (tempC + ZERO_CELSIUS_K))) *
    1e6
  );
}

// ─── Response functions ──────────────────────────────────────────────────────

const clamp01 = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x);

/** Cubic Hermite ramp from 0 at `edge0` to 1 at `edge1`. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Q₁₀ temperature scaling relative to 20 °C. */
function q10Factor(q10: number, tempC: number): number {
  return Math.exp((Math.log(q10) * (tempC - REFERENCE_TEMPERATURE_C)) / 10);
}

/** Michaelis–Menten O₂ dependence, normalised to 1 in the baseline atmosphere. */
export function oxygenLimitation(o2Ppm: number, halfSaturationPpm: number): number {
  const o2 = Math.max(0, o2Ppm);
  return ((o2 / (o2 + halfSaturationPpm)) * (BASELINE_O2_PPM + halfSaturationPpm)) / BASELINE_O2_PPM;
}

/** Moss hydration: desiccated at the wilting point, fully turgid at the optimum. */
export function mossTurgor(soilWaterMm: number): number {
  return smoothstep(WILTING_POINT_MM, MOSS_OPTIMAL_SOIL_WATER_MM, soilWaterMm);
}

/** Decomposer activity: limited by drought, then by waterlogging as pores flood. */
export function decomposerMoisture(soilWaterMm: number): number {
  return (
    smoothstep(DECOMPOSITION_DRY_LIMIT_MM, DECOMPOSITION_MOIST_OPTIMUM_MM, soilWaterMm) *
    (1 - WATERLOGGING_SUPPRESSION * smoothstep(WATERLOGGING_ONSET_MM, SOIL_WATER_CAPACITY_MM, soilWaterMm))
  );
}

/** Relative water activity of the moss/soil surface. */
export function surfaceWaterActivity(soilWaterMm: number): number {
  return 1 - Math.exp(-Math.max(0, soilWaterMm) / SURFACE_DRYING_SCALE_MM);
}

export function metabolicFactor(health: HealthStatus): number {
  switch (health) {
    case 'optimal':
      return 1;
    case 'hypoxic_torpor':
      return TORPOR_METABOLIC_FACTOR;
    case 'lethal_anoxia':
      return 0;
  }
}

// ─── Health diagnostics ──────────────────────────────────────────────────────

/** Classification of an O₂ level with no history (used for fresh states). */
export function classifyHealth(o2Ppm: number): HealthStatus {
  if (o2Ppm < LETHAL_ANOXIA_ENTER_O2_PPM) return 'lethal_anoxia';
  if (o2Ppm < HYPOXIC_TORPOR_ENTER_O2_PPM) return 'hypoxic_torpor';
  return 'optimal';
}

/**
 * Next health status with hysteresis, so the fauna do not flicker in and out
 * of torpor while O₂ hovers around a threshold.
 */
export function nextHealthStatus(current: HealthStatus, o2Ppm: number): HealthStatus {
  if (o2Ppm < LETHAL_ANOXIA_ENTER_O2_PPM) return 'lethal_anoxia';
  switch (current) {
    case 'lethal_anoxia':
      if (o2Ppm <= LETHAL_ANOXIA_EXIT_O2_PPM) return 'lethal_anoxia';
      return o2Ppm > HYPOXIC_TORPOR_EXIT_O2_PPM ? 'optimal' : 'hypoxic_torpor';
    case 'hypoxic_torpor':
      return o2Ppm > HYPOXIC_TORPOR_EXIT_O2_PPM ? 'optimal' : 'hypoxic_torpor';
    case 'optimal':
      return o2Ppm < HYPOXIC_TORPOR_ENTER_O2_PPM ? 'hypoxic_torpor' : 'optimal';
  }
}

// ─── Conversions between the public state and the molar inventory ────────────

const MOSS_UMOL_PER_FRESH_GRAM = MOSS_DRY_MATTER_FRACTION * UMOL_CH2O_PER_GRAM;

export function toInventory(state: TerrariumState): Inventory {
  const vaporCapacity = saturationVaporUmol(airTemperatureC(phaseOf(state.simTimeMinutes)));
  return {
    co2: ppmToUmol(state.co2Ppm),
    o2: ppmToUmol(state.o2Ppm),
    vapor: (state.relativeHumidity / 100) * vaporCapacity,
    soilWater: state.soilWaterMm * UMOL_H2O_PER_MM_SOIL_WATER,
    condensate: state.condensedWaterMl * UMOL_H2O_PER_ML,
    mossCH2O: state.mossBiomassGrams * MOSS_UMOL_PER_FRESH_GRAM,
    detritusCH2O: state.detritusGrams * UMOL_CH2O_PER_GRAM,
  };
}

interface Working {
  t: number;
  health: HealthStatus;
  readonly isopods: number;
  readonly springtails: number;
  readonly inv: Inventory;
}

function fromWorking(w: Working): TerrariumState {
  const phase = phaseOf(w.t);
  const vaporCapacity = saturationVaporUmol(airTemperatureC(phase));
  const { inv } = w;
  return {
    simTimeMinutes: w.t,
    dayNightPhase: phase,
    co2Ppm: umolToPpm(inv.co2),
    o2Ppm: umolToPpm(inv.o2),
    soilWaterMm: inv.soilWater / UMOL_H2O_PER_MM_SOIL_WATER,
    relativeHumidity: (100 * inv.vapor) / vaporCapacity,
    condensedWaterMl: inv.condensate / UMOL_H2O_PER_ML,
    mossBiomassGrams: inv.mossCH2O / MOSS_UMOL_PER_FRESH_GRAM,
    detritusGrams: inv.detritusCH2O / UMOL_CH2O_PER_GRAM,
    isopodCount: w.isopods,
    springtailCount: w.springtails,
    healthStatus: w.health,
  };
}

// ─── Conservation ledger ─────────────────────────────────────────────────────

export interface MassLedger {
  /** Carbon atoms in CO₂, moss and detritus (µmol). */
  readonly carbonUmol: number;
  /** Hydrogen atoms in all water and organic matter (µmol). */
  readonly hydrogenUmol: number;
  /** Oxygen atoms in all gases, water and organic matter (µmol). */
  readonly oxygenUmol: number;
  /** The stoichiometric invariant: CO₂ + O₂ (µmol). */
  readonly co2PlusO2Umol: number;
  /** Mass of every reactive species, moss at fresh weight (mg). N₂/Ar are inert and omitted. */
  readonly reactiveMassMg: number;
}

export function inventoryLedger(inv: Inventory): MassLedger {
  let carbon = 0;
  let hydrogen = 0;
  let oxygen = 0;
  let massUg = 0;
  for (const pool of POOL_NAMES) {
    const amount = inv[pool];
    const atoms = POOL_COMPOSITION[pool];
    carbon += amount * atoms.C;
    hydrogen += amount * atoms.H;
    oxygen += amount * atoms.O;
    massUg += amount * POOL_MOLAR_MASS[pool];
  }
  return {
    carbonUmol: carbon,
    hydrogenUmol: hydrogen,
    oxygenUmol: oxygen,
    co2PlusO2Umol: inv.co2 + inv.o2,
    reactiveMassMg: massUg / 1000,
  };
}

export function massLedger(state: TerrariumState): MassLedger {
  return inventoryLedger(toInventory(state));
}

export type LedgerDrift = { readonly [K in keyof MassLedger]: number };

/**
 * Relative imbalance of every conserved total between two ledgers. Pass the
 * matter that crossed the boundary in between (see boundaryLedger) to check an
 * unsealed jar: then current − reference − boundary must still be zero.
 */
export function ledgerDrift(reference: MassLedger, current: MassLedger, boundary?: MassLedger): LedgerDrift {
  const rel = (key: keyof MassLedger): number => {
    const a = reference[key];
    const b = current[key] - (boundary ? boundary[key] : 0);
    return a === 0 ? Math.abs(b) : (b - a) / Math.abs(a);
  };
  return {
    carbonUmol: rel('carbonUmol'),
    hydrogenUmol: rel('hydrogenUmol'),
    oxygenUmol: rel('oxygenUmol'),
    co2PlusO2Umol: rel('co2PlusO2Umol'),
    reactiveMassMg: rel('reactiveMassMg'),
  };
}

// ─── Fluxes ──────────────────────────────────────────────────────────────────

/** Matter moved during a step (µmol), integrated over `minutes`. */
export interface StepFluxes {
  /** CO₂ fixed by moss (gross primary production). */
  photosynthesis: number;
  /** CO₂ released by moss respiration. */
  mossRespiration: number;
  /** CH₂O moved from living moss to litter. */
  senescence: number;
  /** CO₂ released by microbial decomposition of litter. */
  decomposition: number;
  /** CO₂ released by isopods and springtails feeding on litter. */
  faunaRespiration: number;
  /** H₂O substrate → air (net; negative means deposition onto moss/soil). */
  evaporation: number;
  /** H₂O air → glass (net; negative means dew re-evaporating). */
  condensation: number;
  /** H₂O draining from the glass back into the soil. */
  runoff: number;
  /** CO₂ entering from the room through the open neck (negative: vented). Zero while sealed. */
  ventCo2: number;
  /** O₂ entering from the room through the open neck. */
  ventO2: number;
  /** Water vapour entering from the room (negative: lost to the room). */
  ventWater: number;
  /** Simulated minutes these totals cover. */
  minutes: number;
}

export function zeroFluxes(): StepFluxes {
  return {
    photosynthesis: 0,
    mossRespiration: 0,
    senescence: 0,
    decomposition: 0,
    faunaRespiration: 0,
    evaporation: 0,
    condensation: 0,
    runoff: 0,
    ventCo2: 0,
    ventO2: 0,
    ventWater: 0,
    minutes: 0,
  };
}

/** Add one set of integrated fluxes into another (e.g. to total a run). */
export function accumulateFluxes(into: StepFluxes, from: StepFluxes): StepFluxes {
  for (const key of Object.keys(into) as Array<keyof StepFluxes>) into[key] += from[key];
  return into;
}

/**
 * What crossed the jar's boundary, as a change in each conserved total. While
 * sealed this is zero; unsealed, the ledger must move by exactly this much.
 */
export function boundaryLedger(f: StepFluxes): MassLedger {
  return {
    carbonUmol: f.ventCo2,
    hydrogenUmol: 2 * f.ventWater,
    oxygenUmol: 2 * f.ventCo2 + 2 * f.ventO2 + f.ventWater,
    co2PlusO2Umol: f.ventCo2 + f.ventO2,
    reactiveMassMg: (f.ventCo2 * MOLAR_MASS_CO2 + f.ventO2 * MOLAR_MASS_O2 + f.ventWater * MOLAR_MASS_H2O) / 1000,
  };
}

/** Net change of headspace CO₂ implied by a set of fluxes, in ppm per hour. */
export function netCo2PpmPerHour(f: StepFluxes): number {
  if (f.minutes <= 0) return 0;
  const net = f.mossRespiration + f.decomposition + f.faunaRespiration - f.photosynthesis;
  return (umolToPpm(net) / f.minutes) * MINUTES_PER_HOUR;
}

// ─── Process rates ───────────────────────────────────────────────────────────

const PHOTOSYNTHESIS_MAX_PER_MIN = MOSS_PHOTOSYNTHESIS_MAX / MINUTES_PER_HOUR;
const MOSS_RESPIRATION_PER_MIN = MOSS_RESPIRATION / MINUTES_PER_HOUR;
const SENESCENCE_PER_MIN = 1 / (MOSS_TURNOVER_DAYS * MINUTES_PER_DAY);
const DECOMPOSITION_PER_MIN = DECOMPOSITION_RATE_PER_DAY / MINUTES_PER_DAY;
const ISOPOD_PER_MIN = ISOPOD_RESPIRATION_UMOL_PER_HOUR / MINUTES_PER_HOUR;
const SPRINGTAIL_PER_MIN = SPRINGTAIL_RESPIRATION_UMOL_PER_HOUR / MINUTES_PER_HOUR;

/** Instantaneous reaction rates (µmol per minute), written into `out` in REACTION_NAMES order. */
function reactionRates(w: Working, ppfd: number, tempC: number, out: Float64Array): void {
  const { inv } = w;
  const mossDryG = Math.max(0, inv.mossCH2O) / UMOL_CH2O_PER_GRAM;
  const detritusG = Math.max(0, inv.detritusCH2O) / UMOL_CH2O_PER_GRAM;
  const co2Ppm = umolToPpm(inv.co2);
  const o2Ppm = umolToPpm(inv.o2);
  const soilMm = inv.soilWater / UMOL_H2O_PER_MM_SOIL_WATER;
  const turgor = mossTurgor(soilMm);

  const canopy = MOSS_CANOPY_SATURATION_G_DRY * (1 - Math.exp(-mossDryG / MOSS_CANOPY_SATURATION_G_DRY));
  const light = ppfd / (ppfd + LIGHT_HALF_SATURATION_PPFD);
  const co2Above = Math.max(0, co2Ppm - CO2_COMPENSATION_PPM);
  const carbonSupply = co2Above / (co2Above + CO2_HALF_SATURATION_PPM);
  out[0] =
    PHOTOSYNTHESIS_MAX_PER_MIN * canopy * light * carbonSupply * turgor * q10Factor(Q10_PHOTOSYNTHESIS, tempC);

  out[1] =
    MOSS_RESPIRATION_PER_MIN *
    mossDryG *
    (MOSS_DORMANT_RESPIRATION_FRACTION + (1 - MOSS_DORMANT_RESPIRATION_FRACTION) * turgor) *
    q10Factor(Q10_MOSS_RESPIRATION, tempC) *
    oxygenLimitation(o2Ppm, MOSS_O2_HALF_SATURATION_PPM);

  out[2] = Math.max(0, inv.mossCH2O) * SENESCENCE_PER_MIN * (1 + MOSS_DROUGHT_SENESCENCE_FACTOR * (1 - turgor));

  out[3] =
    Math.max(0, inv.detritusCH2O) *
    DECOMPOSITION_PER_MIN *
    q10Factor(Q10_DECOMPOSITION, tempC) *
    decomposerMoisture(soilMm) *
    oxygenLimitation(o2Ppm, MICROBE_O2_HALF_SATURATION_PPM);

  const routine = w.isopods * ISOPOD_PER_MIN + w.springtails * SPRINGTAIL_PER_MIN;
  out[4] =
    routine *
    metabolicFactor(w.health) *
    (detritusG / (detritusG + FAUNA_FOOD_HALF_SATURATION_G)) *
    q10Factor(Q10_FAUNA, tempC) *
    oxygenLimitation(o2Ppm, FAUNA_O2_HALF_SATURATION_PPM);
}

/** Never let a limited pool drain to exactly zero through rounding. */
const LIMITER_SAFETY = 1 - 2 ** -40;

/**
 * Positivity-preserving flux limiter. If the reactions would together consume
 * more of a pool than it holds, every reaction drawing on that pool is scaled
 * back proportionally. Scaling a reaction keeps its stoichiometry intact, so
 * the limiter can never break conservation — it only slows the step down.
 */
function limitExtents(inv: Inventory, extents: Float64Array): void {
  const scale = scratchScale.fill(1);
  for (let i = 0; i < FLAT_CONSUMERS.length; i++) {
    const { pool, reactions, coefs } = FLAT_CONSUMERS[i]!;
    let demand = 0;
    for (let j = 0; j < reactions.length; j++) demand += coefs[j]! * extents[reactions[j]!]!;
    const available = Math.max(0, inv[pool]);
    if (demand > available) {
      const s = (available / demand) * LIMITER_SAFETY;
      for (let j = 0; j < reactions.length; j++) {
        const r = reactions[j]!;
        if (s < scale[r]!) scale[r] = s;
      }
    }
  }
  for (let r = 0; r < extents.length; r++) extents[r] = extents[r]! * scale[r]!;
}

/** Apply limited reaction extents to the inventory. */
function applyReactions(inv: Inventory, extents: Float64Array): void {
  for (let r = 0; r < FLAT_REACTIONS.length; r++) {
    const extent = extents[r]!;
    if (extent === 0) continue;
    const { pools, coefs } = FLAT_REACTIONS[r]!;
    for (let j = 0; j < pools.length; j++) inv[pools[j]!] += coefs[j]! * extent;
  }
}

const scratchRates = new Float64Array(REACTION_NAMES.length);
const scratchScale = new Float64Array(REACTION_NAMES.length);

// ─── Water transfers ─────────────────────────────────────────────────────────

const CONDENSATE_MAX_UMOL = CONDENSATE_MAX_ML * UMOL_H2O_PER_ML;
const CONDENSATE_BEADING_UMOL = CONDENSATE_BEADING_ML * UMOL_H2O_PER_ML;

/**
 * Implicit (backward-Euler) vapour exchange between the air, the moss/soil
 * surface and the glass. Each surface pulls the air towards its own saturation
 * level; a surface that would give up more water than it holds is clamped to
 * what it has (an empty dew film simply stops evaporating).
 */
/** Vapour the headspace would hold if it were filled with room air (µmol). */
const ROOM_VAPOR_UMOL = (ROOM_AIR_RELATIVE_HUMIDITY / 100) * saturationVaporUmol(ROOM_AIR_TEMP_C);

function exchangeVapor(
  inv: Inventory,
  glassTempC: number,
  substrateTempC: number,
  dt: number,
  sealed: boolean,
  fluxes: StepFluxes,
): void {
  const soilMm = inv.soilWater / UMOL_H2O_PER_MM_SOIL_WATER;
  const surfaceTarget = saturationVaporUmol(substrateTempC) * surfaceWaterActivity(soilMm);
  const glassTarget = saturationVaporUmol(glassTempC);
  const kSurface = SURFACE_VAPOR_EXCHANGE_PER_MIN * dt;
  const kGlass = GLASS_VAPOR_EXCHANGE_PER_MIN * dt;
  // Unsealed, the room is a third, inexhaustible reservoir pulling on the air.
  const kRoom = sealed ? 0 : VENT_RATE_H2O_PER_MIN * dt;

  let surfaceCapped = false;
  let glassCapped = false;
  let fromSurface = 0;
  let fromGlass = 0;
  let fromRoom = 0;
  // Active-set solve: at most one clamp per surface, so ≤ 3 passes.
  for (let pass = 0; pass < 3; pass++) {
    const vapor =
      (inv.vapor +
        (surfaceCapped ? inv.soilWater : kSurface * surfaceTarget) +
        (glassCapped ? inv.condensate : kGlass * glassTarget) +
        kRoom * ROOM_VAPOR_UMOL) /
      (1 + (surfaceCapped ? 0 : kSurface) + (glassCapped ? 0 : kGlass) + kRoom);
    fromSurface = surfaceCapped ? inv.soilWater : kSurface * (surfaceTarget - vapor);
    fromGlass = glassCapped ? inv.condensate : kGlass * (glassTarget - vapor);
    fromRoom = kRoom * (ROOM_VAPOR_UMOL - vapor);
    if (!surfaceCapped && fromSurface > inv.soilWater) {
      surfaceCapped = true;
    } else if (!glassCapped && fromGlass > inv.condensate) {
      glassCapped = true;
    } else {
      break;
    }
  }

  inv.soilWater -= fromSurface;
  inv.vapor += fromSurface;
  inv.condensate -= fromGlass;
  inv.vapor += fromGlass;
  inv.vapor += fromRoom;
  // Only reachable in a bone-dry jar, where rounding can leave −1e-13 µmol.
  if (inv.vapor < 0) inv.vapor = 0;
  fluxes.evaporation += fromSurface;
  fluxes.condensation -= fromGlass;
  fluxes.ventWater += fromRoom;
}

const ROOM_CO2_UMOL = ppmToUmol(ROOM_AIR_CO2_PPM);
const ROOM_O2_UMOL = ppmToUmol(ROOM_AIR_O2_PPM);
const VENT_CO2_FRACTION_PER_STEP = -Math.expm1(-VENT_RATE_CO2_PER_MIN * SIM_DT_MINUTES);
const VENT_O2_FRACTION_PER_STEP = -Math.expm1(-VENT_RATE_O2_PER_MIN * SIM_DT_MINUTES);

/**
 * CO₂ and O₂ diffusing through the open neck. Each relaxes exponentially
 * towards room air, integrated exactly over the step, so it cannot overshoot.
 */
function ventGases(inv: Inventory, dt: number, fluxes: StepFluxes): void {
  const co2Fraction = dt === SIM_DT_MINUTES ? VENT_CO2_FRACTION_PER_STEP : -Math.expm1(-VENT_RATE_CO2_PER_MIN * dt);
  const o2Fraction = dt === SIM_DT_MINUTES ? VENT_O2_FRACTION_PER_STEP : -Math.expm1(-VENT_RATE_O2_PER_MIN * dt);
  const dCo2 = (ROOM_CO2_UMOL - inv.co2) * co2Fraction;
  const dO2 = (ROOM_O2_UMOL - inv.o2) * o2Fraction;
  inv.co2 += dCo2;
  inv.o2 += dO2;
  fluxes.ventCo2 += dCo2;
  fluxes.ventO2 += dO2;
}

/**
 * Air cannot hold more than saturation at its own temperature: any excess
 * condenses as fog onto the colder of the two surfaces.
 */
function settleSupersaturation(
  inv: Inventory,
  glassTempC: number,
  substrateTempC: number,
  fluxes: StepFluxes,
): void {
  // Same expression as airTemperatureC(), so the state reads back exactly RH = 100 %.
  const capacity = saturationVaporUmol(mixAirTemperature(glassTempC, substrateTempC));
  const excess = inv.vapor - capacity;
  if (excess <= 0) return;
  inv.vapor = capacity;
  if (glassTempC <= substrateTempC) {
    inv.condensate += excess;
    fluxes.condensation += excess;
  } else {
    inv.soilWater += excess;
    fluxes.evaporation -= excess;
  }
}

const RUNOFF_FRACTION_PER_STEP = -Math.expm1(-SIM_DT_MINUTES / CONDENSATE_RUNOFF_TIME_MIN);

/** Droplets above the beading threshold run down the glass into the soil. */
function drainCondensate(inv: Inventory, dt: number, fluxes: StepFluxes): void {
  let runoff = 0;
  if (inv.condensate > CONDENSATE_BEADING_UMOL) {
    const fraction =
      dt === SIM_DT_MINUTES ? RUNOFF_FRACTION_PER_STEP : -Math.expm1(-dt / CONDENSATE_RUNOFF_TIME_MIN);
    runoff = (inv.condensate - CONDENSATE_BEADING_UMOL) * fraction;
  }
  if (inv.condensate - runoff > CONDENSATE_MAX_UMOL) runoff = inv.condensate - CONDENSATE_MAX_UMOL;
  if (runoff <= 0) return;
  inv.condensate -= runoff;
  inv.soilWater += runoff;
  fluxes.runoff += runoff;
}

// ─── Integration ─────────────────────────────────────────────────────────────

/** Advance the working state from w.t to tEnd (≤ MAX_STEP_MINUTES later). */
function integrate(w: Working, tEnd: number, lightLevel: number, sealed: boolean, fluxes: StepFluxes): void {
  const dt = tEnd - w.t;
  const { inv } = w;

  // 1. Biology — explicit, with forcing sampled at the step midpoint.
  const phaseMid = phaseOf(w.t + dt / 2);
  const extents = scratchRates;
  reactionRates(w, PEAK_PPFD * daylightFraction(phaseMid) * lightLevel, substrateTemperatureC(phaseMid), extents);
  for (let r = 0; r < extents.length; r++) extents[r] = extents[r]! * dt;
  limitExtents(inv, extents);
  applyReactions(inv, extents);
  fluxes.photosynthesis += extents[0]!;
  fluxes.mossRespiration += extents[1]!;
  fluxes.senescence += extents[2]!;
  fluxes.decomposition += extents[3]!;
  fluxes.faunaRespiration += extents[4]!;

  // 2. Open neck — gases diffuse to and from the room.
  if (!sealed) ventGases(inv, dt, fluxes);

  // 3. Water — implicit, against end-of-step temperatures.
  const phaseEnd = phaseOf(tEnd);
  const glassTempC = glassTemperatureC(phaseEnd);
  const substrateTempC = substrateTemperatureC(phaseEnd);
  exchangeVapor(inv, glassTempC, substrateTempC, dt, sealed, fluxes);
  settleSupersaturation(inv, glassTempC, substrateTempC, fluxes);
  drainCondensate(inv, dt, fluxes);
  fluxes.minutes += dt;

  // 4. Clock and fauna diagnostics.
  w.t = tEnd;
  w.health = nextHealthStatus(w.health, umolToPpm(inv.o2));
}

export interface StepResult {
  readonly state: TerrariumState;
  readonly fluxes: StepFluxes;
}

/**
 * Advance a state by `dtMinutes`, returning the new state and the matter moved.
 * Intervals longer than MAX_STEP_MINUTES are subdivided into equal sub-steps.
 * Pure: the input state is never mutated.
 */
export function stepDetailed(
  state: TerrariumState,
  dtMinutes: number = SIM_DT_MINUTES,
  params: SimulationParams = DEFAULT_PARAMS,
): StepResult {
  if (!Number.isFinite(dtMinutes) || dtMinutes < 0) {
    throw new RangeError(`dtMinutes must be a finite, non-negative number (got ${dtMinutes})`);
  }
  if (!Number.isFinite(params.lightLevel) || params.lightLevel < 0) {
    throw new RangeError(`lightLevel must be a finite, non-negative number (got ${params.lightLevel})`);
  }
  if (params.sealed !== undefined && typeof params.sealed !== 'boolean') {
    throw new RangeError(`sealed must be a boolean when given (got ${String(params.sealed)})`);
  }
  const sealed = params.sealed ?? true;

  if (dtMinutes === 0) return { state: { ...state }, fluxes: zeroFluxes() };

  const w: Working = {
    t: state.simTimeMinutes,
    health: state.healthStatus,
    isopods: state.isopodCount,
    springtails: state.springtailCount,
    inv: toInventory(state),
  };
  const fluxes = zeroFluxes();
  const t0 = state.simTimeMinutes;
  const substeps = Math.max(1, Math.ceil(dtMinutes / MAX_STEP_MINUTES - 1e-9));
  const h = dtMinutes / substeps;
  for (let i = 1; i <= substeps; i++) {
    integrate(w, i === substeps ? t0 + dtMinutes : t0 + i * h, params.lightLevel, sealed, fluxes);
  }
  return { state: fromWorking(w), fluxes };
}

/** Advance a state by `dtMinutes` (default: one fixed step). Pure. */
export function step(
  state: TerrariumState,
  dtMinutes: number = SIM_DT_MINUTES,
  params: SimulationParams = DEFAULT_PARAMS,
): TerrariumState {
  return stepDetailed(state, dtMinutes, params).state;
}

// ─── Construction & validation ───────────────────────────────────────────────

/**
 * A freshly sealed jar at 07:00 on day 1. Overrides are validated; the day/night
 * phase is always derived from simTimeMinutes, and the health status from O₂
 * unless given explicitly.
 */
export function createInitialState(overrides: Partial<TerrariumState> = {}): TerrariumState {
  const simTimeMinutes = overrides.simTimeMinutes ?? BASELINE_CLOCK_MINUTES;
  const o2Ppm = overrides.o2Ppm ?? BASELINE_O2_PPM;
  const state: TerrariumState = {
    co2Ppm: BASELINE_CO2_PPM,
    soilWaterMm: BASELINE_SOIL_WATER_MM,
    relativeHumidity: BASELINE_RELATIVE_HUMIDITY,
    condensedWaterMl: BASELINE_CONDENSATE_ML,
    mossBiomassGrams: BASELINE_MOSS_FRESH_G,
    detritusGrams: BASELINE_DETRITUS_G,
    isopodCount: BASELINE_ISOPOD_COUNT,
    springtailCount: BASELINE_SPRINGTAIL_COUNT,
    healthStatus: classifyHealth(o2Ppm),
    ...overrides,
    simTimeMinutes,
    dayNightPhase: phaseOf(simTimeMinutes),
    o2Ppm,
  };
  const problems = validateState(state);
  if (state.soilWaterMm > SOIL_WATER_CAPACITY_MM) {
    problems.push(`soilWaterMm ${state.soilWaterMm} exceeds the ${SOIL_WATER_CAPACITY_MM} mm capacity`);
  }
  if (problems.length > 0) throw new RangeError(`Invalid terrarium state: ${problems.join('; ')}`);
  return state;
}

/** Floating-point slack on upper bounds that are reached by exact clamps. */
const BOUND_TOLERANCE = 1e-9;

/** Every way a state violates the model's invariants (empty when valid). */
export function validateState(state: TerrariumState): string[] {
  const problems: string[] = [];
  const numeric: Array<keyof TerrariumState> = [
    'simTimeMinutes',
    'dayNightPhase',
    'co2Ppm',
    'o2Ppm',
    'soilWaterMm',
    'relativeHumidity',
    'condensedWaterMl',
    'mossBiomassGrams',
    'detritusGrams',
    'isopodCount',
    'springtailCount',
  ];
  for (const key of numeric) {
    const value = state[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) problems.push(`${key} must be a finite number`);
  }
  if (problems.length > 0) return problems;

  const nonNegative: Array<keyof TerrariumState> = [
    'co2Ppm',
    'o2Ppm',
    'soilWaterMm',
    'condensedWaterMl',
    'mossBiomassGrams',
    'detritusGrams',
  ];
  for (const key of nonNegative) {
    if ((state[key] as number) < 0) problems.push(`${key} must be ≥ 0 (got ${state[key]})`);
  }
  if (state.co2Ppm + state.o2Ppm > 1e6) problems.push('co2Ppm + o2Ppm cannot exceed 1,000,000 ppm');
  if (state.relativeHumidity < 0 || state.relativeHumidity > 100 + BOUND_TOLERANCE) {
    problems.push(`relativeHumidity must be within 0–100 % (got ${state.relativeHumidity})`);
  }
  if (state.condensedWaterMl > CONDENSATE_MAX_ML + BOUND_TOLERANCE) {
    problems.push(`condensedWaterMl must be ≤ ${CONDENSATE_MAX_ML} mL (got ${state.condensedWaterMl})`);
  }
  for (const key of ['isopodCount', 'springtailCount'] as const) {
    if (!Number.isInteger(state[key]) || state[key] < 0) problems.push(`${key} must be a non-negative integer`);
  }
  if (state.dayNightPhase < 0 || state.dayNightPhase >= 1) {
    problems.push(`dayNightPhase must be within [0, 1) (got ${state.dayNightPhase})`);
  } else if (Math.abs(state.dayNightPhase - phaseOf(state.simTimeMinutes)) > 1e-9) {
    problems.push('dayNightPhase is inconsistent with simTimeMinutes');
  }
  if (!HEALTH_STATUSES.includes(state.healthStatus)) {
    problems.push(`healthStatus must be one of ${HEALTH_STATUSES.join(', ')}`);
  }
  return problems;
}

export function assertValidState(state: TerrariumState): void {
  const problems = validateState(state);
  if (problems.length > 0) throw new RangeError(`Invalid terrarium state: ${problems.join('; ')}`);
}
