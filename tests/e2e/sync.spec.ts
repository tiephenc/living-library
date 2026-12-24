import { expect, test, type Page } from "@playwright/test";
import { addManual, device, go, newEmail, openBook, synced, table } from "./helpers";

/** Les quinze points de synchronisation du cahier des charges, entre deux appareils isolés. */
const pair = async (browser: Parameters<typeof device>[0]) => {
  const email = newEmail();
  const a = await device(browser, email, "up"), b = await device(browser, email, "in", { viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });
  return { a: a.page, b: b.page, ctxA: a.context, ctxB: b.context, errors: [...a.errors, ...b.errors] };
};
const rate = async (page: Page, value: number) => { const s = page.getByRole("slider", { name: "Ma note" }); const box = (await s.boundingBox())!; await s.click({ position: { x: box.width * (value / 5) - 4, y: box.height / 2 } }); };
const note = async (page: Page) => { if ((page.viewportSize()!.width) < 900) await page.getByRole("radio", { name: /^Carnet/ }).click(); };

async function png(page: Page, w: number, h: number, color: string) {
  return Buffer.from(await page.evaluate(([w, h, color]) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d")!;
    g.fillStyle = color as string; g.fillRect(0, 0, w as number, h as number);
    // Bruit : une image difficile à compresser, comme une vraie photo.
    for (let i = 0; i < 60000; i++) { g.fillStyle = `hsl(${Math.random() * 360} 60% 50% / .5)`; g.fillRect(Math.random() * (w as number), Math.random() * (h as number), 14, 14); }
    return c.toDataURL("image/png").split(",")[1]!;
  }, [w, h, color] as const), "base64");
}

test("ajout, note, texte et suppression se propagent dans les deux sens, sans rechargement", async ({ browser }) => {
  const { a, b } = await pair(browser);
  await addManual(a, "Pays de neige", "Yasunari Kawabata");
  await go(b, "bibliotheque");
  await expect(b.locator(".tile", { hasText: "Pays de neige" })).toBeVisible();

  await openBook(b, "Pays de neige");
  await openBook(a, "Pays de neige");
  await rate(b, 4.5);
  await expect(a.getByRole("slider", { name: "Ma note" })).toHaveAttribute("aria-valuenow", "4.5");

  await a.getByRole("button", { name: "Note", exact: true }).click();
  await a.getByLabel("Texte de la note").fill("Le miroir et la nuit.");
  await a.getByRole("button", { name: "Terminer" }).click();
  await note(b);
  await expect(b.getByText("Le miroir et la nuit.")).toBeVisible();
  await b.getByRole("button", { name: "Modifier la note" }).click();
  await b.getByLabel("Texte de la note").fill("Le miroir, la nuit et la neige.");
  await b.getByRole("button", { name: "Terminer" }).click();
  await expect(a.getByText("Le miroir, la nuit et la neige.")).toBeVisible();

  await a.getByRole("button", { name: "Mettre à la corbeille" }).click();
  await expect(b.getByText("est dans la corbeille")).toBeVisible();
  await go(a, "reglages");
  await a.locator(".trash").getByRole("button", { name: "Supprimer" }).click();
  await a.getByRole("dialog").getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(b.getByText("Ce livre n’est plus dans la bibliothèque")).toBeVisible();
  await synced(a); await synced(b);
  expect((await table<{ deleted: boolean }>(b, "books")).every((x) => x.deleted)).toBe(true);
});

