import "fake-indexeddb/auto";
import { strToU8, unzipSync, strFromU8, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import type { Title } from "../../src/domain/screen";
import { local, openLocal } from "../../src/data/db";
import { mergePatch } from "../../src/data/merge";
import { addTitle, deleteViewing, letterboxdId, markSeen, purgeTitle, rate, rateEpisode, saveNote, saveViewing, titleDefaults, updateTitle, viewingDefaults } from "../../cinema/src/data/actions";
import { createBackup, parseBackup, restoreBackup } from "../../cinema/src/data/backup";
import { fromTmdb, fromTvmaze, fromWikidata, toFields } from "../../cinema/src/data/catalog";
import { parseCsv, toCsv } from "../../src/data/csv";
import { apply, markSent, plan, read, readFeed, toBingers, toLetterboxd } from "../../cinema/src/data/exchange";
import { CINEMA } from "../../cinema/src/data/space";
import { airedEpisodes, candidates, computeStats, draw, lastSeen, monthCells, packDiscs, progress, shiftMonth, spent, statusFromSeen, upcoming, type Cinema } from "../../cinema/src/domain/logic";
// @ts-expect-error script sans types
import { merge as mergeFeed, parseRss } from "../../scripts/letterboxd.mjs";

let n = 0;
beforeEach(() => { openLocal(`cinema-${++n}`, CINEMA); });
const title = (over: Partial<Title>): Title => ({ ...titleDefaults({ kind: "series", title: "Série", ...over }), id: "s", rev: 1, createdAt: 1, updatedAt: 1, updatedBy: "T", deleted: false, ...over }) as Title;
const all = async (): Promise<Cinema> => {
  const get = async (t: "screenTitles" | "viewings" | "screenLists" | "screenNotes") => (await local().entity(t).toArray()).filter((e) => !e.deleted);
  return { titles: await get("screenTitles"), viewings: await get("viewings"), lists: await get("screenLists"), notes: await get("screenNotes") } as unknown as Cinema;
};
const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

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

describe("CSV", () => {
  it("lit guillemets, virgules, retours à la ligne et marque d’ordre", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""","1\n2"\n')).toEqual([["a", "b"], ['x, "y"', "1\n2"]]);
    expect(parseCsv(toCsv(["a"], [['é"\n,'], [null]]))).toEqual([["a"], ['é"\n,'], [""]]);
  });
});

const LB = {
  "watched.csv": "Date,Name,Year,Letterboxd URI\n2026-01-02,Ran,1985,https://boxd.it/a\n2026-01-02,Alien,1979,https://boxd.it/b\n",
  "ratings.csv": "Date,Name,Year,Letterboxd URI,Rating\n2026-01-02,Ran,1985,https://boxd.it/a,4.5\n",
  "diary.csv": "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-01-02,Ran,1985,https://boxd.it/x,4.5,Yes,\"salle, ami\",2026-01-01\n",
  "reviews.csv": "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2026-01-02,Ran,1985,https://boxd.it/x,4.5,Yes,\"Le vent, <b>rouge</b>.\",\"salle, ami\",2026-01-01\n",
  "watchlist.csv": "Date,Name,Year,Letterboxd URI\n2026-01-02,Dune,1984,https://boxd.it/c\n",
  "likes/films.csv": "Date,Name,Year,Letterboxd URI\n2026-01-02,Ran,1985,https://boxd.it/a\n",
  "lists/kurosawa.csv": "Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2026-01-02,Kurosawa,,https://boxd.it/l,Le maître\n\nPosition,Name,Year,URL,Description\n1,Ran,1985,https://boxd.it/a,\n",
  "deleted/diary.csv": "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2020-01-02,Effacé,2000,https://boxd.it/z,1,,,2020-01-01\n",
};
describe("Letterboxd", () => {
  it("importe tout l’export, une seule fois, et n’en renvoie rien", async () => {
    const run = async () => { const p = await plan(read(zip(LB), "letterboxd-t1ephen.zip")); await apply(p, "letterboxd"); return p; };
    const first = await run();
    expect(first.add).toHaveLength(3);
    const c = await all(), ran = c.titles.find((t) => t.title === "Ran")!;
    expect(c.titles.some((t) => t.title === "Effacé")).toBe(false);
    expect(ran).toMatchObject({ status: "watched", rating: 4.5, favorite: true, year: 1985 });
    expect(c.titles.find((t) => t.title === "Dune")!.status).toBe("watchlist");
    expect(c.viewings).toHaveLength(1);
    expect(c.viewings[0]).toMatchObject({ titleId: ran.id, date: "2026-01-01", rewatch: true, review: "Le vent, rouge.", tags: ["salle", "ami"] });
    expect(c.lists[0]).toMatchObject({ name: "Kurosawa", titleIds: [ran.id] });
    const again = await run();
    expect([again.add, again.update, again.viewings, again.known, again.lists]).toEqual([[], [], [], [], []]);
    expect(toLetterboxd(await all()).count).toBe(0);
  });
  it("n’exporte que les nouveautés, au format demandé", async () => {
    await apply(await plan(read(zip(LB), "x.zip")), "letterboxd");
    const id = await addTitle({ kind: "film", title: "Rashōmon", year: 1950, tmdbId: 548, people: ["Akira Kurosawa"] });
    await addTitle({ kind: "film", title: "Playtime", year: 1967 }); await addTitle({ kind: "series", title: "Dark" });
    await saveViewing({ titleId: id, date: "2026-02-02", rating: 4, review: "Pluie, « vérité »" });
    const out = toLetterboxd(await all());
    expect(out.files.map((f) => f.name)).toEqual(["letterboxd-films-vus.csv", "letterboxd-watchlist.csv"]);
    expect(parseCsv(out.files[0]!.text)[1]).toEqual(["548", "", "Rashōmon", "1950", "Akira Kurosawa", "4", "2026-02-02", "", "", "Pluie, « vérité »"]);
    expect(parseCsv(out.files[1]!.text).map((r) => r[2])).toEqual(["Title", "Playtime"]);
    await markSent(out, "letterboxd");
    expect(toLetterboxd(await all()).count).toBe(0);
    await rate((await local().entity("screenTitles").get(id))!, 5);
    expect(toLetterboxd(await all()).count).toBe(1);
  });
  it("une modification faite pendant l’import reste à envoyer", async () => {
    const id = await addTitle({ kind: "film", title: "Ran", status: "watched" }), out = toLetterboxd(await all());
    await updateTitle(id, { rating: 3 });
    await markSent(out, "letterboxd");
    expect(toLetterboxd(await all()).count).toBe(1);
  });
});

const RSS = `<?xml version='1.0' encoding='utf-8'?><rss version="2.0"><channel><title>Letterboxd - T1EPHEN</title>
<item><title>L'Avventura, 1960 - ★★★★</title><guid isPermaLink="false">letterboxd-review-2</guid><letterboxd:watchedDate>2026-12-20</letterboxd:watchedDate><letterboxd:rewatch>No</letterboxd:rewatch><letterboxd:filmTitle>L&#039;Avventura</letterboxd:filmTitle><letterboxd:filmYear>1960</letterboxd:filmYear><letterboxd:memberRating>4.0</letterboxd:memberRating><letterboxd:memberLike>Yes</letterboxd:memberLike><tmdb:movieId>5165</tmdb:movieId><description><![CDATA[ <p><img src="https://a.ltrbxd.com/x.jpg"/></p> <p>L'île &amp; le vide.</p> <p>Suite.</p> ]]></description></item>
<item><title>Ran, 1985</title><guid isPermaLink="false">letterboxd-watch-1</guid><letterboxd:watchedDate>2026-12-19</letterboxd:watchedDate><letterboxd:rewatch>Yes</letterboxd:rewatch><letterboxd:filmTitle>Ran</letterboxd:filmTitle><letterboxd:filmYear>1985</letterboxd:filmYear><tmdb:movieId>11645</tmdb:movieId><description><![CDATA[ <p><img src="https://a.ltrbxd.com/y.jpg"/></p> <p>Watched on Saturday December 19, 2026.</p> ]]></description></item>
<item><title>Une liste</title><guid isPermaLink="false">letterboxd-list-3</guid><description><![CDATA[<ul></ul>]]></description></item></channel></rss>`;
describe("journal Letterboxd relevé", () => {
  const feed = () => mergeFeed(null, "T1EPHEN", parseRss(RSS));
  it("lit le flux et garde les entrées qui en sont sorties", () => {
    expect(feed().entries).toHaveLength(2);
    expect(feed().entries[0]).toMatchObject({ title: "L'Avventura", year: 1960, tmdbId: 5165, rating: 4, liked: true, rewatch: false, date: "2026-12-20" });
    expect(feed().entries[1]).toMatchObject({ review: null, rewatch: true, rating: null });
    expect(mergeFeed(feed(), "t1ephen", []).entries).toHaveLength(2);
    expect(mergeFeed(feed(), "autre", []).entries).toHaveLength(0);
  });
  it("s’ajoute sans doublon et respecte les suppressions", async () => {
    const run = async () => { const p = await plan(readFeed(feed()), true); await apply(p, "letterboxd"); return p.viewings.length; };
    expect(await run()).toBe(2); expect(await run()).toBe(0);
    let c = await all();
    expect(c.viewings.find((v) => v.date === "2026-12-20")!.review).toBe("L'île & le vide.\n\nSuite.");
    expect(toLetterboxd(c).count).toBe(0);
    await deleteViewing(c.viewings.find((v) => v.date === "2026-12-20")!);
    expect(await run()).toBe(0);
    await purgeTitle(c.titles.find((t) => t.title === "Ran")!.id);
    expect(await run()).toBe(0);
    // Revu depuis : le film purgé revient, avec ce seul visionnage.
    const next = readFeed({ ...feed(), entries: [{ ...feed().entries[1], date: "2026-12-24" }] });
    await apply(await plan(next, true), "letterboxd");
    c = await all();
    expect(c.viewings.filter((v) => v.date === "2026-12-24")).toHaveLength(1);
    expect(c.titles.filter((t) => t.title === "Ran")).toHaveLength(1);
  });
  it("deux appareils créent les mêmes identifiants", async () => {
    await apply(await plan(readFeed(feed()), true), "letterboxd"); const a = (await all()).titles.map((t) => t.id).sort();
    openLocal(`cinema-${++n}`, CINEMA);
    await apply(await plan(readFeed(feed()), true), "letterboxd"); expect((await all()).titles.map((t) => t.id).sort()).toEqual(a);
    expect(letterboxdId("Ran", 1985, "2026-12-19")).toBe(letterboxdId("RAN", 1985, "2026-12-19"));
  });
});

describe("Bingers", () => {
  const BG = {
    "library.csv": "type,title,year,tmdb_id,tvdb_id,status\nmovie,Ran,1985,11645,,watched\nshow,Dark,2017,70523,334824,watching\nmovie,Dune,1984,841,,watch_later\n",
    "watches.csv": "type,title,season,episode,tmdb_id,tvdb_id,first_watched_at,last_watched_at\nmovie,Ran,,,11645,,2026-01-01T20:00:00Z,2026-01-01T20:00:00Z\nepisode,Dark,1,1,70523,334824,2026-01-03T20:00:00Z,\nepisode,Dark,1,2,70523,334824,2026-01-04T20:00:00Z,\n",
    "ratings.csv": "type,title,tmdb_id,rating\nmovie,Ran,11645,4.5\n",
  };
  it("importe films, épisodes et watchlist, une seule fois", async () => {
    const p = await plan(read(zip(BG), "bingers.zip")); await apply(p, "bingers");
    const c = await all(), dark = c.titles.find((t) => t.title === "Dark")!;
    expect(dark).toMatchObject({ kind: "series", tmdbId: 70523, seen: ["1:1:2026-01-03", "1:2:2026-01-04"], status: "watching" });
    expect(c.titles.find((t) => t.title === "Ran")).toMatchObject({ kind: "film", rating: 4.5, status: "watched" });
    expect(c.titles.find((t) => t.title === "Dune")!.status).toBe("watchlist");
    const again = await plan(read(zip(BG), "bingers.zip"));
    expect([again.add, again.viewings, again.episodes]).toEqual([[], [], 0]);
    expect(toBingers(c).count).toBe(0);
  });
  it("signale un fichier dont les colonnes sont inconnues", () => {
    expect(read(zip({ "library.csv": "foo,bar\n1,2\n" }), "b.zip").notes[0]).toMatch(/foo, bar/);
  });
  it("prépare une archive au format Trakt", async () => {
    const f = await addTitle({ kind: "film", title: "Ran", year: 1985, tmdbId: 11645 }); await saveViewing({ titleId: f, date: "2026-01-01", rating: 4.5 });
    const s = await addTitle({ kind: "series", title: "Dark", tvdbId: 334824, seasons: [{ n: 1, count: 10 }] }); await markSeen((await local().entity("screenTitles").get(s))!, [[1, 1]], true, "2026-01-02");
    const out = toBingers(await all()), files = Object.fromEntries(Object.entries(unzipSync(out.zip)).map(([k, v]) => [k, JSON.parse(strFromU8(v))]));
    expect(files["watched-history-1.json"]).toMatchObject([{ type: "movie", watched_at: "2026-01-01T20:00:00.000Z", movie: { title: "Ran" } }, { type: "episode", episode: { season: 1, number: 1 }, show: { title: "Dark" } }]);
    expect(files["watched-movies.json"][0]).toMatchObject({ plays: 1, last_watched_at: "2026-01-01T20:00:00.000Z", movie: { title: "Ran", ids: { tmdb: 11645 } } });
    expect(files["watched-shows.json"][0]).toMatchObject({ show: { ids: { tvdb: 334824 } }, seasons: [{ number: 1, episodes: [{ number: 1, plays: 1 }] }] });
    expect(files["ratings-movies.json"][0].rating).toBe(9);
    await markSent(out, "bingers"); expect(toBingers(await all()).count).toBe(0);
  });
  it("refuse un fichier étranger", () => { expect(() => read(strToU8("a,b\n"), "budget.csv")).toThrow(/ne ressemble/); expect(() => read(strToU8("x"), "a.zip")).toThrow(/archive/); });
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
