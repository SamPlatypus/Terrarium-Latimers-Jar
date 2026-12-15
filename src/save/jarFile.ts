/**
 * Latimer's Jar — saved jars: capture, serialise, and the one validator that
 * every saved jar passes through.
 *
 * A jar is kept three ways — an exported `.jar.json` file, a save slot, and
 * the autosave — all in the same format (schema.ts). A save holds exactly what
 * the app needs to carry on bit for bit: the engine's state in its own units,
 * the boundary ledger, the placement and the cork, every animal, and the state
 * of the fauna's random generator. Readings that can be worked out again (the
 * day/night phase, the number of living pill bugs, ppm or % shown in the HUD,
 * the trend sparklines) are recomputed on load; the water table and pore
 * saturation are written only as a cross-check.
 *
 * jarValidator.read treats its input as untrusted wherever it came from,
 * including this app's own localStorage:
 *
 *   1. size, before parsing (1 MB);
 *   2. JSON, with __proto__ / constructor / prototype keys dropped at every level;
 *   3. the header: format "latimers-jar" and a known schemaVersion;
 *   4. migrations, oldest first (a version-1 file is a classic moss jar);
 *   5. the jar type: one this app knows, whose definition (jarTypes.ts) sets
 *      the limits for everything after it;
 *   6. a field-by-field copy into freshly built objects, with exact types
 *      (finite numbers, known enum values, lists of the right length) and the
 *      ranges the engine can produce in that kind of jar. A field that belongs
 *      to another kind of jar (moss in a desert jar, a succulent in a moss or
 *      alpine jar) means the file does not match its own jar type;
 *   7. cross-checks between the parts: the engine's own invariants, the water
 *      table, the headspace, the fauna census, the drowning clocks, the burrow
 *      and the conservation ledger.
 *
 * Nothing is ever clamped into range: a value the engine could not have
 * produced rejects the whole file, because nudging it would break
 * conservation. A rejected file changes nothing.
 */
import {
  CONDENSATE_MAX_ML,
  HEADSPACE_HEIGHT_CM,
  ISOPOD_DROWNING_MINUTES,
  JAR_INNER_DIAMETER_CM,
  LIGHT_LEVELS,
  MINUTES_PER_DAY,
  ML_PER_MM_SOIL_WATER,
  UMOL_CH2O_PER_GRAM,
  type LightLevelName,
} from '../simulation/constants';
import {
  FLUX_NAMES,
  HEALTH_STATUSES,
  addedWaterMl,
  boundaryLedger,
  classifyHealth,
  ledgerDrift,
  massLedger,
  phaseOf,
  validateState,
  zeroFluxes,
  type HealthStatus,
  type MassLedger,
  type StepFluxes,
  type TerrariumState,
} from '../simulation/engine';
import { headspaceForStanding, hydrologyOf } from '../simulation/habitat';
import { JAR_TYPE_IDS, isJarTypeId, jarType, type JarType, type PlantKind } from '../simulation/jarTypes';
import { shelterFor } from '../render/habitat';
import {
  BURROW_MODES,
  FAUNA_SUBSTEP_MINUTES,
  HOP_MAX_BODY_LENGTHS,
  HOP_MIN_BODY_LENGTHS,
  ISOPOD_MODES,
  ISOPOD_WALL_MARGIN_CM,
  SPRINGTAIL_HOMES,
  SPRINGTAIL_LENGTH_CM,
  SPRINGTAIL_ZONES,
  inBurrow,
  restoreFauna,
  snapshotFauna,
  springtailHome,
  type FaunaSnapshot,
  type FaunaWorld,
  type Hop,
  type Isopod,
  type IsopodMode,
  type Springtail,
  type SpringtailHome,
  type SpringtailZone,
} from '../render/fauna';
import {
  APP_VERSION,
  JAR_FORMAT,
  MIGRATIONS,
  SCHEMA_VERSION,
  migrateToCurrent,
  type Migration,
  type RawDocument,
} from './schema';

// ─── Limits ──────────────────────────────────────────────────────────────────

/** Saved jars larger than this (1 MB) are refused unread. A real one is about 10 KB. */
export const MAX_SAVE_BYTES = 1024 * 1024;
/** Jar names are cut to this many characters. */
export const NAME_MAX_LENGTH = 40;
export const DEFAULT_JAR_NAME = 'My jar';
export const JAR_FILE_EXTENSION = '.jar.json';
/** What the import picker offers. */
export const JAR_FILE_ACCEPT = '.jar.json,.json,application/json';

/**
 * Headspace allowed either side of the geometric value (jar − substrate −
 * standing water). The engine re-measures the air space only when water is
 * poured or syphoned or the cork moves; in between, dew, evaporation and moss
 * growth shift a little water without changing it. Sealed jars stayed within
 * 2.5 mL of the geometry over ten simulated years in every light; 15 mL leaves
 * a wide margin. An open jar also loses standing water to the room, so its air
 * space may trail the geometry by much more (never exceed it).
 */
export const HEADSPACE_TOLERANCE_ML = 15;

/** The smallest air space a pour leaves in a jar of this type: water standing at its limit (6 cm in the moss jar). */
export function minHeadspaceMl(jar: JarType): number {
  return headspaceForStanding(jar.maxStandingWaterMm, jar);
}

/** Standing water deeper than this would leave less air than any pour can. */
function maxStandingMm(jar: JarType): number {
  return jar.maxStandingWaterMm + HEADSPACE_TOLERANCE_ML / ML_PER_MM_SOIL_WATER;
}

/** Pools, ledger and boundary flux must agree to 1e-9 relative… */
export const LEDGER_TOLERANCE = 1e-9;
/**
 * …plus the engine's own rounding, which accumulates by at most ≈ 4e-12 per
 * simulated year (measured over ten-year runs, sealed and open, flooded or
 * not, with one- and ten-minute calls). Without this allowance a jar left at
 * 1 mo/s for an hour (≈ 300 simulated years) could no longer be saved.
 */
export const LEDGER_ROUNDING_PER_YEAR = 1e-10;

