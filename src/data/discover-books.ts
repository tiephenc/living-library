/**
 * Livres à proposer. Open Library (sans clé) : autres livres d'un auteur aimé, mêmes sujets, mêmes genres, parutions.
 * Google Books, si sa clé est là : dernières parutions des auteurs. Wikidata : le livre à l'origine d'un film ou d'une série.
 */
import type { Book } from "../domain/types";
import { examples, favoriteThemes, seeds, themesOf, type Candidate as Choice, type Liked, type Taste, type Why } from "../domain/taste";
import { formatRating, normalize } from "../domain/text";
import { bnfRecent, fetchDescription, genresFrom, getJson, googleBooks, googleKey, LANG3, latinName, tidy, type Candidate } from "./catalog";
import { isEnglish, shorten, wikipedia, type About } from "./about";
import { sweep } from "./discover";
import { basedOn } from "./wikidata";

type Json = Record<string, any>;
type Suggestion = Choice<Candidate>;
const surname = (s = "") => normalize(s).split(/\s+/).at(-1) ?? "";
/** « 1984 (illustré et annoté) » et « 1984 » : le même livre. */
const plainTitle = (s: string) => normalize(s.replace(/\s*[([].*?[)\]]/g, "").split(/ : | - /)[0]!).replace(/^(les? |la |l'|the |an? )/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const bookKey = (title: string, author = "") => `${plainTitle(title)}|${surname(author)}`;

const FIELDS = "key,title,subtitle,author_name,author_key,author_alternative_name,first_publish_year,number_of_pages_median,ratings_average,ratings_count,readinglog_count,cover_i,subject,editions,editions.title,editions.subtitle,editions.isbn,editions.publisher,editions.publish_date,editions.language,editions.cover_i,editions.number_of_pages";
const ask = async (q: string, sort: string, limit: number, signal: AbortSignal): Promise<Json[]> =>
  (await getJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}${sort ? `&sort=${sort}` : ""}&limit=${limit}&lang=fr&fields=${FIELDS}`, signal)).docs ?? [];
const quoted = (s: string) => `"${s.replace(/["\\]/g, " ")}"`;

/** Produits dérivés, abrégés et manuels : jamais une bonne idée de lecture. */
const CHAFF = /fiche de lecture|bilingu|to learn french|annoté|abrégé|coffret|box ?set|boxed set|collection set|résumé|analyse|study guide|coloriage|calendrier|summary of|\[and |imités|synchronised|petitlitt/i;
export function fromOpenLibrary(w: Json, why: Why, year = 0): Suggestion | null {
  const e: Json = w.editions?.docs?.[0] ?? {}, title = tidy(e.title ?? w.title), author = latinName(w.author_name?.[0], w.author_alternative_name), cover = e.cover_i ?? w.cover_i;
  if (!title || !author || !cover || CHAFF.test(`${title} ${e.subtitle ?? ""}`) || (w.subject ?? []).some((x: string) => /picture books|bedtime|board books|toy and movable/i.test(x))) return null;
  const clean = title.replace(/\s*\([^)]*\)\s*$/, "").replace(/([^.])\.$/, "$1"), lang = LANG3[(e.language ?? [])[0]];
  const genres = genresFrom(w.subject ?? []);
  return {
    key: bookKey(clean, author), title: clean, people: [author], genres, year: w.first_publish_year ?? null, image: `https://covers.openlibrary.org/b/id/${cover}-L.jpg`,
    score: w.ratings_count ? w.ratings_average / 5 : null, votes: w.ratings_count ?? 0, fresh: !!year && w.first_publish_year >= year, whys: [why],
    item: {
      title: clean, subtitle: tidy(e.subtitle), authors: [author], publisher: tidy(e.publisher?.[0]), publishedDate: e.publish_date?.[0] ?? (w.first_publish_year ? String(w.first_publish_year) : undefined), pageCount: e.number_of_pages ?? w.number_of_pages_median,
      isbn: e.isbn?.find((x: string) => x.length === 13), language: lang, genres, cover: { url: `https://covers.openlibrary.org/b/id/${cover}-L.jpg`, source: "Open Library" }, workKey: w.key, sources: ["Open Library"],
    },
  };
}

