import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { Bytes, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, setLogLevel, updateDoc, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { bookDefaults } from "../../src/data/actions";

let env: RulesTestEnvironment;
let alice: Firestore, bob: Firestore, nobody: Firestore;
const meta = (rev = 1) => ({ rev, createdAt: 1, updatedAt: serverTimestamp(), updatedBy: "Test", deleted: false, applied: ["op"] });
const book = (over = {}, rev = 1) => ({ ...bookDefaults({ title: "Dune" }), ...meta(rev), ...over });
const cover = (size: number, over = {}) => ({ bookId: "b", mime: "image/webp", width: 600, height: 900, size, bytes: Bytes.fromUint8Array(new Uint8Array(size)), createdAt: serverTimestamp(), ...over });
const mine = (path: string) => doc(alice, `users/alice/${path}`);

beforeAll(async () => {
  setLogLevel("silent");
  env = await initializeTestEnvironment({ projectId: "demo-living-library-rules", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  const at = (uid?: string) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore() as unknown as Firestore;
  alice = at("alice"); bob = at("bob"); nobody = at();
});

describe("cloisonnement", () => {
  it("le propriétaire lit et écrit", async () => {
    await assertSucceeds(setDoc(mine("books/b"), book()));
    await assertSucceeds(getDoc(mine("books/b")));
    await assertSucceeds(getDocs(collection(alice, "users/alice/books")));
  });
  it("un autre compte et un visiteur n’accèdent à rien", async () => {
    await assertSucceeds(setDoc(mine("books/b"), book()));
    for (const db of [bob, nobody]) {
      await assertFails(getDoc(doc(db, "users/alice/books/b")));
      await assertFails(getDocs(collection(db, "users/alice/books")));
      await assertFails(setDoc(doc(db, "users/alice/books/c"), book()));
      await assertFails(getDoc(doc(db, "users/alice/coverAssets/c")));
      await assertFails(deleteDoc(doc(db, "users/alice/coverAssets/c")));
    }
  });
  it("aucune collection imprévue n’est ouverte", async () => {
    await assertFails(setDoc(mine("autre/x"), { a: 1 }));
    await assertFails(setDoc(doc(alice, "public/x"), { a: 1 }));
    await assertFails(getDoc(doc(alice, "users/alice")));
  });
});

describe("versions", () => {
  it("exige une version suivante et l’heure du serveur", async () => {
    await assertFails(setDoc(mine("books/b"), book({}, 2)));
    await assertSucceeds(setDoc(mine("books/b"), book()));
    await assertFails(setDoc(mine("books/b"), book({}, 1)));
    await assertFails(setDoc(mine("books/b"), book({}, 3)));
    await assertFails(setDoc(mine("books/b"), book({ updatedAt: new Date() }, 2)));
    await assertSucceeds(setDoc(mine("books/b"), book({ rating: 4.5 }, 2)));
  });
  it("accepte une marque de suppression, refuse l’effacement brutal", async () => {
    await assertSucceeds(setDoc(mine("books/b"), book()));
    await assertFails(deleteDoc(mine("books/b")));
    await assertSucceeds(setDoc(mine("books/b"), { ...meta(2), deleted: true }));
  });
});

describe("validation", () => {
  it.each([
    ["note hors échelle", { rating: 6 }], ["quart d’étoile", { rating: 3.25 }], ["titre vide", { title: "" }], ["titre numérique", { title: 4 }], ["statut inconnu", { status: "lu" }],
    ["champ inconnu", { pirate: true }], ["couleur invalide", { spineColor: "red" }], ["tags non listés", { tags: "a" }], ["pages négatives", { pageCount: -2 }],
  ])("refuse : %s", async (_n, over) => { await assertFails(setDoc(mine("books/b"), book(over))); });
  it("refuse un champ manquant", async () => { const { status: _s, ...rest } = book(); await assertFails(setDoc(mine("books/b"), rest)); });
  it("valide notes, citations, critiques, lectures, listes, collections, conflits et préférences", async () => {
    const m = meta();
    await assertSucceeds(setDoc(mine("notes/n"), { ...m, bookId: "b", kind: "idea", text: "x", page: null, date: "2026-01-01", tags: [] }));
    await assertFails(setDoc(mine("notes/m"), { ...m, bookId: "b", kind: "autre", text: "x", page: null, date: "2026-01-01", tags: [] }));
    await assertSucceeds(setDoc(mine("quotes/q"), { ...m, bookId: "b", text: "x", page: "3", date: "2026-01-01", tags: [], comment: null }));
    await assertSucceeds(setDoc(mine("reviews/r"), { ...m, bookId: "b", sessionId: null, title: null, text: "", date: "2026-01-01", rating: 0.5, tags: [], hidden: false }));
    await assertSucceeds(setDoc(mine("readingSessions/s"), { ...m, bookId: "b", startDate: null, endDate: "2026-01-01", state: "finished", rating: null, thoughts: null }));
    await assertSucceeds(setDoc(mine("lists/l"), { ...m, name: "L", description: null, kind: "manual", bookIds: ["b"], rules: null, coverBookId: null, visibility: "home" }));
    await assertSucceeds(setDoc(mine("collections/c"), { ...m, name: "C", description: null, color: "#112233", plant: 1 }));
    await assertSucceeds(setDoc(mine("conflicts/k"), { ...m, coll: "books", entityId: "b", field: "rating", label: "Dune", mine: 4, theirs: 5, mineBy: "a", theirsBy: "b" }));
    await assertSucceeds(setDoc(mine("preferences/main"), { ...m, theme: "night" }));
    await assertFails(setDoc(mine("preferences/autre"), { ...m, theme: "night" }));
  });
});

describe("couvertures", () => {
  it("accepte 400 Ko, refuse au-delà", async () => {
    await assertSucceeds(setDoc(mine("coverAssets/a"), cover(400 * 1024)));
    await assertFails(setDoc(mine("coverAssets/b"), cover(400 * 1024 + 1)));
    await assertFails(setDoc(mine("coverThumbs/b"), cover(48 * 1024 + 1)));
  });
  it("refuse un autre type, une taille mensongère ou du texte", async () => {
    await assertFails(setDoc(mine("coverAssets/a"), cover(100, { mime: "image/svg+xml" })));
    await assertFails(setDoc(mine("coverAssets/a"), cover(100, { size: 5 })));
    await assertFails(setDoc(mine("coverAssets/a"), cover(100, { bytes: "AAAA" })));
  });
  it("le propriétaire peut supprimer une ancienne couverture", async () => {
    await assertSucceeds(setDoc(mine("coverAssets/a"), cover(100)));
    await assertFails(updateDoc(mine("coverAssets/a"), { bytes: Bytes.fromUint8Array(new Uint8Array(500_000)) }));
    await assertSucceeds(deleteDoc(mine("coverAssets/a")));
  });
});
