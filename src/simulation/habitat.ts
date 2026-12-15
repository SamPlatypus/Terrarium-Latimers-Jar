/**
 * Latimer's Jar — geometry of the water and the living layer.
 *
 * Pure functions shared by the engine, the fauna and the renderer, so that
 * what is simulated, where animals walk and what is drawn always agree.
 *
 * Hydrology. The 9.5 cm bore has a cross-section of 70.88 cm², so every
 * centimetre of open water is 70.9 mL and 1 mm of "water depth" over the bore
 * is 7.09 mL wherever that water sits. The substrate stack (clay-ball drainage,
 * mesh, charcoal, soil) shares one porosity, ≈ 71 %, and holds 50 mm when
 * saturated. Water lives in two states:
 *
 *  1. capillary (bound) water, held in the pores against gravity up to each
 *     stratum's field capacity — 25 mm for the whole stack;
 *  2. free (gravitational) water: everything beyond field capacity drains to
 *     the bottom and stands as a water table. It fills the drained pores of
 *     the clay balls first, then the mesh and charcoal, then the soil, and once
 *     the stack is saturated it pools on the surface, over the litter and moss.
 *
 * A stratum's drained pore space is (porosity − field capacity) of its volume,
 * so 1 cm of water-table rise costs 70.88 × (φ − θ_fc) mL: 44.6 mL in the clay
 * balls, 13.1 mL in the soil and 70.9 mL in open water.
 *
 * Heights are centimetres: the water table is measured up from the jar floor;
 * a water *level* is relative to the soil surface (negative inside the
 * substrate, positive when standing), the same frame the fauna use.
 */
import {
  ALPINE_BASELINE_DETRITUS_G,
  BASELINE_DETRITUS_G,
  BASELINE_MOSS_FRESH_G,
  CUSHION_BASELINE_FRESH_G,
  ML_PER_MM_SOIL_WATER,
  SUCCULENT_BASELINE_DRY_G,
} from './constants';
import { CLASSIC_JAR, type JarType, type JarTypeId, type StratumName } from './jarTypes';

export type { StratumName };

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

// ─── Strata ──────────────────────────────────────────────────────────────────

export interface Stratum {
  readonly name: StratumName;
  readonly label: string;
  /** Bottom and top of the stratum, above the jar floor (cm). */
  readonly bottomCm: number;
  readonly topCm: number;
  readonly thicknessCm: number;
  /** Pore volume as a fraction of the stratum's volume. */
  readonly porosity: number;
  /** Capillary water held against gravity, as a fraction of the stratum's volume. */
  readonly fieldCapacity: number;
  /** Free water (mm over the bore) it takes to fill the stratum's drained pores. */
  readonly freeCapacityMm: number;
}

function buildStrata(jar: JarType): readonly Stratum[] {
  let bottom = 0;
  return Object.freeze(
    jar.strata.map((spec) => {
      const { name, label, thicknessCm, porosity, fieldCapacity } = spec;
      const stratum: Stratum = Object.freeze({
        name,
        label,
        bottomCm: bottom,
        topCm: bottom + thicknessCm,
        thicknessCm,
        porosity,
        fieldCapacity,
        freeCapacityMm: (porosity - fieldCapacity) * thicknessCm * 10,
      });
      bottom += thicknessCm;
      return stratum;
    }),
  );
}

const STRATA_CACHE = new Map<JarTypeId, readonly Stratum[]>();

/** A jar's substrate from the jar floor up, with each stratum's place and drained pore space. */
export function hydraulicStrata(jar: JarType = CLASSIC_JAR): readonly Stratum[] {
  let strata = STRATA_CACHE.get(jar.id);
  if (!strata) {
    strata = buildStrata(jar);
    STRATA_CACHE.set(jar.id, strata);
  }
  return strata;
}

/** The moss jar's substrate from the jar floor up. */
export const HYDRAULIC_STRATA: readonly Stratum[] = hydraulicStrata(CLASSIC_JAR);

