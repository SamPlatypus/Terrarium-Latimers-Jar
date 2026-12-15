/**
 * The desert jar: its mass budget (sealed, open, and through pours and
 * syphons), the succulent's CAM cycle and its store of water, the too-humid
 * status, and the woodlouse's day in its burrow.
 */
import { describe, expect, it } from 'vitest';
import { LIGHT_LEVELS, PPM_PER_UMOL, ROOM_AIR_RELATIVE_HUMIDITY, WILTING_POINT_MM, type LightLevelName } from '../src/simulation/constants';
import { CLASSIC_JAR, DESERT_JAR, isTooHumid, type JarTypeId, type SucculentPlant } from '../src/simulation/jarTypes';
import {
  accumulateFluxes,
  boundaryLedger,
  createInitialState,
  environmentAt,
  ledgerDrift,
  massLedger,
  mossTurgor,
  step,
  stepDetailed,
  succulentHydration,
  succulentVigor,
  validateState,
  zeroFluxes,
  type SimulationParams,
  type StepFluxes,
  type TerrariumState,
} from '../src/simulation/engine';
import { habitatFor } from '../src/render/habitat';
import { WOODLOUSE_JUMP_MAX_PACE, inBurrow, updateFauna, type IsopodMode } from '../src/render/fauna';
import { jarValidator, restoreLiveJar } from '../src/save/jarFile';
import { expectConserved, independentTotals, type IndependentTotals } from './helpers';
import { fingerprint, frame, freshJar, play, pour, running, saveText, syphon, toggleSeal, type Running } from './save-harness';

const HOUR = 60;
const DAY = 1440;
const PLANT = DESERT_JAR.plant as SucculentPlant;
const desert = (overrides: Partial<TerrariumState> = {}): TerrariumState => createInitialState({ jarType: 'desert', ...overrides });
const sealedIn = (light: LightLevelName): SimulationParams => ({ lightLevel: LIGHT_LEVELS[light], sealed: true });
const openIn = (light: LightLevelName): SimulationParams => ({ lightLevel: LIGHT_LEVELS[light], sealed: false });

/** Independent totals shifted by what crossed the neck: gases, and water poured in or syphoned out. */
function plusBoundary(before: IndependentTotals, f: StepFluxes): IndependentTotals {
  const water = f.ventWater + f.addedWater;
  return {
    carbonUmol: before.carbonUmol + f.ventCo2,
    hydrogenUmol: before.hydrogenUmol + 2 * water,
    oxygenUmol: before.oxygenUmol + 2 * f.ventCo2 + 2 * f.ventO2 + water,
    co2PlusO2Ppm: before.co2PlusO2Ppm + (f.ventCo2 + f.ventO2) * PPM_PER_UMOL,
    massMg: before.massMg + (f.ventCo2 * 44.009 + f.ventO2 * 31.998 + water * 18.015) / 1000,
  };
}

function expectLedgerClosed(reference: TerrariumState, now: TerrariumState, boundary: StepFluxes, tolerance: number): void {
  for (const [key, value] of Object.entries(ledgerDrift(massLedger(reference), massLedger(now), boundaryLedger(boundary)))) {
    expect(Math.abs(value), key).toBeLessThan(tolerance);
  }
}

