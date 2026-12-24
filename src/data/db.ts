import Dexie, { type Table } from "dexie";
import type { EntityMap, EntityName } from "../domain/types";

/** Modification en attente : une seule par document (les suivantes s'y fondent tant qu'elle n'est pas en cours d'envoi). */
export interface PendingOp {
  seq?: number;
  opId: string;
  coll: EntityName;
  id: string;
  patch: Record<string, unknown>;
  /** Valeurs affichées au moment où l'utilisateur a commencé à modifier : sert à détecter les conflits. */
  base: Record<string, unknown>;
  baseRev: number;
  at: number;
  /** Déjà parti au moins une fois : figé, pour qu'un nouvel essai soit reconnu par le serveur. */
  sent?: boolean;
  /** Refus définitif du serveur (règles, format) ; conservé et signalé, jamais jeté. */
  error?: string;
}

export interface CoverRow {
  id: string;
  bookId: string;
  mime: string;
  width: number;
  height: number;
  full?: ArrayBuffer;
  thumb?: ArrayBuffer;
}

export interface CoverOp {
  seq?: number;
  kind: "put" | "delete";
  coverId: string;
  bookId: string;
  error?: string;
}

/** RÈGLE DE MIGRATION : ne jamais modifier une version publiée ; ajouter `this.version(n + 1)`. */
export class LocalDB extends Dexie {
  outbox!: Table<PendingOp, number>;
  covers!: Table<CoverRow, string>;
  coverOps!: Table<CoverOp, number>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor(uid: string) {
    super(`tll-${uid}`);
    this.version(1).stores({
      books: "id", readingSessions: "id, bookId", reviews: "id, bookId", notes: "id, bookId", quotes: "id, bookId",
      lists: "id", collections: "id", conflicts: "id, entityId", preferences: "id",
      outbox: "++seq, [coll+id]", covers: "id, bookId", coverOps: "++seq, coverId, bookId", meta: "key",
    });
  }

  get conflictTable() { return this.entity("conflicts"); }

  entity<K extends EntityName>(name: K): Table<EntityMap[K], string> {
    return this.table(name);
  }
}

let current: LocalDB | null = null;
export function openLocal(uid: string): LocalDB {
  if (current?.name !== `tll-${uid}`) { current?.close(); current = new LocalDB(uid); }
  return current;
}
export function local(): LocalDB {
  if (!current) throw new Error("Aucune bibliothèque ouverte");
  return current;
}

export function deviceId(): string {
  let id = localStorage.getItem("tll-device");
  if (!id) localStorage.setItem("tll-device", (id = crypto.randomUUID().slice(0, 8)));
  return id;
}
/** Nom lisible, affiché dans l'historique et les conflits. */
export function deviceName(): string {
  const ua = navigator.userAgent;
  const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Ordinateur";
  return `${kind} · ${deviceId().slice(0, 4)}`;
}
