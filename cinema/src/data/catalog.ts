/**
 * Catalogues de films et de séries.
 * TMDB (clé personnelle gratuite) : tout, en français, avec affiches. Sans clé : TVmaze pour les séries, Wikidata pour les films.
 * Les réponses ne sont gardées qu'en mémoire, sauf la liste des épisodes, sur l'appareil.
 */
import type { Airing, Kind, Season, Title } from "../../../src/domain/screen";
import { local } from "../../../src/data/db";
import { normalize } from "../../../src/domain/text";

type Json = Record<string, any>;
type Known = Pick<Title, "tmdbId" | "imdbId" | "tvdbId" | "tvmazeId">;
export type Found = Pick<Title, "kind" | "title"> & Partial<Pick<Title, "originalTitle" | "year" | "people" | "cast" | "genres" | "runtime" | "country" | "overview" | "poster" | "backdrop" | "seasons" | "lastAired" | "nextAir"> & Known> & { source: string };
export interface EpisodeInfo { e: number; name: string; date: string | null; overview?: string | null; still?: string | null; runtime?: number | null }

/** Clé du site, facultative ; celle saisie dans Réglages passe avant. */
const SITE_KEY: string | null = import.meta.env.VITE_TMDB_KEY || null;
export const tmdbKey = (own: string | null) => own?.trim() || SITE_KEY;

