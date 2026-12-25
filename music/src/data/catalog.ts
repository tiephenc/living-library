/**
 * Catalogues musicaux, gratuits et sans compte.
 * MusicBrainz décrit les albums, leurs titres et leurs pressages ; Cover Art Archive donne les pochettes.
 * Discogs complète les pressages et les codes-barres quand un jeton personnel est saisi. Ses conditions interdisent de garder
 * ses images et ses prix : ils ne sont ni enregistrés ni synchronisés.
 */
import type { Album, AlbumKind, Pressing, RecordFormat, Track } from "../../../src/domain/music";
import { normalize, yearOf } from "../../../src/domain/text";

type Json = Record<string, any>;
export class CatalogError extends Error { constructor(readonly status: number) { super(`HTTP ${status}`); } }
export type Edition = Partial<Pick<Pressing, "format" | "discs" | "label" | "catno" | "year" | "country" | "barcode" | "edition" | "discogsId">> & { key: string; source: "MusicBrainz" | "Discogs"; vinyl: boolean };
export type Found = Pick<Album, "title" | "artists" | "year" | "kind"> & Partial<Pick<Album, "mbid" | "cover" | "genres">> & { source: "MusicBrainz" | "Discogs"; edition?: Edition };

const memory = new Map<string, Promise<Json>>();
async function request(url: string): Promise<Json> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { accept: "application/json" } });
  if (!res.ok) throw new CatalogError(res.status);
  return res.json();
}
/** Une file par service, à l'intervalle qu'il demande. Une recherche abandonnée avant son tour ne part pas. */
function paced(gap: number) {
  let tail: Promise<unknown> = Promise.resolve(), last = 0;
  return (url: string, signal?: AbortSignal): Promise<Json> => {
    const known = memory.get(url);
    if (known) return known;
    const turn = async () => {
      signal?.throwIfAborted();
      await new Promise((r) => setTimeout(r, Math.max(0, last + gap - Date.now())));
      signal?.throwIfAborted();
      last = Date.now();
      // MusicBrainz répond souvent « occupé » pendant quelques secondes : on insiste, de plus en plus lentement.
      const attempt = (waits: number[]): Promise<Json> => request(url).catch(async (e) => {
        const passing = e instanceof CatalogError ? e.status === 503 || e.status === 429 : e instanceof TypeError && globalThis.navigator?.onLine !== false;
        if (!waits.length || !passing) throw e;
        await new Promise((r) => setTimeout(r, waits[0]));
        last = Date.now();
        return attempt(waits.slice(1));
      });
      const p = attempt([1500, 2500, 5000]);
      memory.set(url, p);
      p.catch(() => memory.delete(url));
      return p;
    };
    const run = tail.then(turn, turn);
    tail = run.catch(() => {});
    return run;
  };
}
const mbGet = paced(1100), discogsGet = paced(1100), brainz = paced(350);
/** MusicBrainz accepte une requête par seconde et par adresse : tout appel de la page doit passer par ici. */
export const mb = (path: string, signal?: AbortSignal) => mbGet(`https://musicbrainz.org/ws/2/${path}${path.includes("?") ? "&" : "?"}fmt=json`, signal);
/** Écoutes publiques, sans compte : trente requêtes par dix secondes au plus. */
export const listenbrainz = (path: string, signal?: AbortSignal) => brainz(`https://api.listenbrainz.org/1/${path}`, signal);
const discogs = (path: string, token: string | null, signal?: AbortSignal) => discogsGet(`https://api.discogs.com/${path}${token ? `${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}` : ""}`, signal);

export const coverOf = (mbid: string) => `https://coverartarchive.org/release-group/${mbid}/front-500`;

// ───────────── Codes-barres ─────────────

