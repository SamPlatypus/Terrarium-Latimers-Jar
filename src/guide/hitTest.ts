/**
 * Latimer's Jar — what a tap in Guide mode lands on, and the ring that marks it.
 *
 * Pure geometry in canvas CSS pixels, built from the same layout and shapes
 * the renderer draws with, so what is tapped is what is seen, and the rule is
 * the same at every screen size. An animal opens only on its drawn body or
 * just beside it: a pill bug or woodlouse, living or drowned, within 8 px of
 * its body; a springtail within 2 px. Thirty springtails and two pill bugs
 * live in and under the moss, and finger-sized squares round each would cover
 * all of it. An animal a tap just misses (inside the 44 × 44 px square
 * centred on it) is still offered under "Also here". The parts of the jar are
 * hit where they show. Where targets overlap, the order is: living animal
 * (the nearest first), drowned animal, standing water, then
 *  - in the moss jar: moss, leaf litter, dew and glass, cork, soil layers;
 *  - in the desert jar: a dry leaf (tapped on itself: they lie in front),
 *    the succulent, the stone and its burrow, the dry leaves (near them),
 *    dew and glass, cork, sand and gravel;
 *  - in the alpine jar: the cushion plant, the lichen-crusted stone (and
 *    4 px round it), leaf litter, dew and glass, cork, the alpine soil;
 * then the air, which catches every other tap inside the jar's outline. In
 * the desert jar the air brings its "Too humid" card with it, and in the
 * alpine jar "The cold", under "Also here".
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
import { cushionOutline, lichenStoneOutline } from '../render/alpineScene';
import { desertDecorOf, litterLeavesPx, rosetteOutline, shelterOutline } from '../render/desertScene';
import { dewStyleFor } from '../render/jarCanvas';
import { mossSurfaceAt, shelterFor, type Habitat } from '../render/habitat';
import type { FaunaWorld } from '../render/fauna';
import { alpineLitterCm, desertLitterCm, hydrologyOf, litterThicknessCm } from '../simulation/habitat';
import { jarType, type JarType } from '../simulation/jarTypes';
import type { TerrariumState } from '../simulation/engine';
import { ISOPOD_ENTRY, SPRINGTAIL_ENTRY, type GuideEntryId, type GuideTarget, type PlaceEntryId } from './entries';

/** How far beyond its drawn body a pill bug or woodlouse, living or drowned, still opens (CSS px, each way). */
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
/** The desert jar's stone opens this far beyond its outline (px)… */
export const STONE_REACH_PX = 4;
/**
 * …and each of its dry leaves this far beyond its own (px each way), as a pill
 * bug does. The leaves lie in front of the stone and the plant, so a tap on a
 * leaf itself (within 2 px) opens it before them; the rest of its reach comes
 * after them.
 */
export const DESERT_LEAF_REACH_PX = 8;
export const DESERT_LEAF_ON_PX = 2;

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

/** Where a tap opens an animal: a pill bug's or woodlouse's body grown by 8 px each way, or a disc round a springtail. */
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
  const isopod = ISOPOD_ENTRY[scene.state.jarType];
  const springtail = SPRINGTAIL_ENTRY[scene.state.jarType];
  for (const iso of isopod ? scene.world.isopods : []) {
    const m = isopodMark(L, iso);
    const hw = m.halfW + PILL_BUG_REACH_PX;
    const hh = m.halfH + PILL_BUG_REACH_PX;
    out.push({
      target: { entry: isopod!, id: iso.id },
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
      target: { entry: springtail, id: st.id },
      mark: m,
      area: { kind: 'disc', x: m.x, y: m.y, r },
      nearby: centred(m.x, m.y, Math.max(half, r), Math.max(half, r)),
      drowned: false,
    });
  }
  return out;
}

