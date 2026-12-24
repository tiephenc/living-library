import Dexie, { type Table } from "dexie";
import type { Book, BookList, Cover, Note, Reading, Settings } from "../types";

/**
 * Base locale. RÈGLE DE MIGRATION : ne jamais modifier une version publiée ;
 * ajouter `this.version(n+1).stores(...).upgrade(...)` pour préserver les données.
 */
export class LibraryDB extends Dexie {
  books!: Table<Book, string>;
  covers!: Table<Cover, string>;
  readings!: Table<Reading, string>;
  notes!: Table<Note, string>;
  lists!: Table<BookList, string>;
  settings!: Table<Settings, string>;

  constructor(name = "living-library") {
    super(name);
    this.version(1).stores({
      books: "id, isbn, createdAt",
      covers: "id, bookId",
      readings: "id, bookId, endDate",
      notes: "id, bookId, createdAt",
      lists: "id",
      settings: "key",
    });
  }
}

export const db = new LibraryDB();

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const DEFAULT_SETTINGS: Settings = {
  key: "settings",
  ambiance: "golden",
  use3d: true,
  reduceMotion: false,
  librarySort: "author",
  googleApiKey: "",
  lastBackupAt: null,
};
