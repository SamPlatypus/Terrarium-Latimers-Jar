/**
 * The classic moss jar's regression scenario.
 *
 * A fixed script of more than a simulated year: sealed and open, poured,
 * flooded to the brim, syphoned, in every placement including a long spell of
 * darkness, stepped in calls from half a minute to a whole day. Every state and
 * every set of fluxes the engine returns is hashed, bit for bit, in order. A
 * seeded fauna run (dusk, night, taps, a flood that drowns a pill bug, the
 * drain) is hashed the same way, and a save is taken at the end.
 *
 * tests/fixtures/classic-0.5.2-reference.json holds what version 0.5.2
 * produced from this script. Only the fields 0.5.2 had are hashed, in 0.5.2's
 * order, so new fields can be added for other jar types without touching the
 * classic jar's numbers.
 */
import {
  accumulateFluxes,
  addedWaterMl,
  createInitialState,
  environmentAt,
  equalizeHeadspace,
  massLedger,
  pourWater,
  stepDetailed,
  syphonWater,
  zeroFluxes,
  type MassLedger,
  type StepFluxes,
  type StepResult,
  type TerrariumState,
} from '../../src/simulation/engine';
import { LIGHT_LEVELS } from '../../src/simulation/constants';
import { habitatFor } from '../../src/render/habitat';
import {
  createFauna,
  curlIsopod,
  drownedCount,
  scatterSpringtails,
  settleFauna,
  updateFauna,
  type FaunaWorld,
} from '../../src/render/fauna';
import { captureJar, jarDocument } from '../../src/save/jarFile';

const DAY = 1440;

/** The state fields version 0.5.2 had, in its order. */
export const CLASSIC_STATE_FIELDS = [
  'simTimeMinutes',
  'dayNightPhase',
  'co2Ppm',
  'o2Ppm',
  'soilWaterMm',
  'standingWaterMm',
  'relativeHumidity',
  'condensedWaterMl',
  'mossBiomassGrams',
  'detritusGrams',
  'isopodCount',
  'springtailCount',
  'headspaceMl',
] as const;

/** The flux fields version 0.5.2 had, in its order. */
export const CLASSIC_FLUX_FIELDS = [
  'photosynthesis',
  'mossRespiration',
  'senescence',
  'decomposition',
  'faunaRespiration',
  'evaporation',
  'condensation',
  'runoff',
  'ventCo2',
  'ventO2',
  'ventWater',
  'addedWater',
  'minutes',
] as const;

const ISOPOD_FIELDS = ['id', 'x', 'y', 'facing', 'wall', 'mode', 'timer', 'curl', 'speed', 'gait', 'submerged'] as const;
const SPRINGTAIL_FIELDS = ['id', 'home', 'zone', 'side', 'x', 'y', 'heading', 'angle', 'pause', 'speed', 'drift'] as const;
const HOP_FIELDS = ['x0', 'y0', 'x1', 'y1', 'apex', 'length', 'duration', 'elapsed', 'spin'] as const;

/** A 64-bit running hash over the exact bits of every number (and the characters of every string) fed to it. */
export class BitHasher {
  private h1 = 0xdeadbeef;
  private h2 = 0x41c6ce57;
  private readonly view = new DataView(new ArrayBuffer(8));
  count = 0;

  private word(w: number): void {
    this.h1 = Math.imul(this.h1 ^ w, 2654435761);
    this.h2 = Math.imul(this.h2 ^ w, 1597334677);
    this.h1 = (this.h1 << 13) | (this.h1 >>> 19);
    this.h2 = (this.h2 << 17) | (this.h2 >>> 15);
  }

  number(x: number): void {
    this.view.setFloat64(0, x);
    this.word(this.view.getUint32(0));
    this.word(this.view.getUint32(4));
    this.count++;
  }

  text(s: string): void {
    for (let i = 0; i < s.length; i++) this.word(s.charCodeAt(i));
    this.word(0x1f_ffff);
    this.count++;
  }

  value(v: unknown): void {
    if (typeof v === 'number') this.number(v);
    else if (typeof v === 'string') this.text(v);
    else if (v === null) this.text('<null>');
    else throw new TypeError(`cannot hash ${typeof v}`);
  }

  digest(): string {
    let a = this.h1;
    let b = this.h2;
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
  }
}

export type ClassicState = Record<(typeof CLASSIC_STATE_FIELDS)[number], number> & { healthStatus: string };
export type ClassicFluxes = Record<(typeof CLASSIC_FLUX_FIELDS)[number], number>;

export function pickState(s: TerrariumState): ClassicState {
  const out: Record<string, number | string> = {};
  for (const key of CLASSIC_STATE_FIELDS) out[key] = s[key];
  out.healthStatus = s.healthStatus;
  return out as ClassicState;
}

export function pickFluxes(f: StepFluxes): ClassicFluxes {
  const out: Record<string, number> = {};
  for (const key of CLASSIC_FLUX_FIELDS) out[key] = f[key];
  return out as ClassicFluxes;
}

