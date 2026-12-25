/** Ponts vers les livres et les films, pour les relier à un album. Lecture seule. */
import { collection, getDocs } from "firebase/firestore";
import type { Title } from "../../../src/domain/screen";
import type { Book, Preferences } from "../../../src/domain/types";
import { localTable } from "../../../src/data/bridge";
import { firebase } from "../../../src/data/firebase";

export type LinkField = "book" | "film";
export interface Work { id: string; title: string; detail: string | null }
const SOURCE = { book: ["tll", "books"], film: ["tlc", "screenTitles"] } as const;

const cache = new Map<string, Promise<Work[]>>();
/** La copie de l'appareil d'abord : elle ne coûte aucune lecture. Sinon Firestore, une seule fois par ouverture. */
export function works(uid: string, field: LinkField): Promise<Work[]> {
  const key = `${uid}/${field}`, known = cache.get(key);
  if (known) return known;
  const [prefix, table] = SOURCE[field];
  const p = (async () => {
    const rows = (await localTable<Book | Title>(`${prefix}-${uid}`, table)) ?? (await getDocs(collection(firebase().store, "users", uid, table))).docs.map((d) => ({ ...(d.data() as Book | Title), id: d.id }));
    return rows.filter((x) => !x.deleted && !x.trashedAt).map((x): Work => ({ id: x.id, title: x.title, detail: "authors" in x ? x.authors[0] ?? null : x.year ? String(x.year) : null })).sort((a, b) => a.title.localeCompare(b.title, "fr"));
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}
export const linkOf = (field: LinkField, w: Work) => (field === "book" ? { book: { id: w.id, title: w.title, author: w.detail } } : { film: { id: w.id, title: w.title, year: Number(w.detail) || null } });
export const knownName = async (uid: string) => (await localTable<Preferences>(`tll-${uid}`, "preferences"))?.[0]?.displayName ?? null;
