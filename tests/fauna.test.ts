import { describe, expect, it } from 'vitest';
import {
  CONGLOBATION_MAX_MINUTES,
  CONGLOBATION_MIN_MINUTES,
  HOP_MAX_BODY_LENGTHS,
  HOP_MIN_BODY_LENGTHS,
  ISOPOD_HEIGHT_CM,
  ISOPOD_LENGTH_CM,
  SPRINGTAIL_LENGTH_CM,
  createFauna,
  curlIsopod,
  isopodActivity,
  isopodAt,
  isopodBounds,
  scatterSpringtails,
  springtailBounds,
  updateFauna,
  type FaunaEnvironment,
  type FaunaWorld,
} from '../src/render/fauna';
import { habitatFor } from '../src/render/habitat';
import type { HealthStatus } from '../src/simulation/engine';

const habitat = habitatFor({ detritusGrams: 1, mossBiomassGrams: 3 });
const FRAME = 1 / 60; // one 60 fps frame at the capped fauna clock: 1 fauna-minute per second

function env(light: number, health: HealthStatus = 'optimal'): FaunaEnvironment {
  return { habitat, light, health };
}

/** Run `minutes` of fauna time in 60 fps frames. */
function run(world: FaunaWorld, environment: FaunaEnvironment, minutes: number): void {
  for (let t = 0; t < minutes; t += FRAME) updateFauna(world, environment, FRAME, FRAME);
}

function expectInside(world: FaunaWorld): void {
  const ib = isopodBounds(habitat);
  for (const iso of world.isopods) {
    expect(Number.isFinite(iso.x)).toBe(true);
    expect(iso.x).toBeGreaterThanOrEqual(ib.x0 - 1e-9);
    expect(iso.x).toBeLessThanOrEqual(ib.x1 + 1e-9);
    expect(iso.curl).toBeGreaterThanOrEqual(0);
    expect(iso.curl).toBeLessThanOrEqual(1);
  }
  for (const st of world.springtails) {
    if (st.hop) continue;
    const b = springtailBounds(st.zone, st.side, habitat);
    expect(st.x).toBeGreaterThanOrEqual(b.x0 - 1e-9);
    expect(st.x).toBeLessThanOrEqual(b.x1 + 1e-9);
    expect(st.y).toBeGreaterThanOrEqual(b.y0 - 1e-9);
    expect(st.y).toBeLessThanOrEqual(b.y1 + 1e-9);
  }
}

describe('community', () => {
  it('holds 2 pill bugs and 30 springtails across litter, soil and glass', () => {
    const world = createFauna(2, 30, habitat);
    expect(world.isopods).toHaveLength(2);
    expect(world.springtails).toHaveLength(30);
    const zones = new Set(world.springtails.map((st) => st.zone));
    expect([...zones].sort()).toEqual(['glass', 'soil', 'surface']);
    expectInside(world);
  });

  it('is reproducible from its seed', () => {
    const a = createFauna(2, 30, habitat, 7);
    const b = createFauna(2, 30, habitat, 7);
    run(a, env(0), 20);
    run(b, env(0), 20);
    expect(a.isopods.map((i) => i.x)).toEqual(b.isopods.map((i) => i.x));
    expect(a.springtails.map((s) => s.y)).toEqual(b.springtails.map((s) => s.y));
  });

  it('stays inside its habitat through days and nights', () => {
    const world = createFauna(2, 30, habitat, 11);
    for (const light of [0, 0.2, 1, 1.8, 0]) {
      run(world, env(light), 120);
      expectInside(world);
    }
  });
});

