/**
 * Catalogues bibliographiques. Pour en ajouter ou en remplacer un : écrire un `Provider` et l'inscrire dans PROVIDERS.
 * Les catalogues sont interrogés en parallèle ; la panne de l'un n'empêche pas l'autre de répondre.
 */
import type { BookFormat } from "../domain/types";
import { FORMAT_PRESETS } from "../domain/dimensions";
import { extractIsbn, toIsbn13 } from "../domain/isbn";
import { normalize } from "../domain/text";

export interface CoverChoice { url: string; source: string }

export interface Candidate {
  title: string;
  subtitle?: string;
  authors: string[];
  publisher?: string;
  publishedDate?: string;
  pageCount?: number;
  isbn?: string;
  language?: string;
  description?: string;
  genres: string[];
  series?: string;
  /** Hauteur en millimètres. */
  height?: number;
  cover?: CoverChoice;
  /** Toutes les couvertures connues, la meilleure d'abord. */
  covers?: CoverChoice[];
  /** Autres éditions du même livre. */
  editions?: Candidate[];
  /** Fiche d'origine, pour la description et le lien de courtoisie. */
  workKey?: string;
  sources: string[];
}
export interface Query { text: string; isbn: string | null; apiKey: string | null; /** Les parutions les plus récentes d'abord (Google Books). */ newest?: boolean }
export interface Provider {
  name: string;
  search(q: Query, signal: AbortSignal): Promise<Candidate[]>;
  /** Faux : le fournisseur n'est pas interrogé pour cette recherche. */
  accepts?(q: Query): boolean;
  /** Le fournisseur permet-il la copie de ses images à usage personnel ? */
  copyable: boolean;
}

type Json = Record<string, any>;
async function get(url: string, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(12_000);
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}
export const getJson = async (url: string, signal?: AbortSignal): Promise<Json> => (await get(url, signal)).json();

export const LANG3: Record<string, string> = {
  fre: "fr", fra: "fr", eng: "en", spa: "es", ita: "it", ger: "de", jpn: "ja", por: "pt", rus: "ru", chi: "zh", kor: "ko",
  ara: "ar", dut: "nl", lat: "la", gre: "el", grc: "el", vie: "vi", pol: "pl", swe: "sv", tur: "tr", bre: "br",
};
const pick = (o: Json | undefined, k: string) => (Array.isArray(o?.[k]) ? o[k][0] : undefined);

/** Les notices gardent parfois une ponctuation de bibliothécaire : « Titre = », « [Éditeur] ». */
export const tidy = (s: string | undefined) => s?.replace(/\s*[=:/;,]\s*$/, "").replace(/^\[(.*)\]$/, "$1").trim() || undefined;
/** Sujets anglais les plus courants, traduits ; les doublons et généralités disparaissent. */
const GENRES: [RegExp, string][] = [
  [/^(fiction|novels?|fiction, general|general fiction|roman(s|an)?)$/i, "Roman"], [/^(poetry|french poetry|poésie)$/i, "Poésie"], [/^(drama|plays|théâtre)$/i, "Théâtre"],
  [/^(short stories|nouvelles)$/i, "Nouvelles"], [/^(essays|french essays)$/i, "Essai"], [/^(biography|autobiography)$/i, "Biographie"], [/^(history)$/i, "Histoire"],
  [/^(philosophy)$/i, "Philosophie"], [/^(science fiction)$/i, "Science-fiction"], [/^(fantasy( fiction)?)$/i, "Fantasy"], [/^(detective and mystery stories|mystery)$/i, "Policier"],
  [/^(comic books, strips.*|graphic novels)$/i, "Bande dessinée"], [/^(art)$/i, "Art"],
];
export const genresFrom = (subjects: string[]) => [...new Set(subjects.map((s) => GENRES.find(([r]) => r.test(s.trim()))?.[1]).filter((g) => g !== undefined))].slice(0, 3);