test("une couverture personnelle est compressée, synchronisée, puis remplacée proprement", async ({ browser }) => {
  const { a, b } = await pair(browser);
  await addManual(a, "Livre illustré");
  await openBook(a, "Livre illustré");
  const upload = async (color: string) => {
    await a.getByRole("button", { name: "Modifier la fiche" }).click();
    await a.getByRole("dialog").locator("input[type=file]").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await png(a, 2400, 3200, color) });
    await a.getByRole("dialog").getByLabel("Zoom").fill("1.2");
    await a.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
    await expect(a.getByRole("dialog")).toHaveCount(0);
  };
  await upload("#2f5552");
  type Cover = { id: string; full?: ArrayBuffer; thumb?: ArrayBuffer };
  const sizes = () => a.evaluate(async () => { const name = (await indexedDB.databases()).find((d) => /^tll-/.test(d.name!))!.name!; return new Promise<{ id: string; full: number; thumb: number }[]>((ok) => { const o = indexedDB.open(name); o.onsuccess = () => { const r = o.result.transaction("covers").objectStore("covers").getAll(); r.onsuccess = () => { o.result.close(); ok((r.result as Cover[]).map((c) => ({ id: c.id, full: c.full!.byteLength, thumb: c.thumb!.byteLength }))); }; }; }); });
  const [first] = await sizes();
  console.log(`couverture : ${Math.round(first!.full / 1024)} Ko, miniature : ${Math.round(first!.thumb / 1024)} Ko`);
  expect(first!.full).toBeLessThanOrEqual(400 * 1024);
  expect(first!.full).toBeGreaterThan(20 * 1024);
  expect(first!.thumb).toBeLessThanOrEqual(48 * 1024);

  await openBook(b, "Livre illustré");
  await expect(b.locator(".book-cover img[data-loaded]")).toBeVisible();
  await synced(a);
  await upload("#7a2e2e");
  await synced(a);
  await expect.poll(async () => (await table<{ coverId: string }>(b, "books"))[0]!.coverId).not.toBe(first!.id);
  await expect(b.locator(".book-cover img[data-loaded]")).toBeVisible();
  // L'ancienne image a quitté le serveur, la nouvelle y est.
  await expect.poll(async () => (await sizes()).map((c) => c.id).includes(first!.id)).toBe(false);
});

test("hors connexion : tout reste utilisable, survit à une fermeture, puis part au retour du réseau", async ({ browser }) => {
  const { a, b, ctxA } = await pair(browser);
  await addManual(a, "Avant la coupure");
  await synced(a);
  await a.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await ctxA.setOffline(true);
  await addManual(a, "Écrit dans le train", "Voyageur");
  await openBook(a, "Écrit dans le train");
  await rate(a, 4);
  await a.getByRole("button", { name: "Citation", exact: true }).click();
  await a.getByLabel("Texte de la citation").fill("Une phrase notée sans réseau.");
  await a.getByRole("button", { name: "Terminer" }).click();
  await expect(a.getByTestId("sync")).toHaveAttribute("data-state", "pending");

  await expect(a.getByText("Une phrase notée sans réseau.")).toBeVisible();

  // Rechargement complet sans réseau : l'application et les données viennent de l'appareil.
  await a.reload();
  await expect(a.getByRole("heading", { level: 1, name: "Écrit dans le train" })).toBeVisible();
  await expect(a.getByText("Une phrase notée sans réseau.")).toBeVisible();
  expect((await table(a, "outbox")).length).toBeGreaterThan(0);
  await go(b, "bibliotheque");
  await expect(b.locator(".tile", { hasText: "Écrit dans le train" })).toHaveCount(0);

  await ctxA.setOffline(false);
  await synced(a);
  expect(await table(a, "outbox")).toEqual([]);
  await expect(b.locator(".tile", { hasText: "Écrit dans le train" })).toBeVisible();
  await openBook(b, "Écrit dans le train");
  await expect(b.getByRole("slider", { name: "Ma note" })).toHaveAttribute("aria-valuenow", "4");
  await note(b);
  await expect(b.getByText("Une phrase notée sans réseau.")).toBeVisible();
});

