/** Écritures de The Living Cinema. Tout passe par `change` : base locale et file d'envoi dans une même transaction. */
import type { Entity, EntityMap } from "../../../src/domain/types";
import type { ScreenEntityName, ScreenList, ScreenNote, ScreenPreferences, Title, Viewing, WatchStatus } from "../../../src/domain/screen";
import type { Table } from "dexie";
import { colorFor } from "../../../src/domain/dimensions";
import { hash, isoDate, normalize, uid } from "../../../src/domain/text";
import { change, notify, remove } from "../../../src/data/actions";
import { local, type PendingOp } from "../../../src/data/db";
import { airedEpisodes, parseSeen, seenEntry, statusFromSeen } from "../domain/logic";

type Data<T> = Omit<T, keyof Entity>;
export type TitleInput = Partial<Data<Title>> & Pick<Title, "title" | "kind">;

export const titleDefaults = (d: TitleInput): Data<Title> => ({
  originalTitle: null, year: null, people: [], cast: [], genres: [], runtime: null, country: null, overview: null, poster: null, backdrop: null,
  color: colorFor(d.title + (d.year ?? "")), tmdbId: null, imdbId: null, tvdbId: null, tvmazeId: null, status: "watchlist", favorite: false, rating: null,
  tags: [], seasons: [], lastAired: null, nextAir: null, seen: [], book: null, known: [], refreshedAt: null, trashedAt: null, ...d,
});
export const viewingDefaults = (d: Partial<Data<Viewing>> & { titleId: string }): Data<Viewing> => ({
  date: null, rating: null, rewatch: false, review: null, spoiler: false, place: null, tags: [], season: null, episode: null, known: [], ...d,
});

export async function addTitle(d: TitleInput): Promise<string> {
  const id = uid();
  await change("screenTitles", id, titleDefaults(d));
  void navigator.storage?.persist?.();
  return id;
}

/** Ce que les autres services suivent : le modifier ici rend la fiche à renvoyer. */
const SHARED = ["status", "rating", "favorite", "seen"];
export const updateTitle = (id: string, patch: Partial<Data<Title>>, base?: Record<string, unknown>) =>
  change("screenTitles", id, SHARED.some((k) => k in patch) && !("known" in patch) ? { ...patch, known: [] } : patch, base);

const viewingsOf = async (titleId: string) => (await local().entity("viewings").where("titleId").equals(titleId).toArray()).filter((v) => !v.deleted)
  .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.createdAt - a.createdAt);

/** La note d'un film vaut aussi pour son dernier visionnage, comme sur Letterboxd. */
export async function rate(t: Title, rating: number | null) {
  await updateTitle(t.id, { rating });
  const last = t.kind === "film" ? (await viewingsOf(t.id))[0] : undefined;
  if (last) await change("viewings", last.id, { rating, known: [] });
}

export async function setStatus(t: Title, status: WatchStatus) {
  if (t.kind === "series" && status === "watched") return markSeen(t, airedEpisodes(t).map((x) => [x.s, x.e]), true, null, "watched");
  await updateTitle(t.id, { status });
}

/** Coche ou décoche des épisodes ; le statut de la série suit. */
export async function markSeen(t: Title, episodes: [number, number][], on: boolean, date: string | null = isoDate(), status?: WatchStatus) {
  const now = (await local().entity("screenTitles").get(t.id)) ?? t;
  const keys = new Set(episodes.map(([s, e]) => `${s}:${e}`)), key = (x: string) => { const p = parseSeen(x); return `${p.s}:${p.e}`; };
  const have = new Set(now.seen.map(key));
  const seen = on ? [...now.seen, ...episodes.filter(([s, e]) => !have.has(`${s}:${e}`)).map(([s, e]) => seenEntry(s, e, date))] : now.seen.filter((x) => !keys.has(key(x)));
  await updateTitle(t.id, { seen, status: status ?? statusFromSeen({ ...now, seen }) });
}

/** Note d'un épisode : portée par son visionnage au journal, créé au besoin. L'épisode est alors vu. */
export async function rateEpisode(t: Title, s: number, e: number, rating: number | null) {
  const mine = (await viewingsOf(t.id)).find((v) => v.season === s && v.episode === e);
  if (!mine) { if (rating !== null) await saveViewing({ titleId: t.id, season: s, episode: e, date: isoDate(), rating }); }
  else if (rating === null && !mine.review) await deleteViewing(mine);
  else await saveViewing({ titleId: t.id, rating }, mine.id);
  if (rating !== null) await ensureSeen(t, s, e);
}
export async function ensureSeen(t: Title, s: number, e: number, date: string | null = isoDate()) {
  const now = (await local().entity("screenTitles").get(t.id)) ?? t;
  if (!now.seen.some((x) => { const p = parseSeen(x); return p.s === s && p.e === e; })) await markSeen(now, [[s, e]], true, date);
}