/** Sujets trop vagues, ou qui parlent de l'édition plus que du livre. */
const VAGUE = /^(fiction|general|history|literature|roman|novela|large type|open library|new york times|reading level|translations?|textbooks|in library|protected daisy|accessible book|classic literature|children'?s (stories|fiction)|juvenile fiction|manners and customs|social life and customs|study guides|long now|bestseller|readers|specimens|staff picks|english|american|french|continental|large print|literary)\b|fiction,? general|general\)?$|:|=|\bfiction \(|language|littérature|literature\b|award|bestsell|translations|open_syllabus|fictitious|imaginary/i;
export const tellingSubjects = (subjects: string[] = []) => [...new Set(subjects.map((s) => s.trim()).filter((s) => /^[a-z][a-z ,'-]{3,40}$/i.test(s) && !VAGUE.test(s)))].slice(0, 3);

const said = (l: Liked) => (l.rating ? `, noté ${formatRating(l.rating)}` : "");
export async function discoverBooks({ taste, books, day, apiKey, signal }: { taste: Taste; books: Book[]; day: string; apiKey: string | null; signal: AbortSignal }) {
  const year = Number(day.slice(0, 4)), jobs: { source: string; run: () => Promise<Suggestion[]> }[] = [];
  const known = new Set<string>(), lang = "language:fre";
  const turn = (docs: Json[], why: (w: Json) => Why, since = 0) => docs.filter((w) => !known.has(w.key)).flatMap((w) => fromOpenLibrary(w, why(w), since) ?? []);

  for (const like of seeds(taste, ["book"], 7, day)) jobs.push({ source: "Open Library", run: async () => {
    const [work] = await ask(`${like.title} ${like.people[0] ?? ""}`.replace(/["():]/g, " "), "", 1, signal);
    // Un homonyme ferait proposer les livres d'un autre : l'auteur doit être le bon, sous l'un de ses noms.
    if (!work || !like.people[0] || ![...(work.author_name ?? []), ...(work.author_alternative_name ?? [])].some((n: string) => normalize(n).split(/[\s,]+/).includes(surname(like.people[0])))) return [];
    known.add(work.key);
    const topics = tellingSubjects(work.subject), author = like.people[0]!;
    const [same, near] = await Promise.all([
      work.author_key?.[0] ? ask(`author_key:${work.author_key[0]} ${lang}`, "readinglog", 10, signal) : [],
      topics.length > 1 ? ask(`(${topics.map((t) => `subject:${quoted(t)}`).join(topics.length > 2 ? " OR " : " AND ")}) ${lang} -author_key:${work.author_key?.[0] ?? "OL0A"}`, "readinglog", 12, signal) : [],
    ]);
    // Le nom d'auteur de votre fiche est gardé : Open Library écrit parfois « 川端康成 ».
    const mine = turn(same, () => ({ text: `Du même auteur que « ${like.title} »${said(like)}`, weight: 0.55, from: like.id })).map((c) => ({ ...c, genres: c.genres.length ? c.genres : like.genres, key: bookKey(c.title, author), people: [author], item: { ...c.item, authors: [author] } }));
    return [...mine, ...turn(near, () => ({ text: `Parce que vous avez aimé « ${like.title} »`, weight: 0.4, from: like.id }))];
  } });

  const themes = favoriteThemes(taste).filter((t) => t.subject).map((t) => ({ ...t, like: examples(taste, t.key, ["book"]) })).filter((t) => t.like).slice(0, 4);
  for (const t of themes) jobs.push({ source: "Open Library", run: async () => {
    const [good, recent] = await Promise.all([ask(`subject:${quoted(t.subject!)} ${lang} ratings_count:[15 TO *]`, "rating", 20, signal), ask(`subject:${quoted(t.subject!)} ${lang} first_publish_year:[${year - 1} TO ${year}] readinglog_count:[3 TO *]`, "readinglog", 10, signal)]);
    const tag = (c: Suggestion) => (themesOf(c.genres).includes(t.key) ? c : { ...c, genres: [...c.genres, THEME_GENRE[t.key] ?? ""].filter(Boolean) });
    return [...turn(good, () => ({ text: `Bien noté, dans la veine de ${t.like}`, weight: 0.22, from: t.key })), ...turn(recent, () => ({ text: `Parution récente, dans la veine de ${t.like}`, weight: 0.25, from: `neuf:${t.key}` }), year - 1)].map(tag);
  } });

  // Parutions des auteurs aimés. Google classe par date ; un livre ancien réédité est écarté si vous l'avez déjà ou s'il n'est pas de la bonne main.
  const authors = [...taste.people].filter(([, p]) => p.score > 0.25).map(([, p]) => p.label).filter((a) => books.some((b) => b.authors.includes(a))).sort((a, b) => taste.people.get(normalize(b))!.score - taste.people.get(normalize(a))!.score).slice(0, 8);
  const recent = (c: Candidate, a: string): Suggestion[] => {
    const at = Number(c.publishedDate?.slice(0, 4)), title = c.title.replace(/\s*\([^)]*\)\s*$/, "");
    if (!(at >= year - 1) || c.publishedDate! > day || !c.authors.some((x) => surname(x) === surname(a)) || CHAFF.test(`${c.title} ${c.subtitle ?? ""}`) || /voir de près|feryane|books on demand|parascolaire/i.test(c.publisher ?? "")) return [];
    const cover = c.cover ?? (c.isbn ? { url: `https://covers.openlibrary.org/b/isbn/${c.isbn}-L.jpg?default=false`, source: "Open Library" } : undefined);
    return [{ key: bookKey(title, a), item: { ...c, title, cover }, title, people: [a], genres: c.genres, image: c.cover?.url ?? null, year: at, score: null, votes: 0, fresh: true, whys: [{ text: `Parution récente de ${a}`, weight: 0.6, from: `auteur:${a}` }] }];
  };
  // Un classique est réédité sans cesse : au-delà de douze parutions en deux ans, ce ne sont pas des nouveautés.
  const news = (found: Candidate[], a: string) => { const list = found.flatMap((c) => recent(c, a)); return list.length > 12 ? [] : list.filter((c, i) => list.findIndex((x) => x.key === c.key) === i).slice(0, 4); };
  for (const a of authors) {
    if (googleKey(apiKey)) jobs.push({ source: "Google Books", run: async () => news(await googleBooks.search({ text: `inauthor:${quoted(a)}`, isbn: null, apiKey, newest: true }, signal), a) });
    jobs.push({ source: "BnF", run: async () => news(await bnfRecent(a, year - 1, signal), a) });
  }

  // De l'écran à la page : le livre dont un film ou une série aimés sont tirés.
  for (const like of taste.loved.map((x) => x.like).filter((l) => (l.medium === "film" || l.medium === "series") && l.tmdbId).slice(0, 8)) jobs.push({ source: "Wikidata", run: async () => {
    const origin = await basedOn(like, signal);
    if (!origin?.author) return [];
    const [w] = await ask(`${origin.title} ${origin.author}`.replace(/["():]/g, " "), "", 1, signal);
    const c = w && fromOpenLibrary(w, { text: `Le livre derrière « ${like.title} »${said(like)}`, weight: 0.6, from: `ecran:${like.id}` });
    return c ? [c] : [];
  } });
  return sweep(jobs, signal, 3);
}
/** Le genre trouvé par sa recherche est noté sur la proposition, même si le catalogue ne le traduit pas. */
const THEME_GENRE: Record<string, string> = { sf: "Science-fiction", fantasy: "Fantasy", crime: "Policier", horror: "Horreur", romance: "Romance", history: "Roman historique", war: "Guerre", comedy: "Humour", adventure: "Aventure", drawn: "Bande dessinée", real: "Essai", life: "Biographie", poetry: "Poésie", stage: "Théâtre", stories: "Nouvelles", japan: "Roman japonais", classic: "Classique", family: "Jeunesse", western: "Western", music: "Musique" };

/** Les livres déjà là, sous n'importe quelle édition. */
export function ownedBooks(books: Book[]) {
  const keys = new Set(books.flatMap((b) => [bookKey(b.title, b.authors[0]), bookKey(b.title.split(/, tome|, t\./i)[0]!, b.authors[0])]));
  return (c: { title: string; people: string[] }) => keys.has(bookKey(c.title, c.people[0]));
}

/** Résumé d'un livre : celui de l'éditeur s'il est en français, Wikipédia, Google Books, puis l'anglais faute de mieux. */
export async function aboutBook(c: Suggestion, apiKey: string | null, signal: AbortSignal): Promise<About | null> {
  const author = c.people[0] ?? "", page = { subject: "book" as const, titles: [c.title], clues: [surname(author)] };
  const from = (text: string | undefined, source: string): About | null => (text && text.length > 60 ? { text: shorten(text), source, image: null, ...(isEnglish(text) ? { english: true } : {}) } : null);
  const own = from(c.item.description, c.item.sources[0] ?? "Catalogue");
  if (own && !own.english) return own;
  // Une source muette n'empêche pas d'essayer la suivante ; si aucune ne répond, l'idée sera réessayée plus tard.
  let broken: unknown = null;
  const quietly = <T>(p: Promise<T>) => p.catch((e) => { broken = e; return null; });
  const wiki = await quietly(wikipedia("fr", page, signal));
  if (wiki) return wiki;
  const google = googleKey(apiKey) ? await quietly(googleBooks.search({ text: `intitle:${quoted(c.title)} inauthor:${quoted(surname(author))}`, isbn: null, apiKey }, signal)) : null;
  const hits = (google ?? []).filter((g) => bookKey(g.title, g.authors[0]) === c.key).flatMap((g) => { const a = from(g.description, "Google Books"); return a ? [{ ...a, image: g.cover?.url ?? null }] : []; });
  const found = hits.find((h) => !h.english) ?? own ?? from(await fetchDescription(c.item), "Open Library") ?? hits[0] ?? await quietly(wikipedia("en", page, signal));
  if (!found && broken) throw broken;
  return found;
}
