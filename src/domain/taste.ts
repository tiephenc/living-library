/**
 * Goûts et recommandations, communs aux trois applications. Règles pures : aucun réseau, aucun service payant.
 * Chaque œuvre notée, terminée, souhaitée ou abandonnée pèse sur un profil ; les propositions des catalogues sont ensuite classées selon lui.
 */
import { hash, normalize } from "./text";

export type Medium = "book" | "film" | "series" | "album";
/** Une œuvre de l'une des trois collections, réduite à ce qui renseigne sur les goûts. */
export interface Liked {
  medium: Medium; id: string; title: string; people: string[]; genres: string[];
  rating: number | null; favorite: boolean; state: "done" | "doing" | "wish" | "dropped";
  /** Date de lecture, de visionnage ou d'écoute, sinon d'ajout (ms). */
  at: number;
  tmdbId?: number | null;
  year?: number | null;
}
export interface Why { text: string; weight: number; /** Origine, pour varier les propositions. */ from: string }
export interface Candidate<T> {
  key: string; item: T; title: string; people: string[]; genres: string[]; image: string | null; year: number | null;
  /** Note moyenne du public, de 0 à 1, et nombre de votes. */
  score: number | null; votes: number;
  fresh: boolean; whys: Why[];
}
export type Pick<T> = Candidate<T> & { rank: number; why: string };

// ───────────── Thèmes : un même vocabulaire pour les livres, l'écran et la musique ─────────────

