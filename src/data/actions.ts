/** Toutes les écritures de l'application passent ici : base locale + file d'attente, dans une même transaction. */
import Dexie from "dexie";
import type {
  Book, BookList, Collection, Conflict, Entity, EntityMap, EntityName, Note, Preferences, Quote, ReadingSession, ReadingStatus, Review,
} from "../domain/types";
import { colorFor } from "../domain/dimensions";
import { isWish } from "../domain/filters";
import { isoDate, uid } from "../domain/text";
import { local, type CoverRow } from "./db";
import { equal } from "./merge";

let listener: () => void = () => {};
export const onEnqueue = (fn: () => void) => { listener = fn; };
/** Lance l'envoi. Dans une transaction englobante, c'est à elle de le faire une fois terminée. */
export const notify = () => { if (!Dexie.currentTransaction) listener(); };

const writing = new Set<Promise<unknown>>();
const track = <T>(p: Promise<T>): Promise<T> => { writing.add(p); const done = () => { writing.delete(p); }; p.then(done, done); return p; };
/** Attend la fin des écritures locales déjà lancées. */
export const settled = async () => { while (writing.size) await Promise.allSettled(writing); };

type Patch<K extends EntityName> = Partial<Omit<EntityMap[K], keyof Entity>> & { deleted?: boolean };

/** Applique une modification localement et la met en file. `base` : valeurs de départ si l'éditeur les connaît mieux. */
export async function change<K extends EntityName>(coll: K, id: string, patch: Patch<K>, base?: Record<string, unknown>, force = false): Promise<void> {
  const db = local();
  const table = db.entity(coll);
  await db.transaction("rw", table, db.outbox, async () => {
    const current = (await table.get(id)) as unknown as Record<string, unknown> | undefined;
    const next: Record<string, unknown> = {}, from: Record<string, unknown> = {};
    for (const [k, raw] of Object.entries(patch)) {
      const v = raw === undefined ? null : raw;
      if (!force && current && equal(current[k], v) && !(base && k in base && !equal(base[k], v))) continue;
      next[k] = v;
      from[k] = base && k in base ? base[k] ?? null : current?.[k] ?? null;
    }
    if (current && !Object.keys(next).length) return;
    const now = Date.now();
    await table.put({ createdAt: now, rev: 0, deleted: false, ...current, ...next, id, updatedAt: now } as never);
    const last = (await db.outbox.where("[coll+id]").equals([coll, id]).sortBy("seq")).at(-1);
    if (last && (!last.sent || last.error)) {
      await db.outbox.put({ ...last, opId: uid(), patch: { ...last.patch, ...next }, base: { ...from, ...last.base }, sent: false, error: undefined });
    } else {
      await db.outbox.add({ opId: uid(), coll, id, patch: next, base: from, baseRev: (current?.rev as number) ?? 0, at: now });
    }
  });
  notify();
}

export const remove = (coll: EntityName, id: string) => change(coll, id, { deleted: true } as never);
/** Annule une suppression à partir de la copie gardée par l'interface. */
export function restore<K extends EntityName>(coll: K, entity: EntityMap[K]) {
  const { id, rev: _r, createdAt: _c, updatedAt: _u, updatedBy: _b, log: _l, ...data } = entity;
  return change(coll, id, { ...data, deleted: false } as never, undefined, true);
}

// ───────────── Livres ─────────────

export type BookInput = Partial<Omit<Book, keyof Entity>> & { title: string };
export function bookDefaults(data: BookInput): Omit<Book, keyof Entity> {
  return {
    subtitle: null, authors: [], publisher: null, publishedDate: null, pageCount: null, isbn: null, language: null, genres: [],
    series: null, description: null, status: "to-read", favorite: false, rating: null, tags: [], collectionIds: [], owned: true,
    format: "broche", height: null, width: null, thickness: null, spineColor: colorFor(data.title + (data.authors?.[0] ?? "")),
    orientation: "spine", coverId: null, coverBytes: 0, remoteCover: null, remoteCoverSource: null, trashedAt: null, ...data,
  };
}
export async function addBook(data: BookInput): Promise<string> {
  const id = uid();
  await change("books", id, bookDefaults(data));
  void navigator.storage?.persist?.();
  return id;
}
/** Séparation entre la bibliothèque et les envies. Toujours une date passée : dans le futur, elle reclasserait aussi les livres ajoutés depuis. */
export const WISHES_SINCE = Date.parse("2026-12-25T16:16:00Z");
/**
 * Avant cette date, « À lire » enregistrait le livre comme possédé, alors qu'il s'agissait d'une envie.
 * Ces fiches sont corrigées une fois : la correction change leur date, qui les met hors d'atteinte ensuite.
 * Un livre déjà lu et remis « à lire » a une lecture au journal : il reste en rayon.
 */
