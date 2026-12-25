/** Garde-fou « 0 € » : échoue si le projet utilise un service hors du forfait Spark, ou contient un secret. */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const problems = [];
const walk = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; }) : []);
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });

const PAID = /^(firebase-functions|firebase-admin|@google-cloud\/|stripe|@sentry\/|algoliasearch|cloudinary|aws-sdk|@aws-sdk\/|three|@react-three\/)/;
for (const d of deps) if (PAID.test(d)) problems.push(`dépendance interdite : ${d}`);

for (const f of [...walk("src"), ...walk("cinema"), ...walk("music"), "index.html"]) {
  const s = readFileSync(f, "utf8");
  for (const m of s.matchAll(/firebase\/(storage|functions|ai|app-check|data-connect|remote-config|messaging|analytics|performance|vertexai)\b/g)) problems.push(`${f} importe firebase/${m[1]}`);
  if (/PhoneAuthProvider|signInWithPhoneNumber|RecaptchaVerifier/.test(s)) problems.push(`${f} utilise la connexion par SMS`);
}

const config = JSON.parse(readFileSync("firebase.json", "utf8"));
for (const k of ["functions", "storage", "hosting", "apphosting", "dataconnect", "extensions"]) if (config[k]) problems.push(`firebase.json déclare « ${k} »`);

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter((f) => f && existsSync(f) && !/\.(png|woff2?|ico)$/.test(f));
for (const f of files) {
  const s = readFileSync(f, "utf8");
  if (/-----BEGIN (RSA |EC )?PRIVATE KEY-----|"type":\s*"service_account"/.test(s) && f !== "scripts/check-free.mjs") problems.push(`${f} contient une clé privée`);
  if (/(^|\/)\.env(\.local|\.production)?$/.test(f)) problems.push(`${f} ne doit pas être versionné`);
}

// Dans l'application construite, seuls ces services distants peuvent être contactés.
const ALLOWED = /(^|\.)(googleapis\.com|firebaseapp\.com|firebaseio\.com|google\.com|gstatic\.com|firebase\.com|openlibrary\.org|inventaire\.io|catalogue\.bnf\.fr|github\.io|themoviedb\.org|tmdb\.org|tvmaze\.com|wikidata\.org|wikipedia\.org|commons\.wikimedia\.org|letterboxd\.com|bingers\.app|imdb\.com|youtube\.com|musicbrainz\.org|listenbrainz\.org|coverartarchive\.org|discogs\.com|raw\.githubusercontent\.com|github\.com|w3\.org|react\.dev|localhost|dexie\.org|example\.(com|org)|bit\.ly|goo\.gle|goo\.gl|mozilla\.org|zxing\.org|stackoverflow\.com|tinyurl\.com)$/;
// Mentionné par une liste interne du SDK Firebase ; Analytics n'est ni installé ni appelé.
const INERT = new Set(["www.googletagmanager.com"]);
const hosts = new Set(walk("dist").filter((f) => f.endsWith(".js")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)].map((m) => m[1].toLowerCase())));
for (const h of hosts) if (!ALLOWED.test(h) && !INERT.has(h)) problems.push(`hôte inattendu dans l'application : ${h}`);

if (problems.length) { console.error(`Contrôle « 0 € » : ${problems.length} problème(s)\n- ${problems.join("\n- ")}`); process.exit(1); }
console.log(`Contrôle « 0 € » réussi : ${deps.length} dépendances, ${files.length} fichiers, ${hosts.size} hôtes connus dans l'application.`);
