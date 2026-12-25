/** Complète les fiches depuis MusicBrainz. Votre titre, vos notes et votre statut ne sont jamais remplacés. */
import type { Album } from "../../../src/domain/music";
import { change } from "../../../src/data/actions";
import { local } from "../../../src/data/db";
import { equal } from "../../../src/data/merge";
import { details, identify } from "./catalog";

export async function refresh(id: string, signal?: AbortSignal, force = false): Promise<boolean> {
  const read = () => local().entity("musicAlbums").get(id), a = await read();
  if (!a || a.deleted) return false;
  const mbid = a.mbid ?? (await identify(a, signal))?.mbid;
  const found = mbid ? await details(mbid, signal) : null, now = await read();
  if (!now || now.deleted) return false;
  const patch: Partial<Album> = { refreshedAt: Date.now() };
  if (found) {
    patch.mbid = found.mbid ?? null;
    if (found.tracks?.length && (force || !now.tracks.length)) patch.tracks = found.tracks;
    if (!now.cover) patch.cover = found.cover ?? null;
    if (!now.year) patch.year = found.year ?? null;
    if (!now.label) patch.label = found.label ?? null;
    if (!now.genres.length || force) patch.genres = found.genres?.length ? found.genres : now.genres;
    if (!now.artists.length) patch.artists = found.artists ?? [];
    if (now.kind === "album" && found.kind) patch.kind = found.kind;
  }
  for (const k of Object.keys(patch) as (keyof Album)[]) if (equal(now[k], patch[k])) delete patch[k];
  await change("musicAlbums", id, patch);
  return !!found;
}

/** Complète plusieurs fiches à la suite ; s'arrête si le catalogue ne répond plus. */
export async function refreshAll(ids: string[], signal: AbortSignal, step: (done: number, unknown: number) => void) {
  let done = 0, unknown = 0, failures = 0;
  for (const id of ids) {
    if (signal.aborted) break;
    try { if (!(await refresh(id, signal))) unknown++; failures = 0; done++; } catch { if (signal.aborted) break; if (++failures >= 4) throw new Error("MusicBrainz ne répond plus. Les fiches déjà complétées sont gardées ; reprenez plus tard."); }
    step(done, unknown);
  }
  return { done, unknown };
}
