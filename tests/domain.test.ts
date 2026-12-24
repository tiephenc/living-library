import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { autoThickness, bookDimensions } from "../src/lib/domain/dimensions";
import { isValidIsbn, toIsbn13 } from "../src/lib/domain/isbn";
import { filterBooks, listBooks, sortBooks } from "../src/lib/domain/filters";
import { BAY_INNER, buildRooms, layoutRoom, locateBook } from "../src/lib/domain/rooms";
import { computeStats, yearReport } from "../src/lib/domain/stats";
import { mergeCandidates } from "../src/lib/bibliography";
import { applyImport, createBackup, findDuplicates, parseBackup } from "../src/lib/backup";
import { db, LibraryDB } from "../src/lib/store/db";
import { addBook, createList, newBook, purgeBook, saveCover, saveNote, saveReading, setStatus, toggleInList, updateBook } from "../src/lib/store/actions";
import type { Book, Library } from "../src/lib/types";

const lib = (books: Book[], extra: Partial<Library> = {}): Library => ({ books, readings: [], notes: [], lists: [], ...extra });
const many = (n: number) => Array.from({ length: n }, (_, i) => newBook({ title: `Livre ${i}`, authors: [`Auteur ${i % 30}`], pageCount: 100 + (i % 7) * 100 }));

describe("dimensions", () => {
  it("l’épaisseur dépend du nombre de pages", () => {
    expect(autoThickness(800, "broche")).toBeGreaterThan(autoThickness(100, "broche") * 4);
  });
  it("respecte les dimensions manuelles et borne les valeurs aberrantes", () => {
    const b = newBook({ title: "x", pageCount: 100, dims: { height: 250, thickness: 999 } });
    expect(bookDimensions(b)).toEqual({ height: 250, width: 140, thickness: 90 });
  });
});

describe("isbn et sources", () => {
  it("valide les clés de contrôle", () => {
    expect(isValidIsbn("978-2-07-036024-5")).toBe(false);
    expect(isValidIsbn("9780441013593")).toBe(true);
    expect(isValidIsbn("0441013597")).toBe(true);
    expect(toIsbn13("0441013597")).toBe("9780441013593");
  });
  it("fusionne les réponses de deux catalogues", () => {
    const merged = mergeCandidates([
      { title: "Dune", authors: ["Frank Herbert"], isbn: "9780441013593", genres: [], covers: ["a"], source: "Open Library" },
      { title: "Dune", authors: ["Frank Herbert"], isbn: "9780441013593", genres: ["Fiction"], covers: ["b"], pageCount: 896, source: "Google Books" },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ pageCount: 896, genres: ["Fiction"], covers: ["a", "b"] });
  });
});

describe("croissance de la maison", () => {
  const measure = (n: number) => {
    const rooms = buildRooms(lib(many(n)));
    const wings = rooms.filter((r) => r.kind === "library");
    return { wings: wings.length, layouts: wings.map(layoutRoom), rooms };
  };
  it("grandit avec la collection", () => {
    const small = measure(10), mid = measure(100), big = measure(500), huge = measure(1200);
    expect(small.layouts[0].bays).toHaveLength(2);
    expect(mid.layouts[0].tiers).toBe(1);
    expect(big.layouts[0].bays.length).toBeGreaterThanOrEqual(4);
    expect(big.layouts[0].tiers).toBe(2);
    expect(huge.wings).toBe(3);
  });
  it("place chaque livre une fois, sans débordement ni chevauchement, sans réduire les épaisseurs", () => {
    for (const layout of measure(1200).layouts) {
      const ends = new Map<string, number>();
      for (const p of layout.placements) {
        const key = `${p.bay}:${p.shelf}`;
        expect(p.x - p.w / 2).toBeGreaterThanOrEqual((ends.get(key) ?? -BAY_INNER / 2) - 1e-9);
        expect(p.x + p.w / 2).toBeLessThanOrEqual(BAY_INNER / 2 + 1e-9);
        ends.set(key, p.x + p.w / 2);
        expect(p.w).toBeCloseTo(bookDimensions(p.book).thickness / 1000, 6);
      }
    }
    expect(measure(1200).layouts.reduce((n, l) => n + l.placements.length, 0)).toBe(1200);
  });
  it("n’ouvre les pièces thématiques que lorsqu’elles ont du sens et exclut les souhaits", () => {
    const books = [newBook({ title: "A", favorite: true }), newBook({ title: "B", owned: false })];
    const rooms = buildRooms(lib(books));
    expect(rooms.map((r) => r.kind)).toEqual(["hall", "library", "salon", "new"]);
    expect(locateBook(rooms, books[0].id)?.label).toContain("travée 1");
    expect(locateBook(rooms, books[1].id)).toBeNull();
  });
});

