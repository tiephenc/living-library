import { expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";
import { sampleBackup } from "./fixture";

export const PASSWORD = "jungle-et-papier";
export const newEmail = () => `lecteur-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.org`;

export async function sign(page: Page, email: string, mode: "up" | "in") {
  await page.goto("/");
  if (mode === "up") await page.getByRole("button", { name: "Créer un compte" }).click();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByRole("button", { name: mode === "up" ? "Créer mon compte" : "Se connecter" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
}
/** Les catalogues réels ne répondent pas pendant les tests ; un parcours qui en a besoin pose ses propres réponses ensuite. */
export const quiet = (context: BrowserContext) => context.route(/openlibrary\.org|catalogue\.bnf\.fr|inventaire\.io|googleapis\.com\/books|api\.tvmaze\.com|wikidata\.org|wikipedia\.org/, (r) => r.abort());
/** Un « appareil » = un contexte isolé : son propre IndexedDB, son propre cache, sa propre session. */
export async function device(browser: Browser, email: string, mode: "up" | "in", options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4173", locale: "fr-FR", viewport: { width: 1440, height: 900 }, ...options });
  await quiet(context);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${e.message}\n${e.stack}`));
  await sign(page, email, mode);
  return { context, page, errors };
}
export const go = async (page: Page, path: string) => { await page.evaluate((p) => { location.hash = `#/${p}`; }, path); };
export const synced = (page: Page) => expect(page.getByTestId("sync").first()).toHaveAttribute("data-state", "synced", { timeout: 30_000 });

export async function addManual(page: Page, title: string, author = "") {
  await page.getByRole("button", { name: "Ajouter un livre" }).first().click();
  const d = page.getByRole("dialog");
  await d.getByRole("radio", { name: "Écrire" }).click();
  await d.getByRole("button", { name: "Je l’ai, pas encore lu" }).click();
  await d.getByLabel("Titre", { exact: true }).fill(title);
  if (author) await d.getByLabel("Auteur").fill(author);
  await d.getByRole("button", { name: "Ajouter à la bibliothèque" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
export const openBook = async (page: Page, title: string) => {
  await go(page, "recherche");
  await page.getByLabel("Recherche globale").fill(title);
  await page.locator(".tile", { hasText: title }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
};
export async function restoreSample(page: Page, extra = 0) {
  await go(page, "reglages");
  await page.locator("#sauvegarde input[type=file]").setInputFiles({ name: "exemple.zip", mimeType: "application/zip", buffer: sampleBackup(extra) });
  await page.getByRole("dialog").getByRole("button", { name: "Restaurer" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 60_000 });
}
/** Lit la base locale de l'appareil. */
export const table = <T = Record<string, unknown>>(page: Page, name: string) => page.evaluate(async (name) => {
  const db = (await indexedDB.databases()).find((d) => /^tll-/.test(d.name ?? ""))!;
  return new Promise<unknown[]>((ok, no) => { const o = indexedDB.open(db.name!); o.onerror = () => no(o.error); o.onsuccess = () => { const r = o.result.transaction(name).objectStore(name).getAll(); r.onsuccess = () => { o.result.close(); ok(r.result); }; }; });
}, name) as Promise<T[]>;
