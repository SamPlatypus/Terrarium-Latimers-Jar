/**
 * Latimer's Jar — autonomous micro-fauna.
 *
 * Lightweight 2D kinematic agents living on the cutaway plane: pill bugs
 * (Armadillidium vulgare) crawling along the litter, and springtails (Folsomia
 * candida) wandering over moss, litter, soil pores and glass. The desert jar
 * has one woodlouse (Armadillo officinalis) instead, with a burrow under its
 * stone: it shelters there by day and whenever the surface is dry, and comes
 * out to forage at night (see behaveDesertIsopod). Each agent is a
 * point with bounds driven by a handful of behavioural rules and a seeded
 * random generator, so a world is reproducible. The only interactions between
 * agents are cheap: two pill bugs turn back rather than pass through each
 * other, and rafting springtails gather along the water line.
 *
 * Flooding. Pill bugs breathe air through pleopodal lungs and cannot breathe
 * under water. When the water table rises to within FLOOD_ALERT_DEPTH_CM of
 * the surface they abandon the litter: they scramble up over the moss mounds
 * towards the nearer wall and climb the glass, clinging a little above the
 * water line. Smooth wet glass gives them purchase only so high
 * (ISOPOD_GLASS_REACH_CM); a pill bug kept under water for
 * ISOPOD_DROWNING_MINUTES drowns, irreversibly, and sinks to the litter on its
 * back. Springtails have a strongly hydrophobic cuticle and do not drown:
 * caught by the water they float on the meniscus, drift with slow surface
 * currents and gather into rafts (hydrophobic bodies dimple the surface and
 * attract one another — the "Cheerios effect" — while the meniscus climbing
 * the hydrophilic glass pushes them off the walls). They can still spring off
 * the surface film. Ripples spread from wherever an animal breaks the surface.
 *
 * Time. Behaviour runs on "fauna minutes": the simulation clock, capped at
 * FAUNA_MAX_MINUTES_PER_SECOND so a pill bug still crawls at a legible pace
 * during a month-per-second time-lapse. Springtail hops and ripples are
 * ballistic and play out in real seconds, so a tap gets a reaction even while
 * time is paused. The desert jar's woodlouse is the one exception to the
 * capped clock: whether it shelters or comes out follows the jar's own clock
 * (the light at the jar's time, and the surface), and when the jar's clock
 * runs too far ahead for it to walk there, it jumps (see keepPace). Its
 * walking and its animations stay on the capped clock.
 *
 * Coordinates are centimetres (see habitat.ts): x from the inner left wall,
 * y up from the soil surface.
 */
import { ISOPOD_DROWNING_MINUTES } from '../simulation/constants';
import type { HealthStatus } from '../simulation/engine';
import { CLASSIC_JAR, jarType, type Animals } from '../simulation/jarTypes';
import { burrowFloorAt, mossSurfaceAt, type Habitat, type HabitatShelter } from './habitat';

/** Fauna never live faster than one simulated minute per real second. */
export const FAUNA_MAX_MINUTES_PER_SECOND = 1;

/** Drawn body of a pill bug (≈ 1.35 × a 1 cm adult); also its hit target. */
export const ISOPOD_LENGTH_CM = 1.35;
export const ISOPOD_HEIGHT_CM = 0.42;
/** An adult Folsomia candida is about 1.6 mm long. */
export const SPRINGTAIL_LENGTH_CM = 0.16;

/** A disturbed pill bug stays rolled up for 5–10 fauna minutes… */
export const CONGLOBATION_MIN_MINUTES = 5;
export const CONGLOBATION_MAX_MINUTES = 10;
/** …then unrolls slowly over this long. */
export const UNCURL_MINUTES = 1.5;

/** A furcula hop carries a springtail 3–6 body lengths. */
export const HOP_MIN_BODY_LENGTHS = 3;
export const HOP_MAX_BODY_LENGTHS = 6;
/** Springtails react to a crawling pill bug closer than this (cm). */
export const ISOPOD_ALARM_RADIUS_CM = 0.9;

/** Pill bugs abandon the litter once the water table is within this of the surface (cm)… */
export const FLOOD_ALERT_DEPTH_CM = 0.8;
/** …and climb back down once it has drained this far below the surface again. */
export const FLOOD_ALL_CLEAR_DEPTH_CM = 1.5;
/** The highest a pill bug can cling to smooth, wet glass: body centre ≈ 3 body lengths above the litter (cm). */
export const ISOPOD_GLASS_REACH_CM = 4.2;
/** Clinging pill bugs hold their body centre this far above the water line (cm). */
export const ISOPOD_CLEARANCE_CM = 0.9;
/** Under water a pill bug only struggles along at this fraction of its pace… */
export const ISOPOD_SWIM_FACTOR = 0.35;
/** …and it climbs glass and moss at this fraction. */
export const ISOPOD_CLIMB_FACTOR = 0.6;
/** Rafting springtails stay this far from the glass, where the meniscus curves up (cm). */
export const MENISCUS_CLEARANCE_CM = 0.35;
/** Ripples fade out after this many real seconds. */
export const RIPPLE_LIFETIME_S = 2.4;

export type IsopodMode =
  | 'resting'
  | 'walking'
  | 'curled'
  | 'uncurling'
  | 'fleeing'
  | 'climbing'
  | 'clinging'
  | 'descending'
  | 'drowned'
  // A woodlouse with a burrow (desert jar): heading home over the surface, inside it, or on its way out.
  | 'retreating'
  | 'sheltering'
  | 'emerging';

export interface Isopod {
  readonly id: number;
  /** Body centre on the litter (cm from the inner left wall); on the glass, the wall itself (0 or the jar width). */
  x: number;
  /** On the litter or moss: height of its feet (cm). On the glass: height of its body centre. */
  y: number;
  /** Heading: on the ground +1 is to the right; on the glass +1 is head up. */
  facing: 1 | -1;
  /** The glass wall it clings to (−1 left, +1 right), or 0 on the ground. */
  wall: -1 | 0 | 1;
  mode: IsopodMode;
  /** Fauna minutes left in the current mode. */
  timer: number;
  /** 0 = walking pose … 1 = closed sphere. */
  curl: number;
  /** Crawling speed (cm per fauna minute). */
  readonly speed: number;
  /** Distance walked (cm), which drives the leg cycle. */
  gait: number;
  /** Fauna minutes its body has been under water without a break. */
  submerged: number;
}

export type SpringtailHome = 'surface' | 'soil' | 'glass';
export type SpringtailZone = SpringtailHome | 'water';

/** What any woodlouse can be doing… */
export const ISOPOD_MODES: readonly IsopodMode[] = [
  'resting',
  'walking',
  'curled',
  'uncurling',
  'fleeing',
  'climbing',
  'clinging',
  'descending',
  'drowned',
];
/** …and, in a jar with a burrow, going home, sheltering in it and coming out again. */
export const BURROW_MODES: readonly IsopodMode[] = ['retreating', 'sheltering', 'emerging'];

