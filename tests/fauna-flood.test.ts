/**
 * The fauna in a flood: pill bugs evacuating up the glass and drowning when
 * held under, springtails rafting on the meniscus.
 */
import { describe, expect, it } from 'vitest';
import {
  FIELD_CAPACITY_MM,
  ISOPOD_DROWNING_MINUTES,
  SUBSTRATE_DEPTH_CM,
} from '../src/simulation/constants';
import { freeWaterForTableCm } from '../src/simulation/habitat';
import {
  ISOPOD_CLEARANCE_CM,
  ISOPOD_GLASS_REACH_CM,
  ISOPOD_HEIGHT_CM,
  MENISCUS_CLEARANCE_CM,
  createFauna,
  curlIsopod,
  drownedCount,
  isopodAt,
  isopodCentre,
  scatterSpringtails,
  settleFauna,
  springtailBounds,
  updateFauna,
  type FaunaWorld,
} from '../src/render/fauna';
import { habitatFor, mossSurfaceAt, type Habitat } from '../src/render/habitat';

const FRAME = 1 / 60;

/** The habitat with free water standing at `levelCm` relative to the soil surface. */
function habitatAt(levelCm: number): Habitat {
  if (levelCm > 0) return habitatFor({ detritusGrams: 1, mossBiomassGrams: 3, soilWaterMm: 50, standingWaterMm: levelCm * 10 });
  const soilWaterMm = FIELD_CAPACITY_MM + freeWaterForTableCm(SUBSTRATE_DEPTH_CM + levelCm);
  return habitatFor({ detritusGrams: 1, mossBiomassGrams: 3, soilWaterMm, standingWaterMm: 0 });
}

function run(world: FaunaWorld, habitat: Habitat, minutes: number, light = 0, each?: () => void): void {
  for (let t = 0; t < minutes - 1e-9; t += FRAME) {
    updateFauna(world, { habitat, light, health: 'optimal' }, FRAME, FRAME);
    each?.();
  }
}

/** Flood the jar gradually, the way repeated pours do, from the baseline table up to `levelCm`. */
function riseTo(world: FaunaWorld, levelCm: number, minutesPerCm = 4): Habitat {
  let habitat = habitatAt(-5.9);
  for (let level = -5.9; level < levelCm; level = Math.min(levelCm, level + 0.1)) {
    habitat = habitatAt(level);
    run(world, habitat, minutesPerCm * 0.1);
  }
  return habitatAt(levelCm);
}

