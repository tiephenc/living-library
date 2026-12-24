import { genresFrom, tidy } from "../../src/data/catalog";
import { describe, expect, it } from "vitest";
import type { Book, Library, ReadingSession } from "../../src/domain/types";
import { bookDefaults } from "../../src/data/actions";
import { mergeCandidates } from "../../src/data/catalog";
import { parseConfig } from "../../src/data/firebase";
import { autoThickness, bookDimensions, packShelves } from "../../src/domain/dimensions";
import { filterBooks, listBooks, sortBooks } from "../../src/domain/filters";
import { isValidIsbn, toIsbn13 } from "../../src/domain/isbn";
import { computeStats, yearReport } from "../../src/domain/stats";

let n = 0;
const book = (data: Partial<Book> & { title: string }): Book => ({ ...bookDefaults(data), id: `b${++n}`, rev: 1, createdAt: n, updatedAt: n, ...data });
const session = (bookId: string, endDate: string | null, extra: Partial<ReadingSession> = {}): ReadingSession => ({ id: `s${++n}`, rev: 1, createdAt: n, updatedAt: n, bookId, startDate: null, endDate, state: "finished", rating: null, thoughts: null, ...extra });
const lib = (books: Book[], extra: Partial<Library> = {}): Library => ({ books, readingSessions: [], reviews: [], notes: [], quotes: [], lists: [], collections: [], ...extra });

describe("dimensions", () => {
  it("l’épaisseur suit le nombre de pages, avec des bornes", () => {
    const [a, b, c] = [100, 300, 800].map((p) => autoThickness(p, "broche")) as [number, number, number];
    expect(a).toBeLessThan(b); expect(b).toBeLessThan(c); expect(c).toBeGreaterThan(a * 4);
    expect(autoThickness(1, "poche")).toBe(5);
    expect(autoThickness(20000, "beau")).toBe(90);
  });
  it("les dimensions manuelles l’emportent, dans les bornes", () => {
    expect(bookDimensions(book({ title: "x", height: 250, thickness: 999 }))).toEqual({ height: 250, width: 140, thickness: 90 });
  });
  it("mille livres se rangent sans perte ni débordement", () => {
    const books = Array.from({ length: 1000 }, (_, i) => book({ title: `L${i}`, pageCount: 60 + ((i * 37) % 1200), orientation: i % 9 ? "spine" : i % 2 ? "flat" : "face" }));
    const rows = packShelves(books, 339, 0.78);
    expect(rows.flat().flatMap((x) => x.books)).toHaveLength(1000);
    for (const r of rows) expect(r.reduce((w, x) => w + x.width, 0)).toBeLessThanOrEqual(339);
  });
});

describe("isbn et catalogues", () => {
  it("vérifie les clés de contrôle", () => {
    expect(isValidIsbn("978-2-07-036024-5")).toBe(false);
    expect(isValidIsbn("9780441013593")).toBe(true);
    expect(toIsbn13("0441013597")).toBe("9780441013593");
  });
  it("réunit les réponses de deux catalogues", () => {
    const r = mergeCandidates([
      { title: "Dune", authors: ["Frank Herbert"], isbn: "9780441013593", genres: [], sources: ["Open Library"] },
      { title: "Dune", authors: ["Frank Herbert"], isbn: "9780441013593", genres: ["Fiction"], pageCount: 896, sources: ["Google Books"] },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ pageCount: 896, genres: ["Fiction"], sources: ["Open Library", "Google Books"] });
  });
  it("lit la configuration Firebase collée depuis la console", () => {
    expect(parseConfig('const firebaseConfig = {\n apiKey: "AIza",\n authDomain: "x.firebaseapp.com",\n projectId: "x",\n appId: "1:2:web:3"\n};')).toMatchObject({ apiKey: "AIza", projectId: "x", appId: "1:2:web:3" });
    expect(parseConfig('{"apiKey":"k","projectId":"p","appId":"a"}')).toEqual({ apiKey: "k", projectId: "p", appId: "a" });
    expect(parseConfig("")).toBeNull();
  });
});

