import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { addFound, catalogs, cinema, inspect, seed, setKey } from "./cinema.helpers";
import { addManual, device, go, newEmail, openBook, synced } from "./helpers";

const open = async (page: Page, title: string) => {
  await go(page, "collection");
  await page.locator(".tile").filter({ has: page.getByText(title, { exact: true }) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
};

test("même compte que la bibliothèque, livre relié dans les deux sens", async ({ browser }) => {
  const { context, page, errors } = await device(browser, newEmail(), "up", { serviceWorkers: "block" });
  await catalogs(context);
  await addManual(page, "Dune", "Frank Herbert");
  await openBook(page, "Dune"); await synced(page);
  await page.getByRole("link", { name: "Trouver une adaptation" }).click();
  // Arrivée dans l'autre application, sans nouvelle connexion, avec le titre déjà cherché.
  const d = page.getByRole("dialog");
  await expect(d.getByLabel("Chercher un film ou une série")).toHaveValue("Dune");
  await expect(page).toHaveURL(/\/cinema\//);
  await d.getByRole("button", { name: "Annuler" }).or(d.getByRole("button", { name: "Fermer" })).first().click();
  await setKey(page);
  await addFound(page, "Dune", "Dune"); await open(page, "Dune");
  await page.getByRole("button", { name: "Choisir dans The Living Library" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Dune/ }).click();
  await synced(page);
  await page.getByRole("link", { name: /Dune.*Frank Herbert/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dune" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/cinema\//);
  await page.getByRole("link", { name: "Dune, 1984" }).click();
  await expect(page).toHaveURL(/\/cinema\/#\/titre\//);
  expect(errors).toEqual([]);
});

test("film : watchlist, visionnage, critique, note", async ({ browser }) => {
  const { page, errors } = await cinema(browser, newEmail(), "up");
  await setKey(page);
  await addFound(page, "Stalker", "Stalker"); await open(page, "Stalker");
  await expect(page.getByText("LaCinetek")).toBeVisible();
  await page.getByRole("button", { name: "Je l’ai vu" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Critique").fill("La Zone, et l’eau partout.");
  const s = d.getByRole("slider"); await s.focus(); await s.press("End");
  await d.getByRole("button", { name: /Consigner|Enregistrer/ }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText("La Zone, et l’eau partout.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Vu", exact: true })).toHaveAttribute("aria-pressed", "true");
  await go(page, "journal"); await expect(page.getByText("Stalker").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("série : épisodes, reprise, calendrier, et deux appareils qui cochent hors connexion", async ({ browser }) => {
  const email = newEmail(), a = await cinema(browser, email, "up");
  await setKey(a.page); await addFound(a.page, "Dark", "Dark"); await open(a.page, "Dark");
  await expect(a.page.getByText("Épisode 1.1").first()).toBeVisible(); await synced(a.page);
  const b = await cinema(browser, email, "in"); await synced(b.page); await open(b.page, "Dark");
  await expect(b.page.getByText("Épisode 1.1").first()).toBeVisible();
  await a.context.setOffline(true); await b.context.setOffline(true);
  await a.page.getByRole("checkbox").nth(0).click(); await b.page.getByRole("checkbox").nth(1).click();
  await expect(a.page.getByRole("checkbox").nth(0)).toBeChecked(); await expect(b.page.getByRole("checkbox").nth(1)).toBeChecked();
  await a.context.setOffline(false); await b.context.setOffline(false);
  for (const p of [a.page, b.page]) { await expect(p.getByRole("checkbox").nth(0)).toBeChecked({ timeout: 40_000 }); await expect(p.getByRole("checkbox").nth(1)).toBeChecked({ timeout: 40_000 }); }
  await go(a.page, "reglages"); await expect(a.page.getByTestId("conflict")).toHaveCount(0);
  await go(a.page, "accueil");
  await a.page.getByRole("button", { name: "Marquer S01E03 de Dark comme vu" }).click();
  await expect(a.page.getByRole("button", { name: "Marquer S02E01 de Dark comme vu" })).toBeVisible();
  await go(a.page, "series"); await a.page.getByRole("radio", { name: "À venir" }).click(); await expect(a.page.getByText("S02E03, La fin")).toBeVisible();
  expect([...a.errors, ...b.errors]).toEqual([]);
});

test("sauvegarde restaurée, fiches complétées, puis tirage du soir", async ({ browser }) => {
  const { page, errors } = await cinema(browser, newEmail(), "up");
  await setKey(page); await seed(page); await synced(page);
  await go(page, "watchlists"); await page.getByRole("button", { name: "Que voir ce soir ?" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { level: 3 })).toBeVisible();
  await page.keyboard.press("Escape");
  await go(page, "classements"); await expect(page.locator("main").getByText("Ran").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("épisode : résumé, note, critique, puis suivi de la série", async ({ browser }) => {
  const { page, errors } = await cinema(browser, newEmail(), "up");
  await setKey(page); await addFound(page, "Dark", "Dark");
  await go(page, "series"); await expect(page.getByRole("heading", { name: "Pas commencées" })).toBeVisible();
  await page.getByRole("button", { name: /Dark S01E01/ }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByText("Ce qui arrive dans l’épisode 1.1.")).toBeVisible();
  const s = d.getByRole("slider"); await s.focus(); await s.press("End");
  await expect(d.getByRole("button", { name: "Vu", exact: true })).toHaveAttribute("aria-pressed", "true");
  await d.getByRole("button", { name: "Écrire" }).click();
  await page.getByRole("dialog").getByLabel("Critique").fill("La grotte, déjà.");
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(d.getByText("La grotte, déjà.")).toBeVisible(); await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "À suivre" })).toBeVisible(); await expect(page.getByRole("button", { name: /Dark S01E02/ })).toBeVisible();
  // Une seule ligne au journal pour l'épisode noté, coché le même jour.
  await go(page, "journal"); await expect(page.locator(".diary li")).toHaveCount(1); await expect(page.locator(".diary li")).toContainText("S01E01");
  await synced(page); await page.reload(); await go(page, "journal"); await expect(page.locator(".diary li")).toContainText("La grotte, déjà.");
  expect(errors).toEqual([]);
});

test("film : actions rapides, profil, calendrier et filmographie", async ({ browser }) => {
  const { page, errors } = await cinema(browser, newEmail(), "up");
  await setKey(page); await seed(page);
  await go(page, "collection"); await page.getByRole("button", { name: "Actions pour Stalker" }).click();
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: "J’aime" }).click(); await expect(d.getByRole("button", { name: "J’aime" })).toHaveAttribute("aria-pressed", "true");
  await d.getByRole("button", { name: "Vu", exact: true }).click(); await expect(d.getByRole("button", { name: "Vu", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(d.getByRole("button", { name: "À voir" })).toHaveAttribute("aria-pressed", "false"); await page.keyboard.press("Escape");
  await go(page, "profil"); await page.getByRole("button", { name: "Choisir" }).click(); await page.getByRole("dialog").getByRole("button", { name: /Stalker/ }).click();
  await expect(page.locator(".top-four").getByRole("link", { name: "Stalker" })).toBeVisible();
  await page.getByRole("button", { name: "Choisir" }).click(); await page.getByRole("dialog").getByRole("button", { name: /^Ran/ }).click();
  await expect(page.locator(".top-four a")).toHaveCount(2); await synced(page);
  await go(page, "journal"); await page.getByRole("radio", { name: "Calendrier" }).click();
  await page.locator(".calendar-days button").first().click(); await expect(page.locator(".calendar .diary li")).toHaveCount(1);
  await open(page, "Ran"); await expect(page.getByText("Accroche de Ran")).toBeVisible();
  await page.locator(".facts-list").getByRole("link", { name: "Akira Kurosawa" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Akira Kurosawa" })).toBeVisible(); await expect(page.getByText("1 titre vu sur 4")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter Vivre à la watchlist" }).click();
  await expect(page.getByRole("button", { name: "Actions pour Vivre" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("étagère à DVD : ranger, retrouver sur un autre appareil", async ({ browser }) => {
  const email = newEmail(), { page, errors } = await cinema(browser, email, "up");
  await setKey(page); await seed(page); await go(page, "collection");
  await page.getByRole("radio", { name: "Étagère à DVD" }).click(); await expect(page.locator(".case")).toHaveCount(8);
  await page.getByRole("button", { name: "Ranger des disques" }).click();
  const d = page.getByRole("dialog"); await d.getByRole("button", { name: /^Ran/ }).click();
  await d.getByRole("radio", { name: "Blu-ray" }).click(); await d.getByRole("button", { name: /^Stalker/ }).click(); await d.getByRole("button", { name: "Voir 2 disques" }).click();
  await expect(page.locator(".case")).toHaveCount(2); await synced(page);
  const b = await cinema(browser, email, "in"); await synced(b.page); await go(b.page, "collection"); await b.page.getByRole("radio", { name: "Étagère à DVD" }).click();
  await expect(b.page.getByRole("link", { name: "Stalker, Blu-ray" })).toBeVisible(); await b.page.getByRole("link", { name: "Ran, DVD" }).click();
  await expect(b.page.getByRole("button", { name: "DVD", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect([...errors, ...b.errors]).toEqual([]);
});

test("supprimer : plusieurs disques depuis l’étagère, un titre depuis les actions rapides, et l’annulation", async ({ browser }) => {
  const email = newEmail(), { page, errors } = await cinema(browser, email, "up", { viewport: devices["iPhone 15"].viewport, hasTouch: true, isMobile: true });
  await setKey(page); await seed(page); await go(page, "collection"); await page.getByRole("radio", { name: "Étagère à DVD" }).click(); await expect(page.locator(".case")).toHaveCount(8);
  const d = page.getByRole("dialog"), remove = async (...names: RegExp[]) => {
    await page.getByRole("button", { name: "Supprimer des titres" }).click(); await expect(d.getByRole("button", { name: "Supprimer", exact: true })).toBeDisabled();
    for (const name of names) await d.getByRole("button", { name }).click();
  };
  await remove(/^Ran/, /^Dune/);
  if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/supprimer.png` });
  await d.getByRole("button", { name: "Supprimer 2 titres" }).click(); await expect(page.locator(".case")).toHaveCount(6);
  await page.getByRole("button", { name: "Annuler" }).click(); await expect(page.locator(".case")).toHaveCount(8);
  await remove(/^Vertigo/); await d.getByRole("button", { name: "Supprimer 1 titre" }).click(); await expect(page.locator(".case")).toHaveCount(7);
  if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/etagere.png` });
  await page.getByRole("radio", { name: "Affiches" }).click(); await page.getByRole("button", { name: "Actions pour Playtime" }).click();
  await d.getByRole("button", { name: "Supprimer de la collection" }).click(); await expect(page.getByRole("button", { name: "Actions pour Playtime" })).toHaveCount(0);
  await synced(page);
  const b = await cinema(browser, email, "in"); await synced(b.page); await go(b.page, "collection"); await expect(b.page.locator(".tile")).toHaveCount(6);
  await go(b.page, "reglages"); await b.page.locator(".trash li", { hasText: "Vertigo" }).getByRole("button", { name: "Remettre" }).click();
  await go(b.page, "collection"); await expect(b.page.locator(".tile")).toHaveCount(7);
  expect([...errors, ...b.errors]).toEqual([]);
});

for (const theme of ["Jour", "Nuit"]) test(`cinéma : accessibilité (WCAG AA) et mise en page, ${theme}`, async ({ browser }) => {
  test.setTimeout(150_000);
  const { page } = await cinema(browser, newEmail(), "up", { reducedMotion: "reduce", ...(theme === "Jour" ? {} : { viewport: devices["iPhone 15"].viewport, hasTouch: true, isMobile: true }) });
  await setKey(page); await seed(page); await addFound(page, "Dark", "Dark"); await page.waitForTimeout(500);
  await go(page, "reglages"); await page.getByRole("radio", { name: theme }).click();
  await open(page, "Dark"); await expect(page.getByRole("checkbox").first()).toBeVisible(); await page.getByRole("checkbox").first().click();
  const dark = await page.evaluate(() => location.hash.slice(2)); await open(page, "Ran"); const ran = await page.evaluate(() => location.hash.slice(2));
  const found: string[] = [];
  for (const p of ["accueil", "collection", "watchlists", "series", "journal", "classements", "carnet", "statistiques", `statistiques/${new Date().getFullYear()}`, "reglages", "profil", "personne/Akira%20Kurosawa", ran, dark]) {
    await go(page, p); await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    found.push(...r.violations.map((v) => `${p} : ${v.id}, ${v.nodes.length} élément(s), ex. ${v.nodes[0]!.target} ${v.nodes[0]!.any[0]?.message ?? v.nodes[0]!.failureSummary}`));
    for (const width of theme === "Nuit" ? [320, 393] : [1440]) { await page.setViewportSize({ width, height: 852 }); found.push(...(await inspect(page)).filter((x) => theme === "Nuit" || x.startsWith("débordement")).map((x) => `${p} à ${width} px : ${x}`)); }
  }
  await go(page, "collection"); await page.getByRole("radio", { name: "Étagère à DVD" }).click(); await expect(page.locator(".case").first()).toBeVisible();
  found.push(...(await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => `étagère : ${v.id} ${v.nodes[0]!.target} ${v.nodes[0]!.any[0]?.message}`), ...(await inspect(page)).filter((x) => theme === "Nuit" || x.startsWith("débordement")).map((x) => `étagère : ${x}`));
  expect([...new Set(found)]).toEqual([]);
});

test("les trois applications installées gardent chacune leur cache hors connexion", async ({ browser }) => {
  const email = newEmail(), { context, page } = await device(browser, email, "up");
  const active = (scope: string) => page.waitForFunction(async (s) => { const r = (await navigator.serviceWorker.getRegistrations()).find((x) => new URL(x.scope).pathname === s); return r?.active?.state === "activated" && !r.installing; }, scope);
  await page.goto("/cinema/"); await expect(page.getByRole("button", { name: "Ajouter un titre" }).first()).toBeVisible(); await synced(page);
  await active("/cinema/");
  await page.goto("/music/"); await expect(page.getByRole("button", { name: "Ajouter un album" }).first()).toBeVisible(); await synced(page); await active("/music/");
  await page.goto("/"); await expect(page.getByRole("button", { name: "Ajouter un livre" }).first()).toBeVisible(); await synced(page); await active("/");
  await context.setOffline(true);
  await page.goto("/music/"); await expect(page.getByRole("button", { name: "Ajouter un album" }).first()).toBeVisible();
  await page.goto("/cinema/"); await expect(page.getByRole("button", { name: "Ajouter un titre" }).first()).toBeVisible();
  await page.goto("/"); await expect(page.getByRole("button", { name: "Ajouter un livre" }).first()).toBeVisible();
});
