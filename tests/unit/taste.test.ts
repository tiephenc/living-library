import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appreciation, buildTaste, favoriteThemes, gather, recommend, themesOf, usualRating, type Candidate, type Liked } from "../../src/domain/taste";
import { bookDefaults } from "../../src/data/actions";
import { openLocal } from "../../src/data/db";
import { likedBooks, readSkipped, skip, sweep } from "../../src/data/discover";
import { bookKey, fromOpenLibrary, ownedBooks, tellingSubjects } from "../../src/data/discover-books";
import { latinName } from "../../src/data/catalog";
import { suggestTmdb, titleKey } from "../../cinema/src/data/discover";

const now = Date.now();
const like = (o: Partial<Liked>): Liked => ({ medium: "book", id: o.title ?? "x", title: "x", people: [], genres: [], rating: null, favorite: false, state: "done", at: now, ...o });
const idea = (o: Partial<Candidate<null>>): Candidate<null> => ({ key: o.title ?? "x", item: null, title: "x", people: [], genres: [], image: null, year: null, score: null, votes: 0, fresh: false, whys: [{ text: "essai", weight: 0.3, from: o.title ?? "x" }], ...o });
const options = { have: () => false, skipped: new Set<string>(), day: "2026-12-25" };

describe("goûts", () => {
  it("rapproche les genres des livres, des films et des albums", () => {
    expect(themesOf(["Science-fiction"])).toEqual(themesOf(["Science-Fiction"]));
    expect(themesOf(["Science-Fiction & Fantastique"])).toEqual(["sf", "fantasy"]);
    expect(themesOf(["Mystère"])).toEqual(["crime"]);
    expect(themesOf(["Roman"])).toEqual([]);
  });
  it("lit une note selon les habitudes de chacun", () => {
    const severe = [2, 2, 2.5, 3, 2, 2, 2.5, 3.5].map((rating) => like({ rating })), kind = [4.5, 5, 4.5, 5, 4, 4.5, 5, 3.5].map((rating) => like({ rating }));
    const same = like({ rating: 3.5 });
    expect(appreciation(same, usualRating(severe))).toBeGreaterThan(0.6);
    expect(appreciation(same, usualRating(kind))).toBeLessThan(0);
  });
  it("tient compte des mauvaises notes et des abandons", () => {
    const t = buildTaste([like({ title: "a", genres: ["Policier"], rating: 5 }), like({ title: "b", genres: ["Romance"], rating: 1 }), like({ title: "c", genres: ["Horreur"], state: "dropped" })], ["book"]);
    expect(favoriteThemes(t).map((x) => x.key)).toEqual(["crime"]);
    expect(t.themes.get("romance")).toBeLessThan(0);
    expect(t.themes.get("horror")).toBeLessThan(0);
    expect(t.loved.map((x) => x.like.title)).toEqual(["a"]);
  });
  it("écoute les autres collections, moins que celle du moment", () => {
    const t = buildTaste([like({ title: "livre", genres: ["Poésie"], rating: 5 }), like({ title: "film", medium: "film", genres: ["Science-Fiction"], rating: 5 })], ["book"]);
    expect(t.themes.get("sf")).toBeGreaterThan(0.12);
    expect(t.themes.get("sf")!).toBeLessThan(t.themes.get("poetry")!);
  });
});

describe("classement", () => {
  const t = buildTaste([like({ title: "Dune", people: ["Frank Herbert"], genres: ["Science-fiction"], rating: 5 }), like({ title: "Navet", people: ["Jean Tiède"], genres: ["Romance"], rating: 0.5 })], ["book"]);
  it("préfère les personnes et les genres aimés, écarte le reste", () => {
    const r = recommend([idea({ title: "Tiède 2", people: ["Jean Tiède"], genres: ["Romance"] }), idea({ title: "Neutre" }), idea({ title: "Le Messie de Dune", people: ["Frank Herbert"], genres: ["Science-fiction"] })], t, options);
    expect(r[0]!.title).toBe("Le Messie de Dune");
    expect(r.map((x) => x.title)).not.toContain("Tiède 2");
  });
  it("n’offre ni ce qui est déjà là, ni ce qui a été écarté, ni deux fois la même œuvre", () => {
    const r = recommend(["a", "b", "c", "c"].map((title) => idea({ title })), t, { ...options, have: (c) => c.title === "a", skipped: new Set(["b"]) });
    expect(r.map((x) => x.title)).toEqual(["c"]);
  });
  it("ne prend pas une réédition pour une nouveauté", () => {
    const old = idea({ title: "Bug-Jargal", year: 1826, whys: [{ text: "Du même auteur", weight: 0.5, from: "a" }] }), again = idea({ title: "Bug-Jargal", year: 2025, fresh: true, whys: [{ text: "Parution récente de Victor Hugo", weight: 0.6, from: "b" }] });
    for (const pool of [[old, again], [again, old]]) expect(gather(pool)).toMatchObject([{ fresh: false, year: 1826, whys: [{ text: "Du même auteur" }] }]);
    expect(gather([again, { ...again, year: 2026 }])[0]!.fresh).toBe(true);
  });
  it("varie : deux œuvres par personne, trois par raison", () => {
    const one = Array.from({ length: 6 }, (_, i) => idea({ title: `h${i}`, people: ["Frank Herbert"] })), why = Array.from({ length: 6 }, (_, i) => idea({ title: `w${i}`, whys: [{ text: "Parce que", weight: 0.4, from: "meme" }] }));
    const r = recommend([...one, ...why], t, options);
    expect(r.filter((x) => x.people.length)).toHaveLength(2);
    expect(r.filter((x) => x.why === "Parce que")).toHaveLength(3);
  });
  it("se méfie d’une note parfaite donnée par un seul lecteur", () => {
    const r = recommend([idea({ title: "un vote", score: 1, votes: 1 }), idea({ title: "mille votes", score: 0.88, votes: 1000 })], t, options);
    expect(r[0]!.title).toBe("mille votes");
  });
});

