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
 *
 * The desert jar has no moss: its habitat is the gravel surface with a few
 * dry leaves, the succulent rosette, and the flat stone with the woodlouse's
 * burrow beneath it. Nor has the alpine jar: its springtails walk the thin
 * organic layer over the grit, beside the cushion plant and the lichen stone.
 */
import { BASELINE_SOIL_WATER_MM, JAR_INNER_DIAMETER_CM } from '../simulation/constants';
import { mossTurgor, succulentHydration, type TerrariumState } from '../simulation/engine';
import {
  MOSS_CUSHION_MAX_LIFT,
  MOSS_CUSHION_MIN_LIFT,
  MOSS_DOME_PEAK,
  alpineLayer,
  cushionScale,
  desertLayer,
  hydrologyOf,
  litterThicknessCm,
  livingLayer,
  mossCoverage,
  mossHeightCm,
  rosetteScale,
} from '../simulation/habitat';
import { CLASSIC_JAR, jarType, type JarType, type JarTypeId } from '../simulation/jarTypes';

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

/** The desert jar's flat stone and the scrape beneath it (cm; y up from the surface). */
export interface HabitatShelter {
  readonly stoneX0: number;
  readonly stoneX1: number;
  /** Top of the stone, which lies on the surface. */
  readonly stoneTop: number;
  /** The scrape opens at burrowX0, slopes down over `ramp` and runs on under the stone to burrowX1. */
  readonly burrowX0: number;
  readonly burrowX1: number;
  readonly ramp: number;
  /** Floor of the burrow (negative: below the surface). */
  readonly burrowFloor: number;
  /** Where a woodlouse's body centre is as it goes in or out… */
  readonly mouthX: number;
  /** …and where it rests inside, under the stone. */
  readonly restX: number;
}

/** The succulent rosette: where it stands and how big it is drawn now (cm). */
export interface HabitatRosette {
  readonly x: number;
  readonly halfWidth: number;
  /** Top of the rosette above the surface. */
  readonly top: number;
  /** Its size relative to the baseline plant (1 at the start; smaller as it parches). */
  readonly scale: number;
  /** How full its leaves' water store is (0–1). */
  readonly hydration: number;
}

/** The alpine jar's cushion plant: where it stands and how big it is drawn now (cm). */
export interface HabitatCushion {
  readonly x: number;
  readonly halfWidth: number;
  /** Top of the cushion above the surface. */
  readonly top: number;
  /** Its size relative to the baseline plant (1 at the start). */
  readonly scale: number;
  /** How turgid it is: 0 wilted, 1 fully turgid. */
  readonly turgor: number;
}

/** A stone lying on the surface with no burrow under it: the alpine jar's lichen-crusted stone (cm). */
export interface HabitatStone {
  readonly x0: number;
  readonly x1: number;
  /** Top of the stone above the surface. */
  readonly top: number;
}

export interface Habitat {
  /** Which kind of jar this is. */
  readonly jarType: JarTypeId;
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
  /** The stone and burrow, in the desert jar; null in the moss jar. */
  readonly shelter: HabitatShelter | null;
  /** The succulent, in the desert jar; null elsewhere. */
  readonly rosette: HabitatRosette | null;
  /** The cushion plant, in the alpine jar; null elsewhere. */
  readonly cushion: HabitatCushion | null;
  /** The lichen-crusted stone, in the alpine jar; null elsewhere. */
  readonly lichenStone: HabitatStone | null;
  /** Whether the surface is too dry for the woodlouse to come out (desert jar; always false in the moss jar). */
  readonly surfaceDry: boolean;
}

type HabitatSource = Pick<TerrariumState, 'detritusGrams' | 'mossBiomassGrams'> &
  Partial<
    Pick<TerrariumState, 'jarType' | 'soilWaterMm' | 'standingWaterMm' | 'succulentDryGrams' | 'succulentWaterGrams'>
  >;

/** Half the drawn length of a woodlouse (cm), so it fits inside its burrow. */
const WOODLOUSE_HALF_LENGTH_CM = 0.675;

export function habitatFor(state: HabitatSource): Habitat {
  const jar = state.jarType === undefined ? CLASSIC_JAR : jarType(state.jarType);
  if (jar.plant.kind === 'succulent') return desertHabitat(state, jar);
  if (jar.plant.kind === 'cushion') return alpineHabitat(state, jar);
  const layer = livingLayer(state.detritusGrams, state.mossBiomassGrams);
  const water = hydrologyOf(state.soilWaterMm ?? BASELINE_SOIL_WATER_MM, state.standingWaterMm ?? 0);
  return {
    jarType: jar.id,
    width: JAR_INNER_DIAMETER_CM,
    litterTop: layer.litterTopCm,
    mossBase: layer.mossBaseCm,
    mossTop: layer.mossTopCm,
    mossHeight: mossHeightCm(state.mossBiomassGrams),
    mossCoverage: mossCoverage(state.mossBiomassGrams),
    canopyTop: layer.canopyTopCm,
    waterLevel: water.levelCm,
    flooded: water.standingCm > 0,
    shelter: null,
    rosette: null,
    cushion: null,
    lichenStone: null,
    surfaceDry: false,
  };
}

const SHELTERS = new Map<JarTypeId, HabitatShelter | null>();

/** A jar type's stone and burrow in the habitat's frame, or null if it has none. */
export function shelterFor(jar: JarType): HabitatShelter | null {
  const cached = SHELTERS.get(jar.id);
  if (cached !== undefined) return cached;
  const s = jar.shelter;
  const shelter: HabitatShelter | null = s
    ? Object.freeze({
        stoneX0: s.stoneX0,
        stoneX1: s.stoneX1,
        stoneTop: s.stoneThicknessCm,
        burrowX0: s.burrowX0,
        burrowX1: s.burrowX1,
        ramp: s.burrowRampCm,
        burrowFloor: -s.burrowDepthCm,
        mouthX: s.burrowX0,
        restX: s.burrowX1 - WOODLOUSE_HALF_LENGTH_CM - 0.1,
      })
    : null;
  SHELTERS.set(jar.id, shelter);
  return shelter;
}