describe('pill bugs', () => {
  function walked(light: number, minutes = 240): number {
    const world = createFauna(2, 0, habitat, 3);
    let distance = 0;
    const last = world.isopods.map((i) => i.x);
    for (let t = 0; t < minutes; t += FRAME) {
      updateFauna(world, env(light), FRAME, FRAME);
      world.isopods.forEach((iso, k) => {
        distance += Math.abs(iso.x - last[k]!);
        last[k] = iso.x;
      });
    }
    return distance;
  }

  it('forage in the dark and rest in bright daylight', () => {
    expect(isopodActivity(0)).toBe(1);
    expect(isopodActivity(1)).toBe(0);
    const night = walked(0);
    const day = walked(1);
    expect(night).toBeGreaterThan(20);
    expect(night).toBeGreaterThan(4 * day);
  });

  it('crawl slowly: well under a centimetre per fauna minute', () => {
    const world = createFauna(1, 0, habitat, 5);
    const iso = world.isopods[0]!;
    iso.mode = 'walking';
    iso.timer = 100;
    iso.x = 3;
    iso.facing = 1;
    updateFauna(world, env(0), 1, 1);
    expect(Math.abs(iso.x - 3)).toBeGreaterThan(0.2);
    expect(Math.abs(iso.x - 3)).toBeLessThan(1);
  });

  it('prefer to rest against the glass (thigmotaxis)', () => {
    const world = createFauna(2, 0, habitat, 9);
    const b = isopodBounds(habitat);
    let resting = 0;
    let atWall = 0;
    for (let t = 0; t < 2000; t += FRAME) {
      updateFauna(world, env(0.1), FRAME, FRAME);
      for (const iso of world.isopods) {
        if (iso.mode !== 'resting') continue;
        resting++;
        if (iso.x - b.x0 < 0.8 || b.x1 - iso.x < 0.8) atWall++;
      }
    }
    // The wall zones are ~20 % of the walkable width; resting there should be far likelier.
    expect(atWall / resting).toBeGreaterThan(0.4);
  });

  it('roll into a sphere at a tap, for 5–10 minutes, then slowly unroll', () => {
    const world = createFauna(1, 0, habitat, 21);
    const iso = world.isopods[0]!;
    const hit = isopodAt(world, iso.x + 0.3, habitat.litterTop + ISOPOD_HEIGHT_CM / 2, 0.2, habitat);
    expect(hit).toBe(iso);
    expect(curlIsopod(world, iso, 'optimal')).toBe(true);
    expect(iso.curl).toBe(1); // instant
    const x = iso.x;
    const hold = iso.timer;
    expect(hold).toBeGreaterThanOrEqual(CONGLOBATION_MIN_MINUTES);
    expect(hold).toBeLessThanOrEqual(CONGLOBATION_MAX_MINUTES);
    run(world, env(0), hold - 0.2);
    expect(iso.mode).toBe('curled');
    expect(iso.x).toBe(x);
    run(world, env(0), 0.5);
    expect(iso.mode).toBe('uncurling');
    expect(iso.curl).toBeGreaterThan(0.5); // slowly
    run(world, env(0), 2);
    expect(iso.curl).toBe(0);
  });

  it('miss a tap that lands well away from them', () => {
    const world = createFauna(2, 0, habitat, 21);
    expect(isopodAt(world, 0.2, habitat.litterTop + 4, 0.2, habitat)).toBeNull();
  });

  it('curl up and stay put in hypoxic torpor, and lie still in an anoxic coma', () => {
    const torpid = createFauna(2, 30, habitat, 4);
    const before = torpid.isopods.map((i) => i.x);
    run(torpid, env(0, 'hypoxic_torpor'), 30);
    expect(torpid.isopods.every((i) => i.curl === 1 && i.mode === 'curled')).toBe(true);
    expect(torpid.isopods.map((i) => i.x)).toEqual(before);
    expect(curlIsopod(torpid, torpid.isopods[0]!, 'hypoxic_torpor')).toBe(false);

    const dead = createFauna(2, 30, habitat, 4);
    const ys = dead.springtails.map((s) => s.y);
    run(dead, env(0, 'lethal_anoxia'), 30);
    expect(dead.isopods.map((i) => i.x)).toEqual(before);
    expect(dead.springtails.map((s) => s.y)).toEqual(ys);
    expect(scatterSpringtails(dead, 3, habitat.litterTop, 5, habitat, 'lethal_anoxia')).toBe(0);
  });

  it('turn back instead of crawling through each other', () => {
    const world = createFauna(2, 0, habitat, 8);
    for (let t = 0; t < 600; t += FRAME) {
      updateFauna(world, env(0), FRAME, FRAME);
      const [a, b] = world.isopods;
      expect(Math.abs(a!.x - b!.x)).toBeGreaterThan(ISOPOD_LENGTH_CM * 0.9);
    }
  });
});

