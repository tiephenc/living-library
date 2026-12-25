/** Sauvegarde indépendante du nuage : archive ZIP (bibliotheque.json + images). Tout se passe dans le navigateur. */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import type { Book, Entity, Library, Preferences } from "../domain/types";
import { colorFor } from "../domain/dimensions";
import { toIsbn13 } from "../domain/isbn";
import { isoDate, normalize, uid } from "../domain/text";
import { bookDefaults, change, DEFAULT_PREFS, notify, WISHES_SINCE } from "./actions";
import { local, type CoverRow, type PendingOp } from "./db";
import type { Table } from "dexie";
import type { SyncEngine } from "./sync";

export const BACKUP_VERSION = 2;
const APP = "the-living-library";
const TABLES = ["books", "readingSessions", "reviews", "notes", "quotes", "lists", "collections"] as const;
type TableName = (typeof TABLES)[number];

export interface Backup extends Library {
  exportedAt: string;
  preferences: Partial<Preferences> | null;
  covers: Required<CoverRow>[];
}

const strip = <T extends Entity>({ rev: _r, updatedBy: _b, deleted: _d, log: _l, ...rest }: T) => rest;
const extension = (mime: string) => (mime === "image/webp" ? "webp" : "jpg");

/** Les images absentes de cet appareil sont d'abord récupérées dans Firestore ; un manque est signalé, jamais tu. */
export async function createBackup(engine: Pick<SyncEngine, "cover">, progress?: (done: number, total: number) => void) {
  const db = local();
  const data = {} as Record<TableName, unknown[]>;
  for (const t of TABLES) data[t] = (await db.entity(t).toArray()).filter((e) => !e.deleted).map((e) => strip(e as Entity));
  const prefs = await db.entity("preferences").get("main");
  const withCover = (data.books as Book[]).filter((b) => b.coverId);
  const files: Zippable = {};
  const covers: Omit<CoverRow, "full" | "thumb">[] = [];
  const missing: string[] = [];
  let done = 0;
  for (const b of withCover) {
    const [full, thumb] = await Promise.all([engine.cover(b.coverId!, "full"), engine.cover(b.coverId!, "thumb")]);
    const row = await db.covers.get(b.coverId!);
    if (full && thumb && row) {
      const ext = extension(row.mime);
      files[`couvertures/${b.coverId}.${ext}`] = [new Uint8Array(full), { level: 0 }];
      files[`couvertures/${b.coverId}.mini.${ext}`] = [new Uint8Array(thumb), { level: 0 }];
      covers.push({ id: b.coverId!, bookId: b.id, mime: row.mime, width: row.width, height: row.height });
    } else missing.push(b.title);
    progress?.(++done, withCover.length);
  }
  const { googleApiKey: _k, ...safePrefs } = prefs ? strip(prefs) : { googleApiKey: null };
  files["bibliotheque.json"] = strToU8(JSON.stringify({ app: APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), ...data, covers, preferences: safePrefs }, null, 1));
  return { bytes: zipSync(files), missing, books: data.books.length, covers: covers.length };
}

export function parseBackup(bytes: Uint8Array): Backup {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { throw new Error("Ce fichier n’est pas une sauvegarde lisible (archive .zip attendue)."); }
  const main = files["bibliotheque.json"];
  if (!main) {
    if (files["library.json"]) return parseLegacy(JSON.parse(strFromU8(files["library.json"])), (id) => files[`covers/${id}.jpg`], (id) => files[`covers/${id}.thumb.jpg`]);
    throw new Error("Archive invalide : bibliotheque.json est absent.");
  }
  const json = JSON.parse(strFromU8(main));
  if (json.app !== APP) throw new Error("Cette archive ne provient pas de The Living Library.");
  if (json.version > BACKUP_VERSION) throw new Error("Cette sauvegarde vient d’une version plus récente de l’application.");
  for (const t of TABLES) if (!Array.isArray(json[t]) || json[t].some((e: Entity) => typeof e?.id !== "string")) throw new Error(`Sauvegarde abîmée : « ${t} » est illisible.`);
  if (json.books.some((b: Book) => typeof b.title !== "string" || !Array.isArray(b.authors))) throw new Error("Sauvegarde abîmée : certains livres sont incomplets.");
  const covers = (json.covers ?? []).flatMap((c: CoverRow) => {
    const ext = extension(c.mime), full = files[`couvertures/${c.id}.${ext}`], thumb = files[`couvertures/${c.id}.mini.${ext}`];
    return full && thumb ? [{ ...c, full: full.slice().buffer, thumb: thumb.slice().buffer }] : [];
  });
  return { ...json, covers };
}

