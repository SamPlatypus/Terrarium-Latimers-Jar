/**
 * The one validator every saved jar passes through. Whatever it is given — a
 * file, a save slot, the autosave — it either returns a freshly built jar
 * that the engine could really have produced, or refuses with a short,
 * friendly message and changes nothing. It never clamps.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { habitatFor } from '../src/render/habitat';
import { scatterSpringtails } from '../src/render/fauna';
import { headspaceForStanding } from '../src/simulation/habitat';
import { ISOPOD_DROWNING_MINUTES } from '../src/simulation/constants';
import {
  DEFAULT_JAR_NAME,
  HEADSPACE_TOLERANCE_ML,
  MAX_SAVE_BYTES,
  NAME_MAX_LENGTH,
  SAVE_MESSAGES,
  displayName,
  fileNameFor,
  jarValidator,
  readJarFile,
  sanitizeName,
  type ReadResult,
} from '../src/save/jarFile';
import { APP_VERSION, MIGRATIONS, SCHEMA_VERSION, migrateOneToTwo, type RawDocument } from '../src/save/schema';
import { frame, freshJar, play, pour, saveText, toggleSeal, type Running } from './save-harness';
import packageJson from '../package.json?raw';

type Doc = Record<string, any>;
type Path = ReadonlyArray<string | number>;

const DAMAGED = 'This jar file looks damaged and couldn’t be opened.';

let living: Running;
let livingText: string;
let drowned: Running;

/** A jar with history: two months of time, water standing over the soil, springtails in mid-hop. */
function livingJar(): Running {
  const jar = freshJar();
  play(jar, 60, 24, 1 / 60);
  pour(jar, 150);
  play(jar, 20, 10, 1 / 60);
  const habitat = habitatFor(jar.state);
  scatterSpringtails(jar.world, 4, habitat.litterTop + 0.2, 4, habitat, jar.state.healthStatus);
  frame(jar, 0, 0, 0.05);
  return jar;
}

function drownedJar(): Running {
  const jar = freshJar();
  while (pour(jar, 50) > 0) {
    /* flood to the top */
  }
  play(jar, 560, 0.25, 0.25);
  return jar;
}