const openLibrary: Provider = {
  name: "Open Library",
  copyable: true,
  async search({ text, isbn }, signal) {
    const fields = "key,title,subtitle,author_name,cover_i,first_publish_year,number_of_pages_median,language,subject,editions,editions.title,editions.subtitle,editions.isbn,editions.publisher,editions.publish_date,editions.language,editions.cover_i,editions.number_of_pages";
    const q = isbn ? `isbn:${isbn}` : text;
    const data = await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=15&lang=fr&fields=${fields}`, signal);
    return (data.docs ?? []).map((w: Json): Candidate => {
      const e: Json = w.editions?.docs?.[0] ?? {};
      const lang = pick(e, "language") ?? (w.language?.length === 1 ? w.language[0] : undefined);
      const cover = e.cover_i ?? w.cover_i;
      return {
        title: tidy(e.title ?? w.title) ?? "Sans titre", subtitle: tidy(e.subtitle ?? w.subtitle), authors: w.author_name ?? [],
        publisher: tidy(pick(e, "publisher")), publishedDate: pick(e, "publish_date") ?? (w.first_publish_year ? String(w.first_publish_year) : undefined),
        pageCount: e.number_of_pages ?? w.number_of_pages_median, isbn: isbn ?? e.isbn?.find((x: string) => x.length === 13),
        language: lang ? LANG3[lang] : undefined,
        genres: genresFrom(w.subject ?? []),
        cover: cover ? { url: `https://covers.openlibrary.org/b/id/${cover}-L.jpg`, source: "Open Library" } : undefined,
        workKey: w.key, sources: ["Open Library"],
      };
    });
  },
};

/** Clé publique du site, limitée à l'API Books et à l'adresse de l'application. Sans clé, Google refuse toute recherche. */
const SITE_KEY: string | null = import.meta.env.VITE_GOOGLE_BOOKS_KEY || null;

export const googleKey = (own: string | null) => own ?? SITE_KEY;

