/**
 * Films et séries à proposer. Avec la clé TMDB : titres voisins de ceux que vous aimez, cinéastes, genres, sorties.
 * Sans clé : TVmaze (séries) et Wikidata (films des mêmes cinéastes). Dans les deux cas, les livres aimés portés à l'écran.
 */
import type { Kind, Title } from "../../../src/domain/screen";
import { examples, favoriteThemes, seeds, type Candidate, type Liked, type Taste, type Theme, type Why } from "../../../src/domain/taste";
import { formatRating, normalize } from "../../../src/domain/text";
import { isEnglish, shorten, wikipedia, type About } from "../../../src/data/about";
import { sweep } from "../../../src/data/discover";
import { adaptations } from "../../../src/data/wikidata";
import { fromTmdb, fromTvmaze, get, searchWikidata, tmdb, tmdbKey, type Found } from "./catalog";

type Json = Record<string, any>;
type Suggestion = Candidate<Found>;
const TMDB_GENRES: Record<number, string> = {
  28: "Action", 12: "Aventure", 16: "Animation", 35: "Comédie", 80: "Crime", 99: "Documentaire", 18: "Drame", 10751: "Familial", 14: "Fantastique", 36: "Histoire", 27: "Horreur", 10402: "Musique", 9648: "Mystère", 10749: "Romance", 878: "Science-Fiction", 53: "Thriller", 10752: "Guerre", 37: "Western",
  10759: "Action & Adventure", 10762: "Enfants", 10764: "Téléréalité", 10765: "Science-Fiction & Fantastique", 10768: "Guerre & Politique",
};
export const titleKey = (f: Pick<Found, "kind" | "title" | "year" | "tmdbId" | "tvmazeId">) => (f.tmdbId ? `${f.kind}:${f.tmdbId}` : f.tvmazeId ? `tvmaze:${f.tvmazeId}` : `${f.kind}:${normalize(f.title)}:${f.year ?? ""}`);
const wrap = (f: Found, why: Why, more: Partial<Suggestion> = {}): Suggestion => ({ key: titleKey(f), item: f, title: f.title, people: f.people ?? [], genres: f.genres ?? [], image: f.poster ?? null, year: f.year ?? null, score: null, votes: 0, fresh: false, whys: [why], ...more });

const DAY = 86_400_000;
const shift = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
/** Une sortie est une nouveauté pendant quatre mois. Ce qui n'est pas encore sorti n'est pas proposé. */
const isFresh = (date: string | undefined, day: string) => !!date && date >= shift(day, -120) && date <= day;
export function suggestTmdb(j: Json, kind: Kind, why: Why, day: string, people: string[] = []): Suggestion | null {
  const out = j.release_date || j.first_air_date;
  if (j.adult || !j.poster_path || !out || out > day || (kind === "series" && j.genre_ids?.some((g: number) => g === 10763 || g === 10764 || g === 10767))) return null;
  const genres = (j.genre_ids ?? []).map((g: number) => TMDB_GENRES[g]).filter(Boolean), f: Found = { ...fromTmdb(j, kind), genres, ...(people.length ? { people } : {}) };
  return wrap(f, why, { score: j.vote_count ? j.vote_average / 10 : null, votes: j.vote_count ?? 0, fresh: isFresh(out, day) });
}
const said = (l: Liked) => (l.rating ? `, noté ${formatRating(l.rating)}` : "");