beforeAll(() => {
  living = livingJar();
  livingText = saveText(living);
  drowned = drownedJar();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function doc(jar: Running = living): Doc {
  return JSON.parse(saveText(jar)) as Doc;
}

function read(input: Doc | string): ReadResult {
  return jarValidator.read(typeof input === 'string' ? input : JSON.stringify(input), 'file');
}

function expectAccepted(input: Doc | string): Extract<ReadResult, { ok: true }> {
  const result = read(input);
  if (!result.ok) throw new Error(`expected the save to load, but: ${result.detail}`);
  return result;
}

function expectRejected(input: Doc | string, problem = 'invalid', detail?: RegExp): Extract<ReadResult, { ok: false }> {
  const result = read(input);
  expect(result.ok, 'the save should have been refused').toBe(false);
  if (result.ok) throw new Error('unreachable');
  expect(result.problem).toBe(problem);
  expect(result.message).toBe(SAVE_MESSAGES[result.problem]);
  if (detail) expect(result.detail).toMatch(detail);
  return result;
}

function get(target: Doc, path: Path): any {
  return path.reduce<any>((node, key) => node[key], target);
}

/** A copy of the document with the value at `path` replaced (or deleted, for `undefined`). */
function edit(base: Doc, path: Path, value: unknown): Doc {
  const copy = structuredClone(base);
  const parent = get(copy, path.slice(0, -1));
  const key = path[path.length - 1] as string | number;
  if (value === undefined) delete parent[key];
  else parent[key] = value;
  return copy;
}

function tweak(base: Doc, path: Path, change: (value: any) => unknown): Doc {
  return edit(base, path, change(get(base, path)));
}

/** Every path to a value in the document, objects included; list elements are not deleted (counts are their own test). */
function paths(node: unknown, prefix: Path = []): Path[] {
  if (node === null || typeof node !== 'object') return [];
  const out: Path[] = [];
  const entries: Array<[string | number, unknown]> = Array.isArray(node) ? node.map((v, i) => [i, v]) : Object.entries(node);
  for (const [key, value] of entries) {
    const here = [...prefix, key];
    if (!Array.isArray(node)) out.push(here);
    out.push(...paths(value, here));
  }
  return out;
}

const show = (path: Path): string => path.join('.');

// ─── Accepting ───────────────────────────────────────────────────────────────

describe('a good save', () => {
  it('is read into a freshly built jar with the same state', () => {
    const result = expectAccepted(livingText);
    expect(result.migrations).toBe(0);
    expect(result.saved.name).toBe('Test jar');
    expect(result.saved.createdAt).toBe('2026-12-06T10:42:00.000Z');
    expect(result.saved.appVersion).toBe(APP_VERSION);
    expect(result.saved.jar.state).toEqual(living.state);
    expect(Object.getPrototypeOf(result.saved.jar.state)).toBe(Object.prototype);
  });

  it('keeps the format version in step with the app', () => {
    expect(SCHEMA_VERSION).toBe(2);
    const pkg = JSON.parse(packageJson) as { version: string };
    expect(APP_VERSION).toBe(pkg.version);
  });

  it('ignores fields it does not know, at every level, and copies only the ones it does', () => {
    const d = doc();
    d.extra = 'hello';
    d.state.extra = 1;
    d.state.pools.extra = 2;
    d.state.fauna.isopods[0].extra = 3;
    const { saved } = expectAccepted(d);
    expect(saved).not.toHaveProperty('extra');
    expect(saved.jar.state).not.toHaveProperty('extra');
    expect(saved.jar.fauna.isopods[0]).not.toHaveProperty('extra');
    expect(Object.keys(saved.jar.state).sort()).toEqual(Object.keys(living.state).sort());
  });

  it('accepts an open jar whose air space trails the standing water it has lost to the room', () => {
    // The air space is re-measured only when water moves through the neck or the cork moves;
    // an open, flooded jar loses water to the room in between.
    const jar = freshJar();
    toggleSeal(jar);
    for (let i = 0; i < 4; i++) pour(jar, 50);
    play(jar, 30, 1440, 0);
    const lag = jar.state.headspaceMl - headspaceForStanding(jar.state.standingWaterMm);
    expect(lag).toBeLessThan(-HEADSPACE_TOLERANCE_ML);
    expectAccepted(saveText(jar));
  });

  it('accepts a jar whose pill bugs have drowned', () => {
    expect(drowned.world.isopods.every((iso) => iso.mode === 'drowned')).toBe(true);
    const { saved } = expectAccepted(saveText(drowned));
    expect(saved.jar.state.isopodCount).toBe(0);
  });
});

// ─── The header ──────────────────────────────────────────────────────────────

describe('the header', () => {
  it('refuses anything that is not a Latimer’s Jar save', () => {
    for (const format of ['latimers-jar2', 'Latimers-Jar', 'latimers-jar ', '', 1, null, ['latimers-jar']]) {
      const result = expectRejected(edit(doc(), ['format'], format), 'notAJar');
      expect(result.message).toBe('This file isn’t a Latimer’s Jar save.');
    }
    expectRejected(edit(doc(), ['format'], undefined), 'notAJar');
    for (const text of ['[]', '"latimers-jar"', 'null', '42', 'true']) expectRejected(text, 'notAJar');
  });

  it('refuses a save from a newer version of the app', () => {
    for (const version of [SCHEMA_VERSION + 1, 99, Number.MAX_SAFE_INTEGER]) {
      const result = expectRejected(edit(doc(), ['schemaVersion'], version), 'newer');
      expect(result.message).toMatch(/made by a newer version of the app/);
    }
  });

  it('refuses a schemaVersion it does not know', () => {
    for (const version of [-1, 1.5, '1', null, true, 2 ** 53, 0]) {
      expectRejected(edit(doc(), ['schemaVersion'], version), 'unknownVersion');
    }
    expectRejected(edit(doc(), ['schemaVersion'], undefined), 'unknownVersion');
  });

  it('refuses invalid JSON with a friendly message, keeping the detail for the console', () => {
    for (const text of ['', '{', '{"format":"latimers-jar",}', 'NaN', livingText.slice(0, -1), `${livingText}x`, "{'format':'latimers-jar'}"]) {
      const result = expectRejected(text, 'damaged', /not valid JSON/);
      expect(result.message).toBe(DAMAGED);
    }
  });

  it('refuses something that is not text at all', () => {
    for (const input of [undefined, null, 42, {}, new Uint8Array(4)]) {
      const result = jarValidator.read(input, 'file');
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.problem).toBe('damaged');
    }
  });

  it('refuses a timestamp that is not ISO 8601, and normalises one that is', () => {
    for (const createdAt of ['yesterday', '2026-13-45T99:99:99Z', '2026-12-06', 1765017720000, '']) {
      expectRejected(edit(doc(), ['createdAt'], createdAt), 'invalid', /createdAt/);
    }
    const { saved } = expectAccepted(edit(doc(), ['createdAt'], '2026-12-06T10:42:00+01:00'));
    expect(saved.createdAt).toBe('2026-12-06T09:42:00.000Z');
  });
});

// ─── Size ────────────────────────────────────────────────────────────────────

describe('size', () => {
  it('refuses text over 1 MB without parsing it', () => {
    const parse = vi.spyOn(JSON, 'parse');
    const result = jarValidator.read('x'.repeat(MAX_SAVE_BYTES + 1), 'file');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toBe('tooBig');
      expect(result.message).toBe('This file is too big to be a jar file.');
    }
    expect(parse).not.toHaveBeenCalled();
  });

  it('measures the limit in bytes: exactly 1 MB loads, one byte more does not', () => {
    const atLimit = livingText.padEnd(MAX_SAVE_BYTES, ' ');
    expect(atLimit.length).toBe(MAX_SAVE_BYTES);
    expectAccepted(atLimit);
    expectRejected(`${atLimit} `, 'tooBig');
  });

  it('counts characters that take several bytes', () => {
    const padded = (char: string, count: number): string => {
      const d = doc();
      d.notes = char.repeat(count);
      return JSON.stringify(d);
    };
    // 350 000 euro signs are 350 000 UTF-16 units but 1 050 000 UTF-8 bytes.
    expectRejected(padded('€', 350_000), 'tooBig');
    // 400 000 é are 800 000 bytes: under the limit, and the unknown field is ignored.
    expect(expectAccepted(padded('é', 400_000)).saved).not.toHaveProperty('notes');
  });

  it('refuses a file over 1 MB before reading a single byte of it', async () => {
    const big = new Blob(['x'.repeat(MAX_SAVE_BYTES + 1)], { type: 'application/json' });
    const text = vi.spyOn(big, 'text');
    const result = await readJarFile(big);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem).toBe('tooBig');
    expect(text).not.toHaveBeenCalled();
  });

  it('reads a good file, and turns a failed read into a friendly message', async () => {
    const good = await readJarFile(new Blob([livingText], { type: 'application/json' }));
    expect(good.ok).toBe(true);
    const broken = new Blob([livingText]);
    vi.spyOn(broken, 'text').mockRejectedValue(new Error('NotReadableError'));
    const bad = await readJarFile(broken);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.problem).toBe('unreadable');
      expect(bad.message).toBe('That file couldn’t be read. Please try again.');
    }
  });
});