const MINUTES_PER_YEAR = 365 * MINUTES_PER_DAY;
/** Simulated time, fauna time and ledger minutes stay exact integers-or-better below 2⁵³. */
const MAX_MINUTES = Number.MAX_SAFE_INTEGER;
/** More moss, succulent or litter than this could not fit in a 2 L jar (g)… */
const MAX_ORGANIC_GRAMS = 1000;
/** …nor could more carbon held as acid than that much organic matter holds (µmol). */
const MAX_ACID_UMOL = MAX_ORGANIC_GRAMS * UMOL_CH2O_PER_GRAM;
/** Bounds on the ledger's totals (µmol, mg) and accumulated fluxes (µmol): far beyond anything a jar reaches. */
const MAX_TOTAL = 1e12;
const MAX_FLUX = 1e15;
const MAX_WATER_MOVED_ML = 1e9;
/** Slack on bounds the engine reaches by exact clamps (as in validateState). */
const BOUND_SLACK = 1e-9;

// Fauna, in the jar's centimetres (x from the inner left wall, y up from the soil surface,
// down to the jar floor). Every jar type so far is the same 2 L jar.
const JAR_WIDTH_CM = JAR_INNER_DIAMETER_CM;
const HIGHEST_CM = HEADSPACE_HEIGHT_CM;
/** The ranges createFauna draws from; both are fixed for an animal's life. */
const ISOPOD_SPEED = { min: 0.45, max: 0.65 } as const;
const SPRINGTAIL_SPEED = { min: 0.25, max: 1.6 } as const;
/** Longest a behaviour countdown is ever set to: a sheltered rest in daylight, under 28.8 fauna minutes. */
const MAX_BEHAVIOUR_MINUTES = 30;
/** Longest a springtail pause is ever set to (fauna minutes). */
const MAX_PAUSE_MINUTES = 1.5;
/** Raft drift stays within ≈ 3.2 cm per fauna minute. */
const MAX_DRIFT = 5;
/** Headings and body angles wander but stay small numbers; this is far beyond any real run. */
const MAX_ANGLE_RAD = 1e6;
/** Distance walked (cm): the leg cycle. */
const MAX_GAIT_CM = 1e12;
const HOP_LENGTH = { min: HOP_MIN_BODY_LENGTHS * SPRINGTAIL_LENGTH_CM, max: HOP_MAX_BODY_LENGTHS * SPRINGTAIL_LENGTH_CM } as const;
const HOP_MAX_APEX = 0.65 * HOP_LENGTH.max;
const HOP_DURATION_S = { min: 0.22, max: 0.32 } as const;
const HOP_SPIN = { min: 10, max: 18 } as const;

const GLASS_MODES: readonly IsopodMode[] = ['climbing', 'clinging', 'descending'];
/** Where a springtail can be, given where it lives. */
const ZONES_FOR_HOME: Readonly<Record<SpringtailHome, readonly SpringtailZone[]>> = {
  surface: ['surface', 'water'],
  soil: ['soil', 'surface', 'water'],
  glass: ['glass'],
};
const PLACEMENTS = Object.keys(LIGHT_LEVELS) as LightLevelName[];

/**
 * What a save keeps for each kind of plant, beyond what every jar keeps: its
 * pools and the boundary totals of its reactions. A jar saves its own plant's
 * fields only; another plant's fields in a file mean the file does not match
 * its jar type.
 */
const PLANT_POOLS = {
  moss: ['mossBiomassGrams'],
  // The alpine jar's cushion plant is counted in the moss pool, and goes through the moss's reactions.
  cushion: ['mossBiomassGrams'],
  succulent: ['succulentDryGrams', 'succulentWaterGrams', 'storedAcidUmol'],
} as const satisfies Readonly<Record<PlantKind, readonly (keyof TerrariumState)[]>>;

const PLANT_FLUXES = {
  moss: ['photosynthesis', 'mossRespiration', 'senescence'],
  cushion: ['photosynthesis', 'mossRespiration', 'senescence'],
  succulent: [
    'camUptake',
    'acidFixation',
    'succulentUptake',
    'succulentRespiration',
    'succulentSenescence',
    'rootUptake',
    'transpiration',
  ],
} as const satisfies Readonly<Record<PlantKind, readonly (keyof StepFluxes)[]>>;

const PLANT_KINDS = Object.keys(PLANT_POOLS) as PlantKind[];

/** Boundary totals that run either way; the rest (reaction extents, run-off, transpiration) only ever grow. */
const NET_FLUXES: ReadonlySet<keyof StepFluxes> = new Set<keyof StepFluxes>([
  'evaporation',
  'condensation',
  'ventCo2',
  'ventO2',
  'ventWater',
  'addedWater',
  'rootUptake',
]);

/** Fields of other kinds of plant that a jar with this kind of plant does not keep itself. */
function foreignFields(kind: PlantKind, fields: Readonly<Record<PlantKind, readonly string[]>>): ReadonlySet<string> {
  const own = new Set<string>(fields[kind]);
  return new Set(
    PLANT_KINDS.filter((other) => other !== kind)
      .flatMap((other) => fields[other])
      .filter((key) => !own.has(key)),
  );
}

/** The boundary totals a jar of this type saves, in FLUX_NAMES order: all but another plant's. */
export function savedFluxNames(jar: JarType): readonly (keyof StepFluxes)[] {
  const foreign = foreignFields(jar.plant.kind, PLANT_FLUXES);
  return FLUX_NAMES.filter((name) => !foreign.has(name));
}

export type SealState = 'sealed' | 'open';
export const SEAL_STATES: readonly SealState[] = ['sealed', 'open'];

// ─── Types ───────────────────────────────────────────────────────────────────

/** The conservation ledger: the totals the jar was set up with and everything that has crossed its boundary since. */
export interface JarLedger {
  readonly reference: MassLedger;
  readonly boundary: StepFluxes;
  /** Water poured in and syphoned out since the jar was set up (mL). */
  readonly pouredMl: number;
  readonly syphonedMl: number;
}

/** Everything the app needs to continue a jar exactly. */
export interface Jar {
  readonly state: TerrariumState;
  readonly placement: LightLevelName;
  readonly sealed: boolean;
  readonly ledger: JarLedger;
  readonly fauna: FaunaSnapshot;
}

/** A jar read back from a save, with its name and when it was saved. */
export interface SavedJar {
  readonly name: string;
  /** When it was saved (ISO 8601, UTC). */
  readonly createdAt: string;
  /** The app version that wrote it (informational). */
  readonly appVersion: string;
  readonly jar: Jar;
}

