/**
 * Catalogues bibliographiques. Pour en ajouter ou en remplacer un : écrire un `Provider` et l'inscrire dans PROVIDERS.
 * Les catalogues sont interrogés en parallèle ; la panne de l'un n'empêche pas l'autre de répondre.
 */
import { cleanIsbn, isValidIsbn, toIsbn13 } from "../domain/isbn";
import { normalize } from "../domain/text";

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
  cover?: { url: string; source: string };
  /** Fiche d'origine, pour la description et le lien de courtoisie. */
  workKey?: string;
  sources: string[];
}
export interface Query { text: string; isbn: string | null; apiKey: string | null }
export interface Provider {
  name: string;
  search(q: Query, signal: AbortSignal): Promise<Candidate[]>;
  /** Le fournisseur permet-il la copie de ses images à usage personnel ? */
  copyable: boolean;
}

type Json = Record<string, any>;
async function getJson(url: string, signal?: AbortSignal): Promise<Json> {
  const timeout = AbortSignal.timeout(12_000);
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const LANG3: Record<string, string> = {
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

const googleBooks: Provider = {
  name: "Google Books",
  copyable: false,
  async search({ text, isbn, apiKey }, signal) {
    const q = isbn ? `isbn:${isbn}` : text;
    const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=15${apiKey ? `&key=${encodeURIComponent(apiKey)}` : ""}`, signal);
    return (data.items ?? []).map(({ volumeInfo: v }: Json): Candidate => {
      const id = v.industryIdentifiers?.find((i: Json) => i.type === "ISBN_13")?.identifier;
      const url = v.imageLinks?.thumbnail?.replace("http:", "https:").replace("&edge=curl", "");
      return {
        title: v.title ?? "Sans titre", subtitle: v.subtitle, authors: v.authors ?? [], publisher: v.publisher, publishedDate: v.publishedDate,
        pageCount: v.pageCount || undefined, isbn: isbn ?? id, language: v.language?.slice(0, 2), description: v.description?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        genres: v.categories ?? [], cover: url ? { url, source: "Google Books" } : undefined, sources: ["Google Books"],
      };
    });
  },
};

export const PROVIDERS: Provider[] = [openLibrary, googleBooks];
export const isCopyable = (source: string | null) => PROVIDERS.some((p) => p.name === source && p.copyable);

const keyOf = (c: Candidate) => (c.isbn ? toIsbn13(c.isbn) : `${normalize(c.title)}|${normalize(c.authors[0] ?? "")}`);
/** Réunit les réponses qui désignent le même livre ; chaque catalogue comble les manques de l'autre. */
export function mergeCandidates(all: Candidate[]): Candidate[] {
  const map = new Map<string, Candidate>();
  for (const c of all) {
    const found = map.get(keyOf(c)) as (Candidate & Record<string, unknown>) | undefined;
    if (!found) { map.set(keyOf(c), { ...c }); continue; }
    for (const [k, v] of Object.entries(c)) {
      const old = found[k];
      if (old === undefined || (Array.isArray(old) && !old.length)) (found as Record<string, unknown>)[k] = v;
    }
    found.sources = [...new Set([...found.sources, ...c.sources])];
  }
  return [...map.values()];
}

export async function searchCatalogs(input: string, apiKey: string | null, signal?: AbortSignal) {
  const isbn = isValidIsbn(input) ? toIsbn13(cleanIsbn(input)) : null;
  const abort = signal ?? new AbortController().signal;
  const settled = await Promise.allSettled(PROVIDERS.map((p) => p.search({ text: input, isbn, apiKey }, abort)));
  abort.throwIfAborted();
  const failed = PROVIDERS.filter((_, i) => settled[i]!.status === "rejected").map((p) => p.name);
  if (failed.length === PROVIDERS.length) throw new Error("Aucun catalogue ne répond. Vérifiez la connexion, ou ajoutez le livre à la main.");
  return { isbn, failed, results: mergeCandidates(settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []))) };
}

/** Description de l'œuvre, demandée seulement au moment de l'ajout. */
export async function fetchDescription(c: Candidate): Promise<string | undefined> {
  if (c.description || !c.workKey) return c.description;
  try {
    const w = await getJson(`https://openlibrary.org${c.workKey}.json`);
    const d = typeof w.description === "string" ? w.description : w.description?.value;
    return d?.split(/\n-{3,}|\(\[source/)[0].replace(/\*{1,2}([^*\n]+)\*{1,2}/g, "$1").trim().slice(0, 15_000);
  } catch { return undefined; }
}

/** Copie personnelle d'une couverture, uniquement à la demande et si le fournisseur l'autorise. */
export async function downloadCover(url: string): Promise<Blob> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const blob = res?.ok ? await res.blob() : null;
  if (!blob?.type.startsWith("image/")) throw new Error("Le catalogue ne permet pas de copier cette image.");
  return blob;
}