function hashState(h: BitHasher, s: TerrariumState): void {
  for (const key of CLASSIC_STATE_FIELDS) h.number(s[key]);
  h.text(s.healthStatus);
}

function hashFluxes(h: BitHasher, f: StepFluxes): void {
  for (const key of CLASSIC_FLUX_FIELDS) h.number(f[key]);
}

/** The fauna, as plain data: the fields 0.5.2 kept, in its order. */
export function pickWorld(world: FaunaWorld): Record<string, unknown> {
  return {
    rngState: world.rng.state,
    minutes: world.minutes,
    isopods: world.isopods.map((iso) => Object.fromEntries(ISOPOD_FIELDS.map((k) => [k, iso[k]]))),
    springtails: world.springtails.map((st) => ({
      ...Object.fromEntries(SPRINGTAIL_FIELDS.map((k) => [k, st[k]])),
      hop: st.hop ? Object.fromEntries(HOP_FIELDS.map((k) => [k, st.hop![k]])) : null,
    })),
    ripples: world.ripples.map((r) => ({ x: r.x, age: r.age, strength: r.strength })),
  };
}

function hashWorld(h: BitHasher, world: FaunaWorld): void {
  h.number(world.rng.state);
  h.number(world.minutes);
  for (const iso of world.isopods) for (const k of ISOPOD_FIELDS) h.value(iso[k]);
  for (const st of world.springtails) {
    for (const k of SPRINGTAIL_FIELDS) h.value(st[k]);
    if (st.hop) for (const k of HOP_FIELDS) h.number(st.hop[k]);
    else h.text('<no hop>');
  }
  for (const r of world.ripples) {
    h.number(r.x);
    h.number(r.age);
    h.number(r.strength);
  }
}

export interface EngineCheckpoint {
  readonly label: string;
  /** The running hash of every state and flux so far. */
  readonly hash: string;
  readonly steps: number;
  readonly state: ClassicState;
  readonly boundary: ClassicFluxes;
  readonly ledger: MassLedger;
}

export interface FaunaCheckpoint {
  readonly label: string;
  readonly hash: string;
  readonly world: Record<string, unknown>;
  readonly state: ClassicState;
}

export interface ScenarioResult {
  readonly engine: readonly EngineCheckpoint[];
  readonly fauna: readonly FaunaCheckpoint[];
  /** The `state` object of a save taken at the end of the fauna run. */
  readonly save: unknown;
}

/** More than a simulated year of the classic jar, every state hashed. */
export function runEngineScenario(): EngineCheckpoint[] {
  const h = new BitHasher();
  let state = createInitialState();
  let sealed = true;
  let lightLevel: number = LIGHT_LEVELS.window;
  const boundary = zeroFluxes();
  let steps = 0;
  const checkpoints: EngineCheckpoint[] = [];

  const take = (result: StepResult): void => {
    state = result.state;
    accumulateFluxes(boundary, result.fluxes);
    hashState(h, state);
    hashFluxes(h, result.fluxes);
    steps++;
  };
  const run = (minutes: number, dt: number): void => {
    let ran = 0;
    while (minutes - ran > 1e-9) {
      const chunk = Math.min(dt, minutes - ran);
      take(stepDetailed(state, chunk, { lightLevel, sealed }));
      ran += chunk;
    }
  };
  const checkpoint = (label: string): void => {
    checkpoints.push({
      label,
      hash: h.digest(),
      steps,
      state: pickState(state),
      boundary: pickFluxes(boundary),
      ledger: { ...massLedger(state) },
    });
  };

  checkpoint('fresh jar');
  // 1. Three weeks sealed on the window sill, one minute at a time.
  run(21 * DAY, 1);
  checkpoint('day 22: sealed, window, 1-minute steps');

  // 2. Cork out for three weeks: 10-minute calls, then 7.5-minute ones.
  sealed = false;
  take(equalizeHeadspace(state));
  run(14 * DAY, 10);
  run(7 * DAY, 7.5);
  checkpoint('day 43: open, window, 10- and 7.5-minute calls');

  // 3. Four pours, cork back in, under the grow light in hour-long calls.
  for (let i = 0; i < 4; i++) take(pourWater(state, 50));
  sealed = true;
  take(equalizeHeadspace(state));
  lightLevel = LIGHT_LEVELS.bright;
  run(30 * DAY, 60);
  checkpoint('day 73: poured 200 mL, sealed, bright, hour calls');

  // 4. Two syphons, then two months in a dim corner a day at a time.
  take(syphonWater(state, 50));
  take(syphonWater(state, 50));
  lightLevel = LIGHT_LEVELS.dim;
  run(60 * DAY, DAY);
  checkpoint('day 133: syphoned 100 mL, dim, day calls');

  // 5. Flooded to the brim with the cork out, ten days a minute at a time.
  sealed = false;
  take(equalizeHeadspace(state));
  lightLevel = LIGHT_LEVELS.window;
  for (let i = 0; i < 12; i++) take(pourWater(state, 50));
  run(10 * DAY, 1);
  checkpoint('day 143: flooded to the brim, open, 1-minute steps');

  // 6. Everything free syphoned off, cork in, three months in the dark.
  for (let i = 0; i < 16; i++) take(syphonWater(state, 50));
  sealed = true;
  take(equalizeHeadspace(state));
  lightLevel = LIGHT_LEVELS.dark;
  run(90 * DAY, DAY);
  checkpoint('day 233: syphoned dry, sealed, dark, day calls');

  // 7. Back to the window: a day in half-minute calls, then 37-minute ones to the end of the year and beyond.
  lightLevel = LIGHT_LEVELS.window;
  run(DAY, 0.5);
  checkpoint('day 234: window again, half-minute calls');
  run(140 * DAY, 37);
  checkpoint('day 374: window, 37-minute calls');
  return checkpoints;
}

