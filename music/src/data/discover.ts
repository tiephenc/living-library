/**
 * Albums à proposer, sans compte ni clé. ListenBrainz donne les artistes voisins et leurs albums les plus écoutés ;
 * MusicBrainz, les parutions et les bandes originales des films aimés. Les deux avancent séparément : l'un peut être muet.
 */
import type { Album } from "../../../src/domain/music";
import { seeds, type Candidate, type Liked, type Taste, type Why } from "../../../src/domain/taste";
import { normalize, yearOf } from "../../../src/domain/text";
import { shorten, wikipedia, type About } from "../../../src/data/about";
import { sweep } from "../../../src/data/discover";
import { albumKey, KIND } from "../domain/logic";
import { coverOf, groupOf, listenbrainz, mb, type Found } from "./catalog";

type Json = Record<string, any>;
type Suggestion = Candidate<Found>;
type Job = { source: string; run: () => Promise<Suggestion[]> };
interface Seed { id: string | null; name: string; like: Liked }
const ANYONE = /^(various artists?|artistes? divers|divers|soundtrack|unknown|inconnu)$/;
/** Genres saisis en français ou venus de Discogs : le nom qu'emploie MusicBrainz. */
const TAG: Record<string, string> = { electronique: "electronic", "hip-hop": "hip hop", "musique classique": "classical", classique: "classical", "variete francaise": "chanson", "musique du monde": "world" };
/** Ni concerts, ni compilations, ni rééditions : ListenBrainz ne les distingue que par leur titre. */
const SECOND = /\blive\b|\bbest of\b|greatest hits|remaster|\bdeluxe\b|anniversary|compilation|\bremix(es|ed)?\b|\bb-sides\b|\bdemos?\b/i;

const wrap = (f: Found, why: Why, fresh = false): Suggestion => ({ key: f.mbid!, item: f, title: f.title, people: f.artists, genres: f.genres ?? [], image: f.cover ?? null, year: f.year, score: null, votes: 0, fresh, whys: [why] });
const quoted = (s: string) => `"${s.replace(/["\\]/g, " ")}"`;
const nice = (g: string) => g.charAt(0).toUpperCase() + g.slice(1);

/** Un album de ListenBrainz ; seuls les genres reconnus sont gardés, pas les étiquettes libres. */
export function fromListens(j: Json): Found | null {
  const g = j.release_group ?? {}, artists = ((j.artist?.artists ?? []) as Json[]).map((a) => String(a.name));
  if (!j.release_group_mbid || g.type !== "Album" || !g.name || SECOND.test(g.name) || !artists.length) return null;
  const known = (xs: Json[] = []) => xs.filter((t) => t.genre_mbid).sort((a, b) => b.count - a.count).slice(0, 5).map((t) => nice(String(t.tag)));
  const own = known(j.tag?.release_group);
  return { source: "MusicBrainz", mbid: j.release_group_mbid, title: g.name, artists, year: yearOf(g.date), kind: "album", genres: own.length ? own : known(j.tag?.artist), cover: coverOf(j.release_group_mbid) };
}
/** Une parution compte quatre mois, à condition d'être datée au jour près et d'être un vrai disque. */
export function isRelease(g: Json, day: string): boolean {
  const date = String(g["first-release-date"] ?? "");
  return date.length === 10 && date <= day && date >= since(day) && !(g["secondary-types"] ?? []).length;
}
const since = (day: string) => new Date(Date.parse(day) - 120 * 86_400_000).toISOString().slice(0, 10);
export const favoriteGenres = (t: Taste) => [...t.genres.values()].filter((g) => g.score > 0.2).sort((a, b) => b.score - a.score);

/** Rend la main à l'échéance, même si le catalogue garde la connexion ouverte. */
const within = <T>(p: Promise<T>, signal: AbortSignal) => new Promise<T>((ok, no) => {
  if (signal.aborted) return no(signal.reason);
  signal.addEventListener("abort", () => no(signal.reason), { once: true });
  p.then(ok, no);
});