describe('the desert jar’s mass budget', () => {
  it('starts as its type says: open, bright, on damp sand, with a succulent and its acid store and no moss', () => {
    const s = desert();
    expect(s.jarType).toBe('desert');
    expect(DESERT_JAR.start.sealed).toBe(false);
    expect(DESERT_JAR.start.light).toBe('bright');
    expect(s.soilWaterMm).toBe(DESERT_JAR.start.soilWaterMm);
    expect(s.mossBiomassGrams).toBe(0);
    expect(s.succulentDryGrams).toBe(PLANT.baselineDryG);
    expect(s.storedAcidUmol).toBeGreaterThan(0);
    expect(s.isopodCount).toBe(1);
    expect(s.springtailCount).toBe(0);
    expect(validateState(s)).toEqual([]);
    // The ledger and the independent derivation agree on the succulent's pools.
    const ledger = massLedger(s);
    const independent = independentTotals(s);
    expect(ledger.carbonUmol / independent.carbonUmol).toBeCloseTo(1, 12);
    expect(ledger.hydrogenUmol / independent.hydrogenUmol).toBeCloseTo(1, 12);
    expect(ledger.oxygenUmol / independent.oxygenUmol).toBeCloseTo(1, 12);
    expect(ledger.reactiveMassMg / independent.massMg).toBeCloseTo(1, 12);
  });

  for (const sealed of [true, false]) {
    it(`conserves mass over a simulated year ${sealed ? 'sealed' : 'open to the room'}, the stored acid included`, () => {
      const params: SimulationParams = { lightLevel: LIGHT_LEVELS.bright, sealed };
      const s0 = desert();
      const total = zeroFluxes();
      let s = s0;
      for (let d = 0; d < 365; d++) {
        const r = stepDetailed(s, DAY, params);
        s = r.state;
        accumulateFluxes(total, r.fluxes);
        expect(validateState(s)).toEqual([]);
      }
      // The acid store was in play all year: tens of millimoles of CO₂ went through it.
      expect(total.camUptake).toBeGreaterThan(10_000);
      expect(total.acidFixation).toBeGreaterThan(10_000);
      expect(s.storedAcidUmol).toBeGreaterThan(0);
      if (sealed) {
        expect(total.ventCo2 + total.ventO2 + total.ventWater).toBe(0);
        expectConserved(independentTotals(s0), independentTotals(s), 1e-11);
      } else {
        expect(total.ventWater).toBeLessThan(0); // it dried out through the neck…
        expectConserved(plusBoundary(independentTotals(s0), total), independentTotals(s), 1e-11); // …and every molecule is booked
      }
      expectLedgerClosed(s0, s, total, 1e-11);
    });
  }

  it('keeps carbon and oxygen whole at every step, with the stored acid as a reservoir: Δ(CO₂ + acid) ≡ −ΔO₂', () => {
    const s0 = desert();
    const reference = massLedger(s0);
    const umolPerPpm = 1 / PPM_PER_UMOL;
    let s = s0;
    let airOnlyLargest = 0;
    for (let i = 0; i < 2 * DAY; i++) {
      const next = step(s, 1, sealedIn('bright'));
      const dCo2 = (next.co2Ppm - s.co2Ppm) * umolPerPpm;
      const dO2 = (next.o2Ppm - s.o2Ppm) * umolPerPpm;
      const dAcid = next.storedAcidUmol - s.storedAcidUmol;
      expect(Math.abs(dCo2 + dAcid + dO2)).toBeLessThan(1e-9);
      airOnlyLargest = Math.max(airOnlyLargest, Math.abs(dCo2 + dO2));
      for (const [key, value] of Object.entries(ledgerDrift(reference, massLedger(next)))) {
        expect(Math.abs(value), `${key} at minute ${i + 1}`).toBeLessThan(1e-12);
      }
      s = next;
    }
    // The air alone is not one for one: at night CO₂ goes into acid and no O₂ comes back.
    expect(airOnlyLargest).toBeGreaterThan(0.01);
  });

  it('conserves mass through pours, a flood, the cork going in and out, and syphoning', () => {
    const jar = freshJar({ jarType: 'desert' });
    const start = jar.state;
    const before = independentTotals(start);
    play(jar, 36, 10, 1); // six hours, open, in bright light
    let poured = 0;
    for (let i = 0; i < 20 && jar.state.standingWaterMm <= 0; i++) poured += pour(jar, 50); // flood the sand
    expect(poured).toBeGreaterThan(0);
    pour(jar, 50);
    expect(jar.state.standingWaterMm).toBeGreaterThan(0);
    play(jar, 72, 10, 1); // twelve hours flooded and open
    toggleSeal(jar);
    play(jar, 72, 10, 1); // twelve hours flooded and sealed
    toggleSeal(jar);
    let syphoned = 0;
    for (let i = 0, moved = syphon(jar, 50); i < 40 && moved !== 0; i++, moved = syphon(jar, 50)) syphoned -= moved;
    expect(syphoned).toBeGreaterThan(0);
    expect(jar.state.standingWaterMm).toBe(0);
    expect(jar.state.soilWaterMm).toBeCloseTo(DESERT_JAR.fieldCapacityMm, 9); // drained to field capacity
    play(jar, 36, 10, 1);
    expect(validateState(jar.state)).toEqual([]);
    expectLedgerClosed(start, jar.state, jar.boundary, 1e-11);
    // Independently: the headspace changed size, so compare atoms and mass, not ppm.
    const expected = plusBoundary(before, jar.boundary);
    const after = independentTotals(jar.state);
    for (const key of ['carbonUmol', 'hydrogenUmol', 'oxygenUmol', 'massMg'] as const) {
      expect(Math.abs(after[key] - expected[key]) / Math.abs(expected[key]), key).toBeLessThan(1e-11);
    }
  });

  it('drains fast: it holds far less water against gravity than the moss jar’s peat, and less than the moss needs', () => {
    expect(DESERT_JAR.fieldCapacityMm).toBeLessThan(CLASSIC_JAR.fieldCapacityMm / 3);
    expect(DESERT_JAR.saturationMm).toBeLessThan(CLASSIC_JAR.saturationMm);
    // Even at field capacity, a carpet moss on this sand would be wilted.
    expect(DESERT_JAR.fieldCapacityMm).toBeLessThan(WILTING_POINT_MM);
    expect(mossTurgor(DESERT_JAR.fieldCapacityMm)).toBe(0);
  });
});

