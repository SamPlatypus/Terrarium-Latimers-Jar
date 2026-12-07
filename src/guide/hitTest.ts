/**
 * Latimer's Jar — what a tap in Guide mode lands on, and the ring that marks it.
 *
 * Pure geometry in canvas CSS pixels, built from the same layout and shapes
 * the renderer draws with, so what is tapped is what is seen. Each animal gets
 * a finger-sized target, at least 44 × 44 px, centred where it is drawn at
 * that moment. The parts of the jar are hit where they show. Where targets
 * overlap, the order is: living animal (the nearest first), drowned animal,
 * standing water, moss, leaf litter, dew and glass, cork, soil layers, then
 * the air, which catches every other tap inside the jar's outline.
 */
import {
  corkBottomY,
  corkOutline,
  dewFloorY,
  insideCavity,
  insideJar,
  insideJarBody,
  insidePolygon,
  insideRim,
  isopodMark,
  meniscusLiftCm,
  springtailMark,
  type Highlight,
  type JarLayout,
  type Mark,
  type Rect,
} from '../render/jarCanvas';
import { mossSurfaceAt, type Habitat } from '../render/habitat';
import type { FaunaWorld } from '../render/fauna';
import { hydrologyOf, litterThicknessCm } from '../simulation/habitat';
import type { TerrariumState } from '../simulation/engine';
import type { GuideEntryId, GuideTarget, PlaceEntryId } from './entries';

/** The smallest an animal's target may be (CSS px, each way). */
export const MIN_TARGET_PX = 44;
/** The glass seen edge-on, just inside each wall, where dew is tapped (px). */
export const GLASS_STRIP_PX = 24;
/** The thin litter band also takes this much of the soil just under it (px)… */
const LITTER_REACH_PX = 10;
/** …and standing water is a target at least this tall (px). */
const MIN_WATER_PX = 24;

export interface GuideScene {
  readonly layout: JarLayout;
  /** The jar as drawn: the displayed water level, which eases after a pour. */
  readonly state: TerrariumState;
  readonly habitat: Habitat;
  readonly world: FaunaWorld;
  readonly sealed: boolean;
  /** Seconds on the water's shimmer clock, which sets where rafting springtails bob. */
  readonly time: number;
}

export interface GuideHit {
  /** On the jar (glass, rim or cork) or on an animal's target: anything else is the backdrop. */
  readonly inside: boolean;
  /** Everything under the tap, most important first, at most one per guide entry. */
  readonly targets: readonly GuideTarget[];
}

export interface AnimalTarget {
  readonly target: GuideTarget;
  readonly mark: Mark;
  readonly box: Rect;
  readonly drowned: boolean;
}

function targetBox(mark: Mark): Rect {
  const hw = Math.max(MIN_TARGET_PX / 2, mark.halfW + 4);
  const hh = Math.max(MIN_TARGET_PX / 2, mark.halfH + 4);
  return { x: mark.x - hw, y: mark.y - hh, w: 2 * hw, h: 2 * hh };
}

const contains = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Every animal's drawn position and tap target, right now. */
export function animalTargets(scene: GuideScene): AnimalTarget[] {
  const L = scene.layout;
  const out: AnimalTarget[] = [];
  for (const iso of scene.world.isopods) {
    const mark = isopodMark(L, iso);
    out.push({ target: { entry: 'pillbug', id: iso.id }, mark, box: targetBox(mark), drowned: iso.mode === 'drowned' });
  }
  for (const st of scene.world.springtails) {
    const mark = springtailMark(L, scene.habitat, st, scene.world.ripples, scene.time);
    out.push({ target: { entry: 'springtail', id: st.id }, mark, box: targetBox(mark), drowned: false });
  }
  return out;
}

const standingCm = (state: TerrariumState): number => hydrologyOf(state.soilWaterMm, state.standingWaterMm).standingCm;

/** The top of the dew strips: under the seated cork, or the open mouth. */
const dewTop = (scene: GuideScene): number => (scene.sealed ? corkBottomY(scene.layout) : scene.layout.mouthTop);

