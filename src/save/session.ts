/**
 * Latimer's Jar — the save system's side of the running app: what to open at
 * launch, loading a saved jar into the app all or nothing, saving and
 * exporting it, and keeping it autosaved.
 *
 * The app lends a JarHost: a view of the running jar, a way to pause, and the
 * one place a new jar is swapped in. Every load validates the save in full
 * and builds the new jar's objects before the host is touched; only then is
 * playback paused and the jar swapped in, in a single step. A save that fails
 * at any point leaves the running jar exactly as it was.
 */
import {
  DEFAULT_JAR_NAME,
  captureJar,
  fileNameFor,
  jarValidator,
  readFailure,
  readJarFile,
  restoreLiveJar,
  serializeJar,
  type LiveJar,
  type ReadFailure,
  type SaveSource,
  type SavedJar,
} from './jarFile';
import {
  AUTOSAVE_INTERVAL_MS,
  autosave,
  launchJar,
  readSlot,
  saveSlot,
  type SlotNumber,
  type StorageLike,
  type WriteResult,
} from './storage';

/** What the running app lends the save system. */
export interface JarHost {
  /** The running jar. Only read: saving captures copies of it. */
  current(): LiveJar;
  /** The running jar's name. */
  name(): string;
  /** Stop playback. */
  pause(): void;
  /** Put a validated jar in place of the running one, in one step. Must not fail. */
  install(live: LiveJar, name: string): void;
}

export type LoadResult = { readonly ok: true; readonly name: string } | ReadFailure;

function swapIn(host: JarHost, saved: SavedJar): LoadResult {
  // Everything new is built before anything old is touched.
  const live = restoreLiveJar(saved.jar);
  host.pause();
  host.install(live, saved.name);
  return { ok: true, name: saved.name };
}

/** Load save text from any source: validated in full before the running jar is touched. */
export function loadText(host: JarHost, text: unknown, source: SaveSource): LoadResult {
  const result = jarValidator.read(text, source);
  return result.ok ? swapIn(host, result.saved) : result;
}

/** Load an imported file: its size is checked before it is read. */
export async function importFile(host: JarHost, file: Blob): Promise<LoadResult> {
  const result = await readJarFile(file);
  return result.ok ? swapIn(host, result.saved) : result;
}

/** Load a save slot, read and validated afresh at the moment it is loaded. */
export function loadSlot(host: JarHost, storage: StorageLike, slot: SlotNumber): LoadResult {
  const info = readSlot(storage, slot);
  if (info.kind === 'saved') return swapIn(host, info.saved);
  if (info.kind === 'damaged') return info.failure;
  return readFailure('missing', `slot ${slot}: empty when it was loaded`);
}

/** Save the running jar to a slot (atomically: see writeJar). */
export function saveToSlot(host: JarHost, storage: StorageLike, slot: SlotNumber, now = new Date()): WriteResult {
  return saveSlot(storage, slot, captureJar(host.current()), { name: host.name(), createdAt: now });
}

export interface ExportedJar {
  readonly ok: true;
  /** The name as written into the file. */
  readonly name: string;
  /** e.g. "kitchen-jar.jar.json". */
  readonly fileName: string;
  /** Indented JSON, for people who open the file. */
  readonly text: string;
}

/** The running jar as a .jar.json file, offered only once it has been read back through the validator. */
export function exportJar(host: JarHost, now = new Date()): ExportedJar | ReadFailure {
  const text = serializeJar(captureJar(host.current()), { name: host.name(), createdAt: now }, { pretty: true });
  const check = jarValidator.read(text, 'file');
  if (!check.ok) return check;
  return { ok: true, name: check.saved.name, fileName: fileNameFor(check.saved.name), text };
}

// ─── Launch ──────────────────────────────────────────────────────────────────

/**
 * How autosave runs this session:
 *  - on: every 30 s while the jar changes, and when the page is hidden or left;
 *  - unavailable: the browser refuses storage;
 *  - held: the autosave could not be opened or moved aside, so it is left
 *    alone rather than overwritten;
 *  - shared: the page was opened with a jar described in its address (?at,
 *    ?pour, ?open, ?light): that jar is shown as it is, and the one saved in
 *    this browser is neither opened nor overwritten.
 */
export type AutosaveMode = 'on' | 'unavailable' | 'held' | 'shared';

export interface Startup {
  /** The autosaved jar, ready to run; null to start a fresh one. */
  readonly live: LiveJar | null;
  readonly name: string;
  /** Set when the autosave could not be opened: shown once. */
  readonly notice: ReadFailure | null;
  /** Whether that autosave was moved aside to SAVE_KEYS.autosaveBackup. */
  readonly backedUp: boolean;
  readonly autosave: AutosaveMode;
}

/** What to open at launch, through the same validator as every other save. */
export function startup(storage: StorageLike | null, sharedView: boolean): Startup {
  const fresh = { live: null, name: DEFAULT_JAR_NAME, notice: null, backedUp: false };
  if (!storage) return { ...fresh, autosave: 'unavailable' };
  if (sharedView) return { ...fresh, autosave: 'shared' };
  const launch = launchJar(storage);
  if (launch.saved) {
    return { live: restoreLiveJar(launch.saved.jar), name: launch.saved.name, notice: null, backedUp: false, autosave: 'on' };
  }
  return {
    ...fresh,
    notice: launch.notice,
    backedUp: launch.backedUp,
    autosave: launch.notice && !launch.backedUp ? 'held' : 'on',
  };
}

// ─── Autosave ────────────────────────────────────────────────────────────────

export interface AutosaverOptions {
  readonly storage: StorageLike | null;
  readonly host: JarHost;
  readonly mode: AutosaveMode;
  /** Told about every write, so a failure can be shown and logged. */
  readonly onWrite?: (result: WriteResult) => void;
  readonly intervalMs?: number;
}

/**
 * Autosaves the running jar every 30 real seconds while it is changing, and
 * whenever the page is hidden or left (flush). A jar standing still is not
 * written again.
 */
export class Autosaver {
  private readonly options: AutosaverOptions;
  private changed = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: AutosaverOptions) {
    this.options = options;
  }

  get mode(): AutosaveMode {
    return this.options.mode;
  }

  /** The jar changed: the next tick, or the page being hidden, saves it. */
  markChanged(): void {
    this.changed = true;
  }

  /** Write the autosave now if the jar changed since the last one. */
  flush(): WriteResult | null {
    const { storage, host, mode } = this.options;
    if (mode !== 'on' || !storage || !this.changed) return null;
    const result = autosave(storage, captureJar(host.current()), { name: host.name() });
    if (result.ok) this.changed = false;
    this.options.onWrite?.(result);
    return result;
  }

  start(): void {
    if (this.timer !== null || this.options.mode !== 'on') return;
    this.timer = setInterval(() => this.flush(), this.options.intervalMs ?? AUTOSAVE_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