/** A jar as the running app holds it: what a save is taken from, and what a load swaps in. */
export interface LiveJar {
  readonly state: TerrariumState;
  readonly placement: LightLevelName;
  readonly sealed: boolean;
  /** Conserved totals when the jar was set up. */
  readonly reference: MassLedger;
  /** Running total of everything that has crossed the boundary since; added to in place. */
  readonly boundary: StepFluxes;
  readonly pouredMl: number;
  readonly syphonedMl: number;
  readonly world: FaunaWorld;
}

export type SaveSource = 'file' | 'slot' | 'autosave';

export type SaveProblem =
  | 'tooBig'
  | 'unreadable'
  | 'damaged'
  | 'invalid'
  | 'notAJar'
  | 'newer'
  | 'unknownVersion'
  | 'unknownJarType'
  | 'missing';

/** Short, friendly messages for people; the technical detail goes to the console. */
export const SAVE_MESSAGES: Readonly<Record<SaveProblem, string>> = Object.freeze({
  tooBig: 'This file is too big to be a jar file.',
  unreadable: 'That file couldn’t be read. Please try again.',
  damaged: 'This jar file looks damaged and couldn’t be opened.',
  invalid: 'This jar file looks damaged and couldn’t be opened.',
  notAJar: 'This file isn’t a Latimer’s Jar save.',
  newer: 'This jar was made by a newer version of the app. Update the app to open it.',
  unknownVersion: 'This jar file comes from a version of the app this one doesn’t know, so it couldn’t be opened.',
  unknownJarType: 'This jar file is for a kind of jar this version of the app doesn’t have, so it couldn’t be opened.',
  missing: 'There’s no jar saved there any more.',
});

export interface ReadFailure {
  readonly ok: false;
  readonly problem: SaveProblem;
  /** For people: short and friendly. */
  readonly message: string;
  /** For the console: what exactly was wrong. */
  readonly detail: string;
}

export type ReadResult = { readonly ok: true; readonly saved: SavedJar; readonly migrations: number } | ReadFailure;

export interface ReadOptions {
  /** Migrations to run instead of the app's own (tests). */
  readonly migrations?: Readonly<Record<number, Migration>>;
}

export function readFailure(problem: SaveProblem, detail: string): ReadFailure {
  return { ok: false, problem, message: SAVE_MESSAGES[problem], detail };
}

// ─── Names ───────────────────────────────────────────────────────────────────

/** Line and paragraph breaks become spaces… */
const BREAKS = /[\t\n\v\f\r\u0085\u2028\u2029]/gu;
/** …other control characters, bidirectional overrides and lone surrogates are removed. */
const CONTROLS = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\p{Cs}]/gu;

/**
 * A jar name made safe to show and store: control characters stripped, runs
 * of white space collapsed, trimmed, and cut to 40 characters (never through
 * the middle of a character). Returns '' for anything that is not text. The
 * name is only ever rendered as text, never as markup.
 */
export function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(BREAKS, ' ').replace(CONTROLS, '').replace(/\s+/gu, ' ').trim();
  const chars = Array.from(cleaned);
  return chars.length > NAME_MAX_LENGTH ? chars.slice(0, NAME_MAX_LENGTH).join('').trimEnd() : cleaned;
}

/** The sanitised name, or the default when nothing is left. */
export function displayName(raw: unknown): string {
  return sanitizeName(raw) || DEFAULT_JAR_NAME;
}

/** "Sam’s Café jar!" → "sams-cafe-jar.jar.json": only [a-z0-9-_] survive, with "jar" as the fallback. */
export function fileNameFor(name: string): string {
  const stem = sanitizeName(name)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
  return `${stem || 'jar'}${JAR_FILE_EXTENSION}`;
}

// ─── Capture & serialise ─────────────────────────────────────────────────────

function copyLedgerTotals(m: MassLedger): MassLedger {
  return {
    carbonUmol: m.carbonUmol,
    hydrogenUmol: m.hydrogenUmol,
    oxygenUmol: m.oxygenUmol,
    co2PlusO2Umol: m.co2PlusO2Umol,
    reactiveMassMg: m.reactiveMassMg,
  };
}

/** A fresh, mutable copy of a flux total (the running boundary ledger is added to in place). */
export function copyFluxes(f: StepFluxes): StepFluxes {
  const copy = zeroFluxes();
  for (const name of FLUX_NAMES) copy[name] = f[name];
  return copy;
}

/** Take a save of the running jar: deep copies, so the jar can keep running. */
export function captureJar(live: LiveJar): Jar {
  return {
    state: { ...live.state },
    placement: live.placement,
    sealed: live.sealed,
    ledger: {
      reference: copyLedgerTotals(live.reference),
      boundary: copyFluxes(live.boundary),
      pouredMl: live.pouredMl,
      syphonedMl: live.syphonedMl,
    },
    fauna: snapshotFauna(live.world),
  };
}

/**
 * Fresh live objects for a validated jar, ready to swap in: the fauna's random
 * generator resumes exactly where it stopped. Nothing here can fail, so the
 * swap itself is all-or-nothing.
 */
export function restoreLiveJar(jar: Jar): LiveJar {
  return {
    state: { ...jar.state },
    placement: jar.placement,
    sealed: jar.sealed,
    reference: copyLedgerTotals(jar.ledger.reference),
    boundary: copyFluxes(jar.ledger.boundary),
    pouredMl: jar.ledger.pouredMl,
    syphonedMl: jar.ledger.syphonedMl,
    world: restoreFauna(jar.fauna),
  };
}

export interface SaveMeta {
  readonly name: string;
  readonly createdAt?: Date;
}

/** The pools a jar of this type saves: the moss jar's are exactly those of every version before jar types. */
function poolsDocument(s: TerrariumState, kind: PlantKind): Record<string, number> {
  const shared = {
    co2Ppm: s.co2Ppm,
    o2Ppm: s.o2Ppm,
    relativeHumidity: s.relativeHumidity,
    soilWaterMm: s.soilWaterMm,
    condensedWaterMl: s.condensedWaterMl,
  };
  return kind !== 'succulent'
    ? { ...shared, mossBiomassGrams: s.mossBiomassGrams, detritusGrams: s.detritusGrams }
    : {
        ...shared,
        detritusGrams: s.detritusGrams,
        succulentDryGrams: s.succulentDryGrams,
        succulentWaterGrams: s.succulentWaterGrams,
        storedAcidUmol: s.storedAcidUmol,
      };
}

