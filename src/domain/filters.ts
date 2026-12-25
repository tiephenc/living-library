import type { Book, BookList, Direction, Filters, Library, ReadingSession, SortKey } from "./types";
import { hue } from "./dimensions";
import { authorSortKey, languageName, normalize, STATUS_LABELS, titleSortKey, yearOf } from "./text";

/** Une envie : un livre à lire qu'on ne possède pas. Elle a sa page, et ne compte ni sur les étagères ni dans les chiffres. */
export const isWish = (b: Pick<Book, "owned" | "status">) => !b.owned && b.status === "to-read";
/** La bibliothèque proprement dite, sans les envies. */
export const shelved = (books: Book[]) => books.filter((b) => !isWish(b));

export type Context = Pick<Library, "readingSessions" | "reviews" | "notes" | "quotes" | "collections">;

export function lastReadDates(sessions: ReadingSession[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const s of sessions) {
    if (s.state !== "finished" || !s.endDate) continue;
    if ((m.get(s.bookId) ?? "") < s.endDate) m.set(s.bookId, s.endDate);
  }
  return m;
}

/** Index textuel : tout ce qui permet de retrouver un livre, notes et citations comprises. */
export function buildIndex(books: Book[], ctx: Context): Map<string, string> {
  const extra = new Map<string, string[]>();
  const push = (id: string, ...parts: (string | null)[]) => {
    const list = extra.get(id) ?? [];
    for (const p of parts) if (p) list.push(p);
    extra.set(id, list);
  };
  for (const n of ctx.notes) push(n.bookId, n.text, n.tags.join(" "));
  for (const q of ctx.quotes) push(q.bookId, q.text, q.comment, q.tags.join(" "));
  for (const r of ctx.reviews) push(r.bookId, r.title, r.text, r.tags.join(" "));
  for (const s of ctx.readingSessions) push(s.bookId, s.thoughts);
  const names = new Map(ctx.collections.map((c) => [c.id, c.name]));
  return new Map(books.map((b) => [b.id, normalize([
    b.title, b.subtitle, b.authors.join(" "), b.isbn, b.publisher, b.series, b.genres.join(" "), b.tags.join(" "),
    b.collectionIds.map((c) => names.get(c)).join(" "), b.description, b.publishedDate, languageName(b.language),
    STATUS_LABELS[b.status], ...(extra.get(b.id) ?? []),
  ].filter(Boolean).join(" "))]));
}

export const matches = (haystack: string, query: string) => normalize(query).split(/\s+/).filter(Boolean).every((t) => haystack.includes(t));

export function filterBooks(books: Book[], f: Filters, ctx: Context, index?: Map<string, string>): Book[] {
  const query = normalize(f.query ?? "");
  const text = query ? index ?? buildIndex(books, ctx) : null;
  const isbn = query.replace(/[\s-]/g, "");
  const readIn = f.readYear
    ? new Set(ctx.readingSessions.filter((s) => s.state === "finished" && s.endDate?.startsWith(String(f.readYear))).map((s) => s.bookId))
    : null;
  return books.filter((b) => {
    if (text && !matches(text.get(b.id) ?? "", query) && !(isbn.length >= 9 && b.isbn === isbn)) return false;
    if (f.author && !b.authors.includes(f.author)) return false;
    if (f.genre && !b.genres.includes(f.genre)) return false;
    if (f.language && b.language !== f.language) return false;
    if (f.status && b.status !== f.status) return false;
    if (f.minRating && (b.rating ?? 0) < f.minRating) return false;
    if (f.maxRating && (b.rating === null || b.rating > f.maxRating)) return false;
    if (f.minPages && (b.pageCount ?? 0) < f.minPages) return false;
    if (f.maxPages && (!b.pageCount || b.pageCount > f.maxPages)) return false;
    const year = yearOf(b.publishedDate);
    if (f.publishedFrom && (year === null || year < f.publishedFrom)) return false;
    if (f.publishedTo && (year === null || year > f.publishedTo)) return false;
    if (readIn && !readIn.has(b.id)) return false;
    if (f.tag && !b.tags.includes(f.tag)) return false;
    if (f.collection && !b.collectionIds.includes(f.collection)) return false;
    if (f.favorite && !b.favorite) return false;
    if (f.owned === "owned" && !b.owned) return false;
    if (f.owned === "wish" && !isWish(b)) return false;
    return true;
  });
}

/** Les valeurs manquantes sont toujours placées à la fin, quel que soit le sens. */
export function sortBooks(books: Book[], sort: SortKey, dir: Direction, sessions: ReadingSession[] = []): Book[] {
  const read = sort === "readDate" ? lastReadDates(sessions) : null;
  const value = (b: Book): string | number | null => {
    switch (sort) {
      case "added": return b.createdAt;
      case "title": return titleSortKey(b.title);
      case "author": return b.authors.length ? authorSortKey(b.authors) : null;
      case "rating": return b.rating;
      case "pages": return b.pageCount || null;
      case "genre": return b.genres[0] ? normalize(b.genres[0]) : null;
      case "language": return b.language ? normalize(languageName(b.language)) : null;
      case "readDate": return read!.get(b.id) ?? null;
      case "published": return yearOf(b.publishedDate);
      case "color": return hue(b.spineColor);
    }
  };
  const sign = dir === "asc" ? 1 : -1;
  return books
    .map((b) => ({ b, v: value(b), t: titleSortKey(b.title) }))
    .sort((x, y) => {
      if (x.v === null || y.v === null) return x.v === y.v ? (x.t < y.t ? -1 : 1) : x.v === null ? 1 : -1;
      const c = x.v < y.v ? -1 : x.v > y.v ? 1 : 0;
      return c * sign || (sort === "rating" ? Number(y.b.favorite) - Number(x.b.favorite) : 0) || (x.t < y.t ? -1 : x.t > y.t ? 1 : 0);
    })
    .map((x) => x.b);
}

export function listBooks(list: BookList, books: Book[], ctx: Context): Book[] {
  if (list.kind === "manual") {
    const byId = new Map(books.map((b) => [b.id, b]));
    return list.bookIds.map((id) => byId.get(id)).filter((b): b is Book => !!b);
  }
  const rules = list.rules ?? { filters: {}, sort: "added" as const, dir: "desc" as const, limit: null };
  // Une liste dynamique ne contient des envies que si sa règle les demande.
  const pool = rules.filters.owned === "wish" || rules.filters.status === "to-read" ? books : shelved(books);
  const result = sortBooks(filterBooks(pool, rules.filters, ctx), rules.sort, rules.dir, ctx.readingSessions);
  return rules.limit ? result.slice(0, rules.limit) : result;
}

export const unique = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "fr"));

export const activeFilterCount = (f: Filters) =>
  Object.entries(f).filter(([k, v]) => k !== "query" && v !== undefined && v !== "" && v !== false).length;
