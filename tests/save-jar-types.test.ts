/**
 * Jar types in saved jars (schema version 2). The jar type is a header field;
 * a version-1 file, written before there were jar types, is a classic moss
 * jar. Every other field is checked against its own jar type's limits, a file
 * whose contents belong to another kind of jar is refused, and so is a kind of
 * jar this app does not have, with a message saying so.
 */
import { describe, expect, it } from 'vitest';
import reference from './fixtures/classic-0.5.2-reference.json';
import DESERT_061 from './fixtures/desert-0.6.1.jar.json?raw';
import { shelterFor } from '../src/render/habitat';
import { SAVE_MESSAGES, jarDocument, jarValidator, savedFluxNames, type ReadResult } from '../src/save/jarFile';
import { importFile, startup } from '../src/save/session';
import { SAVE_KEYS, type StorageLike } from '../src/save/storage';
import { ALPINE_JAR, CLASSIC_JAR, DESERT_JAR } from '../src/simulation/jarTypes';
import { freshJar, play, pour, running, saveDoc, saveText, type Running } from './save-harness';
import type { JarHost } from '../src/save/session';
import type { LiveJar } from '../src/save/jarFile';

type Doc = Record<string, any>;

const DAMAGED = 'This jar file looks damaged and couldn’t be opened.';

function read(input: Doc | string): ReadResult {
  return jarValidator.read(typeof input === 'string' ? input : JSON.stringify(input), 'file');
}

function expectRejected(input: Doc, problem: string, detail?: RegExp): void {
  const result = read(input);
  expect(result.ok, 'the save should have been refused').toBe(false);
  if (result.ok) return;
  expect(result.problem).toBe(problem);
  expect(result.message).toBe(SAVE_MESSAGES[result.problem]);
  if (detail) expect(result.detail).toMatch(detail);
}

/** A desert jar a day and a half on, its woodlouse in or near its burrow. */
function desertJar(): Running {
  const jar = freshJar({ jarType: 'desert' });
  play(jar, 36, 60, 1);
  return jar;
}

/** An alpine jar a day and a half on, as the app starts one: sealed, by a window. */
function alpineJar(): Running {
  const jar = freshJar({ jarType: 'alpine' });
  play(jar, 36, 60, 1);
  return jar;
}

/** The same jar with one value changed. */
function edited(base: Doc, path: ReadonlyArray<string | number>, value: unknown): Doc {
  const copy = structuredClone(base);
  let node: any = copy;
  for (const key of path.slice(0, -1)) node = node[key];
  const last = path[path.length - 1] as string | number;
  if (value === undefined) delete node[last];
  else node[last] = value;
  return copy;
}

class MemoryStorage implements StorageLike {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

class Host implements JarHost {
  jar: Running;
  constructor(jar: Running) {
    this.jar = jar;
  }
  current(): LiveJar {
    return this.jar;
  }
  name(): string {
    return 'Running jar';
  }
  pause(): void {}
  install(live: LiveJar): void {
    this.jar = running(live);
  }
}

describe('saves written before jar types', () => {
  /** A real save from version 0.5.2 (tests/fixtures), as a version-1 file. */
  const v1 = {
    format: 'latimers-jar',
    schemaVersion: 1,
    appVersion: '0.5.2',
    createdAt: '2026-12-01T09:00:00.000Z',
    name: 'Kitchen jar',
    state: reference.save,
  };

  it('migrate to a classic moss jar, which saves again with exactly the same state', () => {
    const result = read(v1);
    if (!result.ok) throw new Error(result.detail);
    expect(result.migrations).toBe(1);
    expect(result.saved.name).toBe('Kitchen jar');
    expect(result.saved.appVersion).toBe('0.5.2');
    const { state } = result.saved.jar;
    expect(state.jarType).toBe('classic');
    expect(state.mossBiomassGrams).toBeGreaterThan(0);
    expect([state.succulentDryGrams, state.succulentWaterGrams, state.storedAcidUmol]).toEqual([0, 0, 0]);
    const again = jarDocument(result.saved.jar, { name: 'Kitchen jar', createdAt: new Date(0) });
    expect(again.jarType).toBe('classic');
    expect(again.schemaVersion).toBe(2);
    expect(JSON.stringify(again.state)).toBe(JSON.stringify(reference.save));
  });

  it('migrate from the autosave and the save slots too, before they are checked', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEYS.autosave, JSON.stringify(v1));
    const launch = startup(storage, false);
    expect(launch.notice).toBeNull();
    expect(launch.live?.state.jarType).toBe('classic');
  });