export const googleBooks: Provider = {
  name: "Google Books",
  copyable: false,
  accepts: ({ apiKey }) => Boolean(apiKey ?? SITE_KEY),
  async search({ text, isbn, apiKey, newest }, signal) {
    const ask = (q: string, extra = "") => getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=20&printType=books&country=FR${extra}&key=${encodeURIComponent((apiKey ?? SITE_KEY)!)}`, signal);
    // Google favorise l'anglais : une seconde demande limitée au français fait remonter les éditions françaises.
    const answers = newest ? [await ask(text, "&langRestrict=fr&orderBy=newest")] : isbn ? [await ask(`isbn:${isbn}`)] : await Promise.all([ask(text, "&langRestrict=fr"), ask(text)]);
    return answers.flatMap((d) => d.items ?? []).map(({ volumeInfo: v }: Json): Candidate => {
      const id = v.industryIdentifiers?.find((i: Json) => i.type === "ISBN_13")?.identifier;
      const url = v.imageLinks?.thumbnail?.replace("http:", "https:").replace("&edge=curl", "");
      return {
        title: v.title ?? "Sans titre", subtitle: v.subtitle, authors: v.authors ?? [], publisher: v.publisher, publishedDate: v.publishedDate,
        pageCount: v.pageCount || undefined, isbn: isbn ?? id, language: v.language?.slice(0, 2), description: v.description?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        genres: genresFrom(v.categories ?? []), cover: url ? { url: `${url}&fife=w600`, source: "Google Books" } : undefined, sources: ["Google Books"],
      };
    });
  },
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e] ?? m));
const upperFirst = (s: string | undefined) => s && s[0]!.toUpperCase() + s.slice(1);

/** Notices Dublin Core de la BnF, rédigées selon les usages des bibliothécaires. */
export function parseBnf(xml: string): Candidate[] {
  return [...xml.matchAll(/<oai_dc:dc[\s\S]*?<\/oai_dc:dc>/g)].flatMap(([record]): Candidate[] => {
    const all = (tag: string) => [...record.matchAll(new RegExp(`<dc:${tag}[^>]*>([^<]*)<`, "g"))].map((m) => decode(m[1]!).trim());
    const ids = all("identifier"), notes = all("description"), format = all("format")[0] ?? "";
    if (ids.some((x) => x.startsWith("ISSN"))) return [];
    // « Titre : sous-titre (Nouvelle éd.) Auteur / mentions » : seul le début nous intéresse.
    const heading = (all("title")[0] ?? "").split(" / ")[0]!.replace(/\s*\([^()]*(éd\.|édition|\bed\.)[\s\S]*$/i, "").replace(/\s*\[(\d+)\]/, " $1").replace(/\.\s*(?:tome|vol\.?)?\s*(\d+)(?=$|,|\s:)/i, ", tome $1");
    const [title, ...rest] = heading.split(" : ");
    const subtitle = tidy(rest.join(" : "));
    if (!tidy(title)) return [];
    const people = all("creator").map((c) => ({ name: c.split(/\s*\(|\.\s+(?=[A-ZÉ][a-zé]+)/)[0]!.split(", ").reverse().join(" ").trim(), writes: /auteur|scénar|dessin|illustr/i.test(c) }));
    const isbn = ids.find((x) => x.startsWith("ISBN"))?.slice(5) ?? notes.join(" ").match(/EAN (97[89]\d{10})/)?.[1];
    const pages = Number(format.match(/(\d+)\]?\s*(?:p\b|pages)/)?.[1]), cm = Number(format.match(/(\d+)(?:\s*[x×]\s*\d+)?\s*cm/)?.[1]);
    return [{
      title: tidy(title)!, subtitle: subtitle && !/^(roman|récit|nouvelles|poèmes|théâtre)$/i.test(subtitle) ? subtitle : undefined,
      authors: [...new Set((people.some((p) => p.writes) ? people.filter((p) => p.writes) : people).map((p) => p.name).filter(Boolean))],
      publisher: upperFirst(tidy(all("publisher")[0]?.replace(/\s*\([^)]*\)\s*$/, ""))), publishedDate: all("date")[0]?.match(/\d{4}/)?.[0],
      pageCount: pages || undefined, height: cm >= 10 && cm <= 34 ? cm * 10 : undefined, isbn: isbn ? toIsbn13(isbn) : undefined, language: LANG3[all("language")[0] ?? ""],
      series: notes.find((n) => n.startsWith("Collection : "))?.slice(13).split(" ; ")[0]!.replace(/^Collection (?=\p{L})/u, "").trim() || undefined,
      genres: /^roman$/i.test(subtitle ?? "") ? ["Roman"] : [], sources: ["BnF"],
    }];
  });
}
/** Cherche « titre auteur » et « auteur titre » pour toutes les coupures possibles des mots. */
export function bnfQuery(text: string, isbn: string | null): string {
  if (isbn) return `bib.isbn any "${isbn}${isbn.startsWith("978") ? ` ${toIsbn10(isbn)}` : ""}"`;
  const w = keywords(text).slice(0, 8), clause = (field: string, words: string[]) => `bib.${field} all "${words.join(" ")}"`;
  const cuts = w.slice(1).flatMap((_, i) => { const a = w.slice(0, i + 1), b = w.slice(i + 1); return [`(${clause("title", a)} and ${clause("author", b)})`, `(${clause("author", a)} and ${clause("title", b)})`]; });
  return `(${[...cuts, clause("title", w), clause("author", w)].join(" or ")}) and bib.doctype any "a" and bib.publicationdate >= "1960"`;
}
const toIsbn10 = (isbn13: string) => {
  const s = isbn13.slice(3, 12), r = (11 - ([...s].reduce((n, c, i) => n + Number(c) * (10 - i), 0) % 11)) % 11;
  return s + (r === 10 ? "X" : r);
};
/** Livres d'un auteur entrés récemment à la BnF, rééditions comprises. Sans clé, et bien plus complet que les autres pour la France. */
export const bnfRecent = async (author: string, since: number, signal: AbortSignal) => {
  const q = `bib.author all "${keywords(author).join(" ")}" and bib.doctype any "a" and bib.language any "fre" and bib.publicationdate >= "${since}"`;
  return parseBnf(await (await get(`https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=20&query=${encodeURIComponent(q)}`, signal)).text());
};
const bnf: Provider = {
  name: "BnF",
  copyable: false,
  accepts: ({ text, isbn }) => Boolean(isbn) || keywords(text).length > 0,
  search: async ({ text, isbn }, signal) =>
    parseBnf(await (await get(`https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&recordSchema=dublincore&maximumRecords=50&query=${encodeURIComponent(bnfQuery(text, isbn))}`, signal)).text())
      .map((c) => (isbn ? { ...c, isbn } : c)),
};

const inventaireImage = (e: Json | undefined): CoverChoice | undefined => (/^\/img\/entities\/\w+$/.test(e?.image?.url ?? "") ? { url: `https://inventaire.io${e!.image.url.replace("entities/", "entities/600x1000/")}`, source: "Inventaire" } : undefined);
const label = (e: Json | undefined): string | undefined => e?.labels?.fr ?? e?.labels?.fromclaims ?? e?.labels?.mul ?? e?.labels?.en ?? Object.values(e?.labels ?? {})[0];
const byIsbn = (isbns: string[], signal: AbortSignal, relatives = "") => getJson(`https://inventaire.io/api/entities?action=by-uris&autocreate=false&uris=${isbns.map((i) => `isbn:${i}`).join("%7C")}${relatives}`, signal);
/** Catalogue libre : précieux pour les couvertures. Ses résultats en texte libre n'ont pas d'auteur, il ne répond donc qu'aux ISBN. */
const inventaire: Provider = {
  name: "Inventaire",
  copyable: true,
  accepts: ({ isbn }) => isbn !== null,
  async search({ isbn }, signal) {
    const data = await byIsbn([isbn!], signal, "&relatives=wdt:P629%7Cwdt:P50%7Cwdt:P123");
    const at = (uri: string | undefined): Json | undefined => (uri ? data.entities?.[data.redirects?.[uri] ?? uri] : undefined);
    const e = at(`isbn:${isbn}`);
    if (e?.type !== "edition" || !label(e)) return [];
    const claim = (x: Json | undefined, p: string): any[] => x?.claims?.[`wdt:${p}`] ?? [];
    const works = claim(e, "P629").map(at);
    return [{
      title: label(e)!, subtitle: claim(e, "P1680")[0], authors: [...new Set(works.flatMap((w) => claim(w, "P50")).map((u) => label(at(u))).filter((n) => n !== undefined))],
      publisher: label(at(claim(e, "P123")[0])), publishedDate: claim(e, "P577")[0], pageCount: claim(e, "P1104")[0], isbn: isbn!, genres: [], cover: inventaireImage(e), sources: ["Inventaire"],
    }];
  },
};

// L'ordre compte : à ISBN égal, la première notice l'emporte et les suivantes comblent ses manques.
export const PROVIDERS: Provider[] = [openLibrary, bnf, googleBooks, inventaire];
export const isCopyable = (source: string | null) => PROVIDERS.some((p) => p.name === source && p.copyable);

// ───────────── Reconnaissance ─────────────

const words = (s: string) => normalize(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const EMPTY = new Set("l d s le la les un une de du des au aux a et en the an of and to in tome vol volume t no n".split(" "));
const SMALL_NUMBER = /^0*(\d{1,3})$/;
/** Mots porteurs de sens, numéros de tome compris : « T02 » vaut « 2 ». */
export const keywords = (s: string) => {
  const w = words(s).map((x) => x.match(/^t0*(\d{1,3})$/)?.[1] ?? x.replace(SMALL_NUMBER, "$1")), kept = w.filter((x) => !EMPTY.has(x));
  return kept.length ? kept : w;
};
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}
/** De 0 à 1 : égalité, début de mot, ou faute de frappe tolérée. Les nombres doivent être exacts. */
function likeness(q: string, w: string): number {
  if (q === w) return 1;
  if (/^\d+$/.test(q) || /^\d+$/.test(w)) return 0;
  if (q.length >= 3 && w.startsWith(q)) return 0.9;
  const max = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  return max && distance(q, w, max) <= max ? 0.8 : 0;
}
const best = (q: string, list: string[]) => list.reduce((m, w) => Math.max(m, likeness(q, w)), 0);
const mean = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0);
const REPRINT = /independently published|createspace|not identified|lulu\.com/i;
const STUDY = /fiche de lecture|analyse|étude|commentaire|résumé|explorons|petitlitt[ée]raire|critical|companion|study guide|sparknotes|profil d.une/i;

/** Part des mots cherchés que l'on retrouve dans la notice. */
export const coverage = (c: Candidate, q: string[]) => { const w = keywords([c.title, c.subtitle, c.series, ...c.authors].filter(Boolean).join(" ")); return mean(q.map((x) => best(x, w))); };
export function relevance(c: Candidate, query: string): number {
  const q = keywords(query), title = keywords(c.title), authors = keywords(c.authors.join(" "));
  const byAuthor = q.filter((x) => best(x, authors) > 0);
  // Un titre dont tous les mots ont été cherchés est le livre lui-même, pas un ouvrage à son sujet.
  const exact = byAuthor.length === q.length ? 1 : mean(title.map((t) => Math.max(0, ...q.map((x) => likeness(x, t)))));
  const about = [c.title, c.subtitle, c.publisher, ...c.authors].join(" ");
  return coverage(c, q) * 60 + exact * 25 + (byAuthor.length ? 9 : 0) + (c.language === "fr" ? 9 : 0) + (c.cover ? 6 : 0) + (c.isbn ? 4 : 0) + (c.pageCount ? 3 : 0) + (c.publisher ? 4 : 0) + (c.authors.length ? 3 : 0)
    + (c.sources.length - 1) * 3 - (STUDY.test(about) && !STUDY.test(query) ? 30 : 0) - (REPRINT.test(c.publisher ?? "") ? 10 : 0);
}

const lastName = (c: Candidate) => words(c.authors[0] ?? "").at(-1) ?? "";
const workOf = (c: Candidate) => `${keywords(c.title).join(" ")}|${lastName(c)}`;
const keyOf = (c: Candidate) => (c.isbn ? toIsbn13(c.isbn) : `${workOf(c)}|${c.publishedDate?.match(/\d{4}/)?.[0] ?? ""}`);
const coversOf = (c: Candidate) => c.covers ?? (c.cover ? [c.cover] : []);
/** Une image que l'on peut copier passe devant : elle reste visible sans réseau et sur tous les appareils. */
const withCovers = (c: Candidate, covers: CoverChoice[]): Candidate => {
  const list = covers.filter((x, i) => covers.findIndex((y) => y.url === x.url) === i).sort((a, b) => Number(isCopyable(b.source)) - Number(isCopyable(a.source)));
  return { ...c, covers: list, cover: list[0] };
};
/** « 2012-02-03T00:00 » ou « Feb 04, 2021 » : une date courte, sinon l'année. */
export const tidyDate = (s: string | undefined) => s?.match(/^\d{4}(-\d{2}){0,2}/)?.[0] ?? s?.match(/\d{4}/)?.[0];
/** « 川端康成 » : un autre nom, écrit en lettres latines, est préféré. */
export function latinName(name: string | undefined, others: string[] = []): string | undefined {
  if (!name || /\p{Script=Latin}/u.test(name)) return name;
  const found = others.filter((x) => /^[\p{Script=Latin}\s.'’-]+(, [\p{Script=Latin}\s.'’-]+)?$/u.test(x) && /\s/.test(x)).map((x) => x.split(", ").reverse().join(" "));
  // La graphie la plus répandue : celle dont les mots reviennent le plus souvent dans la liste.
  const all = found.map((x) => normalize(x).split(/\s+/)), common = (x: string) => mean(normalize(x).split(/\s+/).map((w) => all.filter((o) => o.includes(w)).length));
  return (found.sort((a, b) => common(b) - common(a))[0] ?? name).replace(/\p{Lu}{2,}/gu, (w) => w[0] + w.slice(1).toLowerCase());
}
const latin = (c: Candidate) => c.authors.length > 0 && c.authors.every((a) => /\p{Script=Latin}/u.test(a));
const volume = (s: string) => /(tome|vol\.?|volume|t|#)\s*\d+\b|\b\d{1,3}$/i.test(s);

/** Réunit les réponses qui désignent la même édition ; chaque catalogue comble les manques des autres. */
export function mergeCandidates(all: Candidate[]): Candidate[] {
  const map = new Map<string, Candidate>();
  for (const raw of all) {
    const c = { ...raw, publishedDate: tidyDate(raw.publishedDate), subtitle: raw.authors.some((a) => normalize(a) === normalize(raw.subtitle ?? "")) ? undefined : raw.subtitle };
    const key = keyOf(c), found = map.get(key) as (Candidate & Record<string, unknown>) | undefined;
    if (!found) { map.set(key, withCovers(c, coversOf(c))); continue; }
    // « One Piece, tome 1 » situe mieux un livre que le seul titre du volume.
    if (c.isbn && volume(c.title) && !volume(found.title)) { found.subtitle = found.title; found.title = c.title; }
    // « 尾田栄一郎 » et « Eiichirō Oda » : le nom en lettres latines se cherche et se classe mieux ici.
    if (!latin(found) && latin(c)) found.authors = c.authors;
    for (const [k, v] of Object.entries(c)) {
      const old = found[k];
      if (k !== "cover" && k !== "covers" && (old === undefined || (Array.isArray(old) && !old.length))) (found as Record<string, unknown>)[k] = v;
    }
    map.set(key, withCovers({ ...found, sources: [...new Set([...found.sources, ...c.sources])] }, [...coversOf(found), ...coversOf(c)]));
  }
  return [...map.values()];
}

/** Classe par pertinence, écarte le hors-sujet et range les éditions d'un même livre ensemble. */
export function rank(all: Candidate[], query: string): Candidate[] {
  const q = keywords(query);
  const sorted = all.filter((c) => coverage(c, q) >= 0.5).map((c, i) => ({ c, s: relevance(c, query) - i * 0.02 })).sort((a, b) => b.s - a.s);
  const groups = new Map<string, Candidate>();
  for (const { c } of sorted) {
    const head = groups.get(workOf(c));
    if (!head) { groups.set(workOf(c), { ...c, editions: [] }); continue; }
    head.editions!.push(c);
    head.description ??= c.description; head.workKey ??= c.workKey;
    if (!head.genres.length) head.genres = c.genres;
  }
  return [...groups.values()].slice(0, 20);
}

export interface SearchState { isbn: string | null; failed: string[]; results: Candidate[]; /** Recherche corrigée d'une faute de frappe. */ corrected?: string; done: boolean }

async function run(query: Query, signal: AbortSignal, onPartial?: (all: Candidate[]) => void) {
  const active = PROVIDERS.filter((p) => p.accepts?.(query) ?? true), answers: Candidate[][] = active.map(() => []), failed: string[] = [];
  // Un catalogue lent ne retient pas les autres : passé ce délai, on montre ce qui est arrivé.
  const early = onPartial && setTimeout(() => { if (!signal.aborted && answers.some((a) => a.length)) onPartial(answers.flat()); }, 1800);
  try { await Promise.all(active.map(async (p, i) => { try { answers[i] = await p.search(query, signal); } catch { failed.push(p.name); } })); }
  finally { clearTimeout(early); }
  signal.throwIfAborted();
  if (failed.length === active.length) throw new Error("Aucun catalogue ne répond. Vérifiez la connexion, ou ajoutez le livre à la main.");
  return { all: answers.flat(), failed: active.map((p) => p.name).filter((n) => failed.includes(n)) };
}

/** Le moteur d'Inventaire tolère les fautes : il propose un titre quand rien ne correspond vraiment. */
async function suggestTitle(text: string, signal: AbortSignal): Promise<string | undefined> {
  try {
    const { results } = await getJson(`https://inventaire.io/api/search?types=work&lang=fr&limit=3&search=${encodeURIComponent(text)}`, signal);
    const q = keywords(text);
    return (results as Json[]).map((r) => String(r.label ?? "")).filter((l) => l && normalize(l) !== normalize(text)).map((l) => ({ l, s: mean(q.map((x) => best(x, keywords(l)))) })).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s)[0]?.l;
  } catch { return undefined; }
}
/** Une seule requête cherche les couvertures manquantes de toutes les éditions trouvées. */
async function addCovers(results: Candidate[], signal: AbortSignal): Promise<Candidate[]> {
  const flat = results.flatMap((r) => [r, ...(r.editions ?? [])]);
  const isbns = [...new Set(flat.filter((c) => c.isbn && !(c.cover && isCopyable(c.cover.source))).map((c) => c.isbn!))].slice(0, 40);
  if (!isbns.length) return results;
  try {
    const data = await byIsbn(isbns, signal);
    const fill = (c: Candidate): Candidate => { const image = c.isbn && inventaireImage(data.entities?.[data.redirects?.[`isbn:${c.isbn}`] ?? `isbn:${c.isbn}`]); return image ? withCovers(c, [image, ...coversOf(c)]) : c; };
    return results.map((r) => ({ ...fill(r), editions: r.editions?.map(fill) }));
  } catch { return results; }
}