/** The boundary totals a jar of this type saves (see savedFluxNames). */
function boundaryDocument(f: StepFluxes, jar: JarType): Record<string, number> {
  const out: Record<string, number> = {};
  for (const name of savedFluxNames(jar)) out[name] = f[name];
  return out;
}

/**
 * The document for a jar, built field by field. Gas pools are kept as the
 * engine keeps them — mole fractions of the headspace — because converting to
 * µmol and back is not exact in floating point; JSON keeps every double
 * exactly, so a load continues bit for bit. The jar type is a header field;
 * a moss jar's `state` is exactly what every version before jar types wrote.
 */
export function jarDocument(jar: Jar, meta: SaveMeta): Record<string, unknown> {
  const s = jar.state;
  const type = jarType(s.jarType);
  const water = hydrologyOf(s.soilWaterMm, s.standingWaterMm, type);
  const { reference, boundary } = jar.ledger;
  return {
    format: JAR_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    createdAt: (meta.createdAt ?? new Date()).toISOString(),
    name: displayName(meta.name),
    jarType: type.id,
    state: {
      simTimeMinutes: s.simTimeMinutes,
      placement: jar.placement,
      seal: jar.sealed ? 'sealed' : 'open',
      pools: poolsDocument(s, type.plant.kind),
      water: {
        standingWaterMm: s.standingWaterMm,
        // Derived: written so a reader can see them, checked (never trusted) on load.
        tableCm: water.tableCm,
        soilPoreSaturation: water.soilSaturation,
      },
      headspaceMl: s.headspaceMl,
      healthMemory: s.healthStatus,
      ledger: {
        reference: copyLedgerTotals(reference),
        boundary: boundaryDocument(boundary, type),
        pouredMl: jar.ledger.pouredMl,
        syphonedMl: jar.ledger.syphonedMl,
      },
      fauna: {
        seed: jar.fauna.seed,
        rngState: jar.fauna.rngState,
        clockMinutes: jar.fauna.clockMinutes,
        isopods: jar.fauna.isopods.map((iso) => ({
          id: iso.id,
          x: iso.x,
          y: iso.y,
          facing: iso.facing,
          wall: iso.wall,
          mode: iso.mode,
          timer: iso.timer,
          curl: iso.curl,
          speed: iso.speed,
          gait: iso.gait,
          submerged: iso.submerged,
        })),
        springtails: jar.fauna.springtails.map((st) => ({
          id: st.id,
          home: st.home,
          zone: st.zone,
          side: st.side,
          x: st.x,
          y: st.y,
          heading: st.heading,
          angle: st.angle,
          pause: st.pause,
          hop: st.hop
            ? {
                x0: st.hop.x0,
                y0: st.hop.y0,
                x1: st.hop.x1,
                y1: st.hop.y1,
                apex: st.hop.apex,
                length: st.hop.length,
                duration: st.hop.duration,
                elapsed: st.hop.elapsed,
                spin: st.hop.spin,
              }
            : null,
          speed: st.speed,
          drift: st.drift,
        })),
      },
    },
  };
}

/** The jar as JSON text: indented for files people may open, compact for the browser's storage. */
export function serializeJar(jar: Jar, meta: SaveMeta, options: { readonly pretty?: boolean } = {}): string {
  return JSON.stringify(jarDocument(jar, meta), null, options.pretty ? 2 : undefined);
}

// ─── Reading untrusted documents ─────────────────────────────────────────────

class SaveRejected extends Error {
  readonly problem: SaveProblem;

  constructor(problem: SaveProblem, detail: string) {
    super(detail);
    this.name = 'SaveRejected';
    this.problem = problem;
  }
}

function reject(detail: string, problem: SaveProblem = 'invalid'): SaveRejected {
  return new SaveRejected(problem, detail);
}

const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** JSON.parse reviver: drops __proto__, constructor and prototype keys at every level of nesting. */
function withoutUnsafeKeys(key: string, value: unknown): unknown {
  return UNSAFE_KEYS.has(key) ? undefined : value;
}

function isRecord(value: unknown): value is RawDocument {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** An own, safe property — never anything inherited, never a prototype key. */
function own(obj: RawDocument, key: string): unknown {
  return !UNSAFE_KEYS.has(key) && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function describe(value: unknown): string {
  if (typeof value === 'string') return `text ${JSON.stringify(value.length > 24 ? `${value.slice(0, 24)}…` : value)}`;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' ? 'an object' : typeof value;
}

function required(obj: RawDocument, key: string, path: string): unknown {
  const value = own(obj, key);
  if (value === undefined) throw reject(`${path}.${key} is missing`);
  return value;
}

function asRecord(value: unknown, path: string): RawDocument {
  if (!isRecord(value)) throw reject(`${path} must be an object, not ${describe(value)}`);
  return value;
}

function objectAt(obj: RawDocument, key: string, path: string): RawDocument {
  return asRecord(required(obj, key, path), `${path}.${key}`);
}

/** A finite number within [min, max]: never a numeric string, NaN or Infinity, and never clamped. */
function numberAt(obj: RawDocument, key: string, path: string, min: number, max: number): number {
  const value = required(obj, key, path);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw reject(`${path}.${key} must be a finite number, not ${describe(value)}`);
  }
  if (value < min || value > max) throw reject(`${path}.${key} = ${value} is outside ${min} … ${max}`);
  return value;
}

function integerAt(obj: RawDocument, key: string, path: string, min: number, max: number): number {
  const value = numberAt(obj, key, path, min, max);
  if (!Number.isInteger(value)) throw reject(`${path}.${key} must be a whole number, not ${value}`);
  return value;
}

function oneOf<T extends string | number>(obj: RawDocument, key: string, path: string, options: readonly T[]): T {
  const value = required(obj, key, path);
  const match = options.find((option) => option === value);
  if (match === undefined) throw reject(`${path}.${key} must be one of ${options.join(', ')}, not ${describe(value)}`);
  return match;
}

function textAt(obj: RawDocument, key: string, path: string): string {
  const value = required(obj, key, path);
  if (typeof value !== 'string') throw reject(`${path}.${key} must be text, not ${describe(value)}`);
  return value;
}

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

function timestampAt(obj: RawDocument, key: string, path: string): string {
  const value = textAt(obj, key, path);
  const ms = ISO_8601.test(value) ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(ms)) throw reject(`${path}.${key} must be an ISO 8601 date and time, not ${describe(value)}`);
  return new Date(ms).toISOString();
}