const memory = new Map<string, Promise<Json>>();
class HttpError extends Error { constructor(readonly status: number) { super(`HTTP ${status}`); } }
async function request(url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<Json> {
  const timeout = AbortSignal.timeout(12_000);
  const res = await fetch(url, { headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new HttpError(res.status);
  return res.json();
}
export function get(url: string, headers: Record<string, string> = {}, signal?: AbortSignal): Promise<Json> {
  const known = memory.get(url);
  if (known) return known;
  const p = request(url, headers, signal);
  memory.set(url, p);
  p.catch(() => memory.delete(url));
  if (memory.size > 200) memory.delete(memory.keys().next().value!);
  return p;
}

const yearOf = (d?: string | null) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const plain = (html?: string | null) => html?.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() || null;
const positive = (n: unknown) => (typeof n === "number" && n > 0 ? Math.round(n) : null);
const country = (code?: string | null) => { try { return code ? new Intl.DisplayNames(["fr"], { type: "region" }).of(code) ?? null : null; } catch { return null; } };

// ───────────── TMDB ─────────────

export function tmdb(path: string, key: string, params: Record<string, string> = {}, signal?: AbortSignal) {
  // Deux formes de clé : « API Key » (dans l'adresse) ou « Read Access Token » (dans l'en-tête).
  const token = key.startsWith("eyJ"), q = new URLSearchParams({ language: "fr-FR", ...params, ...(token ? {} : { api_key: key }) });
  return get(`https://api.themoviedb.org/3/${path}?${q}`, token ? { Authorization: `Bearer ${key}` } : {}, signal);
}
const image = (path: string | null | undefined, size: string) => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null);
const airing = (x: Json | null | undefined): Airing | null => (x?.season_number > 0 ? { s: x!.season_number, e: x!.episode_number, date: x!.air_date || null, name: x!.name || null } : null);

export function fromTmdb(j: Json, kind: Kind): Found {
  const film = kind === "film", title = film ? j.title : j.name, original = film ? j.original_title : j.original_name;
  const out: Found = {
    kind, title: title || original || "Sans titre", originalTitle: original && original !== title ? original : null, year: yearOf(film ? j.release_date : j.first_air_date),
    overview: j.overview || null, poster: image(j.poster_path, "w500"), backdrop: image(j.backdrop_path, "w1280"), tmdbId: j.id, source: "TMDB",
  };
  if (!j.genres) return out;
  return {
    ...out,
    genres: j.genres.map((g: Json) => g.name).slice(0, 5), country: country(j.production_countries?.[0]?.iso_3166_1 ?? j.origin_country?.[0]),
    people: (film ? (j.credits?.crew ?? []).filter((c: Json) => c.job === "Director") : j.created_by ?? []).map((c: Json) => c.name).slice(0, 5),
    cast: (j.credits?.cast ?? []).slice(0, 8).map((c: Json) => c.name),
    runtime: positive(film ? j.runtime : j.episode_run_time?.[0] ?? j.last_episode_to_air?.runtime),
    imdbId: j.imdb_id || j.external_ids?.imdb_id || null, tvdbId: positive(j.external_ids?.tvdb_id),
    ...(film ? {} : { seasons: (j.seasons ?? []).filter((s: Json) => s.season_number > 0 && s.episode_count > 0).map((s: Json): Season => ({ n: s.season_number, count: s.episode_count })), lastAired: airing(j.last_episode_to_air), nextAir: airing(j.next_episode_to_air) }),
  };
}
const path = (kind: Kind) => (kind === "film" ? "movie" : "tv");

// ───────────── TVmaze ─────────────

export function fromTvmaze(j: Json): Found {
  const eps: Json[] = (j._embedded?.episodes ?? []).filter((e: Json) => e.season > 0 && e.number > 0), today = new Date().toISOString().slice(0, 10);
  const count = new Map<number, number>();
  for (const e of eps) count.set(e.season, Math.max(count.get(e.season) ?? 0, e.number));
  const mark = (e: Json | undefined): Airing | null => (e ? { s: e.season, e: e.number, date: e.airdate || null, name: e.name || null } : null);
  return {
    kind: "series", title: j.name, year: yearOf(j.premiered), genres: (j.genres ?? []).map(frenchGenre), runtime: positive(j.averageRuntime ?? j.runtime), overview: plain(j.summary),
    country: country(j.network?.country?.code ?? j.webChannel?.country?.code), poster: j.image?.original ?? j.image?.medium ?? null, imdbId: j.externals?.imdb ?? null, tvdbId: positive(j.externals?.thetvdb), tvmazeId: j.id, source: "TVmaze",
    ...(j._embedded?.cast ? { cast: [...new Set<string>(j._embedded.cast.map((c: Json) => c.person.name))].slice(0, 8) } : {}),
    ...(j._embedded?.episodes ? { seasons: [...count].map(([n, c]) => ({ n, count: c })), lastAired: mark(eps.filter((e) => e.airdate && e.airdate <= today).at(-1)), nextAir: mark(eps.find((e) => e.airdate > today)) } : {}),
  };
}
const GENRES: Record<string, string> = { Drama: "Drame", Comedy: "Comédie", "Science-Fiction": "Science-Fiction", Fantasy: "Fantastique", Mystery: "Mystère", Horror: "Horreur", Adventure: "Aventure", Family: "Familial", History: "Histoire", War: "Guerre", Music: "Musique", Children: "Enfants", Legal: "Judiciaire", Medical: "Médical", Espionage: "Espionnage", Supernatural: "Surnaturel", Anime: "Animation" };
const frenchGenre = (g: string) => GENRES[g] ?? g;

// ───────────── Wikidata ─────────────

const WD = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
const values = (e: Json, p: string): any[] => (e.claims?.[p] ?? []).filter((c: Json) => c.rank !== "deprecated").map((c: Json) => c.mainsnak?.datavalue?.value).filter((v: unknown) => v !== undefined);
const label = (e?: Json): string | undefined => e?.labels?.fr?.value ?? e?.labels?.mul?.value ?? e?.labels?.en?.value;
const entities = async (ids: string[], props: string, signal?: AbortSignal): Promise<Record<string, Json>> =>
  ids.length ? (await get(`${WD}action=wbgetentities&props=${props}&languages=fr|en|mul&ids=${ids.slice(0, 50).join("|")}`, {}, signal)).entities ?? {} : {};
export function fromWikidata(e: Json, names: Record<string, Json>): Found {
  const people = (p: string) => values(e, p).map((v) => label(names[v.id])).filter((x): x is string => !!x);
  const years = values(e, "P577").map((v) => Number(String(v.time).slice(1, 5))).filter((n) => n > 1800);
  const file = values(e, "P3383")[0] as string | undefined;
  return {
    kind: "film", title: label(e) ?? "Sans titre", year: years.length ? Math.min(...years) : null, people: people("P57").slice(0, 5), genres: people("P136").map((g) => g.replace(/^film (de |d['’])?/i, "")).map((g) => g[0]!.toUpperCase() + g.slice(1)).slice(0, 3),
    country: people("P495")[0] ?? null, runtime: positive(Number(values(e, "P2047")[0]?.amount)), tmdbId: positive(Number(values(e, "P4947")[0])), imdbId: values(e, "P345")[0] ?? null,
    poster: file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=500` : null, source: "Wikidata",
  };
}
export async function searchWikidata(text: string, signal?: AbortSignal): Promise<Found[]> {
  // P4947 = identifiant TMDB d'un film : écarte les livres, les personnes et les lieux du même nom.
  const hits = await get(`${WD}action=query&list=search&srlimit=12&srsearch=${encodeURIComponent(text.startsWith("haswbstatement:") ? text : `${text} haswbstatement:P4947`)}`, {}, signal);
  const ids: string[] = (hits.query?.search ?? []).map((h: Json) => h.title);
  const films = await entities(ids, "labels|claims", signal), found = ids.map((id) => films[id]).filter((e): e is Json => !!e && !!label(e));
  const names = await entities([...new Set(found.flatMap((e) => ["P57", "P136", "P495"].flatMap((p) => values(e, p).slice(0, 3).map((v) => v.id as string))))], "labels", signal);
  return found.map((e) => fromWikidata(e, names));
}

// ───────────── Interface commune ─────────────

export interface SearchResult { results: Found[]; failed: string[] }
export async function search(text: string, kind: Kind | null, own: string | null, signal?: AbortSignal): Promise<SearchResult> {
  const key = tmdbKey(own), q = text.trim();
  // « Ran 1985 » : l'année précise la recherche. « Blade Runner 2049 » reste un titre : les deux lectures sont essayées.
  const m = q.match(/^(.+?)\s+\(?((?:19|20)\d{2})\)?$/), dated = m && Number(m[2]) <= new Date().getFullYear() + 3;
  const name = dated ? m[1]! : q, year = dated ? Number(m[2]) : null, queries = dated ? [name, q] : [q];
  const both = async (read: (query: string) => Promise<Found[]>) => {
    const seen = new Set<unknown>();
    return (await Promise.all(queries.map(read))).flat().filter((f) => { const id = f.tmdbId ? `${f.kind}${f.tmdbId}` : f.tvmazeId ?? f.imdbId ?? `${f.title}${f.year}`; return !seen.has(id) && seen.add(id); });
  };
  const jobs: [string, () => Promise<Found[]>][] = [];
  if (key) jobs.push(["TMDB", () => both(async (query) => (((await tmdb(kind ? `search/${path(kind)}` : "search/multi", key, { query, include_adult: "false" }, signal)).results ?? []) as Json[])
    .filter((r) => kind || r.media_type === "movie" || r.media_type === "tv").map((r) => fromTmdb(r, kind ?? (r.media_type === "tv" ? "series" : "film"))))]);
  else {
    if (kind !== "film") jobs.push(["TVmaze", () => both(async (query) => ((await get(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`, {}, signal)) as unknown as Json[]).map((r) => fromTvmaze(r.show)))]);
    if (kind !== "series") jobs.push(["Wikidata", () => both((query) => searchWikidata(query, signal))]);
  }
  const answers = await Promise.allSettled(jobs.map(([, run]) => run()));
  signal?.throwIfAborted();
  const failed = answers.flatMap((a, i) => (a.status === "rejected" ? [a.reason instanceof HttpError && a.reason.status === 401 ? "TMDB (clé refusée)" : jobs[i]![0]] : []));
  const all = answers.flatMap((a) => (a.status === "fulfilled" ? a.value.map((f, i) => ({ f, i })) : []));
  const score = ({ f, i }: { f: Found; i: number }) => i - (queries.some((x) => normalize(f.title) === normalize(x) || normalize(f.originalTitle ?? "") === normalize(x)) ? 6 : 0) - (year && f.year === year ? 8 : 0);
  return { results: all.sort((a, b) => score(a) - score(b)).map((x) => x.f), failed };
}