// ─── Fields and types ────────────────────────────────────────────────────────

describe('fields and types', () => {
  it('refuses a save with any field missing, at any level', () => {
    const base = doc();
    const all = paths(base);
    expect(all.length).toBeGreaterThan(400);
    for (const path of all) {
      const result = read(edit(base, path, undefined));
      expect(result.ok, `${show(path)} was deleted, yet the save loaded`).toBe(false);
    }
  });

  it('refuses numbers written as text, like "12.5", and any other wrong type', () => {
    const base = doc();
    let numbers = 0;
    for (const path of paths(base)) {
      const value = get(base, path);
      const wrong: unknown[] = [null, true, [], {}];
      if (typeof value === 'number') {
        numbers++;
        wrong.push(String(value), '12.5', [value]);
      } else if (typeof value === 'string') {
        wrong.push(1, [value]);
      } else {
        wrong.push('12.5', 0);
      }
      for (const replacement of wrong) {
        // null is how a springtail says it is not hopping: a real value there, not a wrong type.
        if (Object.is(replacement, value) || (replacement === null && path[path.length - 1] === 'hop')) continue;
        const result = read(edit(base, path, replacement));
        expect(result.ok, `${show(path)} = ${JSON.stringify(replacement)} loaded`).toBe(false);
      }
    }
    expect(numbers).toBeGreaterThan(300);
    expectRejected(edit(base, ['state', 'pools', 'co2Ppm'], '12.5'), 'invalid', /must be a finite number, not text "12\.5"/);
  });

  it('refuses Infinity, which JSON can spell as 1e999', () => {
    const o2 = get(doc(), ['state', 'pools', 'o2Ppm']) as number;
    for (const big of ['1e999', '-1e999']) {
      const text = livingText.replace(`"o2Ppm":${JSON.stringify(o2)}`, `"o2Ppm":${big}`);
      expect(text).not.toBe(livingText);
      expectRejected(text, 'invalid', /o2Ppm must be a finite number/);
    }
    expectRejected(livingText.replace(`"o2Ppm":${JSON.stringify(o2)}`, '"o2Ppm":NaN'), 'damaged');
  });

  it('refuses NaN and Infinity that reach it any other way (a migration, say)', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const v0 = edit(doc(), ['schemaVersion'], 0);
      const result = jarValidator.read(JSON.stringify(v0), 'file', {
        migrations: {
          ...MIGRATIONS,
          0: (old: RawDocument): RawDocument => {
            const next = structuredClone(old) as Doc;
            next.schemaVersion = 1;
            next.state.pools.o2Ppm = bad;
            return next;
          },
        },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.detail).toMatch(/o2Ppm must be a finite number/);
    }
  });

  it('refuses placements, cork states, health and animal states it does not know', () => {
    const base = doc();
    const cases: Array<[Path, unknown]> = [
      [['state', 'placement'], 'kitchen'],
      [['state', 'placement'], 'Window'],
      [['state', 'seal'], 'ajar'],
      [['state', 'seal'], true],
      [['state', 'healthMemory'], 'dead'],
      [['state', 'healthMemory'], 'anoxic_coma'],
      [['state', 'fauna', 'isopods', 0, 'mode'], 'flying'],
      [['state', 'fauna', 'isopods', 0, 'facing'], 0],
      [['state', 'fauna', 'isopods', 0, 'wall'], 2],
      [['state', 'fauna', 'springtails', 0, 'zone'], 'air'],
      [['state', 'fauna', 'springtails', 0, 'home'], 'moss'],
      [['state', 'fauna', 'springtails', 0, 'side'], 0],
    ];
    for (const [path, value] of cases) {
      expectRejected(edit(base, path, value), 'invalid', /must be one of/);
    }
  });
});