/** CO₂ at each dusk and dawn of three days, from 18:00 on day 1 (the jar starts at 07:00). */
function dusksAndDawns(jarType: JarTypeId, params: SimulationParams): { nights: number[]; days: number[]; airNights: number[]; airDays: number[] } {
  let s = step(createInitialState({ jarType }), 11 * HOUR, params);
  const nights: number[] = [];
  const days: number[] = [];
  const airNights: number[] = [];
  const airDays: number[] = [];
  for (let d = 0; d < 3; d++) {
    const dusk = s;
    s = step(s, 12 * HOUR, params);
    nights.push(s.co2Ppm - dusk.co2Ppm);
    airNights.push(s.co2Ppm + s.o2Ppm - (dusk.co2Ppm + dusk.o2Ppm));
    const dawn = s;
    s = step(s, 12 * HOUR, params);
    days.push(s.co2Ppm - dawn.co2Ppm);
    airDays.push(s.co2Ppm + s.o2Ppm - (dusk.co2Ppm + dusk.o2Ppm));
  }
  return { nights, days, airNights, airDays };
}

describe('the succulent’s CAM cycle', () => {
  for (const light of ['dim', 'window', 'bright'] as const) {
    it(`in a sealed jar in ${light} light, CO₂ falls every night and rises by day, the opposite of the moss jar (three days)`, () => {
      const succulent = dusksAndDawns('desert', sealedIn(light));
      const moss = dusksAndDawns('classic', sealedIn(light));
      for (let d = 0; d < 3; d++) {
        expect(succulent.nights[d]!, `night ${d + 1}`).toBeLessThan(-200);
        expect(succulent.days[d]!, `day ${d + 2}`).toBeGreaterThan(200);
        expect(moss.nights[d]!, `moss, night ${d + 1}`).toBeGreaterThan(200);
        expect(moss.days[d]!, `moss, day ${d + 2}`).toBeLessThan(-200);
      }
    });
  }

  it('trades CO₂ for O₂ one for one over a whole day, but not hour by hour', () => {
    const succulent = dusksAndDawns('desert', sealedIn('bright'));
    const moss = dusksAndDawns('classic', sealedIn('bright'));
    for (let d = 1; d < 3; d++) {
      // Overnight the air loses CO₂ into the acid without gaining O₂…
      expect(succulent.airNights[d]!).toBeLessThan(-100);
      // …and by the next dusk the acid is spent and the air is square again.
      expect(Math.abs(succulent.airDays[d]!)).toBeLessThan(5);
      // The moss jar is square at every moment.
      expect(Math.abs(moss.airNights[d]!)).toBeLessThan(1e-6);
      expect(Math.abs(moss.airDays[d]!)).toBeLessThan(1e-6);
    }
  });

  it('swings sealed CO₂ between about 27 ppm before dawn and about 330 ppm before dusk', () => {
    let s = step(desert(), 2 * DAY, sealedIn('bright')); // 07:00 on day 3
    let low = Infinity;
    let high = -Infinity;
    let lowHour = 0;
    let highHour = 0;
    for (let m = 0; m < DAY; m += 10) {
      s = step(s, 10, sealedIn('bright'));
      const hour = (s.simTimeMinutes / HOUR) % 24;
      if (s.co2Ppm < low) [low, lowHour] = [s.co2Ppm, hour];
      if (s.co2Ppm > high) [high, highHour] = [s.co2Ppm, hour];
    }
    expect(low).toBeGreaterThan(20);
    expect(low).toBeLessThan(35);
    expect(lowHour).toBeGreaterThan(2);
    expect(lowHour).toBeLessThan(6); // the small hours: uptake has met the compensation point
    expect(high).toBeGreaterThan(300);
    expect(high).toBeLessThan(360);
    expect(highHour).toBeGreaterThan(17);
    expect(highHour).toBeLessThan(18.5); // just before the night uptake starts
  });

  it('draws slowly on its stored water: in an open jar it keeps up its CAM cycle for months after the sand is too dry for its roots', () => {
    let s = desert();
    const params = openIn('bright');
    let rootsDryOn = 0;
    let day = 0;
    while (rootsDryOn === 0 && day < 400) {
      s = step(s, DAY, params);
      day++;
      if (s.soilWaterMm < PLANT.rootDryMm) rootsDryOn = day;
    }
    expect(rootsDryOn).toBeGreaterThan(150); // the sand takes months to dry out under its crust…
    expect(rootsDryOn).toBeLessThan(300);
    const hydrationThen = succulentHydration(s, PLANT);
    let r = stepDetailed(step(s, 29 * DAY, params), DAY, params);
    const hydrationNow = succulentHydration(r.state, PLANT);
    // …and a month on, the rosette is still working its CAM cycle on the water in its leaves,
    expect(succulentVigor(hydrationNow, PLANT)).toBeGreaterThan(0.5);
    expect(r.fluxes.camUptake).toBeGreaterThan(50);
    expect(r.fluxes.acidFixation).toBeGreaterThan(50);
    // losing well under one per cent of its store a day.
    expect((hydrationThen - hydrationNow) / 30).toBeLessThan(0.01);
    expect(hydrationNow).toBeLessThan(hydrationThen);
    // Its store lasts more than a hundred days beyond the roots, before it falls to the point where the plant stops.
    day += 30;
    while (succulentHydration(r.state, PLANT) > PLANT.hydrationEmptyFraction && day < 1000) {
      r = stepDetailed(r.state, DAY, params);
      day++;
    }
    expect(day - rootsDryOn).toBeGreaterThan(100);
    expect(day).toBeLessThan(1000);
  });
});