export async function separateWishes(): Promise<number> {
  const db = local();
  const read = new Set((await db.entity("readingSessions").toArray()).filter((s) => !s.deleted).map((s) => s.bookId));
  const wishes = (await db.entity("books").toArray()).filter((b) => !b.deleted && b.owned && b.status === "to-read" && b.updatedAt < WISHES_SINCE && !read.has(b.id));
  for (const b of wishes) await updateBook(b.id, { owned: false });
  return wishes.length;
}
/** Une envie qu'on commence, ou qu'on a lue, entre dans la bibliothèque. */
const entering = async (id: string, status: ReadingStatus) => {
  const book = await local().entity("books").get(id);
  return book && isWish(book) && status !== "to-read" ? { owned: true } : {};
};
export const updateBook = (id: string, patch: Patch<"books">, base?: Record<string, unknown>) => change("books", id, patch, base);
export const trashBook = (id: string) => updateBook(id, { trashedAt: Date.now() });
export const untrashBook = (id: string) => updateBook(id, { trashedAt: null });

/** Suppression définitive : le livre, ses couvertures et tout ce qui lui est rattaché. */
export async function purgeBook(id: string) {
  const db = local();
  const book = await db.entity("books").get(id);
  for (const coll of ["readingSessions", "reviews", "notes", "quotes"] as const)
    for (const e of await db.entity(coll).where("bookId").equals(id).toArray()) if (!e.deleted) await remove(coll, e.id);
  for (const l of await db.entity("lists").toArray())
    if (!l.deleted && l.bookIds?.includes(id)) await change("lists", l.id, { bookIds: l.bookIds.filter((x) => x !== id), ...(l.coverBookId === id ? { coverBookId: null } : {}) });
  await remove("books", id);
  if (book?.coverId) await db.coverOps.add({ kind: "delete", coverId: book.coverId, bookId: id });
  notify();
}

// ───────────── Couvertures ─────────────

/** L'ancienne image n'est supprimée du serveur qu'après l'enregistrement confirmé de la nouvelle. */
export async function setCover(bookId: string, cover: Required<Omit<CoverRow, "id" | "bookId">>, extra: Patch<"books"> = {}) {
  const db = local();
  const id = uid();
  const old = (await db.entity("books").get(bookId))?.coverId;
  await db.transaction("rw", db.covers, db.coverOps, async () => {
    await db.covers.put({ ...cover, id, bookId });
    await db.coverOps.add({ kind: "put", coverId: id, bookId });
  });
  await updateBook(bookId, { coverId: id, coverBytes: cover.full.byteLength + cover.thumb.byteLength, ...extra });
  if (old) await db.coverOps.add({ kind: "delete", coverId: old, bookId });
  notify();
  return id;
}
export async function removeCover(bookId: string) {
  const db = local();
  const old = (await db.entity("books").get(bookId))?.coverId;
  await updateBook(bookId, { coverId: null, coverBytes: 0, remoteCover: null, remoteCoverSource: null });
  if (old) await db.coverOps.add({ kind: "delete", coverId: old, bookId });
  notify();
}

// ───────────── Journal ─────────────

const stamp = (s: ReadingSession) => s.endDate ?? s.startDate ?? "";
/** Le statut du livre suit la session la plus récente ; aucune session passée n'est modifiée. */
export async function saveSession(data: Partial<Omit<ReadingSession, keyof Entity>> & { bookId: string }, id = uid()) {
  const db = local();
  const existing = await db.entity("readingSessions").get(id);
  await change("readingSessions", id, existing ? data : { startDate: null, endDate: null, state: "finished", rating: null, thoughts: null, ...data });
  const all = (await db.entity("readingSessions").where("bookId").equals(data.bookId).toArray()).filter((s) => !s.deleted);
  const latest = all.sort((a, b) => stamp(b).localeCompare(stamp(a)) || b.createdAt - a.createdAt)[0]!;
  const status = latest.state === "finished" ? "read" : latest.state;
  await updateBook(data.bookId, {
    status, ...(await entering(data.bookId, status)),
    ...(latest.id === id && latest.rating !== null ? { rating: latest.rating } : {}),
  });
  return id;
}

