/** Sauvegarde complète en un fichier JSON lisible. La restauration ajoute ce qui manque et ne remplace rien. */
import type { Entity } from "../../../src/domain/types";
import { bulkAdd } from "../../../src/data/bulk";
import { change } from "../../../src/data/actions";
import { local } from "../../../src/data/db";
import { albumDefaults, listenDefaults, recordDefaults } from "./actions";

const TABLES = ["musicAlbums", "musicListens", "musicRecords", "musicLists"] as const;
const APP = "the-living-records";
type Dump = Record<(typeof TABLES)[number], Entity[]>;

export async function createBackup(): Promise<string> {
  const out: Record<string, unknown> = { app: APP, version: 1, exportedAt: new Date().toISOString() };
  for (const t of TABLES) out[t] = (await local().entity(t).toArray()).filter((e) => !e.deleted).map(({ rev: _r, updatedBy: _b, deleted: _d, log: _l, updatedAt: _u, ...rest }) => rest);
  return JSON.stringify(out, null, 1);
}
export function parseBackup(text: string): Dump {
  let j: Record<string, unknown>;
  try { j = JSON.parse(text); } catch { throw new Error("Ce fichier n’est pas une sauvegarde lisible."); }
  if (j.app !== APP) throw new Error("Cette sauvegarde ne vient pas de The Living Records.");
  if (Number(j.version) > 1) throw new Error("Cette sauvegarde vient d’une version plus récente de l’application.");
  for (const t of TABLES) if (!Array.isArray(j[t]) || (j[t] as Entity[]).some((e) => typeof e?.id !== "string")) throw new Error(`Sauvegarde abîmée : « ${t} » est illisible.`);
  return j as unknown as Dump;
}
const FULL = { musicAlbums: albumDefaults, musicListens: listenDefaults, musicRecords: recordDefaults, musicLists: (l: object) => ({ description: null, albumIds: [], visibility: "normal", ...l }) } as Record<string, (e: never) => object>;
export async function restoreBackup(d: Dump): Promise<number> {
  let added = 0;
  for (const t of TABLES) {
    const old = new Map((await local().entity(t).toArray()).map((e) => [e.id, e])), full = (e: Entity) => FULL[t]!(e as never);
    const fresh = d[t].filter((e) => !old.has(e.id));
    await bulkAdd(t, fresh.map((e) => ({ ...full(e), id: e.id, createdAt: e.createdAt })) as never);
    // Supprimé depuis la sauvegarde : l'élément revient.
    for (const e of d[t]) if (old.get(e.id)?.deleted) { const { id: _i, createdAt: _c, ...data } = full(e) as Entity; await change(t, e.id, { ...data, deleted: false } as never, undefined, true); }
    if (t === "musicAlbums") added = d[t].filter((e) => !old.has(e.id) || old.get(e.id)!.deleted).length;
  }
  return added;
}
