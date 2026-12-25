import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { addBook, change, createList, purgeBook, remove, restore, saveNote, saveQuote, saveReview, saveSession, separateWishes, setCover, setStatus, toggleInList, updateBook, WISHES_SINCE } from "../../src/data/actions";
import { applyImport, createBackup, parseBackup, parseLegacy, planImport } from "../../src/data/backup";
import { local, openLocal } from "../../src/data/db";

let n = 0;
beforeEach(() => { openLocal(`test-${++n}`); });
const engine = { cover: async (id: string, size: "full" | "thumb") => (await local().covers.get(id))?.[size] ?? null };
const bytes = (k: number) => new Uint8Array(k).fill(7).buffer;

async function seed() {
  const id = await addBook({ title: "Dune", authors: ["Frank Herbert"], pageCount: 896, isbn: "9780441013593" });
  await setCover(id, { mime: "image/webp", width: 600, height: 900, full: bytes(5000), thumb: bytes(500) });
  await saveSession({ bookId: id, endDate: "2020-01-01", rating: 4 });
  await saveSession({ bookId: id, endDate: "2022-01-01", rating: 4.5 });
  await saveSession({ bookId: id, endDate: "2021-01-01", rating: 2 });
  await saveReview({ bookId: id, title: "Sable", text: "Vaste." });
  await saveQuote({ bookId: id, text: "Une citation.", page: "19" });
  await saveNote({ bookId: id, text: "Une note." });
  const list = await createList({ name: "Préférés" });
  await toggleInList(list, id);
  return id;
}

describe("file d’attente locale", () => {
  it("rend la modification visible aussitôt et ne garde qu’une opération par document", async () => {
    const id = await addBook({ title: "A" });
    await updateBook(id, { rating: 3 });
    await updateBook(id, { rating: 4 });
    expect((await local().entity("books").get(id))?.rating).toBe(4);
    const ops = await local().outbox.toArray();
    expect(ops).toHaveLength(1);
    expect(ops[0]!.patch).toMatchObject({ title: "A", rating: 4 });
  });
  it("garde la valeur de départ de la première modification, pour détecter les conflits", async () => {
    const id = await addBook({ title: "A" });
    await local().outbox.clear();
    await updateBook(id, { title: "B" });
    await updateBook(id, { title: "C" });
    expect((await local().outbox.toArray())[0]).toMatchObject({ patch: { title: "C" }, base: { title: "A" } });
  });
  it("n’altère pas une opération déjà partie", async () => {
    const id = await addBook({ title: "A" });
    const [op] = await local().outbox.toArray();
    await local().outbox.update(op!.seq!, { sent: true });
    await updateBook(id, { title: "B" });
    const ops = await local().outbox.toArray();
    expect(ops).toHaveLength(2);
    expect(ops[1]).toMatchObject({ patch: { title: "B" }, base: { title: "A" } });
  });
  it("n’envoie rien quand rien ne change", async () => {
    const id = await addBook({ title: "A" });
    await local().outbox.clear();
    await updateBook(id, { title: "A", tags: [] });
    expect(await local().outbox.count()).toBe(0);
  });
  it("met la nouvelle couverture en file avant la suppression de l’ancienne", async () => {
    const id = await seed();
    const old = (await local().entity("books").get(id))!.coverId;
    const next = await setCover(id, { mime: "image/webp", width: 600, height: 900, full: bytes(10), thumb: bytes(5) });
    expect((await local().coverOps.toArray()).map((o) => [o.kind, o.coverId])).toEqual([["put", old], ["put", next], ["delete", old]]);
  });
  it("rétablit une note supprimée", async () => {
    const id = await addBook({ title: "A" });
    const note = await saveNote({ bookId: id, text: "précieuse" });
    const copy = (await local().entity("notes").get(note))!;
    await remove("notes", note);
    await restore("notes", copy);
    expect(await local().entity("notes").get(note)).toMatchObject({ text: "précieuse", deleted: false });
  });
});

describe("journal", () => {
  it("garde chaque relecture ; la plus récente donne la note", async () => {
    const id = await seed();
    expect(await local().entity("readingSessions").count()).toBe(3);
    expect(await local().entity("books").get(id)).toMatchObject({ status: "read", rating: 4.5 });
  });
  it("ouvre puis referme une lecture par le statut", async () => {
    const id = await addBook({ title: "x" });
    await setStatus(id, "reading");
    await setStatus(id, "read");
    const all = await local().entity("readingSessions").toArray();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ state: "finished" });
    expect(all[0]!.endDate).toBeTruthy();
  });
});

describe("envies", () => {
  const books = () => local().entity("books");
  const old = (id: string) => books().update(id, { updatedAt: WISHES_SINCE - 1 });
  it("corrige une seule fois les « À lire » d’avant la séparation, sans toucher au reste", async () => {
    const wish = await addBook({ title: "envie" }), again = await addBook({ title: "à relire" }), read = await addBook({ title: "lu", status: "read" }), recent = await addBook({ title: "acheté depuis" });
    await saveSession({ bookId: again, endDate: "2020-01-01" });
    await setStatus(again, "to-read");
    for (const id of [wish, again, read]) await old(id);
    await books().update(recent, { updatedAt: WISHES_SINCE + 1 });
    expect(await separateWishes()).toBe(1);
    expect((await Promise.all([wish, again, read, recent].map((id) => books().get(id)))).map((b) => b!.owned)).toEqual([false, true, true, true]);
    await books().update(wish, { owned: true, updatedAt: WISHES_SINCE + 2 });
    expect(await separateWishes()).toBe(0);
    expect(await books().count()).toBe(4);
  });
  it("une envie commencée ou lue entre dans la bibliothèque", async () => {
    const a = await addBook({ title: "a", owned: false }), b = await addBook({ title: "b", owned: false });
    await setStatus(a, "reading");
    await saveSession({ bookId: b, endDate: "2026-01-01" });
    expect(await books().get(a)).toMatchObject({ status: "reading", owned: true });
    expect(await books().get(b)).toMatchObject({ status: "read", owned: true });
  });
  it("une sauvegarde d’avant la séparation rend ses « À lire » aux envies", async () => {
    await addBook({ title: "envie" });
    const backup = parseBackup((await createBackup(engine)).bytes);
    openLocal(`avant-${n}`);
    await applyImport({ ...backup, exportedAt: new Date(WISHES_SINCE - 1).toISOString() }, "merge");
    expect((await books().toArray())[0]).toMatchObject({ status: "to-read", owned: false });
  });
});

