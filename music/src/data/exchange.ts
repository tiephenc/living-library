/**
 * Imports : profil ou fichier Discogs, fichier Rate Your Music.
 * Tout est ramené à `Incoming`, comparé à la collection, montré, puis appliqué. Rien n'est écrasé ni supprimé.
 */
import type { Album, Condition, Pressing, RecordFormat } from "../../../src/domain/music";
import { bulkAdd } from "../../../src/data/bulk";
import { parseCsv, toCsv } from "../../../src/data/csv";
import { normalize, uid } from "../../../src/domain/text";
import { albumKey, artistLabel, CONDITION, FORMAT, STATE, type Music } from "../domain/logic";
import { albumDefaults, recordDefaults, updateAlbum, type Data } from "./actions";
import type { DiscogsItem } from "./catalog";

export interface Incoming {
  title: string; artists: string[]; year: number | null; genres: string[]; label: string | null;
  rating: number | null; review: string | null;
  record: Partial<Data<Pressing>> | null;
}
export const conditionOf = (s: string | null | undefined): Condition | null => {
  const m = s?.match(/\((M|NM|VG\+|VG|G\+|G|F|P)(?![\w+])[^)]*\)/)?.[1] ?? s?.trim();
  return m && m in CONDITION ? (m as Condition) : null;
};
const stars = (n: number, max: 5 | 10) => { const r = Math.round((max === 10 ? n / 2 : n) * 2) / 2; return r >= 0.5 && r <= 5 ? r : null; };
const iso = (s?: string | null) => s?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;

export const fromDiscogs = (items: DiscogsItem[]): Incoming[] => items.filter((x) => x.title).map((x) => ({
  title: x.title, artists: x.artists, year: null, genres: x.genres, label: x.label, rating: x.rating ? stars(x.rating, 5) : null, review: null,
  // La date d'ajout chez Discogs n'est pas une date d'achat : elle n'est pas reprise.
  record: { state: x.wanted ? "wanted" : "owned", format: x.format, discs: x.discs, label: x.label, catno: x.catno, year: x.year, edition: x.edition, media: conditionOf(x.media), sleeve: conditionOf(x.sleeve), notes: x.notes, discogsId: x.discogsId },
}));

/** Formats abrégés des fichiers Discogs : « 2xLP, Album, RE, Gat », « 7", Single ». */
export function shortFormat(s: string): { format: RecordFormat; discs: number; edition: string | null } {
  const format: RecordFormat = /\bbox\b/i.test(s) ? "box" : /\bcass/i.test(s) ? "cassette" : /\bcdr?\b/i.test(s) && !/\bLP\b/.test(s) ? "cd" : /7"/.test(s) ? "seven" : /10"/.test(s) ? "ten" : /12"/.test(s) && !/\bLP\b/.test(s) ? "ep12" : "lp";
  const words: Record<string, string> = { RE: "réédition", RM: "remasterisé", Ltd: "édition limitée", Num: "numéroté", Gat: "pochette ouvrante", Pic: "picture disc", "180": "180 g", Col: "couleur", RP: "retirage", Promo: "promo" };
  return { format, discs: Math.max(1, Number(s.match(/(\d+)\s*x/)?.[1]) || 1), edition: s.split(/[,+]/).map((x) => words[x.trim()]).filter(Boolean).join(", ") || null };
}

export function parseFile(text: string): { service: string; items: Incoming[] } {
  const rows = parseCsv(text), key = (h: string) => normalize(h).replace(/[^a-z0-9]/g, ""), head = (rows[0] ?? []).map(key);
  const lines = rows.slice(1).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim().replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")])) as Record<string, string>);
  if (head.includes("releaseid") && head.includes("artist")) {
    const wanted = !head.includes("collectionfolder");
    return { service: "Discogs", items: lines.filter((x) => x.title).map((x) => {
      const f = shortFormat(x.format ?? ""), label = x.label?.split(",")[0]?.replace(/ \(\d+\)$/, "").trim() || null;
      return { title: x.title!, artists: (x.artist ?? "").split(/, /).map((a) => a.replace(/ \(\d+\)$/, "").replace(/\*$/, "")).filter(Boolean), year: null, genres: [], label, rating: Number(x.rating) ? stars(Number(x.rating), 5) : null, review: null,
        record: { ...f, state: wanted ? "wanted" as const : "owned" as const, label, catno: x.catalog && x.catalog !== "none" ? x.catalog : null, year: Number(x.released?.slice(0, 4)) || null, media: conditionOf(x.collectionmediacondition), sleeve: conditionOf(x.collectionsleevecondition), notes: x.collectionnotes || x.notes || null, discogsId: Number(x.releaseid) || null } };
    }) };
  }
  if (head.includes("rymalbum") && head.includes("title")) return { service: "Rate Your Music", items: lines.filter((x) => x.title).map((x) => {
    const media = x.mediatype ?? "", own = (x.ownership ?? "").toLowerCase();
    return { title: x.title!, artists: [[x.firstname, x.lastname].filter(Boolean).join(" ")].filter(Boolean), year: Number(x.releasedate?.slice(0, 4)) || null, genres: [], label: null, rating: Number(x.rating) ? stars(Number(x.rating), 10) : null, review: x.review || null,
      record: own === "o" && /vinyl|lp|cd|cass/i.test(media) ? { state: "owned" as const, format: /cd/i.test(media) ? "cd" as const : /cass/i.test(media) ? "cassette" as const : "lp" as const, boughtAt: iso(x.purchasedate) } : null };
  }) };
  throw new Error("Ce fichier n’est reconnu ni comme un export Discogs, ni comme un export Rate Your Music.");
}