/** Fiche complète. Renvoie `null` si aucun catalogue ne connaît ce titre. */
export async function details(t: Pick<Title, "kind"> & Partial<Known>, own: string | null, signal?: AbortSignal): Promise<Found | null> {
  const key = tmdbKey(own);
  if (key) {
    let id = t.tmdbId;
    if (!id && (t.imdbId || t.tvdbId)) {
      const r = await tmdb(`find/${t.imdbId ?? t.tvdbId}`, key, { external_source: t.imdbId ? "imdb_id" : "tvdb_id" }, signal);
      id = (t.kind === "film" ? r.movie_results : r.tv_results)?.[0]?.id;
    }
    if (id) return fromTmdb(await tmdb(`${path(t.kind)}/${id}`, key, { append_to_response: "credits,external_ids" }, signal), t.kind);
  }
  if (t.kind === "series") {
    const id = t.tvmazeId ?? (t.imdbId || t.tvdbId ? (await get(`https://api.tvmaze.com/lookup/shows?${t.tvdbId ? `thetvdb=${t.tvdbId}` : `imdb=${t.imdbId}`}`, {}, signal)).id : null);
    if (id) return fromTvmaze(await get(`https://api.tvmaze.com/shows/${id}?embed[]=episodes&embed[]=cast`, {}, signal));
  }
  // Un film qui porte son identifiant TMDB se retrouve chez Wikidata, qui le connaît aussi : pas d'homonyme possible.
  if (t.kind === "film" && !key && t.tmdbId) return (await searchWikidata(`haswbstatement:P4947=${t.tmdbId}`, signal))[0] ?? null;
  return null;
}
/** Retrouve la fiche d'un titre importé : par ses identifiants, sinon par son nom et son année exacts. */
export async function identify(t: Pick<Title, "kind" | "title" | "year"> & Partial<Known>, own: string | null, signal?: AbortSignal): Promise<Found | null> {
  const direct = await details(t, own, signal).catch((e) => { if (e instanceof HttpError && e.status === 404) return null; throw e; });
  if (direct) return direct;
  const { results, failed } = await search(t.year ? `${t.title} ${t.year}` : t.title, t.kind, own, signal);
  if (!results.length && failed.length) throw new Error(`${failed.join(", ")} ne répond pas`);
  const name = normalize(t.title);
  const hit = results.find((r) => [r.title, r.originalTitle ?? ""].some((x) => normalize(x) === name) && (!t.year || !r.year || Math.abs(r.year - t.year) <= 1)) ?? (t.year ? results.find((r) => r.year === t.year && r.source === "TMDB") : undefined);
  return hit ? ((await details(hit, own, signal)) ?? hit) : null;
}