describe('the too-humid status', () => {
  it('stays clear in the open jar, and shows within a few hours once the cork goes in', () => {
    let s = desert();
    let highest = 0;
    for (let m = 0; m < 3 * DAY; m += 10) {
      s = step(s, 10, openIn('bright'));
      highest = Math.max(highest, s.relativeHumidity);
    }
    expect(isTooHumid(DESERT_JAR, highest)).toBe(false);
    let minutes = 0;
    while (!isTooHumid(DESERT_JAR, s.relativeHumidity) && minutes < 6 * HOUR) {
      s = step(s, 10, sealedIn('bright'));
      minutes += 10;
    }
    expect(minutes).toBeLessThanOrEqual(4 * HOUR); // the crust lets vapour up only slowly
    for (let m = 0; m < DAY; m += 10) {
      s = step(s, 10, sealedIn('bright'));
      expect(isTooHumid(DESERT_JAR, s.relativeHumidity)).toBe(true);
    }
  });

  it('keeps the open jar near room air by a window: each day’s mean within 15 points of the room’s humidity, and never too humid', () => {
    let s = desert();
    const params = openIn('window');
    for (let day = 1; day <= 5; day++) {
      let sum = 0;
      let peak = 0;
      for (let m = 0; m < DAY; m++) {
        s = step(s, 1, params);
        sum += s.relativeHumidity;
        peak = Math.max(peak, s.relativeHumidity);
      }
      const mean = sum / DAY;
      expect(mean, `day ${day} mean`).toBeLessThanOrEqual(ROOM_AIR_RELATIVE_HUMIDITY + 15);
      expect(mean, `day ${day} mean`).toBeGreaterThan(ROOM_AIR_RELATIVE_HUMIDITY); // damp sand still adds a little
      expect(isTooHumid(DESERT_JAR, peak), `day ${day} peak ${peak}`).toBe(false);
    }
  });

  it('never shows in the moss jar, however humid', () => {
    expect(isTooHumid(CLASSIC_JAR, 100)).toBe(false);
  });
});