function desertHabitat(state: HabitatSource, jar: JarType): Habitat {
  const plant = jar.plant;
  if (plant.kind !== 'succulent') throw new Error('desertHabitat needs a succulent jar');
  const soilWaterMm = state.soilWaterMm ?? jar.start.soilWaterMm;
  const water = hydrologyOf(soilWaterMm, state.standingWaterMm ?? 0, jar);
  const dryGrams = state.succulentDryGrams ?? plant.baselineDryG;
  const hydration = succulentHydration(
    { succulentDryGrams: dryGrams, succulentWaterGrams: state.succulentWaterGrams ?? dryGrams * plant.waterCapacityGPerGDry },
    plant,
  );
  const layer = desertLayer(state.detritusGrams, dryGrams, plant.heightCm, hydration);
  const scale = rosetteScale(dryGrams, hydration);
  const shelter = shelterFor(jar);
  return {
    jarType: jar.id,
    width: JAR_INNER_DIAMETER_CM,
    litterTop: layer.litterTopCm,
    // No moss: the "carpet" is the bare surface, and its top is the rosette's.
    mossBase: layer.litterTopCm,
    mossTop: layer.litterTopCm,
    mossHeight: 0,
    mossCoverage: 0,
    canopyTop: layer.plantTopCm,
    waterLevel: water.levelCm,
    flooded: water.standingCm > 0,
    shelter,
    rosette: {
      x: plant.xCm,
      halfWidth: (plant.widthCm / 2) * scale,
      top: layer.plantTopCm,
      scale,
      hydration,
    },
    cushion: null,
    lichenStone: null,
    surfaceDry: jar.surfaceDryBelowMm !== null && water.standingCm <= 0 && soilWaterMm < jar.surfaceDryBelowMm,
  };
}

/** The band over the organic layer where the alpine jar's surface springtails walk (cm). */
const ALPINE_SURFACE_BAND_CM = 0.12;

function alpineHabitat(state: HabitatSource, jar: JarType): Habitat {
  const plant = jar.plant;
  if (plant.kind !== 'cushion') throw new Error('alpineHabitat needs a cushion plant');
  const soilWaterMm = state.soilWaterMm ?? jar.start.soilWaterMm;
  const water = hydrologyOf(soilWaterMm, state.standingWaterMm ?? 0, jar);
  const freshGrams = state.mossBiomassGrams;
  const layer = alpineLayer(state.detritusGrams, freshGrams, plant.heightCm);
  const scale = cushionScale(freshGrams);
  const stone = jar.lichenStone;
  return {
    jarType: jar.id,
    width: JAR_INNER_DIAMETER_CM,
    litterTop: layer.litterTopCm,
    // No moss carpet: the springtails' surface is a thin band over the organic layer.
    mossBase: layer.litterTopCm,
    mossTop: layer.litterTopCm + ALPINE_SURFACE_BAND_CM,
    mossHeight: 0,
    mossCoverage: 0,
    canopyTop: layer.plantTopCm,
    waterLevel: water.levelCm,
    flooded: water.standingCm > 0,
    shelter: null,
    rosette: null,
    cushion:
      freshGrams > 0
        ? {
            x: plant.xCm,
            halfWidth: (plant.widthCm / 2) * scale,
            top: layer.plantTopCm,
            scale,
            turgor: mossTurgor(Math.min(soilWaterMm, jar.saturationMm), plant),
          }
        : null,
    lichenStone: stone ? { x0: stone.x0, x1: stone.x1, top: stone.heightCm } : null,
    surfaceDry: false,
  };
}

/** Floor of the burrow at x (cm): the surface at its mouth, sloping down to its full depth under the stone. */
export function burrowFloorAt(shelter: HabitatShelter, x: number): number {
  if (x <= shelter.burrowX0) return 0;
  const t = Math.min(1, (x - shelter.burrowX0) / shelter.ramp);
  return shelter.burrowFloor * t * t * (3 - 2 * t);
}

/** The stone's rounded shoulders: its top falls away over this much of each end (cm). */
export const STONE_SHOULDER_CM = 0.45;

/** Height of the stone's upper surface at x (cm above the surface), 0 beyond its ends. */
export function stoneTopAt(shelter: HabitatShelter, x: number): number {
  if (x <= shelter.stoneX0 || x >= shelter.stoneX1) return 0;
  const u = Math.min(x - shelter.stoneX0, shelter.stoneX1 - x) / STONE_SHOULDER_CM;
  if (u >= 1) return shelter.stoneTop;
  return shelter.stoneTop * Math.sqrt(1 - (1 - u) ** 2);
}

/** Height of the moss surface at x (cm): the top of the tallest cushion there, or the litter if bare. In the desert jar, the top of the stone. */
export function mossSurfaceAt(h: Habitat, x: number): number {
  let top = h.litterTop;
  for (const cushion of MOSS_CUSHIONS) {
    if (cushion.threshold > h.mossCoverage || x <= cushion.x0 || x >= cushion.x1) continue;
    const y = h.mossBase + h.mossHeight * cushion.lift * cushionProfile((x - cushion.x0) / (cushion.x1 - cushion.x0));
    if (y > top) top = y;
  }
  if (h.shelter) {
    const stone = stoneTopAt(h.shelter, x);
    if (stone > top) top = stone;
  }
  return top;
}