/** Convertit les données de la première version de l'application (locale, non synchronisée). */
export function parseLegacy(j: any, full: (id: string) => Uint8Array | undefined, thumb: (id: string) => Uint8Array | undefined): Backup {
  const meta = (e: any) => ({ id: e.id, createdAt: e.createdAt, updatedAt: e.updatedAt, rev: 0 });
  const day = (ms: number) => isoDate(new Date(ms));
  const out: Backup = { exportedAt: j.exportedAt ?? new Date().toISOString(), preferences: null, books: [], readingSessions: [], reviews: [], notes: [], quotes: [], lists: [], collections: [], covers: [] };
  for (const c of j.covers ?? []) {
    const f = full(c.id), t = thumb(c.id) ?? f;
    if (f && t) out.covers.push({ id: c.id, bookId: c.bookId, mime: c.mime ?? "image/jpeg", width: 600, height: 900, full: f.slice().buffer as ArrayBuffer, thumb: t.slice().buffer as ArrayBuffer });
  }
  for (const b of j.books ?? []) {
    if (b.demo) continue;
    const cover = out.covers.find((c) => c.id === b.coverId);
    out.books.push({
      ...meta(b),
      ...bookDefaults({
        title: b.title, subtitle: b.subtitle || null, authors: b.authors ?? [], publisher: b.publisher || null, publishedDate: b.publishedDate || null,
        pageCount: b.pageCount || null, isbn: b.isbn || null, language: b.language || null, genres: b.genres ?? [], series: b.series || null,
        description: b.description || null, status: b.status ?? "to-read", favorite: !!b.favorite, rating: b.rating ?? null, tags: b.tags ?? [],
        owned: b.owned !== false, format: b.format ?? "broche", height: b.dims?.height ?? null, width: b.dims?.width ?? null, thickness: b.dims?.thickness ?? null,
        spineColor: /^#[0-9a-f]{6}$/.test(b.spineColor) ? b.spineColor : colorFor(b.title), orientation: b.orientation ?? "spine",
        coverId: cover?.id ?? null, coverBytes: cover ? cover.full.byteLength + cover.thumb.byteLength : 0, remoteCover: b.remoteCover ?? null, trashedAt: b.deletedAt ?? null,
      }),
    });
    if (b.review) out.reviews.push({ ...meta(b), id: `${b.id.slice(0, 32)}-avis`, bookId: b.id, sessionId: null, title: null, text: b.review, date: day(b.updatedAt), rating: b.rating ?? null, tags: [], hidden: false });
  }
  const known = new Set(out.books.map((b) => b.id));
  for (const r of j.readings ?? []) if (known.has(r.bookId)) out.readingSessions.push({ ...meta(r), bookId: r.bookId, startDate: r.startDate || null, endDate: r.endDate || null, state: r.state, rating: r.rating ?? null, thoughts: r.review || null });
  for (const n of j.notes ?? []) {
    if (!known.has(n.bookId)) continue;
    const base = { ...meta(n), bookId: n.bookId, text: n.text, page: n.page || null, date: day(n.createdAt), tags: n.tags ?? [] };
    if (n.type === "quote") out.quotes.push({ ...base, comment: n.comment || null });
    else out.notes.push({ ...base, kind: n.type, text: n.comment ? `${n.text}\n\n${n.comment}` : n.text });
  }
  for (const l of j.lists ?? []) out.lists.push({ ...meta(l), name: l.name, description: l.description || null, kind: l.kind, bookIds: l.bookIds ?? [], rules: l.rules ? { filters: l.rules.filters ?? {}, sort: l.rules.sort === "manual" ? "added" : l.rules.sort, dir: l.rules.dir, limit: l.rules.limit ?? null } : null, coverBookId: null, visibility: l.exposed ? "home" : "normal" });
  return out;
}