// ─── Ranges ──────────────────────────────────────────────────────────────────

describe('ranges', () => {
  it('refuses negative pools and negative time', () => {
    const base = doc();
    for (const key of ['co2Ppm', 'o2Ppm', 'relativeHumidity', 'soilWaterMm', 'condensedWaterMl', 'mossBiomassGrams', 'detritusGrams']) {
      expectRejected(edit(base, ['state', 'pools', key], -0.001), 'invalid', /is outside/);
    }
    expectRejected(edit(base, ['state', 'simTimeMinutes'], -1), 'invalid', /simTimeMinutes = -1 is outside/);
    expectRejected(edit(base, ['state', 'water', 'standingWaterMm'], -1), 'invalid', /is outside/);
    expectRejected(edit(base, ['state', 'fauna', 'clockMinutes'], -1), 'invalid', /is outside/);
  });

  it('refuses values that would need clamping, rather than clamping them', () => {
    const base = doc();
    const cases: Array<[Path, number]> = [
      [['state', 'pools', 'relativeHumidity'], 100.5],
      [['state', 'pools', 'o2Ppm'], 1_000_001],
      [['state', 'pools', 'soilWaterMm'], 50.5],
      [['state', 'pools', 'condensedWaterMl'], 1e4],
      [['state', 'pools', 'mossBiomassGrams'], 5000],
      [['state', 'water', 'soilPoreSaturation'], 1.01],
      [['state', 'headspaceMl'], 1e5],
      [['state', 'fauna', 'isopods', 0, 'curl'], 1.2],
      [['state', 'fauna', 'isopods', 0, 'speed'], 0.9],
      [['state', 'fauna', 'springtails', 0, 'pause'], 2],
      [['state', 'fauna', 'springtails', 0, 'drift'], 9],
      [['state', 'fauna', 'seed'], 2 ** 32],
      [['state', 'ledger', 'pouredMl'], -1],
      [['state', 'ledger', 'boundary', 'photosynthesis'], -1],
    ];
    for (const [path, value] of cases) {
      const result = expectRejected(edit(base, path, value), 'invalid');
      expect(result.detail, show(path)).toMatch(/is outside/);
    }
  });

  it('refuses timers below zero or past the drowning limit', () => {
    const base = doc();
    const iso = ['state', 'fauna', 'isopods', 0];
    expectRejected(edit(base, [...iso, 'timer'], -0.5), 'invalid', /timer = -0\.5 is outside/);
    expectRejected(edit(base, [...iso, 'timer'], 1000), 'invalid', /timer = 1000 is outside/);
    expectRejected(edit(base, [...iso, 'submerged'], -1), 'invalid', /submerged = -1 is outside/);
    expectRejected(edit(base, [...iso, 'submerged'], ISOPOD_DROWNING_MINUTES + 1), 'invalid', /is outside/);
    expectRejected(edit(base, [...iso, 'submerged'], ISOPOD_DROWNING_MINUTES), 'invalid', /cannot have been under water/);
    // Just inside the limit is a pill bug about to drown, and loads.
    expectAccepted(edit(base, [...iso, 'submerged'], ISOPOD_DROWNING_MINUTES - 0.05));
  });

  it('refuses animals outside the jar or where they cannot be', () => {
    const base = doc();
    const onGround = (base.state.fauna.isopods as Doc[]).findIndex((i) => i.wall === 0 && i.mode !== 'drowned');
    expect(onGround).toBeGreaterThanOrEqual(0);
    const iso = ['state', 'fauna', 'isopods', onGround];
    const st = ['state', 'fauna', 'springtails', 0];
    expectRejected(edit(base, [...iso, 'x'], -0.1), 'invalid', /is outside/);
    expectRejected(edit(base, [...iso, 'x'], 50), 'invalid', /is outside/);
    expectRejected(edit(base, [...iso, 'x'], 0.05), 'invalid', /outside where a pill bug on the ground can be/);
    expectRejected(edit(base, [...iso, 'y'], 500), 'invalid', /is outside/);
    expectRejected(edit(base, [...iso, 'y'], -500), 'invalid', /is outside/);
    expectRejected(edit(base, [...st, 'x'], -1), 'invalid', /is outside/);
    expectRejected(edit(base, [...st, 'y'], 1e6), 'invalid', /is outside/);
    // On the glass but in mid-air, or walking on the glass.
    const onGlass = edit(edit(edit(base, [...iso, 'wall'], 1), [...iso, 'mode'], 'clinging'), [...iso, 'x'], 3);
    expectRejected(onGlass, 'invalid', /on the glass/);
    expectRejected(edit(base, [...iso, 'wall'], -1), 'invalid', /does not match wall/);
  });

  it('refuses a springtail hop that is already over or impossible', () => {
    const base = doc();
    const hopping = (base.state.fauna.springtails as Doc[]).findIndex((st) => st.hop !== null);
    expect(hopping).toBeGreaterThanOrEqual(0);
    const hop = ['state', 'fauna', 'springtails', hopping, 'hop'];
    expectAccepted(base);
    expectRejected(tweak(base, [...hop, 'elapsed'], () => get(base, [...hop, 'duration'])), 'invalid', /is over/);
    expectRejected(edit(base, [...hop, 'spin'], 1), 'invalid', /slower than any hop/);
    expectRejected(edit(base, [...hop, 'length'], 30), 'invalid', /is outside/);
    expectRejected(edit(base, [...hop, 'duration'], 5), 'invalid', /is outside/);
  });
});