/** The parts of the jar under a point, in priority order (the air only if nothing else). */
function placesAt(scene: GuideScene, x: number, y: number): PlaceEntryId[] {
  const L = scene.layout;
  const s = L.scale;
  const { state, habitat } = scene;
  const xCm = (x - L.innerLeft) / s;
  const cavity = insideCavity(L, x, y);
  const above = cavity && y <= L.surfaceY;
  const places: PlaceEntryId[] = [];

  const standing = standingCm(state);
  if (above && standing > 0) {
    const surface = L.surfaceY - (standing + meniscusLiftCm(xCm)) * s;
    if (y >= Math.min(surface - 6, L.surfaceY - MIN_WATER_PX)) places.push('water');
  }
  if (above) {
    const top = mossSurfaceAt(habitat, xCm);
    if (top > habitat.litterTop + 0.02 && y >= L.surfaceY - top * s - 4 && y <= L.surfaceY - habitat.mossBase * s) places.push('moss');
  }
  if (cavity && state.detritusGrams > 0) {
    const band = litterThicknessCm(state.detritusGrams) * s * 0.85;
    if (y >= L.surfaceY - band && y <= L.surfaceY + LITTER_REACH_PX) places.push('litter');
  }
  const cork = corkOutline(L, scene.sealed);
  const onGlass =
    (insideJarBody(L, x, y) && !cavity) ||
    (insideRim(L, x, y) && !insidePolygon(cork, x, y)) ||
    (cavity &&
      (x <= L.innerLeft + GLASS_STRIP_PX || x >= L.innerRight - GLASS_STRIP_PX) &&
      y >= dewTop(scene) &&
      y <= dewFloorY(L, standing));
  if (onGlass) places.push('dew');
  if (insidePolygon(cork, x, y)) places.push('cork');
  if (cavity && y > L.surfaceY) places.push(y > L.charcoalTop ? 'drainage' : 'soil');
  if (places.length === 0 && (above || insideJar(L, scene.sealed, x, y))) places.push('air');
  return places;
}

/**
 * Everything a tap at (x, y) touches, most important first. Between animals
 * the nearest centre wins; living ones come before drowned ones.
 */
export function hitTest(scene: GuideScene, x: number, y: number): GuideHit {
  const distance = (a: AnimalTarget): number => (a.mark.x - x) ** 2 + (a.mark.y - y) ** 2;
  const under = animalTargets(scene).filter((a) => contains(a.box, x, y));
  const living = under.filter((a) => !a.drowned).sort((a, b) => distance(a) - distance(b));
  const drowned = under.filter((a) => a.drowned).sort((a, b) => distance(a) - distance(b));
  const targets: GuideTarget[] = [];
  const seen = new Set<GuideEntryId>();
  for (const a of [...living, ...drowned]) {
    if (seen.has(a.target.entry)) continue;
    seen.add(a.target.entry);
    targets.push(a.target);
  }
  const inside = insideJar(scene.layout, scene.sealed, x, y);
  if (inside) for (const entry of placesAt(scene, x, y)) targets.push({ entry });
  return { inside: inside || targets.length > 0, targets };
}

const inset = (r: Rect, by: number): Rect => ({ x: r.x + by, y: r.y + by, w: Math.max(1, r.w - 2 * by), h: Math.max(1, r.h - 2 * by) });

/** The ring around what a card is about, where it is drawn now; null if it is not in the jar. */
export function highlightFor(scene: GuideScene, target: GuideTarget): Highlight | null {
  const L = scene.layout;
  const s = L.scale;
  const { state, habitat } = scene;
  const width = L.innerRight - L.innerLeft;
  const band = (top: number, bottom: number): Highlight => ({ kind: 'rects', rects: [inset({ x: L.innerLeft, y: top, w: width, h: bottom - top }, 2)] });
  switch (target.entry) {
    case 'pillbug':
    case 'springtail': {
      const animal = animalTargets(scene).find((a) => a.target.entry === target.entry && 'id' in a.target && a.target.id === target.id);
      if (!animal) return null;
      return { kind: 'circle', x: animal.mark.x, y: animal.mark.y, r: Math.max(10, Math.max(animal.mark.halfW, animal.mark.halfH) + 6) };
    }
    case 'water': {
      const standing = standingCm(state);
      return standing > 0 ? band(L.surfaceY - (standing + meniscusLiftCm(0)) * s, L.surfaceY) : null;
    }
    case 'moss':
      return habitat.mossCoverage > 0.005 ? band(L.surfaceY - habitat.canopyTop * s - 2, L.surfaceY - habitat.mossBase * s + 2) : null;
    case 'litter': {
      if (state.detritusGrams <= 0) return null;
      return band(L.surfaceY - litterThicknessCm(state.detritusGrams) * s * 0.85 - 1, L.surfaceY + 3);
    }
    case 'dew': {
      const top = dewTop(scene);
      const h = dewFloorY(L, standingCm(state)) - top;
      const w = GLASS_STRIP_PX + L.wall;
      return {
        kind: 'rects',
        rects: [inset({ x: L.innerLeft - L.wall, y: top, w, h }, 1), inset({ x: L.innerRight + L.wall - w, y: top, w, h }, 1)],
      };
    }
    case 'cork':
      return { kind: 'polygon', points: corkOutline(L, scene.sealed) };
    case 'soil':
      return band(L.surfaceY, L.charcoalTop);
    case 'drainage':
      return band(L.charcoalTop, L.innerBottom);
    case 'air': {
      const floor = L.surfaceY - Math.max(habitat.canopyTop, standingCm(state)) * s;
      return band(dewTop(scene), floor);
    }
  }
}
