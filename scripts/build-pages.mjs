// Construit le site statique (dossier out/) pour GitHub Pages.
// Usage : BASE_PATH=/nom-du-depot node scripts/build-pages.mjs
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";

const base = (process.env.BASE_PATH || "").replace(/\/$/, "");
rmSync(".next", { recursive: true, force: true });
rmSync("out", { recursive: true, force: true });
execSync("npx next build", { stdio: "inherit", env: { ...process.env, STATIC_EXPORT: "1", NEXT_PUBLIC_BASE_PATH: base } });

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const p = join(dir, name);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
// Précache complet : l'application (3D et scanner compris) fonctionne hors ligne dès la première visite.
const files = walk("out")
  .map((f) => relative("out", f).split("\\").join("/"))
  .filter((f) => /\.(js|css|woff2|png|webmanifest)$/.test(f) && f !== "sw.js" && !f.endsWith("source.png"))
  // Seuls les jeux de caractères latins sont nécessaires à l'installation.
  .filter((f) => !f.endsWith(".woff2") || /latin/.test(f));
const urls = [`${base}/`, ...files.map((f) => `${base}/${f}`)];
const version = createHash("sha1").update(urls.join()).digest("hex").slice(0, 8);
const sw = readFileSync("out/sw.js", "utf8")
  .replace(/const PRECACHE = \[\];.*\n/, `const PRECACHE = ${JSON.stringify(urls)};\n`)
  .replace('"living-library-v1"', `"living-library-${version}"`);
writeFileSync("out/sw.js", sw);
writeFileSync("out/.nojekyll", "");
console.log(`\nout/ prêt : ${urls.length} fichiers précachés${base ? ` (base ${base})` : ""}.`);