// ─── Cross-checks ────────────────────────────────────────────────────────────

describe('cross-checks', () => {
  it('refuses an air space that does not fit the jar and its water', () => {
    const base = doc();
    expect(base.state.seal).toBe('sealed');
    expectRejected(tweak(base, ['state', 'headspaceMl'], (ml: number) => ml + 20), 'invalid', /headspaceMl .* does not match the jar/);
    expectRejected(tweak(base, ['state', 'headspaceMl'], (ml: number) => ml - 20), 'invalid', /headspaceMl .* does not match the jar/);
    // An open jar's air space may trail the geometry, but can never exceed it.
    const open = edit(base, ['state', 'seal'], 'open');
    expectRejected(tweak(open, ['state', 'headspaceMl'], (ml: number) => ml + 20), 'invalid', /does not match the jar/);
  });

  it('refuses a water table or pore saturation that disagrees with the water in the jar', () => {
    const flooded = doc();
    expect(flooded.state.water.standingWaterMm).toBeGreaterThan(0);
    expectRejected(tweak(flooded, ['state', 'water', 'tableCm'], (cm: number) => cm - 0.5), 'invalid', /disagree/);
    expectRejected(tweak(flooded, ['state', 'water', 'soilPoreSaturation'], (s: number) => s - 0.01), 'invalid', /disagree/);
    // Deeper standing water leaves less air than the save says is there.
    expectRejected(tweak(flooded, ['state', 'water', 'standingWaterMm'], (mm: number) => mm + 5), 'invalid', /does not match the jar/);
    // Standing water on soil that is not full is impossible.
    const damp = doc(freshJar());
    expect(damp.state.water.standingWaterMm).toBe(0);
    expectRejected(edit(damp, ['state', 'water', 'standingWaterMm'], 1), 'invalid', /saturated substrate/);
    expectRejected(tweak(damp, ['state', 'water', 'tableCm'], (cm: number) => cm + 0.5), 'invalid', /disagree/);
  });

  it('refuses a census that is not the population the jar started with', () => {
    const base = doc();
    const isopods = base.state.fauna.isopods as Doc[];
    const springtails = base.state.fauna.springtails as Doc[];
    const census = /living and drowned together must be the/;
    expectRejected(edit(base, ['state', 'fauna', 'isopods'], isopods.slice(0, 1)), 'invalid', census);
    expectRejected(edit(base, ['state', 'fauna', 'isopods'], [...isopods, { ...isopods[1], id: 2 }]), 'invalid', census);
    expectRejected(edit(base, ['state', 'fauna', 'isopods'], []), 'invalid', census);
    expectRejected(edit(base, ['state', 'fauna', 'springtails'], springtails.slice(0, 29)), 'invalid', census);
    expectRejected(edit(base, ['state', 'fauna', 'springtails'], [...springtails, springtails[0]]), 'invalid', census);
    // Two animals cannot share one place in the census.
    expectRejected(edit(base, ['state', 'fauna', 'isopods', 1, 'id'], 0), 'invalid', /id = 0 is outside 1/);
  });

  it('counts the living from the census: a drowned pill bug no longer breathes', () => {
    const { saved } = expectAccepted(saveText(drowned));
    expect(saved.jar.state.isopodCount).toBe(0);
    const { saved: alive } = expectAccepted(livingText);
    expect(alive.jar.state.isopodCount).toBe(2);
  });

  it('refuses a drowned pill bug with a running timer or a drowning clock that has not run out', () => {
    const base = doc(drowned);
    const iso = ['state', 'fauna', 'isopods', 0];
    expect(get(base, [...iso, 'mode'])).toBe('drowned');
    expectRejected(edit(base, [...iso, 'timer'], 2.5), 'invalid', /a drowned pill bug cannot have a running timer/);
    expectRejected(edit(base, [...iso, 'curl'], 0.5), 'invalid', /a drowned pill bug cannot have a running timer/);
    expectRejected(edit(base, [...iso, 'submerged'], 60), 'invalid', /submerged = 60 is outside/);
    expectRejected(edit(base, [...iso, 'wall'], 1), 'invalid', /does not match wall/);
  });

  it('refuses a ledger that does not balance against the pools', () => {
    const base = doc();
    const ledger = ['state', 'ledger'];
    const unbalanced = /out of balance/;
    expectRejected(tweak(base, [...ledger, 'reference', 'carbonUmol'], (v: number) => v * (1 + 1e-7)), 'invalid', unbalanced);
    expectRejected(tweak(base, [...ledger, 'reference', 'hydrogenUmol'], (v: number) => v * (1 - 1e-7)), 'invalid', unbalanced);
    expectRejected(tweak(base, [...ledger, 'boundary', 'ventCo2'], (v: number) => v + 1), 'invalid', unbalanced);
    expectRejected(tweak(base, [...ledger, 'boundary', 'ventO2'], (v: number) => v - 1), 'invalid', unbalanced);
    expectRejected(tweak(base, [...ledger, 'boundary', 'addedWater'], (v: number) => v + 1), 'invalid', unbalanced);
    // A pool nudged on its own breaks conservation, so the save is refused.
    expectRejected(tweak(base, ['state', 'pools', 'co2Ppm'], (v: number) => v * (1 + 1e-4)), 'invalid', unbalanced);
    expectRejected(tweak(base, ['state', 'pools', 'detritusGrams'], (v: number) => v + 0.001), 'invalid', unbalanced);
    expectRejected(tweak(base, ['state', 'pools', 'soilWaterMm'], (v: number) => v - 0.01), 'invalid');
    // The water through the neck must be what was poured less what was syphoned.
    expectRejected(tweak(base, [...ledger, 'pouredMl'], (v: number) => v + 1), 'invalid', /crossed the neck/);
    expectRejected(tweak(base, [...ledger, 'syphonedMl'], (v: number) => v + 1), 'invalid', /crossed the neck/);
    // A ledger cannot cover more time than the jar has existed.
    expectRejected(tweak(base, [...ledger, 'boundary', 'minutes'], (v: number) => v + 1440), 'invalid', /longer than the jar has existed/);
  });

  it('refuses animals that are healthier than the oxygen allows', () => {
    const base = doc();
    expectRejected(tweak(base, ['state', 'pools', 'o2Ppm'], () => 10_000), 'invalid');
    const coma = freshJar();
    coma.placement = 'dark';
    play(coma, 240, 1440, 0);
    expect(coma.state.healthStatus).toBe('lethal_anoxia');
    expectRejected(edit(doc(coma), ['state', 'healthMemory'], 'optimal'), 'invalid', /impossible with O₂/);
    expectRejected(edit(doc(coma), ['state', 'healthMemory'], 'hypoxic_torpor'), 'invalid', /impossible with O₂/);
  });
});