const titleKey = (b: Book) => `${normalize(b.title)}|${normalize(b.authors[0] ?? "")}`;

export interface ImportPlan {
  added: Book[];
  /** Même identifiant : déjà dans la bibliothèque. */
  same: Book[];
  /** Même ISBN, ou même titre et auteur, sous un autre identifiant. */
  duplicates: { incoming: Book; existing: Book }[];
  counts: Record<Exclude<TableName, "books">, number>;
  covers: number;
}

export async function planImport(backup: Backup): Promise<ImportPlan> {
  const db = local();
  const mine = (await db.entity("books").toArray()).filter((b) => !b.deleted);
  const byId = new Map(mine.map((b) => [b.id, b]));
  const byIsbn = new Map(mine.filter((b) => b.isbn).map((b) => [toIsbn13(b.isbn!), b]));
  const byTitle = new Map(mine.map((b) => [titleKey(b), b]));
  const plan: ImportPlan = { added: [], same: [], duplicates: [], counts: {} as ImportPlan["counts"], covers: 0 };
  for (const b of backup.books) {
    if (byId.has(b.id)) { plan.same.push(b); continue; }
    const twin = (b.isbn && byIsbn.get(toIsbn13(b.isbn))) || byTitle.get(titleKey(b));
    if (twin) plan.duplicates.push({ incoming: b, existing: twin });
    else plan.added.push(b);
  }
  for (const t of TABLES) {
    if (t === "books") continue;
    const ids = new Set((await db.entity(t).toArray()).filter((e) => !e.deleted).map((e) => e.id));
    plan.counts[t] = backup[t].filter((e) => !ids.has(e.id)).length;
  }
  const added = new Set(plan.added.map((b) => b.id));
  plan.covers = backup.covers.filter((c) => added.has(c.bookId) || plan.duplicates.some((d) => d.incoming.id === c.bookId && !d.existing.coverId)).length;
  return plan;
}

const EMPTY = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

/**
 * N'écrase et ne supprime rien : ajoute ce qui manque, complète les champs vides.
 * `merge` réunit les doublons probables ; `keep` les garde côte à côte.
 */
