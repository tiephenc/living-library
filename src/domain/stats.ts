import type { Book, Library, ReadingSession } from "./types";
import { shelved } from "./filters";
import { languageName } from "./text";

export interface Count { label: string; value: number }

export const tally = (values: string[]): Count[] => {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "fr"));
};
const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const isNumber = (n: number | null): n is number => n !== null;
type Data = Pick<Library, "books" | "readingSessions">;

/**
 * Tout est calculé sur les données réelles. On distingue :
 * - « livres lus » : ouvrages distincts terminés (ou marqués « lu » sans session) ;
 * - « lectures » : sessions terminées, relectures comprises ;
 * - « envies » : livres à lire qu'on ne possède pas, exclus de tous les autres chiffres.
 */
export function computeStats(lib: Data) {
  const shelf = shelved(lib.books);
  const byId = new Map(lib.books.map((b) => [b.id, b]));
  const finished = lib.readingSessions.filter((s) => s.state === "finished" && byId.has(s.bookId));
  const logged = new Set(finished.map((s) => s.bookId));
  const readBooks = lib.books.filter((b) => logged.has(b.id) || b.status === "read");
  const unlogged = readBooks.filter((b) => !logged.has(b.id));
  const pages = (id: string) => byId.get(id)!.pageCount ?? 0;
  const sized = readBooks.filter((b) => b.pageCount).sort((a, b) => a.pageCount! - b.pageCount!);
  const years = [...new Set(finished.map((s) => s.endDate?.slice(0, 4)).filter((y): y is string => !!y))].sort();
  return {
    total: shelf.length,
    owned: shelf.filter((b) => b.owned).length,
    wished: lib.books.length - shelf.length,
    read: readBooks.length,
    readings: finished.length,
    rereadings: finished.length - logged.size,
    pagesRead: finished.reduce((n, s) => n + pages(s.bookId), 0) + unlogged.reduce((n, b) => n + (b.pageCount ?? 0), 0),
    /** Livres lus sans nombre de pages : le total de pages est alors un minimum. */
    withoutPages: readBooks.filter((b) => !b.pageCount).length,
    undated: finished.filter((s) => !s.endDate).length + unlogged.length,
    averageRating: average(shelf.map((b) => b.rating).filter(isNumber)),
    rated: shelf.filter((b) => b.rating !== null).length,
    longest: sized.at(-1) ?? null,
    shortest: sized[0] ?? null,
    authors: tally(readBooks.flatMap((b) => b.authors)),
    genres: tally(readBooks.flatMap((b) => b.genres)),
    languages: tally(readBooks.filter((b) => b.language).map((b) => languageName(b.language))),
    ratings: Array.from({ length: 10 }, (_, i) => ({ label: String((i + 1) / 2).replace(".", ","), value: shelf.filter((b) => b.rating === (i + 1) / 2).length })),
    years: years.map((y) => {
      const list = finished.filter((s) => s.endDate?.startsWith(y));
      return { label: y, value: list.length, pages: list.reduce((n, s) => n + pages(s.bookId), 0) };
    }),
  };
}

export function yearReport(lib: Data, year: number) {
  const byId = new Map(lib.books.map((b) => [b.id, b]));
  const finished = lib.readingSessions.filter((s) => s.state === "finished" && !!s.endDate && byId.has(s.bookId));
  const entries = finished
    .filter((s) => s.endDate!.startsWith(String(year)))
    .sort((a, b) => a.endDate!.localeCompare(b.endDate!))
    .map((session: ReadingSession) => ({ session, book: byId.get(session.bookId)! }));
  const months = Array.from({ length: 12 }, () => 0);
  for (const e of entries) months[Number(e.session.endDate!.slice(5, 7)) - 1]!++;
  const rated = entries.map((e) => ({ book: e.book, rating: e.session.rating ?? e.book.rating }));
  const best = [...new Map(
    rated.filter((x): x is { book: Book; rating: number } => x.rating !== null)
      .sort((a, b) => a.rating - b.rating || Number(a.book.favorite) - Number(b.book.favorite)).map((x) => [x.book.id, x]),
  ).values()].reverse().sort((a, b) => b.rating - a.rating || Number(b.book.favorite) - Number(a.book.favorite));
  // Découverte = auteur dont la toute première lecture datée tombe cette année-là.
  const first = new Map<string, string>();
  for (const s of finished) for (const a of byId.get(s.bookId)!.authors) if (!first.has(a) || first.get(a)! > s.endDate!) first.set(a, s.endDate!);
  const books = [...new Map(entries.map((e) => [e.book.id, e.book])).values()];
  const authors = tally(entries.flatMap((e) => e.book.authors));
  return {
    year, entries, books, months, best, authors,
    readings: entries.length,
    pages: entries.reduce((n, e) => n + (e.book.pageCount ?? 0), 0),
    average: average(rated.map((x) => x.rating).filter(isNumber)),
    favorites: books.filter((b) => b.favorite),
    genres: tally(entries.flatMap((e) => e.book.genres)),
    discoveries: authors.map((a) => a.label).filter((a) => first.get(a)?.startsWith(String(year))),
  };
}
export type YearReport = ReturnType<typeof yearReport>;