/** Shares of the day spent in the burrow and of the night spent out, over five days in the open jar. */
function woodlouseShares(light: LightLevelName, simMinutesPerFrame: number, faunaMinutesPerFrame: number, overrides: Partial<TerrariumState> = {}): { daySheltering: number; nightOut: number } {
  const jar: Running = freshJar({ jarType: 'desert', ...overrides });
  jar.placement = light;
  let dayIn = 0;
  let dayAll = 0;
  let nightOut = 0;
  let nightAll = 0;
  const frames = Math.round((5 * DAY) / simMinutesPerFrame);
  for (let i = 0; i < frames; i++) {
    frame(jar, simMinutesPerFrame, faunaMinutesPerFrame);
    const iso = jar.world.isopods[0]!;
    if (environmentAt(jar.state.simTimeMinutes).daylight > 0) {
      dayAll++;
      if (inBurrow(iso)) dayIn++;
    } else {
      nightAll++;
      if (!inBurrow(iso)) nightOut++;
    }
  }
  return { daySheltering: dayIn / dayAll, nightOut: nightOut / nightAll };
}

/** Every change of mode the woodlouse makes, frame by frame ("sheltering→emerging"), over this many frames. */
function woodlouseMoves(jar: Running, frames: number, simMinutesPerFrame: number, faunaMinutesPerFrame: number): Set<string> {
  const moves = new Set<string>();
  let last: IsopodMode = jar.world.isopods[0]!.mode;
  for (let i = 0; i < frames; i++) {
    frame(jar, simMinutesPerFrame, faunaMinutesPerFrame);
    const mode = jar.world.isopods[0]!.mode;
    if (mode !== last) moves.add(`${last}→${mode}`);
    last = mode;
  }
  return moves;
}