// ─── Prototype keys ──────────────────────────────────────────────────────────

describe('prototype keys', () => {
  /** Give `target` own keys named __proto__, constructor and prototype, as a hostile file would. */
  function poison(target: Doc, value: unknown): void {
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
    }
  }

  it('drops them at the top level and at every depth, and nothing is polluted', () => {
    const d = doc();
    const payload = { polluted: 'yes', format: 'latimers-jar', toString: 'boom', valueOf: 7 };
    poison(d, payload);
    poison(d.state, payload);
    poison(d.state.pools, { co2Ppm: -1, polluted: 'yes' });
    poison(d.state.ledger.reference, payload);
    poison(d.state.fauna, payload);
    poison(d.state.fauna.isopods[0], { mode: 'flying', polluted: 'yes' });
    poison(d.state.fauna.springtails[3], { hop: { polluted: 'yes' } });
    const text = JSON.stringify(d);
    expect(text).toContain('"__proto__":{"polluted":"yes"');
    expect(text).toContain('"constructor":{');
    expect(text).toContain('"prototype":{');

    const { saved } = expectAccepted(text);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('polluted');
    expect(Object.prototype.toString.call({})).toBe('[object Object]');
    for (const object of [saved, saved.jar, saved.jar.state, saved.jar.ledger.reference, saved.jar.fauna, saved.jar.fauna.isopods[0]]) {
      expect(Object.getPrototypeOf(object)).toBe(Object.prototype);
      expect(object).not.toHaveProperty('polluted');
      expect(Object.prototype.hasOwnProperty.call(object, '__proto__')).toBe(false);
    }
    expect(saved.jar.state).toEqual(living.state);
  });

  it('never reads a required field from one', () => {
    const d = doc();
    delete d.format;
    poison(d, { format: 'latimers-jar' });
    expectRejected(JSON.stringify(d), 'notAJar');

    const e = doc();
    delete e.state.pools.o2Ppm;
    poison(e.state.pools, { o2Ppm: 200_000 });
    expectRejected(JSON.stringify(e), 'invalid', /o2Ppm is missing/);
  });
});