export async function searchCatalogs(input: string, apiKey: string | null, signal: AbortSignal = new AbortController().signal, onPartial?: (s: SearchState) => void): Promise<SearchState> {
  const isbn = extractIsbn(input);
  const arrange = (all: Candidate[], text: string) => (isbn ? mergeCandidates(all) : rank(mergeCandidates(all), text));
  let { all, failed } = await run({ text: input, isbn, apiKey }, signal, onPartial && ((a) => onPartial({ isbn, failed: [], results: arrange(a, input), done: false })));
  let results = arrange(all, input), corrected: string | undefined;
  if (!isbn && (!results[0] || coverage(results[0], keywords(input)) < 0.75)) {
    const title = await suggestTitle(input, signal);
    if (title) {
      const again = await run({ text: title, isbn: null, apiKey }, signal).catch(() => null);
      const better = again ? rank(mergeCandidates([...again.all, ...all]), title) : [];
      if (better.length) { results = better; failed = again!.failed; corrected = title; }
    }
  }
  signal.throwIfAborted();
  // Les couvertures trouvées peuvent faire préférer une autre édition du même livre.
  if (!isbn) results = rank((await addCovers(results, signal)).flatMap(({ editions = [], ...head }) => [head, ...editions]), corrected ?? input);
  signal.throwIfAborted();
  return { isbn, failed, results, corrected, done: true };
}