  it('are always moss jars: a jarType in a version-1 file is replaced, not trusted', () => {
    const result = read({ ...v1, jarType: 'desert' });
    if (!result.ok) throw new Error(result.detail);
    expect(result.saved.jar.state.jarType).toBe('classic');
  });

  it('still have every field checked: a damaged old file is refused', () => {
    expectRejected(edited(v1, ['state', 'pools', 'co2Ppm'], -5), 'invalid', /co2Ppm = -5 is outside/);
  });
});

describe('saves written by earlier versions with jar types', () => {
  it('load as they were saved: a desert jar from 0.6.1 needs no migration, and saves again unchanged', () => {
    const original = JSON.parse(DESERT_061);
    expect([original.appVersion, original.schemaVersion, original.jarType]).toEqual(['0.6.1', 2, 'desert']);
    const result = read(DESERT_061);
    if (!result.ok) throw new Error(result.detail);
    expect(result.migrations).toBe(0);
    expect(result.saved.appVersion).toBe('0.6.1');
    expect(result.saved.jar.state.jarType).toBe('desert');
    const again = jarDocument(result.saved.jar, { name: original.name, createdAt: new Date(original.createdAt) });
    expect(JSON.stringify(again.state)).toBe(JSON.stringify(original.state));
  });
});

describe('the jar type', () => {
  it('is written in the header, and a moss jar keeps the state every earlier version wrote', () => {
    const classic = saveDoc(freshJar());
    expect(Object.keys(classic)).toEqual(['format', 'schemaVersion', 'appVersion', 'createdAt', 'name', 'jarType', 'state']);
    expect(classic.jarType).toBe('classic');
    expect(Object.keys(classic.state.pools)).toEqual([
      'co2Ppm',
      'o2Ppm',
      'relativeHumidity',
      'soilWaterMm',
      'condensedWaterMl',
      'mossBiomassGrams',
      'detritusGrams',
    ]);
    expect(Object.keys(classic.state.ledger.boundary)).toEqual(Object.keys(reference.save.ledger.boundary));
    expect(savedFluxNames(CLASSIC_JAR)).toHaveLength(13);
  });

  it('decides the shape of a desert jar: its own pools, its own reaction totals, one woodlouse and no springtails', () => {
    const desert = saveDoc(desertJar());
    expect(desert.jarType).toBe('desert');
    expect(Object.keys(desert.state.pools)).toEqual([
      'co2Ppm',
      'o2Ppm',
      'relativeHumidity',
      'soilWaterMm',
      'condensedWaterMl',
      'detritusGrams',
      'succulentDryGrams',
      'succulentWaterGrams',
      'storedAcidUmol',
    ]);
    const boundary = Object.keys(desert.state.ledger.boundary);
    expect(boundary).toEqual(savedFluxNames(DESERT_JAR));
    expect(boundary).toContain('camUptake');
    expect(boundary).toContain('transpiration');
    expect(boundary).not.toContain('photosynthesis');
    expect(desert.state.fauna.isopods).toHaveLength(1);
    expect(desert.state.fauna.springtails).toHaveLength(0);
  });

  it('refuses a kind of jar this app does not have, and says so', () => {
    const base = saveDoc(freshJar());
    for (const unknown of ['tropical', 'Alpine', 'Classic', 'DESERT', '', 'toString', 'constructor', 'hasOwnProperty']) {
      expectRejected(edited(base, ['jarType'], unknown), 'unknownJarType', /is not a kind of jar this app has/);
    }
    expect(SAVE_MESSAGES.unknownJarType).toBe(
      'This jar file is for a kind of jar this version of the app doesn’t have, so it couldn’t be opened.',
    );
    expect(SAVE_MESSAGES.unknownJarType).not.toBe(DAMAGED);
  });

  it('must be text, and a version-2 file must have one', () => {
    const base = saveDoc(freshJar());
    for (const bad of [42, null, true, ['desert'], { id: 'desert' }]) {
      expectRejected(edited(base, ['jarType'], bad), 'invalid', /jarType must be text/);
    }
    expectRejected(edited(base, ['jarType'], undefined), 'invalid', /jar\.jarType is missing/);
  });

  it('must match what the file holds: a moss jar called a desert jar is refused, and the reverse', () => {
    const classic = saveDoc(freshJar());
    const desert = saveDoc(desertJar());
    expectRejected(edited(classic, ['jarType'], 'desert'), 'invalid', /mossBiomassGrams belongs to a jar with a moss plant, not a desert jar/);
    expectRejected(edited(desert, ['jarType'], 'classic'), 'invalid', /succulentDryGrams belongs to a jar with a succulent plant, not a classic moss jar/);
  });

  it('refuses another plant’s pools or reaction totals, even when zero', () => {
    const classic = saveDoc(freshJar());
    const desert = saveDoc(desertJar());
    expectRejected(edited(desert, ['state', 'pools', 'mossBiomassGrams'], 0), 'invalid', /pools\.mossBiomassGrams belongs to a jar with a moss plant/);
    expectRejected(edited(desert, ['state', 'ledger', 'boundary', 'photosynthesis'], 0), 'invalid', /boundary\.photosynthesis belongs/);
    expectRejected(edited(classic, ['state', 'pools', 'storedAcidUmol'], 0), 'invalid', /pools\.storedAcidUmol belongs to a jar with a succulent plant/);
    expectRejected(edited(classic, ['state', 'ledger', 'boundary', 'camUptake'], 0), 'invalid', /boundary\.camUptake belongs/);
  });

  it('requires every field of its own kind of jar', () => {
    const desert = saveDoc(desertJar());
    for (const key of ['succulentDryGrams', 'succulentWaterGrams', 'storedAcidUmol']) {
      expectRejected(edited(desert, ['state', 'pools', key], undefined), 'invalid', new RegExp(`pools\\.${key} is missing`));
    }
    for (const key of ['camUptake', 'acidFixation', 'succulentUptake', 'succulentRespiration', 'succulentSenescence', 'rootUptake', 'transpiration']) {
      expectRejected(edited(desert, ['state', 'ledger', 'boundary', key], undefined), 'invalid', new RegExp(`boundary\\.${key} is missing`));
    }
  });
});