// ─── Names ───────────────────────────────────────────────────────────────────

describe('names', () => {
  it('strips control characters, turns line breaks into spaces and trims', () => {
    expect(sanitizeName('  Sam\u0000’s\u0007 jar  ')).toBe('Sam’s jar');
    expect(sanitizeName('Kitchen\njar\r\n2\tbis')).toBe('Kitchen jar 2 bis');
    expect(sanitizeName('\u202Eraj lianrevE')).toBe('raj lianrevE');
    expect(sanitizeName('a\u2028b\u2029c\u0085d')).toBe('a b c d');
    expect(sanitizeName('x\u200E\u200F\u2066y\u2069\u061C')).toBe('xy');
    expect(sanitizeName('\uD800lone')).toBe('lone');
    expect(sanitizeName('🐛 bugs 🐛')).toBe('🐛 bugs 🐛');
  });

  it('caps names at 40 characters without splitting one', () => {
    expect(NAME_MAX_LENGTH).toBe(40);
    expect(sanitizeName('x'.repeat(100))).toBe('x'.repeat(40));
    const bugs = sanitizeName('🐛'.repeat(41));
    expect(Array.from(bugs)).toHaveLength(40);
    expect(bugs).toBe('🐛'.repeat(40));
    expect(sanitizeName(`${'a'.repeat(39)} b`)).toBe('a'.repeat(39));
  });

  it('falls back to the default name when nothing is left, and accepts only text', () => {
    expect(displayName('   \u0000\n ')).toBe(DEFAULT_JAR_NAME);
    expect(displayName('')).toBe(DEFAULT_JAR_NAME);
    expect(sanitizeName(42)).toBe('');
    expect(sanitizeName({ toString: () => 'boo' })).toBe('');
  });

  it('cleans the name in a save, and keeps markup as plain text', () => {
    expect(expectAccepted(edit(doc(), ['name'], 'Bob\u0000’s\u0007 jar\n2')).saved.name).toBe('Bob’s jar 2');
    expect(expectAccepted(edit(doc(), ['name'], 'n'.repeat(60))).saved.name).toBe('n'.repeat(40));
    expect(expectAccepted(edit(doc(), ['name'], ' \t ')).saved.name).toBe(DEFAULT_JAR_NAME);
    expect(expectAccepted(edit(doc(), ['name'], '<img src=x onerror=alert(1)>')).saved.name).toBe('<img src=x onerror=alert(1)>');
    expect(expectAccepted(edit(doc(), ['appVersion'], '9.9\u0000.9')).saved.appVersion).toBe('9.9.9');
    expectRejected(edit(doc(), ['name'], 42), 'invalid', /name must be text/);
  });

  it('makes file names from the cleaned name: only [a-z0-9-_], with "jar" as the fallback', () => {
    expect(fileNameFor('Sam’s Café jar!')).toBe('sams-cafe-jar.jar.json');
    expect(fileNameFor('My jar')).toBe('my-jar.jar.json');
    expect(fileNameFor('my_jar-2')).toBe('my_jar-2.jar.json');
    expect(fileNameFor('  --Über   Größe--  ')).toBe('uber-groe.jar.json');
    expect(fileNameFor('../../etc/passwd')).toBe('etcpasswd.jar.json');
    expect(fileNameFor('C:\\Windows\\system32')).toBe('cwindowssystem32.jar.json');
    expect(fileNameFor('a\u0000b\nc')).toBe('ab-c.jar.json');
    expect(fileNameFor('x'.repeat(100))).toBe(`${'x'.repeat(40)}.jar.json`);
    for (const empty of ['', '   ', '!!!', '日本の瓶', '🐛🐛', '---', '\u0000']) {
      expect(fileNameFor(empty)).toBe('jar.jar.json');
    }
    for (const name of ['Sam’s Café jar!', '日本の瓶', '<script>', 'a/b\\c:d*e?f"g<h>i|j']) {
      expect(fileNameFor(name)).toMatch(/^[a-z0-9_-]+\.jar\.json$/);
    }
  });
});