/** The stratum whose pores decide whether the substrate's decomposers can breathe. */
function aerationStratum(jar: JarType): Stratum {
  const strata = hydraulicStrata(jar);
  return strata.find((s) => s.name === jar.aerationStratum) ?? strata[strata.length - 1]!;
}

/** Water the moss jar's stack holds when every pore is full (mm): the 50 mm capacity. */
export const SATURATION_MM = CLASSIC_JAR.saturationMm;

/**
 * Height of the water table above the jar floor (cm) for a given amount of
 * free water in the substrate (mm). Piecewise linear: each stratum's drained
 * pores fill in turn, from the bottom up. Capped at the soil surface.
 */
export function waterTableHeightCm(freeMm: number, jar: JarType = CLASSIC_JAR): number {
  let remaining = Math.max(0, freeMm);
  for (const stratum of hydraulicStrata(jar)) {
    if (remaining <= stratum.freeCapacityMm) {
      return stratum.bottomCm + remaining / ((stratum.porosity - stratum.fieldCapacity) * 10);
    }
    remaining -= stratum.freeCapacityMm;
  }
  return jar.substrateDepthCm;
}

/** Free water (mm) that stands the table at `heightCm` above the floor: the inverse of waterTableHeightCm. */
export function freeWaterForTableCm(heightCm: number, jar: JarType = CLASSIC_JAR): number {
  const h = clamp(heightCm, 0, jar.substrateDepthCm);
  let free = 0;
  for (const stratum of hydraulicStrata(jar)) {
    if (h <= stratum.topCm) return free + (h - stratum.bottomCm) * (stratum.porosity - stratum.fieldCapacity) * 10;
    free += stratum.freeCapacityMm;
  }
  return free;
}

/**
 * Share of the soil stratum's pores holding water (0–1): the top soil in the
 * moss jar, the sand in the desert jar. Below field capacity every stratum is
 * equally far below its own; above it, the stratum sits at field capacity over
 * the water table and is saturated beneath it.
 */
export function soilPoreSaturation(substrateMm: number, jar: JarType = CLASSIC_JAR): number {
  const w = clamp(substrateMm, 0, jar.saturationMm);
  const soil = aerationStratum(jar);
  if (w <= jar.fieldCapacityMm) return ((w / jar.fieldCapacityMm) * soil.fieldCapacity) / soil.porosity;
  const table = waterTableHeightCm(w - jar.fieldCapacityMm, jar);
  const saturated = clamp(table - soil.bottomCm, 0, soil.thicknessCm);
  return (soil.fieldCapacity * (soil.thicknessCm - saturated) + soil.porosity * saturated) / (soil.porosity * soil.thicknessCm);
}

/**
 * Aerobic activity left in the soil as its pores flood: unrestricted up to
 * 80 % saturation, choked off smoothly to nothing in fully saturated soil.
 */
