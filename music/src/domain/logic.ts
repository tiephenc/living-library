/** Règles pures : notes des titres, tris, étagères, statistiques. */
import type { Album, AlbumKind, AlbumSort, Condition, Listen, ListenStatus, Medium, MusicList, Pressing, RecordFormat, ShelfGroup, Track } from "../../../src/domain/music";
import type { Direction } from "../../../src/domain/types";
import { tally } from "../../../src/domain/stats";
import { hash, normalize } from "../../../src/domain/text";

export interface Music { albums: Album[]; listens: Listen[]; records: Pressing[]; lists: MusicList[] }

export const STATUS: Record<ListenStatus, string> = { wishlist: "À écouter", listened: "Écouté", abandoned: "Abandonné", none: "Sans statut" };
export const KIND: Record<AlbumKind, string> = { album: "Album", ep: "EP", single: "Single", live: "Live", compilation: "Compilation", soundtrack: "Bande originale" };
export const MEDIUM: Record<Medium, string> = { vinyl: "Vinyle", cd: "CD", cassette: "Cassette", streaming: "Streaming", concert: "Concert", other: "Autre" };
export const FORMAT: Record<RecordFormat, string> = { lp: "33 tours", ep12: "Maxi 12 pouces", ten: "10 pouces", seven: "45 tours", box: "Coffret", cd: "CD", cassette: "Cassette" };
export const STATE: Record<Pressing["state"], string> = { owned: "Dans la collection", wanted: "Recherché", lent: "Prêté" };
export const CONDITION: Record<Condition, string> = { M: "Neuf", NM: "Quasi neuf", "VG+": "Excellent", VG: "Très bon", "G+": "Bon", G: "Correct", F: "Usé", P: "Abîmé" };
export const SORTS: Record<AlbumSort, string> = { added: "Date d’ajout", title: "Titre", artist: "Artiste", rating: "Note", year: "Année", listened: "Dernière écoute" };
export const GROUPS: Record<ShelfGroup, string> = { artist: "Par artiste", genre: "Par genre", decade: "Par décennie", place: "Par rangement" };
export const isVinyl = (p: Pick<Pressing, "format">) => p.format !== "cd" && p.format !== "cassette";