/** Identifiant stable d'un visionnage venu de Letterboxd : le fichier et le flux RSS désignent la même entrée. */
export const letterboxdId = (title: string, year: number | null, date: string | null) => {
  const k = `${normalize(title)}|${year ?? ""}|${date ?? ""}`;
  return `lb-${hash(k).toString(36)}${hash([...k].reverse().join("")).toString(36)}`;
};

export async function saveViewing(d: Partial<Data<Viewing>> & { titleId: string }, id = uid()) {
  const db = local(), exists = await db.entity("viewings").get(id);
  await change("viewings", id, exists ? { ...d, known: d.known ?? [] } : viewingDefaults(d));
  const t = await db.entity("screenTitles").get(d.titleId);
  if (!t) return id;
  const latest = (await viewingsOf(d.titleId))[0]?.id === id;
  const patch: Partial<Data<Title>> = {};
  if (t.kind === "film" && t.status !== "watched") patch.status = "watched";
  if (latest && t.kind === "film" && d.rating !== null && d.rating !== undefined && d.rating !== t.rating) patch.rating = d.rating;
  if (Object.keys(patch).length) await updateTitle(t.id, patch);
  return id;
}
export async function deleteViewing(v: Viewing) {
  await remove("viewings", v.id);
  const t = await local().entity("screenTitles").get(v.titleId);
  // Toujours présent sur Letterboxd, ce visionnage ne doit pas revenir par le flux RSS.
  const twin = t?.kind === "film" ? letterboxdId(t.title, t.year, v.date) : v.id;
  if (twin !== v.id) await change("viewings", twin, { deleted: true });
}
/** Suppression définitive d'une fiche et de tout ce qui lui est rattaché. */
export async function purgeTitle(id: string) {
  const db = local();
  for (const v of await viewingsOf(id)) await deleteViewing(v);
  for (const n of await db.entity("screenNotes").where("titleId").equals(id).toArray()) if (!n.deleted) await remove("screenNotes", n.id);
  for (const l of await db.entity("screenLists").toArray()) if (!l.deleted && l.titleIds.includes(id)) await change("screenLists", l.id, { titleIds: l.titleIds.filter((x) => x !== id) });
  await remove("screenTitles", id);
}

export async function createList(d: Partial<Data<ScreenList>> & { name: string }) {
  const id = uid();
  await change("screenLists", id, { description: null, titleIds: [], watchlist: true, visibility: "normal", ...d });
  return id;
}
export async function toggleInList(listId: string, titleId: string) {
  const l = await local().entity("screenLists").get(listId);
  if (l) await change("screenLists", listId, { titleIds: l.titleIds.includes(titleId) ? l.titleIds.filter((x) => x !== titleId) : [...l.titleIds, titleId] });
}
export async function saveNote(d: Partial<Data<ScreenNote>> & { titleId: string }, id = uid()) {
  const exists = await local().entity("screenNotes").get(id);
  await change("screenNotes", id, exists ? d : { kind: "note", text: "", time: null, date: isoDate(), tags: [], ...d });
  return id;
}

export const DEFAULT_PREFS: Data<ScreenPreferences> = { displayName: null, theme: "auto", motion: "auto", sort: "added", dir: "desc", yearlyGoal: null, tmdbKey: null, letterboxdUser: null, topFilms: [] };
export const savePrefs = (p: Partial<Data<ScreenPreferences>>) => change("screenPreferences", "main", p);

/** Ajout en nombre (import, restauration) : une seule transaction locale. Les identifiants doivent être nouveaux. */
export async function bulkAdd<K extends ScreenEntityName>(coll: K, rows: (Data<EntityMap[K]> & { id: string; createdAt?: number })[]) {
  if (!rows.length) return;
  const db = local(), table = db.entity(coll) as unknown as Table<Entity, string>, now = Date.now(), ops: PendingOp[] = [];
  const entities = rows.map((r, i) => {
    const { id, createdAt, ...rest } = r as unknown as { id: string; createdAt?: number } & Record<string, unknown>, data = { ...rest, deleted: false };
    ops.push({ opId: uid(), coll, id, patch: data, base: Object.fromEntries(Object.keys(data).map((k) => [k, null])), baseRev: 0, at: now });
    return { ...data, id, createdAt: createdAt ?? now + i, updatedAt: now, rev: 0 };
  });
  await db.transaction("rw", table, db.outbox, async () => { await table.bulkPut(entities); await db.outbox.bulkAdd(ops); });
  notify();
}