export const cleanBarcode = (s: string) => s.replace(/[\s-]/g, "");
/** EAN-13, UPC-A ou EAN-8, chiffre de contrôle compris. */
export function isBarcode(raw: string): boolean {
  const s = cleanBarcode(raw);
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(s)) return false;
  const digits = [...s].map(Number), check = digits.pop()!;
  return (10 - (digits.reverse().reduce((n, d, i) => n + d * (i % 2 ? 1 : 3), 0) % 10)) % 10 === check;
}
/** Un code américain à 12 chiffres et sa forme européenne à 13 désignent le même disque. */
const variants = (code: string) => { const s = cleanBarcode(code), short = s.replace(/^0(?=\d{12}$)/, ""); return [...new Set([s, short, short.length === 12 ? `0${short}` : s])]; };

// ───────────── Lecture des réponses ─────────────

const credit = (x: Json): string[] => ((x["artist-credit"] ?? []) as Json[]).map((c) => String(c.name ?? c.artist?.name ?? "")).filter(Boolean);
export function kindOf(primary?: string | null, secondary: string[] = []): AlbumKind {
  if (secondary.includes("Soundtrack")) return "soundtrack";
  if (secondary.includes("Live")) return "live";
  if (secondary.includes("Compilation")) return "compilation";
  return primary === "EP" ? "ep" : primary === "Single" ? "single" : "album";
}
export function formatOf(name: string, detail = ""): { format: RecordFormat; vinyl: boolean } {
  const s = `${name} ${detail}`;
  if (/cassette/i.test(s)) return { format: "cassette", vinyl: false };
  if (!/vinyl|shellac|acetate|flexi|lathe/i.test(s)) return { format: /box/i.test(s) && !/cd/i.test(s) ? "box" : "cd", vinyl: false };
  return { format: /box set/i.test(s) ? "box" : /7"/.test(s) ? "seven" : /10"/.test(s) ? "ten" : /12"/.test(s) && /(maxi|single|\bep\b|45 rpm)/i.test(s) && !/\blp\b/i.test(s) ? "ep12" : "lp", vinyl: true };
}
const nice = (g: string) => g.charAt(0).toUpperCase() + g.slice(1);
const genresOf = (x: Json) => ((x.genres ?? x.tags ?? []) as Json[]).filter((g) => (g.count ?? 1) > 0).sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 6).map((g) => nice(String(g.name)));

function editionOf(r: Json): Edition {
  const media = (r.media ?? []) as Json[], info = (r["label-info"] ?? []) as Json[], first = info.find((i) => i.label) ?? info[0], f = formatOf(media.map((m) => m.format ?? "").join(" "));
  const only = media.filter((m) => /vinyl/i.test(m.format ?? "") === f.vinyl).length;
  return { key: r.id, source: "MusicBrainz", vinyl: f.vinyl, format: f.format, discs: Math.max(1, only), label: first?.label?.name ?? null, catno: first?.["catalog-number"] ?? null, year: yearOf(r.date), country: r.country ?? null, barcode: r.barcode || null, edition: r.disambiguation || null };
}
export const groupOf = (g: Json): Found => ({ source: "MusicBrainz", mbid: g.id, title: g.title, artists: credit(g), year: yearOf(g["first-release-date"]), kind: kindOf(g["primary-type"], g["secondary-types"] ?? []), genres: genresOf(g), cover: coverOf(g.id) });

