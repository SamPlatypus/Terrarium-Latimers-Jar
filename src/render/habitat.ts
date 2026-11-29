/**
 * Shared geometry of the living layer, in centimetres, used by both the
 * renderer and the fauna agents so that what is drawn and where animals walk
 * always agree.
 *
 * Coordinates: x runs from the inner left wall (0) to the right wall
 * (JAR_INNER_DIAMETER_CM); y is height above the soil surface (negative is
 * inside the soil, visible on the cut face).
 */
import { BASELINE_DETRITUS_G, BASELINE_MOSS_FRESH_G, JAR_INNER_DIAMETER_CM } from '../simulation/constants';
import type { TerrariumState } from '../simulation/engine';

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

/** Thickness of the leaf-litter band lying on the soil (cm). */
export function litterThicknessCm(detritusGrams: number): number {
  return 0.12 + 0.32 * clamp(detritusGrams / BASELINE_DETRITUS_G, 0, 2.5) ** 0.7;
}

/** Height of the moss carpet's cushions (cm). */
export function mossHeightCm(mossGrams: number): number {
  const vigor = clamp(mossGrams / BASELINE_MOSS_FRESH_G, 0, 3);
  return 1.25 * (0.45 + 0.55 * Math.sqrt(vigor));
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
}

export function habitatFor(state: Pick<TerrariumState, 'detritusGrams' | 'mossBiomassGrams'>): Habitat {
  const litter = litterThicknessCm(state.detritusGrams);
  const mossBase = litter * 0.55;
  return {
    width: JAR_INNER_DIAMETER_CM,
    litterTop: litter * 0.75,
    mossBase,
    mossTop: mossBase + mossHeightCm(state.mossBiomassGrams) * 0.85,
  };
}
