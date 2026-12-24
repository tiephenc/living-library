import type { Book, BookList, Filters, Library, Note, Reading, SortKey } from "../types";
import { authorSortKey, languageName, normalize, STATUS_LABELS, titleSortKey } from "./text";

/** Dernière date de fin de lecture par livre */
export function lastReadDates(readings: Reading[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of readings) {
    if (r.state !== "finished" || !r.endDate) continue;
    if (!m.has(r.bookId) || m.get(r.bookId)! < r.endDate) m.set(r.bookId, r.endDate);
  }
  return m;
}

export function searchIndex(books: Book[], notes: Note[]): Map<string, string> {
  const byBook = new Map<string, string[]>();
  for (const n of notes) {
    const list = byBook.get(n.bookId) ?? [];
    list.push(n.text, n.comment ?? "", n.tags.join(" "));
    byBook.set(n.bookId, list);
  }
  return new Map(
    books.map((b) => [
      b.id,
      normalize(
        [b.title, b.subtitle, b.authors.join(" "), b.isbn, b.publisher, b.series, b.genres.join(" "),
          b.tags.join(" "), b.description, b.review, b.publishedDate, languageName(b.language),
          STATUS_LABELS[b.status], ...(byBook.get(b.id) ?? [])].filter(Boolean).join(" "),
      ),
    ]),
  );
}

export function filterBooks(books: Book[], f: Filters, lib: Pick<Library, "readings" | "notes">): Book[] {
  const terms = normalize(f.query ?? "").split(/\s+/).filter(Boolean);
  const index = terms.length ? searchIndex(books, lib.notes) : null;
  const readYears = f.readYear
    ? new Set(lib.readings.filter((r) => r.state === "finished" && r.endDate?.startsWith(String(f.readYear))).map((r) => r.bookId))
    : null;
  return books.filter((b) => {
    if (index && !terms.every((t) => index.get(b.id)!.includes(t))) return false;
    if (f.author && !b.authors.includes(f.author)) return false;
    if (f.genre && !b.genres.includes(f.genre)) return false;
    if (f.language && b.language !== f.language) return false;
    if (f.status && b.status !== f.status) return false;
    if (f.minRating && (b.rating ?? 0) < f.minRating) return false;
    if (f.maxRating && (b.rating === null || b.rating > f.maxRating)) return false;
    if (f.addedYear && new Date(b.createdAt).getFullYear() !== f.addedYear) return false;
    if (readYears && !readYears.has(b.id)) return false;
    if (f.tag && !b.tags.includes(f.tag)) return false;
    if (f.favorite && !b.favorite) return false;
    if (f.owned === "owned" && !b.owned) return false;
    if (f.owned === "wish" && b.owned) return false;
    return true;
  });
}

function hue(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** Les valeurs manquantes sont toujours placées à la fin, quel que soit le sens. */
export function sortBooks(books: Book[], sort: SortKey, dir: "asc" | "desc", readings: Reading[] = []): Book[] {
  const read = sort === "readDate" ? lastReadDates(readings) : null;
  const value = (b: Book): string | number | null => {
    switch (sort) {
      case "added": return b.createdAt;
      case "title": return titleSortKey(b.title);
      case "author": return b.authors.length ? authorSortKey(b.authors) : null;
      case "rating": return b.rating;
      case "pages": return b.pageCount || null;
      case "genre": return b.genres[0] ? normalize(b.genres[0]) : null;
      case "readDate": return read!.get(b.id) ?? null;
      case "published": return b.publishedDate || null;
      case "color": return hue(b.spineColor);
      case "manual": return b.shelfOrder;
    }
  };
  const sign = dir === "asc" ? 1 : -1;
  return [...books].sort((a, b) => {
    const x = value(a), y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const c = x < y ? -1 : x > y ? 1 : 0;
    return c * sign || (sort === "rating" ? Number(b.favorite) - Number(a.favorite) : 0) || titleSortKey(a.title).localeCompare(titleSortKey(b.title));
  });
}

export function listBooks(list: BookList, books: Book[], lib: Pick<Library, "readings" | "notes">): Book[] {
  if (list.kind === "manual") {
    const byId = new Map(books.map((b) => [b.id, b]));
    return list.bookIds.map((id) => byId.get(id)).filter((b): b is Book => !!b);
  }
  const rules = list.rules ?? { filters: {}, sort: "added", dir: "desc" };
  const result = sortBooks(filterBooks(books, rules.filters, lib), rules.sort, rules.dir, lib.readings);
  return rules.limit ? result.slice(0, rules.limit) : result;
}

export const unique = (values: (string | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "fr"));
