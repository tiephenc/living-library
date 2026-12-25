import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync, strFromU8 } from "fflate";
import { addManual, device, go, newEmail, openBook, PASSWORD, restoreSample, synced, table } from "./helpers";

const ISBN = "9782070360024";
const open = async (browser: Parameters<typeof device>[0]) => {
  const email = newEmail();
  const d = await device(browser, email, "up");
  return { ...d, email };
};
/** Catalogues simulés, au format réel des deux API : les tests ne dépendent pas de leur disponibilité. */
async function catalogs(page: Page, options: { googleDown?: boolean } = {}) {
  await page.route(/openlibrary\.org\/search\.json/, (r) => r.fulfill({ json: { docs: [{ key: "/works/OL1W", title: "L’Étranger", author_name: ["Albert Camus"], first_publish_year: 1942, number_of_pages_median: 185, language: ["fre"], editions: { docs: [{ title: "L’Étranger", isbn: [ISBN], publisher: ["Gallimard"], publish_date: ["1971"], language: ["fre"] }] } }] } }));
  await page.route(/openlibrary\.org\/works/, (r) => r.fulfill({ json: { description: "Un homme, un soleil." } }));
  await page.route(/catalogue\.bnf\.fr/, (r) => r.fulfill({ contentType: "text/xml", body: "<srw/>" }));
  await page.route(/inventaire\.io/, (r) => r.fulfill({ json: { entities: {}, results: [] } }));
  await page.route(/googleapis\.com\/books/, (r) => (options.googleDown ? r.fulfill({ status: 429, body: "{}" }) : r.fulfill({ json: { items: [] } })));
}
/** Dessine un vrai code EAN-13. */
const drawBarcode = (code: string) => {
  const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
  const P = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
  const R = (d: number) => L[d]!.replace(/./g, (c) => (c === "1" ? "0" : "1")), G = (d: number) => [...R(d)].reverse().join("");
  const n = [...code].map(Number), par = P[n[0]!]!;
  const bits = `101${n.slice(1, 7).map((d, i) => (par[i] === "L" ? L[d] : G(d))).join("")}01010${n.slice(7).map(R).join("")}101`;
  const c = Object.assign(document.createElement("canvas"), { width: 640, height: 360 }), g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, 640, 360); g.fillStyle = "#000";
  [...bits].forEach((b, i) => { if (b === "1") g.fillRect(130 + i * 4, 60, 4, 220); });
  return c;
};
const rate = async (page: Page, v: number) => { const s = page.getByRole("slider", { name: "Ma note" }); const b = (await s.boundingBox())!; await s.click({ position: { x: b.width * (v / 5) - 4, y: b.height / 2 } }); };

test("compte : création, déconnexion, mauvais mot de passe, connexion, session gardée", async ({ browser }) => {
  const { page, email, errors } = await open(browser);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  await go(page, "reglages");
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /déconnecter/i });
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.locator("input[type=password]").fill("faux-mot-de-passe");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("ajout par ISBN, catalogue en panne partielle, doublon reconnu, description récupérée", async ({ browser }) => {
  const { page } = await open(browser);
  await catalogs(page, { googleDown: true });
  await page.getByRole("button", { name: "Ajouter un livre" }).first().click();
  await expect(page.getByLabel("Titre, auteur ou ISBN")).toBeFocused();
  await page.getByLabel("Titre, auteur ou ISBN").fill("978-2-07-036002-4");
  await expect(page.getByText(/Google Books ne répond pas/)).toBeVisible();
  await page.getByRole("button", { name: "Ajouter L’Étranger" }).click();
  await openBook(page, "L’Étranger");
  await expect(page.getByText("Un homme, un soleil.")).toBeVisible();
  const [b] = await table<Record<string, unknown>>(page, "books");
  expect(b).toMatchObject({ isbn: ISBN, publisher: "Gallimard", pageCount: 185, language: "fr", authors: ["Albert Camus"] });
  await page.getByRole("button", { name: "Ajouter un livre" }).first().click();
  await page.getByLabel("Titre, auteur ou ISBN").fill(ISBN);
  await expect(page.getByRole("button", { name: "Déjà là" })).toBeVisible();
});