/** Whether a woodlouse is inside its burrow (or on its way out of it). */
export function inBurrow(iso: Pick<Isopod, 'mode'>): boolean {
  return iso.mode === 'sheltering' || iso.mode === 'emerging';
}
export const SPRINGTAIL_HOMES: readonly SpringtailHome[] = ['surface', 'soil', 'glass'];
export const SPRINGTAIL_ZONES: readonly SpringtailZone[] = ['surface', 'soil', 'glass', 'water'];

/** Behaviour advances in sub-steps of at most this many fauna minutes. */
export const FAUNA_SUBSTEP_MINUTES = 0.1;

/**
 * Where springtail number `index` lives, by its jar's split: in the moss jar,
 * 17 over the moss and litter, 7 in the soil and the rest on the glass.
 */
export function springtailHome(
  index: number,
  animals: Pick<Animals, 'springtailsOnSurface' | 'springtailsInSoil'> = CLASSIC_JAR.animals,
): SpringtailHome {
  const surface = animals.springtailsOnSurface;
  return index < surface ? 'surface' : index < surface + animals.springtailsInSoil ? 'soil' : 'glass';
}

export interface Hop {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** Height of the arc above the straight line (cm). */
  readonly apex: number;
  /** Planned length of the hop (cm). */
  readonly length: number;
  /** Real seconds the hop lasts and has lasted. */
  readonly duration: number;
  elapsed: number;
  /** Tumbling rate (radians per real second). */
  readonly spin: number;
}

export interface Springtail {
  readonly id: number;
  /** Where it lives in a jar that is not flooded. */
  readonly home: SpringtailHome;
  /** Where it is now: its home, or rafting on the water. */
  zone: SpringtailZone;
  /** For glass dwellers, which wall they cling to. */
  readonly side: -1 | 1;
  x: number;
  y: number;
  /** Direction of travel (radians). */
  heading: number;
  /** Body orientation for drawing (radians). */
  angle: number;
  /** Fauna minutes left standing still. */
  pause: number;
  hop: Hop | null;
  /** Wandering speed (cm per fauna minute). */
  readonly speed: number;
  /** Drift along the water surface while rafting (cm per fauna minute). */
  drift: number;
}

/** A disturbance spreading over the water surface. */
export interface Ripple {
  readonly x: number;
  /** Real seconds since it started. */
  age: number;
  /** 0–1. */
  readonly strength: number;
}

/** The state of the world's random generator (mulberry32), so a saved jar continues the same sequence. */
export interface RngState {
  readonly seed: number;
  /** The generator's 32-bit internal state; it advances by one draw at a time. */
  state: number;
}

export interface FaunaWorld {
  readonly isopods: Isopod[];
  readonly springtails: Springtail[];
  readonly ripples: Ripple[];
  readonly rng: RngState;
  /** Draws the next number from `rng` (0 ≤ x < 1). */
  readonly random: () => number;
  /** Fauna minutes lived so far (drives the surface currents). */
  minutes: number;
}

export interface FaunaEnvironment {
  readonly habitat: Habitat;
  /** Light reaching the jar, from 0 (dark) to about 1.8 (grow light), as shown (the display eases it in time-lapse). */
  readonly light: number;
  readonly health: HealthStatus;
  /**
   * The light at the jar's own time, not eased: a woodlouse with a burrow
   * decides by it whether to shelter. Defaults to `light`.
   */
  readonly jarLight?: number;
  /**
   * How many minutes the jar's clock moves for each fauna minute: 1 at real
   * time, 60 at an hour a second, 1440 at a day a second. Defaults to 1.
   */
  readonly jarPace?: number;
}

