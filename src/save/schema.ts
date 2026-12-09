/**
 * Latimer's Jar — the .jar.json format: identity, versions and migrations.
 *
 * Every saved jar (an exported file, a save slot, the autosave) is one JSON
 * document with this header:
 *
 *   { "format": "latimers-jar", "schemaVersion": 2, "appVersion": "…",
 *     "createdAt": "<ISO 8601>", "name": "…", "jarType": "classic",
 *     "state": { … } }
 *
 * `jarType` names the kind of jar (simulation/jarTypes.ts): "classic", the
 * moss jar, or "desert". It is fixed for the life of a jar, and the shape of
 * `state` and the limits it is checked against depend on it.
 *
 * When the shape of `state` changes, SCHEMA_VERSION goes up by one and a
 * migration from the previous version is added to MIGRATIONS. Migrations run
 * in order, oldest first, and always before validation, so the validator only
 * ever sees the current schema.
 */

export const JAR_FORMAT = 'latimers-jar';
export const SCHEMA_VERSION = 2;
/** The app that wrote a file; informational only. */
export const APP_VERSION = '0.6.0';

/** A parsed document, before validation: untrusted, so a migration must only read what it knows. */
export type RawDocument = Record<string, unknown>;

/** Upgrades a document of version v to version v + 1. */
export type Migration = (doc: RawDocument) => RawDocument;

/** An own property of an untrusted document: never anything inherited. */
function ownField(doc: RawDocument, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(doc, key) ? doc[key] : undefined;
}

/**
 * Version 1 (app 0.4.0 – 0.5.2) knew one kind of jar, the moss jar, and had no
 * jarType. Version 2 adds it as a header field and leaves a moss jar's `state`
 * exactly as it was, so a version-1 document becomes a "classic" jar with
 * nothing else changed. Like every migration, it builds the new document from
 * the fields it knows, never by copying the untrusted one; the validator then
 * checks every field as usual (including any jarType the old file carried,
 * which is replaced: a version-1 file can only be a moss jar).
 */
export const migrateOneToTwo: Migration = (doc) => ({
  format: ownField(doc, 'format'),
  schemaVersion: 2,
  appVersion: ownField(doc, 'appVersion'),
  createdAt: ownField(doc, 'createdAt'),
  name: ownField(doc, 'name'),
  jarType: 'classic',
  state: ownField(doc, 'state'),
});

/** MIGRATIONS[v] upgrades a version-v document to version v + 1. Version 1 is the first published schema. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = Object.freeze({ 1: migrateOneToTwo });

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
