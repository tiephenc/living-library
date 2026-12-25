/** Lit la base locale de l'autre application, sur le même appareil. `null` si elle n'y a jamais été ouverte jusqu'au bout. */
import Dexie from "dexie";

export async function localTable<T>(database: string, name: string): Promise<T[] | null> {
  if (!(await Dexie.exists(database).catch(() => false))) return null;
  const db = await new Dexie(database).open().catch(() => null);
  if (!db) return null;
  try { return (await db.table("meta").get("hydrated")) ? await db.table(name).toArray() : null; } catch { return null; } finally { db.close(); }
}
