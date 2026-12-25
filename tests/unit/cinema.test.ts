import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Title } from "../../src/domain/screen";
import { local, openLocal } from "../../src/data/db";
import { mergePatch } from "../../src/data/merge";
import { addTitle, deleteViewing, markSeen, purgeTitle, rate, rateEpisode, saveNote, saveViewing, titleDefaults, trashTitles, untrashTitles, viewingDefaults } from "../../cinema/src/data/actions";
import { createBackup, parseBackup, restoreBackup } from "../../cinema/src/data/backup";
import { fromTmdb, fromTvmaze, fromWikidata, toFields } from "../../cinema/src/data/catalog";
import { CINEMA } from "../../cinema/src/data/space";
import { airedEpisodes, candidates, computeStats, draw, lastSeen, monthCells, packDiscs, progress, shiftMonth, spent, statusFromSeen, upcoming, type Cinema } from "../../cinema/src/domain/logic";

let n = 0;
beforeEach(() => { openLocal(`cinema-${++n}`, CINEMA); });
const title = (over: Partial<Title>): Title => ({ ...titleDefaults({ kind: "series", title: "Série", ...over }), id: "s", rev: 1, createdAt: 1, updatedAt: 1, updatedBy: "T", deleted: false, ...over }) as Title;
const all = async (): Promise<Cinema> => {
  const get = async (t: "screenTitles" | "viewings" | "screenLists" | "screenNotes") => (await local().entity(t).toArray()).filter((e) => !e.deleted);
  return { titles: await get("screenTitles"), viewings: await get("viewings"), lists: await get("screenLists"), notes: await get("screenNotes") } as unknown as Cinema;
};

describe("suivi des séries", () => {
  const s = title({ seasons: [{ n: 1, count: 3 }, { n: 2, count: 3 }], lastAired: { s: 2, e: 1, date: "2026-01-01", name: null }, nextAir: { s: 2, e: 2, date: "2026-01-08", name: null } });
  it("ne compte que les épisodes diffusés", () => {
    expect(airedEpisodes(s, "2026-01-02")).toHaveLength(4);
    expect(airedEpisodes(s, "2026-01-08")).toHaveLength(5);
  });
  it("propose la suite après le dernier épisode vu, puis les oubliés", () => {
    expect(progress({ ...s, seen: ["1:1:", "1:3:"] }, "2026-01-02").next).toEqual({ s: 2, e: 1 });
    expect(progress({ ...s, seen: ["1:1:", "1:3:", "2:1:"] }, "2026-01-02").next).toEqual({ s: 1, e: 2 });
  });
  it("déduit le statut", () => {
    const over = { ...s, nextAir: null };
    expect(statusFromSeen({ ...over, seen: ["1:1:"] })).toBe("watching");
    expect(statusFromSeen({ ...over, seen: ["1:1:", "1:2:", "1:3:", "2:1:"] })).toBe("watched");
    expect(statusFromSeen({ ...over, status: "watching", seen: [] })).toBe("watchlist");
  });
  it("coche et décoche sans doublon", async () => {
    const id = await addTitle({ kind: "series", title: "Dark", seasons: [{ n: 1, count: 2 }] }), get = async () => (await local().entity("screenTitles").get(id))!;
    await markSeen(await get(), [[1, 1]], true, "2026-01-01"); await markSeen(await get(), [[1, 1], [1, 2]], true, "2026-01-02");
    expect(await get()).toMatchObject({ seen: ["1:1:2026-01-01", "1:2:2026-01-02"], status: "watched" });
    await markSeen(await get(), [[1, 2]], false);
    expect(await get()).toMatchObject({ seen: ["1:1:2026-01-01"], status: "watching" });
  });
});

describe("watchlist et statistiques", () => {
  it("tire un titre selon la durée et le genre, de façon stable", () => {
    const t = [title({ id: "a", kind: "film", runtime: 80, genres: ["Drame"] }), title({ id: "b", kind: "film", runtime: 200, genres: ["Drame"] }), title({ id: "c", kind: "film", runtime: null }), title({ id: "d", kind: "film", runtime: 80, status: "watched" })];
    const pool = candidates({ titles: t, viewings: [], lists: [], notes: [] }, { maxRuntime: 90, genre: "Drame" });
    expect(pool.map((x) => x.id)).toEqual(["a"]);
    expect(draw(t, 5)).toBe(draw([...t].reverse(), 5));
    expect(draw([], 1)).toBeNull();
  });
  it("compte films, revisionnages et épisodes", async () => {
    const f = await addTitle({ kind: "film", title: "Ran", runtime: 160, status: "watched" }), s = await addTitle({ kind: "series", title: "Dark", runtime: 50, seasons: [{ n: 1, count: 2 }] });
    await saveViewing({ titleId: f, date: "2025-02-01", rating: 4 }); await saveViewing({ titleId: f, date: "2026-02-01", rating: 5, rewatch: true });
    await markSeen((await local().entity("screenTitles").get(s))!, [[1, 1]], true, "2026-03-01");
    const c = await all();
    expect(computeStats(c)).toMatchObject({ films: 1, viewings: 2, episodes: 1, series: 1, minutes: 370 });
    expect(computeStats(c, 2026)).toMatchObject({ films: 1, viewings: 1, episodes: 1, minutes: 210 });
  });
});

