/**
 * Échanges avec Letterboxd et Bingers.
 * Entrée : tout est ramené à `Incoming`, comparé à la collection, montré, puis appliqué. Rien n'est écrasé ni supprimé.
 * Sortie : seulement ce que le service ne connaît pas encore (`known`).
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Kind, ScreenList, Service, Title, Viewing, WatchStatus } from "../../../src/domain/screen";
import { local } from "../../../src/data/db";
import { change } from "../../../src/data/actions";
import { equal } from "../../../src/data/merge";
import { normalize, uid } from "../../../src/domain/text";
import { parseSeen, seenEntry, seenMap, statusFromSeen, type Cinema } from "../domain/logic";
import { bulkAdd, letterboxdId, titleDefaults, viewingDefaults } from "./actions";

export interface InViewing { date: string | null; rating: number | null; rewatch: boolean; review: string | null; tags: string[] }
export interface InTitle {
  kind: Kind; title: string; year: number | null;
  tmdbId?: number; imdbId?: string; tvdbId?: number;
  status: WatchStatus | null; rating: number | null; favorite: boolean; seen: string[]; viewings: InViewing[];
}
export interface Incoming { service: Service; titles: InTitle[]; lists: { name: string; description: string | null; items: InTitle[] }[]; notes: string[] }

// ───────────── CSV ─────────────

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
type Row = Record<string, string>;
const headerKey = (h: string) => normalize(h).replace(/[^a-z0-9]/g, "");
function table(rows: string[][]): Row[] {
  const head = (rows[0] ?? []).map(headerKey);
  return rows.slice(1).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}
const cellOf = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(cellOf).join(",")).join("\r\n") + "\r\n";

const day = (s?: string): string | null => { const m = s?.match(/^\d{4}-\d{2}-\d{2}/); return m ? m[0] : null; };
const int = (s?: string) => { const n = Number(s); return s && Number.isInteger(n) && n > 0 ? n : undefined; };
/** Demi-étoiles sur 5 ; les notes sur 10 sont divisées par deux quand l'échelle est connue. */
const stars = (s?: string, outOf10 = false): number | null => { const n = Number(s?.replace(",", ".")); if (!s || !(n > 0)) return null; const r = Math.round((outOf10 ? n / 2 : n) * 2) / 2; return r >= 0.5 && r <= 5 ? r : null; };
const list = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
const yes = (s?: string) => /^(yes|true|1|oui)$/i.test(s ?? "");

class Collector {
  private map = new Map<string, InTitle>();
  at(t: Pick<InTitle, "kind" | "title" | "year"> & Partial<InTitle>): InTitle {
    const ids = [t.tmdbId && `tmdb${t.tmdbId}`, t.imdbId, t.tvdbId && `tvdb${t.tvdbId}`].filter(Boolean).map((x) => `${t.kind}|${x}`);
    const name = `${t.kind}|${normalize(t.title)}|${t.year ?? ""}`, keys = ids.length ? ids : [name];
    let found = keys.map((k) => this.map.get(k)).find(Boolean);
    if (!found) found = { status: null, rating: null, favorite: false, seen: [], viewings: [], ...t };
    for (const k of [...keys, name]) if (!this.map.has(k)) this.map.set(k, found);
    if (!found.title) found.title = t.title;
    found.year ??= t.year; found.tmdbId ??= t.tmdbId; found.imdbId ??= t.imdbId; found.tvdbId ??= t.tvdbId;
    return found;
  }
  all() { return [...new Set(this.map.values())].filter((t) => t.title); }
}

export function open(bytes: Uint8Array, name: string): Map<string, string> {
  if (/\.csv$/i.test(name)) return new Map([[name.toLowerCase(), strFromU8(bytes)]]);
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { throw new Error("Ce fichier n’est pas une archive lisible. Choisissez le .zip reçu du service, sans l’ouvrir."); }
  return new Map(Object.entries(files).filter(([n]) => /\.csv$/i.test(n) && !n.includes("__MACOSX")).map(([n, b]) => [n.toLowerCase(), strFromU8(b)]));
}
export function read(bytes: Uint8Array, name: string): Incoming {
  const files = open(bytes, name), has = (r: RegExp) => [...files.keys()].some((n) => r.test(n));
  if (has(/(^|\/)(watches|library)\.csv$/)) return readBingers(files);
  if (has(/(^|\/)(diary|watched|watchlist|ratings|reviews)[^/]*\.csv$/)) return readLetterboxd(files);
  throw new Error("Ce fichier ne ressemble ni à un export Letterboxd ni à un export Bingers.");
}

