/**
 * Keeping jars in the browser and moving them in and out of the app: the
 * autosave and its launch, three save slots, export and import, and the
 * guarantees around them — atomic writes, all-or-nothing loads, and one
 * validator for every source.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clockOf } from '../src/simulation/engine';
import { SAVE_MESSAGES, captureJar, jarValidator, serializeJar, type LiveJar } from '../src/save/jarFile';
import { SCHEMA_VERSION } from '../src/save/schema';
import {
  AUTOSAVE_INTERVAL_MS,
  SAVE_KEYS,
  STORAGE_MESSAGES,
  autosave,
  deleteSlot,
  listSlots,
  readSlot,
  writeJar,
  type StorageLike,
} from '../src/save/storage';
import { Autosaver, exportJar, importFile, loadSlot, loadText, saveToSlot, startup, type JarHost } from '../src/save/session';
import { fingerprint, freshJar, play, pour, running, saveDoc, saveText, toggleSeal, type Running } from './save-harness';

/** localStorage in memory, with a quota (counted in UTF-16 units, as browsers do) and failures on demand. */
class MemoryStorage implements StorageLike {
  readonly items = new Map<string, string>();
  quota = Number.POSITIVE_INFINITY;
  refuse: Error | null = null;
  writes = 0;

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.refuse) throw this.refuse;
    let used = key.length + value.length;
    for (const [k, v] of this.items) if (k !== key) used += k.length + v.length;
    if (used > this.quota) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this.items.set(key, value);
    this.writes++;
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  used(): number {
    let used = 0;
    for (const [k, v] of this.items) used += k.length + v.length;
    return used;
  }
}

/** The running app, as the save system sees it. */
class FakeHost implements JarHost {
  jar: Running;
  jarName: string;
  playing = true;
  readonly calls: string[] = [];

  constructor(jar: Running, name = 'Kitchen jar') {
    this.jar = jar;
    this.jarName = name;
  }

  current(): LiveJar {
    return this.jar;
  }

  name(): string {
    return this.jarName;
  }

  pause(): void {
    this.calls.push('pause');
    this.playing = false;
  }

  install(live: LiveJar, name: string): void {
    this.calls.push('install');
    this.jar = running(live);
    this.jarName = name;
  }
}