const jarOf = (state: TerrariumState): JarType => jarType(state.jarType);
const desertJar = (jar: JarType): boolean => jar.plant.kind === 'succulent';
const alpineJar = (jar: JarType): boolean => jar.plant.kind === 'cushion';

const standingCm = (state: TerrariumState): number => hydrologyOf(state.soilWaterMm, state.standingWaterMm, jarOf(state)).standingCm;

/** The top of the dew strips: under the seated cork, or the open mouth. */
const dewTop = (scene: GuideScene): number => (scene.sealed ? corkBottomY(scene.layout) : scene.layout.mouthTop);

/** The bottom of the dew strips: as low as the renderer draws dew in this kind of jar. */
const dewBottom = (scene: GuideScene): number => dewFloorY(scene.layout, standingCm(scene.state), dewStyleFor(jarOf(scene.state)).floorCm);

/** Distance from a point to a polygon's outline (px). Pure. */
function distanceToOutline(points: ReadonlyArray<readonly [number, number]>, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j]!;
    const [bx, by] = points[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

/** Whether a tap is on a polygon or within `reach` px of its outline. Pure. */
const onOrNear = (points: ReadonlyArray<readonly [number, number]>, x: number, y: number, reach: number): boolean =>
  points.length > 2 && (insidePolygon(points, x, y) || distanceToOutline(points, x, y) <= reach);

/** Whether a tap is on the glass: its walls, the rim beside the cork, or the strips inside each wall where dew forms. */
function onGlass(scene: GuideScene, x: number, y: number, cavity: boolean): boolean {
  const L = scene.layout;
  const cork = corkOutline(L, scene.sealed);
  return (
    (insideJarBody(L, x, y) && !cavity) ||
    (insideRim(L, x, y) && !insidePolygon(cork, x, y)) ||
    (cavity && (x <= L.innerLeft + GLASS_STRIP_PX || x >= L.innerRight - GLASS_STRIP_PX) && y >= dewTop(scene) && y <= dewBottom(scene))
  );
}

/** Standing water under a point, a target at least MIN_WATER_PX tall. */
function onWater(scene: GuideScene, x: number, y: number, above: boolean): boolean {
  const L = scene.layout;
  const standing = standingCm(scene.state);
  if (!above || standing <= 0) return false;
  const surface = L.surfaceY - (standing + meniscusLiftCm((x - L.innerLeft) / L.scale)) * L.scale;
  return y >= Math.min(surface - 6, L.surfaceY - MIN_WATER_PX);
}

/** The desert jar's shapes as drawn for one layout and one state of the jar. */
interface DesertShapes {
  readonly rosette: ReadonlyArray<readonly [number, number]>;
  readonly shelter: ReadonlyArray<readonly [number, number]>;
  readonly leaves: ReturnType<typeof litterLeavesPx>;
}

/** The last shapes worked out, and what they were worked out for: taps come one at a time, often on the same frame. */
let shapesMemo: { key: readonly unknown[]; shapes: DesertShapes } | null = null;

function desertShapes(L: JarLayout, jar: JarType, state: TerrariumState): DesertShapes {
  const key = [L, jar, state.succulentDryGrams, state.succulentWaterGrams, state.detritusGrams] as const;
  if (shapesMemo && shapesMemo.key.every((part, i) => part === key[i])) return shapesMemo.shapes;
  const decor = desertDecorOf(jar);
  const shelter = shelterFor(jar);
  const shapes: DesertShapes = {
    rosette: rosetteOutline(L, jar, decor, state),
    shelter: shelter ? shelterOutline(L, shelter) : [],
    leaves: state.detritusGrams > 0 ? litterLeavesPx(L, decor, state.detritusGrams) : [],
  };
  shapesMemo = { key, shapes };
  return shapes;
}

/** The parts of the desert jar under a point, in priority order (the air, with its "Too humid" card, only if nothing else). */
function desertPlacesAt(scene: GuideScene, jar: JarType, x: number, y: number): PlaceEntryId[] {
  const L = scene.layout;
  const cavity = insideCavity(L, x, y);
  const above = cavity && y <= L.surfaceY;
  const places: PlaceEntryId[] = [];
  const shapes = desertShapes(L, jar, scene.state);
  const nearLeaf = (reach: number): boolean =>
    cavity && shapes.leaves.some((leaf) => Math.abs(x - leaf.x) <= leaf.rx + reach && Math.abs(y - leaf.y) <= leaf.ry + reach);
  const onLeaf = nearLeaf(DESERT_LEAF_ON_PX);
  if (onWater(scene, x, y, above)) places.push('water');
  if (onLeaf) places.push('litter');
  if (cavity && shapes.rosette.length > 2 && insidePolygon(shapes.rosette, x, y)) places.push('succulent');
  if (cavity && onOrNear(shapes.shelter, x, y, STONE_REACH_PX)) places.push('stone');
  if (!onLeaf && nearLeaf(DESERT_LEAF_REACH_PX)) places.push('litter');
  if (onGlass(scene, x, y, cavity)) places.push('dew');
  if (insidePolygon(corkOutline(L, scene.sealed), x, y)) places.push('cork');
  if (cavity && y > L.surfaceY) places.push('sand');
  if (places.length === 0 && (above || insideJar(L, scene.sealed, x, y))) places.push('air', 'humid');
  return places;
}

/** The alpine jar's shapes as drawn for one layout and one state of the jar. */
interface AlpineShapes {
  readonly cushion: ReadonlyArray<readonly [number, number]>;
  readonly stone: ReadonlyArray<readonly [number, number]>;
}

let alpineMemo: { key: readonly unknown[]; shapes: AlpineShapes } | null = null;

function alpineShapes(L: JarLayout, jar: JarType, state: TerrariumState): AlpineShapes {
  const key = [L, jar, state.mossBiomassGrams, state.soilWaterMm, state.standingWaterMm] as const;
  if (alpineMemo && alpineMemo.key.every((part, i) => part === key[i])) return alpineMemo.shapes;
  const shapes: AlpineShapes = {
    cushion: cushionOutline(L, state),
    stone: jar.lichenStone ? lichenStoneOutline(L, jar.lichenStone) : [],
  };
  alpineMemo = { key, shapes };
  return shapes;
}

/** The parts of the alpine jar under a point, in priority order (the air, with "The cold", only if nothing else). */
function alpinePlacesAt(scene: GuideScene, jar: JarType, x: number, y: number): PlaceEntryId[] {
  const L = scene.layout;
  const { state } = scene;
  const cavity = insideCavity(L, x, y);
  const above = cavity && y <= L.surfaceY;
  const places: PlaceEntryId[] = [];
  const shapes = alpineShapes(L, jar, state);
  if (onWater(scene, x, y, above)) places.push('water');
  if (cavity && shapes.cushion.length > 2 && insidePolygon(shapes.cushion, x, y)) places.push('cushion');
  if (cavity && onOrNear(shapes.stone, x, y, STONE_REACH_PX)) places.push('lichen');
  if (cavity && state.detritusGrams > 0) {
    const band = alpineLitterCm(state.detritusGrams) * L.scale;
    if (y >= L.surfaceY - band && y <= L.surfaceY + LITTER_REACH_PX) places.push('litter');
  }
  if (onGlass(scene, x, y, cavity)) places.push('dew');
  if (insidePolygon(corkOutline(L, scene.sealed), x, y)) places.push('cork');
  if (cavity && y > L.surfaceY) places.push('alpineSoil');
  if (places.length === 0 && (above || insideJar(L, scene.sealed, x, y))) places.push('air', 'cold');
  return places;
}

/** The parts of the jar under a point, in priority order (the air only if nothing else). */
function placesAt(scene: GuideScene, x: number, y: number): PlaceEntryId[] {
  const jar = jarOf(scene.state);
  if (desertJar(jar)) return desertPlacesAt(scene, jar, x, y);
  if (alpineJar(jar)) return alpinePlacesAt(scene, jar, x, y);
  const L = scene.layout;
  const s = L.scale;
  const { state, habitat } = scene;
  const xCm = (x - L.innerLeft) / s;
  const cavity = insideCavity(L, x, y);
  const above = cavity && y <= L.surfaceY;
  const places: PlaceEntryId[] = [];

  if (onWater(scene, x, y, above)) places.push('water');
  if (above) {
    const top = mossSurfaceAt(habitat, xCm);
    if (top > habitat.litterTop + 0.02 && y >= L.surfaceY - top * s - 4 && y <= L.surfaceY - habitat.mossBase * s) places.push('moss');
  }
  if (cavity && state.detritusGrams > 0) {
    const band = litterThicknessCm(state.detritusGrams) * s * 0.85;
    if (y >= L.surfaceY - band && y <= L.surfaceY + LITTER_REACH_PX) places.push('litter');
  }
  if (onGlass(scene, x, y, cavity)) places.push('dew');
  if (insidePolygon(corkOutline(L, scene.sealed), x, y)) places.push('cork');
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

/** A convex outline pushed out by `by` px from its centre, so a ring drawn on it clears what it surrounds. */
function grown(points: ReadonlyArray<readonly [number, number]>, by: number): Array<readonly [number, number]> {
  const cx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const cy = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  return points.map(([x, y]) => {
    const d = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / d) * by, y + ((y - cy) / d) * by] as const;
  });
}