const unsuffixed = (s: string) => s.replace(/ \(\d+\)$/, "").replace(/\*$/, "");
export function discogsFormat(formats: Json[]) {
  const main = formats.find((f) => f.name !== "All Media") ?? formats[0] ?? {}, box = formats.some((f) => f.name === "Box Set"), vinyl = formats.find((f) => f.name === "Vinyl") ?? main;
  const extra = (vinyl.descriptions ?? []) as string[], f = formatOf(`${vinyl.name ?? ""}${box ? " Box Set" : ""}`, extra.join(" "));
  return { ...f, discs: Math.max(1, Number(vinyl.qty) || 1), edition: [vinyl.text, ...extra.filter((d) => /reissue|remaster|limited|numbered|club|promo|repress|picture|gatefold|deluxe/i.test(d))].filter(Boolean).join(", ") || null };
}
function discogsHit(r: Json): Found {
  const [artist = "", ...rest] = String(r.title ?? "").split(" - "), f = discogsFormat(r.formats?.length ? r.formats : [{ name: r.format?.[0], qty: r.format_quantity, descriptions: r.format?.slice(1) }]);
  return { source: "Discogs", title: rest.join(" - ") || artist, artists: artist ? artist.split(/, | & /).map(unsuffixed) : [], year: yearOf(String(r.year ?? "")), kind: "album", genres: [...(r.style ?? []), ...(r.genre ?? [])].slice(0, 4),
    edition: { key: `d${r.id}`, source: "Discogs", vinyl: f.vinyl, format: f.format, discs: f.discs, edition: f.edition, label: r.label?.[0] ?? null, catno: r.catno && r.catno !== "none" ? r.catno : null, year: yearOf(String(r.year ?? "")), country: r.country ?? null, barcode: r.barcode?.[0] ? cleanBarcode(r.barcode[0]) : null, discogsId: r.id } };
}

// ───────────── Recherche ─────────────

/** Le score de MusicBrainz ignore la notoriété : le nombre d'éditions départage l'original des homonymes et des reprises. */
export function rankGroups(groups: Json[]): Json[] {
  const weight = (g: Json) => Number(g.score ?? 0) + 14 * Math.log2(1 + Number(g.count ?? 1)) + (g["primary-type"] === "Album" ? 12 : g["primary-type"] === "Single" ? -14 : 0) - (g["secondary-types"]?.length ? 8 : 0);
  return [...groups].sort((a, b) => weight(b) - weight(a));
}
export async function search(text: string, token: string | null, signal?: AbortSignal): Promise<Found[]> {
  if (isBarcode(text)) return byBarcode(text, token, signal);
  const r = await mb(`release-group?query=${encodeURIComponent(text.trim())}&dismax=true&limit=100`, signal);
  const hits = rankGroups((r["release-groups"] ?? []) as Json[]), asked = normalize(text.trim());
  // Un nom d'artiste seul : sa discographie passe devant les albums qui portent ce nom.
  if (hits.some((g) => credit(g).some((a) => normalize(a) === asked))) {
    const own = await mb(`release-group?query=${encodeURIComponent(`artistname:"${asked.replace(/["\\]/g, " ")}" AND primarytype:album`)}&limit=100`, signal).catch(() => null);
    const albums = rankGroups(((own?.["release-groups"] ?? []) as Json[]).filter((g) => credit(g).some((a) => normalize(a) === asked)));
    const ids = new Set(albums.map((g) => g.id));
    return [...albums.slice(0, 30), ...hits.filter((g) => !ids.has(g.id)).slice(0, 10)].map(groupOf);
  }
  return hits.slice(0, 20).map(groupOf);
}
/** Le code-barres désigne un pressage précis : la fiche du disque est remplie en même temps que l'album. */
export async function byBarcode(code: string, token: string | null, signal?: AbortSignal): Promise<Found[]> {
  const r = await mb(`release?query=${encodeURIComponent(variants(code).map((c) => `barcode:${c}`).join(" OR "))}&limit=10`, signal);
  const seen = new Set<string>(), out: Found[] = [];
  for (const x of (r.releases ?? []) as Json[]) {
    const g = x["release-group"];
    if (!g?.id || seen.has(g.id)) continue;
    seen.add(g.id);
    out.push({ ...groupOf({ ...g, title: g.title ?? x.title, "artist-credit": x["artist-credit"] }), year: yearOf(g["first-release-date"]) ?? yearOf(x.date), edition: { ...editionOf(x), barcode: cleanBarcode(code) } });
  }
  if (out.length || !token) return out;
  const d = await discogs(`database/search?type=release&per_page=10&barcode=${cleanBarcode(code)}`, token, signal);
  const hits = ((d.results ?? []) as Json[]).map(discogsHit);
  // Plusieurs pressages d'un même album peuvent partager un code : le choix fin se fait dans la fiche du disque.
  return hits.filter((h, i) => hits.findIndex((o) => o.title === h.title && o.artists[0] === h.artists[0]) === i);
}