// ───────────── Letterboxd ─────────────

export function readLetterboxd(files: Map<string, string>): Incoming {
  const c = new Collector(), notes: string[] = [];
  // Seuls les fichiers de premier niveau comptent : « deleted/ » et « orphaned/ » contiennent ce que vous avez retiré.
  const rows = (n: string) => { const k = [...files.keys()].find((f) => new RegExp(`(^|/)${n}[^/]*\\.csv$`).test(f) && !/(^|\/)(deleted|orphaned|lists|likes)\//.test(f)); return k ? table(parseCsv(files.get(k)!)) : []; };
  const film = (r: Row) => c.at({ kind: "film", title: r.name ?? r.title ?? "", year: int(r.year) ?? null });
  for (const r of rows("watched")) film(r).status = "watched";
  for (const r of rows("ratings")) { const t = film(r); t.status = "watched"; t.rating = stars(r.rating); }
  const diary = new Map<string, InViewing>(), keyOf = (r: Row) => `${normalize(r.name ?? "")}|${r.year}|${day(r.watcheddate) ?? ""}`;
  for (const r of rows("diary")) {
    const t = film(r), v: InViewing = { date: day(r.watcheddate) ?? day(r.date), rating: stars(r.rating), rewatch: yes(r.rewatch), review: null, tags: list(r.tags) };
    t.status = "watched"; t.viewings.push(v); diary.set(keyOf(r), v);
  }
  for (const r of rows("reviews")) {
    const text = r.review ? htmlToText(r.review) : null, known = diary.get(keyOf(r));
    if (known) { known.review = text; continue; }
    const t = film(r); t.status = "watched";
    t.viewings.push({ date: day(r.watcheddate), rating: stars(r.rating), rewatch: yes(r.rewatch), review: text, tags: list(r.tags) });
  }
  for (const r of rows("watchlist")) { const t = film(r); t.status ??= "watchlist"; }
  for (const [n, text] of files) if (/(^|\/)likes\/films[^/]*\.csv$/.test(n)) for (const r of table(parseCsv(text))) film(r).favorite = true;
  const lists: Incoming["lists"] = [];
  for (const [n, text] of files) {
    if (!/(^|\/)lists\/[^/]+\.csv$/.test(n) || /(^|\/)(deleted|orphaned)\//.test(n)) continue;
    // En-tête de la liste, ligne vide, puis les films.
    const all = parseCsv(text), start = all.findIndex((r) => headerKey(r[0] ?? "") === "position");
    const info = table(all.slice(all.findIndex((r) => r.some((x) => headerKey(x) === "name")), start < 0 ? undefined : start))[0];
    if (start < 0 || !info?.name) continue;
    lists.push({ name: info.name, description: info.description || null, items: table(all.slice(start)).map(film) });
  }
  return { service: "letterboxd", titles: c.all(), lists, notes };
}
const htmlToText = (s: string) => s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>\s*<p>/gi, "\n\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").trim() || null;

/** Journal préparé par `scripts/letterboxd.mjs` à partir du flux RSS public. */
export interface Feed { user: string; entries: { title: string; year: number | null; tmdbId: number | null; date: string | null; rating: number | null; rewatch: boolean; liked: boolean; review: string | null }[] }
export function readFeed(f: Feed): Incoming {
  const c = new Collector();
  for (const e of f.entries) {
    const t = c.at({ kind: "film", title: e.title, year: e.year, ...(e.tmdbId ? { tmdbId: e.tmdbId } : {}) });
    t.status = "watched"; t.favorite ||= e.liked; t.rating ??= e.rating;
    t.viewings.push({ date: e.date, rating: e.rating, rewatch: e.rewatch, review: e.review ? htmlToText(e.review) : null, tags: [] });
  }
  return { service: "letterboxd", titles: c.all(), lists: [], notes: [] };
}

// ───────────── Bingers ─────────────

/**
 * Bingers ne publie pas la liste des colonnes de son export : elles sont reconnues à leur nom.
 * Un fichier dont aucune colonne de titre n'est reconnue est signalé, jamais ignoré en silence.
 */
export function readBingers(files: Map<string, string>): Incoming {
  const c = new Collector(), notes: string[] = [], lists = new Map<string, InTitle[]>();
  const pick = (r: Row, ...tests: RegExp[]) => { for (const t of tests) for (const [k, v] of Object.entries(r)) if (v && t.test(k)) return v; return undefined; };
  const titleOf = (r: Row): InTitle | null => {
    const type = pick(r, /^(type|kind|mediatype|media|entitytype|titletype)$/) ?? "", s = pick(r, /^(season|seasonnumber|sno)$/), tag = (v?: string) => v?.replace(/^\D+/, "");
    const kind: Kind = /movie|film/i.test(type) ? "film" : /show|serie|episode|tv/i.test(type) || s !== undefined || pick(r, /^(show|series)/) ? "series" : "film";
    const title = pick(r, /^(show|series|movie|film)(title|name)?$/, /^(title|name|titlename)$/) ?? "";
    const ids = { tmdbId: int(tag(pick(r, /^(show|series|movie|title)?tmdb(show|series|movie|title)?(id)?$/))), tvdbId: int(tag(pick(r, /^(show|series|movie|title)?(the)?tvdb(show|series|movie|title)?(id)?$/))), imdbId: pick(r, /^(show|series|movie|title)?imdb(show|series|movie|title)?(id)?$/) };
    if (!title && !ids.tmdbId && !ids.tvdbId && !ids.imdbId) return null;
    return c.at({ kind, title, year: int((pick(r, /^(year|releaseyear|firstairyear)$/) ?? "").slice(0, 4)) ?? null, ...Object.fromEntries(Object.entries(ids).filter(([, v]) => v)) });
  };
  const each = (name: string, run: (t: InTitle, r: Row) => void) => {
    const k = [...files.keys()].find((f) => new RegExp(`(^|/)${name}\\.csv$`).test(f));
    if (!k) return;
    const rows = table(parseCsv(files.get(k)!));
    let lost = 0;
    for (const r of rows) { const t = titleOf(r); if (t) run(t, r); else lost++; }
    if (lost) notes.push(`${name}.csv : ${lost} ligne(s) sans titre reconnaissable. Colonnes trouvées : ${Object.keys(rows[0]!).join(", ")}.`);
  };
  each("library", (t, r) => {
    const s = pick(r, /^(status|state|liststatus|mystatus)$/) ?? "", on = (re: RegExp) => { const v = pick(r, re); return v !== undefined && !/^(0|false|no|non)$/i.test(v); };
    if (/later|watchlist|plan/i.test(s) || on(/later|watchlist/)) t.status = "watchlist";
    else if (/stop|drop|abandon/i.test(s) || on(/^(is)?(stopped|dropped)(at)?$/)) t.status = "abandoned";
    else if (/pause|hold/i.test(s)) t.status = "paused";
    else if (/watched|complete|finished/i.test(s)) t.status = "watched";
    else t.status ??= "watchlist";
    if (/fav/i.test(s) || on(/^(is)?favou?rited?(at)?$/)) t.favorite = true;
  });
  each("watches", (t, r) => {
    const date = day(pick(r, /^(first|initial)(watched|play|played|seen)?(at|on|date)?$/, /^(watched|seen|played|last)(watched|play|played|seen)?(at|on|date)?$/, /^date$/));
    if (t.kind === "film") {
      t.status = "watched";
      if (!t.viewings.some((v) => v.date === date)) t.viewings.push({ date, rating: null, rewatch: false, review: null, tags: [] });
      return;
    }
    const s = Number(pick(r, /^(season|seasonnumber|sno)$/) ?? NaN), e = int(pick(r, /^(episode|episodenumber|number|epno)$/));
    if (Number.isInteger(s) && e) t.seen.push(seenEntry(s, e, date));
    if (t.status !== "abandoned" && t.status !== "paused") t.status = "watching";
  });
  let episodes = 0;
  each("ratings", (t, r) => {
    const raw = pick(r, /^(rating|stars|score|note|value)$/);
    if (!raw) return;
    if (t.kind === "series") { episodes++; return; }
    t.rating = stars(raw, Number(raw) > 5);
    if (t.viewings[0]) t.viewings[0].rating = t.rating;
  });
  if (episodes) notes.push(`${episodes} note(s) d’épisodes : elles restent dans Bingers, le site note les séries en entier.`);
  each("lists", (t, r) => { const n = pick(r, /^list(name|title)?$/); if (n) lists.set(n, [...(lists.get(n) ?? []), t]); });
  return { service: "bingers", titles: c.all(), lists: [...lists].map(([name, items]) => ({ name, description: null, items: [...new Set(items)] })), notes };
}

// ───────────── Comparer, puis appliquer ─────────────

export interface Plan {
  add: { id: string; from: InTitle }[];
  update: { t: Title; from: InTitle; patch: Partial<Title> }[];
  viewings: { id: string; titleId: string; from: InViewing; restore: boolean }[];
  /** Visionnages déjà présents : complétés, et marqués comme connus du service. */
  known: { v: Viewing; patch: Partial<Viewing> }[];
  lists: { existing: ScreenList | null; name: string; description: string | null; titleIds: string[] }[];
  episodes: number;
}
const RANK: Record<WatchStatus, number> = { watchlist: 0, watching: 1, paused: 2, abandoned: 2, watched: 3 };
const mark = (known: Service[], s: Service): Service[] => (known.includes(s) ? known : [...known, s]);

/** `quiet` : lecture automatique du flux. Ce qui a été supprimé ou mis à la corbeille ici n'est pas ramené. */
export async function plan(inc: Incoming, quiet = false): Promise<Plan> {
  const db = local(), all = await db.entity("screenTitles").toArray(), titles = all.filter((t) => !t.deleted), taken = new Set(all.map((t) => t.id)), viewings = await db.entity("viewings").toArray(), lists = (await db.entity("screenLists").toArray()).filter((l) => !l.deleted);
  const byKey = new Map<string, Title[]>(), index = (k: string, t: Title) => byKey.set(k, [...(byKey.get(k) ?? []), t]);
  for (const t of titles) { if (t.tmdbId) index(`${t.kind}|tmdb${t.tmdbId}`, t); if (t.imdbId) index(`imdb${t.imdbId}`, t); if (t.tvdbId) index(`tvdb${t.tvdbId}`, t); for (const n of new Set([t.title, t.originalTitle ?? t.title])) index(`${t.kind}|${normalize(n)}`, t); }
  const match = (x: InTitle) => (x.tmdbId && byKey.get(`${x.kind}|tmdb${x.tmdbId}`)?.[0]) || (x.imdbId && byKey.get(`imdb${x.imdbId}`)?.[0]) || (x.tvdbId && byKey.get(`tvdb${x.tvdbId}`)?.[0])
    || byKey.get(`${x.kind}|${normalize(x.title)}`)?.find((t) => (!x.year || !t.year || Math.abs(t.year - x.year) <= 1) && !(x.tmdbId && t.tmdbId)) || null;
  const mine = new Map<string, Viewing[]>(), tomb = new Map(viewings.map((v) => [v.id, v]));
  for (const v of viewings) if (!v.deleted) mine.set(v.titleId, [...(mine.get(v.titleId) ?? []), v]);
  const out: Plan = { add: [], update: [], viewings: [], known: [], lists: [], episodes: 0 }, ids = new Map<InTitle, string>();

  for (const x of inc.titles) {
    const t = match(x), fresh = x.viewings.filter((v) => !(quiet && tomb.get(letterboxdId(x.title, x.year, v.date))?.deleted));
    if (!t) {
      if (quiet && x.viewings.length && !fresh.length) continue;
      // Deux appareils qui lisent le même flux au même moment créent la même fiche, pas deux.
      const same = letterboxdId(x.title, x.year, "fiche"), id = quiet && !taken.has(same) ? same : uid(); ids.set(x, id);
      out.add.push({ id, from: x }); out.episodes += seenMap(x.seen).size;
      for (const v of fresh) out.viewings.push({ id: vid(x, v), titleId: id, from: v, restore: false });
      continue;
    }
    if (quiet && t.trashedAt) continue;
    ids.set(x, t.id);
    const patch: Partial<Title> = {}, have = seenMap(t.seen);
    const extra = [...seenMap(x.seen)].filter(([k]) => !have.has(k)).map(([k, d]) => { const p = parseSeen(k); return seenEntry(p.s, p.e, d); });
    if (extra.length) { patch.seen = [...t.seen, ...extra]; out.episodes += extra.length; if (t.status !== "abandoned" && t.status !== "paused") patch.status = statusFromSeen({ ...t, seen: patch.seen }); }
    else if (x.status && RANK[x.status] > RANK[t.status]) patch.status = x.status;
    if (x.rating !== null && t.rating === null) patch.rating = x.rating;
    if (x.favorite && !t.favorite) patch.favorite = true;
    for (const k of ["tmdbId", "imdbId", "tvdbId"] as const) if (x[k] && !t[k]) (patch as Record<string, unknown>)[k] = x[k];
    if (t.trashedAt) patch.trashedAt = null;
    // Connu du service seulement si, une fois fusionnée, la fiche ne contient rien de plus que lui.
    const after = { ...t, ...patch }, same = after.status === (x.status ?? after.status) && (x.rating === after.rating || (t.kind === "series" && inc.service === "bingers") || after.rating === null) && seenMap(after.seen).size === seenMap(x.seen).size;
    const shared = "status" in patch || "seen" in patch || "rating" in patch || "favorite" in patch;
    const known = same ? mark(shared ? [] : t.known, inc.service) : shared ? [] : t.known;
    if (JSON.stringify(known) !== JSON.stringify(t.known)) patch.known = known;
    if (Object.keys(patch).length) out.update.push({ t, from: x, patch });
    for (const v of fresh) {
      const twin = (mine.get(t.id) ?? []).find((m) => m.date === v.date && m.season === null);
      if (!twin) {
        const id = vid(x, v), old = tomb.get(id);
        out.viewings.push({ id: old && !old.deleted ? uid() : id, titleId: t.id, from: v, restore: !!old?.deleted });
        continue;
      }
      const p: Partial<Viewing> = {};
      if (twin.rating === null && v.rating !== null) p.rating = v.rating;
      if (!twin.review && v.review) p.review = v.review;
      const equal = (p.rating ?? twin.rating) === v.rating && (inc.service === "bingers" || (p.review ?? twin.review ?? null) === v.review);
      if (equal && !twin.known.includes(inc.service)) p.known = mark(twin.known, inc.service);
      if (Object.keys(p).length) out.known.push({ v: twin, patch: p });
    }
  }
  for (const l of inc.lists) {
    const titleIds = [...new Set(l.items.map((x) => ids.get(x)).filter((x): x is string => !!x))], existing = lists.find((m) => normalize(m.name) === normalize(l.name)) ?? null;
    if (!existing || titleIds.some((id) => !existing.titleIds.includes(id))) out.lists.push({ existing, name: l.name, description: l.description, titleIds });
  }
  return out;
  function vid(x: InTitle, v: InViewing) { return inc.service === "letterboxd" ? letterboxdId(x.title, x.year, v.date) : uid(); }
}

export async function apply(p: Plan, service: Service): Promise<string[]> {
  await bulkAdd("screenTitles", p.add.map(({ id, from: { viewings: _v, status, ...x } }) => {
    const base = titleDefaults({ ...x, title: x.title.slice(0, 500), tmdbId: x.tmdbId ?? null, imdbId: x.imdbId ?? null, tvdbId: x.tvdbId ?? null, status: status ?? "watchlist", known: [service] });
    return { ...base, id };
  }));
  for (const { t, patch } of p.update) await change("screenTitles", t.id, patch);
  const make = (v: Plan["viewings"][number]) => viewingDefaults({ titleId: v.titleId, ...v.from, known: [service] });
  // Deux entrées le même jour pour un même film partagent leur identifiant : une seule est gardée.
  const once = [...new Map(p.viewings.map((v) => [v.id, v])).values()];
  await bulkAdd("viewings", once.filter((v) => !v.restore).map((v) => ({ ...make(v), id: v.id })));
  for (const v of once.filter((x) => x.restore)) await change("viewings", v.id, { ...make(v), deleted: false }, undefined, true);
  for (const { v, patch } of p.known) await change("viewings", v.id, patch);
  await bulkAdd("screenLists", p.lists.filter((l) => !l.existing).map((l) => ({ id: uid(), name: l.name.slice(0, 200), description: l.description, titleIds: l.titleIds, watchlist: false, visibility: "normal" as const })));
  for (const l of p.lists) if (l.existing) await change("screenLists", l.existing.id, { titleIds: [...new Set([...l.existing.titleIds, ...l.titleIds])] });
  return p.add.map((x) => x.id);
}

// ───────────── Vers Letterboxd ─────────────

const HEAD = ["tmdbID", "imdbID", "Title", "Year", "Directors", "Rating", "WatchedDate", "Rewatch", "Tags", "Review"];
const CSV_LIMIT = 950_000;
export interface Outgoing { files: { name: string; text: string }[]; titles: Title[]; viewings: Viewing[]; count: number }

export function toLetterboxd(c: Cinema): Outgoing {
  const films = new Map(c.titles.filter((t) => t.kind === "film").map((t) => [t.id, t])), logged = new Set(c.viewings.map((v) => v.titleId));
  const viewings = c.viewings.filter((v) => films.has(v.titleId) && !v.known.includes("letterboxd"));
  const fresh = [...films.values()].filter((t) => !t.known.includes("letterboxd"));
  // Un film vu sans visionnage daté : la ligne sans date le marque comme vu, avec sa note.
  const bare = fresh.filter((t) => t.status === "watched" && !logged.has(t.id)), wish = fresh.filter((t) => t.status === "watchlist");
  const ids = (t: Title) => [t.tmdbId, t.imdbId, t.title, t.year, t.people.join(", ")];
  const rows = [
    ...[...viewings].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")).map((v) => [...ids(films.get(v.titleId)!), v.rating, v.date, v.date && v.rewatch ? "true" : "", v.date ? v.tags.join(", ") : "", v.review]),
    ...bare.map((t) => [...ids(t), t.rating, "", "", "", ""]),
  ];
  // Letterboxd refuse les fichiers de plus de 1 Mo : au-delà, l'en-tête est répété dans un fichier suivant.
  const size = (r: unknown[][]) => strToU8(toCsv(HEAD, r)).length;
  const parts: unknown[][][] = [[]];
  let total = 0;
  for (const r of rows) { const n = size([r]); if (total + n > CSV_LIMIT) { parts.push([]); total = 0; } parts.at(-1)!.push(r); total += n; }
  const files = parts.filter((p) => p.length).map((p, i) => ({ name: `letterboxd-films-vus${i ? `-${i + 1}` : ""}.csv`, text: toCsv(HEAD, p) }));
  if (wish.length) files.push({ name: "letterboxd-watchlist.csv", text: toCsv(HEAD.slice(0, 5), wish.map(ids)) });
  // Un film déjà connu dont seul le visionnage part garde sa marque : la fiche est marquée avec lui.
  const sent = fresh.filter((t) => t.status === "watchlist" || t.status === "watched");
  return { files, titles: sent, viewings, count: rows.length + wish.length };
}

// ───────────── Vers Bingers ─────────────

const instant = (d: string | null) => (d ? `${d}T20:00:00.000Z` : null);
/** Archive au format d'export de Trakt, que Bingers sait importer. */
export function toBingers(c: Cinema): Outgoing & { zip: Uint8Array } {
  const byTitle = new Map<string, Viewing[]>();
  for (const v of c.viewings) byTitle.set(v.titleId, [...(byTitle.get(v.titleId) ?? []), v]);
  const waiting = c.viewings.filter((v) => !v.known.includes("bingers")), late = new Set(waiting.map((v) => v.titleId));
  const titles = c.titles.filter((t) => !t.known.includes("bingers") || (t.kind === "film" && late.has(t.id)));
  const media = (t: Title) => ({ title: t.title, year: t.year, ids: { tmdb: t.tmdbId, imdb: t.imdbId, tvdb: t.tvdbId } }), latest = (ds: (string | null)[]) => instant(ds.filter((d): d is string => !!d).sort().at(-1) ?? null);
  const films = titles.filter((t) => t.kind === "film" && t.status === "watched"), series = titles.filter((t) => t.kind === "series" && t.seen.length), wish = titles.filter((t) => t.status === "watchlist" && !t.seen.length);
  // L'historique sert aussi de signature : Bingers reconnaît une archive Trakt à la présence de « watched-history ».
  const history = [
    ...films.flatMap((t) => { const vs = byTitle.get(t.id) ?? []; return (vs.length ? vs.map((v) => v.date) : [null]).map((d) => ({ watched_at: instant(d), type: "movie", movie: media(t) })); }),
    ...series.flatMap((t) => [...seenMap(t.seen)].map(([k, d]) => { const p = parseSeen(k); return { watched_at: instant(d), type: "episode", episode: { season: p.s, number: p.e, title: null, ids: {} }, show: media(t) }; })),
  ].map((x, i) => ({ id: i + 1, action: "watch", ...x }));
  const json = {
    "watched-history-1.json": history,
    "watched-movies.json": films.map((t) => { const vs = byTitle.get(t.id) ?? [], at = latest(vs.map((v) => v.date)); return { plays: Math.max(1, vs.length), last_watched_at: at, last_updated_at: at, movie: media(t) }; }),
    "watched-shows.json": series.map((t) => {
      const seasons = new Map<number, { number: number; plays: number; last_watched_at: string | null }[]>(), seen = seenMap(t.seen);
      for (const [k, d] of seen) { const p = parseSeen(k); seasons.set(p.s, [...(seasons.get(p.s) ?? []), { number: p.e, plays: 1, last_watched_at: instant(d) }]); }
      return { plays: seen.size, last_watched_at: latest([...seen.values()]), show: media(t), seasons: [...seasons].sort((a, b) => a[0] - b[0]).map(([number, episodes]) => ({ number, episodes: episodes.sort((a, b) => a.number - b.number) })) };
    }),
    "ratings-movies.json": films.filter((t) => t.rating !== null).map((t) => ({ rated_at: latest((byTitle.get(t.id) ?? []).map((v) => v.date)), rating: t.rating! * 2, type: "movie", movie: media(t) })),
    "lists-watchlist.json": wish.map((t, i) => ({ rank: i + 1, listed_at: new Date(t.createdAt).toISOString(), notes: null, type: t.kind === "film" ? "movie" : "show", [t.kind === "film" ? "movie" : "show"]: media(t) })),
  };
  const files = Object.entries(json).filter(([name, rows]) => rows.length || name.startsWith("watched-history")).map(([name, rows]) => ({ name, text: JSON.stringify(rows, null, 1) }));
  const sent = [...new Set([...films, ...series, ...wish])], ids = new Set(films.map((t) => t.id));
  return { files, titles: sent, viewings: waiting.filter((v) => ids.has(v.titleId)), count: sent.length, zip: zipSync(Object.fromEntries(files.map((f) => [f.name, strToU8(f.text)]))) };
}

const CONTENT = ["status", "rating", "seen", "date", "review", "rewatch", "tags"];
const sameContent = (a: object, b: object) => CONTENT.every((k) => equal((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
/** À appeler quand l'import est fait chez le service. Une modification faite entre-temps ici reste à envoyer. */
export async function markSent(o: Outgoing, service: Service) {
  const db = local();
  const run = async <T extends Title | Viewing>(coll: "screenTitles" | "viewings", rows: T[]) => {
    for (const r of rows) {
      const now = await db.entity(coll).get(r.id);
      if (!now || now.deleted || now.known.includes(service) || !sameContent(now, r)) continue;
      await change(coll, r.id, { known: mark(now.known, service) });
    }
  };
  await run("viewings", o.viewings);
  await run("screenTitles", o.titles);
}