describe("recherche, tris et statistiques", () => {
  const a = book({ title: "L’Étranger", authors: ["Albert Camus"], rating: 4, pageCount: 186, language: "fr", status: "read", genres: ["Roman"], publishedDate: "1942" });
  const b = book({ title: "Kafka sur le rivage", authors: ["Haruki Murakami"], rating: 4.5, pageCount: 640, language: "ja" });
  const c = book({ title: "Cœur cousu", status: "read" });
  const data = lib([a, b, c], {
    quotes: [{ id: "q", rev: 1, createdAt: 1, updatedAt: 1, bookId: b.id, text: "La tempête de sable", page: "9", date: "2025-01-01", tags: [], comment: null }],
    readingSessions: [session(a.id, "2025-01-10", { rating: 3 }), session(a.id, "2025-02-10", { rating: 5 }), session(b.id, null, { state: "reading" })],
  });
  it("cherche sans accents ni apostrophes typographiques, citations comprises", () => {
    expect(filterBooks(data.books, { query: "l'etranger CAMUS" }, data)).toEqual([a]);
    expect(filterBooks(data.books, { query: "tempete" }, data)).toEqual([b]);
    expect(filterBooks(data.books, { query: "coeur" }, data)).toEqual([c]);
  });
  it("combine les filtres", () => {
    expect(filterBooks(data.books, { language: "fr", minRating: 4, maxPages: 200, publishedTo: 1950, readYear: 2025 }, data)).toEqual([a]);
    expect(filterBooks(data.books, { language: "fr", minRating: 4.5 }, data)).toEqual([]);
  });
  it("place les valeurs absentes à la fin dans les deux sens", () => {
    expect(sortBooks(data.books, "rating", "desc")).toEqual([b, a, c]);
    expect(sortBooks(data.books, "rating", "asc")).toEqual([a, b, c]);
  });
  it("évalue une liste dynamique", () => {
    expect(listBooks({ id: "l", rev: 1, createdAt: 1, updatedAt: 1, name: "Japon", description: null, kind: "smart", bookIds: [], rules: { filters: { language: "ja" }, sort: "rating", dir: "desc", limit: null }, coverBookId: null, visibility: "normal" }, data.books, data)).toEqual([b]);
  });
  it("distingue livres lus et lectures", () => {
    const s = computeStats(data);
    expect(s).toMatchObject({ total: 3, read: 2, readings: 2, rereadings: 1, pagesRead: 372, withoutPages: 1, undated: 1 });
    const y = yearReport(data, 2025);
    expect(y).toMatchObject({ readings: 2, pages: 372, average: 4, discoveries: ["Albert Camus"] });
    expect(y.books).toHaveLength(1);
    expect(y.best).toEqual([{ book: a, rating: 5 }]);
    expect(yearReport(data, 2024).average).toBeNull();
  });
  it("filtre mille livres en quelques millisecondes", () => {
    const books = Array.from({ length: 1000 }, (_, i) => book({ title: `Titre ${i}`, authors: [`Auteur ${i % 90}`], description: "mot ".repeat(120) }));
    const l = lib(books), t = performance.now();
    expect(filterBooks(books, { query: "titre 77" }, l).length).toBeGreaterThan(0);
    expect(performance.now() - t).toBeLessThan(400);
  });
});

describe("notices des catalogues", () => {
  it("nettoie la ponctuation et traduit les genres courants, sans doublon", () => {
    expect(tidy("Pays de neige =")).toBe("Pays de neige");
    expect(tidy("[Librairie Générale Française]")).toBe("Librairie Générale Française");
    expect(genresFrom(["Fiction", "Fiction, general", "Murder", "Philosophy"])).toEqual(["Roman", "Philosophie"]);
  });
});