/** Champs à enregistrer sur une fiche, sans effacer ce que le catalogue ignore. */
export function toFields(f: Found): Partial<Title> {
  const { source: _s, ...rest } = f;
  return { ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))), ...(f.kind === "series" && f.seasons ? { lastAired: f.lastAired ?? null, nextAir: f.nextAir ?? null } : {}) };
}

/** Titres des épisodes d'une saison ; gardés sur l'appareil pour être lus sans réseau. */
export async function season(t: Title, n: number, own: string | null): Promise<EpisodeInfo[]> {
  const db = local(), slot = `saison:${t.id}:${n}`, key = tmdbKey(own);
  try {
    let eps: EpisodeInfo[] = [];
    if (key && t.tmdbId) eps = ((await tmdb(`tv/${t.tmdbId}/season/${n}`, key)).episodes ?? []).map((e: Json) => ({ e: e.episode_number, name: e.name ?? "", date: e.air_date || null, overview: e.overview || null, still: image(e.still_path, "w780"), runtime: positive(e.runtime) }));
    else if (t.tvmazeId) eps = ((await get(`https://api.tvmaze.com/shows/${t.tvmazeId}?embed[]=episodes&embed[]=cast`))._embedded?.episodes ?? []).filter((e: Json) => e.season === n && e.number > 0).map((e: Json) => ({ e: e.number, name: e.name ?? "", date: e.airdate || null, overview: plain(e.summary), still: e.image?.original ?? null, runtime: positive(e.runtime) }));
    if (eps.length) { await db.meta.put({ key: slot, value: eps }); return eps; }
  } catch { /* hors connexion ou panne : la copie de l'appareil suffit */ }
  return ((await db.meta.get(slot))?.value as EpisodeInfo[] | undefined) ?? [];
}

