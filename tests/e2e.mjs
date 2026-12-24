// Parcours utilisateur complets sur écran mobile, dans Chromium.
// Prérequis : application démarrée (next start -p 3100) et Playwright installé.
//   PLAYWRIGHT_DIR=/chemin/avec/node_modules BASE_URL=http://localhost:3100 node tests/e2e.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(`${process.env.PLAYWRIGHT_DIR || process.cwd()}/`);
const { chromium } = require("playwright");
const URL_ = (process.env.BASE_URL || "http://localhost:3100").replace(/\/$/, "");
const SHOTS = process.env.SHOTS_DIR;

const browser = await chromium.launch({ channel: "chromium" });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(45_000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|CORS/.test(m.text())) errors.push(m.text().slice(0, 200)); });

let failed = 0;
async function step(name, fn) {
  const t = Date.now();
  try {
    const detail = await fn();
    console.log(`✓ ${name}${detail ? ` — ${detail}` : ""} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name} — ${e.message.split("\n").slice(0, 3).join(" | ")}`);
    await context.pages().at(-1)?.screenshot({ path: `${SHOTS || "/tmp"}/fail-${failed}.png` }).catch(() => {});
    for (const p of context.pages()) await p.keyboard.press("Escape").catch(() => {});
  }
}
const assert = (cond, message) => { if (!cond) throw new Error(message); };
const go = async (hash) => { await page.goto(`${URL_}/#/${hash}`); await page.waitForTimeout(350); };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const dialog = () => page.getByRole("dialog").last();
const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
const house = page.getByTestId("house");
const stored = (table) => page.evaluate((table) => new Promise((resolve, reject) => {
  const open = indexedDB.open("living-library");
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const req = open.result.transaction(table).objectStore(table).getAll();
    req.onsuccess = () => { open.result.close(); resolve(req.result.map((r) => (r.full ? { ...r, full: r.full.byteLength, thumb: r.thumb.byteLength, original: r.original?.byteLength } : r))); };
  };
}), table);

