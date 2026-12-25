import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Album, Listen, MusicList, Pressing } from "../../src/domain/music";
import { parseCsv, toCsv } from "../../src/data/csv";
import { local, openLocal } from "../../src/data/db";
import { mergePatch } from "../../src/data/merge";
import { addAlbum, purgeAlbum, rate, rateTrack, saveListen, saveRecord, spin, toggleLoved, updateAlbum } from "../../music/src/data/actions";
import { createBackup, parseBackup, restoreBackup } from "../../music/src/data/backup";
import { discogsFormat, formatOf, isBarcode, kindOf, rankGroups, reference, tracksOf } from "../../music/src/data/catalog";
import { apply, fromDiscogs, inventory, parseFile, plan, shortFormat } from "../../music/src/data/exchange";
import { refresh } from "../../music/src/data/refresh";
import { MUSIC } from "../../music/src/data/space";
import { albumKey, computeStats, groupShelf, pickRecord, readTracks, shelve, sortAlbums, trackAverage, trackKeys, withMark, writeTracks, type Music } from "../../music/src/domain/logic";

let n = 0;
beforeEach(() => { openLocal(`musique-${++n}`, MUSIC); });
afterEach(() => { vi.unstubAllGlobals(); });
const all = async (): Promise<Music> => {
  const get = async (t: "musicAlbums" | "musicListens" | "musicRecords" | "musicLists") => (await local().entity(t).toArray()).filter((e) => !e.deleted);
  return { albums: (await get("musicAlbums")) as Album[], listens: (await get("musicListens")) as Listen[], records: (await get("musicRecords")) as Pressing[], lists: (await get("musicLists")) as MusicList[] };
};
const album = async (id: string) => (await local().entity("musicAlbums").get(id))!;
const T = (title: string, seconds: number | null = 200, disc = 1) => ({ title, seconds, disc });

describe("notes titre par titre", () => {
  it("numérote les homonymes et fait la moyenne au demi-point", () => {
    const tracks = [T("Intro"), T("Été"), T("Intro")];
    expect(trackKeys(tracks)).toEqual(["intro", "ete", "intro#2"]);
    const marks = withMark(withMark(withMark([], "intro", 3), "intro#2", 5), "intro", 4);
    expect(marks).toEqual(["5|intro#2", "4|intro"]);
    expect(trackAverage({ tracks, marks })).toEqual({ mean: 4.5, count: 2, stars: 4.5 });
    expect(trackAverage({ tracks, marks: [] })).toBeNull();
  });
  it("deux appareils notent des titres différents : les deux notes restent", () => {
    const r = mergePatch({ marks: ["3|a", "5|c"] }, { marks: ["3|a", "4|b"] }, { marks: ["3|a"] });
    expect([...(r.write.marks as string[])].sort()).toEqual(["3|a", "4|b", "5|c"]);
    expect(r.conflicts).toEqual([]);
  });
  it("garde les notes et les cœurs écrits coup sur coup", async () => {
    const id = await addAlbum({ title: "Kind of Blue", tracks: [T("So What"), T("Blue in Green")] });
    await Promise.all([rateTrack(id, "so what", 5), Promise.resolve()]); await rateTrack(id, "blue in green", 4.5); await toggleLoved(id, "so what");
    expect((await album(id)).marks).toEqual(["5|so what", "4.5|blue in green"]); expect((await album(id)).loved).toEqual(["so what"]);
  });
  it("la liste de titres se relit telle qu’elle est écrite", () => {
    const t = [T("Dreams", 254), T("1:59 à minuit", null), T("Songbird", 200, 2)];
    expect(readTracks(writeTracks(t))).toEqual(t);
  });
});

