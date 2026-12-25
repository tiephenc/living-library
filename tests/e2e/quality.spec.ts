import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { device, go, newEmail, restoreSample, synced, table } from "./helpers";

const PAGES = ["accueil", "bibliotheque", "envies", "livre/b0", "journal", "classements", "liste/l0", "carnet", "statistiques", "recherche", "reglages"];

for (const theme of ["Jour", "Nuit"]) test(`accessibilité automatique (WCAG AA), thème ${theme}`, async ({ browser }) => {
  const { page } = await device(browser, newEmail(), "up", { reducedMotion: "reduce" });
  await restoreSample(page);
  await page.getByRole("radio", { name: theme }).click();
  // Le choix passe par la base locale : sur une machine lente, la page change de couleurs plus d'une seconde après le clic.
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme === "Nuit" ? "night" : "day");
  await expect(page.locator("body")).toHaveCSS("background-color", theme === "Nuit" ? "rgb(18, 26, 20)" : "rgb(243, 236, 218)");
  const found: string[] = [];
  for (const p of PAGES) {
    await go(page, p);
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    found.push(...r.violations.map((v) => `${p} : ${v.id}, ${v.nodes.length} élément(s), ex. ${v.nodes[0]!.target} ${v.nodes[0]!.any[0]?.message ?? v.nodes[0]!.failureSummary}`));
  }
  expect(found).toEqual([]);
});

test("1 000 livres : restauration, envoi complet, affichage fluide et curseurs de reprise", async ({ browser }) => {
  test.setTimeout(240_000);
  const email = newEmail();
  const { page } = await device(browser, email, "up");
  const t0 = Date.now();
  await restoreSample(page, 974);
  console.log(`restauration locale : ${Date.now() - t0} ms`);
  await expect(page.getByTestId("sync").first()).toHaveAttribute("data-state", "synced", { timeout: 150_000 });
  console.log(`envoi complet : ${Math.round((Date.now() - t0) / 1000)} s`);
  expect((await table(page, "books")).length).toBe(1000);
  for (const [name, path] of [["grille", "bibliotheque"], ["recherche", "recherche"], ["statistiques", "statistiques"]] as const) {
    await go(page, "accueil"); await page.waitForTimeout(500);
    const ms = await page.evaluate(async (p) => { const t = performance.now(); location.hash = `#/${p}`; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; }, path);
    console.log(`${name} : ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(1000);
  }
  await go(page, "bibliotheque");
  const worst = await page.evaluate(async () => {
    let last = performance.now(), worst = 0;
    for (let i = 0; i < 90; i++) { scrollBy(0, 160); await new Promise(requestAnimationFrame); const n = performance.now(); worst = Math.max(worst, n - last); last = n; }
    return worst;
  });
  console.log(`défilement, image la plus lente : ${Math.round(worst)} ms`);
  expect(worst).toBeLessThan(400);
  // Réouverture : seules les fiches modifiées depuis la dernière visite sont relues.
  await page.waitForTimeout(1000);
  const cursor = await table<{ key: string; value: unknown }>(page, "meta");
  console.log("curseurs enregistrés :", cursor.length);
  expect(cursor.length).toBeGreaterThan(0);
  await page.reload(); await synced(page);
  expect((await table(page, "books")).length).toBe(1000);
});
