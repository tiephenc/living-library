/**
 * Sources bibliographiques publiques : Open Library et Google Books, interrogées
 * en parallèle. L'échec de l'une ne bloque jamais l'autre.
 */
import type { BookFormat } from "./types";
import { cleanIsbn, isValidIsbn, toIsbn13 } from "./domain/isbn";
import { normalize } from "./domain/text";

export interface BookCandidate {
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
  format?: BookFormat;
  covers: string[];
  workKey?: string;
  source: string;
}

async function getJson(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const LANG3: Record<string, string> = { fre: "fr", fra: "fr", eng: "en", spa: "es", ita: "it", ger: "de", jpn: "ja", por: "pt", rus: "ru", chi: "zh", ara: "ar", dut: "nl", lat: "la" };
const olCover = (path: string) => `https://covers.openlibrary.org/b/${path}-L.jpg?default=false`;

async function openLibrary(query: string, isbn: string | null): Promise<BookCandidate[]> {
  const fields = "key,title,subtitle,author_name,cover_i,first_publish_year,number_of_pages_median,language,subject,editions,editions.title,editions.isbn,editions.publisher,editions.language,editions.cover_i";
  const q = isbn ? `isbn=${isbn}` : `q=${encodeURIComponent(query)}`;
  const [search, edition] = await Promise.all([
    getJson(`https://openlibrary.org/search.json?${q}&limit=12&lang=fr&fields=${fields}`),
    isbn ? getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`).catch(() => ({})) : Promise.resolve({}),
  ]);
  const e: any = (edition as any)[`ISBN:${isbn}`];
  const results: BookCandidate[] = (search.docs ?? []).map((d: any) => {
    const ed = d.editions?.docs?.[0] ?? {};
    const lang = ed.language?.[0] ?? (d.language?.length === 1 ? d.language[0] : undefined);
    const coverId = ed.cover_i ?? d.cover_i;
    return {
      title: ed.title ?? d.title, subtitle: d.subtitle, authors: d.author_name ?? [],
      publisher: ed.publisher?.[0], publishedDate: d.first_publish_year ? String(d.first_publish_year) : undefined,
      pageCount: d.number_of_pages_median, isbn: isbn ?? ed.isbn?.find((x: string) => x.length === 13),
      language: lang ? LANG3[lang] : undefined,
      genres: (d.subject ?? []).filter((s: string) => s.length < 28 && !/[:=]/.test(s)).slice(0, 3),
      covers: coverId ? [olCover(`id/${coverId}`)] : [], workKey: d.key, source: "Open Library",
    };
  });
  if (e) {
    const exact: BookCandidate = {
      ...(results[0] ?? { authors: [], genres: [], covers: [] }),
      title: e.title, subtitle: e.subtitle ?? results[0]?.subtitle,
      authors: e.authors?.map((a: any) => a.name) ?? results[0]?.authors ?? [],
      publisher: e.publishers?.[0]?.name, publishedDate: e.publish_date,
      pageCount: e.number_of_pages ?? results[0]?.pageCount, isbn: isbn!, source: "Open Library",
      covers: [...(e.cover?.large ? [e.cover.large] : []), ...(results[0]?.covers ?? [])],
    };
    return [exact];
  }
  return results;
}

async function googleBooks(query: string, isbn: string | null, apiKey: string): Promise<BookCandidate[]> {
  const q = isbn ? `isbn:${isbn}` : query;
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=12${apiKey ? `&key=${encodeURIComponent(apiKey)}` : ""}`);
  return (data.items ?? []).map(({ volumeInfo: v }: any) => {
    const id13 = v.industryIdentifiers?.find((i: any) => i.type === "ISBN_13")?.identifier;
    const thumb: string | undefined = v.imageLinks?.thumbnail?.replace("http:", "https:").replace("&edge=curl", "");
    return {
      title: v.title ?? "Sans titre", subtitle: v.subtitle, authors: v.authors ?? [], publisher: v.publisher,
      publishedDate: v.publishedDate, pageCount: v.pageCount || undefined, isbn: isbn ?? id13, language: v.language,
      description: v.description?.replace(/<[^>]+>/g, ""), genres: v.categories ?? [],
      covers: thumb ? [thumb] : [], source: "Google Books",
    } satisfies BookCandidate;
  });
}

const key = (c: BookCandidate) => (c.isbn ? toIsbn13(c.isbn) : `${normalize(c.title)}|${normalize(c.authors[0] ?? "")}`);

export function mergeCandidates(all: BookCandidate[]): BookCandidate[] {
  const map = new Map<string, BookCandidate>();
  for (const c of all) {
    const found = map.get(key(c));
    if (!found) { map.set(key(c), { ...c }); continue; }
    for (const [k, v] of Object.entries(c) as [keyof BookCandidate, never][]) {
      const old = found[k];
      if (old === undefined || (Array.isArray(old) && !old.length)) found[k] = v;
    }
    found.covers = [...new Set([...found.covers, ...c.covers])];
    if (!found.source.includes(c.source)) found.source += ` + ${c.source}`;
  }
  return [...map.values()];
}

export async function searchBooks(input: string, apiKey = "") {
  const isbn = isValidIsbn(input) ? cleanIsbn(input) : null;
  const settled = await Promise.allSettled([openLibrary(input, isbn), googleBooks(input, isbn, apiKey)]);
  const results = mergeCandidates(settled.flatMap((s) => (s.status === "fulfilled" ? s.value : [])));
  const failed = ["Open Library", "Google Books"].filter((_, i) => settled[i].status === "rejected");
  if (failed.length === 2) throw new Error("Aucune source bibliographique n’est joignable. Vérifiez la connexion ou ajoutez le livre manuellement.");
  if (isbn) for (const r of results) r.covers = [...new Set([...r.covers, olCover(`isbn/${isbn}`)])];
  return { results, failed };
}

/** Description de l'œuvre (Open Library), chargée uniquement à l'ajout. */
export async function fetchDescription(c: BookCandidate): Promise<string | undefined> {
  if (c.description || !c.workKey) return c.description;
  try {
    const work = await getJson(`https://openlibrary.org${c.workKey}.json`);
    const d = typeof work.description === "string" ? work.description : work.description?.value;
    return d?.split(/\n-{3,}|\(\[source/)[0].trim();
  } catch {
    return undefined;
  }
}

/** Télécharge la première couverture copiable (certains serveurs interdisent la copie : CORS). */
export async function downloadCover(urls: string[]): Promise<Blob | null> {
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      const blob = res.ok ? await res.blob() : null;
      if (blob && blob.type.startsWith("image/") && blob.size > 1500) return blob;
    } catch { /* source suivante */ }
  }
  return null;
}
