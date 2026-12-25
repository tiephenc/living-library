/** Met à jour les fiches depuis le catalogue, doucement et seulement quand c'est utile. */
import type { Title } from "../../../src/domain/screen";
import { equal } from "../../../src/data/merge";
import { change } from "../../../src/data/actions";
import { details, identify, tmdbKey, toFields } from "./catalog";
import { progress } from "../domain/logic";

const DAY = 86_400_000;
/** Une fiche importée n'a que son nom : elle est à compléter. Une clé TMDB ajoutée après coup permet un second essai. */
export const incomplete = (t: Title, key: string | null) => t.refreshedAt === null || (!!tmdbKey(key) && !t.tmdbId);
export const stale = (t: Title) => t.kind === "series" && (t.status === "watching" || t.status === "watchlist" || t.status === "watched") && !!(t.tmdbId || t.tvmazeId)
  && Date.now() - (t.refreshedAt ?? 0) > (t.nextAir?.date && t.nextAir.date <= new Date().toISOString().slice(0, 10) ? DAY : t.nextAir ? 3 * DAY : 14 * DAY);

/** Renvoie faux si aucun catalogue ne reconnaît ce titre. Votre titre, vos notes et votre statut ne sont jamais remplacés. */
export async function refresh(t: Title, key: string | null, signal?: AbortSignal): Promise<boolean> {
  const found = incomplete(t, key) ? await identify(t, key, signal) : await details(t, key, signal);
  const patch: Partial<Title> = { refreshedAt: Date.now() };
  if (found) {
    const { title, kind: _k, year, ...rest } = toFields(found);
    Object.assign(patch, rest);
    if (!t.year && year) patch.year = year;
    if (title && title !== t.title && !t.originalTitle && !patch.originalTitle) patch.originalTitle = title;
    // De nouveaux épisodes diffusés : la série terminée redevient « en cours ».
    const next = { ...t, ...patch };
    if (t.kind === "series" && t.status === "watched" && t.seen.length && progress(next).left > 0) patch.status = "watching";
  }
  for (const k of Object.keys(patch) as (keyof Title)[]) if (equal(t[k], patch[k])) delete patch[k];
  await change("screenTitles", t.id, patch);
  return !!found;
}

/** Complète plusieurs fiches, quelques-unes à la fois. S'arrête si les catalogues ne répondent plus. */
export async function refreshAll(titles: Title[], key: string | null, signal: AbortSignal, step: (done: number, unknown: number) => void) {
  const queue = [...titles];
  let done = 0, unknown = 0, failures = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let t = queue.shift(); t && !signal.aborted && failures < 5; t = queue.shift()) {
      try { if (!(await refresh(t, key, signal))) unknown++; failures = 0; done++; } catch { failures++; await new Promise((r) => setTimeout(r, 1500 * failures)); }
      step(done, unknown);
    }
  }));
  if (failures >= 5) throw new Error("Le catalogue ne répond plus. Les fiches déjà complétées sont gardées ; reprenez plus tard.");
  return { done, unknown };
}