/** The ring around what a card is about, where it is drawn now; null if it is not in the jar. */
export function highlightFor(scene: GuideScene, target: GuideTarget): Highlight | null {
  const L = scene.layout;
  const s = L.scale;
  const { state, habitat } = scene;
  const width = L.innerRight - L.innerLeft;
  const band = (top: number, bottom: number): Highlight => ({ kind: 'rects', rects: [inset({ x: L.innerLeft, y: top, w: width, h: bottom - top }, 2)] });
  const jar = jarOf(state);
  switch (target.entry) {
    case 'pillbug':
    case 'woodlouse':
    case 'springtail':
    case 'alpineSpringtail': {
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
    case 'succulent': {
      const outline = desertJar(jar) ? desertShapes(L, jar, state).rosette : [];
      return outline.length > 2 ? { kind: 'polygon', points: grown(outline, 3) } : null;
    }
    case 'stone': {
      const outline = desertJar(jar) ? desertShapes(L, jar, state).shelter : [];
      return outline.length > 2 ? { kind: 'polygon', points: outline } : null;
    }
    case 'litter': {
      if (state.detritusGrams <= 0) return null;
      const thickness = desertJar(jar)
        ? desertLitterCm(state.detritusGrams)
        : alpineJar(jar)
          ? alpineLitterCm(state.detritusGrams)
          : litterThicknessCm(state.detritusGrams) * 0.85;
      return band(L.surfaceY - thickness * s - 1, L.surfaceY + 3);
    }
    case 'cushion': {
      const outline = alpineJar(jar) ? alpineShapes(L, jar, state).cushion : [];
      return outline.length > 2 ? { kind: 'polygon', points: grown(outline, 3) } : null;
    }
    case 'lichen': {
      const outline = alpineJar(jar) ? alpineShapes(L, jar, state).stone : [];
      return outline.length > 2 ? { kind: 'polygon', points: outline } : null;
    }
    case 'dew': {
      const top = dewTop(scene);
      const h = dewBottom(scene) - top;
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
    case 'sand':
    case 'alpineSoil':
      return band(L.surfaceY, L.innerBottom);
    case 'air':
    case 'humid':
    case 'cold': {
      const floor = L.surfaceY - Math.max(habitat.canopyTop, standingCm(state)) * s;
      return band(dewTop(scene), floor);
    }
  }
}