export async function applyImport(backup: Backup, duplicates: "merge" | "keep"): Promise<ImportPlan> {
  const db = local();

  // 1. Tout préparer en mémoire.
  const plan = await planImport(backup);
  const target = new Map<string, string>(), covers: CoverRow[] = [];
  const addCover = (bookId: string, from: string) => {
    const c = backup.covers.find((x) => x.bookId === from);
    if (!c) return null;
    const id = uid();
    covers.push({ ...c, id, bookId });
    return { coverId: id, coverBytes: c.full.byteLength + c.thumb.byteLength };
  };
  // Une sauvegarde d'avant la séparation des envies notait « à lire » comme possédé.
  const before = Date.parse(backup.exportedAt) < WISHES_SINCE, opened = new Set(backup.readingSessions.map((s) => s.bookId));
  const wish = (b: Book) => (before && b.status === "to-read" && !opened.has(b.id) ? { owned: false } : {});
  const ready = (b: Book): Book => ({ ...bookDefaults(b), ...b, ...wish(b), coverId: null, coverBytes: 0, ...addCover(b.id, b.id) });
  const books = plan.added.map(ready), patches = new Map<string, Record<string, unknown>>();
  for (const { incoming, existing } of plan.duplicates) {
    if (duplicates === "keep") { books.push(ready(incoming)); continue; }
    target.set(incoming.id, existing.id);
    const patch: Record<string, unknown> = {}, known = bookDefaults({ title: "x" });
    for (const [k, v] of Object.entries(incoming))
      if (k in known && !["coverId", "coverBytes", "trashedAt"].includes(k) && EMPTY((existing as unknown as Record<string, unknown>)[k]) && !EMPTY(v)) patch[k] = v;
    if (!existing.coverId && !patches.get(existing.id)?.coverId) Object.assign(patch, addCover(existing.id, incoming.id));
    if (Object.keys(patch).length) patches.set(existing.id, { ...patch, ...patches.get(existing.id) });
  }
  const to = (id: string) => target.get(id) ?? id;
  const rows: { coll: TableName; entity: Entity & Record<string, unknown> }[] = books.map((entity) => ({ coll: "books", entity: entity as never }));
  for (const coll of TABLES) {
    if (coll === "books") continue;
    const ids = new Set((await db.entity(coll).toArray()).filter((e) => !e.deleted).map((e) => e.id));
    for (const e of backup[coll]) {
      if (ids.has(e.id)) continue;
      const moved: any = { ...e };
      if (moved.bookId) moved.bookId = to(moved.bookId);
      if (moved.bookIds) moved.bookIds = [...new Set((moved.bookIds as string[]).map(to))];
      if (moved.coverBookId) moved.coverBookId = to(moved.coverBookId);
      rows.push({ coll, entity: moved });
    }
  }
  // Préférences : seulement sur une bibliothèque qui n'en a pas encore.
  const prefs = backup.preferences && !(await db.entity("preferences").get("main"))
    ? Object.fromEntries(Object.entries(backup.preferences).filter(([k]) => k in DEFAULT_PREFS)) : {};

  // 2. Enregistrer par lots, en une seule transaction : la restauration réussit en entier ou ne change rien.
  const now = Date.now();
  if (rows.length || patches.size || Object.keys(prefs).length)
    await db.transaction("rw", [...TABLES.map((t) => db.entity(t)), db.entity("preferences"), db.outbox, db.covers, db.coverOps], async () => {
      const ops: PendingOp[] = [];
      for (const coll of TABLES) {
        const incoming = rows.filter((r) => r.coll === coll).map((r) => r.entity);
        if (!incoming.length) continue;
        const table = db.entity(coll) as unknown as Table<Entity, string>, old = await table.bulkGet(incoming.map((e) => e.id)), fresh: Entity[] = [];
        for (const [i, e] of incoming.entries()) {
          const { id, createdAt, updatedAt: _u, rev: _r, updatedBy: _b, log: _l, ...rest } = e;
          const data = { ...rest, deleted: false };
          // Une fiche supprimée ici suit le chemin habituel : elle peut avoir des envois en attente.
          if (old[i]) { await change(coll, id, data as never, undefined, true); continue; }
          fresh.push({ ...data, id, createdAt: createdAt || now, updatedAt: now, rev: 0 });
          ops.push({ opId: uid(), coll, id, patch: data, base: Object.fromEntries(Object.keys(data).map((k) => [k, null])), baseRev: 0, at: now });
        }
        if (fresh.length) await table.bulkPut(fresh);
      }
      if (ops.length) await db.outbox.bulkAdd(ops);
      if (covers.length) {
        await db.covers.bulkPut(covers);
        await db.coverOps.bulkAdd(covers.map((c) => ({ kind: "put" as const, coverId: c.id, bookId: c.bookId })));
      }
      for (const [id, patch] of patches) await change("books", id, patch as never);
      if (Object.keys(prefs).length) await change("preferences", "main", prefs as never);
    });
  notify();
  return plan;
}

export function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Lit la base locale laissée sur cet appareil par la première version. Lecture seule : elle n'est jamais modifiée. */
export async function readLegacyDevice(): Promise<Backup | null> {
  const names = (await indexedDB.databases?.().catch(() => [])) ?? [];
  if (!names.some((d) => d.name === "living-library")) return null;
  const { default: Dexie } = await import("dexie");
  const old = await new Dexie("living-library").open().catch(() => null);
  if (!old) return null;
  try {
    const all = (t: string): Promise<any[]> => (old.tables.some((x) => x.name === t) ? old.table(t).toArray() : Promise.resolve([]));
    const [books, readings, notes, lists, covers] = await Promise.all(["books", "readings", "notes", "lists", "covers"].map(all));
    const byId = new Map(covers!.map((c) => [c.id, c]));
    const u8 = (b?: ArrayBuffer) => (b ? new Uint8Array(b) : undefined);
    const backup = parseLegacy({ books, readings, notes, lists, covers }, (id) => u8(byId.get(id)?.full), (id) => u8(byId.get(id)?.thumb));
    return backup.books.length ? backup : null;
  } finally { old.close(); }
}