export async function discoverAlbums({ taste, day, albums, signal }: { taste: Taste; day: string; albums: Album[]; signal: AbortSignal }) {
  // MusicBrainz est lent et souvent occupé : il a moins de temps, pour ne pas retenir le reste.
  const short = AbortSignal.any([signal, AbortSignal.timeout(35_000)]), byId = new Map(albums.map((a) => [a.id, a]));
  const starts = [...new Map(seeds(taste, ["album"], 16, day).filter((l) => l.people[0] && !ANYONE.test(normalize(l.people[0]))).map((l) => [normalize(l.people[0]!), l] as const).reverse()).values()].reverse().slice(0, 8);
  const owned = new Set(albums.flatMap((a) => a.artists.map(normalize)));

  // Un album ajouté par la recherche porte déjà son identifiant ; pour les autres, MusicBrainz est interrogé, sans faire attendre longtemps.
  const brief = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  const identified = async (): Promise<Seed[]> => {
    const ids = starts.flatMap((l) => byId.get(l.id)?.mbid ?? []), known: Json = ids.length ? await listenbrainz(`metadata/release_group/?inc=artist&release_group_mbids=${ids.join(",")}`, signal) : {};
    return Promise.all(starts.map(async (like) => {
      const name = like.people[0]!, mbid = byId.get(like.id)?.mbid, credits = (mbid ? known[mbid]?.artist?.artists ?? [] : []) as Json[];
      if (credits.length) return { id: String((credits.find((c) => normalize(c.name) === normalize(name)) ?? credits[0]!).artist_mbid), name, like };
      const hits = await within(mb(`artist?query=${encodeURIComponent(`artist:${quoted(name)}`)}&limit=5`, brief), brief).catch(() => null);
      return { id: ((hits?.artists ?? []) as Json[]).find((a) => normalize(a.name) === normalize(name))?.id ?? null, name, like };
    }));
  };
  const near = async (list: Seed[]) => {
    const out = new Map<string, { name: string; from: Seed[] }>();
    const all = await Promise.allSettled(list.map(async (s) => ({ s, r: await listenbrainz(`lb-radio/artist/${s.id}?mode=easy&max_similar_artists=12&max_recordings_per_artist=1&pop_begin=0&pop_end=100`, signal) })));
    if (all.length && all.every((x) => x.status === "rejected")) throw (all[0] as PromiseRejectedResult).reason;
    for (const x of all) if (x.status === "fulfilled") {
      const others = Object.entries(x.value.r).flatMap(([id, songs]) => { const name = String((songs as Json[])[0]?.similar_artist_name ?? ""); return name && !owned.has(normalize(name)) && !ANYONE.test(normalize(name)) ? [{ id, name }] : []; });
      for (const o of others.slice(0, 3)) { const old = out.get(o.id); if (old) old.from.push(x.value.s); else out.set(o.id, { name: o.name, from: [x.value.s] }); }
    }
    return out;
  };
  const seeded = identified().then((all) => all.filter((s) => s.id)), neighbours = seeded.then(near);
  neighbours.catch(() => {});

  const top = async (id: string, count: number) => {
    const rows = await listenbrainz(`popularity/top-release-groups-for-artist/${id}`, signal);
    return (rows as unknown as Json[]).flatMap((j) => fromListens(j) ?? []).slice(0, count);
  };
  const listens = async () => {
    let alone = false;
    const own = await seeded, others = await neighbours.catch(() => { alone = true; return new Map<string, { name: string; from: Seed[] }>(); });
    const jobs: Job[] = [
      ...own.map((s): Job => ({ source: "ListenBrainz", run: async () => (await top(s.id!, 6)).map((f, i) => wrap(f, { text: `De ${s.name}, comme « ${s.like.title} »`, weight: 0.48 - i * 0.03, from: `artiste:${normalize(s.name)}` })) })),
      ...[...others].slice(0, 16).map(([id, o]): Job => ({ source: "ListenBrainz", run: async () => (await top(id, 2)).map((f, i) => {
        const [main, ...rest] = o.from.map((s): Why => ({ text: `${o.name} plaît souvent à ceux qui écoutent ${s.name}`, weight: 0.44 - i * 0.06, from: `voisin:${normalize(s.name)}` }));
        return { ...wrap(f, main!), whys: [main!, ...rest] };
      }) })),
    ];
    const all = await sweep(jobs, signal, 3);
    return { ...all, failed: alone && !all.failed.length ? ["ListenBrainz"] : all.failed };
  };

  const groups = async (q: string, limit = 100) => ((await within(mb(`release-group?query=${encodeURIComponent(q)}&limit=${limit}`, short), short))["release-groups"] ?? []) as Json[];
  const recent = `firstreleasedate:[${since(day)} TO ${day}] AND (primarytype:album OR primarytype:ep)`;
  const credited = (g: Json) => ((g["artist-credit"] ?? []) as Json[]).map((c) => normalize(String(c.name ?? "")));
  const jobs: Job[] = [];
  const news = (names: string[], why: (name: string) => Why) => async () => (await groups(`(${names.map((n) => `artist:${quoted(n)}`).join(" OR ")}) AND ${recent}`)).filter((g) => isRelease(g, day)).flatMap((g) => {
    const name = names.find((n) => credited(g).includes(normalize(n)));
    return name ? [wrap(groupOf(g), why(name), true)] : [];
  });
  if (starts.length) jobs.push({ source: "MusicBrainz", run: news(starts.map((l) => l.people[0]!), (name) => ({ text: `Nouvel album de ${name}, dont vous aimez « ${starts.find((l) => l.people[0] === name)!.title} »`, weight: 0.6, from: `neuf:${normalize(name)}` })) });
  for (const g of favoriteGenres(taste).filter((x) => !/bande originale|soundtrack/.test(normalize(x.label))).slice(0, 3)) jobs.push({ source: "MusicBrainz", run: async () => {
    const like = taste.loved.filter((x) => x.like.medium === "album" && x.like.genres.some((n) => normalize(n) === normalize(g.label))).slice(0, 2).map((x) => `« ${x.like.title} »`).join(" et ");
    if (!like) return [];
    const found = await groups(`tag:${quoted(TAG[normalize(g.label)] ?? g.label.toLowerCase())} AND ${recent}`);
    // Le nombre d'éditions est le seul signe de notoriété que donne MusicBrainz.
    return found.filter((x) => isRelease(x, day)).sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 8).map((x) => wrap(groupOf(x), { text: `Parution récente, dans la veine de ${like}`, weight: 0.24, from: `neuf:genre:${normalize(g.label)}` }, true));
  } });
  if (starts.length) jobs.push({ source: "MusicBrainz", run: async () => {
    const others = new Map([...(await within(neighbours, short)).values()].slice(0, 16).map((o) => [normalize(o.name), o]));
    return others.size ? news([...others.values()].map((o) => o.name), (name) => ({ text: `Nouvel album de ${name}, qui plaît souvent à ceux qui écoutent ${others.get(normalize(name))!.from[0]!.name}`, weight: 0.36, from: "neuf:voisins" }))() : [];
  } });
  for (const film of taste.loved.map((x) => x.like).filter((l) => (l.medium === "film" || l.medium === "series") && l.year).slice(0, 5)) jobs.push({ source: "MusicBrainz", run: async () => {
    // Plusieurs films portent le même titre : l'année départage.
    const found = (await groups(`releasegroup:${quoted(film.title)} AND secondarytype:soundtrack`, 25)).filter((g) => { const y = yearOf(g["first-release-date"]); return y !== null && Math.abs(y - film.year!) <= (film.medium === "series" ? 3 : 1) && normalize(String(g.title)).startsWith(normalize(film.title)); });
    return found.sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 1).map((g) => wrap(groupOf(g), { text: `Vous avez aimé « ${film.title} » : voici sa musique`, weight: 0.55, from: `ecran:${film.id}` }));
  } });

  const none = (source: string) => ({ items: [] as Suggestion[], failed: [source] });
  const [a, b] = await Promise.all([starts.length ? listens().catch(() => none("ListenBrainz")) : { items: [], failed: [] }, sweep(jobs, short, 1).catch(() => none("MusicBrainz"))]);
  return { items: [...a.items, ...b.items], failed: [...a.failed, ...b.failed] };
}