test("couverture et infos : copie à l'ajout, puis fiche existante complétée", async ({ browser }) => {
  const { page } = await open(browser);
  await catalogs(page);
  const image = await page.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 300, height: 460 }), g = c.getContext("2d")!; g.fillStyle = "#a03020"; g.fillRect(0, 0, 300, 460); return c.toDataURL("image/png").split(",")[1]!; });
  const uri = `isbn:${ISBN}`;
  await page.route(/inventaire\.io\/api\/entities/, (r) => r.fulfill({ json: { entities: { "inv:1": { type: "edition", labels: { fromclaims: "L’Étranger" }, claims: { "wdt:P1104": [192] }, image: { url: "/img/entities/abc" } } }, redirects: { [uri]: "inv:1" } } }));
  await page.route(/inventaire\.io\/img/, (r) => r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: Buffer.from(image, "base64") }));
  const covers = async () => (await table<{ title: string; coverId: string | null }>(page, "books")).find((b) => b.title === "L’Étranger")?.coverId ?? null;

  // Une fiche écrite à la main, sans rien d'autre que son titre.
  await addManual(page, "L’Étranger", "Albert Camus");
  await openBook(page, "L’Étranger");
  await page.getByRole("button", { name: /Compléter la fiche/ }).click();
  const sheet = page.getByRole("dialog", { name: "Compléter la fiche" });
  await expect(sheet.getByLabel("Titre, auteur ou ISBN")).toHaveValue("L’Étranger Albert Camus");
  await sheet.getByRole("button", { name: "Voir L’Étranger" }).click();
  await sheet.getByRole("button", { name: "Choisir ce livre" }).click();
  await expect(sheet.getByRole("checkbox", { name: /Couverture/ })).toBeChecked();
  await expect(sheet.getByRole("checkbox", { name: /Éditeur/ })).toBeChecked();
  await sheet.getByRole("button", { name: "Reprendre la sélection" }).click();
  await expect(page.getByLabel("Éditeur")).toHaveValue("Gallimard");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await covers()).not.toBeNull();
  expect((await table(page, "books"))[0]).toMatchObject({ isbn: ISBN, publisher: "Gallimard", pageCount: 185, description: "Un homme, un soleil." });

  // Le même livre, ajouté en un geste : la couverture suit toute seule.
  await page.getByRole("button", { name: "Mettre à la corbeille" }).click();
  await page.getByRole("button", { name: "Ajouter un livre" }).first().click();
  await page.getByLabel("Titre, auteur ou ISBN").fill(ISBN);
  await page.getByRole("button", { name: "Ajouter L’Étranger" }).click();
  await expect.poll(async () => (await table<{ trashedAt: number | null; coverId: string | null }>(page, "books")).find((b) => !b.trashedAt)?.coverId ?? null).not.toBeNull();
});

test("tous les catalogues muets : message clair et saisie manuelle", async ({ browser }) => {
  const { page } = await open(browser);
  await page.route(/openlibrary\.org|googleapis\.com\/books|catalogue\.bnf\.fr|inventaire\.io/, (r) => r.abort());
  await page.getByRole("button", { name: "Ajouter un livre" }).first().click();
  await page.getByLabel("Titre, auteur ou ISBN").fill("Livre introuvable");
  await expect(page.getByRole("alert")).toContainText("Aucun catalogue ne répond");
  await page.getByRole("button", { name: "Écrire la fiche à la main" }).click();
  await expect(page.getByRole("dialog").getByLabel("Titre", { exact: true })).toHaveValue("Livre introuvable");
  await page.getByRole("dialog").getByRole("button", { name: "Ajouter à mes envies" }).click();
  await openBook(page, "Livre introuvable");
});

