import type { Book, BookList, Cover, Note, Reading, ReadingStatus, Settings } from "../types";
import { colorFromString } from "../domain/dimensions";
import { today } from "../domain/text";
import { db, DEFAULT_SETTINGS, uid } from "./db";

export function newBook(data: Partial<Book> & { title: string }): Book {
  const now = Date.now();
  return {
    authors: [], genres: [], tags: [], status: "to-read", favorite: false, rating: null, owned: true,
    format: "broche", finish: "paper", orientation: "spine", placement: "auto", pageCount: null,
    spineColor: colorFromString(data.title + (data.authors?.[0] ?? "")),
    shelfOrder: now, coverId: null, deletedAt: null,
    ...data,
    id: data.id ?? uid(),
    createdAt: data.createdAt ?? now,
    updatedAt: now,
  };
}

export async function addBook(data: Partial<Book> & { title: string }) {
  const book = newBook(data);
  await db.books.add(book);
  // Demande au navigateur de ne pas purger la base sous pression de stockage.
  if (typeof navigator !== "undefined") void navigator.storage?.persist?.();
  return book;
}

export const updateBook = (id: string, patch: Partial<Book>) => db.books.update(id, { ...patch, updatedAt: Date.now() });
export const trashBook = (id: string) => updateBook(id, { deletedAt: Date.now() });
export const restoreBook = (id: string) => updateBook(id, { deletedAt: null });

export async function purgeBook(id: string) {
  await db.transaction("rw", [db.books, db.covers, db.readings, db.notes, db.lists], async () => {
    await db.books.delete(id);
    await db.covers.where("bookId").equals(id).delete();
    await db.readings.where("bookId").equals(id).delete();
    await db.notes.where("bookId").equals(id).delete();
    await db.lists.toCollection().modify((l) => { l.bookIds = l.bookIds.filter((x) => x !== id); });
  });
}

export async function saveCover(bookId: string, data: Omit<Cover, "id" | "bookId" | "updatedAt">, spineColor?: string) {
  await db.transaction("rw", [db.books, db.covers], async () => {
    await db.covers.where("bookId").equals(bookId).delete();
    const id = uid();
    await db.covers.add({ ...data, id, bookId, updatedAt: Date.now() });
    await updateBook(bookId, { coverId: id, remoteCover: undefined, ...(spineColor ? { spineColor } : {}) });
  });
}

export async function removeCover(bookId: string) {
  await db.covers.where("bookId").equals(bookId).delete();
  await updateBook(bookId, { coverId: null, remoteCover: undefined });
}

/** Le statut du livre suit la lecture la plus récente ; l'historique n'est jamais écrasé. */
export async function saveReading(data: Partial<Reading> & { bookId: string }) {
  const now = Date.now();
  const existing = data.id ? await db.readings.get(data.id) : undefined;
  const reading: Reading = {
    state: "finished", rating: null, ...existing, ...data,
    id: data.id ?? uid(), createdAt: existing?.createdAt ?? now, updatedAt: now,
  } as Reading;
  await db.readings.put(reading);
  const all = await db.readings.where("bookId").equals(data.bookId).toArray();
  const stamp = (r: Reading) => r.endDate || r.startDate || "";
  const latest = all.sort((a, b) => stamp(b).localeCompare(stamp(a)) || b.createdAt - a.createdAt)[0];
  const status: ReadingStatus = latest.state === "finished" ? "read" : latest.state;
  await updateBook(data.bookId, {
    status,
    ...(latest.id === reading.id && reading.rating !== null ? { rating: reading.rating } : {}),
  });
  return reading;
}

export const deleteReading = (id: string) => db.readings.delete(id);

export async function setStatus(bookId: string, status: ReadingStatus) {
  const open = (await db.readings.where("bookId").equals(bookId).toArray()).find((r) => r.state === "reading" || r.state === "paused");
  if (status === "reading") {
    if (open) await saveReading({ ...open, state: "reading" });
    else await saveReading({ bookId, state: "reading", startDate: today() });
  } else if (open && status !== "to-read") {
    const state = status === "read" ? "finished" : status === "paused" ? "paused" : "abandoned";
    await saveReading({ ...open, state, endDate: state === "paused" ? undefined : today() });
  }
  await updateBook(bookId, { status });
}

export async function saveNote(data: Partial<Note> & { bookId: string; text: string }) {
  const now = Date.now();
  const existing = data.id ? await db.notes.get(data.id) : undefined;
  const note: Note = { type: "note", tags: [], ...existing, ...data, id: data.id ?? uid(), createdAt: existing?.createdAt ?? now, updatedAt: now };
  await db.notes.put(note);
  return note;
}
export const deleteNote = (id: string) => db.notes.delete(id);

export async function createList(data: Partial<BookList> & { name: string }) {
  const now = Date.now();
  const list: BookList = { kind: "manual", bookIds: [], exposed: false, ...data, id: uid(), createdAt: now, updatedAt: now };
  await db.lists.add(list);
  return list;
}
export const updateList = (id: string, patch: Partial<BookList>) => db.lists.update(id, { ...patch, updatedAt: Date.now() });
export const deleteList = (id: string) => db.lists.delete(id);

export async function toggleInList(listId: string, bookId: string) {
  const list = await db.lists.get(listId);
  if (!list) return;
  const has = list.bookIds.includes(bookId);
  await updateList(listId, { bookIds: has ? list.bookIds.filter((x) => x !== bookId) : [...list.bookIds, bookId] });
}

export async function saveSettings(patch: Partial<Settings>) {
  const current = (await db.settings.get("settings")) ?? DEFAULT_SETTINGS;
  await db.settings.put({ ...current, ...patch, key: "settings" });
}