function grownJar(days = 20): Running {
  const jar = freshJar();
  play(jar, days, 1440, 1 / 60);
  return jar;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// ─── Launch ──────────────────────────────────────────────────────────────────

describe('launch', () => {
  it('carries on with the autosaved jar, bit for bit', () => {
    const storage = new MemoryStorage();
    const jar = grownJar();
    expect(autosave(storage, captureJar(jar), { name: 'Kitchen jar' }).ok).toBe(true);
    const start = startup(storage, false);
    expect(start.notice).toBeNull();
    expect(start.autosave).toBe('on');
    expect(start.name).toBe('Kitchen jar');
    expect(start.live).not.toBeNull();
    if (start.live) expect(fingerprint(running(start.live))).toBe(fingerprint(jar));
  });

  it('starts a fresh jar when nothing is saved, and when the browser refuses storage', () => {
    const empty = startup(new MemoryStorage(), false);
    expect(empty.live).toBeNull();
    expect(empty.notice).toBeNull();
    expect(empty.autosave).toBe('on');
    const refused = startup(null, false);
    expect(refused.live).toBeNull();
    expect(refused.autosave).toBe('unavailable');
  });

  it('leaves the saved jar alone when the page opens a jar described in its address', () => {
    const storage = new MemoryStorage();
    autosave(storage, captureJar(grownJar()), { name: 'Mine' });
    const before = storage.getItem(SAVE_KEYS.autosave);
    const start = startup(storage, true);
    expect(start.live).toBeNull();
    expect(start.autosave).toBe('shared');
    const autosaver = new Autosaver({ storage, host: new FakeHost(freshJar()), mode: start.autosave });
    autosaver.markChanged();
    expect(autosaver.flush()).toBeNull();
    expect(storage.getItem(SAVE_KEYS.autosave)).toBe(before);
  });

  it('moves a corrupt autosave aside, starts a fresh jar and raises the notice once', () => {
    const tampered = saveDoc(grownJar());
    tampered.state.pools.co2Ppm = -5;
    const newer = saveDoc(grownJar());
    newer.schemaVersion = SCHEMA_VERSION + 1;
    const corrupt = [
      'not json {',
      '',
      JSON.stringify(tampered),
      JSON.stringify(newer),
      '{"format":"latimers-jar","schemaVersion":1}',
      'x'.repeat(2_000_000),
    ];
    for (const raw of corrupt) {
      const storage = new MemoryStorage();
      storage.setItem(SAVE_KEYS.autosave, raw);
      const start = startup(storage, false);
      expect(start.live).toBeNull();
      expect(start.notice).not.toBeNull();
      expect(start.notice?.message).toBe(SAVE_MESSAGES[start.notice?.problem ?? 'damaged']);
      expect(start.backedUp).toBe(true);
      expect(start.autosave).toBe('on');
      // Moved, not deleted: the backup holds exactly what was there.
      expect(storage.getItem(SAVE_KEYS.autosaveBackup)).toBe(raw);
      expect(storage.getItem(SAVE_KEYS.autosave)).toBeNull();
      // The next launch is an ordinary fresh start: the notice is not raised again.
      const again = startup(storage, false);
      expect(again.notice).toBeNull();
      expect(again.live).toBeNull();
      expect(storage.getItem(SAVE_KEYS.autosaveBackup)).toBe(raw);
    }
  });

  it('keeps a corrupt autosave where it is, and holds autosave, when there is no room to move it aside', () => {
    const storage = new MemoryStorage();
    const raw = `${saveText(grownJar()).slice(0, -1)}`; // truncated: invalid JSON
    storage.setItem(SAVE_KEYS.autosave, raw);
    storage.quota = storage.used() + 10;
    const start = startup(storage, false);
    expect(start.live).toBeNull();
    expect(start.notice?.problem).toBe('damaged');
    expect(start.backedUp).toBe(false);
    expect(start.autosave).toBe('held');
    expect(storage.getItem(SAVE_KEYS.autosave)).toBe(raw);
    expect(storage.getItem(SAVE_KEYS.autosaveBackup)).toBeNull();
    // Autosave stays off this session, so the unreadable save is never overwritten.
    storage.quota = Number.POSITIVE_INFINITY;
    const autosaver = new Autosaver({ storage, host: new FakeHost(freshJar()), mode: start.autosave });
    autosaver.markChanged();
    expect(autosaver.flush()).toBeNull();
    expect(storage.getItem(SAVE_KEYS.autosave)).toBe(raw);
  });
});

// ─── Writing ─────────────────────────────────────────────────────────────────

describe('atomic writes', () => {
  it('leaves the previous autosave untouched when the browser has no room for the new one', () => {
    const storage = new MemoryStorage();
    const first = grownJar(5);
    expect(autosave(storage, captureJar(first), { name: 'First' }).ok).toBe(true);
    const before = storage.getItem(SAVE_KEYS.autosave);
    // Room for nothing more than a scrap: the new save cannot fit.
    storage.quota = 1000;
    const result = autosave(storage, captureJar(grownJar(40)), { name: 'A longer jar name' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toBe('full');
      expect(result.message).toBe(STORAGE_MESSAGES.full);
      expect(result.detail).toMatch(/QuotaExceededError/);
    }
    expect(storage.getItem(SAVE_KEYS.autosave)).toBe(before);
  });

  it('reports a browser that refuses storage altogether, kindly', () => {
    const storage = new MemoryStorage();
    storage.refuse = new DOMException('The operation is insecure.', 'SecurityError');
    const result = autosave(storage, captureJar(freshJar()), { name: 'Jar' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toBe('unavailable');
      expect(result.message).toBe(STORAGE_MESSAGES.unavailable);
    }
  });

  it('never stores a jar that would not read back', () => {
    const storage = new MemoryStorage();
    const jar = grownJar(5);
    autosave(storage, captureJar(jar), { name: 'Good' });
    const before = storage.getItem(SAVE_KEYS.autosave);
    const writes = storage.writes;
    const broken = captureJar({ ...jar, state: { ...jar.state, co2Ppm: Number.NaN } });
    const result = writeJar(storage, SAVE_KEYS.autosave, broken, { name: 'Broken' }, 'autosave');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem).toBe('unsaveable');
    expect(storage.writes).toBe(writes);
    expect(storage.getItem(SAVE_KEYS.autosave)).toBe(before);
  });
});

// ─── The autosaver ───────────────────────────────────────────────────────────

describe('autosaver', () => {
  it('saves every 30 real seconds while the jar changes, and not while it stands still', () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const host = new FakeHost(freshJar());
    const autosaver = new Autosaver({ storage, host, mode: 'on' });
    autosaver.start();
    expect(AUTOSAVE_INTERVAL_MS).toBe(30_000);

    autosaver.markChanged();
    vi.advanceTimersByTime(29_999);
    expect(storage.writes).toBe(0);
    vi.advanceTimersByTime(1);
    expect(storage.writes).toBe(1);
    expect(storage.getItem(SAVE_KEYS.autosave)).toBe(storage.items.get(SAVE_KEYS.autosave));

    // Paused: nothing changes, nothing is written.
    vi.advanceTimersByTime(90_000);
    expect(storage.writes).toBe(1);

    // Running again.
    play(host.jar, 10, 60, 1 / 60);
    autosaver.markChanged();
    vi.advanceTimersByTime(30_000);
    expect(storage.writes).toBe(2);
    const start = startup(storage, false);
    expect(start.live && fingerprint(running(start.live))).toBe(fingerprint(host.jar));

    autosaver.stop();
    autosaver.markChanged();
    vi.advanceTimersByTime(60_000);
    expect(storage.writes).toBe(2);
  });

  it('saves straight away when the page is hidden or left, if anything changed', () => {
    const storage = new MemoryStorage();
    const host = new FakeHost(freshJar());
    const autosaver = new Autosaver({ storage, host, mode: 'on' });
    expect(autosaver.flush()).toBeNull();
    pour(host.jar, 50);
    autosaver.markChanged();
    const result = autosaver.flush();
    expect(result?.ok).toBe(true);
    expect(autosaver.flush()).toBeNull();
    expect(storage.writes).toBe(1);
  });

  it('reports a failed autosave and tries again at the next chance', () => {
    const storage = new MemoryStorage();
    const host = new FakeHost(freshJar());
    const seen: boolean[] = [];
    const autosaver = new Autosaver({ storage, host, mode: 'on', onWrite: (result) => seen.push(result.ok) });
    storage.refuse = new DOMException('full', 'QuotaExceededError');
    autosaver.markChanged();
    expect(autosaver.flush()?.ok).toBe(false);
    storage.refuse = null;
    expect(autosaver.flush()?.ok).toBe(true);
    expect(seen).toEqual([false, true]);
  });
});

// ─── Slots ───────────────────────────────────────────────────────────────────

describe('save slots', () => {
  it('saves, lists, loads, overwrites and deletes three named slots', () => {
    const storage = new MemoryStorage();
    expect(listSlots(storage).map((s) => s.kind)).toEqual(['empty', 'empty', 'empty']);

    const kitchen = new FakeHost(grownJar(12), 'Kitchen jar');
    const at = new Date('2026-12-06T10:42:00Z');
    expect(saveToSlot(kitchen, storage, 1, at).ok).toBe(true);
    const window = new FakeHost(grownJar(3), 'Window jar');
    expect(saveToSlot(window, storage, 2).ok).toBe(true);

    const [one, two, three] = listSlots(storage);
    expect(one?.kind).toBe('saved');
    if (one?.kind === 'saved') {
      expect(one.name).toBe('Kitchen jar');
      expect(one.day).toBe(clockOf(kitchen.jar.state.simTimeMinutes).day);
      expect(one.day).toBe(13);
      expect(one.savedAt).toBe('2026-12-06T10:42:00.000Z');
    }
    expect(two?.kind === 'saved' && two.name).toBe('Window jar');
    expect(three?.kind).toBe('empty');

    // Load slot 1 into an app running something else: paused first, then swapped in.
    const app = new FakeHost(freshJar(), 'Something else');
    const loaded = loadSlot(app, storage, 1);
    expect(loaded).toEqual({ ok: true, name: 'Kitchen jar' });
    expect(app.calls).toEqual(['pause', 'install']);
    expect(app.playing).toBe(false);
    expect(fingerprint(app.jar)).toBe(fingerprint(kitchen.jar));
    expect(app.jarName).toBe('Kitchen jar');

    // Overwrite slot 2 with the loaded jar under a new name.
    app.jarName = 'Renamed';
    expect(saveToSlot(app, storage, 2).ok).toBe(true);
    const overwritten = readSlot(storage, 2);
    expect(overwritten.kind === 'saved' && overwritten.name).toBe('Renamed');

    expect(deleteSlot(storage, 2)).toBe(true);
    expect(readSlot(storage, 2).kind).toBe('empty');
    expect(readSlot(storage, 1).kind).toBe('saved');
  });

  it('shows a damaged slot as damaged, and loading it changes nothing', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEYS.slot(3), '{"format":"latimers-jar","schemaVersion":1,"name":"oops"}');
    const slot = readSlot(storage, 3);
    expect(slot.kind).toBe('damaged');
    if (slot.kind === 'damaged') expect(slot.failure.message).toBe('This jar file looks damaged and couldn’t be opened.');

    const app = new FakeHost(grownJar(4));
    const before = fingerprint(app.jar);
    const jar = app.jar;
    const result = loadSlot(app, storage, 3);
    expect(result.ok).toBe(false);
    expect(app.calls).toEqual([]);
    expect(app.playing).toBe(true);
    expect(app.jar).toBe(jar);
    expect(fingerprint(app.jar)).toBe(before);
  });

  it('says so kindly if a slot was emptied before it could be loaded', () => {
    const app = new FakeHost(freshJar());
    const result = loadSlot(app, new MemoryStorage(), 2);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toBe('missing');
      expect(result.message).toBe('There’s no jar saved there any more.');
    }
    expect(app.calls).toEqual([]);
  });
});