describe('a desert jar is checked against the desert jar’s limits', () => {
  const base = (): Doc => saveDoc(desertJar());

  it('loads as it was saved', () => {
    const result = read(base());
    if (!result.ok) throw new Error(result.detail);
    expect(result.saved.jar.state.jarType).toBe('desert');
    expect(result.saved.jar.state.mossBiomassGrams).toBe(0);
  });

  it('refuses more water than sand and gravel hold, though a moss jar’s peat would hold it', () => {
    const limit = DESERT_JAR.saturationMm;
    expect(limit).toBeLessThan(CLASSIC_JAR.saturationMm);
    const value = (limit + CLASSIC_JAR.saturationMm) / 2;
    // The limit is the desert's saturation, ≈ 27.9 mm (the moss jar's is 50 mm).
    expectRejected(edited(base(), ['state', 'pools', 'soilWaterMm'], value), 'invalid', new RegExp(`soilWaterMm = ${value} is outside 0 … ${Math.floor(limit)}\\.`));
  });

  it('refuses a woodlouse count other than the one it starts with, and any springtails', () => {
    const doc = base();
    const two = edited(doc, ['state', 'fauna', 'isopods'], [doc.state.fauna.isopods[0], { ...doc.state.fauna.isopods[0], id: 1 }]);
    expectRejected(two, 'invalid', /lists 2 woodlice, but living and drowned together must be the 1/);
    const moss = saveDoc(freshJar());
    const withSpringtail = edited(doc, ['state', 'fauna', 'springtails'], [moss.state.fauna.springtails[0]]);
    expectRejected(withSpringtail, 'invalid', /lists 1 springtails, but living and drowned together must be the 0/);
  });

  it('refuses more water in the succulent’s leaves than they hold, and a negative acid store', () => {
    const doc = base();
    const full = doc.state.pools.succulentDryGrams * 12.4;
    expectRejected(edited(doc, ['state', 'pools', 'succulentWaterGrams'], full), 'invalid', /exceeds the .* g its leaves hold/);
    expectRejected(edited(doc, ['state', 'pools', 'storedAcidUmol'], -1), 'invalid', /storedAcidUmol = -1 is outside/);
  });

  it('keeps a sheltering woodlouse inside its burrow', () => {
    const doc = base();
    const shelter = shelterFor(DESERT_JAR)!;
    const sheltering = edited(
      edited(edited(doc, ['state', 'fauna', 'isopods', 0, 'mode'], 'sheltering'), ['state', 'fauna', 'isopods', 0, 'wall'], 0),
      ['state', 'fauna', 'isopods', 0, 'y'],
      shelter.burrowFloor,
    );
    const inside = edited(sheltering, ['state', 'fauna', 'isopods', 0, 'x'], shelter.restX);
    const result = read(inside);
    // The ledger and everything else still hold, so only the woodlouse is being judged.
    if (!result.ok) throw new Error(result.detail);
    expectRejected(edited(sheltering, ['state', 'fauna', 'isopods', 0, 'x'], 2), 'invalid', /x 2 is outside the burrow/);
    expectRejected(edited(inside, ['state', 'fauna', 'isopods', 0, 'y'], 0.5), 'invalid', /y 0.5 is outside the burrow/);
  });

  it('does not let a moss jar’s pill bug shelter in a burrow it does not have', () => {
    const moss = saveDoc(freshJar());
    for (const mode of ['sheltering', 'emerging', 'retreating']) {
      expectRejected(edited(moss, ['state', 'fauna', 'isopods', 0, 'mode'], mode), 'invalid', /mode must be one of/);
    }
  });
});