describe('the woodlouse', () => {
  // The fauna live on the simulation clock, capped at one minute per second
  // (main.ts): at 10 min/s they see a tenth of each simulated minute, at the
  // default 1 h/s a sixtieth, at 1 d/s a 1440th. Whether the woodlouse shelters
  // follows the jar's own clock, and where it cannot walk there in time it
  // jumps (fauna.ts, keepPace). From 1 h/s, frames are as the app runs them at
  // 60 frames a second.
  const PACES = [
    ['real time', 1, 1],
    ['10 min/s', 1, 0.1],
    ['1 h/s (the default)', 1, 1 / 60],
    ['1 d/s', 24, 1 / 60],
  ] as const;
  // On a damp surface by a window, at real time: 87.0 % of daylight in its burrow
  // (it comes out in the dusk and goes home in the dawn light), and all night out.
  const REAL_TIME = { daySheltering: 0.87, nightOut: 1 };

  it('at real time, by a window, spends 87 % of daylight in its burrow and the whole night out', () => {
    const { daySheltering, nightOut } = woodlouseShares('window', 1, 1);
    expect(daySheltering).toBeCloseTo(REAL_TIME.daySheltering, 2);
    expect(nightOut).toBe(REAL_TIME.nightOut);
  });

  for (const [pace, sim, fauna] of PACES) {
    it(`keeps within 10 points of real time at ${pace}, by a window on a damp surface`, () => {
      const { daySheltering, nightOut } = woodlouseShares('window', sim, fauna);
      expect(Math.abs(daySheltering - REAL_TIME.daySheltering), `daylight in its burrow ${daySheltering}`).toBeLessThanOrEqual(0.1);
      expect(Math.abs(nightOut - REAL_TIME.nightOut), `night out ${nightOut}`).toBeLessThanOrEqual(0.1);
    });
    for (const light of ['dim', 'bright'] as const) {
      it(`spends most of the day in its burrow and most of the night out, at ${pace} in ${light} light`, () => {
        const { daySheltering, nightOut } = woodlouseShares(light, sim, fauna);
        expect(daySheltering).toBeGreaterThan(0.6);
        expect(nightOut).toBeGreaterThan(0.9);
      });
    }
    it(`stays in its burrow, night and day, while the surface is dry, at ${pace}`, () => {
      const { daySheltering, nightOut } = woodlouseShares('bright', sim, fauna, { soilWaterMm: 0.6 });
      expect(habitatFor(desert({ soilWaterMm: 0.6 })).surfaceDry).toBe(true);
      expect(daySheltering).toBe(1);
      expect(nightOut).toBe(0);
    });
  }

  it('faster than a day a second, stays in its burrow while day and night flash past', () => {
    expect(WOODLOUSE_JUMP_MAX_PACE).toBe(2 * DAY);
    for (const sim of [7 * 24, 30 * 24]) {
      // 1 wk/s and 1 mo/s: 168 and 720 jar minutes a frame.
      const { daySheltering, nightOut } = woodlouseShares('window', sim, 1 / 60);
      expect(daySheltering).toBe(1);
      expect(nightOut).toBe(0);
    }
  });

  it('walks out and home at 10 min/s, and jumps from an hour a second', () => {
    const walked = woodlouseMoves(freshJar({ jarType: 'desert' }), 3 * DAY, 1, 0.1);
    expect(walked).toContain('sheltering→emerging');
    expect(walked).toContain('emerging→walking');
    expect(walked).toContain('retreating→sheltering');
    expect(walked).not.toContain('sheltering→walking');
    for (const [sim, fauna] of [[1, 1 / 60], [24, 1 / 60]] as const) {
      const jumped = woodlouseMoves(freshJar({ jarType: 'desert' }), (3 * DAY) / sim, sim, fauna);
      expect(jumped, `${sim} jar minutes a frame`).toContain('sheltering→walking');
      expect([...jumped].some((move) => /^(walking|resting|retreating)→sheltering$/.test(move)), `${sim} jar minutes a frame`).toBe(true);
    }
  });

  it('jumps the same way after a save and reload: where it is, its mode and the generator are all saved', () => {
    const jar = freshJar({ jarType: 'desert' });
    play(jar, 20, 24, 1 / 60); // at a day a second, to 15:00: in its burrow
    expect(inBurrow(jar.world.isopods[0]!)).toBe(true);
    const loaded = jarValidator.read(saveText(jar), 'file');
    if (!loaded.ok) throw new Error(loaded.detail);
    const copy = running(restoreLiveJar(loaded.saved.jar));
    const moves = new Set<string>();
    for (let i = 0; i < 150; i++) {
      const before = jar.world.isopods[0]!.mode;
      frame(jar, 24, 1 / 60);
      frame(copy, 24, 1 / 60);
      moves.add(`${before}→${jar.world.isopods[0]!.mode}`);
      if (i % 10 === 9) expect(saveText(copy), `frame ${i}`).toBe(saveText(jar));
    }
    expect(moves).toContain('sheltering→walking'); // out at dusk…
    expect([...moves].some((move) => /→sheltering$/.test(move) && !move.startsWith('sheltering'))).toBe(true); // …and home at dawn
    expect(fingerprint(copy)).toBe(fingerprint(jar));
    // A save taken just after a jump loads, and is the same jar.
    const again = jarValidator.read(saveText(jar), 'file');
    expect(again.ok).toBe(true);
  });

  it('leaves the moss and alpine jars’ animals as they were: they take no notice of the jar’s pace', () => {
    for (const jarType of ['classic', 'alpine'] as const) {
      const plain = freshJar({ jarType });
      const paced = freshJar({ jarType });
      const habitat = habitatFor(plain.state);
      for (let i = 0; i < 900; i++) {
        const light = i < 450 ? 1 : 0; // day, then night
        updateFauna(plain.world, { habitat, light, health: 'optimal' }, 1 / 60, 1 / 60);
        updateFauna(paced.world, { habitat, light, health: 'optimal', jarLight: 1 - light, jarPace: DAY }, 1 / 60, 1 / 60);
      }
      expect(paced.world.isopods, jarType).toEqual(plain.world.isopods);
      expect(paced.world.springtails, jarType).toEqual(plain.world.springtails);
      expect(paced.world.rng, jarType).toEqual(plain.world.rng);
    }
  });

  it('heads home when the surface dries out at night', () => {
    const jar = freshJar({ jarType: 'desert' });
    play(jar, 15 * 6, 10, 1); // to 22:00: dark, damp, and out foraging
    const iso = jar.world.isopods[0]!;
    expect(inBurrow(iso)).toBe(false);
    jar.state = { ...jar.state, soilWaterMm: 0.6 };
    frame(jar, 0.1, 0.1);
    expect(iso.mode).toBe('retreating');
    for (let i = 0; i < 400 && !inBurrow(iso); i++) frame(jar, 0.1, 0.1);
    expect(iso.mode).toBe('sheltering');
  });
});