describe("sauvegardes", () => {
  it("restaure tout dans une bibliothèque vide", async () => {
    await seed();
    const from = local();
    const before = await Promise.all((["books", "readingSessions", "reviews", "notes", "quotes", "lists"] as const).map((t) => from.entity(t).toArray()));
    const { bytes: zip, missing } = await createBackup(engine);
    expect(missing).toEqual([]);
    openLocal(`vide-${n}`);
    const plan = await applyImport(parseBackup(zip), "merge");
    expect(plan.added).toHaveLength(1);
    const after = await Promise.all((["books", "readingSessions", "reviews", "notes", "quotes", "lists"] as const).map((t) => local().entity(t).toArray()));
    const strip = (rows: any[]) => rows.map(({ updatedAt: _u, coverId: _c, rev: _r, ...r }) => r).sort((a, b) => a.id.localeCompare(b.id));
    before.forEach((rows, i) => expect(strip(after[i]!)).toEqual(strip(rows)));
    const cover = (await local().covers.toArray())[0]!;
    expect(cover.full!.byteLength).toBe(5000);
    expect((after[0]![0] as { coverId: string }).coverId).toBe(cover.id);
  });
  it("ne duplique ni n’écrase rien lors d’un second import", async () => {
    const id = await seed();
    const { bytes: zip } = await createBackup(engine);
    await updateBook(id, { title: "Dune (annoté)" });
    const plan = await applyImport(parseBackup(zip), "merge");
    expect(plan).toMatchObject({ added: [], duplicates: [], covers: 0 });
    expect(plan.same).toHaveLength(1);
    expect((await local().entity("books").get(id))!.title).toBe("Dune (annoté)");
    expect(await local().entity("readingSessions").count()).toBe(3);
  });
  it("réunit un doublon sans perdre ses lectures ni remplacer un champ rempli", async () => {
    await seed();
    const { bytes: zip } = await createBackup(engine);
    openLocal(`doublon-${n}`);
    const mine = await addBook({ title: "Dune", authors: ["Frank Herbert"], rating: 1 });
    const data = parseBackup(zip);
    expect((await planImport(data)).duplicates).toHaveLength(1);
    await applyImport(data, "merge");
    expect(await local().entity("books").count()).toBe(1);
    expect(await local().entity("books").get(mine)).toMatchObject({ pageCount: 896, rating: 1 });
    expect(await local().entity("readingSessions").where("bookId").equals(mine).count()).toBe(3);
    expect((await local().entity("lists").toArray())[0]!.bookIds).toEqual([mine]);
  });
  it("refuse un fichier étranger", () => { expect(() => parseBackup(new Uint8Array([1, 2, 3]))).toThrow(/sauvegarde/); });
  it("reprend les données de l’ancienne version", () => {
    const b = parseLegacy({
      books: [{ id: "x", title: "Ancien", authors: ["Z"], dims: { height: 200 }, review: "Beau", rating: 4, status: "read", spineColor: "#112233", createdAt: 1, updatedAt: 2, coverId: "c", deletedAt: null }],
      readings: [{ id: "r", bookId: "x", endDate: "2024-01-01", state: "finished", rating: 4, review: "Oui", createdAt: 1, updatedAt: 1 }],
      notes: [{ id: "q", bookId: "x", type: "quote", text: "T", page: "3", tags: [], createdAt: 1, updatedAt: 1 }], lists: [], covers: [{ id: "c", bookId: "x", mime: "image/jpeg" }],
    }, () => new Uint8Array([1]), () => new Uint8Array([2]));
    expect(b.books[0]).toMatchObject({ title: "Ancien", height: 200, coverId: "c" });
    expect(b.reviews[0]).toMatchObject({ text: "Beau", rating: 4 });
    expect(b.readingSessions[0]).toMatchObject({ thoughts: "Oui" });
    expect(b.quotes[0]).toMatchObject({ text: "T", page: "3" });
  });
  it("la suppression définitive emporte tout ce qui dépend du livre", async () => {
    const id = await seed();
    await purgeBook(id);
    for (const t of ["books", "readingSessions", "reviews", "notes", "quotes"] as const) expect((await local().entity(t).toArray()).every((e) => e.deleted)).toBe(true);
    expect((await local().entity("lists").toArray())[0]!.bookIds).toEqual([]);
  });
  it("une valeur undefined devient null, comme l’exige Firestore", async () => {
    const id = await addBook({ title: "A" });
    await change("books", id, { subtitle: undefined, publisher: "P" } as never);
    expect((await local().outbox.toArray())[0]!.patch).toMatchObject({ publisher: "P", subtitle: null });
  });
});