describe("écoutes et vinyles", () => {
  it("noter un album le marque écouté, poser un disque le consigne", async () => {
    const id = await addAlbum({ title: "Blue", artists: ["Joni Mitchell"] });
    await rate(await album(id), 4.5);
    expect(await album(id)).toMatchObject({ status: "listened", rating: 4.5 });
    const r = await saveRecord({ albumId: id, price: 24.9, boughtAt: "2026-03-01" }), rec = (await local().entity("musicRecords").get(r))!;
    await spin(rec);
    const c = await all();
    expect(c.listens[0]).toMatchObject({ albumId: id, recordId: r, on: "vinyl" });
    expect(computeStats(c)).toMatchObject({ records: 1, spent: 24.9, listens: 1 });
    await purgeAlbum(id);
    expect(await all()).toEqual({ albums: [], listens: [], records: [], lists: [] });
  });
  it("range par artiste et tire un disque peu écouté", async () => {
    for (const [t, a] of [["Zuma", "Neil Young"], ["Abbey Road", "The Beatles"], ["Homework", "Daft Punk"]] as const) await saveRecord({ albumId: await addAlbum({ title: t, artists: [a] }) });
    const c = await all(), items = shelve(c.records, new Map(c.albums.map((a) => [a.id, a])));
    expect(groupShelf(items, "artist").map((g) => g.name)).toEqual(["B", "D", "N"]);
    expect(pickRecord(items, [], 7)?.record.id).toBe(pickRecord(items, [], 7)?.record.id);
    expect(pickRecord([], [], 1)).toBeNull();
  });
  it("met les notes absentes à la fin dans les deux sens", async () => {
    await addAlbum({ title: "A", rating: 3 }); await addAlbum({ title: "B" }); await addAlbum({ title: "C", rating: 5 });
    const { albums } = await all();
    expect(sortAlbums(albums, "rating", "desc").map((a) => a.title)).toEqual(["C", "A", "B"]);
    expect(sortAlbums(albums, "rating", "asc").map((a) => a.title)).toEqual(["A", "C", "B"]);
  });
});