test("modifications concurrentes : champs différents fusionnés, même champ gardé en deux versions", async ({ browser }) => {
  const { a, b, ctxA, ctxB } = await pair(browser);
  await addManual(a, "Livre partagé");
  await synced(a);
  await openBook(a, "Livre partagé");
  await a.getByRole("button", { name: "Note", exact: true }).click();
  await a.getByLabel("Texte de la note").fill("Texte commun.");
  await a.getByRole("button", { name: "Terminer" }).click();
  await openBook(b, "Livre partagé");
  await note(b);
  await expect(b.getByText("Texte commun.")).toBeVisible();
  await synced(a); await synced(b);
  await ctxA.setOffline(true); await ctxB.setOffline(true);

  const write = async (p: Page, text: string) => { await p.getByRole("button", { name: "Modifier la note" }).click(); await p.getByLabel("Texte de la note").fill(text); await p.getByRole("button", { name: "Terminer" }).click(); };
  await write(a, "Version de l’ordinateur.");
  await write(b, "Version du téléphone.");
  // Métadonnée sur l'un, note personnelle sur l'autre : aucun conflit attendu.
  await a.getByRole("button", { name: "Modifier la fiche" }).click();
  await a.getByRole("dialog").getByLabel("Éditeur").fill("Gallimard");
  await a.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await rate(b, 3);
  await expect(b.getByRole("slider", { name: "Ma note" })).toHaveAttribute("aria-valuenow", "3");

  await ctxA.setOffline(false);
  await synced(a);
  await ctxB.setOffline(false);
  for (const p of [a, b]) {
    await expect.poll(async () => (await table<{ rating: number; publisher: string }>(p, "books")).map((x) => [x.rating, x.publisher])).toEqual([[3, "Gallimard"]]);
    await expect.poll(async () => (await table<{ deleted: boolean }>(p, "conflicts")).filter((c) => !c.deleted).length).toBe(1);
  }
  const [c] = await table<{ mine: string; theirs: string; field: string }>(a, "conflicts");
  expect(c).toMatchObject({ field: "text", mine: "Version du téléphone.", theirs: "Version de l’ordinateur." });

  await a.getByRole("link", { name: /deux versions/ }).click();
  await a.getByRole("button", { name: "Garder les deux textes à la suite" }).click();
  for (const p of [a, b]) await expect.poll(async () => (await table<{ text: string }>(p, "notes"))[0]!.text).toBe("Version de l’ordinateur.\n\nVersion du téléphone.");
  await expect.poll(async () => (await table<{ deleted: boolean }>(b, "conflicts")).every((x) => x.deleted)).toBe(true);
});

test("supprimer d’un côté, modifier de l’autre : rien n’est perdu sans demander", async ({ browser }) => {
  const { a, b, ctxA, ctxB } = await pair(browser);
  await addManual(a, "Livre disputé");
  await openBook(a, "Livre disputé");
  await a.getByRole("button", { name: "Note", exact: true }).click();
  await a.getByLabel("Texte de la note").fill("Note fragile.");
  await a.getByRole("button", { name: "Terminer" }).click();
  await openBook(b, "Livre disputé"); await note(b);
  await expect(b.getByText("Note fragile.")).toBeVisible();
  await synced(a); await synced(b);
  await ctxA.setOffline(true); await ctxB.setOffline(true);
  await a.getByRole("button", { name: "Modifier la note" }).click();
  await a.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await b.getByRole("button", { name: "Modifier la note" }).click();
  await b.getByLabel("Texte de la note").fill("Note fragile, enrichie.");
  await b.getByRole("button", { name: "Terminer" }).click();
  await ctxA.setOffline(false); await synced(a);
  await ctxB.setOffline(false);
  for (const p of [a, b]) {
    await expect.poll(async () => (await table<{ text: string; deleted: boolean; page: null }>(p, "notes")).map((n) => [n.text, n.deleted])).toEqual([["Note fragile, enrichie.", false]]);
    await expect.poll(async () => (await table<{ deleted: boolean; field: string }>(p, "conflicts")).filter((c) => !c.deleted).map((c) => c.field)).toEqual(["deleted"]);
  }
});

test("un troisième appareil récupère toute la bibliothèque, et chaque compte reste étanche", async ({ browser }) => {
  const email = newEmail();
  const a = await device(browser, email, "up");
  await addManual(a.page, "Livre privé");
  await synced(a.page);
  const c = await device(browser, email, "in");
  await go(c.page, "bibliotheque");
  await expect(c.page.locator(".tile", { hasText: "Livre privé" })).toBeVisible();
  const other = await device(browser, newEmail(), "up");
  await synced(other.page);
  expect(await table(other.page, "books")).toEqual([]);
});
