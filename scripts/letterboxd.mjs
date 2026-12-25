// Relève le journal public Letterboxd (flux RSS) et l'écrit en JSON pour The Living Cinema.
// Usage : node scripts/letterboxd.mjs <pseudo> <sortie.json>
// Le flux ne contient que les dernières entrées : les précédentes, déjà relevées, sont conservées.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ENTITIES = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" };
const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, k) => ENTITIES[k]);

export function parseRss(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const raw = (tag) => item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1]?.trim() ?? null;
    const get = (tag) => { const v = raw(tag), cdata = v?.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/); return v === null ? null : cdata ? cdata[1].trim() : decode(v); };
    const guid = get("guid"), title = get("letterboxd:filmTitle");
    // Les listes figurent dans le même flux : elles n'ont pas de titre de film.
    if (!title) return null;
    // La description porte l'affiche, puis la critique. Sans critique, elle ne dit que « Watched on… ».
    const paragraphs = [...(get("description") ?? "").matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1].trim()).filter((p) => p && !/^<img[^>]*>$/.test(p) && !/^Watched on \w+/.test(p) && !/^<em>This review may contain spoilers\.<\/em>$/.test(p));
    const rating = Number(get("letterboxd:memberRating")), id = Number(get("tmdb:movieId")), year = Number(get("letterboxd:filmYear"));
    return {
      guid, title, year: year || null, tmdbId: id || null, date: get("letterboxd:watchedDate"), rating: rating || null,
      rewatch: get("letterboxd:rewatch") === "Yes", liked: get("letterboxd:memberLike") === "Yes",
      review: paragraphs.length ? paragraphs.map((p) => `<p>${p}</p>`).join("") : null,
    };
  }).filter(Boolean);
}

export function merge(old, user, entries) {
  const kept = old?.user?.toLowerCase() === user.toLowerCase() ? old.entries : [];
  const map = new Map(kept.map((e) => [e.guid, e]));
  for (const e of entries) map.set(e.guid, e);
  return { user, entries: [...map.values()].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || String(a.guid).localeCompare(String(b.guid))) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [user, out] = process.argv.slice(2);
  if (!/^\w{2,40}$/.test(user ?? "") || !out) { console.error("Usage : node scripts/letterboxd.mjs <pseudo> <sortie.json>"); process.exit(1); }
  const r = await fetch(`https://letterboxd.com/${user}/rss/`, { headers: { "User-Agent": "living-cinema-rss/1.0", Accept: "application/rss+xml, application/xml" }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) { console.error(`Letterboxd a répondu ${r.status}. Rien n'a été modifié.`); process.exit(1); }
  const xml = await r.text();
  if (!/<rss[\s>]/.test(xml)) { console.error("La réponse n'est pas un flux RSS. Rien n'a été modifié."); process.exit(1); }
  let old = null;
  if (existsSync(out)) old = JSON.parse(readFileSync(out, "utf8"));
  const next = merge(old, user, parseRss(xml));
  writeFileSync(out, `${JSON.stringify(next, null, 1)}\n`);
  console.log(`${next.entries.length} entrée(s) dans le journal relevé.`);
}
