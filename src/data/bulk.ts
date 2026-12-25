/** Ajout en nombre (import, restauration) : une seule transaction locale. Les identifiants doivent être nouveaux. */
import type { Table } from "dexie";
import type { Entity, EntityMap, EntityName } from "../domain/types";
import { uid } from "../domain/text";
import { notify } from "./actions";
import { local, type PendingOp } from "./db";

export async function bulkAdd<K extends EntityName>(coll: K, rows: (Omit<EntityMap[K], keyof Entity> & { id: string; createdAt?: number })[]) {
  if (!rows.length) return;
  const db = local(), table = db.entity(coll) as unknown as Table<Entity, string>, now = Date.now(), ops: PendingOp[] = [];
  const entities = rows.map((r, i) => {
    const { id, createdAt, ...rest } = r as unknown as { id: string; createdAt?: number } & Record<string, unknown>, data = { ...rest, deleted: false };
    ops.push({ opId: uid(), coll, id, patch: data, base: Object.fromEntries(Object.keys(data).map((k) => [k, null])), baseRev: 0, at: now });
    return { ...data, id, createdAt: createdAt ?? now + i, updatedAt: now, rev: 0 };
  });
  await db.transaction("rw", table, db.outbox, async () => { await table.bulkPut(entities); await db.outbox.bulkAdd(ops); });
  notify();
}