/** Format probable d'après la hauteur du livre et sa collection. */
export function guessFormat(c: Candidate): { format: BookFormat; height: number; width: number } | null {
  if (!c.height) return null;
  const manga = c.height <= 215 && /manga|sh[oō]nen|sh[oō]jo|seinen|kana|ki-oon|pika|kurokawa/i.test(`${c.series} ${c.publisher}`);
  const format: BookFormat = manga ? "manga" : c.height <= 190 ? "poche" : c.height <= 220 ? "broche" : c.height <= 260 ? "grand" : "beau";
  const p = FORMAT_PRESETS[format];
  return { format, height: c.height, width: Math.round((c.height * p.width) / p.height) };
}
const cut = (s: string | undefined, n: number) => s?.slice(0, n) || null;
/** La notice, aux dimensions acceptées par la base. */
export const toFields = (c: Candidate) => ({
  title: c.title.slice(0, 500), subtitle: cut(c.subtitle, 500), authors: c.authors.slice(0, 30), publisher: cut(c.publisher, 300), publishedDate: cut(c.publishedDate, 40),
  pageCount: c.pageCount && c.pageCount <= 50_000 ? c.pageCount : null, isbn: c.isbn ? toIsbn13(c.isbn).slice(0, 13) : null, language: cut(c.language, 12), series: cut(c.series, 300),
  genres: c.genres.slice(0, 5), description: cut(c.description, 15_000),
});

/** Description de l'œuvre, demandée seulement au moment de l'ajout. */
export async function fetchDescription(c: Candidate): Promise<string | undefined> {
  if (c.description || !c.workKey) return c.description;
  try {
    const w = await getJson(`https://openlibrary.org${c.workKey}.json`);
    const d = typeof w.description === "string" ? w.description : w.description?.value;
    return d?.split(/\n-{3,}|\(\[source/)[0].replace(/\*{1,2}([^*\n]+)\*{1,2}/g, "$1").trim().slice(0, 15_000);
  } catch { return undefined; }
}

/** Copie personnelle d'une couverture, si le fournisseur l'autorise. */
export async function downloadCover(url: string): Promise<Blob> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "reload" }).catch(() => null);
  const blob = res?.ok ? await res.blob() : null;
  if (!blob?.type.startsWith("image/")) throw new Error("Le catalogue ne permet pas de copier cette image.");
  return blob;
}
