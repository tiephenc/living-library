import { bnfQuery, genresFrom, guessFormat, keywords, parseBnf, rank, tidy } from "../../src/data/catalog";
import { describe, expect, it } from "vitest";
import type { Book, Library, ReadingSession } from "../../src/domain/types";
import { bookDefaults } from "../../src/data/actions";
import { mergeCandidates, type Candidate } from "../../src/data/catalog";
import { parseConfig } from "../../src/data/firebase";
import { autoThickness, bookDimensions, packShelves } from "../../src/domain/dimensions";
import { filterBooks, listBooks, shelved, sortBooks } from "../../src/domain/filters";
import { extractIsbn, isValidIsbn, looksMistyped, toIsbn13 } from "../../src/domain/isbn";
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
  it("préfère un auteur en lettres latines, un titre qui donne le tome et une date courte", () => {
    const [r] = mergeCandidates([
      { title: "À l’aube d’une grande aventure", authors: ["尾田栄一郎"], isbn: "9782723433358", publishedDate: "September 1, 2000", genres: [], sources: ["Open Library"] },
      { title: "One Piece, tome 1", authors: ["Eiichirō Oda"], isbn: "9782723433358", genres: [], sources: ["BnF"] },
    ]);
    expect(r).toMatchObject({ title: "One Piece, tome 1", subtitle: "À l’aube d’une grande aventure", authors: ["Eiichirō Oda"], publishedDate: "2000" });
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
  it("tient les envies hors des chiffres et des listes, sauf demande", () => {
    const wish = book({ title: "Envie", owned: false, rating: 5, pageCount: 100, language: "ja" }), owned = book({ title: "En rayon", language: "ja" });
    const l = lib([wish, owned, book({ title: "Emprunté", owned: false, status: "read" })]);
    expect(shelved(l.books).map((x) => x.title)).toEqual(["En rayon", "Emprunté"]);
    expect(computeStats(l)).toMatchObject({ total: 2, owned: 1, wished: 1, rated: 0, averageRating: null });
    expect(filterBooks(l.books, { owned: "wish" }, l)).toEqual([wish]);
    const smart = (filters: object) => listBooks({ id: "l", rev: 1, createdAt: 1, updatedAt: 1, name: "x", description: null, kind: "smart", bookIds: [], rules: { filters, sort: "title", dir: "asc", limit: null }, coverBookId: null, visibility: "normal" }, l.books, l);
    expect(smart({ language: "ja" })).toEqual([owned]);
    expect(smart({ status: "to-read" })).toEqual([owned, wish]);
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

describe("reconnaissance des livres", () => {
  const c = (title: string, author: string, more: Partial<Candidate> = {}): Candidate => ({ title, authors: author ? [author] : [], genres: [], sources: ["Google Books"], ...more });
  it("place le livre avant les ouvrages à son sujet, malgré une faute de frappe", () => {
    const all = [
      c("Camus, L'étranger and La chute", "Rosemarie Jones", { language: "fr", isbn: "9780729300995" }),
      c("L'Étranger d'Albert Camus (Fiche de lecture)", "lePetitLitteraire", { language: "fr" }),
      c("The Stranger", "Albert Camus", { language: "en" }),
      c("L'étranger", "Albert Camus", { language: "fr", isbn: "9782070360024" }),
      c("The Sea Wolf", "Jack London"),
    ];
    for (const q of ["l'etranger camus", "camus l’étranger", "létranger camus", "l'etrangr camus"]) {
      const r = rank(all, q);
      expect(r[0], q).toMatchObject({ title: "L'étranger", authors: ["Albert Camus"] });
      expect(r.map((x) => x.title), q).not.toContain("The Sea Wolf");
    }
  });
  it("propose d'abord l'édition la mieux décrite", () => {
    const [r] = rank(mergeCandidates([c("L'étranger", "Albert Camus", { subtitle: "Albert Camus", language: "fr", isbn: "9782070306022", publishedDate: "2005" }), c("L'étranger", "Albert Camus", { language: "fr", isbn: "9782070360024", publisher: "Gallimard", pageCount: 191 })]), "l'etranger camus");
    expect(r).toMatchObject({ isbn: "9782070360024", publisher: "Gallimard" });
    expect(r!.editions![0]!.subtitle).toBeUndefined();
  });
  it("respecte le numéro de tome et regroupe les éditions", () => {
    const r = rank([c("One Piece, tome 14", "Eiichiro Oda"), c("One Piece - Tome 01", "Eiichiro Oda", { isbn: "9782331009532" }), c("One Piece, tome 1", "Eiichirō Oda", { isbn: "9782723433358", language: "fr" })], "one piece tome 1");
    expect(r[0]!.title).toBe("One Piece, tome 1");
    expect(r[0]!.editions).toHaveLength(1);
    expect(keywords("One Piece T02")).toEqual(["one", "piece", "2"]);
  });
  it("trouve un ISBN dans un texte collé et signale une clé fausse", () => {
    expect(extractIsbn("ISBN : 978-2-07-036002-4 (poche)")).toBe("9782070360024");
    expect(extractIsbn("https://www.example.org/livre/9782070360024/l-etranger")).toBe("9782070360024");
    expect(extractIsbn("207036002X")).toBeNull();
    expect(extractIsbn("1984 orwell")).toBeNull();
    expect(looksMistyped("9782070360025")).toBe(true);
  });
  it("lit une notice de la BnF", () => {
    const dc = (x: string) => `<srw:record><oai_dc:dc xmlns:dc="x">${x}</oai_dc:dc></srw:record>`;
    const [a, b, d] = parseBnf([
      dc("<dc:title>L'étranger ([Éd. pour le] centenaire Albert Camus) Albert Camus</dc:title><dc:creator>Camus, Albert (1913-1960). Auteur du texte</dc:creator><dc:publisher>Gallimard (Paris)</dc:publisher><dc:date>2013</dc:date><dc:description>Collection : Collection Folio ; 2</dc:description><dc:identifier>http://x</dc:identifier><dc:identifier>ISBN 9782070453177</dc:identifier><dc:format>1 vol. (184 p.) ; 18 cm</dc:format><dc:language>fre</dc:language>"),
      dc("<dc:title>One piece party. 1 / Ei Ando ; d'après &quot;One piece&quot;</dc:title><dc:creator>Andō, Ei. Auteur du texte</dc:creator><dc:identifier>ISBN 2723433358</dc:identifier><dc:format>1 vol. (non paginé [ca 179] p.) : ill. ; 18 cm</dc:format>"),
      dc("<dc:title>La horde du contrevent : roman (Nouvelle éd.) Alain Damasio</dc:title><dc:creator>Damasio, Alain (1969-....). Auteur du texte</dc:creator><dc:publisher>la Volte (Clamart)</dc:publisher>"),
    ].join(""));
    expect(a).toMatchObject({ title: "L'étranger", authors: ["Albert Camus"], publisher: "Gallimard", publishedDate: "2013", series: "Folio", pageCount: 184, height: 180, isbn: "9782070453177", language: "fr" });
    expect(b).toMatchObject({ title: "One piece party, tome 1", authors: ["Ei Andō"], isbn: "9782723433358", pageCount: 179 });
    expect(d).toMatchObject({ title: "La horde du contrevent", publisher: "La Volte", genres: ["Roman"] });
    expect(d!.subtitle).toBeUndefined();
    expect(guessFormat(a!)).toEqual({ format: "poche", height: 180, width: 111 });
    expect(bnfQuery("", "9782723433358")).toBe('bib.isbn any "9782723433358 2723433358"');
    expect(bnfQuery("l'etranger camus", null)).toContain('(bib.title all "etranger" and bib.author all "camus")');
  });
});