describe("catalogues", () => {
  it("vérifie les codes-barres", () => {
    for (const ok of ["5099902987613", "602537351169", "0602537351169"]) expect([ok, isBarcode(ok)]).toEqual([ok, true]);
    for (const no of ["5099902987614", "123", "Kind of Blue"]) expect(isBarcode(no)).toBe(false);
  });
  it("lit formats et types", () => {
    expect(formatOf('12" Vinyl')).toEqual({ format: "lp", vinyl: true }); expect(formatOf('7" Vinyl')).toEqual({ format: "seven", vinyl: true }); expect(formatOf("CD")).toEqual({ format: "cd", vinyl: false });
    expect(kindOf("Album", ["Soundtrack"])).toBe("soundtrack"); expect(kindOf("EP")).toBe("ep");
    expect(discogsFormat([{ name: "Vinyl", qty: "2", descriptions: ["LP", "Album", "Reissue"], text: "Red" }])).toMatchObject({ format: "lp", discs: 2, edition: "Red, Reissue" });
    expect(shortFormat("2xLP, Album, RE, Gat")).toEqual({ format: "lp", discs: 2, edition: "réédition, pochette ouvrante" });
  });
  it("préfère l’original aux homonymes, et l’édition la plus ancienne", () => {
    expect(rankGroups([{ id: "x", score: 100, count: 1, "primary-type": "Single" }, { id: "y", score: 95, count: 60, "primary-type": "Album" }])[0]!.id).toBe("y");
    const media = [{ "track-count": 5 }];
    expect(reference([{ id: "b", status: "Official", date: "1997", media }, { id: "a", status: "Official", date: "1959-08-17", media }, { id: "p", status: "Bootleg", date: "1950", media }, { id: "promo", status: "Official", date: "1959", media: [{ "track-count": 3 }] }])!.id).toBe("a");
    expect(tracksOf({ media: [{ position: 2, tracks: [{ title: "So What", length: 562000 }] }] })).toEqual([{ title: "So What", seconds: 562, disc: 2 }]);
  });
  it("complète une fiche sans remplacer ce qui est écrit", async () => {
    const id = await addAlbum({ title: "Kind of Blue", artists: ["Miles Davis"], label: "Mon label", rating: 5, status: "listened" });
    vi.stubGlobal("fetch", async (u: string) => {
      const p = new URL(u).pathname, group = { id: "g1", score: 100, count: 90, title: "Kind of Blue", "primary-type": "Album", "first-release-date": "1959-08-17", "artist-credit": [{ name: "Miles Davis" }], genres: [{ name: "modal jazz", count: 9 }] };
      const body = p.endsWith("/release-group") ? { "release-groups": [group] } : p.includes("/release-group/") ? group : p.endsWith("/release") ? { releases: [{ id: "r1", status: "Official", date: "1959", media: [{ format: '12" Vinyl', "track-count": 1 }], "label-info": [{ label: { name: "Columbia" } }] }] } : { media: [{ position: 1, tracks: [{ title: "So What", length: 562000 }] }] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    expect(await refresh(id)).toBe(true);
    expect(await album(id)).toMatchObject({ mbid: "g1", year: 1959, genres: ["Modal jazz"], label: "Mon label", rating: 5, tracks: [{ title: "So What", seconds: 562, disc: 1 }], cover: "https://coverartarchive.org/release-group/g1/front-500" });
  }, 15_000);
});

const DISCOGS = `Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,CollectionFolder,Date Added,Collection Media Condition,Collection Sleeve Condition,Collection Notes
CL 1355,Miles Davis,Kind Of Blue,Columbia,"LP, Album, RE",5,2010,111,Uncategorized,2024-01-02 10:00:00,Near Mint (NM or M-),Very Good Plus (VG+),"Cadeau, Lyon"
CL 1355,Miles Davis,Kind Of Blue,Columbia,"LP, Album, RE",5,2010,111,Uncategorized,2024-01-02 10:00:00,,,
AAA,Air (2),Moon Safari,Virgin,"2xLP, Album",0,1998,222,Uncategorized,2024-01-02 10:00:00,,,`;
describe("imports", () => {
  it("Discogs : reprend les disques, une seule fois, deux exemplaires compris", async () => {
    const mine = await addAlbum({ title: "Kind of Blue (Remastered)", artists: ["Miles Davis"], rating: 4, status: "listened" });
    const f = parseFile(DISCOGS); expect(f.service).toBe("Discogs");
    const p = plan(f.items, await all()); await apply(p);
    const c = await all();
    expect(c.albums).toHaveLength(2); expect(c.records).toHaveLength(3); expect((await album(mine)).rating).toBe(4);
    expect(c.records.find((r) => r.media)).toMatchObject({ albumId: mine, media: "NM", sleeve: "VG+", notes: "Cadeau, Lyon", catno: "CL 1355", year: 2010, boughtAt: null });
    expect(c.albums.find((a) => a.title === "Moon Safari")).toMatchObject({ artists: ["Air"], status: "none" });
    const again = plan(f.items, c);
    expect([again.albums, again.records, again.ratings, again.known]).toEqual([[], [], [], 3]);
    expect(parseCsv(inventory(c))).toHaveLength(4);
  });
  it("Rate Your Music : ramène les notes sur 5 et garde la critique", async () => {
    const f = parseFile(`RYM Album, First Name,Last Name,First Name localized, Last Name localized,Title,Release_Date,Rating,Ownership,Purchase Date,Media Type,Review\n"1","Nick","Drake","","","Pink Moon","1972","9","o","2020-02-03","Vinyl","Une guitare, la nuit."\n`);
    await apply(plan(f.items, await all()));
    const c = await all();
    expect(c.albums[0]).toMatchObject({ title: "Pink Moon", artists: ["Nick Drake"], year: 1972, rating: 4.5, status: "listened" });
    expect(c.records[0]).toMatchObject({ format: "lp", boughtAt: "2020-02-03" }); expect(c.listens[0]).toMatchObject({ review: "Une guitare, la nuit.", date: null });
    expect(() => parseFile("a,b\n1,2")).toThrow(/reconnu/);
  });
  it("profil Discogs : une envie devient un disque recherché", () => {
    const x = { discogsId: 5, title: "Blue", artists: ["Joni Mitchell"], year: 1971, genres: [], label: null, catno: null, format: "lp" as const, discs: 1, edition: null, wanted: true, rating: null, addedAt: null, media: null, sleeve: null, notes: null };
    expect(fromDiscogs([x])[0]!.record).toMatchObject({ state: "wanted", discogsId: 5 });
    expect(albumKey("The Beatles", "Abbey Road (Remastered)")).toBe(albumKey("Beatles", "Abbey Road"));
  });
});

it("sauvegarde : tout revient, le jeton Discogs n’y est pas", async () => {
  const id = await addAlbum({ title: "Pink Moon", rating: 4.5 }); await saveListen({ albumId: id, date: "2026-01-01", review: "Nuit." }); await saveRecord({ albumId: id });
  const { savePrefs } = await import("../../music/src/data/actions"); await savePrefs({ discogsToken: "secret-jeton", displayName: "Camille" });
  const file = await createBackup(); expect(file).not.toContain("secret-jeton");
  openLocal(`musique-${++n}`, MUSIC);
  await restoreBackup(parseBackup(file));
  const c = await all(); expect(c.albums[0]).toMatchObject({ title: "Pink Moon", rating: 4.5 }); expect(c.listens[0]!.review).toBe("Nuit."); expect(c.records).toHaveLength(1);
  await updateAlbum(id, { trashedAt: 1 }); expect((await album(id)).trashedAt).toBe(1);
});

describe("CSV", () => {
  it("lit guillemets, virgules, retours à la ligne et marque d’ordre", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""","1\n2"\n')).toEqual([["a", "b"], ['x, "y"', "1\n2"]]);
    expect(parseCsv(toCsv(["a"], [['é"\n,'], [null]]))).toEqual([["a"], ['é"\n,'], [""]]);
  });
});
