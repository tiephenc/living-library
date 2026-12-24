import type { Book, Library, Reading } from "../types";

export interface Count { label: string; value: number }

const tally = (values: string[]): Count[] => {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
};

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function computeStats(lib: Library) {
  const owned = lib.books.filter((b) => b.owned);
  const byId = new Map(lib.books.map((b) => [b.id, b]));
  const finished = lib.readings.filter((r) => r.state === "finished" && byId.has(r.bookId));
  const readIds = new Set(finished.map((r) => r.bookId));
  for (const b of lib.books) if (b.status === "read") readIds.add(b.id);
  const readBooks = [...readIds].map((id) => byId.get(id)!);
  const logged = new Set(finished.map((r) => r.bookId));
  // Relectures comptées ; un livre « lu » sans date au journal compte une fois.
  const pagesRead =
    finished.reduce((n, r) => n + (byId.get(r.bookId)!.pageCount ?? 0), 0) +
    readBooks.filter((b) => !logged.has(b.id)).reduce((n, b) => n + (b.pageCount ?? 0), 0);
  const withPages = owned.filter((b) => b.pageCount).sort((a, b) => a.pageCount! - b.pageCount!);
  return {
    owned: owned.length,
    wished: lib.books.length - owned.length,
    read: readIds.size,
    pagesRead,
    averageRating: average(lib.books.map((b) => b.rating).filter((r): r is number => r !== null)),
    longest: withPages.at(-1) as Book | undefined,
    shortest: withPages[0] as Book | undefined,
    authors: tally(readBooks.flatMap((b) => b.authors)),
    genres: tally(owned.flatMap((b) => b.genres)),
    languages: tally(owned.map((b) => b.language || "?")),
    ratings: Array.from({ length: 10 }, (_, i) => ({ label: String((i + 1) / 2), value: lib.books.filter((b) => b.rating === (i + 1) / 2).length })),
    years: tally(finished.filter((r) => r.endDate).map((r) => r.endDate!.slice(0, 4))).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

export function yearReport(lib: Library, year: number) {
  const byId = new Map(lib.books.map((b) => [b.id, b]));
  const entries = lib.readings
    .filter((r): r is Reading => r.state === "finished" && !!r.endDate?.startsWith(String(year)) && byId.has(r.bookId))
    .sort((a, b) => a.endDate!.localeCompare(b.endDate!));
  const months = Array.from({ length: 12 }, () => 0);
  for (const r of entries) months[Number(r.endDate!.slice(5, 7)) - 1]++;
  const rated = entries.map((r) => ({ book: byId.get(r.bookId)!, rating: r.rating ?? byId.get(r.bookId)!.rating }));
  const best = [...new Map(
    rated.filter((x) => x.rating !== null).sort((a, b) => b.rating! - a.rating! || Number(b.book.favorite) - Number(a.book.favorite)).map((x) => [x.book.id, x]),
  ).values()];
  return {
    year,
    count: entries.length,
    pages: entries.reduce((n, r) => n + (byId.get(r.bookId)!.pageCount ?? 0), 0),
    average: average(rated.map((x) => x.rating).filter((r): r is number => r !== null)),
    months,
    best: best.slice(0, 5),
    topAuthor: tally(entries.flatMap((r) => byId.get(r.bookId)!.authors))[0],
    topGenre: tally(entries.flatMap((r) => byId.get(r.bookId)!.genres))[0],
    entries,
  };
}