test("code-barres : lu par la caméra (flux simulé) puis par une photo", async ({ browser }) => {
  const { page } = await open(browser);
  await catalogs(page);
  await page.evaluate(([src, isbn]) => {
    const draw = new Function(`return (${src})`)() as (c: string) => HTMLCanvasElement;
    navigator.mediaDevices.getUserMedia = async () => {
      const c = draw(isbn!), s = c.captureStream(15);
      setInterval(() => { const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, 2, 2); }, 60);
      return s;
    };
  }, [drawBarcode.toString(), ISBN]);
  await page.getByRole("button", { name: "Ajouter un livre" }).first().click();
  await page.getByRole("radio", { name: "Scanner" }).click();
  await expect(page.getByLabel("Titre, auteur ou ISBN")).toHaveValue(ISBN, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Ajouter L’Étranger" })).toBeVisible();

  const png = await page.evaluate(([src, isbn]) => (new Function(`return (${src})`)() as (c: string) => HTMLCanvasElement)(isbn!).toDataURL("image/png").split(",")[1]!, [drawBarcode.toString(), ISBN]);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("refus", "NotAllowedError"); }; });
  await page.getByRole("radio", { name: "Scanner" }).click();
  await expect(page.getByRole("alert")).toContainText("refusé");
  await page.locator("input[type=file][capture]").setInputFiles({ name: "code.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.getByLabel("Titre, auteur ou ISBN")).toHaveValue(ISBN);
});

