/**
 * Saving and loading a jar changes nothing: the pools, the ledger, every
 * animal and the fauna's random generator come back bit for bit, and a loaded
 * jar then runs exactly as the original would have.
 */
import { describe, expect, it } from 'vitest';
import { ISOPOD_DROWNING_MINUTES } from '../src/simulation/constants';
import { nextHealthStatus, type TerrariumState } from '../src/simulation/engine';
import { curlIsopod, scatterSpringtails } from '../src/render/fauna';
import { habitatFor } from '../src/render/habitat';
import { jarValidator, restoreLiveJar, type SavedJar } from '../src/save/jarFile';
import { fingerprint, frame, freshJar, play, pour, running, saveText, syphon, toggleSeal, type Running } from './save-harness';

function load(text: string): SavedJar {
  const result = jarValidator.read(text, 'file');
  if (!result.ok) throw new Error(`the save did not load: ${result.detail}`);
  return result.saved;
}

/** Save the jar and load it back as a second, independent running jar. */
function roundTrip(jar: Running): Running {
  return running(restoreLiveJar(load(saveText(jar)).jar));
}

function expectIdentical(a: Running, b: Running): void {
  for (const key of Object.keys(a.state) as Array<keyof TerrariumState>) {
    expect(Object.is(a.state[key], b.state[key]), `state.${key}: ${String(a.state[key])} vs ${String(b.state[key])}`).toBe(true);
  }
  expect(Object.keys(b.state).sort()).toEqual(Object.keys(a.state).sort());
  expect(b.placement).toBe(a.placement);
  expect(b.sealed).toBe(a.sealed);
  expect(b.reference).toEqual(a.reference);
  expect(b.boundary).toEqual(a.boundary);
  expect(b.pouredMl).toBe(a.pouredMl);
  expect(b.syphonedMl).toBe(a.syphonedMl);
  expect(b.world.isopods).toEqual(a.world.isopods);
  expect(b.world.springtails).toEqual(a.world.springtails);
  expect(b.world.minutes).toBe(a.world.minutes);
  expect(b.world.rng).toEqual(a.world.rng);
  expect(fingerprint(b)).toBe(fingerprint(a));
}

/** Run the original and the loaded copy through the same frames and disturbances; they must never part. */
function expectSameFuture(a: Running, b: Running, frames = 240): void {
  const script = (jar: Running, i: number): void => {
    if (i === 40) pour(jar, 50);
    if (i === 80) syphon(jar, 50);
    if (i === 120) toggleSeal(jar);
    if (i === 150) {
      const habitat = habitatFor(jar.state);
      scatterSpringtails(jar.world, 4.75, habitat.litterTop + 0.3, 3, habitat, jar.state.healthStatus);
      const iso = jar.world.isopods[0];
      if (iso) curlIsopod(jar.world, iso, jar.state.healthStatus);
    }
    if (i === 200) toggleSeal(jar);
    // Mixed frame sizes: a paused frame, slow and fast speeds, fauna at their cap.
    const simMinutes = i % 7 === 0 ? 0 : i % 3 === 0 ? 720 : 1;
    frame(jar, simMinutes, simMinutes === 0 ? 0 : Math.min(simMinutes, 1) / 60, 1 / 60);
  };
  for (let i = 0; i < frames; i++) {
    script(a, i);
    script(b, i);
    if (i % 40 === 39) expect(fingerprint(b), `frame ${i}`).toBe(fingerprint(a));
  }
  expectIdentical(a, b);
}

/** Flood the jar as deep as pours go. */
function floodToTheTop(jar: Running): void {
  while (pour(jar, 50) > 0) {
    /* keep pouring */
  }
}