describe('an alpine jar is checked against the alpine jar’s limits', () => {
  const base = (): Doc => saveDoc(alpineJar());

  it('saves and loads as it was, its cushion plant in the moss pool and its springtails as they were', () => {
    const jar = alpineJar();
    const text = saveText(jar, 'Cold one');
    const result = read(text);
    if (!result.ok) throw new Error(result.detail);
    const { state } = result.saved.jar;
    expect(state.jarType).toBe('alpine');
    expect(state.mossBiomassGrams).toBeGreaterThan(0);
    expect([state.succulentDryGrams, state.succulentWaterGrams, state.storedAcidUmol]).toEqual([0, 0, 0]);
    expect(result.saved.jar.fauna.isopods).toHaveLength(0);
    expect(result.saved.jar.fauna.springtails).toHaveLength(ALPINE_JAR.animals.springtails);
    expect(JSON.parse(text).state).toEqual(jarDocument(result.saved.jar, { name: 'Cold one', createdAt: new Date(0) }).state);
    const boundary = Object.keys(JSON.parse(text).state.ledger.boundary);
    expect(boundary).toEqual(savedFluxNames(ALPINE_JAR));
    expect(boundary).toContain('photosynthesis');
    expect(boundary).not.toContain('camUptake');
  });

  it('opens into a running jar of another type as an alpine jar, and saves again to the same file', async () => {
    const text = saveText(alpineJar(), 'Cold one');
    const host = new Host(desertJar());
    const result = await importFile(host, new Blob([text], { type: 'application/json' }));
    expect(result.ok).toBe(true);
    expect(host.jar.state.jarType).toBe('alpine');
    expect(host.jar.world.isopods).toHaveLength(0);
    expect(host.jar.world.springtails).toHaveLength(36);
    expect(saveText(host.jar, 'Cold one')).toBe(text);
  });

  it('refuses more water than its grit and gravel hold, though a moss jar’s peat would hold it', () => {
    const limit = ALPINE_JAR.saturationMm;
    expect(limit).toBeLessThan(CLASSIC_JAR.saturationMm);
    const value = (limit + CLASSIC_JAR.saturationMm) / 2;
    // The limit is the alpine jar's saturation, ≈ 31.5 mm (the moss jar's is 50 mm).
    expectRejected(edited(base(), ['state', 'pools', 'soilWaterMm'], value), 'invalid', new RegExp(`soilWaterMm = ${value} is outside 0 … ${Math.floor(limit)}\\.`));
  });

  it('refuses any woodlice or pill bugs, and any springtail count but its 36', () => {
    const doc = base();
    const moss = saveDoc(freshJar());
    expectRejected(edited(doc, ['state', 'fauna', 'isopods'], [moss.state.fauna.isopods[0]]), 'invalid', /lists 1 woodlice, but living and drowned together must be the 0/);
    expectRejected(
      edited(doc, ['state', 'fauna', 'springtails'], doc.state.fauna.springtails.slice(0, 30)),
      'invalid',
      /lists 30 springtails, but living and drowned together must be the 36/,
    );
  });

  it('keeps each springtail in its own home: the alpine jar has its own split between surface, soil and glass', () => {
    const doc = base();
    const homes: string[] = doc.state.fauna.springtails.map((st: Doc) => st.home);
    expect(homes.filter((h) => h === 'surface')).toHaveLength(14);
    expect(homes.filter((h) => h === 'soil')).toHaveLength(16);
    expect(homes.filter((h) => h === 'glass')).toHaveLength(6);
    const index = homes.indexOf('soil');
    expectRejected(edited(doc, ['state', 'fauna', 'springtails', index, 'home'], 'surface'), 'invalid', new RegExp(`home must be "soil" for springtail ${index}`));
  });

  it('judges the springtails’ health by its own oxygen bands, not the moss jar’s', () => {
    const alpine = base();
    const moss = saveDoc(freshJar());
    const healthy = (doc: Doc, o2Ppm: number): Doc => edited(edited(doc, ['state', 'pools', 'o2Ppm'], o2Ppm), ['state', 'healthMemory'], 'optimal');
    // At 11 % O₂ the moss jar's animals must be still (below 12 %), the alpine jar's need not be
    // (below 10 %): the alpine file passes that check and fails only its ledger, as O₂ was edited.
    expectRejected(healthy(moss, 110_000), 'invalid', /healthMemory "optimal" is impossible with O₂ at 110000 ppm \(at least "hypoxic_torpor"\)/);
    const result = read(healthy(alpine, 110_000));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.detail).not.toMatch(/healthMemory/);
      expect(result.detail).toMatch(/ledger/);
    }
    expectRejected(healthy(alpine, 95_000), 'invalid', /healthMemory "optimal" is impossible with O₂ at 95000 ppm \(at least "hypoxic_torpor"\)/);
    expectRejected(
      edited(edited(alpine, ['state', 'pools', 'o2Ppm'], 12_000), ['state', 'healthMemory'], 'hypoxic_torpor'),
      'invalid',
      /healthMemory "hypoxic_torpor" is impossible with O₂ at 12000 ppm \(at least "lethal_anoxia"\)/,
    );
  });

  it('must match what the file holds: a moss or desert jar called an alpine jar is refused, and the reverse', () => {
    const moss = saveDoc(freshJar());
    const desert = saveDoc(desertJar());
    const alpine = base();
    // The moss jar's 32 mm of soil water is more than the alpine jar's grit and gravel hold.
    expectRejected(edited(moss, ['jarType'], 'alpine'), 'invalid', /soilWaterMm = 32 is outside 0 … 31\./);
    const drier = edited(edited(moss, ['jarType'], 'alpine'), ['state', 'pools', 'soilWaterMm'], 9);
    expectRejected(drier, 'invalid', /lists 2 woodlice, but living and drowned together must be the 0/);
    expectRejected(edited(desert, ['jarType'], 'alpine'), 'invalid', /succulentDryGrams belongs to a jar with a succulent plant, not an alpine jar/);
    expectRejected(edited(alpine, ['jarType'], 'classic'), 'invalid', /lists 0 pill bugs, but living and drowned together must be the 2/);
    expectRejected(edited(alpine, ['jarType'], 'desert'), 'invalid', /mossBiomassGrams belongs to a jar with a moss plant, not a desert jar/);
  });

  it('refuses a burrow it does not have: no springtail or woodlouse can shelter in it', () => {
    expect(shelterFor(ALPINE_JAR)).toBeNull();
    expect(ALPINE_JAR.animals.isopods).toBe(0);
  });
});