export async function discoverTitles({ taste, day, own, signal }: { taste: Taste; day: string; own: string | null; signal: AbortSignal }) {
  const key = tmdbKey(own), jobs: { source: string; run: () => Promise<Suggestion[]> }[] = [];
  const list = (rows: Json[], kind: Kind, why: (j: Json) => Why, people?: string[]) => rows.flatMap((j) => suggestTmdb(j, kind, why(j), day, people) ?? []);
  const loved = taste.loved.map((x) => x.like), makers = [...new Map(loved.filter((l) => l.medium === "film" && l.people[0]).map((l) => [normalize(l.people[0]!), l])).values()].filter((l) => (taste.people.get(normalize(l.people[0]!))?.score ?? 0) > 0.2).slice(0, 5);
  const themes = favoriteThemes(taste).map((t) => ({ ...t, like: examples(taste, t.key, ["film", "series"]) })).filter((t) => t.like);

  if (key) {
    const page = async (path: string, params: Record<string, string>) => ((await tmdb(path, key, params, signal)).results ?? []) as Json[];
    for (const like of seeds(taste, ["film", "series"], 10, day)) if (like.tmdbId) jobs.push({ source: "TMDB", run: async () =>
      list((await page(`${like.medium === "film" ? "movie" : "tv"}/${like.tmdbId}/recommendations`, {})).slice(0, 14), like.medium as Kind, () => ({ text: `Parce que vous avez aimé « ${like.title} »`, weight: 0.42, from: like.id })) });
    for (const like of makers) jobs.push({ source: "TMDB", run: async () => {
      const name = like.people[0]!, person = (await page("search/person", { query: name })).find((p) => normalize(p.name) === normalize(name));
      if (!person) return [];
      const films = ((await tmdb(`person/${person.id}/movie_credits`, key, {}, signal)).crew ?? []).filter((c: Json) => c.job === "Director" && c.release_date);
      return list(films.sort((a: Json, b: Json) => Number(isFresh(b.release_date, day)) - Number(isFresh(a.release_date, day)) || b.vote_count - a.vote_count).slice(0, 6), "film", (j) => ({ text: isFresh(j.release_date, day) ? `Nouveau film de ${name}` : `De ${name}, comme « ${like.title} »`, weight: 0.5, from: `cineaste:${name}` }), [name]);
    } });
    const genre = (t: Theme, kind: Kind) => (kind === "film" ? t.film : t.series);
    for (const kind of ["film", "series"] as const) {
      const mine = themes.filter((t) => genre(t, kind)).slice(0, 3), date = kind === "film" ? "primary_release_date" : "first_air_date", path = kind === "film" ? "discover/movie" : "discover/tv";
      for (const t of mine) {
        const g = String(genre(t, kind));
        jobs.push({ source: "TMDB", run: async () => list(await page(path, { with_genres: g, sort_by: "vote_average.desc", "vote_count.gte": kind === "film" ? "1500" : "400", page: String(1 + (Number(day.slice(8)) % 4)) }), kind, () => ({ text: `Très bien noté, dans la veine de ${t.like}`, weight: 0.2, from: `${kind}:${t.key}` })) });
        jobs.push({ source: "TMDB", run: async () => list(await page(path, { with_genres: g, sort_by: "popularity.desc", [`${date}.gte`]: shift(day, -120), [`${date}.lte`]: day, ...(kind === "film" ? { region: "FR" } : {}) }), kind, () => ({ text: `${kind === "film" ? "Sortie récente" : "Nouvelle série"}, dans la veine de ${t.like}`, weight: 0.24, from: `neuf:${kind}:${t.key}` })) });
      }
    }
  } else {
    const scored = (j: Json, why: Why, fresh = false) => wrap(fromTvmaze(j), why, { score: j.rating?.average ? j.rating.average / 10 : null, votes: j.rating?.average ? 60 : 0, fresh });
    const wanted = themes.slice(0, 5), theme = (f: Found) => wanted.find((t) => (f.genres ?? []).some((g) => t.match.test(normalize(g))));
    if (wanted.length) {
      for (const n of [0, 1, 2]) jobs.push({ source: "TVmaze", run: async () => ((await get(`https://api.tvmaze.com/shows?page=${n}`, {}, signal)) as unknown as Json[]).filter((j) => j.rating?.average >= 8 && j.image).flatMap((j) => { const t = theme(fromTvmaze(j)); return t ? [scored(j, { text: `Très bien notée, dans la veine de ${t.like}`, weight: 0.24, from: `series:${t.key}` })] : []; }) });
      // Premiers épisodes des dix derniers jours, dans des langues souvent sous-titrées ici.
      for (let i = 0; i < 10; i++) jobs.push({ source: "TVmaze", run: async () => ((await get(`https://api.tvmaze.com/schedule/web?date=${shift(day, -i)}`, {}, signal)) as unknown as Json[])
        .filter((e) => e.season === 1 && e.number === 1).map((e) => e._embedded?.show as Json).filter((j) => j?.image && j.weight >= 85 && /^(French|English|Japanese|Korean|Spanish|Italian|German|Danish|Swedish|Norwegian)$/.test(j.language) && !/Reality|Talk Show|News|Game Show/.test(j.type))
        .flatMap((j) => { const t = theme(fromTvmaze(j)); return t ? [scored(j, { text: `Nouvelle série, dans la veine de ${t.like}`, weight: 0.26, from: `neuf:${t.key}` }, true)] : []; }) });
    }
    for (const like of makers) if (like.tmdbId) jobs.push({ source: "Wikidata", run: async () => {
      const e = (await get(`https://www.wikidata.org/w/api.php?format=json&origin=*&action=query&generator=search&gsrlimit=1&gsrsearch=${encodeURIComponent(`haswbstatement:P4947=${like.tmdbId}`)}&prop=info`, {}, signal)).query?.pages;
      const film = e && (Object.values(e)[0] as Json).title, claims = film && (await get(`https://www.wikidata.org/w/api.php?format=json&origin=*&action=wbgetclaims&property=P57&entity=${film}`, {}, signal)).claims?.P57, maker = claims?.[0]?.mainsnak?.datavalue?.value?.id;
      return maker ? (await searchWikidata(`haswbstatement:P57=${maker} haswbstatement:P4947`, signal)).map((f) => wrap(f, { text: `De ${like.people[0]}, comme « ${like.title} »`, weight: 0.5, from: `cineaste:${like.people[0]}` }, { fresh: (f.year ?? 0) >= Number(day.slice(0, 4)) })) : [];
    } });
  }

  // De la page à l'écran : les livres aimés qui ont été adaptés.
  for (const book of loved.filter((l) => l.medium === "book").slice(0, 8)) jobs.push({ source: "Wikidata", run: async () => {
    const why: Why = { text: `Adapté de « ${book.title} »${said(book)}`, weight: 0.6, from: `livre:${book.id}` };
    return Promise.all((await adaptations(book, signal)).slice(0, 4).map(async (a) => {
      const bare = wrap({ kind: a.kind, title: a.title, year: a.year, tmdbId: a.tmdbId, source: "Wikidata" }, why);
      if (!key) return bare;
      const j = await tmdb(`${a.kind === "film" ? "movie" : "tv"}/${a.tmdbId}`, key, { append_to_response: "credits,external_ids" }, signal).catch(() => null);
      return j ? wrap(fromTmdb(j, a.kind), why, { score: j.vote_count ? j.vote_average / 10 : null, votes: j.vote_count ?? 0, fresh: isFresh(j.release_date || j.first_air_date, day) }) : bare;
    }));
  } });
  return sweep(jobs, signal, 3);
}
/** Déjà dans la collection, quel que soit le catalogue d'origine. */
export function ownedTitles(titles: Title[]) {
  const ids = new Set(titles.flatMap((t) => [titleKey(t), ...(t.tvmazeId ? [`tvmaze:${t.tvmazeId}`] : [])])), names = new Set(titles.flatMap((t) => [t.title, t.originalTitle ?? t.title].map((x) => `${t.kind}|${normalize(x)}|${t.year ?? ""}`)));
  return (c: Suggestion) => ids.has(c.key) || [c.title, c.item.originalTitle ?? c.title].some((x) => names.has(`${c.item.kind}|${normalize(x)}|${c.year ?? ""}`));
}

/** Synopsis français de TMDB, sinon Wikipédia, sinon le résumé anglais de TVmaze. */
export async function aboutTitle(c: Suggestion, signal: AbortSignal): Promise<About | null> {
  const f = c.item, own: About | null = f.overview ? { text: shorten(f.overview), source: f.source, image: null, ...(isEnglish(f.overview) ? { english: true } : {}) } : null;
  if (own && !own.english) return own;
  const page = { subject: f.kind, titles: [f.title, f.originalTitle ?? f.title], clues: [...(f.year ? [String(f.year)] : []), ...(f.people ?? [])] };
  let broken: unknown = null;
  const fr = await wikipedia("fr", page, signal).catch((e) => { broken = e; return null; });
  // L'affiche, elle, se trouve plus souvent dans l'article anglais.
  const en = (fr && (fr.image || c.image)) || (own && c.image) ? null : await wikipedia("en", page, signal).catch((e) => { broken = e; return null; });
  const best = fr ?? own ?? en;
  if (!best && broken) throw broken;
  return best && { ...best, image: en?.image ?? fr?.image ?? null };
}