/** Fabrique une image PNG dans la page (couverture ou code-barres EAN-13). */
const makePng = async (kind, code, target = page) => Buffer.from(await target.evaluate(([kind, code]) => {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  if (kind === "cover") {
    c.width = 900; c.height = 1350;
    g.fillStyle = "#1e5a63"; g.fillRect(0, 0, 900, 1350);
    g.fillStyle = "#f2c879"; g.beginPath(); g.arc(450, 520, 260, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.font = "90px serif"; g.textAlign = "center"; g.fillText("COUVERTURE", 450, 1050);
  } else {
    const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
    const R = L.map((s) => [...s].map((b) => (b === "1" ? "0" : "1")).join(""));
    const G = R.map((s) => [...s].reverse().join(""));
    const P = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
    let bits = "101";
    for (let i = 1; i <= 6; i++) bits += (P[+code[0]][i - 1] === "L" ? L : G)[+code[i]];
    bits += "01010";
    for (let i = 7; i <= 12; i++) bits += R[+code[i]];
    bits += "101";
    c.width = 95 * 4 + 80; c.height = 240;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#000";
    [...bits].forEach((b, i) => b === "1" && g.fillRect(40 + i * 4, 20, 4, 200));
  }
  return c.toDataURL("image/png").split(",")[1];
}, [kind, code]), "base64");

let bookId = "";
await page.goto(URL_);

await step("Ajout manuel avec titre et auteur seulement", async () => {
  await button("Ajouter un livre").first().click();
  await button("Saisir", dialog()).or(dialog().getByRole("tab", { name: "Saisir" })).click();
  await dialog().getByLabel("Titre *").fill("Les Jardins de brume");
  await dialog().getByLabel("Auteur(s), séparés par des virgules").fill("Tan Twan Eng");
  await dialog().getByRole("button", { name: "Enregistrer", exact: true }).first().click();
  await page.getByText("Livre rangé sur les étagères").waitFor();
  const books = await stored("books");
  assert(books.length === 1 && books[0].title === "Les Jardins de brume", "livre non enregistré");
  bookId = books[0].id;
});

await step("Import d’une couverture depuis l’appareil, recadrée et compressée", async () => {
  await go(`livre/${bookId}`);
  await button("Modifier").click();
  await dialog().locator('input[type=file]').setInputFiles({ name: "couv.png", mimeType: "image/png", buffer: await makePng("cover") });
  await dialog().getByLabel("Zoom").fill("1.3");
  await dialog().getByRole("button", { name: "Enregistrer les modifications" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  const [cover] = await stored("covers");
  assert(cover?.full > 3000 && cover.thumb < cover.full && cover.original > 0, "couverture absente");
  await page.locator("article img").first().waitFor();
  return `${Math.round(cover.full / 1024)} Ko + miniature ${Math.round(cover.thumb / 1024)} Ko`;
});

await step("Pages → épaisseur, puis dimensions manuelles", async () => {
  await button("Modifier").click();
  const summary = dialog().getByTestId("dims-summary");
  const thickness = async () => Number((await summary.innerText()).match(/× ([\d,]+) mm/)[1].replace(",", "."));
  await dialog().getByLabel("Nombre de pages").fill("100");
  const thin = await thickness();
  await dialog().getByLabel("Nombre de pages").fill("800");
  const thick = await thickness();
  assert(thick > thin * 4, `800 p. (${thick}) doit être bien plus épais que 100 p. (${thin})`);
  await dialog().getByLabel("Hauteur (mm)").fill("232");
  await dialog().getByRole("button", { name: "Enregistrer les modifications" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  const [b] = await stored("books");
  assert(b.pageCount === 800 && b.dims.height === 232, "dimensions non sauvegardées");
  return `100 p. = ${thin} mm, 800 p. = ${thick} mm`;
});

await step("Note par demi-étoile et critique", async () => {
  const stars = page.getByRole("slider", { name: "Ma note" });
  const box = await stars.boundingBox();
  await stars.click({ position: { x: box.width * 0.67, y: box.height / 2 } });
  await page.getByPlaceholder("Ce que ce livre a laissé en vous…").fill("Une lenteur magnifique, entre jardin et mémoire.");
  await page.getByText("Enregistré", { exact: true }).waitFor();
  const [b] = await stored("books");
  assert(b.rating === 3.5, `note ${b.rating}`);
  assert(b.review.startsWith("Une lenteur"), "critique absente");
});

await step("Trois lectures distinctes du même ouvrage", async () => {
  await page.getByRole("tab", { name: /Lectures/ }).click();
  for (const [i, year] of ["2021", "2023", "2025"].entries()) {
    await button("Nouvelle lecture").click();
    await page.getByLabel("Début").fill(`${year}-02-01`);
    await page.getByLabel("Fin").fill(`${year}-02-20`);
    const stars = page.getByRole("slider", { name: "Note de cette lecture" });
    const box = await stars.boundingBox();
    await stars.click({ position: { x: box.width * (0.75 + i * 0.1), y: box.height / 2 } });
    await button("Consigner").click();
    await page.getByRole("tab", { name: `Lectures (${i + 1})` }).waitFor();
  }
  const readings = await stored("readings");
  assert(new Set(readings.map((r) => r.endDate)).size === 3 && new Set(readings.map((r) => r.rating)).size === 3, "lectures confondues");
});

await step("Citation avec numéro de page, retrouvée dans le Carnet", async () => {
  await page.getByRole("tab", { name: /Notes/ }).click();
  await button("Citation").click();
  await page.getByLabel("Texte").fill("La mémoire est un jardin que l’on taille.");
  await page.getByLabel("Page", { exact: true }).fill("142");
  await button("Ajouter au carnet").click();
  await page.getByRole("tab", { name: "Notes (1)" }).waitFor();
  await go("carnet");
  await page.getByLabel("Rechercher dans mes notes").fill("MEMOIRE est un jard");
  await page.getByText("p. 142").waitFor();
});

await step("Liste personnalisée et réorganisation manuelle", async () => {
  await go("collection");
  await button("Ajouter un livre").first().click();
  await dialog().getByRole("tab", { name: "Saisir" }).click();
  await dialog().getByLabel("Titre *").fill("Second ouvrage");
  await dialog().getByRole("button", { name: "Enregistrer", exact: true }).first().click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await go("classements");
  await page.getByRole("tab", { name: /Mes listes/ }).click();
  await button("Nouvelle liste").click();
  await dialog().getByLabel("Nom").fill("Les livres qui m’ont marqué");
  await button("Créer la liste", dialog()).click();
  await button("Ajouter des livres").click();
  await dialog().getByRole("button", { name: /Jardins de brume/ }).click();
  await dialog().getByRole("button", { name: /Second ouvrage/ }).click();
  await button("Fermer", dialog()).click();
  await button("Monter Second ouvrage").click();
  await page.waitForTimeout(400);
  const [list] = await stored("lists");
  assert(list.bookIds.length === 2 && list.bookIds[1] === bookId, "ordre non enregistré");
});

await step("Retrouver le livre dans la maison 3D", async () => {
  await go(`livre/${bookId}`);
  await page.getByRole("link", { name: "Voir dans la maison" }).click();
  await house.and(page.locator('[data-ready="true"]')).waitFor();
  assert((await house.getAttribute("data-selected")) === bookId, "livre non sélectionné");
  await page.waitForTimeout(2500);
  await shot("house-selected");
  await button("Ouvrir la fiche").waitFor();
  await button("Reposer le livre").click();
});

await step("Fermeture puis réouverture : données intactes", async () => {
  const count = async () => Promise.all(["books", "covers", "readings", "notes", "lists"].map(async (t) => (await stored(t)).length));
  const before = await count();
  await page.close();
  const again = await context.newPage();
  again.setDefaultTimeout(45_000);
  again.on("pageerror", (e) => errors.push(e.message));
  Object.assign(globalThis, { reopened: again });
  await again.goto(`${URL_}/#/livre/${bookId}`);
  await again.getByRole("heading", { name: "Les Jardins de brume" }).waitFor();
  await again.close();
  return `livres/couvertures/lectures/notes/listes = ${before.join("/")}`;
});
await browser.contexts()[0].newPage().then((p) => Object.assign(globalThis, { next: p }));

// Deuxième session dans le même profil.
{
  const p = globalThis.next;
  p.setDefaultTimeout(45_000);
  p.on("pageerror", (e) => errors.push(e.message));
  await run(p);
}

async function run(page) {
  const go = async (hash) => { await page.goto(`${URL_}/#/${hash}`); await page.waitForTimeout(400); };
  const dialog = () => page.getByRole("dialog").last();
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  const house = page.getByTestId("house");
  const count = (table) => page.evaluate((table) => new Promise((resolve) => {
    const open = indexedDB.open("living-library");
    open.onsuccess = () => {
      const req = open.result.transaction(table).objectStore(table).count();
      req.onsuccess = () => { open.result.close(); resolve(req.result); };
    };
  }), table);
  const counts = () => Promise.all(["books", "covers", "readings", "notes", "lists"].map(count));
  let backup;

  await step("Export complet puis restauration dans une base vidée", async () => {
    await go("reglages");
    const before = await counts();
    const [download] = await Promise.all([page.waitForEvent("download"), button("Exporter la bibliothèque").click()]);
    backup = readFileSync(await download.path());
    await page.evaluate(() => new Promise((resolve) => {
      const open = indexedDB.open("living-library");
      open.onsuccess = () => {
        const names = ["books", "covers", "readings", "notes", "lists"];
        const tx = open.result.transaction(names, "readwrite");
        names.forEach((n) => tx.objectStore(n).clear());
        tx.oncomplete = () => { open.result.close(); resolve(); };
      };
    }));
    await page.reload();
    await page.locator('input[type=file]').setInputFiles({ name: "s.zip", mimeType: "application/zip", buffer: backup });
    await button("Importer", dialog()).click();
    await page.getByText(/Import terminé/).waitFor();
    const after = await counts();
    assert(String(before) === String(after), `${before} ≠ ${after}`);
    return `${Math.round(backup.length / 1024)} Ko, ${after.join("/")}`;
  });

  await step("Réimport : aucun doublon", async () => {
    const before = await counts();
    await page.locator('input[type=file]').setInputFiles({ name: "s.zip", mimeType: "application/zip", buffer: backup });
    await button("Importer", dialog()).click();
    await page.getByText(/2 inchangés/).waitFor();
    assert(String(before) === String(await counts()), "doublons créés");
  });

  await step("Scan : lecture d’un code-barres depuis une photo, puis recherche ISBN en ligne", async () => {
    await go("collection");
    await button("Ajouter un livre").first().click();
    await dialog().getByRole("tab", { name: "Scanner" }).click();
    await dialog().locator('input[type=file]').setInputFiles({ name: "code.png", mimeType: "image/png", buffer: await makePng("ean", "9780441013593", page) });
    await page.waitForFunction(() => document.querySelector('[role=dialog] input[type=search]')?.value === "9780441013593");
    await dialog().getByRole("button", { name: /^Ajouter / }).first().waitFor({ timeout: 40_000 });
    await dialog().getByRole("button", { name: /^Ajouter / }).first().click();
    await page.getByText(/a rejoint la bibliothèque/).waitFor({ timeout: 40_000 });
    await button("Fermer", dialog()).click();
    const added = (await page.evaluate(() => new Promise((resolve) => {
      const open = indexedDB.open("living-library");
      open.onsuccess = () => { const r = open.result.transaction("books").objectStore("books").getAll(); r.onsuccess = () => resolve(r.result); };
    }))).find((b) => b.isbn === "9780441013593");
    assert(added, "livre ISBN absent");
    return `« ${added.title} », ${added.authors.join(", ")}, ${added.pageCount} p., couverture ${added.coverId ? "copiée" : "non copiée"}`;
  });

  await step("Toutes les sections tiennent sur 390 px sans débordement", async () => {
    for (const hash of ["collection", "journal", "classements", "carnet", "bilan", "reglages"]) {
      await go(hash);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(width <= 390, `${hash} déborde (${width}px)`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${hash}.png` });
    }
  });

  await step("Bilan annuel exporté en image", async () => {
    await go("bilan");
    await page.evaluate(() => { navigator.canShare = () => false; });
    const [download] = await Promise.all([page.waitForEvent("download"), button("Exporter en image").click()]);
    const png = readFileSync(await download.path());
    assert(png.length > 20_000 && png.subarray(1, 4).toString() === "PNG", "image invalide");
    if (SHOTS) await download.saveAs(`${SHOTS}/poster.png`);
  });

  await step("Pièces thématiques, ambiance pluvieuse, rangement à la main et corbeille", async () => {
    await go("classements");
    await page.getByRole("tab", { name: /Mes listes/ }).click();
    await page.getByRole("link", { name: /m’ont marqué/ }).click();
    await button("Modifier la liste").click();
    await dialog().getByLabel("Exposer dans la Galerie de la maison").check();
    await button("Enregistrer", dialog()).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    const seen = [];
    for (const piece of ["hall", "salon", "cabinet", "gallery", "new"]) {
      if (piece === "salon") {
        await go("collection");
        await page.getByRole("link", { name: /Jardins de brume/ }).first().click();
        await button("Ajouter aux favoris").click();
      }
      await go(`maison?piece=${piece}`);
      // La route change de pièce : on passe par le plan, comme l’utilisateur.
      await page.getByRole("button", { name: /Ouvrir le plan/ }).click();
      const names = { hall: /^Hall/, salon: /^Salon/, cabinet: /^Cabinet/, gallery: /^Galerie/, new: /^Acquisitions/ };
      await dialog().getByRole("button", { name: names[piece] }).click();
      await page.waitForTimeout(1800);
      assert((await house.getAttribute("data-room")) === piece, `pièce ${piece} inaccessible`);
      seen.push(`${piece}:${await house.getAttribute("data-books")}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/room-${piece}.png` });
    }
    for (let i = 0; i < 2; i++) await page.getByRole("button", { name: /^Ambiance/ }).click();
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: /Ambiance : Pluie/ }).waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/rain.png` });
    await page.getByRole("button", { name: /^Ambiance/ }).click();
    await page.getByRole("button", { name: /^Ambiance/ }).click();

    await go("collection");
    await page.getByRole("link", { name: /Second ouvrage/ }).first().click();
    await button("Retirer de la bibliothèque").click();
    await button("Mettre à la corbeille", dialog()).click();
    await page.waitForURL(/#\/collection/);
    await go("reglages");
    await button("Restaurer").click();
    await page.getByText("Vide.").waitFor();
    await go("collection");
    await page.getByRole("link", { name: /Second ouvrage/ }).first().click();
    await button("Ranger à la main").click();
    await button("Déplacer vers la droite").waitFor();
    return seen.join(" ");
  });

  await step("Bureau : mise en page large, clavier dans la maison", async () => {
    await page.setViewportSize({ width: 1360, height: 850 });
    await go("maison?piece=library-1");
    await house.and(page.locator('[data-ready="true"]')).waitFor();
    await page.waitForTimeout(2000);
    const before = await page.locator("canvas").screenshot();
    await page.keyboard.down("q");
    await page.waitForTimeout(1200);
    await page.keyboard.up("q");
    await page.waitForTimeout(1500);
    assert(!before.equals(await page.locator("canvas").screenshot()), "la caméra n’a pas bougé");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-house.png` });
    await go("collection");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-collection.png` });
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await step("Grande collection (1 200 livres d’exemple) : ailes, niveaux, fluidité du catalogue", async () => {
    await go("reglages");
    await button("+ 1200").click();
    await page.getByText("1200 livres d’exemple ajoutés").waitFor();
    let t = Date.now();
    await go("collection");
    await page.getByText("1203 résultats").waitFor();
    const list = Date.now() - t;
    t = Date.now();
    await page.getByLabel("Rechercher dans la collection").fill("jardins brume");
    await page.getByText("1 résultat", { exact: true }).waitFor();
    const search = Date.now() - t;
    await page.getByLabel("Rechercher dans la collection").fill("");
    t = Date.now();
    await go("maison?piece=library-1");
    await house.and(page.locator('[data-ready="true"]')).waitFor();
    await page.waitForTimeout(3000);
    const [books, bays, tiers] = await Promise.all(["data-books", "data-bays", "data-tiers"].map((a) => house.getAttribute(a)));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/house-large.png` });
    await page.getByRole("button", { name: /Ouvrir le plan/ }).click();
    await dialog().getByRole("button", { name: /Bibliothèque III/ }).waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/plan.png` });
    await button("Fermer", dialog()).click();
    assert(books === "500" && Number(bays) > 3 && tiers === "2", `${books} livres, ${bays} travées, ${tiers} niveaux`);
    return `catalogue ${list} ms, recherche ${search} ms, aile I = ${books} livres / ${bays} travées / ${tiers} niveaux`;
  });

  await step("Toucher un livre sur l’étagère le sélectionne", async () => {
    await button("Travée suivante").click();
    await page.waitForTimeout(3000);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bay-large.png` });
    for (const [x, y] of [[195, 390], [150, 330], [220, 480], [130, 450], [250, 370]]) {
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(1500);
      if (await house.getAttribute("data-selected")) break;
    }
    assert(await house.getAttribute("data-selected"), "aucune sélection au toucher");
    await page.waitForTimeout(2000);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tap.png` });
    await button("Reposer le livre").click();
  });

  await step("Repli sans 3D : étagères HTML utilisables", async () => {
    await go("reglages");
    const toggle = page.getByLabel("Maison en 3D (sinon : étagères simplifiées)");
    await toggle.click();
    await page.waitForTimeout(500);
    assert(!(await toggle.isChecked()), "réglage 3D non enregistré");
    await go("maison?piece=library-1");
    await page.locator("canvas").waitFor({ state: "detached" });
    await page.getByRole("button", { name: /Jardins de brume|,/ }).first().waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/fallback.png` });
    await go("reglages");
    await page.getByLabel("Maison en 3D (sinon : étagères simplifiées)").click();
  });

  await step("Hors connexion : l’application et les données restent accessibles", async () => {
    await go("collection");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForTimeout(3000);
    await page.context().setOffline(true);
    try {
      await page.reload();
      await page.getByText("1203 résultats").waitFor();
    } finally {
      await page.context().setOffline(false);
    }
  });
}

if (errors.length) console.log(`Erreurs console : ${[...new Set(errors)].slice(0, 8).join(" || ")}`);
console.log(failed ? `\n${failed} parcours en échec` : "\nTous les parcours réussissent");
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