export function soilAeration(substrateMm: number, jar: JarType = CLASSIC_JAR): number {
  const onset = jar.decomposers.anoxiaOnsetSaturation;
  const t = clamp((soilPoreSaturation(substrateMm, jar) - onset) / (1 - onset), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

export interface Hydrology {
  /** Water in the substrate's pores (mm): capillary plus gravitational. */
  readonly substrateMm: number;
  /** Capillary (bound) water, up to field capacity (mm). */
  readonly capillaryMm: number;
  /** Free water: drained into the water table, plus any standing on the surface (mm). */
  readonly freeMm: number;
  readonly freeMl: number;
  /** Water table above the jar floor (cm); 0 when there is no free water. */
  readonly tableCm: number;
  /** Free-water level relative to the soil surface (cm): < 0 inside the substrate, > 0 standing. */
  readonly levelCm: number;
  /** Depth of water standing over the soil (cm). */
  readonly standingCm: number;
  readonly standingMl: number;
  /** Share of the soil's pores holding water (0–1). */
  readonly soilSaturation: number;
  /** Where the water table is. */
  readonly stratum: StratumName | 'surface' | 'none';
}

/** The water in the jar, split into its physical states. Pure. */
export function hydrologyOf(soilWaterMm: number, standingWaterMm = 0, jar: JarType = CLASSIC_JAR): Hydrology {
  const substrateMm = clamp(soilWaterMm, 0, jar.saturationMm);
  const standingMm = Math.max(0, standingWaterMm);
  const capillaryMm = Math.min(substrateMm, jar.fieldCapacityMm);
  const drainedMm = substrateMm - capillaryMm;
  const freeMm = drainedMm + standingMm;
  const standingCm = standingMm / 10;
  let tableCm = 0;
  let stratum: Hydrology['stratum'] = 'none';
  if (standingMm > 0) {
    tableCm = jar.substrateDepthCm;
    stratum = 'surface';
  } else if (drainedMm > 0) {
    tableCm = waterTableHeightCm(drainedMm, jar);
    const strata = hydraulicStrata(jar);
    stratum = (strata.find((s) => tableCm <= s.topCm) ?? strata[strata.length - 1]!).name;
  }
  return {
    substrateMm,
    capillaryMm,
    freeMm,
    freeMl: freeMm * ML_PER_MM_SOIL_WATER,
    tableCm,
    levelCm: standingMm > 0 ? standingCm : tableCm - jar.substrateDepthCm,
    standingCm,
    standingMl: standingMm * ML_PER_MM_SOIL_WATER,
    soilSaturation: standingMm > 0 ? 1 : soilPoreSaturation(substrateMm, jar),
    stratum,
  };
}

/** Split a total depth of liquid in the bed (mm) into substrate water and standing water. */
export function splitBedWater(totalMm: number, jar: JarType = CLASSIC_JAR): { soilWaterMm: number; standingWaterMm: number } {
  const total = Math.max(0, totalMm);
  const saturation = jar.saturationMm;
  return total <= saturation
    ? { soilWaterMm: total, standingWaterMm: 0 }
    : { soilWaterMm: saturation, standingWaterMm: total - saturation };
}

/** Air space left over the substrate and any standing water (mL). */
export function headspaceForStanding(standingWaterMm: number, jar: JarType = CLASSIC_JAR): number {
  return jar.headspaceMl - Math.max(0, standingWaterMm) * ML_PER_MM_SOIL_WATER;
}

// ─── The living layer ────────────────────────────────────────────────────────

/** Thickness of the leaf-litter band lying on the soil (cm). */
export function litterThicknessCm(detritusGrams: number): number {
  return 0.12 + 0.32 * clamp(detritusGrams / BASELINE_DETRITUS_G, 0, 2.5) ** 0.7;
}

/** Height scale of the moss carpet's cushions (cm). */
export function mossHeightCm(mossGrams: number): number {
  const vigor = clamp(mossGrams / BASELINE_MOSS_FRESH_G, 0, 3);
  return 1.25 * (0.45 + 0.55 * Math.sqrt(vigor));
}

/** Share of the carpet's cushions grown in (0–1): a thin, failing carpet shows bare litter. */
export function mossCoverage(mossGrams: number): number {
  return clamp(clamp(mossGrams / BASELINE_MOSS_FRESH_G, 0, 3) ** 0.6 * 0.96, 0, 1);
}

/** Cushions stand 0.75–1.2 × the carpet's height scale… */
export const MOSS_CUSHION_MIN_LIFT = 0.75;
export const MOSS_CUSHION_MAX_LIFT = 1.2;
/** …and a cushion's dome peaks at 15/16 of its lift. */
export const MOSS_DOME_PEAK = 0.9375;

export interface LivingLayer {
  /** Thickness of the litter band (cm above the soil surface). */
  readonly litterCm: number;
  /** Top of the litter, where pill bugs walk. */
  readonly litterTopCm: number;
  /** Where the moss carpet is rooted. */
  readonly mossBaseCm: number;
  /** Typical top of the cushions. */
  readonly mossTopCm: number;
  /** Top of the tallest cushion: water above this submerges the whole carpet. */
  readonly canopyTopCm: number;
}

export function livingLayer(detritusGrams: number, mossGrams: number): LivingLayer {
  const litterCm = litterThicknessCm(detritusGrams);
  const mossBaseCm = litterCm * 0.55;
  const height = mossHeightCm(mossGrams);
  return {
    litterCm,
    litterTopCm: litterCm * 0.75,
    mossBaseCm,
    mossTopCm: mossBaseCm + height * 0.85,
    canopyTopCm: mossBaseCm + height * MOSS_CUSHION_MAX_LIFT * MOSS_DOME_PEAK,
  };
}

/** Fraction of a band from `bottomCm` to `topCm` lying below a water level (0–1). */
export function submergedFraction(levelCm: number, bottomCm: number, topCm: number): number {
  if (topCm <= bottomCm) return levelCm >= topCm ? 1 : 0;
  return clamp((levelCm - bottomCm) / (topCm - bottomCm), 0, 1);
}

// ─── The desert jar's surface ────────────────────────────────────────────────

/** The few dry leaves lying on the sand (cm). */
export function desertLitterCm(detritusGrams: number): number {
  return 0.06 + 0.1 * clamp(detritusGrams / 0.3, 0, 3) ** 0.7;
}

/** The rosette's size relative to its baseline (1 at the starting dry mass), shrinking as it parches. */
export function rosetteScale(succulentDryGrams: number, hydration: number): number {
  const growth = clamp(succulentDryGrams / SUCCULENT_BASELINE_DRY_G, 0, 3) ** (1 / 3);
  return growth * (0.82 + 0.18 * clamp(hydration, 0, 1));
}

export interface DesertLayer {
  /** Thickness of the scattered dry leaves (cm above the sand). */
  readonly litterCm: number;
  /** Where the woodlouse walks: the surface of the gravel and sand. */
  readonly litterTopCm: number;
  /** Top of the rosette (cm above the surface): water above this covers the whole plant. */
  readonly plantTopCm: number;
}

export function desertLayer(detritusGrams: number, succulentDryGrams: number, rosetteHeightCm: number, hydration: number): DesertLayer {
  const litterCm = desertLitterCm(detritusGrams);
  return {
    litterCm,
    litterTopCm: litterCm * 0.5,
    plantTopCm: rosetteHeightCm * rosetteScale(succulentDryGrams, hydration),
  };
}

// ─── The alpine jar's surface ────────────────────────────────────────────────

/** The dead leaves lying on the organic layer and tucked into the cushion (cm). */
export function alpineLitterCm(detritusGrams: number): number {
  return 0.05 + 0.12 * clamp(detritusGrams / ALPINE_BASELINE_DETRITUS_G, 0, 3) ** 0.7;
}

/** The cushion's size relative to its baseline (1 at the starting fresh mass). */
export function cushionScale(cushionFreshGrams: number): number {
  return clamp(cushionFreshGrams / CUSHION_BASELINE_FRESH_G, 0, 3) ** (1 / 3);
}

export interface AlpineLayer {
  /** Thickness of the dead leaves on the organic layer (cm). */
  readonly litterCm: number;
  /** Where the springtails walk: the top of the organic layer and its litter. */
  readonly litterTopCm: number;
  /** Top of the cushion (cm above the surface): water above this covers the whole plant. */
  readonly plantTopCm: number;
}

export function alpineLayer(detritusGrams: number, cushionFreshGrams: number, cushionHeightCm: number): AlpineLayer {
  const litterCm = alpineLitterCm(detritusGrams);
  return {
    litterCm,
    litterTopCm: litterCm * 0.5,
    plantTopCm: cushionHeightCm * cushionScale(cushionFreshGrams),
  };
}