test("fiche, dimensions physiques, statut, demi-étoile, favori", async ({ browser }) => {
  const { page } = await open(browser);
  await addManual(page, "Walden", "Henry David Thoreau");
  await openBook(page, "Walden");
  await page.getByRole("button", { name: "Modifier la fiche" }).click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Nombre de pages").fill("400");
  const auto = await d.getByTestId("dims").textContent();
  await d.getByLabel("Nombre de pages").fill("900");
  expect(await d.getByTestId("dims").textContent()).not.toBe(auto);
  await d.getByLabel("ISBN").fill("9782070360025");
  await d.getByRole("button", { name: "Enregistrer" }).click();
  await expect(d.getByRole("alert")).toContainText("ISBN");
  await d.getByLabel("ISBN").fill(ISBN);
  await d.getByRole("button", { name: "Enregistrer" }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole("button", { name: "En cours", exact: true }).click();
  await rate(page, 3.5);
  await expect(page.getByRole("slider", { name: "Ma note" })).toHaveAttribute("aria-valuetext", "3,5 sur 5");
  await page.getByRole("button", { name: "Ajouter aux favoris" }).click();
  await expect(page.getByRole("button", { name: "Retirer des favoris" })).toBeVisible();
  await go(page, "journal");
  await expect(page.getByText("Walden").first()).toBeVisible();
  expect((await table<Record<string, unknown>>(page, "books"))[0]).toMatchObject({ rating: 3.5, status: "reading", favorite: true, pageCount: 900 });
});

test("relectures : chaque lecture garde ses dates, sa note, et compte séparément", async ({ browser }) => {
  const { page } = await open(browser);
  await addManual(page, "Botchan", "Natsume Sōseki");
  await openBook(page, "Botchan");
  const log = async (button: RegExp, start: string, end: string, thought: string) => {
    await page.getByRole("button", { name: button }).click();
    const d = page.getByRole("dialog");
    await d.getByLabel("Début").fill(start); await d.getByLabel("Fin").fill(end); await d.getByLabel("Réflexions").fill(thought);
    await d.locator("button[type=submit]").click();
    await expect(d).toHaveCount(0);
  };
  await log(/Consigner une lecture/, "2021-03-01", "2021-03-09", "Première fois.");
  await log(/Ajouter une relecture/, "2025-05-01", "2025-05-04", "Autre livre.");
  await expect(page.getByText("Première fois.")).toBeVisible();
  await expect(page.getByText("Autre livre.")).toBeVisible();
  await expect(page.getByText(/2 lectures\./)).toBeVisible();
  await go(page, "journal");
  await expect(page.locator("main")).toContainText(/mai 2025/i);
  await expect(page.locator("main")).toContainText(/mars 2021/i);
  await go(page, "statistiques");
  await expect(page.locator("main")).toContainText("1 relecture");
});

test("critique, note et citation retrouvées dans le carnet et la recherche ; fiche vide sans trace", async ({ browser }) => {
  const { page } = await open(browser);
  await addManual(page, "Les Vagues", "Virginia Woolf");
  await openBook(page, "Les Vagues");
  await page.getByRole("button", { name: "Écrire une critique" }).click();
  await page.getByLabel("Texte de la critique").fill("Six voix, une seule mer.");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Citation", exact: true }).click();
  await page.getByLabel("Texte de la citation").fill("Le soleil ne s’était pas encore levé.");
  await page.getByRole("dialog").getByLabel("Page").fill("9");
  await page.getByRole("button", { name: "Terminer" }).click();
  await page.getByRole("button", { name: "Note", exact: true }).click();
  await expect(page.getByLabel("Texte de la note")).toBeVisible();
  await page.getByRole("button", { name: "Terminer" }).click();
  await expect.poll(async () => (await table<{ deleted: boolean }>(page, "notes")).filter((n) => !n.deleted).length).toBe(0);
  await go(page, "carnet");
  await expect(page.getByText("Le soleil ne s’était pas encore levé.")).toBeVisible();
  await go(page, "recherche");
  await page.getByLabel("Recherche globale").fill("pas ENCORE leve");
  await expect(page.locator("main")).toContainText("Les Vagues");
  await page.getByLabel("Recherche globale").fill("seule mer");
  await expect(page.locator("main")).toContainText("Six voix, une seule mer.");
});

test("classement personnel : création, ordre au glisser et aux boutons, ordre durable", async ({ browser }) => {
  const { page } = await open(browser);
  await restoreSample(page);
  await go(page, "liste/l0");
  const names = () => page.locator(".sortable li strong").allTextContents();
  await expect(page.locator(".sortable li").first()).toBeVisible();
  const before = await names();
  await page.getByRole("button", { name: `Descendre ${before[0]}` }).click();
  await expect.poll(names).toEqual([before[1], before[0], ...before.slice(2)]);
  // Les lignes glissent vers leur nouvelle place : les mesurer pendant ce mouvement fausserait le point de dépose.
  await expect.poll(() => page.locator(".sortable").evaluate((ol) => [...ol.children].reduce((n, li) => n + li.getAnimations().length, 0))).toBe(0);
  const grip = page.locator(".grip"), from = (await grip.nth(2).boundingBox())!, to = (await grip.nth(0).boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 20); await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y - 30, { steps: 5 }); await page.mouse.move(from.x + 10, to.y + 4, { steps: 10 }); await page.mouse.up();
  await expect.poll(async () => (await names())[0]).toBe(before[2]);
  const after = await names();
  // L'écran précède l'enregistrement de quelques millisecondes, et l'état affiché est encore « synchronisé » : attendre la base locale.
  const saved = async () => {
    const titles = new Map((await table<{ id: string; title: string }>(page, "books")).map((b) => [b.id, b.title]));
    return (await table<{ id: string; bookIds: string[] }>(page, "lists")).find((l) => l.id === "l0")!.bookIds.map((id) => titles.get(id));
  };
  await expect.poll(saved).toEqual(after);
  await synced(page);
  await page.reload();
  await expect(page.locator(".sortable li").first()).toBeVisible();
  const shown = await names();
  // Échec rare, vu seulement sur GitHub : l'état local accompagne le message, pour en trouver la cause.
  expect(shown, JSON.stringify({ liste: (await table(page, "lists")).filter((l) => l.id === "l0"), file: (await table(page, "outbox")).filter((o) => o.id === "l0"), conflits: await table(page, "conflicts") })).toEqual(after);
  await go(page, "classements");
  await page.getByRole("radio", { name: /Mes listes/ }).click();
  await page.getByRole("button", { name: "Nouvelle liste" }).click();
  await page.getByRole("dialog").getByLabel("Titre", { exact: true }).fill("Livres d’hiver");
  await page.getByRole("dialog").getByRole("button", { name: "Créer la liste" }).click();
  await expect(page.locator("h1", { hasText: "Livres d’hiver" })).toBeVisible();
});

test("bilan annuel exact et exporté en image", async ({ browser }) => {
  const { page } = await open(browser);
  await restoreSample(page);
  const year = new Date().getFullYear();
  await go(page, `statistiques/${year}`);
  const rows = await table<{ endDate: string | null; state: string }>(page, "readingSessions");
  const n = rows.filter((s) => s.state === "finished" && s.endDate?.startsWith(String(year))).length;
  await expect(page.locator("main")).toContainText(`${n} lectures achevées`);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exporter en image" }).click()]);
  expect(readFileSync(await file.path()).byteLength).toBeGreaterThan(30_000);
});

