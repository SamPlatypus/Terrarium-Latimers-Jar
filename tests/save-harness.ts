/**
 * A headless stand-in for the app's frame loop (main.ts), so saving and
 * loading can be tested on jars that got where they are the way a real one
 * does: the engine stepped on the 10-minute telemetry grid, pours, syphons and
 * the cork, the fauna living on their own clock, and drownings fed back into
 * the engine.
 */
import { TelemetryHistory } from '../src/components/sparklines';
import { createFauna, drownedCount, settleFauna, updateFauna } from '../src/render/fauna';
import { habitatFor } from '../src/render/habitat';
import { captureJar, serializeJar, type LiveJar } from '../src/save/jarFile';
import { LIGHT_LEVELS, type LightLevelName } from '../src/simulation/constants';
import { jarType } from '../src/simulation/jarTypes';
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
  type SimulationParams,
  type StepResult,
  type TerrariumState,
} from '../src/simulation/engine';

/** The app's running jar, mutable the way main.ts's variables are. */
export interface Running {
  state: TerrariumState;
  placement: LightLevelName;
  sealed: boolean;
  reference: LiveJar['reference'];
  boundary: LiveJar['boundary'];
  pouredMl: number;
  syphonedMl: number;
  world: LiveJar['world'];
}

/** A fresh jar, as the app starts or resets one: placed and corked as its type starts (the moss jar: sealed, by a window). */
export function freshJar(overrides: Partial<TerrariumState> = {}): Running {
  const state = createInitialState(overrides);
  const { start } = jarType(state.jarType);
  return {
    state,
    placement: start.light,
    sealed: start.sealed,
    reference: massLedger(state),
    boundary: zeroFluxes(),
    pouredMl: 0,
    syphonedMl: 0,
    world: createFauna(state.isopodCount, state.springtailCount, habitatFor(state)),
  };
}

export function running(live: LiveJar): Running {
  return { ...live };
}

export function paramsOf(jar: Running): SimulationParams {
  return { lightLevel: LIGHT_LEVELS[jar.placement], sealed: jar.sealed };
}

/**
 * One frame of the app: `simMinutes` of engine time (stopping on every
 * telemetry boundary, like main.ts's advance), then the fauna — settled into
 * the habitat and moved by `faunaMinutes` of behaviour and `realSeconds` of
 * hops and ripples — then any drowning fed back into the engine.
 */
export function frame(jar: Running, simMinutes: number, faunaMinutes: number, realSeconds = 1 / 60): void {
  const params = paramsOf(jar);
  let ran = 0;
  while (simMinutes - ran > 1e-9) {
    const chunk = Math.min(simMinutes - ran, TelemetryHistory.minutesToNextSample(jar.state.simTimeMinutes));
    const result = stepDetailed(jar.state, chunk, params);
    jar.state = result.state;
    accumulateFluxes(jar.boundary, result.fluxes);
    ran += chunk;
  }
  const habitat = habitatFor(jar.state);
  const env = environmentAt(jar.state.simTimeMinutes, params, jarType(jar.state.jarType).climate);
  const light = env.daylight * params.lightLevel;
  settleFauna(jar.world, habitat);
  // The jar's clock runs simMinutes for the animals' faunaMinutes, as main.ts couples them.
  const jarPace = faunaMinutes > 0 ? simMinutes / faunaMinutes : 1;
  updateFauna(jar.world, { habitat, light, health: jar.state.healthStatus, jarLight: light, jarPace }, faunaMinutes, realSeconds);
  const living = Math.max(0, jar.world.isopods.length - drownedCount(jar.world));
  if (living !== jar.state.isopodCount) jar.state = { ...jar.state, isopodCount: living };
}

/** Many frames: `simMinutes` and `faunaMinutes` per frame. */
export function play(jar: Running, frames: number, simMinutes: number, faunaMinutes: number): void {
  for (let i = 0; i < frames; i++) frame(jar, simMinutes, faunaMinutes);
}

function applyWater(jar: Running, result: StepResult): number {
  const moved = addedWaterMl(result.fluxes);
  if (moved === 0) return 0;
  jar.state = result.state;
  accumulateFluxes(jar.boundary, result.fluxes);
  if (moved > 0) jar.pouredMl += moved;
  else jar.syphonedMl -= moved;
  return moved;
}

export function pour(jar: Running, ml: number): number {
  return applyWater(jar, pourWater(jar.state, ml));
}

export function syphon(jar: Running, ml: number): number {
  return applyWater(jar, syphonWater(jar.state, ml));
}

/** The cork moves: the air space over any standing water settles with the room. */
export function toggleSeal(jar: Running): void {
  jar.sealed = !jar.sealed;
  const settled = equalizeHeadspace(jar.state);
  jar.state = settled.state;
  accumulateFluxes(jar.boundary, settled.fluxes);
}

/** Every bit of a jar that a save keeps, as text: equal fingerprints mean identical jars. */
export function fingerprint(jar: Running): string {
  return serializeJar(captureJar(jar), { name: 'fingerprint', createdAt: new Date(0) });
}

/** A save of the jar as the app writes one (compact JSON). */
export function saveText(jar: Running, name = 'Test jar', createdAt = new Date('2026-12-06T10:42:00Z')): string {
  return serializeJar(captureJar(jar), { name, createdAt });
}

/** The save as a plain object, to tamper with. */
export function saveDoc(jar: Running): Record<string, any> {
  return JSON.parse(saveText(jar)) as Record<string, any>;
}