describe('opening a jar of another type', () => {
  it('loads a desert file into a moss jar as a desert jar, and a moss file into a desert jar as a moss jar', async () => {
    const desertText = saveText(desertJar(), 'Dry one');
    const mossJar = freshJar();
    pour(mossJar, 20);
    const mossText = saveText(mossJar, 'Wet one');

    const host = new Host(freshJar());
    const first = await importFile(host, new Blob([desertText], { type: 'application/json' }));
    expect(first.ok).toBe(true);
    expect(host.jar.state.jarType).toBe('desert');
    expect(host.jar.world.isopods).toHaveLength(1);
    expect(host.jar.world.springtails).toHaveLength(0);

    const second = await importFile(host, new Blob([mossText], { type: 'application/json' }));
    expect(second.ok).toBe(true);
    expect(host.jar.state.jarType).toBe('classic');
    expect(host.jar.world.springtails).toHaveLength(30);
  });

  it('leaves the running jar untouched when the file’s jar type is unknown', async () => {
    const desert = desertJar();
    const host = new Host(desert);
    const before = saveText(desert);
    const doc = saveDoc(freshJar());
    doc.jarType = 'tropical';
    const result = await importFile(host, new Blob([JSON.stringify(doc)], { type: 'application/json' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe(SAVE_MESSAGES.unknownJarType);
    expect(host.jar).toBe(desert);
    expect(saveText(host.jar)).toBe(before);
  });
});
