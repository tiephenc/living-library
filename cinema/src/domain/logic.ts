/** Règles pures : progression des séries, tris, statistiques, tirage du soir. */
import type { Disc, Kind, ScreenList, ScreenNote, ScreenSort, Title, Viewing, WatchStatus } from "../../../src/domain/screen";
import type { Direction } from "../../../src/domain/types";
import { tally } from "../../../src/domain/stats";
import { hash, isoDate, normalize } from "../../../src/domain/text";

export interface Cinema { titles: Title[]; viewings: Viewing[]; lists: ScreenList[]; notes: ScreenNote[] }

export const STATUS: Record<WatchStatus, string> = { watchlist: "À voir", watching: "En cours", watched: "Vu", paused: "En pause", abandoned: "Abandonné" };
export const KIND: Record<Kind, string> = { film: "Film", series: "Série" };
export const DISC: Record<Disc, string> = { dvd: "DVD", bluray: "Blu-ray", uhd: "4K" };
export const SORTS: Record<ScreenSort, string> = { added: "Date d’ajout", title: "Titre", rating: "Note", year: "Année", runtime: "Durée", watched: "Dernier visionnage" };

export const duration = (min: number | null) => (!min ? "" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`);
export const peopleLabel = (t: Pick<Title, "people" | "year">) => [t.people.slice(0, 2).join(", "), t.year].filter(Boolean).join(", ") || "Sans date";

// ───────────── Épisodes ─────────────

export interface Episode { s: number; e: number }
const pad = (n: number) => String(n).padStart(2, "0");
export const episodeLabel = ({ s, e }: Episode) => `S${pad(s)}E${pad(e)}`;
export const seenEntry = (s: number, e: number, date: string | null) => `${s}:${e}:${date ?? ""}`;
export const parseSeen = (x: string) => { const [s, e, date] = x.split(":"); return { s: Number(s), e: Number(e), date: date || null }; };
/** Deux appareils peuvent avoir coché le même épisode à deux dates : la plus ancienne est gardée à l'affichage. */
export function seenMap(seen: string[]): Map<string, string | null> {
  const m = new Map<string, string | null>();
  for (const x of seen) {
    const { s, e, date } = parseSeen(x), k = `${s}:${e}`, old = m.get(k);
    m.set(k, old && date ? (old < date ? old : date) : old ?? date);
  }
  return m;
}

/** Épisodes déjà diffusés, dans l'ordre. Sans repère de diffusion, tous les épisodes connus sont réputés diffusés. */
export function airedEpisodes(t: Pick<Title, "seasons" | "lastAired" | "nextAir">, today = isoDate()): Episode[] {
  const all = [...t.seasons].filter((x) => x.n > 0).sort((a, b) => a.n - b.n).flatMap(({ n, count }) => Array.from({ length: count }, (_, i) => ({ s: n, e: i + 1 })));
  const before = (x: Episode, y: Episode) => x.s < y.s || (x.s === y.s && x.e <= y.e);
  const last = t.nextAir?.date && t.nextAir.date <= today && (!t.lastAired || before(t.lastAired, t.nextAir)) ? t.nextAir : t.lastAired;
  return last ? all.filter((x) => before(x, last)) : t.nextAir ? all.filter((x) => !before(t.nextAir!, x)) : all;
}
export function progress(t: Title, today = isoDate()) {
  const aired = airedEpisodes(t, today), seen = seenMap(t.seen);
  const left = aired.filter((x) => !seen.has(`${x.s}:${x.e}`));
  // La suite logique : le premier épisode non vu après le dernier vu, sinon le premier oublié.
  const last = [...seen.keys()].map((k) => k.split(":").map(Number) as [number, number]).filter(([s]) => s > 0).sort((a, b) => a[0] - b[0] || a[1] - b[1]).at(-1);
  const next = (last && left.find((x) => x.s > last[0] || (x.s === last[0] && x.e > last[1]))) || left[0] || null;
  return { aired: aired.length, seen: aired.length - left.length, left: left.length, next, total: t.seasons.reduce((n, x) => n + (x.n > 0 ? x.count : 0), 0) };
}

/** Statut d'une série déduit de ses épisodes. Un abandon ou une pause reste un choix. */
export function statusFromSeen(t: Title): WatchStatus {
  const p = progress(t);
  if (!seenMap(t.seen).size) return t.status === "watching" ? "watchlist" : t.status;
  return p.aired > 0 && p.left === 0 ? "watched" : "watching";
}

// ───────────── Tris et filtres ─────────────

export interface Filters { query?: string; kind?: Kind; status?: WatchStatus; genre?: string; decade?: number; minRating?: number; favorite?: boolean; tag?: string; disc?: boolean }

export function lastWatched(viewings: Viewing[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const v of viewings) if (v.date && (m.get(v.titleId) ?? "") < v.date) m.set(v.titleId, v.date);
  return m;
}
export function buildIndex(c: Cinema): Map<string, string> {
  const extra = new Map<string, string[]>();
  const push = (id: string, ...xs: (string | null)[]) => extra.set(id, [...(extra.get(id) ?? []), ...xs.filter((x): x is string => !!x)]);
  for (const v of c.viewings) push(v.titleId, v.review, v.place, v.tags.join(" "));
  for (const n of c.notes) push(n.titleId, n.text, n.tags.join(" "));
  return new Map(c.titles.map((t) => [t.id, normalize([t.title, t.originalTitle, t.people.join(" "), t.cast.join(" "), t.genres.join(" "), t.country, t.year, t.tags.join(" "), KIND[t.kind], STATUS[t.status], t.disc && DISC[t.disc], t.book?.title, t.overview, ...(extra.get(t.id) ?? [])].filter(Boolean).join(" "))]));
}
export function filterTitles(titles: Title[], f: Filters, index: Map<string, string>): Title[] {
  const words = normalize(f.query ?? "").split(/\s+/).filter(Boolean);
  return titles.filter((t) => {
    const text = index.get(t.id) ?? "";
    return words.every((w) => text.includes(w)) && (!f.kind || t.kind === f.kind) && (!f.status || t.status === f.status) && (!f.genre || t.genres.includes(f.genre))
      && (!f.decade || (t.year !== null && Math.floor(t.year / 10) * 10 === f.decade)) && (!f.minRating || (t.rating ?? 0) >= f.minRating) && (!f.favorite || t.favorite) && (!f.tag || t.tags.includes(f.tag)) && (!f.disc || !!t.disc);
  });
}
/** Les valeurs manquantes vont à la fin, quel que soit le sens. */
export function sortTitles(titles: Title[], sort: ScreenSort, dir: Direction, viewings: Viewing[] = []): Title[] {
  const seen = sort === "watched" ? lastWatched(viewings) : null;
  const name = (t: Title) => normalize(t.title).replace(/^(les? |la |l'|the |an? )/, "");
  const value = (t: Title): string | number | null => ({ added: t.createdAt, title: name(t), rating: t.rating, year: t.year, runtime: t.runtime, watched: seen?.get(t.id) ?? null })[sort];
  const sign = dir === "asc" ? 1 : -1;
  return titles.map((t) => ({ t, v: value(t) })).sort((a, b) => {
    if (a.v === null || b.v === null) return a.v === b.v ? name(a.t).localeCompare(name(b.t)) : a.v === null ? 1 : -1;
    return (a.v < b.v ? -sign : a.v > b.v ? sign : 0) || name(a.t).localeCompare(name(b.t));
  }).map((x) => x.t);
}

// ───────────── Que regarder ce soir ? ─────────────

export interface Tonight { kind?: Kind; maxRuntime?: number; genre?: string; list?: ScreenList }
export function candidates(c: Cinema, w: Tonight): Title[] {
  const pool = w.list ? c.titles.filter((t) => w.list!.titleIds.includes(t.id) && t.status !== "watched") : c.titles.filter((t) => t.status === "watchlist");
  return pool.filter((t) => (!w.kind || t.kind === w.kind) && (!w.maxRuntime || (t.runtime !== null && t.runtime <= w.maxRuntime)) && (!w.genre || t.genres.includes(w.genre)));
}
/** Tirage stable pour une même graine : relancer change la graine. */
export const draw = (pool: Title[], seed: number): Title | null =>
  pool.length ? [...pool].sort((a, b) => hash(`${seed}${a.id}`) - hash(`${seed}${b.id}`))[0]! : null;

// ───────────── Statistiques ─────────────

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Films : chaque visionnage daté compte. Séries : chaque épisode daté compte. */
export function computeStats(c: Cinema, year?: number) {
  const byId = new Map(c.titles.map((t) => [t.id, t])), y = year ? String(year) : "";
  const inYear = (d: string | null) => (y ? !!d?.startsWith(y) : true);
  const films = c.viewings.filter((v) => byId.get(v.titleId)?.kind === "film" && inYear(v.date)).map((v) => ({ v, t: byId.get(v.titleId)! }));
  const logged = new Set(c.viewings.map((v) => v.titleId));
  const undated = y ? [] : c.titles.filter((t) => t.kind === "film" && t.status === "watched" && !logged.has(t.id));
  const episodes = c.titles.filter((t) => t.kind === "series").flatMap((t) => [...seenMap(t.seen)].filter(([, d]) => inYear(d)).map(([k, d]) => ({ t, k, date: d })));
  const seen = [...new Map([...films.map((x) => x.t), ...undated, ...episodes.map((x) => x.t)].map((t) => [t.id, t])).values()];
  const months = Array.from({ length: 12 }, () => 0);
  if (y) for (const d of [...films.map((x) => x.v.date), ...episodes.map((x) => x.date)]) if (d) months[Number(d.slice(5, 7)) - 1]!++;
  const years = tally([...films.map((x) => x.v.date), ...episodes.map((x) => x.date)].flatMap((d) => (d ? [d.slice(0, 4)] : []))).sort((a, b) => a.label.localeCompare(b.label));
  const minutes = films.reduce((n, x) => n + (x.t.runtime ?? 0), 0) + undated.reduce((n, t) => n + (t.runtime ?? 0), 0) + episodes.reduce((n, x) => n + (x.t.runtime ?? 0), 0);
  const rated = seen.filter((t) => t.rating !== null);
  return {
    titles: seen, films: new Set([...films.map((x) => x.t.id), ...undated.map((t) => t.id)]).size, viewings: films.length + undated.length, episodes: episodes.length, series: new Set(episodes.map((x) => x.t.id)).size,
    minutes, withoutRuntime: seen.filter((t) => !t.runtime).length, months, years, average: mean(rated.map((t) => t.rating!)),
    ratings: Array.from({ length: 10 }, (_, i) => ({ label: String((i + 1) / 2).replace(".", ","), value: rated.filter((t) => t.rating === (i + 1) / 2).length })),
    people: tally(seen.filter((t) => t.kind === "film").flatMap((t) => t.people)), cast: tally(seen.flatMap((t) => t.cast)), genres: tally(seen.flatMap((t) => t.genres)), countries: tally(seen.flatMap((t) => (t.country ? [t.country] : []))),
    decades: tally(seen.flatMap((t) => (t.year ? [`${Math.floor(t.year / 10) * 10}`] : []))).sort((a, b) => a.label.localeCompare(b.label)),
    best: [...rated].sort((a, b) => b.rating! - a.rating! || Number(b.favorite) - Number(a.favorite)),
  };
}

// ───────────── Suivi et profil ─────────────

/** Date du dernier épisode coché avec une date. */
export const lastSeen = (t: Pick<Title, "seen">) => t.seen.reduce<string | null>((max, x) => { const d = parseSeen(x).date; return d && (!max || d > max) ? d : max; }, null);

export interface Release { t: Title; date: string; episodes: (Episode & { name: string | null })[] }
/** Diffusions à venir d'une série, une entrée par jour. `list` : la saison du prochain épisode, si le catalogue l'a donnée. */
export function upcoming(t: Title, list: { e: number; name: string; date: string | null }[], today = isoDate()): Release[] {
  const n = t.nextAir, days = new Map<string, Release>();
  if (!n) return [];
  const eps = [...(n.date ? [{ s: n.s, e: n.e, name: n.name, date: n.date }] : []), ...list.filter((x) => x.e !== n.e || !n.date).map((x) => ({ s: n.s, e: x.e, name: x.name || null, date: x.date }))];
  for (const { date, ...e } of eps) if (date && date >= today) { const r = days.get(date) ?? { t, date, episodes: [] }; r.episodes.push(e); days.set(date, r); }
  for (const r of days.values()) r.episodes.sort((a, b) => a.e - b.e);
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Cases d'un mois, lundi en premier ; `null` hors du mois. */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number) as [number, number], lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
}
export const shiftMonth = (month: string, by: number) => { const [y, m] = month.split("-").map(Number) as [number, number]; return isoDate(new Date(y, m - 1 + by, 1)).slice(0, 7); };

/** Part d'une liste ou d'une filmographie déjà vue. */
export const share = (seen: number, total: number) => (total ? Math.round((seen / total) * 100) : 0);
export const spent = (minutes: number) => { const h = Math.round(minutes / 60), d = Math.floor(h / 24); return d ? `${d} ${d > 1 ? "jours" : "jour"}${h % 24 ? ` et ${h % 24} h` : ""}` : `${h} h`; };
/** Où en est un titre pour une filmographie : vu, ou une série commencée. */
export const isSeen = (t: Title) => t.status === "watched" || (t.kind === "series" && t.seen.length > 0);

// ───────────── Étagère à disques ─────────────

export interface Boxed { t: Title; width: number; face: boolean }
/** Range les boîtiers par planches. Une série tient plus de place qu'un film ; un coup de cœur se montre de face. */
export function packDiscs(titles: Title[], width: number, height: number, gap = 2): Boxed[][] {
  const rows: Boxed[][] = [];
  let left = 0;
  for (const t of titles) {
    const face = t.favorite, w = Math.round(face ? height * 0.7 + 12 : height * (t.kind === "series" ? 0.15 + Math.min(6, t.seasons.length) * 0.012 : 0.13));
    if (!rows.length || w > left) { rows.push([]); left = width; }
    rows.at(-1)!.push({ t, width: w, face }); left -= w + gap;
  }
  return rows;
}