export interface Plan { albums: (Data<Album> & { id: string })[]; records: (Data<Pressing> & { id: string })[]; listens: { albumId: string; review: string; rating: number | null }[]; ratings: { id: string; rating: number }[]; known: number }
/** Compare aux fiches présentes. Un disque Discogs déjà importé est reconnu à son numéro ; votre note passe toujours avant. */
export function plan(items: Incoming[], c: Music): Plan {
  const out: Plan = { albums: [], records: [], listens: [], ratings: [], known: 0 };
  const byKey = new Map<string, string>(), rated = new Set(c.albums.filter((a) => a.rating !== null).map((a) => a.id)), fresh = new Map<string, Data<Album>>();
  for (const a of c.albums) for (const artist of a.artists.length ? a.artists : [""]) byKey.set(albumKey(artist, a.title), a.id);
  // Deux exemplaires du même pressage sont possibles : on compte, au lieu de seulement constater la présence.
  const have = new Map<string, number>(), seen = new Map<string, number>(), count = (m: Map<string, number>, k: string) => { const n = (m.get(k) ?? 0) + 1; m.set(k, n); return n; };
  const sign = (albumId: string, r: Partial<Pressing>) => (r.discogsId ? `d${r.discogsId}` : `${albumId}|${r.format}`);
  for (const r of c.records) count(have, sign(r.albumId, r));
  for (const x of items) {
    const key = albumKey(x.artists[0] ?? "", x.title);
    let id = byKey.get(key), added = false;
    if (!id) {
      id = uid(); added = true;
      const a = albumDefaults({ title: x.title, artists: x.artists, year: x.year, genres: x.genres, label: x.label, rating: x.rating, status: x.rating !== null || x.review ? "listened" : "none" });
      byKey.set(key, id); fresh.set(id, a); out.albums.push({ ...a, id });
      if (x.rating !== null) rated.add(id);
      if (x.review) out.listens.push({ albumId: id, review: x.review, rating: x.rating });
    } else if (x.rating !== null && !rated.has(id)) {
      rated.add(id); added = true;
      const f = fresh.get(id), row = f && out.albums.find((a) => a.id === id);
      if (row) { row.rating = x.rating; row.status = "listened"; } else out.ratings.push({ id, rating: x.rating });
    }
    if (x.record) {
      const s = sign(id, x.record);
      if (count(seen, s) > (have.get(s) ?? 0)) { out.records.push({ ...recordDefaults({ ...x.record, albumId: id }), id: uid() }); added = true; }
    }
    if (!added) out.known++;
  }
  return out;
}
export async function apply(p: Plan) {
  await bulkAdd("musicAlbums", p.albums);
  await bulkAdd("musicRecords", p.records);
  await bulkAdd("musicListens", p.listens.map((l) => ({ id: uid(), albumId: l.albumId, review: l.review, rating: l.rating, date: null, relisten: false, on: null, recordId: null, place: null, tags: [] })));
  for (const r of p.ratings) await updateAlbum(r.id, { rating: r.rating, status: "listened" });
}

/** Inventaire lisible par un tableur, par exemple pour une assurance. */
export function inventory(c: Music): string {
  const byId = new Map(c.albums.map((a) => [a.id, a]));
  return toCsv(["Artiste", "Album", "Année de l’album", "État", "Format", "Disques", "Label", "Référence", "Année du pressage", "Pays", "Édition", "Couleur", "Code-barres", "Disque", "Pochette", "Prix payé (EUR)", "Acheté le", "Où", "Rangement", "Prêté à", "Numéro Discogs", "Notes"],
    c.records.flatMap((r) => { const a = byId.get(r.albumId); return a ? [[artistLabel(a), a.title, a.year, STATE[r.state], FORMAT[r.format], r.discs, r.label, r.catno, r.year, r.country, r.edition, r.colorName, r.barcode, r.media, r.sleeve, r.price, r.boughtAt, r.shop, r.place, r.lentTo, r.discogsId, r.notes]] : []; }));
}