// ─── Migrations ──────────────────────────────────────────────────────────────

describe('migrations', () => {
  /**
   * A stand-in for an older schema: "version 0" called the cork `sealed: true|false`,
   * the name `title`, and kept CO₂ under `co2`. None of that passes the version-1 checks.
   * It is older than jar types, so it has no jarType: the app's own migration from
   * version 1 adds it.
   */
  function versionZero(): Doc {
    const v1 = doc();
    const v0 = structuredClone(v1);
    v0.schemaVersion = 0;
    delete v0.jarType;
    v0.title = v1.name;
    delete v0.name;
    v0.state.sealed = v1.state.seal === 'sealed';
    delete v0.state.seal;
    v0.state.pools.co2 = v1.state.pools.co2Ppm;
    delete v0.state.pools.co2Ppm;
    return v0;
  }

  const zeroToOne = (old: RawDocument): RawDocument => {
    const o = old as Doc;
    // Build the new document field by field, as a real migration must: never spread untrusted input.
    return {
      format: o.format,
      schemaVersion: 1,
      appVersion: o.appVersion,
      createdAt: o.createdAt,
      name: o.title,
      state: {
        simTimeMinutes: o.state.simTimeMinutes,
        placement: o.state.placement,
        seal: o.state.sealed === true ? 'sealed' : 'open',
        pools: {
          co2Ppm: o.state.pools.co2,
          o2Ppm: o.state.pools.o2Ppm,
          relativeHumidity: o.state.pools.relativeHumidity,
          soilWaterMm: o.state.pools.soilWaterMm,
          condensedWaterMl: o.state.pools.condensedWaterMl,
          mossBiomassGrams: o.state.pools.mossBiomassGrams,
          detritusGrams: o.state.pools.detritusGrams,
        },
        water: o.state.water,
        headspaceMl: o.state.headspaceMl,
        healthMemory: o.state.healthMemory,
        ledger: o.state.ledger,
        fauna: o.state.fauna,
      },
    };
  };

  it('runs before validation: an old document that the checks would refuse loads once migrated', () => {
    const v0 = versionZero();
    // Unmigrated, the old shape is refused…
    expectRejected(edit(v0, ['schemaVersion'], 1), 'invalid', /is missing/);
    // …the app has no migration from 0 yet…
    expectRejected(v0, 'unknownVersion');
    // …and with one, it loads exactly as the current save does, after the app's own 1 → 2.
    const seen: number[] = [];
    const result = jarValidator.read(JSON.stringify(v0), 'file', {
      migrations: {
        ...MIGRATIONS,
        0: (old) => {
          seen.push((old as Doc).schemaVersion as number);
          return zeroToOne(old);
        },
      },
    });
    expect(seen).toEqual([0]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.migrations).toBe(2);
    expect(result.saved.name).toBe('Test jar');
    expect(result.saved.jar.state).toEqual(living.state);
  });

  it('still validates what a migration produces', () => {
    const v0 = versionZero();
    const sloppy = (old: RawDocument): RawDocument => {
      const next = zeroToOne(old) as Doc;
      next.state.pools.co2Ppm = '1000';
      return next;
    };
    const result = jarValidator.read(JSON.stringify(v0), 'file', { migrations: { ...MIGRATIONS, 0: sloppy } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.detail).toMatch(/co2Ppm must be a finite number/);
  });

  it('never throws, even when a migration does', () => {
    const result = jarValidator.read(JSON.stringify(versionZero()), 'file', {
      migrations: {
        0: () => {
          throw new Error('boom');
        },
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toBe('damaged');
      expect(result.message).toBe(DAMAGED);
      expect(result.detail).toMatch(/boom/);
    }
  });

  it('refuses a migration that changes the format or stops short of the current version', () => {
    const stopsShort = jarValidator.read(JSON.stringify(versionZero()), 'file', {
      migrations: { 0: zeroToOne, 1: (old) => ({ ...(migrateOneToTwo(old) as Doc), schemaVersion: 1 }) },
    });
    expect(stopsShort.ok).toBe(false);
    if (!stopsShort.ok) expect(stopsShort.problem).toBe('unknownVersion');
    const changesFormat = jarValidator.read(JSON.stringify(versionZero()), 'file', {
      migrations: { ...MIGRATIONS, 0: (old) => ({ ...(zeroToOne(old) as Doc), format: 'something-else' }) },
    });
    expect(changesFormat.ok).toBe(false);
    if (!changesFormat.ok) expect(changesFormat.problem).toBe('notAJar');
  });
});