describe("recherche, tri et statistiques", () => {
  const a = newBook({ title: "L’Étranger", authors: ["Albert Camus"], rating: 4, pageCount: 186, language: "fr", status: "read" });
  const b = newBook({ title: "Kafka sur le rivage", authors: ["Haruki Murakami"], rating: 4.5, pageCount: 640, language: "ja" });
  const c = newBook({ title: "Sans note", pageCount: null });
  const data = lib([a, b, c], {
    notes: [{ id: "n", bookId: b.id, type: "quote", text: "La tempête de sable", tags: [], createdAt: 1, updatedAt: 1 }],
    readings: [1, 2].map((i) => ({ id: `r${i}`, bookId: a.id, state: "finished" as const, endDate: `2025-0${i}-10`, rating: 3 + i / 2, createdAt: i, updatedAt: i })),
  });
  it("cherche sans accents dans plusieurs champs, notes comprises", () => {
    expect(filterBooks(data.books, { query: "etranger camus" }, data)).toEqual([a]);
    expect(filterBooks(data.books, { query: "tempete" }, data)).toEqual([b]);
  });
  it("trie avec les valeurs absentes à la fin", () => {
    expect(sortBooks(data.books, "rating", "desc").map((x) => x.id)).toEqual([b.id, a.id, c.id]);
    expect(sortBooks(data.books, "rating", "asc").map((x) => x.id)).toEqual([a.id, b.id, c.id]);
  });
  it("évalue les listes dynamiques", () => {
    const list = { id: "l", name: "Japon", kind: "smart" as const, bookIds: [], exposed: false, createdAt: 1, updatedAt: 1, rules: { filters: { language: "ja" }, sort: "rating" as const, dir: "desc" as const } };
    expect(listBooks(list, data.books, data)).toEqual([b]);
  });
  it("compte les relectures", () => {
    expect(computeStats(data)).toMatchObject({ owned: 3, read: 1, pagesRead: 372 });
    expect(yearReport(data, 2025)).toMatchObject({ count: 2, pages: 372 });
  });
});

describe("persistance et sauvegardes", () => {
  beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); });

  async function seed() {
    const book = await addBook({ title: "Dune", authors: ["Frank Herbert"], pageCount: 896, isbn: "9780441013593" });
    const bytes = new Uint8Array([255, 216, 1, 2, 3]).buffer;
    await saveCover(book.id, { mime: "image/jpeg", full: bytes, thumb: bytes, original: bytes });
    await saveReading({ bookId: book.id, endDate: "2020-01-01", rating: 4 });
    await saveReading({ bookId: book.id, endDate: "2022-01-01", rating: 4.5 });
    await saveReading({ bookId: book.id, endDate: "2021-01-01", rating: 2 });
    await saveNote({ bookId: book.id, type: "quote", text: "La peur tue l’esprit.", page: "19" });
    const list = await createList({ name: "Favoris" });
    await toggleInList(list.id, book.id);
    return book.id;
  }

  it("conserve des lectures distinctes ; la plus récente donne la note", async () => {
    const id = await seed();
    expect(await db.readings.count()).toBe(3);
    expect(await db.books.get(id)).toMatchObject({ status: "read", rating: 4.5 });
  });
  it("ouvre puis clôt une lecture via le statut", async () => {
    const { id } = await addBook({ title: "x" });
    await setStatus(id, "reading");
    await setStatus(id, "read");
    const all = await db.readings.toArray();
    expect(all).toHaveLength(1);
    expect(all[0].state).toBe("finished");
    expect(all[0].endDate).toBeTruthy();
  });
  it("survit à la fermeture de la base", async () => {
    const id = await seed();
    db.close();
    await db.open();
    expect((await db.books.get(id))?.title).toBe("Dune");
  });
  it("restaure fidèlement une sauvegarde dans une base vide", async () => {
    await seed();
    const zip = await createBackup();
    const other = new LibraryDB(`restore-${Math.random()}`);
    await applyImport(parseBackup(zip), { mode: "merge", duplicates: "keep" }, other);
    for (const table of ["books", "readings", "notes", "lists"] as const)
      expect(await other[table].toArray()).toEqual(await db[table].toArray());
    const [x, y] = [await other.covers.toArray(), await db.covers.toArray()];
    expect(new Uint8Array(x[0].full)).toEqual(new Uint8Array(y[0].full));
    expect(new Uint8Array(x[0].original!)).toEqual(new Uint8Array(y[0].original!));
    await other.delete();
  });
  it("réimporter ne duplique rien et n’écrase pas une modification plus récente", async () => {
    const id = await seed();
    const data = parseBackup(await createBackup());
    await new Promise((r) => setTimeout(r, 5));
    await updateBook(id, { title: "Dune (annoté)" });
    const report = await applyImport(data, { mode: "merge", duplicates: "keep" });
    expect(report).toMatchObject({ added: 0, kept: 1 });
    expect((await db.books.get(id))?.title).toBe("Dune (annoté)");
    expect(await db.readings.count()).toBe(3);
  });
  it("détecte les doublons et les réunit sans rien perdre", async () => {
    await seed();
    const data = parseBackup(await createBackup());
    await Promise.all(db.tables.map((t) => t.clear()));
    const mine = await addBook({ title: "Dune", authors: ["Frank Herbert"] });
    expect(findDuplicates([mine], data.books).size).toBe(1);
    const report = await applyImport(data, { mode: "merge", duplicates: "merge" });
    expect(report.merged).toBe(1);
    expect(await db.books.count()).toBe(1);
    expect(await db.books.get(mine.id)).toMatchObject({ pageCount: 896 });
    expect(await db.readings.where("bookId").equals(mine.id).count()).toBe(3);
    expect(await db.covers.where("bookId").equals(mine.id).count()).toBe(1);
  });
  it("refuse un fichier étranger et la purge nettoie tout", async () => {
    expect(() => parseBackup(new Uint8Array([1, 2, 3]))).toThrow(/sauvegarde/);
    const id = await seed();
    await purgeBook(id);
    expect([await db.books.count(), await db.covers.count(), await db.readings.count(), await db.notes.count()]).toEqual([0, 0, 0, 0]);
    expect((await db.lists.toArray())[0].bookIds).toEqual([]);
  });
});