const FAUNA_SEED = 0x5eed;
/** Real seconds per fauna update, as at 30 frames a second. */
const FRAME_S = 1 / 30;

/** A seeded fauna run coupled to the engine, then a save of the whole jar. */
export function runFaunaScenario(): { checkpoints: FaunaCheckpoint[]; save: unknown } {
  const h = new BitHasher();
  let state = createInitialState();
  let sealed = true;
  const lightLevel = LIGHT_LEVELS.window;
  const reference = massLedger(state);
  const boundary = zeroFluxes();
  let poured = 0;
  let syphoned = 0;
  const world = createFauna(state.isopodCount, state.springtailCount, habitatFor(state), FAUNA_SEED);
  const checkpoints: FaunaCheckpoint[] = [];

  const checkpoint = (label: string): void => {
    checkpoints.push({ label, hash: h.digest(), world: pickWorld(world), state: pickState(state) });
  };
  const water = (result: StepResult): void => {
    state = result.state;
    accumulateFluxes(boundary, result.fluxes);
    const moved = addedWaterMl(result.fluxes);
    if (moved > 0) poured += moved;
    else syphoned -= moved;
    settleFauna(world, habitatFor(state));
    hashWorld(h, world);
  };
  /** Minutes of engine and fauna, a minute at a time, as the app couples them. */
  const live = (minutes: number): void => {
    for (let i = 0; i < minutes; i++) {
      const result = stepDetailed(state, 1, { lightLevel, sealed });
      state = result.state;
      accumulateFluxes(boundary, result.fluxes);
      const habitat = habitatFor(state);
      settleFauna(world, habitat);
      const light = environmentAt(state.simTimeMinutes, { lightLevel, sealed }).daylight * lightLevel;
      updateFauna(world, { habitat, light, health: state.healthStatus }, 1, FRAME_S);
      const drowned = drownedCount(world);
      if (world.isopods.length - drowned !== state.isopodCount) {
        state = { ...state, isopodCount: Math.max(0, world.isopods.length - drowned) };
      }
      hashState(h, state);
      hashWorld(h, world);
    }
  };

  checkpoint('fresh jar');
  // Morning to the next morning: rest, dusk, foraging in the dark, dawn.
  live(12 * 60);
  // A tap on a pill bug and on the springtails beside it.
  const habitat = habitatFor(state);
  const first = world.isopods[0]!;
  curlIsopod(world, first, state.healthStatus);
  scatterSpringtails(world, first.x, habitat.litterTop + 0.3, 0.6, habitat, state.healthStatus);
  hashWorld(h, world);
  live(12 * 60);
  checkpoint('day 2, 07:00: a day and a night, with a tap at dusk');

  // A shallow flood: the pill bugs flee up the glass and cling above it, the springtails raft…
  sealed = false;
  water(equalizeHeadspace(state));
  for (let i = 0; i < 5; i++) water(pourWater(state, 50));
  live(3 * 60);
  checkpoint('a shallow flood for three hours');
  // …and once it is syphoned down the pill bugs climb back to the litter.
  for (let i = 0; i < 4; i++) water(syphonWater(state, 50));
  live(3 * 60);
  checkpoint('drained back for three hours');

  // A flood to the brim: no pill bug can climb clear of it, and they drown.
  for (let i = 0; i < 12; i++) water(pourWater(state, 50));
  live(5 * 60);
  checkpoint('flooded to the brim for five hours');

  // Drained back to field capacity, cork in: the survivors come down again.
  for (let i = 0; i < 16; i++) water(syphonWater(state, 50));
  sealed = true;
  water(equalizeHeadspace(state));
  live(18 * 60);
  checkpoint('drained and sealed for eighteen hours');

  const jar = captureJar({
    state,
    placement: 'window',
    sealed,
    reference,
    boundary,
    pouredMl: poured,
    syphonedMl: syphoned,
    world,
  });
  const doc = jarDocument(jar, { name: 'Regression', createdAt: new Date(0) });
  return { checkpoints, save: doc.state };
}

export function runClassicScenario(): ScenarioResult {
  const engine = runEngineScenario();
  const { checkpoints, save } = runFaunaScenario();
  return { engine, fauna: checkpoints, save };
}