test("sauvegarde complète, puis restauration sur un autre compte sans doublon", async ({ browser }) => {
  const { page } = await open(browser);
  await restoreSample(page);
  await openBook(page, "Walden");
  await page.getByRole("button", { name: "Modifier la fiche" }).click();
  const img = await page.evaluate(() => { const c = Object.assign(document.createElement("canvas"), { width: 500, height: 800 }); const g = c.getContext("2d")!; g.fillStyle = "#486b3a"; g.fillRect(0, 0, 500, 800); return c.toDataURL("image/jpeg").split(",")[1]!; });
  await page.getByRole("dialog").locator("input[type=file]").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from(img, "base64") });
  await page.getByRole("dialog").getByLabel("Zoom").waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await go(page, "reglages");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exporter la bibliothèque" }).click()]);
  const zip = readFileSync(await file.path());
  const entries = unzipSync(new Uint8Array(zip));
  expect(Object.keys(entries).some((k) => k.startsWith("couvertures/"))).toBe(true);
  const json = JSON.parse(strFromU8(entries["bibliotheque.json"]!));
  expect(json.books.length).toBe(26);

  const other = await open(browser);
  const restore = async () => {
    await go(other.page, "reglages");
    await other.page.locator("#sauvegarde input[type=file]").setInputFiles({ name: "s.zip", mimeType: "application/zip", buffer: zip });
    await other.page.getByRole("dialog").getByRole("button", { name: "Restaurer" }).click();
    await expect(other.page.getByRole("dialog")).toHaveCount(0, { timeout: 60_000 });
  };
  await restore(); await restore();
  const alive = async (t: string) => (await table<{ deleted: boolean }>(other.page, t)).filter((x) => !x.deleted).length;
  expect(await alive("books")).toBe(26);
  for (const t of ["readingSessions", "quotes", "notes", "reviews", "lists", "collections"]) expect(await alive(t)).toBe(json[t].length);
  expect((await table(other.page, "covers")).length).toBe(1);
  expect(other.errors).toEqual([]);
});

test("PWA : manifeste, service worker et ouverture à froid sans réseau", async ({ browser }) => {
  const { page, context } = await open(browser);
  await addManual(page, "Livre de poche");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>("link[rel=manifest]")!.href)).json());
  expect(manifest).toMatchObject({ display: "standalone", short_name: "Living Library" });
  expect(await page.locator("link[rel=apple-touch-icon]").count()).toBe(1);
  await context.setOffline(true);
  await page.close();
  const cold = await context.newPage();
  await cold.goto("/#/bibliotheque");
  await expect(cold.locator(".tile", { hasText: "Livre de poche" })).toBeVisible();
  for (const p of ["journal", "classements", "carnet", "statistiques", "recherche", "reglages"]) { await go(cold, p); await expect(cold.locator("main h1").first()).toBeVisible(); }
});

test("envies : à part de la bibliothèque, puis en rayon d’un geste", async ({ browser }) => {
  const { page, errors } = await open(browser);
  await addManual(page, "Déjà en rayon");
  await page.getByRole("button", { name: "Ajouter un livre" }).first().click();
  const d = page.getByRole("dialog");
  await d.getByRole("radio", { name: "Écrire" }).click();
  await d.getByLabel("Titre", { exact: true }).fill("Seulement une envie");
  await d.getByRole("button", { name: "Ajouter à mes envies" }).click();
  await expect(d).toHaveCount(0);
  await go(page, "bibliotheque");
  await expect(page.locator(".tile")).toHaveCount(1);
  await expect(page.locator(".page-head")).toContainText("1 livre");
  await page.getByRole("link", { name: "1 envie", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mes envies" })).toBeVisible();
  await expect(page.locator(".tile")).toHaveText(/Seulement une envie/);
  await openBook(page, "Seulement une envie");
  await page.getByRole("button", { name: "Je l’ai déjà" }).click();
  await expect(page.getByRole("button", { name: "Je ne l’ai pas, c’est une envie" })).toBeVisible();
  await go(page, "bibliotheque");
  await expect(page.locator(".tile")).toHaveCount(2);
  expect(errors).toEqual([]);
});