/** Déjà dans la collection, quelle que soit l'édition. */
export function ownedAlbums(albums: Album[]) {
  const ids = new Set(albums.map((a) => a.mbid)), names = new Set(albums.flatMap((a) => a.artists.map((x) => albumKey(x, a.title))));
  return (c: Suggestion) => ids.has(c.key) || c.people.some((p) => names.has(albumKey(p, c.title)));
}

/** Peu d'albums ont un article : à défaut, ce que l'on sait du disque, puis qui est l'artiste. */
export async function aboutAlbum(c: Suggestion, signal: AbortSignal): Promise<About | null> {
  const artist = c.people[0] ?? "", page = { subject: "album" as const, titles: [c.title], clues: [artist] };
  let broken = false;
  const quietly = (p: Promise<About | null>) => p.catch(() => { broken = true; return null; });
  const album = await quietly(wikipedia("fr", page, signal)) ?? await quietly(wikipedia("en", page, signal));
  if (album) return album;
  const who = ANYONE.test(normalize(artist)) ? null : await quietly(wikipedia("fr", { subject: "artist", titles: [artist], clues: [] }, signal));
  if (broken && !who) throw new Error("Wikipédia muet");
  const facts = `${KIND[c.item.kind]} de ${c.people.join(", ")}${c.year ? `, paru en ${c.year}` : ""}.${c.genres.length ? ` Genres : ${c.genres.slice(0, 3).join(", ").toLowerCase()}.` : ""}`;
  return { text: who ? `${facts} ${shorten(who.text, 360)}` : facts, source: who ? "MusicBrainz et Wikipédia" : "MusicBrainz", image: null };
}
