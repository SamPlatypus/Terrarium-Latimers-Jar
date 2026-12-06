/**
 * Latimer's Jar — keeping jars in the browser: the autosave and three named
 * save slots, in localStorage.
 *
 * Every read goes through jarValidator.read, exactly like an imported file:
 * our own storage is treated as untrusted too. Every write is atomic: the jar
 * is serialised and read back through the validator first, and only then
 * stored with a single setItem call, which either replaces the old value
 * completely or throws and leaves it as it was.
 */
import { clockOf } from '../simulation/engine';
import { jarValidator, serializeJar, type Jar, type ReadFailure, type SaveMeta, type SaveSource, type SavedJar } from './jarFile';

/** The subset of the Web Storage API used here (localStorage, or a stand-in in tests). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** While the jar is running it is autosaved this often (real milliseconds), and whenever the page is hidden or left. */
export const AUTOSAVE_INTERVAL_MS = 30_000;

export type SlotNumber = 1 | 2 | 3;
export const SLOT_NUMBERS: readonly SlotNumber[] = [1, 2, 3];

export const SAVE_KEYS = Object.freeze({
  autosave: 'latimers-jar:autosave',
  /** Where an autosave that could not be opened is moved, rather than deleted. */
  autosaveBackup: 'latimers-jar:autosave-unreadable',
  slot: (slot: SlotNumber): string => `latimers-jar:slot-${slot}`,
});

/** localStorage, or null where the browser refuses it (some private windows, sandboxed pages). */
export function browserStorage(): StorageLike | null {
  try {
    const storage = window.localStorage;
    storage.getItem(SAVE_KEYS.autosave); // throws where access is denied
    return storage;
  } catch {
    return null;
  }
}

// ─── Writing ─────────────────────────────────────────────────────────────────

export type StorageProblem = 'full' | 'unavailable' | 'unsaveable';

export const STORAGE_MESSAGES: Readonly<Record<StorageProblem, string>> = Object.freeze({
  full: 'Couldn’t save: this browser has no room left. Try deleting a save slot.',
  unavailable: 'This browser isn’t letting the app save here. Use Export to keep a copy of your jar.',
  unsaveable: 'Something went wrong, so this jar wasn’t saved.',
});

export type WriteResult =
  | { readonly ok: true; readonly saved: SavedJar; readonly bytes: number }
  | { readonly ok: false; readonly problem: StorageProblem; readonly message: string; readonly detail: string };

function isQuotaError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22;
  }
  return false;
}

function writeFailure(problem: StorageProblem, detail: string): WriteResult {
  return { ok: false, problem, message: STORAGE_MESSAGES[problem], detail };
}

/**
 * Serialise, validate, then write in one step. A save that would not read back
 * is never written, and a write the browser refuses leaves the previous save
 * untouched.
 */
export function writeJar(storage: StorageLike, key: string, jar: Jar, meta: SaveMeta, source: SaveSource): WriteResult {
  const text = serializeJar(jar, meta);
  const check = jarValidator.read(text, source);
  if (!check.ok) return writeFailure('unsaveable', `refused to store a ${source} that would not read back: ${check.detail}`);
  try {
    storage.setItem(key, text);
  } catch (error) {
    const detail = `${source}: the browser refused the write (${error instanceof Error ? `${error.name}: ${error.message}` : String(error)})`;
    return writeFailure(isQuotaError(error) ? 'full' : 'unavailable', detail);
  }
  return { ok: true, saved: check.saved, bytes: text.length };
}

function readKey(storage: StorageLike, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

// ─── The autosave ────────────────────────────────────────────────────────────

export function autosave(storage: StorageLike, jar: Jar, meta: SaveMeta): WriteResult {
  return writeJar(storage, SAVE_KEYS.autosave, jar, meta, 'autosave');
}

export interface Launch {
  /** The autosaved jar to carry on with, or null to start a fresh one. */
  readonly saved: SavedJar | null;
  /** Set when the autosave could not be opened: a fresh jar starts and the reason is shown once. */
  readonly notice: ReadFailure | null;
  /**
   * Whether that unreadable autosave was moved to SAVE_KEYS.autosaveBackup. If
   * the browser had no room even for the copy, it stays where it was and
   * autosaving must wait, or the next autosave would delete it.
   */
  readonly backedUp: boolean;
}

/** What to open at launch: the autosave if it reads cleanly, otherwise a fresh jar. */
export function launchJar(storage: StorageLike | null): Launch {
  const fresh: Launch = { saved: null, notice: null, backedUp: false };
  if (!storage) return fresh;
  const raw = readKey(storage, SAVE_KEYS.autosave);
  if (raw === null) return fresh;
  const result = jarValidator.read(raw, 'autosave');
  if (result.ok) return { saved: result.saved, notice: null, backedUp: false };
  // Move it aside, never delete it: copy it to the backup key, and only then clear the autosave.
  let backedUp = false;
  try {
    storage.setItem(SAVE_KEYS.autosaveBackup, raw);
    backedUp = true;
    storage.removeItem(SAVE_KEYS.autosave);
  } catch {
    /* No room for the copy: it stays under the autosave key (see Launch.backedUp). */
  }
  return { saved: null, notice: result, backedUp };
}

// ─── Slots ───────────────────────────────────────────────────────────────────

export type SlotInfo =
  | { readonly slot: SlotNumber; readonly kind: 'empty' }
  | {
      readonly slot: SlotNumber;
      readonly kind: 'saved';
      readonly name: string;
      /** The simulated day the jar had reached. */
      readonly day: number;
      /** When it was saved (ISO 8601). */
      readonly savedAt: string;
      readonly saved: SavedJar;
    }
  | { readonly slot: SlotNumber; readonly kind: 'damaged'; readonly failure: ReadFailure };

/** A slot, read and validated afresh. */
export function readSlot(storage: StorageLike, slot: SlotNumber): SlotInfo {
  const raw = readKey(storage, SAVE_KEYS.slot(slot));
  if (raw === null) return { slot, kind: 'empty' };
  const result = jarValidator.read(raw, 'slot');
  if (!result.ok) return { slot, kind: 'damaged', failure: result };
  const { saved } = result;
  return {
    slot,
    kind: 'saved',
    name: saved.name,
    day: clockOf(saved.jar.state.simTimeMinutes).day,
    savedAt: saved.createdAt,
    saved,
  };
}

export function listSlots(storage: StorageLike): SlotInfo[] {
  return SLOT_NUMBERS.map((slot) => readSlot(storage, slot));
}

export function saveSlot(storage: StorageLike, slot: SlotNumber, jar: Jar, meta: SaveMeta): WriteResult {
  return writeJar(storage, SAVE_KEYS.slot(slot), jar, meta, 'slot');
}

export function deleteSlot(storage: StorageLike, slot: SlotNumber): boolean {
  try {
    storage.removeItem(SAVE_KEYS.slot(slot));
    return true;
  } catch {
    return false;
  }
}
