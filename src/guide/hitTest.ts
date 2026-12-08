/**
 * Latimer's Jar — what a tap in Guide mode lands on, and the ring that marks it.
 *
 * Pure geometry in canvas CSS pixels, built from the same layout and shapes
 * the renderer draws with, so what is tapped is what is seen, and the rule is
 * the same at every screen size. An animal opens only on its drawn body or
 * just beside it: a pill bug, living or drowned, within 8 px of its body; a
 * springtail within 2 px. Thirty springtails and two pill bugs live in and
 * under the moss, and finger-sized squares round each would cover all of it.
 * An animal a tap just misses (inside the 44 × 44 px square centred on it) is
 * still offered under "Also here". The parts of the jar are hit where they
 * show. Where targets overlap, the order is: living animal (the nearest
 * first), drowned animal, standing water, moss, leaf litter, dew and glass,
 * cork, soil layers, then the air, which catches every other tap inside the
 * jar's outline.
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

/** How far beyond its drawn body a pill bug, living or drowned, still opens (CSS px, each way). */
export const PILL_BUG_REACH_PX = 8;
/** How far beyond its drawn body a springtail still opens (CSS px). */
export const SPRINGTAIL_REACH_PX = 2;
/**
 * An animal whose square of at least this size (CSS px, centred where it is
 * drawn) holds a tap that does not open it is offered under "Also here".
 */
export const NEARBY_SQUARE_PX = 44;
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
  /** On the jar (glass, rim or cork) or on what opens an animal: anything else is the backdrop. */
  readonly inside: boolean;
  /**
   * Everything under the tap, most important first, at most one per guide
   * entry. Animals the tap just missed come straight after what it opens.
   */
  readonly targets: readonly GuideTarget[];
}

/** Where a tap opens an animal: a pill bug's body grown by 8 px each way, or a disc round a springtail. */
export type TapArea =
  | { readonly kind: 'rect'; readonly rect: Rect }
  | { readonly kind: 'disc'; readonly x: number; readonly y: number; readonly r: number };

export interface AnimalTarget {
  readonly target: GuideTarget;
  readonly mark: Mark;
  /** Where a tap opens it. */
  readonly area: TapArea;
  /** The square (at least 44 × 44 px, centred on it) where a tap that misses it still offers it under "Also here". */
  readonly nearby: Rect;
  readonly drowned: boolean;
}

/** A rectangle centred on (x, y), half-width hw and half-height hh. */
const centred = (x: number, y: number, hw: number, hh: number): Rect => ({ x: x - hw, y: y - hh, w: 2 * hw, h: 2 * hh });

const contains = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Whether a tap at (x, y) opens this animal. */
export const opens = (a: AnimalTarget, x: number, y: number): boolean =>
  a.area.kind === 'rect' ? contains(a.area.rect, x, y) : Math.hypot(x - a.area.x, y - a.area.y) <= a.area.r;

/** Every animal's drawn position, the area that opens it and the square that lists it, right now. */
export function animalTargets(scene: GuideScene): AnimalTarget[] {
  const L = scene.layout;
  const half = NEARBY_SQUARE_PX / 2;
  const out: AnimalTarget[] = [];
  for (const iso of scene.world.isopods) {
    const m = isopodMark(L, iso);
    const hw = m.halfW + PILL_BUG_REACH_PX;
    const hh = m.halfH + PILL_BUG_REACH_PX;
    out.push({
      target: { entry: 'pillbug', id: iso.id },
      mark: m,
      area: { kind: 'rect', rect: centred(m.x, m.y, hw, hh) },
      nearby: centred(m.x, m.y, Math.max(half, hw), Math.max(half, hh)),
      drowned: iso.mode === 'drowned',
    });
  }
  for (const st of scene.world.springtails) {
    const m = springtailMark(L, scene.habitat, st, scene.world.ripples, scene.time);
    const r = Math.max(m.halfW, m.halfH) + SPRINGTAIL_REACH_PX;
    out.push({
      target: { entry: 'springtail', id: st.id },
      mark: m,
      area: { kind: 'disc', x: m.x, y: m.y, r },
      nearby: centred(m.x, m.y, Math.max(half, r), Math.max(half, r)),
      drowned: false,
    });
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
 * the nearest centre wins; living ones come before drowned ones. Animals whose
 * square holds the tap, though their bodies are too far to open, are listed
 * straight after what it opens, so that the card offers them under "Also here".
 */
export function hitTest(scene: GuideScene, x: number, y: number): GuideHit {
  const nearest = (a: AnimalTarget, b: AnimalTarget): number =>
    Math.hypot(a.mark.x - x, a.mark.y - y) - Math.hypot(b.mark.x - x, b.mark.y - y);
  const ranked = (list: AnimalTarget[]): AnimalTarget[] => [
    ...list.filter((a) => !a.drowned).sort(nearest),
    ...list.filter((a) => a.drowned).sort(nearest),
  ];
  const seen = new Set<GuideEntryId>();
  /** The first of each kind of animal, in rank order, that is not listed yet. */
  const oneOfEach = (list: AnimalTarget[]): GuideTarget[] => {
    const out: GuideTarget[] = [];
    for (const a of ranked(list)) {
      if (seen.has(a.target.entry)) continue;
      seen.add(a.target.entry);
      out.push(a.target);
    }
    return out;
  };

  const animals = animalTargets(scene);
  const opened = animals.filter((a) => opens(a, x, y));
  const targets = oneOfEach(opened);
  const inside = insideJar(scene.layout, scene.sealed, x, y);
  if (inside) for (const entry of placesAt(scene, x, y)) targets.push({ entry });
  if (targets.length > 0) targets.splice(1, 0, ...oneOfEach(animals.filter((a) => !opens(a, x, y) && contains(a.nearby, x, y))));
  return { inside: inside || opened.length > 0, targets };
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
