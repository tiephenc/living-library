/** Sauvegarde complète en un fichier JSON lisible. La restauration ajoute ce qui manque et ne remplace rien. */
import type { Entity } from "../../../src/domain/types";
import { change } from "../../../src/data/actions";
import { local } from "../../../src/data/db";
import { bulkAdd, titleDefaults, viewingDefaults } from "./actions";

const TABLES = ["screenTitles", "viewings", "screenLists", "screenNotes"] as const;
const APP = "the-living-cinema";
type Dump = Record<(typeof TABLES)[number], Entity[]>;

export async function createBackup(): Promise<string> {
  const out: Record<string, unknown> = { app: APP, version: 1, exportedAt: new Date().toISOString() };
  for (const t of TABLES) out[t] = (await local().entity(t).toArray()).filter((e) => !e.deleted).map(({ rev: _r, updatedBy: _b, deleted: _d, log: _l, updatedAt: _u, ...rest }) => rest);
  return JSON.stringify(out, null, 1);
}
export function parseBackup(text: string): Dump {
  let j: Record<string, unknown>;
  try { j = JSON.parse(text); } catch { throw new Error("Ce fichier n’est pas une sauvegarde lisible."); }
  if (j.app !== APP) throw new Error("Cette sauvegarde ne vient pas de The Living Cinema.");
  if (Number(j.version) > 1) throw new Error("Cette sauvegarde vient d’une version plus récente de l’application.");
  for (const t of TABLES) if (!Array.isArray(j[t]) || (j[t] as Entity[]).some((e) => typeof e?.id !== "string")) throw new Error(`Sauvegarde abîmée : « ${t} » est illisible.`);
  return j as unknown as Dump;
}
export async function restoreBackup(d: Dump): Promise<number> {
  let added = 0;
  for (const t of TABLES) {
    const old = new Map((await local().entity(t).toArray()).map((e) => [e.id, e]));
    const full = (e: Entity) => (t === "screenTitles" ? { ...titleDefaults(e as never), ...e } : t === "viewings" ? { ...viewingDefaults(e as never), ...e } : e);
    const missing = d[t].filter((e) => !old.has(e.id)), dead = d[t].filter((e) => old.get(e.id)?.deleted);
    await bulkAdd(t, missing.map(full) as never);
    // Une fiche supprimée ici suit le chemin habituel : elle peut avoir des envois en attente.
    for (const e of dead) { const { id, createdAt: _c, ...rest } = full(e); await change(t, id, { ...rest, deleted: false } as never, undefined, true); }
    if (t === "screenTitles") added = missing.length + dead.length;
  }
  return added;
}