/**
 * A field that belongs to another kind of plant (moss pools in a desert jar,
 * the succulent's in a moss jar) means the file's contents do not match its
 * jar type: refused, never ignored.
 */
function refuseOtherPlants(
  obj: RawDocument,
  path: string,
  jar: JarType,
  fields: Readonly<Record<PlantKind, readonly string[]>>,
): void {
  const foreign = foreignFields(jar.plant.kind, fields);
  for (const kind of PLANT_KINDS) {
    if (kind === jar.plant.kind) continue;
    for (const key of fields[kind]) {
      if (foreign.has(key) && own(obj, key) !== undefined) {
        const name = jar.name.toLowerCase();
        throw reject(`${path}.${key} belongs to a jar with a ${kind} plant, not ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} ("${jar.id}")`);
      }
    }
  }
}

function listAt(obj: RawDocument, key: string, path: string, length: number, what: string): readonly unknown[] {
  const value = required(obj, key, path);
  if (!Array.isArray(value)) throw reject(`${path}.${key} must be a list, not ${describe(value)}`);
  if (value.length !== length) {
    throw reject(`${path}.${key} lists ${value.length} ${what}, but living and drowned together must be the ${length} the jar started with`);
  }
  return value;
}

// ─── The document ────────────────────────────────────────────────────────────

function readDocument(doc: RawDocument): SavedJar {
  const path = 'jar';
  if (own(doc, 'format') !== JAR_FORMAT) throw reject('a migration changed the format', 'notAJar');
  if (own(doc, 'schemaVersion') !== SCHEMA_VERSION) {
    throw reject(`migrations ended at schemaVersion ${describe(own(doc, 'schemaVersion'))}, not ${SCHEMA_VERSION}`, 'unknownVersion');
  }
  const appVersion = sanitizeName(textAt(doc, 'appVersion', path));
  const createdAt = timestampAt(doc, 'createdAt', path);
  const name = displayName(textAt(doc, 'name', path));
  const type = readJarType(doc, path);
  const jar = readJar(objectAt(doc, 'state', path), `${path}.state`, type);
  return { name, createdAt, appVersion, jar };
}

/** The kind of jar, which sets the limits for everything else in the file. */
function readJarType(doc: RawDocument, path: string): JarType {
  const value = textAt(doc, 'jarType', path);
  if (!isJarTypeId(value)) {
    throw reject(`${path}.jarType ${describe(value)} is not a kind of jar this app has (${JAR_TYPE_IDS.join(', ')})`, 'unknownJarType');
  }
  return jarType(value);
}

/** The plant's pools: those of the jar's own plant, and zero for every other. */
interface PlantPools {
  readonly mossBiomassGrams: number;
  readonly succulentDryGrams: number;
  readonly succulentWaterGrams: number;
  readonly storedAcidUmol: number;
}

function readPlantPools(pools: RawDocument, path: string, jar: JarType): PlantPools {
  if (jar.plant.kind !== 'succulent') {
    return {
      mossBiomassGrams: numberAt(pools, 'mossBiomassGrams', path, 0, MAX_ORGANIC_GRAMS),
      succulentDryGrams: 0,
      succulentWaterGrams: 0,
      storedAcidUmol: 0,
    };
  }
  return {
    mossBiomassGrams: 0,
    succulentDryGrams: numberAt(pools, 'succulentDryGrams', path, 0, MAX_ORGANIC_GRAMS),
    // No more water than the jar holds; validateState then holds it to what the leaves hold.
    succulentWaterGrams: numberAt(pools, 'succulentWaterGrams', path, 0, jar.jarVolumeL * 1000),
    storedAcidUmol: numberAt(pools, 'storedAcidUmol', path, 0, MAX_ACID_UMOL),
  };
}

function readJar(s: RawDocument, path: string, type: JarType): Jar {
  const simTimeMinutes = numberAt(s, 'simTimeMinutes', path, 0, MAX_MINUTES);
  const placement = oneOf(s, 'placement', path, PLACEMENTS);
  const seal = oneOf(s, 'seal', path, SEAL_STATES);

  // A file whose pools belong to another kind of jar is refused as such, before anything is
  // measured against this one's limits.
  const poolsPath = `${path}.pools`;
  const pools = objectAt(s, 'pools', path);
  refuseOtherPlants(pools, poolsPath, type, PLANT_POOLS);
  const co2Ppm = numberAt(pools, 'co2Ppm', poolsPath, 0, 1e6);
  const o2Ppm = numberAt(pools, 'o2Ppm', poolsPath, 0, 1e6);
  const relativeHumidity = numberAt(pools, 'relativeHumidity', poolsPath, 0, 100 + BOUND_SLACK);
  const soilWaterMm = numberAt(pools, 'soilWaterMm', poolsPath, 0, type.saturationMm + BOUND_SLACK);
  const condensedWaterMl = numberAt(pools, 'condensedWaterMl', poolsPath, 0, CONDENSATE_MAX_ML + BOUND_SLACK);
  const plant = readPlantPools(pools, poolsPath, type);
  const detritusGrams = numberAt(pools, 'detritusGrams', poolsPath, 0, MAX_ORGANIC_GRAMS);

  const waterPath = `${path}.water`;
  const water = objectAt(s, 'water', path);
  const standingWaterMm = numberAt(water, 'standingWaterMm', waterPath, 0, maxStandingMm(type));
  const tableCm = numberAt(water, 'tableCm', waterPath, 0, type.substrateDepthCm);
  const soilPoreSaturation = numberAt(water, 'soilPoreSaturation', waterPath, 0, 1);

  const headspaceMl = numberAt(s, 'headspaceMl', path, minHeadspaceMl(type) - HEADSPACE_TOLERANCE_ML, type.headspaceMl + BOUND_SLACK);
  const healthMemory = oneOf(s, 'healthMemory', path, HEALTH_STATUSES);
  const ledger = readLedger(objectAt(s, 'ledger', path), `${path}.ledger`, type);
  const fauna = readFauna(objectAt(s, 'fauna', path), `${path}.fauna`, type);

  // Readings that can be worked out again are, rather than read.
  const state: TerrariumState = {
    jarType: type.id,
    simTimeMinutes,
    dayNightPhase: phaseOf(simTimeMinutes),
    co2Ppm,
    o2Ppm,
    soilWaterMm,
    standingWaterMm,
    relativeHumidity,
    condensedWaterMl,
    mossBiomassGrams: plant.mossBiomassGrams,
    detritusGrams,
    succulentDryGrams: plant.succulentDryGrams,
    succulentWaterGrams: plant.succulentWaterGrams,
    storedAcidUmol: plant.storedAcidUmol,
    isopodCount: fauna.isopods.filter((iso) => iso.mode !== 'drowned').length,
    springtailCount: fauna.springtails.length,
    headspaceMl,
    healthStatus: healthOnLoad(healthMemory, o2Ppm, path, type),
  };

  // ── Cross-checks ──
  const problems = validateState(state);
  if (problems.length > 0) throw reject(`${path}: ${problems.join('; ')}`);

  const hydro = hydrologyOf(soilWaterMm, standingWaterMm, type);
  if (Math.abs(hydro.tableCm - tableCm) > BOUND_SLACK || Math.abs(hydro.soilSaturation - soilPoreSaturation) > BOUND_SLACK) {
    throw reject(
      `${waterPath}: table ${tableCm} cm and saturation ${soilPoreSaturation} disagree with ${soilWaterMm} mm in the soil and ${standingWaterMm} mm standing (expected ${hydro.tableCm} cm, ${hydro.soilSaturation})`,
    );
  }

  checkHeadspace(headspaceMl, standingWaterMm, seal === 'sealed', path, type);
  checkLedger(state, ledger, `${path}.ledger`);

  return { state, placement, sealed: seal === 'sealed', ledger, fauna };
}

