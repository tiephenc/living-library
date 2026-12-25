import { expect, test } from "@playwright/test";
import { addManual, go, newEmail, openBook, restoreSample, sign } from "./helpers";

const PAGES = ["accueil", "decouvrir", "bibliotheque", "envies", "livre/b0", "journal", "classements", "liste/l0", "collection/c0", "carnet", "statistiques", `statistiques/${new Date().getFullYear()}`, "recherche", "reglages"];

test("téléphone : aucun débordement, cibles tactiles suffisantes, champs sans zoom iOS", async ({ page }) => {
  await sign(page, newEmail(), "up");
  await restoreSample(page);
  const small: string[] = [];
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 760 });
    for (const p of PAGES) {
      await go(page, p);
      await page.waitForTimeout(350);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${p} à ${width}px`).toBeLessThanOrEqual(0);
      small.push(...await page.evaluate((p) => [...document.querySelectorAll<HTMLElement>("button, a.btn, nav a, select, input:not([type=checkbox]):not([type=file])")].filter((e) => {
        const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 30 || r.width < 28);
      }).map((e) => `${p} : ${e.getAttribute("aria-label") ?? e.textContent} (${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)})`), p));
      const zoomed = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("input:not([type=checkbox]):not([type=file]), textarea")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.getAttribute("aria-label") ?? e.outerHTML.slice(0, 80)));
      expect(zoomed, p).toEqual([]);
    }
  }
  expect([...new Set(small)]).toEqual([]);
});

test("téléphone : ajouter, noter au doigt, consulter une citation", async ({ page }) => {
  await sign(page, newEmail(), "up");
  await addManual(page, "Le Bruit des feuilles");
  await openBook(page, "Le Bruit des feuilles");
  await page.waitForTimeout(500); // fin de la transition entre les deux pages
  const s = page.getByRole("slider", { name: "Ma note" }), b = (await s.boundingBox())!;
  await page.touchscreen.tap(b.x + b.width * 0.68, b.y + b.height / 2);
  await expect(s).toHaveAttribute("aria-valuenow", "3.5");
  await page.getByRole("radio", { name: /^Carnet/ }).click();
  await page.getByRole("button", { name: "Citation", exact: true }).click();
  await page.getByLabel("Texte de la citation").fill("Vert, puis or.");
  await page.getByRole("button", { name: "Terminer" }).click();
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Carnet" }).click();
  await expect(page.getByText("Vert, puis or.")).toBeVisible();
});
