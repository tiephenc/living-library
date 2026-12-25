import { expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";
import { PASSWORD, quiet } from "./helpers";

const svg = (hue: number, w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${hue} 45% 45%)"/><stop offset="1" stop-color="hsl(${hue + 50} 50% 16%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * 0.65}" cy="${h * 0.35}" r="${w * 0.16}" fill="hsl(${hue + 30} 70% 75%)"/></svg>`;

const FILMS = [
  { id: 11645, title: "Ran", y: 1985, by: "Akira Kurosawa", min: 162, g: ["Drame", "Guerre"] }, { id: 5165, title: "L’Avventura", y: 1960, by: "Michelangelo Antonioni", min: 143, g: ["Drame", "Mystère"] },
  { id: 426, title: "Vertigo", y: 1958, by: "Alfred Hitchcock", min: 128, g: ["Mystère"] }, { id: 10227, title: "Playtime", y: 1967, by: "Jacques Tati", min: 124, g: ["Comédie"] },
  { id: 841, title: "Dune", y: 1984, by: "David Lynch", min: 137, g: ["Science-Fiction"] }, { id: 1398, title: "Stalker", y: 1979, by: "Andreï Tarkovski", min: 162, g: ["Science-Fiction", "Drame"] },
  { id: 843, title: "In the Mood for Love", y: 2000, by: "Wong Kar-wai", min: 99, g: ["Romance", "Drame"] }, { id: 128, title: "Princesse Mononoké", y: 1997, by: "Hayao Miyazaki", min: 134, g: ["Animation"] },
];
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const film = (f: (typeof FILMS)[number]) => ({ id: f.id, title: f.title, original_title: f.title, release_date: `${f.y}-05-01`, poster_path: `/p${f.id}.jpg`, backdrop_path: `/b${f.id}.jpg`, overview: `Le synopsis de ${f.title}, tel que le catalogue le raconte.` });
const show = { id: 70523, name: "Dark", original_name: "Dark", first_air_date: "2017-12-01", poster_path: "/p70523.jpg", backdrop_path: "/b70523.jpg", overview: "Une petite ville, une grotte et trente-trois ans." };

/** Remplace les catalogues par des réponses au format de TMDB et de TVmaze : les tests ne dépendent pas du réseau. */
export async function catalogs(context: BrowserContext) {
  await context.route(/image\.tmdb\.org/, (r) => { const u = r.request().url(), n = Number(u.match(/[pb](\d+)\.jpg/)?.[1] ?? 1), wide = u.includes("/b"); return r.fulfill({ contentType: "image/svg+xml", body: wide ? svg(n % 360, 1280, 720) : svg(n % 360, 500, 750) }); });
  await context.route(/api\.themoviedb\.org/, (r) => {
    const u = new URL(r.request().url()), p = u.pathname.replace("/3/", ""), q = (u.searchParams.get("query") ?? "").toLowerCase(), json = (x: unknown) => r.fulfill({ json: x, headers: { "access-control-allow-origin": "*" } });
    if (u.searchParams.get("api_key") !== "cle-de-test") return r.fulfill({ status: 401, json: {}, headers: { "access-control-allow-origin": "*" } });
    if (p === "search/person") return json({ results: [{ id: 5026, name: "Akira Kurosawa" }] });
    if (p.startsWith("search/")) return json({ results: [...(p.endsWith("tv") ? [] : FILMS.filter((f) => f.title.toLowerCase().includes(q)).map((f) => ({ ...film(f), media_type: "movie" }))), ...(p.endsWith("movie") || !"dark".includes(q) ? [] : [{ ...show, media_type: "tv" }])] });
    const m = p.match(/^movie\/(\d+)(\/.*)?$/), f = FILMS.find((x) => x.id === Number(m?.[1]));
    if (f && !m![2]) return json({ ...film(f), genres: f.g.map((name) => ({ name })), runtime: f.min, production_countries: [{ iso_3166_1: "FR" }], imdb_id: `tt00${f.id}`, tagline: `Accroche de ${f.title}`, vote_average: 8.2, vote_count: 1204, videos: { results: [{ site: "YouTube", type: "Trailer", key: "abc123", iso_639_1: "fr" }] }, credits: { crew: [{ id: 900 + f.id, job: "Director", name: f.by }, { id: 7, job: "Original Music Composer", name: "Tōru Takemitsu" }], cast: [{ id: 11, name: "Tatsuya Nakadai", character: "Hidetora", profile_path: "/p210.jpg" }, { id: 12, name: "Monica Vitti", character: "Claudia" }] } });
    if (/^person\/\d+$/.test(p)) return json({ name: "Akira Kurosawa", biography: "Cinéaste japonais. ".repeat(30), birthday: "1910-03-23", deathday: "1998-09-06", place_of_birth: "Tokyo", profile_path: "/p30.jpg", combined_credits: { cast: [], crew: [...FILMS.filter((x) => x.by === "Akira Kurosawa"), { ...FILMS[5]!, id: 346, title: "Les Sept Samouraïs", y: 1954 }, { ...FILMS[5]!, id: 5156, title: "Vivre", y: 1952 }, { ...FILMS[5]!, id: 548, title: "Rashōmon", y: 1950 }].map((x) => ({ ...film(x), media_type: "movie", job: "Director" })) } });
    if (p.endsWith("/watch/providers")) return json({ results: { FR: { link: "https://www.themoviedb.org/movie/1/watch?locale=FR", flatrate: [{ provider_name: "Arte" }], rent: [{ provider_name: "LaCinetek" }] } } });
    if (p.endsWith("/recommendations")) return json({ results: FILMS.slice(0, 6).map(film) });
    if (/^tv\/70523$/.test(p)) return json({ ...show, genres: [{ name: "Science-Fiction" }], seasons: [{ season_number: 1, episode_count: 3 }, { season_number: 2, episode_count: 3 }], episode_run_time: [], last_episode_to_air: { season_number: 2, episode_number: 2, air_date: day(-3), name: "Deux", runtime: 52 }, next_episode_to_air: { season_number: 2, episode_number: 3, air_date: day(4), name: "La fin" }, created_by: [{ name: "Baran bo Odar" }], external_ids: { tvdb_id: 334824, imdb_id: "tt5753856" }, origin_country: ["DE"], credits: { cast: [{ name: "Louis Hofmann" }] } });
    if (p.startsWith("discover/movie")) return json({ results: u.searchParams.has("primary_release_date.gte") ? [{ ...film(FILMS[4]!), id: 777, title: "Dune, troisième partie", original_title: "Dune: Part Three", release_date: day(-7), genre_ids: [878], vote_average: 8.1, vote_count: 900 }] : FILMS.slice(5).map((f) => ({ ...film(f), genre_ids: [18], vote_average: 8, vote_count: 3000 })) });
    if (p.startsWith("discover/") || p.startsWith("search/person")) return json({ results: [] });
    const s = p.match(/^tv\/70523\/season\/(\d)$/);
    if (s) return json({ episodes: [1, 2, 3].map((e) => ({ episode_number: e, name: `Épisode ${s[1]}.${e}`, air_date: day(Number(s[1]) === 2 ? -10 + (e - 1) * 7 : -400), overview: `Ce qui arrive dans l’épisode ${s[1]}.${e}.`, still_path: `/b${e * 70}.jpg`, runtime: 52 })) });
    return r.fulfill({ status: 404, json: {}, headers: { "access-control-allow-origin": "*" } });
  });
}
export async function cinema(browser: Browser, email: string, mode: "up" | "in", options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4173", locale: "fr-FR", timezoneId: "Europe/Paris", viewport: { width: 1440, height: 900 }, serviceWorkers: "block", ...options });
  await quiet(context);
  await catalogs(context);
  const page = await context.newPage(), errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${e.message}\n${e.stack}`));
  await page.goto("/cinema/");
  if (mode === "up") await page.getByRole("button", { name: "Créer un compte" }).click();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByRole("button", { name: mode === "up" ? "Créer mon compte" : "Se connecter" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  return { context, page, errors };
}
export async function setKey(page: Page) {
  await page.evaluate(() => { location.hash = "#/reglages"; });
  await page.getByLabel("Clé TMDB").fill("cle-de-test");
  await page.getByLabel("Clé TMDB").blur();
  await page.waitForTimeout(300);
}
export async function addFound(page: Page, query: string, title: string, status = "À voir") {
  await page.getByRole("button", { name: "Ajouter un titre" }).first().click();
  const d = page.getByRole("dialog");
  await d.getByRole("group", { name: "Statut de départ" }).getByRole("button", { name: status, exact: true }).click();
  await d.getByLabel("Chercher un film ou une série").fill(query);
  await d.getByRole("button", { name: `Ajouter ${title}`, exact: true }).click();
}
const year = new Date().getFullYear();
/** Une collection d'exemple, dont des titres marqués par un ancien import : ils doivent rester intacts. */
const sample = () => {
  const now = Date.now(), at = (n: number) => ({ createdAt: now + n });
  return JSON.stringify({
    app: "the-living-cinema", version: 1, exportedAt: new Date().toISOString(),
    screenTitles: FILMS.map((f, i) => ({ id: `f${f.id}`, ...at(i), kind: "film", title: f.title, year: f.y, status: i < 5 ? "watched" : "watchlist", rating: i < 5 ? 5 - i * 0.5 : null, known: ["letterboxd"] })),
    viewings: FILMS.slice(0, 5).map((f, i) => ({ id: `lb-${f.id}`, ...at(i), titleId: `f${f.id}`, date: `${year - (i > 3 ? 1 : 0)}-0${i + 1}-1${i}`, rating: 5 - i * 0.5, rewatch: i === 1, tags: ["salle"], known: ["letterboxd"], review: i ? null : "Le vent se lève sur les cendres, et les couleurs avec lui." })),
    screenLists: [{ id: "trois-couleurs", ...at(0), name: "Trois couleurs", description: "Pour les soirs de pluie", titleIds: ["f11645", "f1398", "f841"], watchlist: true, visibility: "normal" }], screenNotes: [],
  });
};
/** Remplit la collection comme on restaure une sauvegarde, puis complète les fiches depuis le catalogue. */
export async function seed(page: Page) {
  await page.evaluate(() => { location.hash = "#/reglages"; });
  await page.getByLabel("Restaurer une sauvegarde").setInputFiles({ name: "living-cinema.json", mimeType: "application/json", buffer: Buffer.from(sample()) });
  await expect(page.getByText("fiches attendent")).toBeVisible();
  await page.getByRole("button", { name: "Compléter" }).click();
  await expect(page.getByText("fiches traitées")).toBeVisible({ timeout: 30_000 });
}
export const inspect = async (page: Page) => {
  const found: string[] = [], over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 0) found.push(`débordement de ${over} px`);
  return [...found, ...await page.evaluate(() => [
    ...[...document.querySelectorAll<HTMLElement>("button, a.btn, nav a, select, input:not([type=checkbox]):not([type=file])")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 30 || r.width < 28); }).map((e) => `petite cible : ${e.getAttribute("aria-label") ?? e.textContent}`),
    ...[...document.querySelectorAll<HTMLElement>("input:not([type=checkbox]):not([type=file]), textarea")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `zoom iOS : ${e.getAttribute("aria-label") ?? e.outerHTML.slice(0, 80)}`),
  ])];
};
