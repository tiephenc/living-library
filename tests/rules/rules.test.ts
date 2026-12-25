import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { Bytes, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, setLogLevel, updateDoc, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { bookDefaults } from "../../src/data/actions";
import { albumDefaults, listenDefaults, recordDefaults } from "../../music/src/data/actions";
import { titleDefaults, viewingDefaults } from "../../cinema/src/data/actions";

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
  it("accepte un livre dont tous les champs sont remplis (limite de 1 000 opérations par écriture)", async () => {
    await assertSucceeds(setDoc(mine("books/b"), book({
      subtitle: "Le Cycle", authors: ["Frank Herbert"], publisher: "Pocket", publishedDate: "2012", pageCount: 928, isbn: "9782266233200", language: "fr", genres: ["SF"], series: "Dune", description: "Du sable.",
      rating: 4.5, tags: ["a"], collectionIds: ["c"], height: 177, width: 108, thickness: 38, coverId: "c", coverBytes: 90_000, remoteCover: "https://covers.openlibrary.org/b/id/1-L.jpg", remoteCoverSource: "Open Library", trashedAt: 1766600000000, log: [{ at: 1, by: "T", prev: {} }],
    })));
  });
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

describe("The Living Cinema", () => {
  const title = (over = {}, rev = 1) => ({ ...titleDefaults({ kind: "film", title: "Ran" }), ...meta(rev), ...over });
  const full = {
    screenTitles: title({ kind: "series", year: 1985, people: ["Akira Kurosawa"], poster: "https://image.tmdb.org/t/p/w500/x.jpg", tmdbId: 11645, imdbId: "tt0089881", tvdbId: 1, tvmazeId: 2, originalTitle: "乱", overview: "Un roi.", country: "Japon", runtime: 50, backdrop: "https://image.tmdb.org/t/p/w1280/x.jpg", nextAir: { s: 1, e: 2, date: null, name: null }, trashedAt: 1766600000000, rating: 4.5, seasons: [{ n: 1, count: 10 }], lastAired: { s: 1, e: 1, date: "2026-01-01", name: "Un" }, seen: ["1:1:2026-01-01"], book: { id: "b", title: "Le Roi Lear", author: "Shakespeare" }, known: ["letterboxd", "bingers"], disc: "dvd", refreshedAt: 1766600000000 }),
    viewings: { ...viewingDefaults({ titleId: "t", date: "2026-01-01", rating: 4, known: ["letterboxd"] }), ...meta() },
    screenLists: { name: "Pluie", description: null, titleIds: ["t"], watchlist: true, visibility: "home", ...meta() },
    screenNotes: { titleId: "t", kind: "quote", text: "Le vent.", time: "01:02", date: "2026-01-01", tags: [], ...meta() },
  };
  it("accepte des fiches complètes, réservées à leur propriétaire", async () => {
    for (const [c, d] of Object.entries(full)) {
      await assertSucceeds(setDoc(mine(`${c}/x`), d));
      for (const db of [bob, nobody]) { await assertFails(getDoc(doc(db, `users/alice/${c}/x`))); await assertFails(setDoc(doc(db, `users/alice/${c}/y`), d)); }
      await assertFails(deleteDoc(mine(`${c}/x`)));
      await assertSucceeds(setDoc(mine(`${c}/x`), { ...meta(2), deleted: true }));
    }
  });
  it("garde de la marge sous la limite de 1 000 opérations par écriture", async () => {
    // Cent comparaisons de plus ne doivent pas faire refuser une fiche complète.
    const rules = readFileSync("firestore.rules", "utf8").replace("&& x.seasons is list && x.seen is list && services(x.known);\n    }", `&& x.seasons is list && x.seen is list && services(x.known)${" && pad()".repeat(10)};\n    }\n    function pad() { return ${Array(10).fill("1 == 1").join(" && ")}; }`);
    const tight = await initializeTestEnvironment({ projectId: "demo-living-library-marge", firestore: { rules, host: "127.0.0.1", port: 8080 } });
    await tight.clearFirestore();
    const db = tight.authenticatedContext("alice").firestore() as unknown as Firestore;
    await assertSucceeds(setDoc(doc(db, "users/alice/screenTitles/x"), full.screenTitles));
    await tight.cleanup();
  });
  it("accepte un disque connu, refuse un autre format", async () => {
    await assertSucceeds(setDoc(mine("screenTitles/x"), { ...full.screenTitles, disc: "bluray" })); await assertSucceeds(setDoc(mine("screenTitles/y"), { ...full.screenTitles, disc: null }));
    await assertFails(setDoc(mine("screenTitles/z"), { ...full.screenTitles, disc: "vhs" }));
  });
  it("accepte la note d’un épisode, et un visionnage antérieur à ce champ", async () => {
    const { episode: _e, ...before } = full.viewings;
    await assertSucceeds(setDoc(mine("viewings/avant"), before));
    await assertSucceeds(setDoc(mine("viewings/ep"), { ...full.viewings, season: 1, episode: 3, review: "La grotte." }));
    await assertFails(setDoc(mine("viewings/faux"), { ...full.viewings, season: 1, episode: "trois" }));
  });
  it("accepte les préférences sous le seul nom « main »", async () => {
    const p = { displayName: null, theme: "night", motion: "auto", sort: "added", dir: "desc", yearlyGoal: 50, tmdbKey: "abc", letterboxdUser: "T1EPHEN", ...meta() };
    await assertSucceeds(setDoc(mine("screenPreferences/main"), p));
    await assertFails(setDoc(mine("screenPreferences/autre"), p));
    await assertFails(getDoc(doc(bob, "users/alice/screenPreferences/main")));
  });
  it.each([["genre inconnu", { kind: "livre" }], ["statut inconnu", { status: "lu" }], ["quart d’étoile", { rating: 3.25 }], ["affiche non sécurisée", { poster: "http://x.y/z.jpg" }], ["service inconnu", { known: ["autre"] }], ["champ inconnu", { pirate: 1 }], ["titre vide", { title: "" }]])("refuse : %s", async (_n, over) => { await assertFails(setDoc(mine("screenTitles/t"), title(over))); });
});

describe("The Living Records", () => {
  const album = (over = {}, rev = 1) => ({ ...albumDefaults({ title: "Kind of Blue", artists: ["Miles Davis"], cover: "https://coverartarchive.org/release-group/x/front-500", rating: 4.5, tracks: [{ title: "So What", seconds: 562, disc: 1 }], marks: ["5|so what"], book: { id: "b", title: "L", author: null } }), ...meta(rev), ...over });
  const full = {
    musicAlbums: album(), musicListens: { ...listenDefaults({ albumId: "a", rating: 4, review: "Nuit." }), ...meta() }, musicRecords: { ...recordDefaults({ albumId: "a", price: 24.9 }), ...meta() },
    musicLists: { name: "Pluie", description: null, albumIds: ["a"], visibility: "home", ...meta() },
  };
  it("accepte des fiches complètes, réservées à leur propriétaire", async () => {
    for (const [c, d] of Object.entries(full)) {
      await assertSucceeds(setDoc(mine(`${c}/x`), d));
      for (const db of [bob, nobody]) { await assertFails(getDoc(doc(db, `users/alice/${c}/x`))); await assertFails(setDoc(doc(db, `users/alice/${c}/y`), d)); }
      await assertFails(setDoc(mine(`${c}/x`), d)); // même version : écriture périmée
      await assertFails(deleteDoc(mine(`${c}/x`)));
      await assertSucceeds(setDoc(mine(`${c}/x`), { ...meta(2), deleted: true }));
    }
  });
  it("laisse les champs évoluer sans republier les règles", async () => { await assertSucceeds(setDoc(mine("musicAlbums/x"), album({ mood: "calme" }))); });
  it("accepte les préférences sous le seul nom « main »", async () => {
    await assertSucceeds(setDoc(mine("musicPreferences/main"), { theme: "night", ...meta() }));
    await assertFails(setDoc(mine("musicPreferences/autre"), { theme: "night", ...meta() }));
  });
  it.each([["statut inconnu", { status: "lu" }], ["quart d’étoile", { rating: 3.25 }], ["pochette non sécurisée", { cover: "http://x.y/z.jpg" }], ["titre vide", { title: "" }]])("refuse un album avec %s", async (_n, over) => { await assertFails(setDoc(mine("musicAlbums/x"), album(over))); });
});