/**
 * Air over the water must be what the jar leaves: jar − substrate − standing
 * water, to within HEADSPACE_TOLERANCE_ML. An open jar may have lost standing
 * water to the room since its air space was last measured, so it may only
 * fall short of the geometry, never exceed it.
 */
function checkHeadspace(headspaceMl: number, standingWaterMm: number, sealed: boolean, path: string, jar: JarType): void {
  const geometric = headspaceForStanding(standingWaterMm, jar);
  const excess = headspaceMl - geometric;
  if (excess > HEADSPACE_TOLERANCE_ML || (sealed && excess < -HEADSPACE_TOLERANCE_ML)) {
    throw reject(
      `${path}.headspaceMl ${headspaceMl} mL does not match the jar: ${jar.headspaceMl} mL less ${standingWaterMm} mm of standing water leaves ${geometric} mL`,
    );
  }
}

const SEVERITY: Readonly<Record<HealthStatus, number>> = { optimal: 0, hypoxic_torpor: 1, lethal_anoxia: 2 };

/**
 * The animals' health on load. Inside the jar's coma and torpor bands (in the
 * moss jar, 2–3 % and 12–13 % O₂) it depends on history (hysteresis), so the
 * save keeps the engine's memory of it; here it is checked against O₂ and the
 * jar's own thresholds. The animals can never be better off than O₂ allows
 * (e.g. "optimal" under 12 % in the moss jar). They can be worse off for a moment: a
 * syphon or the cork coming out lets room air in between two steps, and the
 * engine re-evaluates health at the next step — keeping the memory as it was
 * makes a reloaded jar take exactly that step.
 */
function healthOnLoad(memory: HealthStatus, o2Ppm: number, path: string, jar: JarType): HealthStatus {
  const floor = classifyHealth(o2Ppm, jar.animals.oxygen);
  if (SEVERITY[memory] < SEVERITY[floor]) {
    throw reject(`${path}.healthMemory "${memory}" is impossible with O₂ at ${o2Ppm} ppm (at least "${floor}")`);
  }
  return memory;
}

function readLedger(o: RawDocument, path: string, jar: JarType): JarLedger {
  const refPath = `${path}.reference`;
  const ref = objectAt(o, 'reference', path);
  const total = (key: keyof MassLedger): number => numberAt(ref, key, refPath, Number.MIN_VALUE, MAX_TOTAL);
  const reference: MassLedger = {
    carbonUmol: total('carbonUmol'),
    hydrogenUmol: total('hydrogenUmol'),
    oxygenUmol: total('oxygenUmol'),
    co2PlusO2Umol: total('co2PlusO2Umol'),
    reactiveMassMg: total('reactiveMassMg'),
  };
  const bPath = `${path}.boundary`;
  const b = objectAt(o, 'boundary', path);
  refuseOtherPlants(b, bPath, jar, PLANT_FLUXES);
  // Reaction extents and run-off only ever accumulate; exchanges can go either way. Another
  // plant's totals stay at zero.
  const boundary = zeroFluxes();
  for (const key of savedFluxNames(jar)) {
    boundary[key] =
      key === 'minutes'
        ? numberAt(b, key, bPath, 0, MAX_MINUTES)
        : numberAt(b, key, bPath, NET_FLUXES.has(key) ? -MAX_FLUX : 0, MAX_FLUX);
  }
  return {
    reference,
    boundary,
    pouredMl: numberAt(o, 'pouredMl', path, 0, MAX_WATER_MOVED_ML),
    syphonedMl: numberAt(o, 'syphonedMl', path, 0, MAX_WATER_MOVED_ML),
  };
}

/** Tolerance on the conserved totals for a ledger covering `minutes` of simulated time. */
export function ledgerTolerance(minutes: number): number {
  return LEDGER_TOLERANCE + LEDGER_ROUNDING_PER_YEAR * (Math.max(0, minutes) / MINUTES_PER_YEAR);
}

/**
 * Conservation: the totals the pools hold now must equal the totals the jar
 * was set up with plus everything the ledger says crossed the boundary —
 * carbon, hydrogen, oxygen, CO₂ + O₂ and mass — and the liquid water booked
 * through the neck must be what was poured in less what was syphoned out.
 */
