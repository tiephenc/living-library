import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { inspect } from "./cinema.helpers";
import { addManual, device, go, newEmail, openBook, synced } from "./helpers";
import { BARCODE, music, records, restoreRecords } from "./music.helpers";

const open = async (page: Page, title: string) => {
  await go(page, "albums");
  await page.locator(".tile").filter({ has: page.getByText(title, { exact: true }) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
};
const start = async (page: Page, label: string, query: string) => {
  await page.getByRole("button", { name: "Ajouter un album" }).first().click();
  const d = page.getByRole("dialog");
  await d.getByRole("button", { name: label, exact: true }).click();
  await d.getByLabel("Chercher un album").fill(query);
  return d;
};

test("album : chercher, noter les titres, reprendre la moyenne, consigner une critique", async ({ browser }) => {
  const { page, errors } = await music(browser, newEmail(), "up");
  const d = await start(page, "À écouter", "heaven or las vegas");
  await d.getByRole("button", { name: "Ajouter Heaven or Las Vegas" }).click();
  await expect(d).toHaveCount(0); await open(page, "Heaven or Las Vegas");
  for (const [title, key] of [["Cherry-Coloured Funk", "End"], ["Iceblink Luck", "End"]] as const) {
    await page.getByRole("button", { name: new RegExp(`^\\d+ ?${title}`) }).click();
    const s = page.getByRole("slider", { name: `Note de ${title}` }); await s.focus(); await s.press(key);
    await expect(s).toHaveAttribute("aria-valuenow", "5");
  }
  await page.getByRole("button", { name: "Titre préféré : Iceblink Luck" }).click();
  await page.getByRole("button", { name: "Donner 5 à l’album" }).click();
  await expect(page.getByRole("button", { name: "Écouté", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Je l’ai écouté" }).click();
  await page.getByRole("dialog").getByLabel("Critique").fill("Une lumière qui bouge derrière un rideau.");
  await page.getByRole("dialog").getByRole("button", { name: "Consigner" }).click();
  // Le champ garde le texte jusqu'à la fermeture de la fenêtre.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Une lumière qui bouge derrière un rideau.")).toBeVisible();
  await go(page, "journal"); await expect(page.locator(".diary strong", { hasText: "Heaven or Las Vegas" })).toBeVisible();
  await go(page, "classements"); await page.getByRole("button", { name: "Titres", exact: true }).click(); await expect(page.locator(".ranked").getByText("Iceblink Luck")).toBeVisible();
  await go(page, "statistiques"); await expect(page.getByText("1 écoute").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("vinyles : code-barres, choix du pressage, platine, prêt", async ({ browser }) => {
  const { page, errors } = await music(browser, newEmail(), "up");
  let d = await start(page, "J’ai le vinyle", BARCODE);
  await d.getByRole("button", { name: "Ajouter Heaven or Las Vegas" }).click();
  await expect(d.getByLabel("Référence")).toHaveValue("CAD 3420");
  await d.getByRole("button", { name: "Bleu", exact: true }).click(); await d.getByLabel("Prix payé").fill("24,90"); await d.getByLabel("Rangement").fill("Salon");
  await d.getByRole("button", { name: "Enregistrer" }).click(); await expect(d).toHaveCount(0);
  await go(page, "accueil"); await page.getByRole("button", { name: "Je l’écoute" }).click(); await expect(page.getByText("Écouté aujourd’hui")).toBeVisible();
  await open(page, "Heaven or Las Vegas"); await expect(page.getByText(/24,90/)).toBeVisible();
  await page.getByRole("button", { name: "Un autre exemplaire" }).click(); d = page.getByRole("dialog");
  await d.getByRole("button", { name: /CAD 0012/ }).click(); await expect(d.getByLabel("Référence")).toHaveValue("CAD 0012");
  await d.getByRole("radio", { name: "Prêté" }).click(); await d.getByLabel("Prêté à").fill("Alix");
  await d.getByRole("button", { name: "Enregistrer" }).click(); await expect(d).toHaveCount(0);
  await go(page, "vinyles?vue=lent"); await expect(page.getByText("Prêté à Alix")).toBeVisible();
  await page.getByRole("radio", { name: "Collection" }).click(); await page.getByRole("radio", { name: "Étagères" }).click(); await expect(page.locator(".spine")).toHaveCount(2);
  await synced(page); expect(errors).toEqual([]);
});

test("Discogs : profil lu, accès refusé, reprise sans doublon, inventaire", async ({ browser }) => {
  const { page, errors } = await music(browser, newEmail(), "up");
  await go(page, "echanges"); const user = page.getByLabel("Pseudo Discogs");
  await page.getByLabel("Jeton Discogs").fill("jeton-de-test"); await page.getByLabel("Jeton Discogs").blur(); await user.fill("prive"); await user.blur(); await page.getByRole("button", { name: "Lire mon profil" }).click(); await expect(page.getByRole("alert")).toContainText("refuse l’accès");
  await user.fill("disquaire"); await user.blur(); await page.waitForTimeout(500); await page.getByRole("button", { name: "Lire mon profil" }).click();
  const d = page.getByRole("dialog"); await expect(d.getByText("Disques recherchés")).toBeVisible({ timeout: 20_000 }); await d.getByRole("button", { name: "Importer", exact: true }).click(); await expect(d).toHaveCount(0);
  await page.getByRole("button", { name: "Lire mon profil" }).click(); await expect(d.getByText("Tout est déjà dans votre collection.")).toBeVisible(); await d.getByRole("button", { name: "Fermer" }).last().click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Télécharger l’inventaire" }).click()]);
  expect(readFileSync(await file.path(), "utf8")).toContain("This Mortal Coil");
  await page.getByRole("button", { name: "Compléter" }).click(); await expect(page.getByText("Toutes les fiches ont été traitées")).toBeVisible({ timeout: 60_000 });
  expect(errors).toEqual([]);
});

test("les trois applications : un livre et son album, dans les deux sens", async ({ browser }) => {
  const { context, page, errors } = await device(browser, newEmail(), "up", { serviceWorkers: "block" });
  await records(context); await addManual(page, "Dune", "Frank Herbert"); await openBook(page, "Dune"); await synced(page);
  await page.getByRole("link", { name: "Relier un album" }).click(); await expect(page).toHaveURL(/\/music\//);
  const d = page.getByRole("dialog"); await expect(d.getByText("L’album sera relié à « Dune ».")).toBeVisible();
  await d.getByRole("button", { name: "Ajouter Dune" }).click(); await expect(d).toHaveCount(0); await open(page, "Dune"); await synced(page);
  await page.getByRole("link", { name: /Dune.*Frank Herbert/ }).click(); await expect(page).not.toHaveURL(/\/music\//);
  await expect(page.getByRole("link", { name: "Dune, Toto" })).toBeVisible();
  await page.getByRole("link", { name: "The Living Cinema" }).click(); await page.getByRole("link", { name: "The Living Records" }).click(); await expect(page).toHaveURL(/\/music\//);
  expect(errors).toEqual([]);
});

test("deux appareils notent hors connexion des titres différents", async ({ browser }) => {
  const email = newEmail(), a = await music(browser, email, "up"); await restoreRecords(a.page); await synced(a.page);
  const b = await music(browser, email, "in"); await synced(b.page); await open(a.page, "Moon Safari"); await open(b.page, "Moon Safari");
  await a.context.setOffline(true); await b.context.setOffline(true);
  for (const [p, t] of [[a.page, "Ouverture"], [b.page, "Retour"]] as const) { await p.getByRole("button", { name: new RegExp(`^\\d+ ?${t}`) }).click(); const s = p.getByRole("slider", { name: `Note de ${t}` }); await s.focus(); await s.press("End"); }
  await a.context.setOffline(false); await b.context.setOffline(false);
  for (const p of [a.page, b.page]) await expect(p.getByText("(2 sur 6 notés)")).toBeVisible({ timeout: 40_000 });
  await go(a.page, "reglages"); await expect(a.page.getByTestId("conflict")).toHaveCount(0);
  expect([...a.errors, ...b.errors]).toEqual([]);
});

for (const theme of ["Jour", "Nuit"]) test(`musique : accessibilité (WCAG AA) et mise en page, ${theme}`, async ({ browser }) => {
  test.setTimeout(150_000);
  const { page, errors } = await music(browser, newEmail(), "up", { reducedMotion: "reduce", ...(theme === "Jour" ? {} : { viewport: devices["iPhone 15"].viewport, hasTouch: true, isMobile: true }) });
  await restoreRecords(page); await page.getByRole("radio", { name: theme }).click();
  // Le thème passe par la base locale avant de s'appliquer : sans cette attente, la première page serait mesurée entre deux palettes.
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme === "Jour" ? "day" : "night");
  const found: string[] = [], check = async (name: string) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    found.push(...r.violations.map((v) => `${name} : ${v.id}, ${v.nodes.length} élément(s), ex. ${v.nodes[0]!.target} ${v.nodes[0]!.any[0]?.message ?? v.nodes[0]!.failureSummary}`));
    for (const width of theme === "Nuit" ? [320, 393] : [1440]) { await page.setViewportSize({ width, height: 852 }); found.push(...(await inspect(page)).filter((x) => theme === "Nuit" || x.startsWith("débordement")).map((x) => `${name} à ${width} px : ${x}`)); }
  };
  for (const p of ["accueil", "albums", "album/a0", "album/a7", "vinyles", "vinyles?vue=wanted", "journal", "classements", "artiste/Joni%20Mitchell", "listes", "liste/l0", "statistiques", `statistiques/${new Date().getFullYear()}`, "echanges", "reglages"]) { await go(page, p); await page.waitForTimeout(400); await expect(page).toHaveURL(/\/music\//); await check(p); }
  await go(page, "vinyles"); await page.getByRole("radio", { name: "Étagères" }).click(); await page.waitForTimeout(400); await check("étagères");
  await go(page, "album/a4"); await page.getByRole("button", { name: "Un autre exemplaire" }).click(); await page.waitForTimeout(500); await check("exemplaire"); await page.keyboard.press("Escape");
  expect([...new Set(found)]).toEqual([]); expect(errors).toEqual([]);
});
