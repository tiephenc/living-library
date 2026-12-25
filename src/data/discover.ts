/**
 * Mémoire des recommandations, sur l'appareil seulement : rien n'est écrit dans Firestore.
 * Les catalogues sont relus une fois par jour au plus, ou quand vos goûts changent ; le classement, lui, se refait aussitôt.
 */
import { collection, getDocs, limit, query } from "firebase/firestore";
import type { Title } from "../domain/screen";
import type { Book, ReadingSession } from "../domain/types";
import type { Candidate, Liked } from "../domain/taste";
import type { About } from "./about";
import { localTable } from "./bridge";
import { local } from "./db";
import { firebase } from "./firebase";

// ───────────── Ce que chaque collection dit des goûts ─────────────

const time = (d: string | null | undefined) => (d ? new Date(`${d}T12:00`).getTime() || 0 : 0);
export function likedBooks(books: Book[], sessions: ReadingSession[] = []): Liked[] {
  const last = new Map<string, number>();
  for (const s of sessions) last.set(s.bookId, Math.max(last.get(s.bookId) ?? 0, time(s.endDate ?? s.startDate)));
  return books.map((b) => ({ medium: "book", id: b.id, title: b.title, people: b.authors ?? [], genres: b.genres ?? [], rating: b.rating ?? null, favorite: !!b.favorite, state: b.status === "read" ? "done" : b.status === "abandoned" ? "dropped" : b.status === "to-read" ? "wish" : "doing", at: last.get(b.id) || b.createdAt }));
}
export const likedTitles = (titles: Title[], last = new Map<string, string>()): Liked[] =>
  titles.map((t) => ({ medium: t.kind, id: t.id, title: t.title, people: t.people ?? [], genres: t.genres ?? [], rating: t.rating ?? null, favorite: !!t.favorite, state: t.status === "watched" ? "done" : t.status === "abandoned" ? "dropped" : t.status === "watchlist" ? "wish" : "doing", at: time(last.get(t.id)) || t.createdAt, tmdbId: t.tmdbId, year: t.year }));
interface AlbumLike { id: string; title: string; artists?: string[]; genres?: string[]; rating?: number | null; favorite?: boolean; status?: string; createdAt: number }
/** Sans statut, un album est là pour son disque : le posséder ou le chercher dit déjà quelque chose. */
export const likedAlbums = (albums: AlbumLike[], last = new Map<string, string>()): Liked[] =>
  albums.map((a) => ({ medium: "album", id: a.id, title: a.title, people: a.artists ?? [], genres: a.genres ?? [], rating: a.rating ?? null, favorite: !!a.favorite, state: a.status === "listened" ? "done" : a.status === "abandoned" ? "dropped" : a.status === "none" ? "doing" : "wish", at: time(last.get(a.id)) || a.createdAt }));

// ───────────── Les deux autres applications ─────────────

const SOURCES = {
  books: { base: "tll", table: "books", read: (rows: never[]) => likedBooks(rows) },
  screen: { base: "tlc", table: "screenTitles", read: (rows: never[]) => likedTitles(rows) },
  music: { base: "tlm", table: "musicAlbums", read: (rows: never[]) => likedAlbums(rows) },
};
export type Source = keyof typeof SOURCES;
const WEEK = 7 * 86_400_000;
/** La copie de l'appareil d'abord ; sinon Firestore, au plus une fois par semaine et 400 fiches. */
export async function likedElsewhere(uid: string, sources: Source[]): Promise<Liked[]> {
  const db = local();
  return (await Promise.all(sources.map(async (name): Promise<Liked[]> => {
    const s = SOURCES[name], slot = `gouts:${name}`;
    const keep = (rows: { id: string; deleted?: boolean; trashedAt?: number | null }[]) => s.read(rows.filter((r) => !r.deleted && !r.trashedAt) as never[]);
    try {
      const here = await localTable<{ id: string }>(`${s.base}-${uid}`, s.table);
      if (here) return keep(here);
      const known = (await db.meta.get(slot))?.value as { at: number; likes: Liked[] } | undefined;
      if (known && Date.now() - known.at < WEEK) return known.likes;
      const likes = keep((await getDocs(query(collection(firebase().store, "users", uid, s.table), limit(400)))).docs.map((d) => ({ ...d.data({ serverTimestamps: "estimate" }), id: d.id, createdAt: Number(d.data().createdAt) || Date.now() })));
      await db.meta.put({ key: slot, value: { at: Date.now(), likes } });
      return likes;
    } catch { return []; }
  }))).flat();
}

// ───────────── Propositions gardées, propositions écartées ─────────────

export interface Pool<T> { at: number; signature: string; items: Candidate<T>[]; /** Catalogues muets lors de la dernière lecture. */ failed: string[] }
const POOL = "decouvrir", SKIPPED = "decouvrir:ecartes";
export const readPool = async <T>() => ((await local().meta.get(POOL))?.value as Pool<T> | undefined) ?? null;
export const writePool = <T>(p: Pool<T>) => local().meta.put({ key: POOL, value: p });
export const readSkipped = async () => ((await local().meta.get(SKIPPED))?.value as string[] | undefined) ?? [];
export async function skip(key: string, on = true) {
  const db = local();
  return db.transaction("rw", db.meta, async () => {
    const all = (await readSkipped()).filter((k) => k !== key), next = on ? [...all, key].slice(-1000) : all;
    await db.meta.put({ key: SKIPPED, value: next });
    return next;
  });
}

// Résumés et couvertures déjà trouvés. « null » : cherché sans succès, à revoir dans une semaine.
export interface Shown { at: number; about: About | null }
const SHOWN = "decouvrir:resumes";
export const readShown = async () => new Map(Object.entries(((await local().meta.get(SHOWN))?.value as Record<string, Shown> | undefined) ?? {}).filter(([, x]) => x.about || Date.now() - x.at < WEEK));
export const writeShown = (all: Map<string, Shown>) => local().meta.put({ key: SHOWN, value: Object.fromEntries([...all].sort((a, b) => b[1].at - a[1].at).slice(0, 400)) });

/** Lance plusieurs recherches, quelques-unes à la fois. Une panne n'arrête pas les autres. */
export async function sweep<T>(jobs: { source: string; run: () => Promise<Candidate<T>[]> }[], signal: AbortSignal, width = 4): Promise<{ items: Candidate<T>[]; failed: string[] }> {
  const items: Candidate<T>[] = [], bad = new Map<string, number>(), good = new Set<string>(), queue = [...jobs];
  await Promise.all(Array.from({ length: width }, async () => {
    for (let j = queue.shift(); j && !signal.aborted; j = queue.shift()) {
      if ((bad.get(j.source) ?? 0) >= 3 && !good.has(j.source)) continue;
      // Un refus passager (trop de demandes d'un coup) mérite un second essai, un peu plus tard.
      const again = () => new Promise<void>((r) => setTimeout(r, 1500)).then(() => { signal.throwIfAborted(); return j.run(); });
      try { items.push(...await j.run().catch(again)); good.add(j.source); } catch { bad.set(j.source, (bad.get(j.source) ?? 0) + 1); }
    }
  }));
  // Délai dépassé : ce qui est déjà arrivé reste bon à prendre.
  if (!items.length) signal.throwIfAborted();
  return { items, failed: [...bad.keys()].filter((s) => !good.has(s)) };
}
