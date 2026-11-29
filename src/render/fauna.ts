/**
 * Latimer's Jar — autonomous micro-fauna.
 *
 * Lightweight 2D kinematic agents living on the cutaway plane: pill bugs
 * (Armadillidium vulgare) crawling along the litter, and springtails (Folsomia
 * candida) wandering over moss, litter, soil pores and glass. Each agent is a
 * point with bounds (no pairwise collision) driven by a handful of behavioural
 * rules and a seeded random generator, so a world is reproducible.
 *
 * Time. Behaviour runs on "fauna minutes": the simulation clock, capped at
 * FAUNA_MAX_MINUTES_PER_SECOND so a pill bug still crawls at a legible pace
 * during a month-per-second time-lapse. Springtail hops are ballistic and play
 * out in real seconds, so a tap gets a reaction even while time is paused.
 *
 * Coordinates are centimetres (see habitat.ts): x from the inner left wall,
 * y up from the soil surface.
 */
import type { HealthStatus } from '../simulation/engine';
import type { Habitat } from './habitat';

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

export type IsopodMode = 'resting' | 'walking' | 'curled' | 'uncurling';

export interface Isopod {
  readonly id: number;
  /** Body centre (cm from the inner left wall). */
  x: number;
  facing: 1 | -1;
  mode: IsopodMode;
  /** Fauna minutes left in the current mode. */
  timer: number;
  /** 0 = walking pose … 1 = closed sphere. */
  curl: number;
  /** Crawling speed (cm per fauna minute). */
  readonly speed: number;
  /** Distance walked (cm), which drives the leg cycle. */
  gait: number;
}

export type SpringtailZone = 'surface' | 'soil' | 'glass';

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
  readonly zone: SpringtailZone;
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
}

export interface FaunaWorld {
  readonly isopods: Isopod[];
  readonly springtails: Springtail[];
  readonly random: () => number;
}

export interface FaunaEnvironment {
  readonly habitat: Habitat;
  /** Light reaching the jar, from 0 (dark) to about 1.8 (grow light). */
  readonly light: number;
  readonly health: HealthStatus;
}