describe("suppression", () => {
  it("met à la corbeille sans rien perdre, puis remet", async () => {
    const a = await addTitle({ kind: "film", title: "Ran", disc: "dvd", rating: 4 }), b = await addTitle({ kind: "film", title: "Dune" }), c = await addTitle({ kind: "film", title: "Vertigo" });
    await saveViewing({ titleId: a, date: "2026-01-01", review: "Le vent." });
    await trashTitles([a, b], 5);
    const at = async () => (await all()).titles.sort((x, y) => x.title.localeCompare(y.title)).map((t) => [t.title, t.trashedAt]);
    expect(await at()).toEqual([["Dune", 5], ["Ran", 5], ["Vertigo", null]]); expect((await all()).viewings).toHaveLength(1);
    await untrashTitles([a, b]);
    expect(await at()).toEqual([["Dune", null], ["Ran", null], ["Vertigo", null]]);
    expect((await all()).titles.find((t) => t.id === a)).toMatchObject({ disc: "dvd", rating: 4 });
    await purgeTitle(c); expect((await all()).titles).toHaveLength(2);
  });
  it("un titre venu d’un ancien import reste modifiable", async () => {
    const id = await addTitle({ kind: "film", title: "Ran", status: "watched", known: ["letterboxd"] }), v = await saveViewing({ titleId: id, date: "2026-01-01", known: ["letterboxd"] }, "lb-ancien");
    await rate((await local().entity("screenTitles").get(id))!, 5);
    const c = await all(); expect(c.titles[0]).toMatchObject({ rating: 5, known: ["letterboxd"] }); expect(c.viewings[0]).toMatchObject({ id: v, rating: 5 });
    await deleteViewing(c.viewings[0]!); expect((await all()).viewings).toHaveLength(0);
  });
});

describe("sauvegarde", () => {
  it("restaure ce qui manque, y compris ce qui a été supprimé", async () => {
    const id = await addTitle({ kind: "film", title: "Ran" }); await saveViewing({ titleId: id, date: "2026-01-01" }); await saveNote({ titleId: id, text: "Le vent." });
    const dump = await createBackup();
    expect(dump).not.toContain("tmdbKey");
    await purgeTitle(id); expect((await all()).titles).toHaveLength(0);
    expect(await restoreBackup(parseBackup(dump))).toBe(1);
    const c = await all(); expect([c.titles.length, c.viewings.length, c.notes.length]).toEqual([1, 1, 1]);
    openLocal(`cinema-${++n}`, CINEMA); await restoreBackup(parseBackup(dump)); expect((await all()).titles[0]!.title).toBe("Ran");
  });
  it("refuse un fichier étranger", () => { expect(() => parseBackup("{}")).toThrow(); expect(() => parseBackup("a")).toThrow(/lisible/); });
});

describe("catalogues", () => {
  it("TMDB", () => {
    expect(fromTmdb({ id: 1, name: "Dark", original_name: "Dark", first_air_date: "2017-12-01", genres: [{ name: "Drame" }], seasons: [{ season_number: 0, episode_count: 3 }, { season_number: 1, episode_count: 10 }], last_episode_to_air: { season_number: 1, episode_number: 10, air_date: "2017-12-01", runtime: 50 }, created_by: [{ name: "Baran bo Odar" }], external_ids: { tvdb_id: 334824 }, poster_path: "/p.jpg" }, "series"))
      .toMatchObject({ title: "Dark", originalTitle: null, seasons: [{ n: 1, count: 10 }], runtime: 50, tvdbId: 334824, people: ["Baran bo Odar"], poster: "https://image.tmdb.org/t/p/w500/p.jpg" });
  });
  it("TVmaze", () => {
    const f = fromTvmaze({ id: 5, name: "Dark", premiered: "2017-12-01", genres: ["Drama"], summary: "<p>Une <b>ville</b>.</p>", _embedded: { episodes: [{ season: 1, number: 1, airdate: "2017-12-01", name: "Secrets" }, { season: 1, number: 2, airdate: "2999-01-01", name: "Plus tard" }] } });
    expect(f).toMatchObject({ genres: ["Drame"], overview: "Une ville .".replace(" .", " ."), seasons: [{ n: 1, count: 2 }], lastAired: { e: 1 }, nextAir: { e: 2 } });
  });
  it("Wikidata", () => {
    const claim = (v: unknown) => [{ mainsnak: { datavalue: { value: v } } }];
    const f = fromWikidata({ labels: { fr: { value: "Ran" } }, claims: { P57: claim({ id: "Q1" }), P577: claim({ time: "+1985-05-31T00:00:00Z" }), P2047: claim({ amount: "+162" }), P4947: claim("11645"), P345: claim("tt0089881") } }, { Q1: { labels: { fr: { value: "Akira Kurosawa" } } } });
    expect(f).toMatchObject({ title: "Ran", year: 1985, people: ["Akira Kurosawa"], runtime: 162, tmdbId: 11645, imdbId: "tt0089881" });
    expect(toFields(f)).not.toHaveProperty("source"); expect(toFields(f)).not.toHaveProperty("poster");
  });
});

