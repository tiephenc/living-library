/**
 * De quoi présenter une idée : un résumé et une image qui s'affiche vraiment.
 * Le résumé vient du catalogue d'origine, sinon de Wikipédia, en français d'abord. Lecture seule, sans clé.
 */
import { normalize } from "../domain/text";

export interface About { text: string; source: string; english?: boolean; image: string | null }
export type Subject = "book" | "film" | "series" | "album" | "artist";
type Json = Record<string, any>;

/** Ce que dit la première phrase de l'article : écarte le film quand on cherche le roman. */
const NATURE: Record<Subject, RegExp> = {
  book: /roman|livre|recueil|nouvelle|essai|bande dessinee|manga|piece|poeme|recit|conte|autobiograph|journal|novel|book|collection|\bplay\b|poem|short stor|memoir|epic/,
  film: /\bfilm|long.metrage|movie/, series: /serie|feuilleton/, album: /album|\bep\b|bande originale|soundtrack|disque/,
  artist: /groupe|chanteu|music|compositeur|compositrice|\bband\b|singer|rappeu|rapper|\bdj\b|\bduo\b|\btrio\b|quatuor|pianist|guitarist|trompettist|saxophonist|product|orchest|ensemble|artist/,
};
const plain = (s: string) => normalize(s.replace(/\s*\([^)]*\)\s*$/, "")).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function describes(page: { title: string; extract?: string }, w: { subject: Subject; titles: string[]; clues: string[] }): boolean {
  if (!page.extract || !w.titles.some((t) => plain(t) === plain(page.title))) return false;
  const head = normalize(page.extract.slice(0, 500)), at = head.search(/\b(est|sont|etait|is|are|was|were)\b/), nature = head.slice(Math.max(0, at), at + 110);
  if (at < 0 || !NATURE[w.subject].test(nature) || (w.subject === "book" && /^\S+ (\S+ ){0,4}(film|serie|series|album)\b/.test(nature))) return false;
  const whole = normalize(page.extract);
  return !w.clues.length || w.clues.some((c) => whole.includes(normalize(c)));
}
/** Quelques phrases entières, pas davantage. */
export function shorten(text: string, max = 520): string {
  const s = text.replace(/<[^>]+>/g, " ").replace(/\s*\([^()]*(prononc|API|écouter|listen|en japonais|en anglais|litt\.)[^()]*\)/gi, "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max * 0.4 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}
export const isEnglish = (s: string) => (s.match(/\b(the|and|of|with|his|her|is|to)\b/gi)?.length ?? 0) > (s.match(/\b(le|la|les|une?|des|du|et|est|dans|qui)\b/gi)?.length ?? 0);

/** Wikimedia demande de ne pas envoyer de rafales : une requête à la fois, espacée. */
let tail: Promise<unknown> = Promise.resolve();
function ask(url: string, signal: AbortSignal): Promise<Json> {
  const run = tail.then(async () => {
    signal.throwIfAborted();
    const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as Json;
  });
  tail = run.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 120)));
  return run;
}
export async function wikipedia(lang: "fr" | "en", w: { subject: Subject; titles: string[]; clues: string[] }, signal: AbortSignal): Promise<About | null> {
  const query = [w.titles[0], w.clues[0]].filter(Boolean).join(" ");
  const r = await ask(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", origin: "*", generator: "search", gsrsearch: query, gsrlimit: "5", prop: "extracts|pageimages", exintro: "1", explaintext: "1", exlimit: "5", piprop: "thumbnail", pithumbsize: "500", pilicense: "any" })}`, signal);
  const page = (Object.values(r.query?.pages ?? {}) as Json[]).sort((a, b) => a.index - b.index).find((p) => describes(p as { title: string; extract?: string }, w));
  return page ? { text: shorten(page.extract), source: "Wikipédia", ...(lang === "en" ? { english: true } : {}), image: page.thumbnail?.source ?? null } : null;
}

/** Une adresse d'image ne suffit pas : certaines ne mènent à rien, ou à un pixel vide. */
export const loads = (src: string) => new Promise<boolean>((ok) => {
  const img = new Image(), done = (v: boolean) => { clearTimeout(t); ok(v); }, t = setTimeout(() => done(false), 15_000);
  img.referrerPolicy = "no-referrer";
  img.onload = () => done(img.naturalWidth > 20); img.onerror = () => done(false);
  img.src = src;
});