interface Bounds {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const smooth = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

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

export function isopodBounds(h: Habitat): Bounds {
  const margin = ISOPOD_LENGTH_CM / 2 + 0.1;
  const y = h.litterTop;
  return { x0: margin, x1: h.width - margin, y0: y, y1: y };
}

export function springtailBounds(zone: SpringtailZone, side: -1 | 1, h: Habitat): Bounds {
  switch (zone) {
    case 'surface':
      return { x0: 0.25, x1: h.width - 0.25, y0: h.litterTop - 0.05, y1: Math.max(h.litterTop + 0.05, h.mossTop) };
    case 'soil':
      return { x0: 0.3, x1: h.width - 0.3, y0: -1.5, y1: -0.2 };
    case 'glass':
      return side < 0
        ? { x0: 0.05, x1: 0.6, y0: h.mossTop + 0.25, y1: h.mossTop + 3 }
        : { x0: h.width - 0.6, x1: h.width - 0.05, y0: h.mossTop + 0.25, y1: h.mossTop + 3 };
  }
}

// ─── Construction ────────────────────────────────────────────────────────────

/** A reproducible community resting where the Phase 1 scene placed it. */
export function createFauna(isopodCount: number, springtailCount: number, habitat: Habitat, seed = 0x5eed): FaunaWorld {
  const random = mulberry32(seed);
  const isoBounds = isopodBounds(habitat);
  const home = [2.4, 6.9, 4.7, 8.3, 1.2];
  const isopods: Isopod[] = [];
  for (let i = 0; i < isopodCount; i++) {
    isopods.push({
      id: i,
      x: clamp(home[i] ?? isoBounds.x0 + random() * (isoBounds.x1 - isoBounds.x0), isoBounds.x0, isoBounds.x1),
      facing: i % 2 === 0 ? 1 : -1,
      mode: 'resting',
      timer: 0.5 + random() * 3,
      curl: 0,
      speed: 0.45 + random() * 0.2,
      gait: random() * 10,
    });
  }

  const springtails: Springtail[] = [];
  for (let i = 0; i < springtailCount; i++) {
    const zone: SpringtailZone = i < 17 ? 'surface' : i < 24 ? 'soil' : 'glass';
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const b = springtailBounds(zone, side, habitat);
    // A few start beside the first pill bug, where the loupe first looks.
    const nearHome = zone === 'surface' && i < 6;
    const x = nearHome ? clamp(1.4 + random() * 2.3, b.x0, b.x1) : b.x0 + random() * (b.x1 - b.x0);
    const heading = zone === 'glass' ? (random() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : random() * Math.PI * 2;
    springtails.push({
      id: i,
      zone,
      side,
      x,
      y: b.y0 + random() * (b.y1 - b.y0),
      heading,
      angle: heading,
      pause: random() * 1.5,
      hop: null,
      speed: zone === 'soil' ? 0.25 + random() * 0.15 : zone === 'glass' ? 0.45 + random() * 0.3 : 0.8 + random() * 0.8,
    });
  }
  return { isopods, springtails, random };
}

// ─── Interaction ─────────────────────────────────────────────────────────────

/** The pill bug under a point (cm), within `radius` of its body outline. */
export function isopodAt(world: FaunaWorld, x: number, y: number, radius: number, habitat: Habitat): Isopod | null {
  let best: Isopod | null = null;
  let bestScore = 1;
  for (const iso of world.isopods) {
    const cy = habitat.litterTop + ISOPOD_HEIGHT_CM / 2;
    const a = ISOPOD_LENGTH_CM / 2 + radius;
    const b = ISOPOD_HEIGHT_CM / 2 + radius;
    const score = ((x - iso.x) / a) ** 2 + ((y - cy) / b) ** 2;
    if (score <= bestScore) {
      best = iso;
      bestScore = score;
    }
  }
  return best;
}

/** Tapping a pill bug makes it roll into a sphere for 5–10 fauna minutes. */
export function curlIsopod(world: FaunaWorld, iso: Isopod, health: HealthStatus): boolean {
  if (health !== 'optimal') return false;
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
  const direction = away + (r() - 0.5) * 1.2;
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
}

// ─── Behaviour ───────────────────────────────────────────────────────────────

/**
 * Advance the community: `minutes` of fauna time for behaviour, `realSeconds`
 * for hops already in the air. Pass minutes = 0 while the simulation is paused.
 */
export function updateFauna(world: FaunaWorld, env: FaunaEnvironment, minutes: number, realSeconds: number): void {
  for (const st of world.springtails) if (st.hop) advanceHop(world, st, Math.max(0, realSeconds));
  let remaining = Math.max(0, minutes);
  while (remaining > 1e-9) {
    const dt = Math.min(0.1, remaining);
    for (const iso of world.isopods) behaveIsopod(world, iso, env, dt);
    separateIsopods(world, env.habitat);
    for (const st of world.springtails) behaveSpringtail(world, st, env, dt);
    remaining -= dt;
  }
}

function advanceHop(world: FaunaWorld, st: Springtail, seconds: number): void {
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

function behaveIsopod(world: FaunaWorld, iso: Isopod, env: FaunaEnvironment, dt: number): void {
  const r = world.random;
  if (env.health === 'lethal_anoxia') {
    // Motionless, drawn on its back.
    iso.mode = 'resting';
    iso.curl = 0;
    iso.timer = 1;
    return;
  }
  if (env.health === 'hypoxic_torpor') {
    // Rolled up and still until the air improves.
    iso.mode = 'curled';
    iso.curl = Math.min(1, iso.curl + dt / 0.3);
    iso.timer = 0.5;
    return;
  }

  const activity = isopodActivity(env.light);
  const b = isopodBounds(env.habitat);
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
      if (activity < 0.45 && r() < 0.6 * dt) iso.facing = iso.x < env.habitat.width / 2 ? -1 : 1;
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
  }
}

/** Two pill bugs that meet turn back rather than pass through each other. */
function separateIsopods(world: FaunaWorld, habitat: Habitat): void {
  const minGap = ISOPOD_LENGTH_CM * 0.95;
  const b = isopodBounds(habitat);
  const isopods = world.isopods;
  for (let i = 0; i < isopods.length; i++) {
    for (let j = i + 1; j < isopods.length; j++) {
      const a = isopods[i]!;
      const c = isopods[j]!;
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

function behaveSpringtail(world: FaunaWorld, st: Springtail, env: FaunaEnvironment, dt: number): void {
  if (env.health !== 'optimal' || st.hop) return;
  const r = world.random;
  const habitat = env.habitat;

  if (st.zone !== 'soil') {
    // A crawling pill bug close by sets off the furcula.
    if (st.zone === 'surface') {
      for (const iso of world.isopods) {
        if (iso.mode !== 'walking') continue;
        const dx = st.x - iso.x;
        const dy = st.y - (habitat.litterTop + ISOPOD_HEIGHT_CM / 2);
        if (dx * dx + dy * dy < ISOPOD_ALARM_RADIUS_CM ** 2 && r() < 3 * dt) {
          startHop(world, st, iso.x, habitat.litterTop, habitat);
          return;
        }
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

/** Keep everyone inside their habitat after the moss or litter changes size. */
export function settleFauna(world: FaunaWorld, habitat: Habitat): void {
  const b = isopodBounds(habitat);
  for (const iso of world.isopods) iso.x = clamp(iso.x, b.x0, b.x1);
  for (const st of world.springtails) {
    if (st.hop) continue;
    const sb = springtailBounds(st.zone, st.side, habitat);
    st.x = clamp(st.x, sb.x0, sb.x1);
    st.y = clamp(st.y, sb.y0, sb.y1);
  }
}