describe('pill bugs in a flood', () => {
  it('evacuate the rising water table and cling to the glass above the water line', () => {
    const world = createFauna(2, 0, habitatAt(-5.9), 3);
    const habitat = riseTo(world, 2.2);
    run(world, habitat, 15);
    for (const iso of world.isopods) {
      expect(iso.mode).not.toBe('drowned');
      expect(iso.wall).not.toBe(0);
      expect(['clinging', 'climbing']).toContain(iso.mode);
      expect(iso.y).toBeGreaterThan(habitat.waterLevel + ISOPOD_CLEARANCE_CM - 0.05);
      expect(iso.submerged).toBe(0);
    }
    expect(drownedCount(world)).toBe(0);
  });

  it('scramble up onto the moss mounds on the way to the wall', () => {
    const world = createFauna(1, 0, habitatAt(-5.9), 5);
    const iso = world.isopods[0]!;
    iso.x = 4.7; // mid-jar, as far from either wall as it can be
    const habitat = habitatAt(0.15); // water just over the soil, below the litter top
    let highest = -Infinity;
    let fledOverMoss = false;
    run(world, habitat, 12, 0, () => {
      if (iso.wall === 0 && iso.mode === 'fleeing') {
        highest = Math.max(highest, iso.y);
        if (iso.y > habitat.litterTop + 0.3 && Math.abs(iso.y - mossSurfaceAt(habitat, iso.x)) < 0.3) fledOverMoss = true;
      }
    });
    expect(highest).toBeGreaterThan(habitat.litterTop + 0.4);
    expect(fledOverMoss).toBe(true);
    expect(iso.wall).not.toBe(0);
  });

  it('climb higher as the water keeps rising, up to the limit of their grip on wet glass', () => {
    const world = createFauna(1, 0, habitatAt(-5.9), 7);
    const iso = world.isopods[0]!;
    for (const level of [1.5, 2.5, 3.0]) {
      const habitat = riseTo(world, level, 1);
      run(world, habitat, 15);
      expect(iso.wall).not.toBe(0);
      expect(iso.y).toBeCloseTo(Math.min(level + ISOPOD_CLEARANCE_CM, ISOPOD_GLASS_REACH_CM), 1);
      expect(isopodCentre(iso, habitat).y).toBeGreaterThan(habitat.waterLevel);
    }
    const tooDeep = habitatAt(3.8);
    run(world, tooDeep, 10);
    expect(iso.y).toBeLessThanOrEqual(ISOPOD_GLASS_REACH_CM); // no higher than its reach…
    expect(iso.y).toBeGreaterThan(ISOPOD_GLASS_REACH_CM - 0.03); // …which it has reached
  });

  it(`are alive after ${ISOPOD_DROWNING_MINUTES - 1} fauna minutes under water, drown at ${ISOPOD_DROWNING_MINUTES}, and never recover`, () => {
    const world = createFauna(2, 0, habitatAt(-5.9), 11);
    const deep = habitatAt(5.5); // deeper than they can climb, so they are under from the first step
    // Sixteenths of a minute add up exactly in binary, so the clock lands on whole minutes.
    const step = 1 / 16;
    const underFor = (minutes: number): void => {
      for (let i = 0; i < minutes / step; i++) updateFauna(world, { habitat: deep, light: 0, health: 'optimal' }, step, step);
    };
    underFor(ISOPOD_DROWNING_MINUTES - 1);
    for (const iso of world.isopods) {
      expect(iso.submerged).toBe(ISOPOD_DROWNING_MINUTES - 1);
      expect(iso.mode).not.toBe('drowned');
    }
    underFor(1 - step);
    expect(drownedCount(world)).toBe(0); // a sixteenth of a minute short: still alive
    underFor(step);
    expect(world.isopods.every((iso) => iso.submerged === ISOPOD_DROWNING_MINUTES)).toBe(true);
    expect(drownedCount(world)).toBe(2);
    for (const iso of world.isopods) {
      expect(iso.mode).toBe('drowned');
      expect(iso.wall).toBe(0); // it let go of the glass
      expect(curlIsopod(world, iso, 'optimal')).toBe(false);
    }
    // Drain the jar: the drowned stay drowned, on their backs on the litter.
    const dry = habitatAt(-5.9);
    run(world, dry, 60);
    for (const iso of world.isopods) {
      expect(iso.mode).toBe('drowned');
      expect(iso.y).toBeCloseTo(dry.litterTop, 9);
    }
  });

  it('reset the drowning clock whenever they get back above the water: after a syphon, or by climbing', () => {
    // A syphon: most of the limit under water, a breath, then most of it again.
    const world = createFauna(1, 0, habitatAt(-5.9), 13);
    const iso = world.isopods[0]!;
    const deep = habitatAt(5.5);
    run(world, deep, ISOPOD_DROWNING_MINUTES - 10);
    expect(iso.submerged).toBeGreaterThan(ISOPOD_DROWNING_MINUTES - 11);
    run(world, habitatAt(-3), 2); // syphoned: the water drops below it for a moment
    expect(iso.submerged).toBe(0);
    run(world, deep, ISOPOD_DROWNING_MINUTES - 10);
    expect(iso.mode).not.toBe('drowned'); // far longer than the limit under water in all, never at a stretch

    // Climbing: a flash flood catches one mid-jar; it struggles to the glass and climbs out.
    const caught = createFauna(1, 0, habitatAt(-5.9), 5);
    const bug = caught.isopods[0]!;
    bug.x = 4.7;
    let longest = 0;
    run(caught, habitatAt(2), ISOPOD_DROWNING_MINUTES + 30, 0, () => {
      longest = Math.max(longest, bug.submerged);
    });
    expect(longest).toBeGreaterThan(5); // it really was under water…
    expect(longest).toBeLessThan(ISOPOD_DROWNING_MINUTES); // …and got out in time
    expect(bug.submerged).toBe(0);
    expect(bug.wall).not.toBe(0);
    expect(bug.mode).not.toBe('drowned');
  });

  it('come back down to the litter once the water drains', () => {
    const world = createFauna(2, 0, habitatAt(-5.9), 17);
    run(world, riseTo(world, 1.5), 10);
    expect(world.isopods.every((iso) => iso.wall !== 0)).toBe(true);
    const drained = habitatAt(-3.5);
    run(world, drained, 20);
    for (const iso of world.isopods) {
      expect(iso.wall).toBe(0);
      expect(['resting', 'walking']).toContain(iso.mode);
      expect(iso.y).toBeCloseTo(drained.litterTop, 6);
    }
  });

  it('cannot be curled up while clinging to the glass, but can still be found by a tap there', () => {
    const world = createFauna(1, 0, habitatAt(-5.9), 19);
    const habitat = riseTo(world, 1.5);
    run(world, habitat, 10);
    const iso = world.isopods[0]!;
    const c = isopodCentre(iso, habitat);
    expect(isopodAt(world, c.x, c.y + 0.3, 0.2, habitat)).toBe(iso);
    expect(curlIsopod(world, iso, 'optimal')).toBe(false);
  });

  it('let go of the glass in hypoxic torpor', () => {
    const world = createFauna(1, 0, habitatAt(-5.9), 23);
    const habitat = riseTo(world, 1.2);
    run(world, habitat, 10);
    expect(world.isopods[0]!.wall).not.toBe(0);
    updateFauna(world, { habitat, light: 0, health: 'hypoxic_torpor' }, 0.5, 0.5);
    expect(world.isopods[0]!.wall).toBe(0);
    expect(world.isopods[0]!.mode).toBe('curled');
  });
});