export interface Where { link: string; offers: { label: string; names: string[] }[] }
/** Offres françaises, fournies à TMDB par JustWatch. */
export async function whereToWatch(t: Title, own: string | null): Promise<Where | null> {
  const key = tmdbKey(own);
  if (!key || !t.tmdbId) return null;
  const fr = (await tmdb(`${path(t.kind)}/${t.tmdbId}/watch/providers`, key)).results?.FR;
  if (!fr) return null;
  const offers = ([["flatrate", "Abonnement"], ["free", "Gratuit"], ["ads", "Gratuit avec publicité"], ["rent", "Location"], ["buy", "Achat"]] as const).flatMap(([k, l]) => (fr[k]?.length ? [{ label: l, names: fr[k].map((p: Json) => p.provider_name as string) }] : []));
  return offers.length ? { link: fr.link, offers } : null;
}
export async function similar(t: Title, own: string | null): Promise<Found[]> {
  const key = tmdbKey(own);
  if (!key || !t.tmdbId) return [];
  return ((await tmdb(`${path(t.kind)}/${t.tmdbId}/recommendations`, key)).results ?? []).slice(0, 12).map((r: Json) => fromTmdb(r, t.kind));
}

// ───────────── Générique et personnes ─────────────

export interface Credit { id: number | null; name: string; role: string | null; photo: string | null }
export interface Extras { tagline: string | null; vote: { mean: number; count: number } | null; trailer: string | null; crew: Credit[]; cast: Credit[] }
const JOBS: Record<string, string> = { Director: "Réalisation", Screenplay: "Scénario", Writer: "Scénario", "Original Music Composer": "Musique", "Director of Photography": "Image", Editor: "Montage" };

