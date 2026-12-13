/**
 * The desert jar's regression scenario.
 *
 * A fixed script of more than a simulated year: open and sealed, poured,
 * flooded to the brim, syphoned dry, in every placement including a long
 * spell of darkness, stepped in calls from half a minute to a whole day.
 * Every state and every set of fluxes the engine returns is hashed, bit for
 * bit, in order: the succulent's pools and its acid included.
 *
 * tests/fixtures/desert-0.6.1-reference.json holds what version 0.6.1
 * produced from this script. Only the fields 0.6.1 had are hashed, in 0.6.1's
 * order, so new fields can be added for other jar types without touching the
 * desert jar's numbers. The animals are left out: the desert woodlouse's
 * outings follow the jar's clock from 0.7.0, and nothing in this script lets
 * it drown, so the chemistry does not depend on it.
 */
import {
  accumulateFluxes,
  createInitialState,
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
import { BitHasher } from './classicScenario';

const DAY = 1440;

/** The state fields version 0.6.1 had, in its order (the jar type is fixed and not hashed). */
export const DESERT_STATE_FIELDS = [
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
  'succulentDryGrams',
  'succulentWaterGrams',
  'storedAcidUmol',
  'isopodCount',
  'springtailCount',
  'headspaceMl',
] as const;

/** The flux fields version 0.6.1 had, in its order. */
export const DESERT_FLUX_FIELDS = [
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
  'camUptake',
  'acidFixation',
  'succulentUptake',
  'succulentRespiration',
  'succulentSenescence',
  'rootUptake',
  'transpiration',
] as const;

export type DesertState = Record<(typeof DESERT_STATE_FIELDS)[number], number> & { healthStatus: string };
export type DesertFluxes = Record<(typeof DESERT_FLUX_FIELDS)[number], number>;

export function pickDesertState(s: TerrariumState): DesertState {
  const out: Record<string, number | string> = {};
  for (const key of DESERT_STATE_FIELDS) out[key] = s[key];
  out.healthStatus = s.healthStatus;
  return out as DesertState;
}

export function pickDesertFluxes(f: StepFluxes): DesertFluxes {
  const out: Record<string, number> = {};
  for (const key of DESERT_FLUX_FIELDS) out[key] = f[key];
  return out as DesertFluxes;
}

export interface DesertCheckpoint {
  readonly label: string;
  /** The running hash of every state and flux so far. */
  readonly hash: string;
  readonly steps: number;
  readonly state: DesertState;
  readonly boundary: DesertFluxes;
  readonly ledger: MassLedger;
}

/** More than a simulated year of the desert jar, every state hashed. */
export function runDesertScenario(): DesertCheckpoint[] {
  const h = new BitHasher();
  let state = createInitialState({ jarType: 'desert' });
  let sealed = false;
  let lightLevel: number = LIGHT_LEVELS.bright;
  const boundary = zeroFluxes();
  let steps = 0;
  const checkpoints: DesertCheckpoint[] = [];

  const take = (result: StepResult): void => {
    state = result.state;
    accumulateFluxes(boundary, result.fluxes);
    for (const key of DESERT_STATE_FIELDS) h.number(state[key]);
    h.text(state.healthStatus);
    for (const key of DESERT_FLUX_FIELDS) h.number(result.fluxes[key]);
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
      state: pickDesertState(state),
      boundary: pickDesertFluxes(boundary),
      ledger: { ...massLedger(state) },
    });
  };

  checkpoint('fresh jar');
  // 1. Three weeks open in bright light, as the jar starts, one minute at a time.
  run(21 * DAY, 1);
  checkpoint('day 22: open, bright, 1-minute steps');

  // 2. Cork in for three weeks on the window sill: 10-minute calls, then 7.5-minute ones.
  sealed = true;
  take(equalizeHeadspace(state));
  lightLevel = LIGHT_LEVELS.window;
  run(14 * DAY, 10);
  run(7 * DAY, 7.5);
  checkpoint('day 43: sealed, window, 10- and 7.5-minute calls');

  // 3. Cork out, four pours, a month in a dim corner in hour-long calls.
  sealed = false;
  take(equalizeHeadspace(state));
  for (let i = 0; i < 4; i++) take(pourWater(state, 50));
  lightLevel = LIGHT_LEVELS.dim;
  run(30 * DAY, 60);
  checkpoint('day 73: poured 200 mL, open, dim, hour calls');

  // 4. Two syphons, cork in, two months in bright light a day at a time.
  take(syphonWater(state, 50));
  take(syphonWater(state, 50));
  sealed = true;
  take(equalizeHeadspace(state));
  lightLevel = LIGHT_LEVELS.bright;
  run(60 * DAY, DAY);
  checkpoint('day 133: syphoned 100 mL, sealed, bright, day calls');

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

  // 7. Cork out in bright light: a day in half-minute calls, then 37-minute ones to the end of the year and beyond.
  sealed = false;
  take(equalizeHeadspace(state));
  lightLevel = LIGHT_LEVELS.bright;
  run(DAY, 0.5);
  checkpoint('day 234: open, bright again, half-minute calls');
  run(140 * DAY, 37);
  checkpoint('day 374: open, bright, 37-minute calls');
  return checkpoints;
}