describe("fusion entre appareils", () => {
  it("réunit les épisodes cochés et ne signale pas de conflit de catalogue", () => {
    const r = mergePatch({ seen: ["1:1:", "1:2:"], poster: "c" }, { seen: ["1:1:", "1:3:"], poster: "b" }, { seen: ["1:1:"], poster: "a" });
    expect(r).toEqual({ write: { seen: ["1:1:", "1:2:", "1:3:"], poster: "b" }, conflicts: [] });
  });
});

describe("suivi et journal", () => {
  const t = (over: Partial<Title>) => ({ ...titleDefaults({ kind: "series", title: "Dark" }), id: "d", rev: 0, createdAt: 0, updatedAt: 0, ...over }) as Title;
  it("regroupe les sorties d’un même jour et complète le calendrier par la saison", () => {
    const x = t({ nextAir: { s: 2, e: 3, date: "2026-03-04", name: "La fin" } });
    expect(upcoming(x, [], "2026-03-01")).toEqual([{ t: x, date: "2026-03-04", episodes: [{ s: 2, e: 3, name: "La fin" }] }]);
    const all = upcoming(x, [{ e: 2, name: "Deux", date: "2026-02-25" }, { e: 3, name: "La fin", date: "2026-03-04" }, { e: 4, name: "", date: "2026-03-04" }, { e: 5, name: "Cinq", date: "2026-03-11" }], "2026-03-01");
    expect(all.map((r) => [r.date, r.episodes.map((e) => e.e)])).toEqual([["2026-03-04", [3, 4]], ["2026-03-11", [5]]]);
    expect(upcoming(t({}), [], "2026-03-01")).toEqual([]);
  });
  it("n’envoie pas les champs récents quand ils sont vides : des règles plus anciennes les refuseraient", () => {
    expect(viewingDefaults({ titleId: "t" })).not.toHaveProperty("episode"); expect(titleDefaults({ kind: "film", title: "Ran" })).not.toHaveProperty("disc");
  });
  it("range les boîtiers sans déborder, coups de cœur de face", () => {
    const many = Array.from({ length: 40 }, (_, i) => t({ id: String(i), kind: i % 5 ? "film" : "series", favorite: i % 9 === 0, seasons: [{ n: 1, count: 8 }] })), rows = packDiscs(many, 320, 200);
    expect(rows.flat().map((x) => x.t.id)).toEqual(many.map((x) => x.id));
    for (const r of rows) expect(r.reduce((n, x) => n + x.width + 2, -2)).toBeLessThanOrEqual(320);
    expect(rows.flat().filter((x) => x.face)).toHaveLength(5);
  });
  it("retient la date du dernier épisode vu", () => {
    expect(lastSeen(t({ seen: ["1:1:2026-01-03", "1:2:", "1:3:2025-12-30"] }))).toBe("2026-01-03");
    expect(lastSeen(t({ seen: ["1:2:"] }))).toBeNull();
  });
  it("dessine les mois, lundi en premier", () => {
    const c = monthCells("2026-02");
    expect(c.slice(0, 7)).toEqual([null, null, null, null, null, null, "2026-02-01"]); expect(c.at(-1)).toBe("2026-02-28");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12"); expect(shiftMonth("2025-12", 1)).toBe("2026-01");
    expect(spent(90)).toBe("2 h"); expect(spent(60 * 49)).toBe("2 jours et 1 h");
  });
  it("note un épisode : un seul visionnage, épisode coché, note retirée sans trace", async () => {
    openLocal(`notes-${Math.random()}`, CINEMA);
    const id = await addTitle({ kind: "series", title: "Dark", seasons: [{ n: 1, count: 3 }] }), now = async () => (await local().entity("screenTitles").get(id))!;
    await rateEpisode(await now(), 1, 2, 4); await rateEpisode(await now(), 1, 2, 4.5);
    const live = async () => (await local().entity("viewings").toArray()).filter((v) => !v.deleted);
    expect(await live()).toMatchObject([{ season: 1, episode: 2, rating: 4.5 }]);
    expect((await now()).seen).toHaveLength(1); expect((await now()).status).toBe("watching"); expect((await now()).rating).toBeNull();
    await rateEpisode(await now(), 1, 2, null);
    expect(await live()).toHaveLength(0); expect((await now()).seen).toHaveLength(1);
  });
});