/** Ce qu'on lit au générique, sans l'enregistrer : distribution, équipe, accroche, note du public, bande-annonce. */
export async function extras(t: Title, own: string | null): Promise<Extras | null> {
  const key = tmdbKey(own);
  if (key && t.tmdbId) {
    const j = await tmdb(`${path(t.kind)}/${t.tmdbId}`, key, { append_to_response: "credits,videos", include_video_language: "fr,en" });
    const credit = (c: Json, role: string | null): Credit => ({ id: c.id ?? null, name: c.name, role, photo: image(c.profile_path, "w185") });
    const crew = new Map<string, Credit>();
    const team: Json[] = [...(j.created_by ?? []).map((c: Json) => ({ ...c, job: "Creator" })), ...(j.credits?.crew ?? [])];
    for (const c of team) { const role = c.job === "Creator" ? "Création" : JOBS[c.job]; if (!role) continue; const had = crew.get(c.name); if (!had) crew.set(c.name, credit(c, role)); else if (!had.role!.includes(role)) had.role += `, ${role.toLowerCase()}`; }
    const rank = (c: Credit) => (/Réalisation|Création/.test(c.role!) ? 0 : /Scénario/.test(c.role!) ? 1 : 2);
    const videos: Json[] = (j.videos?.results ?? []).filter((v: Json) => v.site === "YouTube" && /^[\w-]+$/.test(v.key)), trailer = videos.find((v) => v.type === "Trailer" && v.iso_639_1 === "fr") ?? videos.find((v) => v.type === "Trailer");
    return {
      tagline: j.tagline || null, vote: j.vote_count > 0 ? { mean: j.vote_average / 2, count: j.vote_count } : null, trailer: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
      crew: [...crew.values()].sort((a, b) => rank(a) - rank(b)).slice(0, 8), cast: (j.credits?.cast ?? []).slice(0, 18).map((c: Json) => credit(c, c.character || null)),
    };
  }
  if (t.tvmazeId) {
    const j = await get(`https://api.tvmaze.com/shows/${t.tvmazeId}?embed[]=episodes&embed[]=cast`);
    return { tagline: null, vote: null, trailer: null, crew: [], cast: (j._embedded?.cast ?? []).slice(0, 18).map((c: Json) => ({ id: null, name: c.person.name, role: c.character?.name ?? null, photo: c.person.image?.medium ?? null })) };
  }
  return null;
}

export type Work = Found & { date: string | null; role: string | null };
export interface Person { name: string; photo: string | null; bio: string | null; life: string | null; directed: Work[]; written: Work[]; played: Work[] }
/** Une personne par son numéro TMDB, ou par son nom quand il vient d'une fiche. */
export async function person(ref: string, own: string | null): Promise<Person | null> {
  const key = tmdbKey(own);
  if (!key) return null;
  let id = /^\d+$/.test(ref) ? Number(ref) : null;
  if (!id) { const hits: Json[] = (await tmdb("search/person", key, { query: ref })).results ?? []; id = (hits.find((h) => normalize(h.name) === normalize(ref)) ?? hits[0])?.id ?? null; }
  if (!id) return null;
  const j = await tmdb(`person/${id}`, key, { append_to_response: "combined_credits" });
  const work = (c: Json, role: string | null): Work => ({ ...fromTmdb(c, c.media_type === "tv" ? "series" : "film"), date: c.release_date || c.first_air_date || null, role });
  const tidy = (xs: Work[]) => [...new Map(xs.map((w) => [`${w.kind}${w.tmdbId}`, w])).values()].sort((a, b) => (b.date ?? "9999").localeCompare(a.date ?? "9999"));
  const crew: Json[] = j.combined_credits?.crew ?? [], cast: Json[] = j.combined_credits?.cast ?? [];
  const born = yearOf(j.birthday), died = yearOf(j.deathday);
  return {
    name: j.name, photo: image(j.profile_path, "w342"), bio: j.biography || null, life: [born && (died ? `${born} à ${died}` : `Naissance en ${born}`), j.place_of_birth].filter(Boolean).join(", ") || null,
    directed: tidy(crew.filter((c) => c.job === "Director" && c.media_type === "movie" || c.job === "Creator").map((c) => work(c, null))),
    written: tidy(crew.filter((c) => /^(Writer|Screenplay|Novel|Story)$/.test(c.job)).map((c) => work(c, null))),
    // Les plateaux d'interview et les journaux télévisés ne sont pas des rôles.
    played: tidy(cast.filter((c) => !(c.genre_ids ?? []).some((g: number) => g === 10767 || g === 10763) && !/^(self|lui[- ]même|elle[- ]même|himself|herself)\b/i.test(c.character ?? "")).map((c) => work(c, c.character || null))),
  };
}