// ─── Import and export ───────────────────────────────────────────────────────

describe('export and import', () => {
  it('exports the running jar as an indented file named after it, which imports back exactly', async () => {
    const jar = grownJar(8);
    toggleSeal(jar);
    pour(jar, 100);
    const exporter = new FakeHost(jar, 'Sam’s Café jar!');
    const file = exportJar(exporter, new Date('2026-12-06T10:42:00Z'));
    expect(file.ok).toBe(true);
    if (!file.ok) return;
    expect(file.fileName).toBe('sams-cafe-jar.jar.json');
    expect(file.name).toBe('Sam’s Café jar!');
    expect(file.text).toMatch(/^\{\n {2}"format": "latimers-jar",\n {2}"schemaVersion": 2,/);
    expect(exporter.calls).toEqual([]);

    const importer = new FakeHost(freshJar(), 'Other');
    const result = await importFile(importer, new Blob([file.text], { type: 'application/json' }));
    expect(result).toEqual({ ok: true, name: 'Sam’s Café jar!' });
    expect(importer.calls).toEqual(['pause', 'install']);
    expect(fingerprint(importer.jar)).toBe(fingerprint(jar));
  });

  it('a failed import leaves the running jar byte-identical, and still playing', async () => {
    const app = new FakeHost(grownJar(15));
    const jar = app.jar;
    const before = fingerprint(app.jar);
    const tampered = saveDoc(grownJar(2));
    tampered.state.fauna.isopods.pop();
    const newer = saveDoc(grownJar(2));
    newer.schemaVersion = 7;
    const bad: Blob[] = [
      new Blob(['this is not a jar']),
      new Blob(['{"format":"something-else","schemaVersion":1}']),
      new Blob([JSON.stringify(tampered)]),
      new Blob([JSON.stringify(newer)]),
      new Blob(['x'.repeat(1024 * 1024 + 1)]),
      new Blob([]),
    ];
    for (const file of bad) {
      const result = await importFile(app, file);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message.length).toBeLessThan(100);
    }
    expect(app.calls).toEqual([]);
    expect(app.playing).toBe(true);
    expect(app.jar).toBe(jar);
    expect(fingerprint(app.jar)).toBe(before);
  });

  it('loads text from any source only once it is fully validated', () => {
    const app = new FakeHost(freshJar());
    const result = loadText(app, saveText(grownJar(6), 'Pasted'), 'file');
    expect(result).toEqual({ ok: true, name: 'Pasted' });
    expect(app.calls).toEqual(['pause', 'install']);
  });
});

// ─── One validator ───────────────────────────────────────────────────────────

describe('one validator', () => {
  it('reads every source — file, slot and autosave — through the same function', async () => {
    const spy = vi.spyOn(jarValidator, 'read');
    const storage = new MemoryStorage();
    const host = new FakeHost(grownJar(3));

    // Writing: every save is read back through it before it is stored.
    saveToSlot(host, storage, 1);
    new Autosaver({ storage, host, mode: 'on' }).markChanged();
    autosave(storage, captureJar(host.jar), { name: 'Auto' });
    // Reading: a file, a slot and the autosave at launch.
    await importFile(new FakeHost(freshJar()), new Blob([serializeJar(captureJar(host.jar), { name: 'File' })]));
    loadSlot(new FakeHost(freshJar()), storage, 1);
    readSlot(storage, 1);
    startup(storage, false);

    const sources = new Set(spy.mock.calls.map((call) => call[1]));
    expect(sources).toEqual(new Set(['file', 'slot', 'autosave']));
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(6);
  });
});