function checkLedger(state: TerrariumState, ledger: JarLedger, path: string): void {
  const { boundary } = ledger;
  if (boundary.minutes > state.simTimeMinutes * (1 + LEDGER_TOLERANCE) + BOUND_SLACK) {
    throw reject(`${path}.boundary.minutes ${boundary.minutes} is longer than the jar has existed (${state.simTimeMinutes})`);
  }
  const tolerance = ledgerTolerance(boundary.minutes);
  const drift = ledgerDrift(ledger.reference, massLedger(state), boundaryLedger(boundary));
  for (const key of Object.keys(drift) as Array<keyof typeof drift>) {
    if (!(Math.abs(drift[key]) <= tolerance)) {
      throw reject(`${path}: ${key} is out of balance by ${drift[key]} (relative; allowed ${tolerance})`);
    }
  }
  const bookedMl = addedWaterMl(boundary);
  const expectedMl = ledger.pouredMl - ledger.syphonedMl;
  if (!(Math.abs(bookedMl - expectedMl) <= LEDGER_TOLERANCE * Math.max(1, ledger.pouredMl + ledger.syphonedMl))) {
    throw reject(`${path}: ${bookedMl} mL of water crossed the neck, but ${ledger.pouredMl} mL poured less ${ledger.syphonedMl} mL syphoned is ${expectedMl} mL`);
  }
}

function readFauna(o: RawDocument, path: string, jar: JarType): FaunaSnapshot {
  const seed = integerAt(o, 'seed', path, 0, 0xffffffff);
  const rngState = integerAt(o, 'rngState', path, 0, 0xffffffff);
  const clockMinutes = numberAt(o, 'clockMinutes', path, 0, MAX_MINUTES);
  const { animals } = jar;
  const isopods = listAt(o, 'isopods', path, animals.isopods, animals.isopodNoun.many).map((raw, i) =>
    readIsopod(raw, i, `${path}.isopods[${i}]`, jar),
  );
  const springtails = listAt(o, 'springtails', path, animals.springtails, 'springtails').map((raw, i) =>
    readSpringtail(raw, i, `${path}.springtails[${i}]`, jar),
  );
  return { seed, rngState, clockMinutes, isopods, springtails };
}

/** What a woodlouse can be doing in this kind of jar: going home to its burrow only where there is one. */
function isopodModesFor(jar: JarType): readonly IsopodMode[] {
  return shelterFor(jar) ? [...ISOPOD_MODES, ...BURROW_MODES] : ISOPOD_MODES;
}

function readIsopod(raw: unknown, index: number, path: string, jar: JarType): Isopod {
  const noun = jar.animals.isopodNoun.one;
  const shelter = shelterFor(jar);
  const o = asRecord(raw, path);
  const id = integerAt(o, 'id', path, index, index);
  const x = numberAt(o, 'x', path, 0, JAR_WIDTH_CM);
  const y = numberAt(o, 'y', path, -jar.substrateDepthCm, HIGHEST_CM);
  const facing = oneOf(o, 'facing', path, [1, -1] as const);
  const wall = oneOf(o, 'wall', path, [-1, 0, 1] as const);
  const mode = oneOf(o, 'mode', path, isopodModesFor(jar));
  // A countdown can overshoot zero by up to one sub-step before the next behaviour starts.
  const timer = numberAt(o, 'timer', path, -FAUNA_SUBSTEP_MINUTES, MAX_BEHAVIOUR_MINUTES);
  const curl = numberAt(o, 'curl', path, 0, 1);
  const speed = numberAt(o, 'speed', path, ISOPOD_SPEED.min, ISOPOD_SPEED.max);
  const gait = numberAt(o, 'gait', path, 0, MAX_GAIT_CM);
  const drowned = mode === 'drowned';
  // The drowning clock: a living pill bug's has not run out; a drowned one's stopped where it did,
  // at most one 0.1-minute sub-step past the limit.
  const submerged = drowned
    ? numberAt(o, 'submerged', path, ISOPOD_DROWNING_MINUTES, ISOPOD_DROWNING_MINUTES + FAUNA_SUBSTEP_MINUTES + BOUND_SLACK)
    : numberAt(o, 'submerged', path, 0, ISOPOD_DROWNING_MINUTES);
  if (!drowned && submerged >= ISOPOD_DROWNING_MINUTES) {
    throw reject(`${path}: a living ${noun} cannot have been under water for ${submerged} minutes (it drowns at ${ISOPOD_DROWNING_MINUTES})`);
  }
  if (drowned && (timer !== 0 || curl !== 0)) {
    throw reject(`${path}: a drowned ${noun} cannot have a running timer (timer ${timer}, curl ${curl})`);
  }
  const onGlass = wall !== 0;
  if (onGlass !== GLASS_MODES.includes(mode)) {
    throw reject(`${path}: mode "${mode}" does not match wall ${wall}`);
  }
  if (shelter && inBurrow({ mode })) {
    // In the burrow: between its mouth and the end under the stone, on its floor or above it.
    if (x < shelter.mouthX - BOUND_SLACK || x > shelter.restX + BOUND_SLACK) {
      throw reject(`${path}.x ${x} is outside the burrow (${shelter.mouthX} … ${shelter.restX} cm)`);
    }
    if (y < shelter.burrowFloor - BOUND_SLACK || y > BOUND_SLACK) {
      throw reject(`${path}.y ${y} is outside the burrow (${shelter.burrowFloor} … 0 cm)`);
    }
  } else if (
    onGlass
      ? x !== (wall < 0 ? 0 : JAR_WIDTH_CM)
      : x < ISOPOD_WALL_MARGIN_CM - BOUND_SLACK || x > JAR_WIDTH_CM - ISOPOD_WALL_MARGIN_CM + BOUND_SLACK
  ) {
    throw reject(`${path}.x ${x} is outside where a ${noun} ${onGlass ? 'on the glass' : 'on the ground'} can be`);
  }
  return { id, x, y, facing, wall, mode, timer, curl, speed, gait, submerged };
}