describe("propositions des catalogues", () => {
  const why = { text: "", weight: 0.3, from: "" };
  it("reconnaît un livre possédé sous une autre édition", () => {
    const have = ownedBooks([{ ...bookDefaults({ title: "Les Misérables : Fantine", authors: ["Victor Hugo"] }), id: "1", rev: 1, createdAt: 1, updatedAt: 1 }]);
    expect(have({ title: "Les misérables (illustré)", people: ["Hugo, Victor".split(", ").reverse().join(" ")] })).toBe(true);
    expect(have({ title: "Les Misérables", people: ["Autre Auteur"] })).toBe(false);
    expect(bookKey("L’Étranger", "Albert Camus")).toBe(bookKey("Étranger", "Camus"));
  });
  it("écarte abrégés, livres sans couverture et livres d’images", () => {
    const w = { key: "/works/1", title: "雪国", author_name: ["川端康成"], author_alternative_name: ["Kawabata, Yasunari", "Yasunari Kawabata"], cover_i: 5, first_publish_year: 1948, ratings_average: 4, ratings_count: 20, editions: { docs: [{ title: "Pays de neige.", language: ["fre"] }] } };
    expect(fromOpenLibrary(w, why)).toMatchObject({ title: "Pays de neige", people: ["Yasunari Kawabata"], score: 0.8, fresh: false });
    expect(fromOpenLibrary({ ...w, cover_i: undefined }, why)).toBeNull();
    expect(fromOpenLibrary({ ...w, subject: ["Picture books for children"] }, why)).toBeNull();
    expect(fromOpenLibrary({ ...w, editions: { docs: [{ title: "Pays de neige, fiche de lecture" }] } }, why)).toBeNull();
    expect(latinName("村上春樹", ["Murakami, Haruki", "MURAKAMI Haruki", "Kharuki Murakami", "ムラカミ"])).toMatch(/Haruki/);
  });
  it("garde les sujets qui disent quelque chose", () => {
    expect(tellingSubjects(["Fiction", "Fiction, general", "award:hugo", "Ex-convicts", "Orphans", "French language"])).toEqual(["Ex-convicts", "Orphans"]);
  });
  it("TMDB : genres traduits, nouveautés datées, émissions écartées", () => {
    const j = { id: 9, title: "Neuf", release_date: "2026-12-10", poster_path: "/a.jpg", genre_ids: [878], vote_average: 8, vote_count: 100 };
    expect(suggestTmdb(j, "film", why, "2026-12-25")).toMatchObject({ key: "film:9", genres: ["Science-Fiction"], fresh: true, score: 0.8, year: 2026 });
    expect(suggestTmdb({ ...j, release_date: "2027-01-10" }, "film", why, "2026-12-25")).toBeNull();
    expect(suggestTmdb({ ...j, release_date: "2026-01-10" }, "film", why, "2026-12-25")!.fresh).toBe(false);
    expect(suggestTmdb({ id: 1, name: "Jeu", poster_path: "/a.jpg", genre_ids: [10764] }, "series", why, "2026-12-25")).toBeNull();
    expect(titleKey({ kind: "series", title: "Dark", year: 2017, tvmazeId: 17861 })).toBe("tvmaze:17861");
  });
});

describe("mémoire de l’appareil", () => {
  let n = 0;
  beforeEach(() => { openLocal(`gouts-${++n}`); });
  afterEach(() => { vi.useRealTimers(); });
  it("retient « pas pour moi », et l’annule", async () => {
    await skip("a"); await skip("b"); await skip("a");
    expect(await readSkipped()).toEqual(["b", "a"]);
    await skip("b", false);
    expect(await readSkipped()).toEqual(["a"]);
  });
  it("une panne n’arrête pas les autres catalogues ; un refus passager est réessayé", async () => {
    vi.useFakeTimers();
    let tries = 0;
    const p = sweep([{ source: "A", run: () => Promise.reject(new Error("panne")) }, { source: "B", run: () => (tries++ ? Promise.resolve([idea({ title: "b" })]) : Promise.reject(new Error("429"))) }], new AbortController().signal);
    await vi.runAllTimersAsync();
    expect(await p).toMatchObject({ failed: ["A"], items: [{ title: "b" }] });
  });
  it("lit statuts et dates de lecture", () => {
    const b = { ...bookDefaults({ title: "x", status: "abandoned" }), id: "1", rev: 1, createdAt: 5, updatedAt: 1 };
    expect(likedBooks([b])[0]).toMatchObject({ state: "dropped", at: 5, medium: "book" });
  });
});
