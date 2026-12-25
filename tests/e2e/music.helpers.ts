import { expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";
import { PASSWORD } from "./helpers";

const year = new Date().getFullYear(), pad = (n: number) => String(n).padStart(2, "0");
/** Titre, artiste, année, genre, label, teinte de la pochette, note, type. */
const RAW: [string, string, number, string, string, number, number | null, string][] = [
  ["Kind of Blue", "Miles Davis", 1959, "Jazz", "Columbia", 205, 5, "album"], ["Pink Moon", "Nick Drake", 1972, "Folk", "Island", 330, 4.5, "album"], ["Blue", "Joni Mitchell", 1971, "Folk", "Reprise", 220, 5, "album"],
  ["Histoire de Melody Nelson", "Serge Gainsbourg", 1971, "Chanson", "Philips", 190, 5, "album"], ["Moon Safari", "Air", 1998, "Électronique", "Virgin", 25, 4, "album"], ["In the Mood for Love", "Shigeru Umebayashi", 2000, "Bande originale", "Virgin", 350, 4, "soundtrack"],
  ["A Love Supreme", "John Coltrane", 1965, "Jazz", "Impulse!", 30, 4.5, "album"], ["Remain in Light", "Talking Heads", 1980, "New wave", "Sire", 5, 4.5, "album"], ["Homework", "Daft Punk", 1997, "Électronique", "Virgin", 280, 3.5, "album"],
  ["Ágætis byrjun", "Sigur Rós", 1999, "Post-rock", "Smekkleysa", 230, null, "album"], ["Hejira", "Joni Mitchell", 1976, "Folk", "Asylum", 200, null, "album"], ["Rumours", "Fleetwood Mac", 1977, "Rock", "Warner", 45, 4, "album"],
  ["Music for Airports", "Brian Eno", 1978, "Ambient", "EG", 160, 4, "album"], ["La Fossette", "Dominique A", 1992, "Chanson", "Lithium", 55, 3, "album"], ["Köln Concert", "Keith Jarrett", 1975, "Jazz", "ECM", 40, 4.5, "live"], ["Vespertine", "Björk", 2001, "Électronique", "One Little Indian", 265, null, "album"],
];
const TINTS = ["#1b1a1d", "#28527a", "#1b1a1d", "#7a1f2b", "#ece4cf", "#1b1a1d", "#c4622d"], TRACKS = ["Ouverture", "La Ballade du port", "Trois heures du matin", "Eau calme", "Un très long titre pour vérifier que rien ne déborde", "Retour"];
export function sampleRecords() {
  const meta = (i: number) => ({ createdAt: Date.now() - (i + 1) * 4e8 });
  const musicAlbums = RAW.map(([title, artist, y, genre, label, hue, rating, kind], i) => ({
    id: `a${i}`, ...meta(i), title, artists: [artist], year: y, kind, genres: [genre], label, cover: i === 13 ? null : `https://coverartarchive.org/release-group/${pad(hue)}/front-500`, color: ["#24506a", "#8c3f52", "#28527a", "#356569", "#c98a5b", "#7a1f2b"][i % 6], mbid: null,
    tracks: TRACKS.map((t, k) => ({ title: t, seconds: 190 + k * 31, disc: i === 7 && k > 2 ? 2 : 1 })), status: rating === null ? "wishlist" : "listened", favorite: rating === 5, rating,
    marks: i < 4 ? ["5|ouverture", "4|la ballade du port", "4.5|eau calme"] : [], loved: i < 3 ? ["ouverture"] : [], tags: i % 5 ? [] : ["dimanche"], book: null, film: i === 5 ? { id: "film-1", title: "In the Mood for Love", year: 2000 } : null, refreshedAt: 1, trashedAt: null,
  }));
  const musicListens = musicAlbums.filter((a) => a.rating !== null).map((a, i) => ({ id: `e${i}`, ...meta(i), albumId: a.id, date: `${i % 4 === 3 ? year - 1 : year}-${pad(1 + ((i * 5) % 12))}-${pad(1 + ((i * 7) % 24))}`, rating: a.rating, relisten: i % 3 === 1, review: i === 0 ? "Rien ne presse. La trompette laisse de la place à la pièce." : null, on: i % 2 ? "streaming" : "vinyl", recordId: i % 2 ? null : `r${i}`, place: null, tags: [] }));
  const musicRecords = musicAlbums.slice(0, 13).map((a, i) => ({ id: `r${i}`, ...meta(i), albumId: a.id, state: i === 9 || i === 10 ? "wanted" : i === 6 ? "lent" : "owned", format: i === 8 ? "ep12" : i === 11 ? "box" : i === 12 ? "seven" : "lp", discs: i === 7 ? 2 : 1, label: a.label, catno: `CAT ${1000 + i}`, year: 1990 + i, country: "FR", tint: TINTS[i % 7], colorName: i % 7 === 3 ? "Rouge" : null, media: "NM", sleeve: "VG+", price: i > 8 ? null : 18 + i, boughtAt: `${year}-02-0${1 + (i % 9)}`, shop: "Balades sonores", place: i % 2 ? "Salon, bac 1" : "Bureau", lentTo: i === 6 ? "Alix" : null, lentOn: i === 6 ? `${year}-01-04` : null }));
  return Buffer.from(JSON.stringify({ app: "the-living-records", version: 1, musicAlbums, musicListens, musicRecords, musicLists: [{ id: "l0", ...meta(1), name: "Volets mi-clos", description: "Pour l’heure la plus chaude.", albumIds: ["a0", "a12", "a2", "a4"], visibility: "home" }] }));
}

const art = (h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"><rect width="500" height="500" fill="hsl(${h} 42% 34%)"/><circle cx="${140 + (h % 7) * 34}" cy="${170 + (h % 5) * 40}" r="${80 + (h % 4) * 26}" fill="hsl(${h + 32} 66% 66%)"/><path d="M0 ${330 + (h % 60)}q125-60 250 0t250 0V500H0z" fill="hsl(${h + 180} 34% 22%)"/></svg>`;
const group = (id: string, title: string, artist: string, date: string, type = "Album", secondary: string[] = [], count = 40) => ({ id, score: 100, count, title, "primary-type": type, "secondary-types": secondary, "first-release-date": date, "artist-credit": [{ name: artist, artist: { name: artist } }], genres: [{ name: "dream pop", count: 5 }] });
const GROUPS = [group("111", "Heaven or Las Vegas", "Cocteau Twins", "1990-09-17"), group("112", "Victorialand", "Cocteau Twins", "1986-04-14"), group("210", "In the Mood for Love", "Michael Galasso", "2000-10-01", "Album", ["Soundtrack"]), group("300", "Dune", "Toto", "1984-11-16", "Album", ["Soundtrack"])];
const RELEASES = [
  { id: "rel-cd", status: "Official", date: "1990-09-17", country: "GB", title: "Heaven or Las Vegas", "label-info": [{ "catalog-number": "CAD 0012 CD", label: { name: "4AD" } }], media: [{ format: "CD", "track-count": 3 }] },
  { id: "rel-lp", status: "Official", date: "1990-09-17", country: "GB", title: "Heaven or Las Vegas", "label-info": [{ "catalog-number": "CAD 0012", label: { name: "4AD" } }], media: [{ format: '12" Vinyl', "track-count": 3 }] },
  { id: "rel-re", status: "Official", date: "2014-07-14", country: "US", disambiguation: "180 g", title: "Heaven or Las Vegas", "label-info": [{ "catalog-number": "CAD 3420", label: { name: "4AD" } }], media: [{ format: '12" Vinyl', "track-count": 3 }] },
];
export const BARCODE = "0652637342017";
/** Remplace MusicBrainz, Cover Art Archive et Discogs par des réponses au même format : les tests ne dépendent pas du réseau. */
export async function records(context: BrowserContext) {
  const cors = { "access-control-allow-origin": "*" };
  await context.route(/coverartarchive\.org/, (r) => r.fulfill({ contentType: "image/svg+xml", headers: cors, body: art(Number(r.request().url().match(/group\/(\d+)/)?.[1] ?? 1) % 360) }));
  await context.route(/musicbrainz\.org\/ws/, (r) => {
    const u = new URL(r.request().url()), p = u.pathname.replace("/ws/2/", ""), q = (u.searchParams.get("query") ?? "").toLowerCase(), json = (x: unknown) => r.fulfill({ json: x, headers: cors });
    if (p === "release-group") return json({ "release-groups": GROUPS.filter((g) => `${g.title} ${g["artist-credit"][0]!.name}`.toLowerCase().split(" ").some((w) => w.length > 3 && q.includes(w))) });
    if (p.startsWith("release-group/")) return json(GROUPS.find((g) => p.endsWith(g.id)) ?? GROUPS[0]);
    if (p === "release") return json({ releases: q.startsWith("barcode:") ? (q.includes(BARCODE) ? [{ ...RELEASES[2], "release-group": { id: "111", title: "Heaven or Las Vegas", "primary-type": "Album" }, "artist-credit": GROUPS[0]!["artist-credit"] }] : []) : RELEASES });
    return json({ media: [{ position: 1, tracks: [["Cherry-Coloured Funk", 192000], ["Pitch the Baby", 194000], ["Iceblink Luck", 198000]].map(([title, length]) => ({ title, length })) }] });
  });
  await context.route(/listenbrainz\.org|wikipedia\.org|openlibrary\.org|themoviedb\.org/, (r) => r.abort());
  await context.route(/api\.discogs\.com/, (r) => {
    const u = r.request().url(), item = (id: number, title: string, artist: string, extra = {}) => ({ id, rating: 4, date_added: "2024-02-02T10:00:00-08:00", basic_information: { id, title, year: 2010, artists: [{ name: artist }], labels: [{ name: "4AD", catno: `X${id}` }], formats: [{ name: "Vinyl", qty: "1", descriptions: ["LP", "Album"] }], genres: ["Rock"], styles: ["Ethereal"] }, ...extra });
    if (!u.includes("token=jeton-de-test") || u.includes("/prive/")) return r.fulfill({ status: 401, json: {}, headers: cors });
    return r.fulfill({ headers: cors, json: u.includes("/wants") ? { pagination: { pages: 1 }, wants: [item(9, "Treasure", "Cocteau Twins")] } : { pagination: { pages: 1 }, releases: [item(7, "Victorialand", "Cocteau Twins"), item(8, "It’ll End in Tears", "This Mortal Coil")] } });
  });
}
export async function music(browser: Browser, email: string, mode: "up" | "in", options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4173", locale: "fr-FR", timezoneId: "Europe/Paris", viewport: { width: 1440, height: 900 }, serviceWorkers: "block", ...options });
  await records(context);
  const page = await context.newPage(), errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${e.message}\n${e.stack}`));
  await page.goto("/music/");
  if (mode === "up") await page.getByRole("button", { name: "Créer un compte" }).click();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByRole("button", { name: mode === "up" ? "Créer mon compte" : "Se connecter" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  return { context, page, errors };
}
export async function restoreRecords(page: Page) {
  await page.evaluate(() => { location.hash = "#/reglages"; });
  await page.locator("#sauvegarde input[type=file]").setInputFiles({ name: "disques.json", mimeType: "application/json", buffer: sampleRecords() });
  await expect(page.getByText(/16 albums ajoutés/)).toBeVisible({ timeout: 30_000 });
}
