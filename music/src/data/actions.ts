/** Écritures de The Living Records. Tout passe par `change` : base locale et file d'envoi dans une même transaction. */
import type { Album, Listen, ListenStatus, MusicList, MusicPreferences, Pressing } from "../../../src/domain/music";
import type { Entity } from "../../../src/domain/types";
import { colorFor } from "../../../src/domain/dimensions";
import { isoDate, uid } from "../../../src/domain/text";
import { change, remove } from "../../../src/data/actions";
import { local } from "../../../src/data/db";
import { withMark } from "../domain/logic";

export type Data<T> = Omit<T, keyof Entity>;
export type AlbumInput = Partial<Data<Album>> & Pick<Album, "title">;
export const VINYL_BLACK = "#1b1a1d";

export const albumDefaults = (d: AlbumInput): Data<Album> => ({
  artists: [], year: null, kind: "album", genres: [], label: null, tracks: [], cover: null, color: colorFor(d.title + (d.artists?.[0] ?? "")), mbid: null,
  status: "wishlist", favorite: false, rating: null, marks: [], loved: [], tags: [], book: null, film: null, refreshedAt: null, trashedAt: null, ...d,
});
export const listenDefaults = (d: Partial<Data<Listen>> & { albumId: string }): Data<Listen> => ({
  date: null, rating: null, relisten: false, review: null, on: null, recordId: null, place: null, tags: [], ...d,
});
export const recordDefaults = (d: Partial<Data<Pressing>> & { albumId: string }): Data<Pressing> => ({
  state: "owned", format: "lp", discs: 1, label: null, catno: null, year: null, country: null, barcode: null, edition: null, colorName: null, tint: VINYL_BLACK, media: null, sleeve: null,
  price: null, boughtAt: null, shop: null, place: null, lentTo: null, lentOn: null, notes: null, discogsId: null, ...d,
});

export async function addAlbum(d: AlbumInput): Promise<string> {
  const id = uid();
  await change("musicAlbums", id, albumDefaults(d));
  void navigator.storage?.persist?.();
  return id;
}
export const updateAlbum = (id: string, patch: Partial<Data<Album>>) => change("musicAlbums", id, patch);
export const setStatus = (a: Album, status: ListenStatus) => updateAlbum(a.id, { status });

const listensOf = async (albumId: string) => (await local().entity("musicListens").where("albumId").equals(albumId).toArray()).filter((l) => !l.deleted)
  .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.createdAt - a.createdAt);

/** Noter un album, c'est l'avoir écouté. La note vaut aussi pour sa dernière écoute. */
export async function rate(a: Album, rating: number | null) {
  await updateAlbum(a.id, { rating, ...(rating !== null && (a.status === "wishlist" || a.status === "none") ? { status: "listened" as const } : {}) });
  const last = (await listensOf(a.id))[0];
  if (last && last.rating !== null) await change("musicListens", last.id, { rating });
}
/** Relit la fiche avant d'écrire : deux titres notés coup sur coup ne s'effacent pas l'un l'autre. */
export async function rateTrack(id: string, key: string, value: number | null) {
  const a = await local().entity("musicAlbums").get(id);
  if (a) await updateAlbum(id, { marks: withMark(a.marks, key, value) });
}
export async function toggleLoved(id: string, key: string) {
  const a = await local().entity("musicAlbums").get(id);
  if (a) await updateAlbum(id, { loved: a.loved.includes(key) ? a.loved.filter((k) => k !== key) : [...a.loved, key] });
}

export async function saveListen(d: Partial<Data<Listen>> & { albumId: string }, id = uid()) {
  const db = local(), exists = await db.entity("musicListens").get(id);
  await change("musicListens", id, exists ? d : listenDefaults(d));
  const a = await db.entity("musicAlbums").get(d.albumId);
  if (!a) return id;
  const patch: Partial<Data<Album>> = {};
  if (a.status === "wishlist" || a.status === "none") patch.status = "listened";
  if ((await listensOf(d.albumId))[0]?.id === id && d.rating !== null && d.rating !== undefined && d.rating !== a.rating) patch.rating = d.rating;
  if (Object.keys(patch).length) await updateAlbum(a.id, patch);
  return id;
}
/** Poser un disque sur la platine : une écoute datée d'aujourd'hui, sans formulaire. */
export async function spin(record: Pressing): Promise<string> {
  const before = await listensOf(record.albumId);
  return saveListen({ albumId: record.albumId, date: isoDate(), on: record.format === "cd" ? "cd" : record.format === "cassette" ? "cassette" : "vinyl", recordId: record.id, relisten: before.length > 0 });
}

export async function saveRecord(d: Partial<Data<Pressing>> & { albumId: string }, id = uid()) {
  const exists = await local().entity("musicRecords").get(id);
  await change("musicRecords", id, exists ? d : recordDefaults(d));
  return id;
}
/** Suppression définitive d'un album et de tout ce qui lui est rattaché. */
export async function purgeAlbum(id: string) {
  const db = local();
  for (const l of await listensOf(id)) await remove("musicListens", l.id);
  for (const r of await db.entity("musicRecords").where("albumId").equals(id).toArray()) if (!r.deleted) await remove("musicRecords", r.id);
  for (const l of await db.entity("musicLists").toArray()) if (!l.deleted && l.albumIds.includes(id)) await change("musicLists", l.id, { albumIds: l.albumIds.filter((x) => x !== id) });
  await remove("musicAlbums", id);
}

export async function createList(d: Partial<Data<MusicList>> & { name: string }) {
  const id = uid();
  await change("musicLists", id, { description: null, albumIds: [], visibility: "normal", ...d });
  return id;
}
export async function toggleInList(listId: string, albumId: string) {
  const l = await local().entity("musicLists").get(listId);
  if (l) await change("musicLists", listId, { albumIds: l.albumIds.includes(albumId) ? l.albumIds.filter((x) => x !== albumId) : [...l.albumIds, albumId] });
}

export const DEFAULT_PREFS: Data<MusicPreferences> = { displayName: null, theme: "auto", motion: "auto", sort: "added", dir: "desc", recordView: "sleeves", shelfGroup: "artist", yearlyGoal: null, discogsUser: null, discogsToken: null };
export const savePrefs = (p: Partial<Data<MusicPreferences>>) => change("musicPreferences", "main", p);
