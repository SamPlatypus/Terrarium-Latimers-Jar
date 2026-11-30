/**
 * Shared geometry of the living layer, in centimetres, used by both the
 * renderer and the fauna agents so that what is drawn and where animals walk
 * always agree. The physics of it (strata, water table, litter and moss
 * heights) lives in simulation/habitat.ts; this adds the layout of the moss
 * cushions across the bore and the water level the animals respond to.
 *
 * Coordinates: x runs from the inner left wall (0) to the right wall
 * (JAR_INNER_DIAMETER_CM); y is height above the soil surface (negative is
 * inside the soil, visible on the cut face).
 */
import { BASELINE_SOIL_WATER_MM, JAR_INNER_DIAMETER_CM } from '../simulation/constants';
import type { TerrariumState } from '../simulation/engine';
import {
  MOSS_CUSHION_MAX_LIFT,
  MOSS_CUSHION_MIN_LIFT,
  MOSS_DOME_PEAK,
  hydrologyOf,
  litterThicknessCm,
  livingLayer,
  mossCoverage,
  mossHeightCm,
} from '../simulation/habitat';

export { litterThicknessCm, mossCoverage, mossHeightCm };

/** One cushion of the moss carpet: its span across the bore, relative height, and when it grows in. */
export interface Cushion {
  readonly x0: number;
  readonly x1: number;
  /** Height relative to the carpet's height scale (0.75–1.2). */
  readonly lift: number;
  /** Shown once the carpet's coverage reaches this (0–1). */
  readonly threshold: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The carpet's overlapping cushions, left to right; the same in every jar. */
export const MOSS_CUSHIONS: readonly Cushion[] = (() => {
  const rand = mulberry32(0xc05410);
  const cushions: Cushion[] = [];
  for (let x = -0.3; x < JAR_INNER_DIAMETER_CM; ) {
    const span = 0.7 + rand() * 0.6;
    cushions.push(
      Object.freeze({
        x0: x,
        x1: x + span,
        lift: MOSS_CUSHION_MIN_LIFT + rand() * (MOSS_CUSHION_MAX_LIFT - MOSS_CUSHION_MIN_LIFT),
        threshold: rand(),
      }),
    );
    x += span * (0.55 + rand() * 0.2);
  }
  return Object.freeze(cushions);
})();

/** A cushion's dome across its span (u from 0 to 1), peaking at MOSS_DOME_PEAK of its lift. */
export function cushionProfile(u: number): number {
  return 4 * MOSS_DOME_PEAK * u * (1 - u);
}

export interface Habitat {
  /** Inner width of the jar (cm). */
  readonly width: number;
  /** Top of the litter, where isopods walk (cm above the soil surface). */
  readonly litterTop: number;
  /** Base of the moss carpet (cm above the soil surface). */
  readonly mossBase: number;
  /** Typical top of the moss cushions (cm above the soil surface). */
  readonly mossTop: number;
  /** Height scale of the cushions (cm) and the share of them grown in (0–1). */
  readonly mossHeight: number;
  readonly mossCoverage: number;
  /** Top of the tallest cushion (cm above the soil surface). */
  readonly canopyTop: number;
  /** Free-water level (cm): below zero it is the water table inside the substrate, above zero it stands. */
  readonly waterLevel: number;
  /** Whether water stands over the soil surface. */
  readonly flooded: boolean;
}

type HabitatSource = Pick<TerrariumState, 'detritusGrams' | 'mossBiomassGrams'> &
  Partial<Pick<TerrariumState, 'soilWaterMm' | 'standingWaterMm'>>;

export function habitatFor(state: HabitatSource): Habitat {
  const layer = livingLayer(state.detritusGrams, state.mossBiomassGrams);
  const water = hydrologyOf(state.soilWaterMm ?? BASELINE_SOIL_WATER_MM, state.standingWaterMm ?? 0);
  return {
    width: JAR_INNER_DIAMETER_CM,
    litterTop: layer.litterTopCm,
    mossBase: layer.mossBaseCm,
    mossTop: layer.mossTopCm,
    mossHeight: mossHeightCm(state.mossBiomassGrams),
    mossCoverage: mossCoverage(state.mossBiomassGrams),
    canopyTop: layer.canopyTopCm,
    waterLevel: water.levelCm,
    flooded: water.standingCm > 0,
  };
}

/** Height of the moss surface at x (cm): the top of the tallest cushion there, or the litter if bare. */
export function mossSurfaceAt(h: Habitat, x: number): number {
  let top = h.litterTop;
  for (const cushion of MOSS_CUSHIONS) {
    if (cushion.threshold > h.mossCoverage || x <= cushion.x0 || x >= cushion.x1) continue;
    const y = h.mossBase + h.mossHeight * cushion.lift * cushionProfile((x - cushion.x0) / (cushion.x1 - cushion.x0));
    if (y > top) top = y;
  }
  return top;
}