export async function setStatus(bookId: string, status: ReadingStatus) {
  const db = local();
  const open = (await db.entity("readingSessions").where("bookId").equals(bookId).toArray())
    .filter((s) => !s.deleted && (s.state === "reading" || s.state === "paused")).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (status === "reading") await saveSession(open ? { bookId, state: "reading", endDate: null } : { bookId, state: "reading", startDate: isoDate() }, open?.id);
  else if (open && status !== "to-read") {
    const state = status === "read" ? "finished" : status;
    await saveSession({ bookId, state, endDate: state === "paused" ? null : isoDate() }, open.id);
  }
  await updateBook(bookId, { status, ...(await entering(bookId, status)) });
}

export const saveReview = (data: Partial<Omit<Review, keyof Entity>> & { bookId: string }, id = uid(), base?: Record<string, unknown>) => track((async () => {
  const exists = await local().entity("reviews").get(id);
  await change("reviews", id, exists ? data : { sessionId: null, title: null, text: "", date: isoDate(), rating: null, tags: [], hidden: false, ...data }, base);
  return id;
})());
export const saveNote = (data: Partial<Omit<Note, keyof Entity>> & { bookId: string }, id = uid(), base?: Record<string, unknown>) => track((async () => {
  const exists = await local().entity("notes").get(id);
  await change("notes", id, exists ? data : { kind: "note", text: "", page: null, date: isoDate(), tags: [], ...data }, base);
  return id;
})());
export const saveQuote = (data: Partial<Omit<Quote, keyof Entity>> & { bookId: string }, id = uid(), base?: Record<string, unknown>) => track((async () => {
  const exists = await local().entity("quotes").get(id);
  await change("quotes", id, exists ? data : { text: "", page: null, date: isoDate(), tags: [], comment: null, ...data }, base);
  return id;
})());

// ───────────── Listes et collections ─────────────

export async function createList(data: Partial<Omit<BookList, keyof Entity>> & { name: string }) {
  const id = uid();
  await change("lists", id, { description: null, kind: "manual", bookIds: [], rules: null, coverBookId: null, visibility: "normal", ...data });
  return id;
}
export async function toggleInList(listId: string, bookId: string) {
  const list = await local().entity("lists").get(listId);
  if (!list) return;
  await change("lists", listId, { bookIds: list.bookIds.includes(bookId) ? list.bookIds.filter((x) => x !== bookId) : [...list.bookIds, bookId] });
}
export async function createCollection(data: Partial<Omit<Collection, keyof Entity>> & { name: string }) {
  const id = uid();
  await change("collections", id, { description: null, color: colorFor(data.name), plant: 0, ...data });
  return id;
}
export async function deleteCollection(id: string) {
  for (const b of await local().entity("books").toArray())
    if (!b.deleted && b.collectionIds?.includes(id)) await updateBook(b.id, { collectionIds: b.collectionIds.filter((c) => c !== id) });
  await remove("collections", id);
}

// ───────────── Préférences ─────────────

export const DEFAULT_PREFS: Omit<Preferences, keyof Entity> = {
  displayName: null, theme: "auto", motion: "auto", libraryView: "grid", librarySort: "added", libraryDir: "desc",
  shelfGroup: "none", yearlyGoal: null, googleApiKey: null,
};
export const savePrefs = (patch: Patch<"preferences">) => change("preferences", "main", patch);

// ───────────── Conflits ─────────────

export async function resolveConflict(c: Conflict, choice: "mine" | "theirs" | "both") {
  const db = local();
  if (c.field === "deleted") {
    const doomed = choice === "mine" ? c.mine === true : c.theirs === true;
    if (doomed) { if (c.coll === "books") await purgeBook(c.entityId); else await remove(c.coll, c.entityId); }
  } else {
    const value = choice === "mine" ? c.mine : choice === "theirs" ? c.theirs : `${c.theirs ?? ""}\n\n${c.mine ?? ""}`.trim();
    if (c.field === "coverId") {
      const kept = value as string | null, dropped = (choice === "mine" ? c.theirs : c.mine) as string | null;
      const row = kept ? await db.covers.get(kept) : undefined;
      await updateBook(c.entityId, { coverId: kept, ...(row?.full && row.thumb ? { coverBytes: row.full.byteLength + row.thumb.byteLength } : {}) });
      if (dropped) await db.coverOps.add({ kind: "delete", coverId: dropped, bookId: c.entityId });
    } else await change(c.coll, c.entityId, { [c.field]: value } as never);
  }
  await remove(db.space.conflicts, c.id);
}

/** Une fiche ouverte puis refermée sans rien écrire ne laisse pas de trace ; un texte en cours d'enregistrement, si. */
export async function dropIfEmpty(coll: "notes" | "quotes" | "reviews", id: string) {
  await settled();
  const e = await local().entity(coll).get(id);
  if (e && !e.deleted && !e.text.trim() && !("title" in e && e.title) && !("comment" in e && e.comment)) await remove(coll, id);
}
