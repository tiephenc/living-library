/** Pont vers The Living Library : même compte, même base. Lecture seule. */
import { collection, getDocs } from "firebase/firestore";
import type { Book, Preferences } from "../../../src/domain/types";
import { localTable } from "../../../src/data/bridge";
import { firebase } from "../../../src/data/firebase";

export const LIBRARY_URL = import.meta.env.BASE_URL.replace(/cinema\/$/, "");
export type LibraryBook = Pick<Book, "id" | "title" | "authors">;

let cache: { uid: string; books: Promise<LibraryBook[]> } | null = null;
/** La copie de l'appareil d'abord : elle ne coûte aucune lecture. Sinon Firestore, une seule fois par ouverture. */
export function libraryBooks(uid: string): Promise<LibraryBook[]> {
  if (cache?.uid !== uid) {
    const books = (async () => {
      const here = await localTable<Book>(`tll-${uid}`, "books");
      const rows = here ?? (await getDocs(collection(firebase().store, "users", uid, "books"))).docs.map((d) => ({ ...(d.data() as Book), id: d.id }));
      return rows.filter((b) => !b.deleted && !b.trashedAt).map(({ id, title, authors }) => ({ id, title, authors })).sort((a, b) => a.title.localeCompare(b.title, "fr"));
    })();
    cache = { uid, books };
    books.catch(() => { cache = null; });
  }
  return cache.books;
}
export const libraryName = async (uid: string) => (await localTable<Preferences>(`tll-${uid}`, "preferences"))?.[0]?.displayName ?? null;
