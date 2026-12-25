import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { cinema, importLetterboxd, inspect, setKey } from "./cinema.helpers";
import { device, go, newEmail, restoreSample, table } from "./helpers";

const SHOTS = process.env.CAPTURES;
const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); } };
const year = new Date().getFullYear();
const work = (n: number, title: string, author: string, y: number, subject: string[], rating = 4.2) => ({ key: `/works/OL${n}W`, title, author_name: [author], author_key: [`OL${author.length}A`], first_publish_year: y, ratings_average: rating, ratings_count: 120, cover_i: n, subject, editions: { docs: [{ title, language: ["fre"], isbn: [`97820${String(n).padStart(8, "0")}`] }] } });
/** Open Library en miniature : un auteur, des sujets, une parution récente. */
async function openLibrary(context: BrowserContext) {
  await context.route(/covers\.openlibrary\.org/, (r) => { const n = Number(r.request().url().match(/id\/(\d+)/)?.[1] ?? 1); return r.fulfill({ contentType: "image/svg+xml", headers: { "access-control-allow-origin": "*" }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="hsl(${(n * 47) % 360} 35% 34%)"/><circle cx="150" cy="190" r="80" fill="hsl(${(n * 47 + 40) % 360} 45% 66%)"/></svg>` }); });
  const authors: string[] = [];
  await context.route(/openlibrary\.org\/(search\.json|works)/, (r) => {
    const u = new URL(r.request().url()), q = u.searchParams.get("q") ?? "", json = (x: unknown) => r.fulfill({ json: x, headers: { "access-control-allow-origin": "*" } });
    if (u.pathname.startsWith("/works")) return json({ description: "Un lac, une femme suivie dans la rue, et la mémoire qui remonte." });
    if (q.includes("first_publish_year")) return json({ docs: [work(31, "La Maison du thé", "Ogawa Ito", year, ["Japanese fiction"]), work(32, "Brumes", "Clara Noé", year, ["Poetry"])] });
    if (q.startsWith("author_key")) { const n = Number(q.match(/OL(\d+)A/)![1]); return json({ docs: [work(100 + n, `Inédit de ${authors[n]}`, "川端康成", 1954, ["Japanese fiction"]), work(12, "Pays de neige", authors[n]!, 1948, []), work(13, "Oreiller d’herbe", authors[n]!, 1906, [])] }); }
    if (q.startsWith("(subject")) return json({ docs: [work(21, "Le Gourmet solitaire", "Jirō Taniguchi", 1997, ["Japanese fiction"])] });
    if (q.startsWith("subject")) return json({ docs: [work(22, "La Marche", "Michel Jourdan", 1980, ["Essays"]), work(23, "Kokoro", "Natsume Sōseki", 1914, ["Japanese fiction"]), work(24, "Gitanjali", "Rabindranath Tagore", 1910, ["Poetry"])] });
    // La recherche d'un livre aimé : « Titre Prénom Nom ».
    const name = q.trim().split(" ").at(-1)!; authors.push(name);
    return json({ docs: [{ ...work(1, "雪国", "川端康成", 1948, ["Tea houses", "Winter journeys"]), author_key: [`OL${authors.length - 1}A`], author_alternative_name: [name] }] });
  });
}

test("bibliothèque : idées selon les notes, ajout, refus, et rangée d’accueil", async ({ browser }) => {
  const { context, page, errors } = await device(browser, newEmail(), "up", { serviceWorkers: "block" });
  await openLibrary(context);
  await go(page, "decouvrir");
  await expect(page.getByText("ce que vous aimez")).toBeVisible();
  await restoreSample(page);
  await go(page, "decouvrir");
  const idea = (t: string) => page.locator(".idea").filter({ has: page.getByText(t, { exact: true }) });
  const lake = page.locator(".idea", { hasText: "Inédit de" }).first();
  await expect(lake).toBeVisible({ timeout: 30_000 });
  const title = await lake.locator(".tile-title").innerText();
  await expect(page.getByRole("heading", { name: "Parutions récentes" })).toBeVisible();
  // Déjà dans la bibliothèque : jamais proposé.
  for (const [t, by] of [["Pays de neige", "Kawabata"], ["Oreiller d’herbe", "Sōseki"]] as const) await expect(idea(t).filter({ hasText: by })).toHaveCount(0);
  await expect(page.getByText(/D’après vos notes/)).toContainText("Japon");
  await shot(page, "livres-decouvrir");
  expect(await inspect(page)).toEqual([]);
  expect((await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze()).violations.map((v) => v.id)).toEqual([]);

  await idea(title).click();
  await expect(page.getByRole("dialog").getByText("Un lac, une femme suivie")).toBeVisible();
  await shot(page, "livres-idee");
  await page.getByRole("dialog").getByRole("button", { name: "À lire" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(idea(title)).toHaveCount(0);
  expect((await table(page, "books")).find((b) => b.title === title)).toMatchObject({ status: "to-read", owned: false });

  await idea("Kokoro").click();
  await page.getByRole("dialog").getByRole("button", { name: "Pas pour moi" }).click();
  await expect(idea("Kokoro")).toHaveCount(0);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(idea("Kokoro")).toBeVisible();

  await idea("Gitanjali").click();
  const stars = page.getByRole("dialog").getByRole("slider"); await stars.focus(); await stars.press("End");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await table(page, "books")).find((b) => b.title === "Gitanjali")).toMatchObject({ status: "read", rating: 5 });

  await go(page, "accueil");
  await expect(page.getByRole("heading", { name: "Pour vous" })).toBeVisible();
  await expect(page.getByText(/Depuis le début/)).toBeVisible();
  await shot(page, "livres-accueil");
  expect(errors).toEqual([]);
});

test("cinéma : sorties, titres voisins, et les livres aimés entrent en compte", async ({ browser }) => {
  const { page, errors } = await cinema(browser, newEmail(), "up");
  await setKey(page); await importLetterboxd(page);
  await go(page, "decouvrir");
  const idea = page.locator(".idea").filter({ has: page.getByText("Dune, troisième partie", { exact: true }) });
  await expect(idea).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole("heading", { name: "Sorties récentes" })).toBeVisible();
  // Tout le reste du catalogue de test est déjà dans la collection importée.
  await expect(page.locator(".idea", { hasText: "Stalker" })).toHaveCount(0);
  await shot(page, "cinema-decouvrir");
  await idea.click();
  await page.getByRole("dialog").getByRole("button", { name: "À voir" }).click();
  await expect(idea).toHaveCount(0);
  await go(page, "watchlists");
  await expect(page.getByText("Dune, troisième partie").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("téléphone : découvrir tient dans l’écran", async ({ browser }) => {
  const { defaultBrowserType: _d, ...phone } = devices["iPhone 15"];
  const { context, page, errors } = await device(browser, newEmail(), "up", { ...phone, serviceWorkers: "block" });
  await openLibrary(context);
  await restoreSample(page);
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Découvrir" }).click();
  await expect(page.locator(".idea").first()).toBeVisible({ timeout: 30_000 });
  await shot(page, "livres-decouvrir-telephone");
  expect(await inspect(page)).toEqual([]);
  await page.locator(".idea").first().click();
  await expect(page.getByRole("button", { name: "Pas pour moi" })).toBeVisible();
  expect(await inspect(page)).toEqual([]);
  await shot(page, "livres-idee-telephone");
  expect(errors).toEqual([]);
});