export const artistLabel = (a: Pick<Album, "artists">) => a.artists.join(", ") || "Artiste inconnu";
export const byline = (a: Pick<Album, "artists" | "year">) => [artistLabel(a), a.year].filter(Boolean).join(", ");
export const decadeOf = (year: number) => Math.floor(year / 10) * 10;
export const clock = (s: number | null) => (s === null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`);
export const totalSeconds = (tracks: Track[]) => tracks.reduce((n, t) => n + (t.seconds ?? 0), 0);
export const lengthLabel = (tracks: Track[]) => { const m = Math.round(totalSeconds(tracks) / 60); return !m ? "" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`; };
/** Clé de tri d'un artiste : « The Beatles » à B, « David Bowie » à D, comme dans un bac de disquaire français. */
export const artistKey = (a: Pick<Album, "artists">) => normalize(a.artists[0] ?? "zzz").replace(/^(the|les?|la|l') ?/, "") || "zzz";
export const titleKey = (t: string) => normalize(t).replace(/^(les? |la |l'|the |an? )/, "");
/** Deux fiches désignent le même album si l'artiste principal et le titre se rejoignent, ponctuation et mentions d'édition mises à part. */
export const albumKey = (artist: string, title: string) => {
  const plain = (s: string) => normalize(s).replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return `${plain(artist.replace(/ \(\d+\)$/, "")).replace(/^the /, "")}|${plain(title.replace(/\s*[([][^)\]]*(remaster|edition|deluxe|reissue|version|anniversary|mono|stereo)[^)\]]*[)\]]/gi, "")) || plain(title)}`;
};

// ───────────── Titres ─────────────

/** Nom stable de chaque titre ; les homonymes d'un même album sont numérotés. */
export function trackKeys(tracks: Track[]): string[] {
  const n = new Map<string, number>();
  return tracks.map((t) => { const k = normalize(t.title).replace(/\|/g, " "), i = (n.get(k) ?? 0) + 1; n.set(k, i); return i > 1 ? `${k}#${i}` : k; });
}
export function markMap(marks: string[]): Map<string, number> {
  // Deux appareils peuvent avoir noté le même titre : la dernière note arrivée est affichée.
  return new Map(marks.map((m) => { const i = m.indexOf("|"); return [m.slice(i + 1), Number(m.slice(0, i))] as const; }));
}
export const withMark = (marks: string[], key: string, value: number | null) => [...marks.filter((m) => m.slice(m.indexOf("|") + 1) !== key), ...(value === null ? [] : [`${value}|${key}`])];
/** Moyenne des titres notés, et la note d'album la plus proche. */
export function trackAverage(a: Pick<Album, "tracks" | "marks">) {
  const m = markMap(a.marks), xs = trackKeys(a.tracks).flatMap((k) => m.get(k) ?? []);
  if (!xs.length) return null;
  const mean = xs.reduce((x, y) => x + y, 0) / xs.length;
  return { mean, count: xs.length, stars: Math.max(0.5, Math.round(mean * 2) / 2) };
}

/** « Titre 4:32 » par ligne ; une ligne vide passe au disque suivant. */
export const writeTracks = (tracks: Track[]) => tracks.map((t, i) => `${i && t.disc !== tracks[i - 1]!.disc ? "\n" : ""}${t.title}${t.seconds !== null ? ` ${clock(t.seconds)}` : ""}`).join("\n");
export const readTracks = (s: string): Track[] => s.trim().split(/\n\s*\n/).flatMap((part, i) => part.split("\n").map((x) => x.trim()).filter(Boolean).map((x) => { const m = x.match(/^(.*\S)\s+(\d{1,3}):([0-5]\d)$/); return { title: (m ? m[1]! : x).slice(0, 500), seconds: m ? Number(m[2]) * 60 + Number(m[3]) : null, disc: i + 1 }; })).slice(0, 400);

// ───────────── Tris et filtres ─────────────

export interface Filters { query?: string; status?: ListenStatus; kind?: AlbumKind; genre?: string; decade?: number; minRating?: number; favorite?: boolean; tag?: string; owned?: boolean }

export function lastListened(listens: Listen[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of listens) if (l.date && (m.get(l.albumId) ?? "") < l.date) m.set(l.albumId, l.date);
  return m;
}
export function buildIndex(c: Music): Map<string, string> {
  const extra = new Map<string, string[]>();
  const push = (id: string, ...xs: (string | null)[]) => extra.set(id, [...(extra.get(id) ?? []), ...xs.filter((x): x is string => !!x)]);
  for (const l of c.listens) push(l.albumId, l.review, l.place, l.tags.join(" "));
  for (const p of c.records) push(p.albumId, p.label, p.catno, p.barcode, p.edition, p.colorName, p.place, p.lentTo, p.shop, p.country, p.notes, FORMAT[p.format]);
  return new Map(c.albums.map((a) => [a.id, normalize([a.title, a.artists.join(" "), a.genres.join(" "), a.label, a.year, a.tags.join(" "), KIND[a.kind], a.tracks.map((t) => t.title).join(" "), a.book?.title, a.film?.title, ...(extra.get(a.id) ?? [])].filter(Boolean).join(" "))]));
}
export const matches = (query: string | undefined, text: string) => normalize(query ?? "").split(/\s+/).filter(Boolean).every((w) => text.includes(w));
export function filterAlbums(albums: Album[], f: Filters, index: Map<string, string>, owned: Set<string>): Album[] {
  return albums.filter((a) => matches(f.query, index.get(a.id) ?? "") && (!f.status || a.status === f.status) && (!f.kind || a.kind === f.kind) && (!f.genre || a.genres.includes(f.genre))
    && (!f.decade || (a.year !== null && decadeOf(a.year) === f.decade)) && (!f.minRating || (a.rating ?? 0) >= f.minRating) && (!f.favorite || a.favorite) && (!f.tag || a.tags.includes(f.tag)) && (!f.owned || owned.has(a.id)));
}
/** Les valeurs manquantes vont à la fin, quel que soit le sens. */
export function sortAlbums(albums: Album[], sort: AlbumSort, dir: Direction, listens: Listen[] = []): Album[] {
  const last = sort === "listened" ? lastListened(listens) : null, sign = dir === "asc" ? 1 : -1;
  const value = (a: Album): string | number | null => ({ added: a.createdAt, title: titleKey(a.title), artist: artistKey(a), rating: a.rating, year: a.year, listened: last?.get(a.id) ?? null })[sort];
  // À égalité : la discographie d'un artiste reste dans l'ordre, sinon l'ordre alphabétique.
  const tie = (a: Album, b: Album) => (sort === "artist" ? (a.year ?? 9999) - (b.year ?? 9999) : 0) || titleKey(a.title).localeCompare(titleKey(b.title));
  return albums.map((a) => ({ a, v: value(a) })).sort((x, y) => (x.v === null || y.v === null ? (x.v === y.v ? tie(x.a, y.a) : x.v === null ? 1 : -1) : (x.v < y.v ? -sign : x.v > y.v ? sign : 0) || tie(x.a, y.a))).map((x) => x.a);
}

// ───────────── Vinyles ─────────────

export interface Shelved { record: Pressing; album: Album }
export function shelve(records: Pressing[], byId: Map<string, Album>): Shelved[] {
  return records.flatMap((record) => { const album = byId.get(record.albumId); return album ? [{ record, album }] : []; })
    .sort((x, y) => artistKey(x.album).localeCompare(artistKey(y.album)) || (x.album.year ?? 9999) - (y.album.year ?? 9999) || titleKey(x.album.title).localeCompare(titleKey(y.album.title)));
}
export function groupShelf(items: Shelved[], by: ShelfGroup): { name: string; items: Shelved[] }[] {
  const none = by === "place" ? "Sans rangement" : by === "genre" ? "Sans genre" : by === "decade" ? "Sans date" : "#", m = new Map<string, Shelved[]>();
  for (const x of items) {
    const letter = artistKey(x.album)[0]?.toUpperCase() ?? "";
    const k = by === "artist" ? (/[A-Z]/.test(letter) ? letter : "#") : by === "genre" ? x.album.genres[0] ?? none : by === "decade" ? (x.album.year ? `Années ${decadeOf(x.album.year)}` : none) : x.record.place ?? none;
    m.set(k, [...(m.get(k) ?? []), x]);
  }
  return [...m].map(([name, list]) => ({ name, items: list })).sort((a, b) => Number(a.name === none) - Number(b.name === none) || a.name.localeCompare(b.name, "fr", { numeric: true }));
}
/** Tirage stable pour une même graine. Les disques les moins écoutés ont la priorité. */
export function pickRecord(items: Shelved[], listens: Listen[], seed: number): Shelved | null {
  if (!items.length) return null;
  const last = lastListened(listens), old = [...items].sort((a, b) => (last.get(a.album.id) ?? "").localeCompare(last.get(b.album.id) ?? "")), pool = old.slice(0, Math.max(6, Math.ceil(old.length / 2)));
  return pool.sort((a, b) => hash(`${seed}${a.record.id}`) - hash(`${seed}${b.record.id}`))[0]!;
}
export const euros = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: n % 1 ? 2 : 0 });

// ───────────── Statistiques ─────────────

/** Chaque écoute datée compte ; un album écouté sans date compte une fois dans le total. */
export function computeStats(c: Music, year?: number) {
  const byId = new Map(c.albums.map((a) => [a.id, a])), y = year ? String(year) : "";
  const listens = c.listens.filter((l) => byId.has(l.albumId) && (y ? !!l.date?.startsWith(y) : true)), logged = new Set(listens.map((l) => l.albumId));
  const undated = y ? [] : c.albums.filter((a) => a.status === "listened" && !logged.has(a.id));
  const albums = [...[...logged].map((id) => byId.get(id)!), ...undated], rated = albums.filter((a) => a.rating !== null);
  const months = Array.from({ length: 12 }, () => 0);
  if (y) for (const l of listens) months[Number(l.date!.slice(5, 7)) - 1]!++;
  const played = [...listens.map((l) => byId.get(l.albumId)!), ...undated];
  const vinyls = c.records.filter((r) => r.state !== "wanted" && byId.has(r.albumId) && (y ? !!r.boughtAt?.startsWith(y) : true)), priced = vinyls.filter((r) => r.price !== null);
  return {
    albums, listens: played.length, months, average: rated.length ? rated.reduce((n, a) => n + a.rating!, 0) / rated.length : null,
    minutes: Math.round(played.reduce((n, a) => n + totalSeconds(a.tracks), 0) / 60), withoutLength: albums.filter((a) => !totalSeconds(a.tracks)).length,
    years: tally(c.listens.flatMap((l) => (l.date && byId.has(l.albumId) ? [l.date.slice(0, 4)] : []))).sort((a, b) => a.label.localeCompare(b.label)),
    ratings: Array.from({ length: 10 }, (_, i) => ({ label: String((i + 1) / 2).replace(".", ","), value: rated.filter((a) => a.rating === (i + 1) / 2).length })),
    artists: tally(played.flatMap((a) => a.artists)), genres: tally(albums.flatMap((a) => a.genres.slice(0, 3))),
    decades: tally(albums.flatMap((a) => (a.year ? [String(decadeOf(a.year))] : []))).sort((a, b) => a.label.localeCompare(b.label)),
    best: [...rated].sort((a, b) => b.rating! - a.rating! || Number(b.favorite) - Number(a.favorite) || (trackAverage(b)?.mean ?? 0) - (trackAverage(a)?.mean ?? 0)),
    records: vinyls.length, spent: priced.reduce((n, r) => n + r.price!, 0), priced: priced.length,
    turntable: tally(listens.flatMap((l) => (l.on === "vinyl" ? [byId.get(l.albumId)!.title] : []))),
  };
}
