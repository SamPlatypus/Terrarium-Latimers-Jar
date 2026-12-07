/**
 * Latimer's Jar — the .jar.json format: identity, versions and migrations.
 *
 * Every saved jar (an exported file, a save slot, the autosave) is one JSON
 * document with this header:
 *
 *   { "format": "latimers-jar", "schemaVersion": 1, "appVersion": "…",
 *     "createdAt": "<ISO 8601>", "name": "…", "state": { … } }
 *
 * When the shape of `state` changes, SCHEMA_VERSION goes up by one and a
 * migration from the previous version is added to MIGRATIONS. Migrations run
 * in order, oldest first, and always before validation, so the validator only
 * ever sees the current schema.
 */

export const JAR_FORMAT = 'latimers-jar';
export const SCHEMA_VERSION = 1;
/** The app that wrote a file; informational only. */
export const APP_VERSION = '0.5.0';

/** A parsed document, before validation: untrusted, so a migration must only read what it knows. */
export type RawDocument = Record<string, unknown>;

/** Upgrades a document of version v to version v + 1. */
export type Migration = (doc: RawDocument) => RawDocument;

/**
 * MIGRATIONS[v] upgrades a version-v document to version v + 1. Version 1 is
 * the first published schema, so there are none yet.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = Object.freeze({});

export type MigrationResult =
  | { readonly ok: true; readonly doc: RawDocument; readonly steps: number }
  | { readonly ok: false; readonly reason: 'newer' | 'unknown' };

/**
 * Bring a document of `version` up to SCHEMA_VERSION, one migration at a time.
 * A version above the current one is refused as "newer"; a version with no
 * migration path is "unknown".
 */
export function migrateToCurrent(
  doc: RawDocument,
  version: number,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
): MigrationResult {
  if (!Number.isSafeInteger(version)) return { ok: false, reason: 'unknown' };
  if (version > SCHEMA_VERSION) return { ok: false, reason: 'newer' };
  let current = doc;
  let steps = 0;
  for (let v = version; v < SCHEMA_VERSION; v++) {
    const migrate = Object.prototype.hasOwnProperty.call(migrations, v) ? migrations[v] : undefined;
    if (!migrate) return { ok: false, reason: 'unknown' };
    current = migrate(current);
    steps++;
  }
  return { ok: true, doc: current, steps };
}
