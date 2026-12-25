/** Fusion à trois voies : fonctions pures, au cœur de la garantie « rien n'est écrasé en silence ». */
import type { EntityName, LogEntry } from "../domain/types";

export type Fields = Record<string, unknown>;

export function equal(a: unknown, b: unknown): boolean {
  a ??= null; b ??= null;
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Fields, y = b as Fields;
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys) if (!equal(x[k], y[k])) return false;
  return true;
}

/** Ensembles sans ordre significatif : ajouts et retraits des deux côtés se cumulent. */
const SET_FIELDS = new Set(["tags", "genres", "collectionIds", "seen", "known", "marks", "loved"]);
const ORDERED_FIELDS = new Set(["bookIds", "titleIds", "albumIds"]);

/** Relevés automatiques d'un catalogue : la lecture la plus récente l'emporte, il n'y a rien à départager. */
const CATALOG_FIELDS = new Set(["refreshedAt", "seasons", "lastAired", "nextAir", "poster", "backdrop", "cast", "tracks"]);

function mergeSet(base: string[], mine: string[], theirs: string[]): string[] {
  const removed = new Set(base.filter((x) => !mine.includes(x)));
  return [...new Set([...theirs.filter((x) => !removed.has(x)), ...mine.filter((x) => !base.includes(x))])];
}

/** Liste ordonnée : cumule ajouts et retraits ; `null` si les deux côtés ont réordonné différemment. */
export function mergeOrder(base: string[], mine: string[], theirs: string[]): string[] | null {
  const keep = (list: string[]) => list.filter((x) => base.includes(x) && mine.includes(x) && theirs.includes(x));
  const b = keep(base), m = keep(mine), t = keep(theirs);
  const mineMoved = !equal(b, m), theirsMoved = !equal(b, t);
  if (mineMoved && theirsMoved && !equal(m, t)) return null;
  const [lead, other] = mineMoved ? [mine, theirs] : [theirs, mine];
  const gone = (x: string) => base.includes(x) && (!mine.includes(x) || !theirs.includes(x));
  return [...new Set([...lead, ...other])].filter((x) => !gone(x));
}

export interface MergeResult {
  /** Champs à écrire sur le serveur. */
  write: Fields;
  /** Champs modifiés des deux côtés : la version du serveur reste en place, la mienne est mise de côté. */
  conflicts: { field: string; mine: unknown; theirs: unknown }[];
}

export function mergePatch(remote: Fields, patch: Fields, base: Fields): MergeResult {
  const out: MergeResult = { write: {}, conflicts: [] };
  for (const [field, mine] of Object.entries(patch)) {
    const theirs = remote[field] ?? null;
    if (equal(theirs, mine)) continue;
    if (equal(theirs, base[field]) || CATALOG_FIELDS.has(field)) { out.write[field] = mine; continue; }
    const arrays = [base[field] ?? [], mine, theirs];
    if (arrays.every(Array.isArray)) {
      const [b, m, t] = arrays as [string[], string[], string[]];
      const merged = SET_FIELDS.has(field) ? mergeSet(b, m, t) : ORDERED_FIELDS.has(field) ? mergeOrder(b, m, t) : null;
      if (merged) { if (!equal(merged, theirs)) out.write[field] = merged; continue; }
    }
    out.conflicts.push({ field, mine, theirs });
  }
  // La taille suit la couverture : jamais un conflit à part.
  if (out.conflicts.some((c) => c.field === "coverId")) delete out.write.coverBytes;
  out.conflicts = out.conflicts.filter((c) => c.field !== "coverBytes" || !Object.hasOwn(patch, "coverId"));
  return out;
}

/** Historique : seules les modifications de contenu sont utiles à relire. */
const LOGGED: Partial<Record<EntityName, string[]>> = {
  books: ["title", "subtitle", "authors", "publisher", "publishedDate", "pageCount", "isbn", "language", "genres", "series", "description", "rating", "status"],
  reviews: ["title", "text", "rating"],
  notes: ["text", "page"],
  quotes: ["text", "page", "comment"],
  readingSessions: ["startDate", "endDate", "state", "rating", "thoughts"],
  lists: ["name", "description"],
  musicListens: ["review", "rating"],
};
const LOG_MAX = 12;
const LOG_BYTES = 60_000;
const LOG_WINDOW = 10 * 60_000;

export function appendLog(coll: EntityName, remote: Fields, write: Fields, by: string, at: number): LogEntry[] | undefined {
  const prev: Fields = {};
  for (const f of LOGGED[coll] ?? []) if (f in write && remote[f] !== null && remote[f] !== undefined && remote[f] !== "") prev[f] = remote[f];
  const log = (remote.log as LogEntry[] | undefined) ?? [];
  if (!Object.keys(prev).length) return undefined;
  const last = log.at(-1);
  // Une même séance d'écriture (enregistrement automatique) ne crée qu'une étape.
  if (last && last.by === by && at - last.at < LOG_WINDOW && Object.keys(prev).every((k) => k in last.prev)) return undefined;
  const next = [...log, { at, by, prev }].slice(-LOG_MAX);
  while (next.length > 1 && JSON.stringify(next).length > LOG_BYTES) next.shift();
  return JSON.stringify(next).length > LOG_BYTES * 4 ? log : next;
}