/** Retrouve l'œuvre à partir d'un nom : pour les fiches importées. */
export async function identify(a: Pick<Album, "title" | "artists">, signal?: AbortSignal): Promise<Found | null> {
  const esc = (s: string) => s.replace(/["\\]/g, " "), title = a.title.replace(/\s*[([][^)\]]*(remaster|edition|deluxe|reissue|version|anniversary)[^)\]]*[)\]]/gi, "");
  const r = await mb(`release-group?query=${encodeURIComponent(`releasegroup:"${esc(title)}"${a.artists[0] ? ` AND artist:"${esc(a.artists[0])}"` : ""}`)}&limit=15`, signal);
  const g = rankGroups(((r["release-groups"] ?? []) as Json[]).filter((x) => Number(x.score ?? 0) >= 80))[0];
  return g ? groupOf(g) : null;
}

// ───────────── Fiche complète et pressages ─────────────

/** Un album très réédité dépasse cent pressages : trois pages au plus. */
async function releases(mbid: string, signal?: AbortSignal): Promise<Json[]> {
  const out: Json[] = [];
  for (let total = 1; out.length < Math.min(total, 300);) {
    const r = await mb(`release?release-group=${mbid}&inc=media+labels&limit=100${out.length ? `&offset=${out.length}` : ""}`, signal), page = (r.releases ?? []) as Json[];
    if (!page.length) break;
    out.push(...page); total = r["release-count"] ?? 0;
  }
  return out;
}
/** L'édition de référence : officielle, au nombre de titres le plus courant (ni extrait promotionnel, ni coffret), et la plus ancienne. */
export function reference(all: Json[]): Json | null {
  const official = all.filter((r) => r.status === "Official"), pool = (official.length ? official : all).filter((r) => (r.media ?? []).some((m: Json) => m["track-count"] > 0));
  const size = (r: Json) => (r.media as Json[]).reduce((n, m) => n + (m["track-count"] ?? 0), 0);
  const sizes = new Map<number, number>();
  for (const r of pool) sizes.set(size(r), (sizes.get(size(r)) ?? 0) + 1);
  const usual = [...sizes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  return pool.filter((r) => size(r) === usual).sort((a, b) => (a.date || "9999").slice(0, 4).localeCompare((b.date || "9999").slice(0, 4)))[0] ?? null;
}
export const tracksOf = (release: Json): Track[] => ((release.media ?? []) as Json[]).flatMap((m, i) => ((m.tracks ?? []) as Json[]).map((t) => ({ title: String(t.title), seconds: t.length ? Math.round(t.length / 1000) : null, disc: Number(m.position ?? i + 1) }))).slice(0, 400);

export async function details(mbid: string, signal?: AbortSignal): Promise<Partial<Album>> {
  const [g, all] = await Promise.all([mb(`release-group/${mbid}?inc=artist-credits+genres`, signal), releases(mbid, signal)]), ref = reference(all);
  const full = ref ? await mb(`release/${ref.id}?inc=recordings`, signal) : null, f = groupOf(g);
  return { mbid: f.mbid, title: f.title, artists: f.artists, year: f.year, kind: f.kind, cover: f.cover, genres: f.genres, label: ref ? editionOf(ref).label ?? null : null, tracks: full ? tracksOf(full) : [] };
}
/** Pressages connus, vinyles d'abord, du plus ancien au plus récent. */
export async function editions(a: Pick<Album, "mbid" | "title" | "artists">, token: string | null, signal?: AbortSignal): Promise<Edition[]> {
  const jobs: Promise<Edition[]>[] = [];
  if (a.mbid) jobs.push(releases(a.mbid, signal).then((r) => r.map(editionOf)));
  if (token) jobs.push(discogs(`database/search?${new URLSearchParams({ type: "release", format: "Vinyl", per_page: "60", release_title: a.title, ...(a.artists[0] ? { artist: a.artists[0] } : {}) })}`, token, signal).then((r) => ((r.results ?? []) as Json[]).map((x) => discogsHit(x).edition!)));
  const done = await Promise.allSettled(jobs), ok = done.flatMap((d) => (d.status === "fulfilled" ? d.value : []));
  const failed = done.find((d) => d.status === "rejected");
  if (!ok.length && failed) throw (failed as PromiseRejectedResult).reason;
  return ok.sort((x, y) => Number(y.vinyl) - Number(x.vinyl) || (x.year ?? 9999) - (y.year ?? 9999));
}

// ───────────── Discogs ─────────────

export interface Market { lowest: number | null; forSale: number; url: string }
/** Prix du moment, lu à chaque ouverture et jamais enregistré. */
export async function market(id: number, token: string | null, signal?: AbortSignal): Promise<Market> {
  const r = await discogs(`releases/${id}?curr_abbr=EUR`, token, signal);
  return { lowest: r.lowest_price ?? null, forSale: r.num_for_sale ?? 0, url: `https://www.discogs.com/release/${id}` };
}
export interface DiscogsItem { discogsId: number; title: string; artists: string[]; year: number | null; genres: string[]; label: string | null; catno: string | null; format: RecordFormat; discs: number; edition: string | null; wanted: boolean; rating: number | null; addedAt: string | null; media: string | null; sleeve: string | null; notes: string | null }
function itemOf(x: Json, wanted: boolean): DiscogsItem {
  const b = x.basic_information ?? {}, f = discogsFormat(b.formats ?? []), note = (n: number) => (Array.isArray(x.notes) ? (x.notes as Json[]).find((y) => y.field_id === n)?.value ?? null : null);
  return { discogsId: b.id ?? x.id, title: b.title ?? "", artists: ((b.artists ?? []) as Json[]).map((a) => unsuffixed(a.name)), year: b.year || null, genres: [...(b.styles ?? []), ...(b.genres ?? [])].slice(0, 4), label: b.labels?.[0]?.name ? unsuffixed(b.labels[0].name) : null,
    catno: b.labels?.[0]?.catno && b.labels[0].catno !== "none" ? b.labels[0].catno : null, format: f.format, discs: f.discs, edition: f.edition, wanted, rating: x.rating || null, addedAt: x.date_added?.slice(0, 10) ?? null, media: note(1), sleeve: note(2), notes: wanted ? (typeof x.notes === "string" ? x.notes || null : null) : note(3) };
}
/** Collection et liste de recherche d'un profil Discogs. L'API refuse toute lecture sans jeton, même d'un profil public (constaté le 25/12/2026). */
export async function discogsProfile(user: string, token: string | null, step: (n: number) => void, signal?: AbortSignal): Promise<DiscogsItem[]> {
  const name = encodeURIComponent(user.trim()), out: DiscogsItem[] = [];
  for (const [path, list, wanted] of [[`users/${name}/collection/folders/0/releases`, "releases", false], [`users/${name}/wants`, "wants", true]] as const)
    for (let page = 1, pages = 1; page <= pages; page++) {
      let r: Json;
      // Une liste de recherche peut être privée alors que la collection est publique.
      try { r = await discogs(`${path}?per_page=100&page=${page}`, token, signal); } catch (e) { if (wanted && e instanceof CatalogError && [401, 403, 404].includes(e.status)) break; throw e; }
      pages = Math.min(100, r.pagination?.pages ?? 1);
      out.push(...((r[list] ?? []) as Json[]).map((x) => itemOf(x, wanted)));
      step(out.length);
    }
  return out;
}