describe('round trip', () => {
  it('brings a fresh jar back bit for bit', () => {
    const jar = freshJar();
    expectIdentical(jar, roundTrip(jar));
  });

  it('brings a sealed jar a month on back bit for bit, and it runs on identically', () => {
    const jar = freshJar();
    play(jar, 1800, 24, 1 / 60);
    const copy = roundTrip(jar);
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy);
  });

  it('keeps the random generator exactly where it was', () => {
    const jar = freshJar();
    play(jar, 600, 1, 1 / 60);
    const copy = roundTrip(jar);
    expect(copy.world.rng).toEqual(jar.world.rng);
    const draws = (j: Running): number[] => Array.from({ length: 50 }, () => j.world.random());
    expect(draws(copy)).toEqual(draws(jar));
  });

  it('brings a desert jar back bit for bit, its stored acid and its woodlouse included, and it runs on identically', () => {
    const jar = freshJar({ jarType: 'desert' });
    expect(jar.sealed).toBe(false);
    expect(jar.placement).toBe('bright');
    // Two and a half days in hourly frames, the woodlouse living a fauna minute each.
    play(jar, 60, 60, 1);
    expect(jar.state.jarType).toBe('desert');
    expect(jar.state.storedAcidUmol).toBeGreaterThan(0);
    expect(jar.boundary.camUptake).toBeGreaterThan(0);
    expect(jar.boundary.ventO2).not.toBe(0);
    const copy = roundTrip(jar);
    expect(copy.state.jarType).toBe('desert');
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy);
  });

  it('brings an unsealed jar back, its boundary ledger included', () => {
    const jar = freshJar();
    toggleSeal(jar);
    play(jar, 600, 24, 1 / 60);
    expect(jar.sealed).toBe(false);
    expect(jar.boundary.ventO2).not.toBe(0);
    const copy = roundTrip(jar);
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy);
  });

  it('brings a flooded jar back, with pill bugs on the glass and springtails rafting', () => {
    const jar = freshJar();
    for (let i = 0; i < 7; i++) pour(jar, 50);
    play(jar, 240, 1, 0.25);
    expect(jar.state.standingWaterMm).toBeGreaterThan(0);
    expect(jar.world.isopods.some((iso) => iso.wall !== 0)).toBe(true);
    expect(jar.world.springtails.some((st) => st.zone === 'water')).toBe(true);
    const copy = roundTrip(jar);
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy);
  });

  it('brings a jar back in the middle of a drowning, the drowning clock still running', () => {
    const jar = freshJar();
    floodToTheTop(jar);
    play(jar, 240, 0.25, 0.25); // an hour of fauna time under 6 cm of water
    const struggling = jar.world.isopods.filter((iso) => iso.mode !== 'drowned' && iso.submerged > 0);
    expect(struggling.length).toBeGreaterThan(0);
    expect(struggling.every((iso) => iso.submerged < ISOPOD_DROWNING_MINUTES)).toBe(true);
    const copy = roundTrip(jar);
    expectIdentical(jar, copy);
    // Both drown at the same moment.
    for (let i = 0; i < 400 && jar.state.isopodCount > 0; i++) {
      frame(jar, 0.25, 0.25);
      frame(copy, 0.25, 0.25);
      expect(copy.state.isopodCount).toBe(jar.state.isopodCount);
    }
    expect(jar.state.isopodCount).toBe(0);
    expectIdentical(jar, copy);
  });

  it('brings a jar back after its pill bugs drowned: still drowned, still not breathing', () => {
    const jar = freshJar();
    floodToTheTop(jar);
    play(jar, 560, 0.25, 0.25);
    expect(jar.world.isopods.every((iso) => iso.mode === 'drowned')).toBe(true);
    expect(jar.state.isopodCount).toBe(0);
    const copy = roundTrip(jar);
    expect(copy.state.isopodCount).toBe(0);
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy);
  });

  it('brings back springtails in mid-hop', () => {
    const jar = freshJar();
    play(jar, 60, 1, 1 / 60);
    const habitat = habitatFor(jar.state);
    expect(scatterSpringtails(jar.world, 3, habitat.litterTop + 0.2, 4, habitat, jar.state.healthStatus)).toBeGreaterThan(0);
    frame(jar, 0, 0, 0.05);
    expect(jar.world.springtails.some((st) => st.hop !== null)).toBe(true);
    const copy = roundTrip(jar);
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy, 60);
  });

  it('brings back a jar in an anoxic coma, kept dark for months', () => {
    const jar = freshJar();
    jar.placement = 'dark';
    play(jar, 240, 1440, 1 / 60);
    expect(jar.state.healthStatus).toBe('lethal_anoxia');
    const copy = roundTrip(jar);
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy);
  });

  it('continues exactly from a save taken between a syphon and the next step', () => {
    // Room air drawn in by a syphon lifts O₂ out of the coma band, but the engine
    // only re-evaluates health at its next step. The save keeps that memory.
    const jar = freshJar({ o2Ppm: 15_000, standingWaterMm: 60 });
    expect(jar.state.healthStatus).toBe('lethal_anoxia');
    syphon(jar, 400);
    expect(jar.state.o2Ppm).toBeGreaterThan(30_000);
    expect(nextHealthStatus(jar.state.healthStatus, jar.state.o2Ppm)).toBe('hypoxic_torpor');
    const copy = roundTrip(jar);
    expect(copy.state.healthStatus).toBe('lethal_anoxia');
    expectIdentical(jar, copy);
    expectSameFuture(jar, copy, 30);
  });

  it('re-derives health from O₂ and the hysteresis memory, agreeing with the engine for every stepped state', () => {
    for (const placement of ['dark', 'dim', 'window', 'bright'] as const) {
      const jar = freshJar();
      jar.placement = placement;
      for (let day = 0; day < 240; day += 10) {
        play(jar, 10, 1440, 0);
        const saved = load(saveText(jar));
        expect(saved.jar.state.healthStatus).toBe(jar.state.healthStatus);
        expect(nextHealthStatus(saved.jar.state.healthStatus, saved.jar.state.o2Ppm)).toBe(saved.jar.state.healthStatus);
        expect(saved.jar.state.dayNightPhase).toBe(jar.state.dayNightPhase);
        expect(saved.jar.state.isopodCount).toBe(jar.state.isopodCount);
      }
    }
  }, 15_000); // 240 simulated days in each of four placements: can pass the default 5 s on a busy machine

  it('writes the save the user described: header, engine state, ledger and every animal', () => {
    const jar = freshJar();
    pour(jar, 50);
    const doc = JSON.parse(saveText(jar, 'Kitchen jar')) as Record<string, any>;
    expect(Object.keys(doc)).toEqual(['format', 'schemaVersion', 'appVersion', 'createdAt', 'name', 'jarType', 'state']);
    expect(doc.format).toBe('latimers-jar');
    expect(doc.schemaVersion).toBe(2);
    expect(doc.jarType).toBe('classic');
    expect(doc.createdAt).toBe('2026-12-06T10:42:00.000Z');
    expect(doc.name).toBe('Kitchen jar');
    expect(Object.keys(doc.state)).toEqual(['simTimeMinutes', 'placement', 'seal', 'pools', 'water', 'headspaceMl', 'healthMemory', 'ledger', 'fauna']);
    expect(Object.keys(doc.state.pools)).toHaveLength(7);
    expect(doc.state.fauna.isopods).toHaveLength(2);
    expect(doc.state.fauna.springtails).toHaveLength(30);
    expect(typeof doc.state.fauna.rngState).toBe('number');
    // Readings that are worked out again are not stored as truth.
    expect(doc.state).not.toHaveProperty('dayNightPhase');
    expect(doc.state).not.toHaveProperty('isopodCount');
    expect(doc.state.pools).not.toHaveProperty('healthStatus');
    expect(saveText(jar).length).toBeLessThan(20_000);
  });
});