export interface Bounds {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** mulberry32, drawing from (and advancing) an exposed state rather than a hidden closure variable. */
function mulberry32(rng: RngState): () => number {
  return () => {
    rng.state = (rng.state + 0x6d2b79f5) >>> 0;
    let t = rng.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const approach = (value: number, target: number, step: number): number =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

/** Mirror a coordinate back inside [lo, hi]. */
function reflect(v: number, lo: number, hi: number): number {
  if (hi <= lo) return lo;
  let r = v;
  for (let i = 0; i < 4 && (r < lo || r > hi); i++) r = r < lo ? 2 * lo - r : 2 * hi - r;
  return clamp(r, lo, hi);
}

/** Pill bugs rest in daylight and forage at dusk and in the dark. */
export function isopodActivity(light: number): number {
  return 1 - smooth(0.06, 0.35, light);
}

/** How close a pill bug on the ground comes to the glass: its body centre stays this far from a wall (cm). */
export const ISOPOD_WALL_MARGIN_CM = ISOPOD_LENGTH_CM / 2 + 0.1;

export function isopodBounds(h: Habitat): Bounds {
  const margin = ISOPOD_WALL_MARGIN_CM;
  const y = h.litterTop;
  return { x0: margin, x1: h.width - margin, y0: y, y1: y };
}

/** Centre of a pill bug's body (cm), wherever it is. */
export function isopodCentre(iso: Isopod, h: Habitat): { x: number; y: number } {
  if (iso.wall === 0) return { x: iso.x, y: iso.y + ISOPOD_HEIGHT_CM / 2 };
  return { x: iso.wall < 0 ? ISOPOD_HEIGHT_CM / 2 : h.width - ISOPOD_HEIGHT_CM / 2, y: iso.y };
}

/** Whether a pill bug's body is under the water. */
export function isopodUnderwater(iso: Isopod, h: Habitat): boolean {
  return h.waterLevel > isopodCentre(iso, h).y;
}

/** Whether a pill bug is close enough to the surface of standing water to stir it. */
function breaksSurface(iso: Isopod, h: Habitat): boolean {
  return h.flooded && Math.abs(h.waterLevel - isopodCentre(iso, h).y) < 0.45;
}

export function springtailBounds(zone: SpringtailZone, side: -1 | 1, h: Habitat): Bounds {
  switch (zone) {
    case 'surface': {
      const y0 = h.litterTop - 0.05;
      const y1 = Math.max(h.litterTop + 0.05, h.mossTop);
      // Standing water claims the lower part; what is left is the moss above it.
      const dry = h.flooded ? Math.max(y0, h.waterLevel + 0.04) : y0;
      return { x0: 0.25, x1: h.width - 0.25, y0: dry, y1: Math.max(dry, y1) };
    }
    case 'soil': {
      // Only the pores above the water table hold air.
      const y0 = Math.min(Math.max(-1.5, h.waterLevel + 0.1), -0.2);
      return { x0: 0.3, x1: h.width - 0.3, y0, y1: -0.2 };
    }
    case 'glass': {
      // Glass dwellers keep ahead of a rising flood.
      const lift = Math.max(0, h.waterLevel - h.mossTop);
      return side < 0
        ? { x0: 0.05, x1: 0.6, y0: h.mossTop + 0.25 + lift, y1: h.mossTop + 3 + lift }
        : { x0: h.width - 0.6, x1: h.width - 0.05, y0: h.mossTop + 0.25 + lift, y1: h.mossTop + 3 + lift };
    }
    case 'water':
      return { x0: MENISCUS_CLEARANCE_CM, x1: h.width - MENISCUS_CLEARANCE_CM, y0: h.waterLevel, y1: h.waterLevel };
  }
}

function addRipple(world: FaunaWorld, x: number, strength: number): void {
  if (world.ripples.length >= 24) world.ripples.shift();
  world.ripples.push({ x, age: 0, strength });
}

// ─── Construction ────────────────────────────────────────────────────────────

/** A reproducible community resting where the Phase 1 scene placed it. */
export function createFauna(isopodCount: number, springtailCount: number, habitat: Habitat, seed = 0x5eed): FaunaWorld {
  const rng: RngState = { seed: seed >>> 0, state: seed >>> 0 };
  const random = mulberry32(rng);
  const isoBounds = isopodBounds(habitat);
  const home = [2.4, 6.9, 4.7, 8.3, 1.2];
  // In a jar with a burrow, the day starts with everyone sheltering in it.
  const shelter = habitat.shelter;
  const isopods: Isopod[] = [];
  for (let i = 0; i < isopodCount; i++) {
    const burrowX = shelter ? Math.max(shelter.mouthX, shelter.restX - i * ISOPOD_LENGTH_CM * 0.7) : 0;
    isopods.push({
      id: i,
      x: shelter
        ? burrowX
        : clamp(home[i] ?? isoBounds.x0 + random() * (isoBounds.x1 - isoBounds.x0), isoBounds.x0, isoBounds.x1),
      y: shelter ? burrowFloorAt(shelter, burrowX) : habitat.litterTop,
      facing: shelter ? 1 : i % 2 === 0 ? 1 : -1,
      wall: 0,
      mode: shelter ? 'sheltering' : 'resting',
      timer: 0.5 + random() * 3,
      curl: 0,
      speed: 0.45 + random() * 0.2,
      gait: random() * 10,
      submerged: 0,
    });
  }

  const springtails: Springtail[] = [];
  const animals = jarType(habitat.jarType).animals;
  for (let i = 0; i < springtailCount; i++) {
    const zone = springtailHome(i, animals);
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const b = springtailBounds(zone, side, habitat);
    // A few start beside the first pill bug, where the loupe first looks.
    const nearHome = zone === 'surface' && i < 6;
    const x = nearHome ? clamp(1.4 + random() * 2.3, b.x0, b.x1) : b.x0 + random() * (b.x1 - b.x0);
    const heading = zone === 'glass' ? (random() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : random() * Math.PI * 2;
    springtails.push({
      id: i,
      home: zone,
      zone,
      side,
      x,
      y: b.y0 + random() * (b.y1 - b.y0),
      heading,
      angle: heading,
      pause: random() * 1.5,
      hop: null,
      speed: zone === 'soil' ? 0.25 + random() * 0.15 : zone === 'glass' ? 0.45 + random() * 0.3 : 0.8 + random() * 0.8,
      drift: 0,
    });
  }
  const world: FaunaWorld = { isopods, springtails, ripples: [], rng, random, minutes: 0 };
  // Anyone already caught by water starts where it would be.
  for (const st of springtails) resolveZone(st, habitat);
  return world;
}

// ─── Interaction ─────────────────────────────────────────────────────────────

/** The pill bug under a point (cm), within `radius` of its body outline. */
export function isopodAt(world: FaunaWorld, x: number, y: number, radius: number, habitat: Habitat): Isopod | null {
  let best: Isopod | null = null;
  let bestScore = 1;
  for (const iso of world.isopods) {
    const c = isopodCentre(iso, habitat);
    // On the glass the body stands upright.
    const a = (iso.wall === 0 ? ISOPOD_LENGTH_CM : ISOPOD_HEIGHT_CM) / 2 + radius;
    const b = (iso.wall === 0 ? ISOPOD_HEIGHT_CM : ISOPOD_LENGTH_CM) / 2 + radius;
    const score = ((x - c.x) / a) ** 2 + ((y - c.y) / b) ** 2;
    if (score <= bestScore) {
      best = iso;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Tapping a pill bug makes it roll into a sphere for 5–10 fauna minutes — but
 * not while it clings to the glass, struggles under water, has drowned, or is
 * safe in its burrow.
 */
export function curlIsopod(world: FaunaWorld, iso: Isopod, health: HealthStatus): boolean {
  if (health !== 'optimal' || iso.wall !== 0 || iso.mode === 'drowned' || iso.submerged > 0) return false;
  if (inBurrow(iso)) return false;
  iso.mode = 'curled';
  iso.curl = 1;
  iso.timer =
    CONGLOBATION_MIN_MINUTES + world.random() * (CONGLOBATION_MAX_MINUTES - CONGLOBATION_MIN_MINUTES);
  return true;
}

/** Springtails within `radius` (cm) of a tap fling themselves away from it. Returns how many hopped. */
export function scatterSpringtails(
  world: FaunaWorld,
  x: number,
  y: number,
  radius: number,
  habitat: Habitat,
  health: HealthStatus,
): number {
  if (health !== 'optimal') return 0;
  let count = 0;
  for (const st of world.springtails) {
    if (st.zone === 'soil' || st.hop) continue;
    if ((st.x - x) ** 2 + (st.y - y) ** 2 > radius * radius) continue;
    startHop(world, st, x, y, habitat);
    count++;
  }
  return count;
}

function startHop(world: FaunaWorld, st: Springtail, fromX: number, fromY: number, habitat: Habitat): void {
  const r = world.random;
  const b = springtailBounds(st.zone, st.side, habitat);
  const length = (HOP_MIN_BODY_LENGTHS + r() * (HOP_MAX_BODY_LENGTHS - HOP_MIN_BODY_LENGTHS)) * SPRINGTAIL_LENGTH_CM;
  const away = Math.atan2(st.y - fromY, st.x - fromX + (st.x === fromX ? 1e-6 : 0));
  // Off the water the furcula can only fling it up and along the surface film.
  const direction = st.zone === 'water' ? (Math.cos(away) >= 0 ? 0 : Math.PI) + (r() - 0.5) * 0.6 : away + (r() - 0.5) * 1.2;
  st.hop = {
    x0: st.x,
    y0: st.y,
    x1: reflect(st.x + Math.cos(direction) * length, b.x0, b.x1),
    y1: reflect(st.y + Math.sin(direction) * length * 0.6, b.y0, b.y1),
    apex: (0.35 + 0.3 * r()) * length,
    length,
    duration: 0.22 + 0.1 * r(),
    elapsed: 0,
    spin: (r() < 0.5 ? -1 : 1) * (10 + 8 * r()),
  };
  st.drift = 0;
  if (st.zone === 'water') addRipple(world, st.x, 0.6);
}

// ─── Behaviour ───────────────────────────────────────────────────────────────

/**
 * Advance the community: `minutes` of fauna time for behaviour, `realSeconds`
 * for hops already in the air and ripples on the water. Pass minutes = 0
 * while the simulation is paused.
 */
export function updateFauna(world: FaunaWorld, env: FaunaEnvironment, minutes: number, realSeconds: number): void {
  const seconds = Math.max(0, realSeconds);
  for (let i = world.ripples.length - 1; i >= 0; i--) {
    const ripple = world.ripples[i]!;
    ripple.age += seconds;
    if (ripple.age > RIPPLE_LIFETIME_S) world.ripples.splice(i, 1);
  }
  for (const st of world.springtails) if (st.hop) advanceHop(world, st, seconds, env.habitat);
  let remaining = Math.max(0, minutes);
  const shelter = env.habitat.shelter;
  if (shelter && remaining > 1e-9) for (const iso of world.isopods) keepPace(world, iso, env, shelter);
  while (remaining > 1e-9) {
    const dt = Math.min(FAUNA_SUBSTEP_MINUTES, remaining);
    world.minutes += dt;
    for (const iso of world.isopods) behaveIsopod(world, iso, env, dt);
    separateIsopods(world, env.habitat);
    for (const st of world.springtails) behaveSpringtail(world, st, env, dt);
    remaining -= dt;
  }
}

function advanceHop(world: FaunaWorld, st: Springtail, seconds: number, habitat: Habitat): void {
  const hop = st.hop!;
  hop.elapsed += seconds;
  const t = Math.min(1, hop.elapsed / hop.duration);
  st.x = hop.x0 + (hop.x1 - hop.x0) * t;
  st.y = hop.y0 + (hop.y1 - hop.y0) * t + hop.apex * 4 * t * (1 - t);
  st.angle += hop.spin * seconds;
  if (t >= 1) {
    st.hop = null;
    st.pause = 0.3 + 0.7 * world.random();
    st.heading = world.random() * Math.PI * 2;
    if (st.zone === 'water') {
      st.y = habitat.waterLevel; // back onto the surface film, wherever it now is
      st.angle = st.heading;
      addRipple(world, st.x, 1);
    }
  }
}

function restFor(world: FaunaWorld, activity: number, sheltered: boolean): number {
  const base = activity > 0.5 ? 0.5 + 2 * world.random() : 4 + 12 * world.random();
  return sheltered ? base * 1.8 : base;
}

/** Within reach of the glass, where a pill bug feels sheltered (thigmotaxis). */
function nearWall(x: number, b: Bounds, reach: number): boolean {
  return x - b.x0 < reach || b.x1 - x < reach;
}

/** Fall off the glass back onto the litter at the foot of the wall. */
function dropToLitter(iso: Isopod, h: Habitat): void {
  if (iso.wall === 0) return;
  const b = isopodBounds(h);
  iso.x = iso.wall < 0 ? b.x0 : b.x1;
  iso.facing = iso.wall < 0 ? 1 : -1;
  iso.wall = 0;
  iso.y = h.litterTop;
}

function drown(world: FaunaWorld, iso: Isopod, h: Habitat): void {
  const centre = isopodCentre(iso, h);
  dropToLitter(iso, h);
  // A drowned body lets go and sinks from wherever it was.
  iso.y = Math.max(h.litterTop, centre.y - ISOPOD_HEIGHT_CM / 2);
  iso.mode = 'drowned';
  iso.curl = 0;
  iso.timer = 0;
  addRipple(world, iso.x, 0.5);
}

function behaveIsopod(world: FaunaWorld, iso: Isopod, env: FaunaEnvironment, dt: number): void {
  const h = env.habitat;
  if (h.shelter) {
    behaveDesertIsopod(world, iso, env, dt, h.shelter);
    return;
  }
  if (iso.mode === 'drowned') {
    // Sinks slowly and comes to rest on its back on the litter.
    iso.y = approach(iso.y, h.litterTop, 1.5 * dt);
    return;
  }

  // The drowning clock runs whatever else is happening, and resets at the first breath.
  if (isopodUnderwater(iso, h)) {
    iso.submerged += dt;
    if (iso.submerged >= ISOPOD_DROWNING_MINUTES) {
      drown(world, iso, h);
      return;
    }
  } else {
    iso.submerged = 0;
  }

  if (env.health !== 'optimal') {
    // Torpid or anoxic animals lose their grip on the glass.
    dropToLitter(iso, h);
    if (env.health === 'lethal_anoxia') {
      // Motionless, drawn on its back.
      iso.mode = 'resting';
      iso.curl = 0;
      iso.timer = 1;
      return;
    }
    // Rolled up and still until the air improves.
    iso.mode = 'curled';
    iso.curl = Math.min(1, iso.curl + dt / 0.3);
    iso.timer = 0.5;
    return;
  }

  if (iso.wall !== 0) {
    behaveOnGlass(world, iso, env, dt);
    return;
  }

  const alarmed = h.waterLevel > -FLOOD_ALERT_DEPTH_CM;
  const activity = isopodActivity(env.light);
  const b = isopodBounds(h);
  if (alarmed && (iso.mode === 'resting' || iso.mode === 'walking')) {
    // Abandon the wet litter for the nearer wall.
    iso.mode = 'fleeing';
    iso.facing = iso.x - b.x0 <= b.x1 - iso.x ? -1 : 1;
  }
  if (iso.mode !== 'fleeing') iso.y = approach(iso.y, h.litterTop, iso.speed * ISOPOD_CLIMB_FACTOR * dt);

  const r = world.random;
  switch (iso.mode) {
    case 'curled':
      iso.curl = 1;
      iso.timer -= dt;
      if (iso.timer <= 0) iso.mode = 'uncurling';
      return;
    case 'uncurling':
      iso.curl -= dt / UNCURL_MINUTES;
      if (iso.curl <= 0) {
        iso.curl = 0;
        iso.mode = 'resting';
        iso.timer = 1 + 2 * r();
      }
      return;
    case 'fleeing':
      flee(world, iso, h, dt, alarmed);
      return;
    case 'resting':
      iso.timer -= dt;
      if (iso.timer > 0) return;
      if (r() < 0.12 + 0.8 * activity) {
        iso.mode = 'walking';
        iso.timer = 1.5 + 4.5 * r();
        // Leave a wall by walking away from it.
        if (iso.x - b.x0 < 0.3) iso.facing = 1;
        else if (b.x1 - iso.x < 0.3) iso.facing = -1;
        else if (r() < 0.35) iso.facing = iso.facing === 1 ? -1 : 1;
      } else {
        iso.timer = restFor(world, activity, nearWall(iso.x, b, 0.8));
      }
      return;
    case 'walking': {
      // As the light comes up, head for the shelter of the glass corner.
      if (activity < 0.45 && r() < 0.6 * dt) iso.facing = iso.x < h.width / 2 ? -1 : 1;
      else if (r() < 0.05 * dt) iso.facing = iso.facing === 1 ? -1 : 1;
      const step = iso.speed * (0.85 + 0.3 * activity) * dt;
      iso.x += iso.facing * step;
      iso.gait += step;
      if (iso.x <= b.x0 || iso.x >= b.x1) {
        iso.x = clamp(iso.x, b.x0, b.x1);
        // Thigmotaxis: a wall is a good place to stop.
        if (r() < 0.7) {
          iso.mode = 'resting';
          iso.timer = restFor(world, activity, true);
          return;
        }
        iso.facing = iso.x <= b.x0 ? 1 : -1;
      }
      iso.timer -= dt;
      if (iso.timer <= 0) {
        if (!nearWall(iso.x, b, 0.8) && nearWall(iso.x, b, 2.5)) {
          // Finish the bout against the nearby glass rather than in the open.
          iso.facing = iso.x - b.x0 < b.x1 - iso.x ? -1 : 1;
          iso.timer = 2.5 / iso.speed;
          return;
        }
        iso.mode = 'resting';
        iso.timer = restFor(world, activity, nearWall(iso.x, b, 0.8));
      }
      return;
    }
    default:
      // Glass modes cannot reach here (wall === 0); treat as resting.
      iso.mode = 'resting';
      return;
  }
}

/**
 * PROVISIONAL (like every desert-jar threshold; listed under "Desert jar
 * assumptions" in the README). A woodlouse with a burrow stays out while its
 * activity is above one half, and shelters once it falls under it.
 */
const DESERT_ACTIVE_ABOVE = 0.5;
/** PROVISIONAL. Fauna minutes a sheltering woodlouse takes to stir and set out, once it is dark and the surface is damp. */
const SHELTER_STIR_MINUTES = 0.3;
/** PROVISIONAL. Heading home at dawn, or as the surface dries, a woodlouse walks this much faster than when foraging. */
const HOMEWARD_HURRY = 1.4;

/** Whether a woodlouse with a burrow wants to be in it: by day, or whenever the surface is dry. */
export function wantsShelter(light: number, habitat: Pick<Habitat, 'surfaceDry'>): boolean {
  return isopodActivity(light) < DESERT_ACTIVE_ABOVE || habitat.surfaceDry;
}

/**
 * A display rule, not biology. If walking to where it wants to be (its
 * burrow, or out on the surface) would take the woodlouse more than this much
 * of the jar's time (minutes), it jumps there instead. At 10 min/s it walks
 * (the longest walk home takes about 70 jar minutes, and only from the far
 * wall); from an hour a second it mostly jumps.
 */
export const WOODLOUSE_JUMP_AFTER_JAR_MINUTES = 60;
/**
 * A display rule, not biology. Faster than this (jar minutes per fauna minute:
 * two days a second) a night lasts a few frames, too short to show it out, so
 * it no longer jumps: it walks on the capped clock, which keeps it in its
 * burrow while day and night flash past.
 */
export const WOODLOUSE_JUMP_MAX_PACE = 2 * 24 * 60;

/**
 * Keep a woodlouse with a burrow in step with the jar's own clock, once per
 * update, before it moves. Whether it wants to be in its burrow follows the
 * light at the jar's time and the surface (wantsShelter); it walks there on
 * the capped fauna clock. When the jar's clock runs so far ahead that the walk
 * would take more than WOODLOUSE_JUMP_AFTER_JAR_MINUTES of the jar's time, it
 * jumps: home to its resting place under the stone, ready to stir after dark,
 * or out to a spot on the surface drawn from the world's seeded generator. The
 * jump is reproducible, and a save keeps it like any other move (where the
 * woodlouse is, its mode and the generator's state). A tap's curl, a flood,
 * torpor and the glass play out first: it jumps only from its burrow or from
 * walking, resting or heading home.
 */
function keepPace(world: FaunaWorld, iso: Isopod, env: FaunaEnvironment, shelter: HabitatShelter): void {
  const pace = env.jarPace ?? 1;
  if (!(pace > 1) || pace > WOODLOUSE_JUMP_MAX_PACE) return;
  const h = env.habitat;
  if (env.health !== 'optimal' || iso.wall !== 0 || iso.curl > 0 || h.waterLevel > -FLOOD_ALERT_DEPTH_CM) return;
  const home = wantsShelter(env.jarLight ?? env.light, h);
  // Fauna minutes the walk there would take.
  let walk: number;
  if (home && (iso.mode === 'walking' || iso.mode === 'resting' || iso.mode === 'retreating')) {
    walk = Math.abs(iso.x - shelter.mouthX) / (iso.speed * HOMEWARD_HURRY);
  } else if (!home && (iso.mode === 'sheltering' || iso.mode === 'emerging')) {
    walk = (iso.mode === 'sheltering' ? Math.max(0, iso.timer) : 0) + Math.max(0, iso.x - shelter.mouthX) / iso.speed;
  } else {
    return;
  }
  if (walk * pace <= WOODLOUSE_JUMP_AFTER_JAR_MINUTES) return;
  if (home) {
    iso.mode = 'sheltering';
    iso.x = shelter.restX;
    iso.y = burrowFloorAt(shelter, shelter.restX);
    iso.facing = 1;
    iso.timer = SHELTER_STIR_MINUTES;
    return;
  }
  const b = isopodBounds(h);
  const r = world.random;
  iso.x = b.x0 + (b.x1 - b.x0) * r();
  iso.y = mossSurfaceAt(h, iso.x);
  iso.facing = r() < 0.5 ? -1 : 1;
  iso.mode = 'walking';
  iso.timer = 1.5 + 4.5 * r();
}

/**
 * A woodlouse with a burrow (the desert jar's Armadillo officinalis). It
 * spends the day in the scrape under its stone and comes out at dusk to forage
 * over the surface and the stone, heading home again at dawn — or as soon as
 * the surface has dried out. Floods, taps, torpor and drowning work as for the
 * pill bugs; a flood brings it out of the burrow and up the glass.
 */
function behaveDesertIsopod(world: FaunaWorld, iso: Isopod, env: FaunaEnvironment, dt: number, shelter: HabitatShelter): void {
  const h = env.habitat;
  if (iso.mode === 'drowned') {
    iso.y = approach(iso.y, h.litterTop, 1.5 * dt);
    return;
  }
  if (isopodUnderwater(iso, h)) {
    iso.submerged += dt;
    if (iso.submerged >= ISOPOD_DROWNING_MINUTES) {
      drown(world, iso, h);
      return;
    }
  } else {
    iso.submerged = 0;
  }

  if (env.health !== 'optimal') {
    if (inBurrow(iso)) {
      // Torpid in its burrow: curled up (or limp, in an anoxic coma) where it lies.
      iso.mode = 'sheltering';
      iso.y = burrowFloorAt(shelter, iso.x);
      iso.curl = env.health === 'lethal_anoxia' ? 0 : Math.min(1, iso.curl + dt / 0.3);
      iso.timer = 0.5;
      return;
    }
    dropToLitter(iso, h);
    iso.y = mossSurfaceAt(h, iso.x);
    if (env.health === 'lethal_anoxia') {
      iso.mode = 'resting';
      iso.curl = 0;
      iso.timer = 1;
      return;
    }
    iso.mode = 'curled';
    iso.curl = Math.min(1, iso.curl + dt / 0.3);
    iso.timer = 0.5;
    return;
  }

  if (iso.wall !== 0) {
    behaveOnGlass(world, iso, env, dt);
    return;
  }

  const r = world.random;
  const b = isopodBounds(h);
  const alarmed = h.waterLevel > -FLOOD_ALERT_DEPTH_CM;
  const activity = isopodActivity(env.light);
  // Whether to shelter follows the jar's own clock; how briskly it walks, the light as shown.
  const homeward = wantsShelter(env.jarLight ?? env.light, h);
  const ground = (): number => mossSurfaceAt(h, iso.x);

  switch (iso.mode) {
    case 'sheltering': {
      iso.y = burrowFloorAt(shelter, iso.x);
      if (iso.curl > 0) {
        // Unrolling after a spell of torpor.
        iso.curl = Math.max(0, iso.curl - dt / UNCURL_MINUTES);
        return;
      }
      if (alarmed) {
        // Water rising into the burrow: out, and up the glass.
        iso.mode = 'emerging';
        iso.facing = -1;
        return;
      }
      if (!homeward) {
        // Dark and damp: once it has stirred, out it comes from wherever it lies.
        iso.timer -= dt;
        if (iso.timer > 0) return;
        iso.mode = 'emerging';
        iso.facing = -1;
        return;
      }
      // By day, or on dry sand, it stays in, ready to stir soon after dark: in
      // time-lapse a long nap, or the creep in, would eat most of the night.
      iso.timer = Math.min(iso.timer, SHELTER_STIR_MINUTES);
      if (iso.x < shelter.restX) {
        // Creep in under the stone.
        const step = Math.min(shelter.restX - iso.x, iso.speed * 0.7 * dt);
        iso.x += step;
        iso.gait += step;
        iso.facing = 1;
        iso.y = burrowFloorAt(shelter, iso.x);
      }
      return;
    }
    case 'emerging': {
      if (homeward && !alarmed) {
        iso.mode = 'sheltering';
        iso.timer = 2 + 6 * r();
        return;
      }
      const step = iso.speed * (alarmed ? 1.2 : 1) * dt;
      iso.x = Math.max(shelter.mouthX, iso.x - step);
      iso.gait += step;
      iso.y = burrowFloorAt(shelter, iso.x);
      if (iso.x > shelter.mouthX) return;
      // Out on the surface.
      iso.y = ground();
      if (alarmed) {
        iso.mode = 'fleeing';
        iso.facing = iso.x - b.x0 <= b.x1 - iso.x ? -1 : 1;
      } else {
        iso.mode = 'walking';
        iso.timer = 1.5 + 4.5 * r();
        iso.facing = r() < 0.5 ? -1 : 1;
      }
      return;
    }
    case 'fleeing':
      flee(world, iso, h, dt, alarmed);
      return;
    case 'curled':
      iso.curl = 1;
      iso.y = ground();
      iso.timer -= dt;
      if (iso.timer <= 0) iso.mode = 'uncurling';
      return;
    case 'uncurling':
      iso.y = ground();
      iso.curl -= dt / UNCURL_MINUTES;
      if (iso.curl <= 0) {
        iso.curl = 0;
        iso.mode = 'resting';
        iso.timer = 1 + 2 * r();
      }
      return;
    default:
      break;
  }

  // On the surface: resting, walking, or heading home.
  if (alarmed) {
    iso.mode = 'fleeing';
    iso.facing = iso.x - b.x0 <= b.x1 - iso.x ? -1 : 1;
    return;
  }
  if (homeward && iso.mode !== 'retreating') {
    iso.mode = 'retreating';
    iso.timer = 0;
  }
  switch (iso.mode) {
    case 'retreating': {
      const dx = shelter.mouthX - iso.x;
      iso.facing = dx < 0 ? -1 : 1;
      const step = Math.min(Math.abs(dx), iso.speed * HOMEWARD_HURRY * dt);
      iso.x += iso.facing * step;
      iso.gait += step;
      iso.y = ground();
      if (Math.abs(shelter.mouthX - iso.x) < 1e-9) {
        // Home: down into the scrape.
        iso.x = shelter.mouthX;
        iso.mode = 'sheltering';
        iso.facing = 1;
        iso.timer = 4 + 8 * r();
        iso.y = burrowFloorAt(shelter, iso.x);
      }
      return;
    }
    case 'resting':
      iso.y = ground();
      iso.timer -= dt;
      if (iso.timer > 0) return;
      if (r() < 0.12 + 0.8 * activity) {
        iso.mode = 'walking';
        iso.timer = 1.5 + 4.5 * r();
        if (iso.x - b.x0 < 0.3) iso.facing = 1;
        else if (b.x1 - iso.x < 0.3) iso.facing = -1;
        else if (r() < 0.35) iso.facing = iso.facing === 1 ? -1 : 1;
      } else {
        iso.timer = restFor(world, activity, false);
      }
      return;
    case 'walking': {
      if (r() < 0.05 * dt) iso.facing = iso.facing === 1 ? -1 : 1;
      const step = iso.speed * (0.85 + 0.3 * activity) * dt;
      iso.x += iso.facing * step;
      iso.gait += step;
      if (iso.x <= b.x0 || iso.x >= b.x1) {
        iso.x = clamp(iso.x, b.x0, b.x1);
        iso.facing = iso.x <= b.x0 ? 1 : -1;
      }
      iso.y = ground();
      iso.timer -= dt;
      if (iso.timer <= 0) {
        iso.mode = 'resting';
        iso.timer = restFor(world, activity, false);
      }
      return;
    }
    default:
      iso.mode = 'resting';
      iso.y = ground();
      return;
  }
}

/** Scramble towards the wall over the tops of the moss mounds, and start up the glass. */
function flee(world: FaunaWorld, iso: Isopod, h: Habitat, dt: number, alarmed: boolean): void {
  const b = isopodBounds(h);
  if (!alarmed && h.waterLevel < -FLOOD_ALL_CLEAR_DEPTH_CM) {
    iso.mode = 'resting';
    iso.timer = restFor(world, 0, nearWall(iso.x, b, 0.8));
    return;
  }
  const underwater = isopodUnderwater(iso, h);
  const step = iso.speed * 1.2 * (underwater ? ISOPOD_SWIM_FACTOR : 1) * dt;
  iso.x = clamp(iso.x + iso.facing * step, b.x0, b.x1);
  iso.gait += step;
  // Up out of the wet litter onto whatever moss stands highest here.
  const ground = Math.max(h.litterTop, mossSurfaceAt(h, iso.x));
  iso.y = approach(iso.y, ground, iso.speed * ISOPOD_CLIMB_FACTOR * 2 * dt);
  if (breaksSurface(iso, h) && world.random() < 0.8 * dt) addRipple(world, iso.x, 0.45);
  if ((iso.facing < 0 && iso.x <= b.x0) || (iso.facing > 0 && iso.x >= b.x1)) {
    // At the glass: turn head-up and climb, tail still on the moss.
    iso.wall = iso.facing;
    iso.x = iso.wall < 0 ? 0 : h.width;
    iso.y += ISOPOD_LENGTH_CM * 0.4;
    iso.facing = 1;
    iso.mode = 'climbing';
  }
}

/** Where a pill bug on the glass wants to be: clear of the water, of its neighbour, and within reach. */
function clingTarget(world: FaunaWorld, iso: Isopod, h: Habitat): number {
  let target = Math.max(h.waterLevel + ISOPOD_CLEARANCE_CM, h.litterTop + ISOPOD_LENGTH_CM * 0.5);
  for (const other of world.isopods) {
    if (other === iso || other.wall !== iso.wall || other.mode === 'drowned') continue;
    if (Math.abs(other.y - target) < ISOPOD_LENGTH_CM * 1.05) target = other.y + ISOPOD_LENGTH_CM * 1.05;
  }
  return Math.min(target, ISOPOD_GLASS_REACH_CM);
}

function behaveOnGlass(world: FaunaWorld, iso: Isopod, env: FaunaEnvironment, dt: number): void {
  const h = env.habitat;
  const underwater = isopodUnderwater(iso, h);
  const pace = iso.speed * ISOPOD_CLIMB_FACTOR * (underwater ? ISOPOD_SWIM_FACTOR : 1);
  const allClear = h.waterLevel < -FLOOD_ALL_CLEAR_DEPTH_CM;
  if (iso.mode === 'descending') {
    if (!allClear) {
      // The water is back: up again.
      iso.mode = 'climbing';
      iso.facing = 1;
      return;
    }
    const step = pace * dt;
    iso.y -= step;
    iso.gait += step;
    if (iso.y <= h.litterTop + ISOPOD_LENGTH_CM * 0.4) {
      // Back onto the litter, sheltering against the glass it came down.
      dropToLitter(iso, h);
      iso.mode = 'resting';
      iso.timer = restFor(world, isopodActivity(env.light), true);
    }
    return;
  }
  if (allClear) {
    iso.mode = 'descending';
    iso.facing = -1;
    return;
  }
  const target = clingTarget(world, iso, h);
  if (iso.y < target - 0.02) {
    iso.mode = 'climbing';
    iso.facing = 1;
    const step = Math.min(target - iso.y, pace * dt);
    iso.y += step;
    iso.gait += step;
    if (breaksSurface(iso, h) && world.random() < 0.8 * dt) addRipple(world, isopodCentre(iso, h).x - 0.25 * iso.wall, 0.4);
  } else {
    iso.mode = 'clinging';
  }
}

/** Two pill bugs that meet on the litter turn back rather than pass through each other. */
function separateIsopods(world: FaunaWorld, habitat: Habitat): void {
  const minGap = ISOPOD_LENGTH_CM * 0.95;
  const b = isopodBounds(habitat);
  const isopods = world.isopods;
  for (let i = 0; i < isopods.length; i++) {
    for (let j = i + 1; j < isopods.length; j++) {
      const a = isopods[i]!;
      const c = isopods[j]!;
      if (a.wall !== 0 || c.wall !== 0 || a.mode === 'drowned' || c.mode === 'drowned') continue;
      const gap = c.x - a.x;
      if (Math.abs(gap) >= minGap) continue;
      const sign = gap >= 0 ? 1 : -1;
      const mover = a.mode === 'walking' ? a : c.mode === 'walking' ? c : null;
      if (!mover) continue;
      const other = mover === a ? c : a;
      const away = mover === a ? -sign : sign;
      mover.x = clamp(other.x + away * minGap, b.x0, b.x1);
      mover.facing = away as 1 | -1;
    }
  }
}

/** Move a springtail between its home and the water surface as a flood comes and goes. */
function resolveZone(st: Springtail, h: Habitat): void {
  if (st.hop) return;
  const onWater = h.flooded && h.waterLevel >= h.litterTop - 0.05;
  switch (st.zone) {
    case 'water':
      if (!onWater) {
        // The flood has drained from under it: stranded back on the litter and moss (or the glass).
        st.zone = st.home === 'glass' ? 'glass' : 'surface';
        st.drift = 0;
        const b = springtailBounds(st.zone, st.side, h);
        st.x = clamp(st.x, b.x0, b.x1);
        st.y = st.zone === 'glass' ? b.y0 : clamp(h.litterTop, b.y0, b.y1);
      } else {
        st.y = h.waterLevel;
      }
      return;
    case 'soil': {
      const b = springtailBounds('soil', st.side, h);
      if (b.y1 - b.y0 < 0.15) {
        // Waterlogged right up to the surface: it climbs out of the drowned pores.
        enterWaterOrSurface(st, h, onWater);
      } else if (st.y < b.y0) {
        st.y = b.y0; // the rising table pushes it up through the pores
      }
      return;
    }
    case 'surface': {
      if (onWater && st.y <= h.waterLevel + 0.04) {
        enterWaterOrSurface(st, h, true);
        return;
      }
      if (st.home === 'soil') {
        const soil = springtailBounds('soil', st.side, h);
        if (soil.y1 - soil.y0 >= 0.6) {
          // The pores have drained: back down into the soil.
          st.zone = 'soil';
          st.y = -0.3;
          st.x = clamp(st.x, soil.x0, soil.x1);
        }
      }
      return;
    }
    case 'glass': {
      const b = springtailBounds('glass', st.side, h);
      if (st.y < b.y0) st.y = b.y0;
      return;
    }
  }
}

function enterWaterOrSurface(st: Springtail, h: Habitat, onWater: boolean): void {
  st.zone = onWater ? 'water' : 'surface';
  const b = springtailBounds(st.zone, st.side, h);
  st.x = clamp(st.x, b.x0, b.x1);
  st.y = onWater ? h.waterLevel : clamp(h.litterTop, b.y0, b.y1);
  st.drift = 0;
}

/** Capillary attraction pulls floaters together within this range (cm)… */
const RAFT_CAPTURE_CM = 1.4;
/** …until they touch. */
const RAFT_CONTACT_CM = 0.12;

/** Float on the meniscus: drift with the surface currents and gather into rafts, clear of the glass. */
function raft(world: FaunaWorld, st: Springtail, env: FaunaEnvironment, dt: number): void {
  const h = env.habitat;
  const r = world.random;
  // Slow sloshing modes carry the surface back and forth across the bore, still at the glass.
  const u = st.x / h.width;
  const current =
    0.3 * Math.sin(Math.PI * u) * Math.sin(world.minutes * 0.15 + 0.7) +
    0.12 * Math.sin(2 * Math.PI * u) * Math.sin(world.minutes * 0.23 + 2.1);
  // The "Cheerios effect": dimples around hydrophobic bodies draw floaters together.
  let pull = 0;
  for (const other of world.springtails) {
    if (other === st || other.zone !== 'water' || other.hop) continue;
    const dx = other.x - st.x;
    const d = Math.abs(dx);
    if (d > RAFT_CAPTURE_CM || d < 1e-9) continue;
    const towards = dx > 0 ? 1 : -1;
    pull += d > RAFT_CONTACT_CM ? 0.9 * towards * (1 - d / RAFT_CAPTURE_CM) : -1.2 * towards * (1 - d / RAFT_CONTACT_CM);
  }
  // The meniscus curving up the hydrophilic glass pushes them away from it.
  let push = 0;
  const left = st.x;
  const right = h.width - st.x;
  if (left < 0.8) push += 1.0 * (1 - left / 0.8);
  if (right < 0.8) push -= 1.0 * (1 - right / 0.8);
  const paddle = env.health === 'optimal' ? (r() - 0.5) * 0.5 : 0;
  st.drift += (current + clamp(pull, -1.5, 1.5) + push + paddle - st.drift) * Math.min(1, 3 * dt);
  const b = springtailBounds('water', st.side, h);
  st.x = clamp(st.x + st.drift * dt, b.x0, b.x1);
  st.y = h.waterLevel;
  st.heading = st.drift >= 0 ? 0 : Math.PI;
  st.angle = st.heading + Math.sin(world.minutes * 3 + st.id) * 0.25;
}

/** A crawling or struggling pill bug close by sets off the furcula. */
function alarmedByIsopod(world: FaunaWorld, st: Springtail, h: Habitat, dt: number): Isopod | null {
  for (const iso of world.isopods) {
    if (iso.mode !== 'walking' && iso.mode !== 'fleeing' && iso.mode !== 'climbing') continue;
    const c = isopodCentre(iso, h);
    const dx = st.x - c.x;
    const dy = st.y - c.y;
    if (dx * dx + dy * dy < ISOPOD_ALARM_RADIUS_CM ** 2 && world.random() < 3 * dt) return iso;
  }
  return null;
}

function behaveSpringtail(world: FaunaWorld, st: Springtail, env: FaunaEnvironment, dt: number): void {
  if (st.hop) return;
  const habitat = env.habitat;
  resolveZone(st, habitat);
  const r = world.random;

  if (st.zone === 'water') {
    raft(world, st, env, dt);
    if (env.health !== 'optimal') return;
    const iso = alarmedByIsopod(world, st, habitat, dt);
    if (iso) startHop(world, st, isopodCentre(iso, habitat).x, st.y, habitat);
    else if (r() < 0.02 * dt) startHop(world, st, st.x + (r() - 0.5), st.y - 0.2, habitat);
    return;
  }

  if (env.health !== 'optimal') return;

  if (st.zone !== 'soil') {
    if (st.zone === 'surface') {
      const iso = alarmedByIsopod(world, st, habitat, dt);
      if (iso) {
        const c = isopodCentre(iso, habitat);
        startHop(world, st, c.x, c.y - ISOPOD_HEIGHT_CM / 2, habitat);
        return;
      }
    }
    if (r() < 0.02 * dt) {
      startHop(world, st, st.x + (r() - 0.5), st.y - 0.2, habitat);
      return;
    }
  }

  if (st.pause > 0) {
    st.pause -= dt;
    return;
  }

  const b = springtailBounds(st.zone, st.side, habitat);
  if (st.zone === 'glass') {
    // On the wall they mostly run up and down.
    if (r() < 0.8 * dt) st.heading = -st.heading;
    st.heading = st.heading >= 0 ? Math.PI / 2 + (r() - 0.5) * 0.3 : -Math.PI / 2 + (r() - 0.5) * 0.3;
  } else {
    st.heading += (r() - 0.5) * 2.4 * Math.sqrt(dt);
  }
  const step = st.speed * dt;
  let x = st.x + Math.cos(st.heading) * step;
  let y = st.y + Math.sin(st.heading) * step * (st.zone === 'surface' ? 0.6 : 1);
  if (x < b.x0 || x > b.x1) {
    st.heading = Math.PI - st.heading;
    x = reflect(x, b.x0, b.x1);
  }
  if (y < b.y0 || y > b.y1) {
    st.heading = -st.heading;
    y = reflect(y, b.y0, b.y1);
  }
  st.x = x;
  st.y = y;
  st.angle = st.heading;
  if (r() < 0.4 * dt) st.pause = 0.2 + r();
}

/** Keep everyone inside their habitat after the moss, the litter or the water changes. */
export function settleFauna(world: FaunaWorld, habitat: Habitat): void {
  const b = isopodBounds(habitat);
  const shelter = habitat.shelter;
  for (const iso of world.isopods) {
    if (iso.wall !== 0) continue;
    iso.x = clamp(iso.x, b.x0, b.x1);
    if (shelter) {
      // In the desert jar: on the burrow floor, or on the gravel and the stone.
      if (inBurrow(iso)) iso.y = burrowFloorAt(shelter, iso.x);
      else if (iso.mode !== 'fleeing' && iso.mode !== 'drowned') iso.y = mossSurfaceAt(habitat, iso.x);
    } else if (iso.mode !== 'fleeing' && iso.mode !== 'drowned') {
      iso.y = habitat.litterTop;
    }
  }
  for (const st of world.springtails) {
    if (st.hop) continue;
    resolveZone(st, habitat);
    const sb = springtailBounds(st.zone, st.side, habitat);
    st.x = clamp(st.x, sb.x0, sb.x1);
    st.y = clamp(st.y, sb.y0, sb.y1);
  }
}

/** How many pill bugs have drowned. */
export function drownedCount(world: FaunaWorld): number {
  let n = 0;
  for (const iso of world.isopods) if (iso.mode === 'drowned') n++;
  return n;
}

// ─── Saving and restoring ────────────────────────────────────────────────────

/** Everything about the community that a saved jar needs to continue exactly. Plain data. */
export interface FaunaSnapshot {
  readonly seed: number;
  readonly rngState: number;
  readonly clockMinutes: number;
  readonly isopods: readonly Isopod[];
  readonly springtails: readonly Springtail[];
}

/** A deep, plain-data copy of the world (ripples are left out: they are real-time decoration). */
export function snapshotFauna(world: FaunaWorld): FaunaSnapshot {
  return {
    seed: world.rng.seed,
    rngState: world.rng.state,
    clockMinutes: world.minutes,
    isopods: world.isopods.map((iso) => ({ ...iso })),
    springtails: world.springtails.map((st) => ({ ...st, hop: st.hop ? { ...st.hop } : null })),
  };
}

/** Rebuild a live world from a snapshot, its random generator resuming exactly where it stopped. */
export function restoreFauna(snapshot: FaunaSnapshot): FaunaWorld {
  const rng: RngState = { seed: snapshot.seed, state: snapshot.rngState };
  return {
    isopods: snapshot.isopods.map((iso) => ({ ...iso })),
    springtails: snapshot.springtails.map((st) => ({ ...st, hop: st.hop ? { ...st.hop } : null })),
    ripples: [],
    rng,
    random: mulberry32(rng),
    minutes: snapshot.clockMinutes,
  };
}