describe('springtails', () => {
  it('wander over moss and litter', () => {
    const world = createFauna(0, 30, habitat, 12);
    const start = world.springtails.map((s) => [s.x, s.y] as const);
    run(world, env(1), 10);
    const moved = world.springtails.filter((s, i) => Math.hypot(s.x - start[i]![0], s.y - start[i]![1]) > 0.1);
    expect(moved.length).toBeGreaterThan(15);
  });

  it('hop 3–6 body lengths away from a tap, and only those nearby', () => {
    const world = createFauna(0, 30, habitat, 13);
    const surface = world.springtails.filter((s) => s.zone === 'surface');
    const target = surface[0]!;
    const hopped = scatterSpringtails(world, target.x, target.y, 0.6, habitat, 'optimal');
    expect(hopped).toBeGreaterThanOrEqual(1);
    for (const st of world.springtails) {
      if (!st.hop) continue;
      expect(Math.hypot(st.x - target.x, st.y - target.y)).toBeLessThanOrEqual(0.6);
      expect(st.hop.length / SPRINGTAIL_LENGTH_CM).toBeGreaterThanOrEqual(HOP_MIN_BODY_LENGTHS);
      expect(st.hop.length / SPRINGTAIL_LENGTH_CM).toBeLessThanOrEqual(HOP_MAX_BODY_LENGTHS);
    }
    expect(world.springtails.filter((s) => s.zone === 'soil').every((s) => s.hop === null)).toBe(true);
  });

  it('complete a hop in real time even while the clock is paused', () => {
    const world = createFauna(0, 30, habitat, 14);
    const st = world.springtails.find((s) => s.zone === 'surface')!;
    scatterSpringtails(world, st.x, st.y, 0.05, habitat, 'optimal');
    expect(st.hop).not.toBeNull();
    const landing = { x: st.hop!.x1, y: st.hop!.y1 };
    let peak = st.y;
    for (let i = 0; i < 30; i++) {
      updateFauna(world, env(1), 0, 1 / 60); // paused: zero fauna minutes
      peak = Math.max(peak, st.y);
    }
    expect(st.hop).toBeNull();
    expect(st.x).toBeCloseTo(landing.x, 9);
    expect(st.y).toBeCloseTo(landing.y, 9);
    expect(peak).toBeGreaterThan(Math.max(landing.y, world.springtails[0]!.y) - 1); // it arced
    const b = springtailBounds(st.zone, st.side, habitat);
    expect(st.x).toBeGreaterThanOrEqual(b.x0);
    expect(st.x).toBeLessThanOrEqual(b.x1);
  });

  it('jump clear of a pill bug crawling past', () => {
    const world = createFauna(1, 17, habitat, 15);
    const iso = world.isopods[0]!;
    iso.mode = 'walking';
    iso.timer = 1000;
    const st = world.springtails[0]!;
    st.x = iso.x;
    st.y = habitat.litterTop + 0.1;
    st.pause = 0;
    let jumped = false;
    for (let t = 0; t < 2 && !jumped; t += FRAME) {
      updateFauna(world, env(0), FRAME, FRAME);
      jumped = st.hop !== null;
    }
    expect(jumped).toBe(true);
  });

  it('cost almost nothing to simulate', () => {
    const world = createFauna(2, 30, habitat, 16);
    const started = performance.now();
    run(world, env(0), 600); // 36 000 frames
    const perFrameMs = (performance.now() - started) / 36_000;
    expect(perFrameMs).toBeLessThan(0.05);
  });
});