function readHop(raw: unknown, path: string, lowestCm: number): Hop | null {
  if (raw === null) return null;
  const o = asRecord(raw, path);
  const x0 = numberAt(o, 'x0', path, 0, JAR_WIDTH_CM);
  const y0 = numberAt(o, 'y0', path, lowestCm, HIGHEST_CM);
  const x1 = numberAt(o, 'x1', path, 0, JAR_WIDTH_CM);
  const y1 = numberAt(o, 'y1', path, lowestCm, HIGHEST_CM);
  const apex = numberAt(o, 'apex', path, 0, HOP_MAX_APEX);
  const length = numberAt(o, 'length', path, HOP_LENGTH.min, HOP_LENGTH.max);
  const duration = numberAt(o, 'duration', path, HOP_DURATION_S.min, HOP_DURATION_S.max);
  const elapsed = numberAt(o, 'elapsed', path, 0, duration);
  if (elapsed >= duration) throw reject(`${path}: a hop that has run its ${duration} s is over`);
  const spin = numberAt(o, 'spin', path, -HOP_SPIN.max, HOP_SPIN.max);
  if (Math.abs(spin) < HOP_SPIN.min) throw reject(`${path}.spin ${spin} is slower than any hop spins`);
  return { x0, y0, x1, y1, apex, length, duration, elapsed, spin };
}

function readSpringtail(raw: unknown, index: number, path: string, jar: JarType): Springtail {
  const lowestCm = -jar.substrateDepthCm;
  const o = asRecord(raw, path);
  const id = integerAt(o, 'id', path, index, index);
  const home = oneOf(o, 'home', path, SPRINGTAIL_HOMES);
  const expected = springtailHome(index, jar.animals);
  if (home !== expected) throw reject(`${path}.home must be "${expected}" for springtail ${index}`);
  const zone = oneOf(o, 'zone', path, SPRINGTAIL_ZONES);
  if (!ZONES_FOR_HOME[home].includes(zone)) throw reject(`${path}: a springtail living in the ${home} cannot be in the ${zone}`);
  const side = oneOf(o, 'side', path, [-1, 1] as const);
  if (side !== (index % 2 === 0 ? -1 : 1)) throw reject(`${path}.side is the wrong wall for springtail ${index}`);
  const x = numberAt(o, 'x', path, 0, JAR_WIDTH_CM);
  const y = numberAt(o, 'y', path, lowestCm, HIGHEST_CM);
  const heading = numberAt(o, 'heading', path, -MAX_ANGLE_RAD, MAX_ANGLE_RAD);
  const angle = numberAt(o, 'angle', path, -MAX_ANGLE_RAD, MAX_ANGLE_RAD);
  const pause = numberAt(o, 'pause', path, -FAUNA_SUBSTEP_MINUTES, MAX_PAUSE_MINUTES);
  const hop = readHop(required(o, 'hop', path), `${path}.hop`, lowestCm);
  const speed = numberAt(o, 'speed', path, SPRINGTAIL_SPEED.min, SPRINGTAIL_SPEED.max);
  const drift = numberAt(o, 'drift', path, -MAX_DRIFT, MAX_DRIFT);
  return { id, home, zone, side, x, y, heading, angle, pause, hop, speed, drift };
}

// ─── The validator ───────────────────────────────────────────────────────────

/** Whether text would take more than MAX_SAVE_BYTES as UTF-8, and how many it takes when that matters. */
function utf8Size(text: string): number {
  // Every UTF-16 unit needs at least one byte and at most three.
  if (text.length > MAX_SAVE_BYTES || text.length * 3 <= MAX_SAVE_BYTES) return text.length;
  return new TextEncoder().encode(text).length;
}

/**
 * The one way into the app for a saved jar, whatever its source: an imported
 * file, a save slot or the autosave. Never throws; never touches the running
 * jar. Called as a method (jarValidator.read) so tests can watch every source
 * go through it.
 */
export const jarValidator = {
  read(text: unknown, source: SaveSource, options: ReadOptions = {}): ReadResult {
    try {
      if (typeof text !== 'string') throw reject(`${source}: the save is not text`, 'damaged');
      const size = utf8Size(text);
      if (size > MAX_SAVE_BYTES) throw reject(`${source}: ${size} bytes is over the ${MAX_SAVE_BYTES}-byte limit`, 'tooBig');
      let parsed: unknown;
      try {
        parsed = JSON.parse(text, withoutUnsafeKeys);
      } catch (error) {
        throw reject(`${source}: not valid JSON (${error instanceof Error ? error.message : String(error)})`, 'damaged');
      }
      if (!isRecord(parsed)) throw reject(`${source}: the top level is ${describe(parsed)}, not an object`, 'notAJar');
      const format = own(parsed, 'format');
      if (format !== JAR_FORMAT) throw reject(`${source}: format is ${describe(format)}, not "${JAR_FORMAT}"`, 'notAJar');
      const version = own(parsed, 'schemaVersion');
      if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) {
        throw reject(`${source}: schemaVersion ${describe(version)} is not a known version`, 'unknownVersion');
      }
      if (version > SCHEMA_VERSION) {
        throw reject(`${source}: schemaVersion ${version} is newer than this app's ${SCHEMA_VERSION}`, 'newer');
      }
      // Migrate first, then validate: the checks below only ever see the current schema.
      const migrated = migrateToCurrent(parsed, version, options.migrations ?? MIGRATIONS);
      if (!migrated.ok) {
        throw reject(`${source}: no way to bring schemaVersion ${version} up to ${SCHEMA_VERSION}`, migrated.reason === 'newer' ? 'newer' : 'unknownVersion');
      }
      if (!isRecord(migrated.doc)) throw reject(`${source}: a migration did not return an object`);
      return { ok: true, saved: readDocument(migrated.doc), migrations: migrated.steps };
    } catch (error) {
      if (error instanceof SaveRejected) {
        const detail = error.message.startsWith(`${source}:`) ? error.message : `${source}: ${error.message}`;
        return readFailure(error.problem, detail);
      }
      // A bug or a failing migration: still never thrown at the caller.
      return readFailure('damaged', `${source}: unexpected error while reading (${error instanceof Error ? error.message : String(error)})`);
    }
  },
};

/**
 * Read an imported file: its size is checked before a single byte is read,
 * then the text goes through jarValidator.read like every other save.
 */
export async function readJarFile(file: Blob, options: ReadOptions = {}): Promise<ReadResult> {
  if (file.size > MAX_SAVE_BYTES) {
    return readFailure('tooBig', `file: ${file.size} bytes is over the ${MAX_SAVE_BYTES}-byte limit`);
  }
  let text: string;
  try {
    text = await file.text();
  } catch (error) {
    return readFailure('unreadable', `file: could not be read (${error instanceof Error ? error.message : String(error)})`);
  }
  return jarValidator.read(text, 'file', options);
}
