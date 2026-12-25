/** Wikidata, sans clé : liens entre un film et le livre dont il est tiré. */
type Json = Record<string, any>;
const API = "https://www.wikidata.org/w/api.php?format=json&origin=*&";
async function get(params: string, signal: AbortSignal): Promise<Json> {
  const res = await fetch(API + params, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const ids = (e: Json | undefined, p: string): string[] => (e?.claims?.[p] ?? []).filter((c: Json) => c.rank !== "deprecated").map((c: Json) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
const label = (e?: Json): string | null => e?.labels?.fr?.value ?? e?.labels?.mul?.value ?? e?.labels?.en?.value ?? null;
export const entities = async (list: string[], props: string, signal: AbortSignal): Promise<Record<string, Json>> =>
  list.length ? (await get(`action=wbgetentities&props=${props}&languages=fr|en|mul&ids=${list.slice(0, 50).join("|")}`, signal)).entities ?? {} : {};
export const find = async (text: string, signal: AbortSignal, limit = 5): Promise<string[]> =>
  ((await get(`action=query&list=search&srlimit=${limit}&srsearch=${encodeURIComponent(text)}`, signal)).query?.search ?? []).map((h: Json) => h.title);

/** P4947 et P4983 : identifiants TMDB d'un film et d'une série. P144 : « d'après ». P50 : auteur. */
export async function basedOn(t: { medium: string; tmdbId?: number | null }, signal: AbortSignal): Promise<{ title: string; author: string | null } | null> {
  const [film] = await find(`haswbstatement:${t.medium === "film" ? "P4947" : "P4983"}=${t.tmdbId}`, signal, 1);
  if (!film) return null;
  const origins = ids((await entities([film], "claims", signal))[film], "P144");
  const works = await entities(origins, "labels|claims", signal), work = origins.map((id) => works[id]).find((w) => ids(w, "P50").length);
  const author = ids(work, "P50")[0];
  return work && author && label(work) ? { title: label(work)!, author: label((await entities([author], "labels", signal))[author]) } : null;
}

export interface Adaptation { tmdbId: number; title: string; year: number | null; kind: "film" | "series" }
/** Films et séries tirés d'un livre : même titre d'œuvre et même auteur, pour écarter les homonymes. */
export async function adaptations(book: { title: string; people: string[] }, signal: AbortSignal): Promise<Adaptation[]> {
  const plain = (s: string | null) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();
  const hits = await find(`${book.title} ${book.people[0] ?? ""} haswbstatement:P50`, signal), works = await entities(hits, "labels|claims", signal);
  const names = await entities([...new Set(hits.flatMap((id) => ids(works[id], "P50").slice(0, 2)))], "labels", signal);
  const last = plain(book.people[0] ?? "").split(" ").at(-1);
  const work = hits.find((id) => [works[id]?.labels?.fr?.value, works[id]?.labels?.en?.value, works[id]?.labels?.mul?.value].some((l) => plain(l) === plain(book.title)) && ids(works[id], "P50").some((a) => plain(label(names[a])).split(" ").at(-1) === last));
  if (!work) return [];
  const screens = await find(`haswbstatement:P144=${work}`, signal, 20), found = await entities(screens, "labels|claims", signal);
  return screens.flatMap((id): Adaptation[] => {
    const e = found[id], value = (p: string) => e?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value, film = Number(value("P4947")), series = Number(value("P4983")), title = label(e);
    const years = (e?.claims?.P577 ?? e?.claims?.P580 ?? []).map((c: Json) => Number(String(c.mainsnak?.datavalue?.value?.time).slice(1, 5))).filter((n: number) => n > 1880);
    return title && (film || series) ? [{ tmdbId: film || series, title, year: years.length ? Math.min(...years) : null, kind: film ? "film" : "series" }] : [];
  });
}