describe('springtails in a flood', () => {
  it('raft on the water surface — never below it, never clipping through it', () => {
    const habitat = habitatAt(2);
    const world = createFauna(2, 30, habitatAt(-5.9), 29);
    settleFauna(world, habitat);
    const check = (): void => {
      for (const st of world.springtails) {
        if (st.zone === 'water' && !st.hop) expect(st.y).toBe(habitat.waterLevel);
        if (st.hop) expect(st.y).toBeGreaterThanOrEqual(habitat.waterLevel - 1e-12);
        if (st.zone === 'glass') expect(st.y).toBeGreaterThan(habitat.waterLevel);
        expect(st.zone === 'soil' || st.zone === 'surface').toBe(false);
      }
    };
    check();
    expect(world.springtails.filter((st) => st.zone === 'water')).toHaveLength(24); // all but the 6 glass dwellers
    // Tap the rafts now and then while they drift.
    let taps = 0;
    run(world, habitat, 30, 0, () => {
      check();
      if (++taps % 300 === 0) {
        const target = world.springtails.find((st) => st.zone === 'water' && !st.hop)!;
        scatterSpringtails(world, target.x, target.y, 0.5, habitat, 'optimal');
      }
    });
  });

  it('spring off the surface film when tapped and land back on it, rippling the water', () => {
    const habitat = habitatAt(2);
    const world = createFauna(0, 30, habitatAt(-5.9), 31);
    settleFauna(world, habitat);
    const st = world.springtails.find((s) => s.zone === 'water')!;
    expect(scatterSpringtails(world, st.x, st.y, 0.05, habitat, 'optimal')).toBeGreaterThanOrEqual(1);
    expect(st.hop).not.toBeNull();
    expect(world.ripples.length).toBeGreaterThan(0);
    let peak = st.y;
    for (let i = 0; i < 30; i++) {
      updateFauna(world, { habitat, light: 1, health: 'optimal' }, 0, 1 / 60); // paused
      peak = Math.max(peak, st.y);
    }
    expect(st.hop).toBeNull();
    expect(peak).toBeGreaterThan(habitat.waterLevel + 0.05); // it really jumped
    expect(st.zone).toBe('water');
    expect(st.y).toBe(habitat.waterLevel);
    const b = springtailBounds('water', st.side, habitat);
    expect(st.x).toBeGreaterThanOrEqual(b.x0);
    expect(st.x).toBeLessThanOrEqual(b.x1);
  });

  it('gather into rafts along the water line, clear of the glass', () => {
    const habitat = habitatAt(2);
    const world = createFauna(0, 30, habitatAt(-5.9), 37);
    settleFauna(world, habitat);
    const rafts = (): number => {
      const xs = world.springtails.filter((s) => s.zone === 'water').map((s) => s.x).sort((a, b) => a - b);
      let count = 1;
      for (let i = 1; i < xs.length; i++) if (xs[i]! - xs[i - 1]! > 0.4) count++;
      return count;
    };
    const spread = (): number => {
      const xs = world.springtails.filter((s) => s.zone === 'water').map((s) => s.x);
      let sum = 0;
      for (const x of xs) sum += Math.min(...xs.filter((y) => y !== x).map((y) => Math.abs(y - x)), 10);
      return sum / xs.length;
    };
    const before = { rafts: rafts(), spread: spread() };
    run(world, habitat, 25, 1);
    expect(rafts()).toBeLessThan(before.rafts);
    expect(rafts()).toBeLessThanOrEqual(4);
    expect(spread()).toBeLessThan(before.spread);
    const floaters = world.springtails.filter((s) => s.zone === 'water');
    for (const st of floaters) {
      expect(st.x).toBeGreaterThanOrEqual(MENISCUS_CLEARANCE_CM);
      expect(st.x).toBeLessThanOrEqual(habitat.width - MENISCUS_CLEARANCE_CM);
    }
    // The upturned meniscus keeps the rafts off the glass, not merely pinned at its edge.
    const clear = floaters.filter((st) => st.x > 0.6 && st.x < habitat.width - 0.6);
    expect(clear.length / floaters.length).toBeGreaterThan(0.8);
  });

  it('climb out of drowned soil pores, and go back down once they drain', () => {
    const world = createFauna(0, 30, habitatAt(-5.9), 41);
    const soilDwellers = world.springtails.filter((s) => s.home === 'soil');
    expect(soilDwellers.every((s) => s.zone === 'soil')).toBe(true);
    // The table climbs into the soil: the dwellers are pushed up ahead of it.
    const rising = habitatAt(-1.0);
    run(world, rising, 2);
    for (const st of soilDwellers) {
      expect(st.zone).toBe('soil');
      expect(st.y).toBeGreaterThanOrEqual(rising.waterLevel + 0.1 - 1e-9);
    }
    // Waterlogged to the surface: out they come, onto the litter.
    run(world, habitatAt(-0.2), 2);
    expect(soilDwellers.every((s) => s.zone === 'surface')).toBe(true);
    // Standing water: they float.
    run(world, habitatAt(1), 2);
    expect(soilDwellers.every((s) => s.zone === 'water' || s.hop !== null)).toBe(true);
    // Drained: stranded on the litter, then back into the soil.
    run(world, habitatAt(-3), 5);
    expect(soilDwellers.every((s) => s.zone === 'soil' || s.hop !== null)).toBe(true);
  });

  it('keep the glass dwellers ahead of the rising water', () => {
    const world = createFauna(0, 30, habitatAt(-5.9), 43);
    const habitat = habitatAt(3);
    run(world, habitat, 5);
    for (const st of world.springtails.filter((s) => s.home === 'glass' && !s.hop)) {
      expect(st.zone).toBe('glass');
      expect(st.y).toBeGreaterThanOrEqual(habitat.waterLevel + 0.25 - 1e-9);
    }
  });

  it('cost almost nothing to simulate, even rafting', () => {
    const habitat = habitatAt(2);
    const world = createFauna(2, 30, habitatAt(-5.9), 47);
    settleFauna(world, habitat);
    const started = performance.now();
    run(world, habitat, 300); // 18 000 frames
    const perFrameMs = (performance.now() - started) / 18_000;
    expect(perFrameMs).toBeLessThan(0.05);
    // Ripples never pile up.
    expect(world.ripples.length).toBeLessThanOrEqual(24);
    expect(ISOPOD_HEIGHT_CM).toBeGreaterThan(0);
  });
});