export interface Theme { key: string; label: string; match: RegExp; /** Sujet d'Open Library. */ subject?: string; /** Genres de TMDB. */ film?: number; series?: number }
export const THEMES: Theme[] = [
  { key: "sf", label: "la science‑fiction", match: /science[- ]?fiction|\bsci-?fi\b|cyberpunk|dystopi|space opera|anticipation/, subject: "science fiction", film: 878, series: 10765 },
  { key: "fantasy", label: "le fantastique", match: /fantasy|fantas(tique|tic)|surnaturel|supernatural|merveilleux|mytholog/, subject: "fantasy fiction", film: 14, series: 10765 },
  { key: "crime", label: "le policier", match: /polici|crime|criminal|detective|mystery|mystere|thriller|suspense|espionnage|film noir|roman noir|judiciaire/, subject: "detective and mystery stories", film: 80, series: 80 },
  { key: "horror", label: "l’horreur", match: /horreur|horror|epouvante|gothi/, subject: "horror tales", film: 27 },
  { key: "romance", label: "les histoires d’amour", match: /romance|love stor|roman d'amour|sentimental/, subject: "love stories", film: 10749 },
  { key: "history", label: "l’histoire", match: /^histoire$|^history$|histori/, subject: "historical fiction", film: 36 },
  { key: "war", label: "les récits de guerre", match: /guerre|\bwar\b/, subject: "war stories", film: 10752, series: 10768 },
  { key: "comedy", label: "la comédie", match: /comed|humou?r|satire/, subject: "humorous fiction", film: 35, series: 35 },
  { key: "adventure", label: "l’aventure", match: /aventure|adventure/, subject: "adventure stories", film: 12, series: 10759 },
  { key: "drawn", label: "le dessin et l’animation", match: /animation|anime|manga|bande dessinee|comics?\b|graphic novel/, subject: "graphic novels", film: 16, series: 16 },
  { key: "real", label: "les documentaires et essais", match: /documentaire|documentary|essai|essay|sciences|journal|philosophi/, subject: "essays", film: 99, series: 99 },
  { key: "life", label: "les vies racontées", match: /biogra|biopic|memoir/, subject: "biography" },
  { key: "poetry", label: "la poésie", match: /poesie|poetry|poeme/, subject: "poetry" },
  { key: "stage", label: "le théâtre", match: /theatre|\bplays\b/, subject: "drama" },
  { key: "stories", label: "les nouvelles", match: /nouvelles|short stories|contes/, subject: "short stories" },
  { key: "japan", label: "le Japon", match: /japon|japan/, subject: "japanese fiction" },
  { key: "classic", label: "les classiques", match: /classique|classic/, subject: "classic literature" },
  { key: "drama", label: "le drame", match: /drame|drama\b/, film: 18, series: 18 },
  { key: "family", label: "les récits pour tous", match: /familial|family|enfant|jeunesse|children|juvenile/, subject: "children's stories", film: 10751, series: 10751 },
  { key: "western", label: "le western", match: /western/, subject: "western stories", film: 37, series: 37 },
  { key: "music", label: "la musique", match: /musique|musical|\bmusic\b/, subject: "music", film: 10402 },
];
export const themesOf = (genres: string[]): string[] => { const all = genres.map(normalize); return THEMES.filter((t) => all.some((g) => t.match.test(g))).map((t) => t.key); };

// ───────────── Profil ─────────────

export interface Taste {
  /** De −1 à 1 ; 1 = ce que vous aimez le plus. */
  people: Map<string, { label: string; score: number }>;
  themes: Map<string, number>;
  genres: Map<string, { label: string; score: number }>;
  /** Œuvres aimées, les plus parlantes d'abord. */
  loved: { like: Liked; score: number }[];
}
const YEAR = 365 * 86_400_000;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Une note se lit par rapport à vos habitudes : 3 étoiles n'ont pas le même sens chez un lecteur sévère. */
export function appreciation(l: Liked, usual: number): number {
  const base = l.rating !== null ? clamp((l.rating - usual) / 1.5 + 0.25, -1, 1) : { done: 0.2, doing: 0.35, wish: 0.3, dropped: -0.5 }[l.state];
  return clamp(base + (l.favorite ? 0.5 : 0) - (l.state === "dropped" && l.rating !== null ? 0.3 : 0), -1, 1.3);
}
export const usualRating = (likes: Liked[]) => { const r = likes.flatMap((l) => (l.rating === null ? [] : [l.rating])); return (r.reduce((a, b) => a + b, 0) + 3.25 * 4) / (r.length + 4); };

const sameScreen = (a: Medium, b: Medium) => (a === "film" || a === "series") && (b === "film" || b === "series");
/** Les autres collections comptent aussi, moins que celle où l'on se trouve. */
const nearness = (from: Medium, to: Medium[]) => (to.includes(from) ? 1 : to.some((m) => sameScreen(from, m)) ? 0.8 : 0.35);

export function buildTaste(likes: Liked[], media: Medium[], now = Date.now()): Taste {
  const usual = new Map<string, number>(), family = (m: Medium) => (m === "series" ? "film" : m);
  for (const m of new Set(likes.map((l) => family(l.medium)))) usual.set(m, usualRating(likes.filter((l) => family(l.medium) === m)));
  const people = new Map<string, { label: string; score: number }>(), genres = new Map<string, { label: string; score: number }>(), themes = new Map<string, number>();
  const add = (m: Map<string, { label: string; score: number }>, label: string, n: number) => { const k = normalize(label), old = m.get(k); if (k) m.set(k, { label: old?.label ?? label, score: (old?.score ?? 0) + n }); };
  const loved: Taste["loved"] = [];
  for (const l of likes) {
    const score = appreciation(l, usual.get(family(l.medium))!);
    // Les goûts évoluent : une œuvre ancienne garde la moitié de son poids.
    const w = score * nearness(l.medium, media) * (0.5 + 0.5 * 0.5 ** (Math.max(0, now - l.at) / (3 * YEAR)));
    for (const p of l.people.slice(0, 3)) add(people, p, w);
    for (const g of l.genres) if (media.includes(l.medium)) add(genres, g, w);
    for (const t of themesOf(l.genres)) themes.set(t, (themes.get(t) ?? 0) + w);
    if (score > 0.3 && l.state !== "wish") loved.push({ like: l, score: w });
  }
  const top = Math.max(1, ...themes.values()), most = Math.max(1, ...[...genres.values()].map((g) => g.score));
  return {
    people: new Map([...people].map(([k, p]) => [k, { ...p, score: Math.tanh(p.score) }])),
    themes: new Map([...themes].map(([k, n]) => [k, clamp(n / top, -1, 1)])),
    genres: new Map([...genres].map(([k, g]) => [k, { ...g, score: clamp(g.score / most, -1, 1) }])),
    loved: loved.sort((a, b) => b.score - a.score || (a.like.id < b.like.id ? -1 : 1)),
  };
}
export const favoriteThemes = (t: Taste): Theme[] => THEMES.filter((x) => (t.themes.get(x.key) ?? 0) > 0.12).sort((a, b) => t.themes.get(b.key)! - t.themes.get(a.key)!);
const cited = (xs: string[]) => xs.map((x) => `« ${x} »`).join(" et ");
/** Vos œuvres aimées qui portent ce thème : une idée s'appuie toujours sur elles, jamais sur un simple genre à la mode. */
export const examples = (t: Taste, theme: string, media?: Medium[]) => { const all = t.loved.filter((x) => themesOf(x.like.genres).includes(theme)), near = all.filter((x) => !media || media.includes(x.like.medium)); return cited((near.length ? near : all).slice(0, 2).map((x) => x.like.title)); };
/** Pourquoi une idée vous irait : d'où elle vient, puis ce qu'elle partage avec vos œuvres aimées. */
export function reasons(c: Candidate<unknown>, t: Taste): string[] {
  const out = [...c.whys].sort((a, b) => b.weight - a.weight).slice(0, 2).map((w) => w.text);
  for (const p of c.people) {
    const works = t.loved.filter((x) => x.like.people.some((n) => normalize(n) === normalize(p))).slice(0, 2).map((x) => x.like.title);
    if (works.length && !out.some((o) => works.some((w) => o.includes(w)))) out.push(`Vous aimez ${p} : ${cited(works)}`);
  }
  for (const k of themesOf(c.genres).filter((x) => (t.themes.get(x) ?? 0) > 0.12).sort((a, b) => t.themes.get(b)! - t.themes.get(a)!)) {
    const works = examples(t, k);
    if (works && !out.some((o) => o.includes(works))) out.push(`Vous aimez ${THEMES.find((x) => x.key === k)!.label} : ${works}`);
  }
  return out.slice(0, 4);
}
/** Points de départ des recherches : les plus aimées, et quelques autres qui changent chaque jour. */
export function seeds(t: Taste, media: Medium[], count: number, day: string): Liked[] {
  const mine = t.loved.filter((x) => media.includes(x.like.medium)).map((x) => x.like), fixed = Math.ceil(count * 0.6);
  return [...mine.slice(0, fixed), ...mine.slice(fixed, fixed + count * 5).sort((a, b) => hash(day + a.id) - hash(day + b.id)).slice(0, count - fixed)];
}

// ───────────── Classement ─────────────

/** Une même œuvre proposée par plusieurs chemins : les raisons s'ajoutent. */
export function gather<T>(all: Candidate<T>[]): Candidate<T>[] {
  const map = new Map<string, Candidate<T>>();
  for (const c of all) {
    const old = map.get(c.key);
    if (!old) { map.set(c.key, { ...c, whys: [...c.whys] }); continue; }
    old.whys.push(...c.whys.filter((w) => !old.whys.some((x) => x.from === w.from)));
    // Connue depuis longtemps par un autre catalogue : c'est une réédition, pas une nouveauté.
    const reissue = old.year !== null && c.year !== null && Math.abs(old.year - c.year) > 2;
    old.fresh = !reissue && (old.fresh || c.fresh);
    if (reissue) { old.year = Math.min(old.year!, c.year!); old.whys = old.whys.filter((w) => !/^Parution récente/.test(w.text)); if (!old.whys.length) old.whys.push(...c.whys); }
    if (!old.image && c.image) { old.image = c.image; old.item = c.item; } if (!old.genres.length) old.genres = c.genres; if (!old.people.length) old.people = c.people;
  }
  return [...map.values()];
}
/** Moyenne prudente : une note de 5 donnée par un seul lecteur ne vaut pas grand-chose. */
const quality = (c: Candidate<unknown>) => (c.score === null ? -0.05 : clamp((((c.score * c.votes + 0.68 * 30) / (c.votes + 30)) - 0.68) * 3, -0.5, 0.6));

export function evaluate(c: Candidate<unknown>, t: Taste): number {
  const person = Math.max(0, ...c.people.map((p) => t.people.get(normalize(p))?.score ?? 0)) + Math.min(0, ...c.people.map((p) => t.people.get(normalize(p))?.score ?? 0));
  const themes = themesOf(c.genres).map((k) => t.themes.get(k) ?? 0), genre = c.genres.map((g) => t.genres.get(normalize(g))?.score ?? 0);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const whys = 1 - c.whys.reduce((p, w) => p * (1 - clamp(w.weight, 0, 0.95)), 1);
  return whys + 0.45 * person + 0.45 * mean(themes) + 0.2 * mean(genre) + quality(c);
}

/** Classe, puis varie : pas plus de deux œuvres d'une même personne ni de trois venues d'une même raison. */
export function recommend<T>(pool: Candidate<T>[], t: Taste, options: { have: (c: Candidate<T>) => boolean; skipped: Set<string>; day: string; limit?: number }): Pick<T>[] {
  const scored = gather(pool).filter((c) => !options.skipped.has(c.key) && !options.have(c)).map((c) => ({ c, s: evaluate(c, t) + (hash(options.day + c.key) % 100) / 1200 })).filter((x) => x.s > 0.15).sort((a, b) => b.s - a.s);
  const people = new Map<string, number>(), from = new Map<string, number>(), out: Pick<T>[] = [], names = new Set<string>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const { c, s } of scored) {
    const main = [...c.whys].sort((a, b) => b.weight - a.weight)[0], who = normalize(c.people[0] ?? ""), name = `${normalize(c.title)}|${who.split(" ").at(-1)}`;
    if (!main || names.has(name) || (who && (people.get(who) ?? 0) >= 2) || (from.get(main.from) ?? 0) >= 3) continue;
    names.add(name); bump(from, main.from); if (who) bump(people, who);
    out.push({ ...c, rank: s, why: main.text });
    if (out.length >= (options.limit ?? 24)) break;
  }
  return out;
}
