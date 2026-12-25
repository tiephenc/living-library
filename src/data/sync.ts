/**
 * Moteur de synchronisation.
 *
 * Écriture : interface → base locale + file d'attente (IndexedDB) → transaction Firestore → retrait de la file.
 *   Les transactions exigent le serveur : elles ne passent jamais par la file interne de Firestore, il n'y a
 *   donc qu'une seule file, et chaque envoi compare la version du serveur à celle qu'on avait modifiée.
 * Lecture : un écouteur `onSnapshot` par collection, limité à ce qui a changé depuis la dernière visite.
 *   Rouvrir l'application ne relit donc pas toute la bibliothèque (quota Spark : 50 000 lectures par jour).
 */
import {
  Bytes, collection, deleteDoc, doc, getDocFromServer, getDoc, getDocsFromServer, limit, onSnapshot, orderBy, query, runTransaction,
  serverTimestamp, startAfter, Timestamp, where, type DocumentData, type Firestore, type QueryDocumentSnapshot,
} from "firebase/firestore";
import Dexie from "dexie";
import type { Conflict, EntityMap, EntityName } from "../domain/types";
import { uid as newId } from "../domain/text";
import { deviceName, type CoverRow, type LocalDB, type PendingOp } from "./db";
import { appendLog, equal, mergePatch, type Fields } from "./merge";

/** Refus du serveur : presque toujours des règles Firestore plus anciennes que l'application. */
export const DENIED = "Le serveur refuse vos modifications : ses règles Firestore ne sont pas à jour. Tout est gardé sur cet appareil.";
export type SyncState = "synced" | "syncing" | "offline" | "pending" | "error";
export interface SyncStatus {
  state: SyncState;
  pending: number;
  message?: string;
  /** Première récupération terminée sur cet appareil. */
  hydrated: boolean;
}

const PAGE = 500;
const OVERLAP = 120_000;
const PARALLEL = 6;
const BATCH = 20;
const APPLIED_KEPT = 12;
const PERMANENT = new Set(["permission-denied", "invalid-argument", "failed-precondition", "out-of-range"]);
const code = (e: unknown) => (e as { code?: string })?.code?.replace("firestore/", "") ?? "unknown";
const clean = (o: Fields): Fields => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === undefined ? null : v]));

export class SyncEngine {
  private stops: (() => void)[] = [];
  private stopped = false;
  private flushing: Promise<void> | null = null;
  private again = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private live = new Set<EntityName>();
  private lastError = "";
  private refused = false;
  private pulling = false;
  private hydrated = false;
  private subscribers = new Set<(s: SyncStatus) => void>();
  status: SyncStatus = { state: "syncing", pending: 0, hydrated: false };

  constructor(readonly db: LocalDB, private store: Firestore, private uid: string) {}

  subscribe(fn: (s: SyncStatus) => void) { this.subscribers.add(fn); fn(this.status); return () => { this.subscribers.delete(fn); }; }

  private col(name: string) { return collection(this.store, "users", this.uid, name); }
  private ref(name: string, id: string) { return doc(this.store, "users", this.uid, name, id); }

  private async refresh() {
    if (this.stopped) return;
    const pending = (await this.db.outbox.count()) + (await this.db.coverOps.count());
    // Le motif d'un refus n'est cherché dans la file que si un refus a eu lieu.
    const blocked = this.refused ? ((await this.db.outbox.filter((o) => !!o.error).first()) ?? (await this.db.coverOps.filter((o) => !!o.error).first()))?.error : undefined;
    if (!blocked) this.refused = false;
    const online = navigator.onLine;
    const state: SyncState = blocked || (this.lastError && online) ? "error"
      : !online ? (pending ? "pending" : "offline")
      : pending ? (this.flushing ? "syncing" : "pending")
      : this.pulling || this.live.size < this.db.space.names.length ? "syncing" : "synced";
    const next: SyncStatus = { state, pending, hydrated: this.hydrated, message: blocked ?? (this.lastError || undefined) };
    if (equal(next, this.status)) return;
    this.status = next;
    for (const fn of this.subscribers) fn(next);
  }

  async start() {
    this.hydrated = !!(await this.db.meta.get("hydrated"));
    // Une nouvelle session retente aussi ce qui avait été refusé (règles corrigées entre-temps, par exemple).
    await this.db.outbox.toCollection().modify((o) => { delete o.error; });
    await this.db.coverOps.toCollection().modify((o) => { delete o.error; });
    const wake = () => { this.attempt = 0; void this.refresh(); void this.flush(); if (this.live.size < this.db.space.names.length) void this.listen(); };
    const visible = () => { if (document.visibilityState === "visible") wake(); };
    const offline = () => { this.live.clear(); void this.refresh(); };
    addEventListener("online", wake);
    addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visible);
    this.stops.push(() => {
      removeEventListener("online", wake); removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visible);
    });
    void this.flush();
    await this.listen();
  }

  /** Relance tout ce qui a été refusé, par exemple après la publication des règles. */
  async retry() {
    await this.db.outbox.toCollection().modify((o) => { delete o.error; });
    await this.db.coverOps.toCollection().modify((o) => { delete o.error; });
    this.attempt = 0;
    await this.flush();
    await this.listen();
    await this.refresh();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const s of this.stops) s();
    this.stops = [];
  }

  // ───────────────────────── Réception ─────────────────────────

  private listening: Promise<void> | null = null;
  private attached = new Map<EntityName, () => void>();
  private listen() {
    return (this.listening ??= this.attachAll().finally(() => { this.listening = null; }));
  }

  private async attachAll() {
    this.pulling = true;
    await this.refresh();
    const todo = this.db.space.names.filter((n) => !this.attached.has(n));
    const results = await Promise.allSettled(todo.map((n) => this.attach(n)));
    this.pulling = false;
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) this.retryLater(failed.reason);
    else if (!this.hydrated && todo.length) {
      this.hydrated = true;
      await this.db.meta.put({ key: "hydrated", value: true });
    }
    await this.refresh();
  }

  private async attach(name: EntityName) {
    const key = `cursor:${name}`;
    let cursor = ((await this.db.meta.get(key))?.value as number | undefined) ?? 0;
    const save = async (docs: QueryDocumentSnapshot<DocumentData>[]) => {
      const max = Math.max(cursor, ...docs.map((d) => (d.get("updatedAt") as Timestamp | null)?.toMillis() ?? 0));
      if (max > cursor) await this.db.meta.put({ key, value: (cursor = max) });
    };
    // Premier appareil : récupération par pages, reprise possible là où elle s'est interrompue.
    if (!this.hydrated) {
      let last: QueryDocumentSnapshot<DocumentData> | undefined;
      for (;;) {
        const snap = await getDocsFromServer(query(this.col(name), where("updatedAt", ">", Timestamp.fromMillis(Math.max(0, cursor - (last ? 0 : OVERLAP)))),
          orderBy("updatedAt"), ...(last ? [startAfter(last)] : []), limit(PAGE)));
        await this.receive(name, snap.docs);
        await save(snap.docs);
        last = snap.docs.at(-1);
        if (snap.size < PAGE) break;
      }
    }
    if (this.stopped) return;
    const live = query(this.col(name), where("updatedAt", ">", Timestamp.fromMillis(Math.max(0, cursor - OVERLAP))), orderBy("updatedAt"));
    let chain = Promise.resolve();
    const off = onSnapshot(live, { includeMetadataChanges: true }, (snap) => {
      const docs = snap.docChanges().filter((c) => c.type !== "removed").map((c) => c.doc);
      const server = !snap.metadata.fromCache;
      chain = chain.then(async () => {
        await this.receive(name, docs);
        if (server) { await save(docs); this.live.add(name); if (!this.flushing) this.lastError = ""; } else this.live.delete(name);
        await this.refresh();
      }).catch((e) => { this.lastError = describe(e); return this.refresh(); });
    }, (e) => {
      this.attached.get(name)?.();
      this.attached.delete(name);
      this.live.delete(name);
      this.retryLater(e);
    });
    this.attached.set(name, off);
    this.stops.push(off);
  }

  private async receive(name: EntityName, docs: QueryDocumentSnapshot<DocumentData>[]) {
    if (!docs.length || this.stopped) return;
    const table = this.db.entity(name);
    await this.db.transaction("rw", table, this.db.outbox, async () => {
      const locals = await table.bulkGet(docs.map((d) => d.id));
      const waiting = new Map<string, PendingOp[]>();
      for (const op of await this.db.outbox.where("[coll+id]").anyOf(docs.map((d) => [name, d.id])).sortBy("seq"))
        waiting.set(op.id, [...(waiting.get(op.id) ?? []), op]);
      const puts: EntityMap[typeof name][] = [];
      docs.forEach((d, i) => {
        const data = d.data();
        if ((locals[i]?.rev ?? -1) >= (data.rev as number)) return;
        puts.push(overlay(fromRemote(d.id, data), waiting.get(d.id)) as never);
      });
      if (puts.length) await table.bulkPut(puts as never);
    });
  }

  // ───────────────────────── Envoi ─────────────────────────

  flush(): Promise<void> {
    if (this.flushing) { this.again = true; return this.flushing; }
    clearTimeout(this.timer);
    const run = () => this.drain();
    // Un seul onglet envoie à la fois.
    const locked = navigator.locks ? navigator.locks.request(`${this.db.name}-flush`, run) : run();
    this.flushing = (locked as Promise<void>)
      .catch((e) => this.retryLater(e))
      .finally(() => {
        this.flushing = null;
        void this.refresh();
        if (this.again && !this.stopped) { this.again = false; void this.flush(); }
      });
    void this.refresh();
    return this.flushing;
  }

  private async drain() {
    if (!navigator.onLine || this.stopped) return;
    // 1. Les nouvelles couvertures d'abord : un livre ne référence jamais une image absente du serveur.
    for (const op of await this.db.coverOps.orderBy("seq").filter((o) => o.kind === "put" && !o.error).toArray()) {
      await this.attemptOp(() => this.pushCover(op.coverId), async () => { await this.db.coverOps.delete(op.seq!); },
        async (error) => { await this.db.coverOps.update(op.seq!, { error }); });
    }
    // 2. Les documents, en parallèle entre documents distincts.
    const missing = new Set((await this.db.coverOps.toArray()).filter((o) => o.kind === "put").map((o) => o.coverId));
    const queue = (await this.db.outbox.orderBy("seq").toArray()).filter((o) => !o.error && !missing.has(o.patch.coverId as string));
    const groups = new Map<string, PendingOp[]>();
    for (const op of queue) groups.set(`${op.coll}/${op.id}`, [...(groups.get(`${op.coll}/${op.id}`) ?? []), op]);
    // Les fiches qui n'ont qu'une modification partent par lots ; les autres, une à une et dans l'ordre.
    const single = [...groups.values()].filter((g) => g.length === 1).map((g) => g[0]!);
    const lanes: PendingOp[][] = [...groups.values()].filter((g) => g.length > 1);
    const batches: PendingOp[][] = [];
    for (let i = 0; i < single.length; i += BATCH) batches.push(single.slice(i, i + BATCH));
    let shown = 0;
    const lane = async (ops: PendingOp[]) => {
      for (const op of ops) {
        let ok = true;
        await this.attemptOp(() => this.pushOps([op.seq!]), async () => {}, async (error) => { ok = false; await this.db.outbox.update(op.seq!, { error }); });
        if (!ok) break;
      }
    };
    const work = [
      ...batches.map((ops) => async () => {
        try { await this.pushOps(ops.map((o) => o.seq!)); }
        catch (e) {
          if (!PERMANENT.has(code(e))) throw e;
          // Une fiche refusée ne bloque pas ses voisines.
          for (const op of ops) await lane([op]);
        }
      }),
      ...lanes.map((ops) => () => lane(ops)),
    ];
    await Promise.all(Array.from({ length: Math.min(PARALLEL, work.length) }, async () => {
      for (let job = work.shift(); job && !this.stopped; job = work.shift()) {
        await job();
        if (Date.now() - shown > 250) { shown = Date.now(); void this.refresh(); }
      }
    }));
    // 3. Les anciennes couvertures, seulement quand plus rien ne les utilise.
    for (const op of await this.db.coverOps.orderBy("seq").filter((o) => o.kind === "delete").toArray()) {
      if (await this.db.outbox.where("[coll+id]").equals(["books", op.bookId]).count()) continue;
      await this.attemptOp(() => this.dropCover(op.coverId, op.bookId), async () => { await this.db.coverOps.delete(op.seq!); },
        async () => { await this.db.coverOps.delete(op.seq!); });
    }
    this.attempt = 0;
    this.lastError = "";
  }

  private async attemptOp(run: () => Promise<void>, done: () => Promise<void>, refuse: (error: string) => Promise<void>) {
    try {
      await run();
    } catch (e) {
      if (!PERMANENT.has(code(e))) throw e;
      this.refused = true;
      await refuse(describe(e));
      return;
    }
    await done();
  }

  private retryLater(e: unknown) {
    if (this.stopped) return;
    if (navigator.onLine) this.lastError = ["unavailable", "deadline-exceeded", "aborted"].includes(code(e)) ? "" : describe(e);
    const wait = code(e) === "resource-exhausted" ? 15 * 60_000 : Math.min(5 * 60_000, 1500 * 2 ** this.attempt++);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush(); void this.listen(); }, wait * (0.8 + Math.random() * 0.4));
    void this.refresh();
  }

  /** Envoie des modifications portant sur des fiches distinctes, dans une même transaction serveur. */
  private async pushOps(seqs: number[]) {
    // Figer les opérations : une modification faite pendant l'envoi en créera une nouvelle, même depuis un autre onglet.
    const ops = await this.db.transaction("rw", this.db.outbox, async () => {
      await this.db.outbox.where("seq").anyOf(seqs).modify((o) => { o.sent = true; });
      return this.db.outbox.where("seq").anyOf(seqs).toArray();
    });
    if (!ops.length) return;
    const empty = this.db.space.optional ?? [];
    for (const op of ops) for (const f of empty) if (op.patch[f] === null && (op.base[f] ?? null) === null) delete op.patch[f];
    const by = deviceName();
    const jobs = await Promise.all(ops.map(async (op) => ({
      op, copy: await this.localCopy(op),
      open: (await this.db.conflictTable.where("entityId").equals(op.id).toArray()).filter((c) => !c.deleted),
      ids: Object.fromEntries(Object.keys({ ...op.patch, deleted: 1 }).map((f) => [f, newId()])),
    })));
    const results = await runTransaction(this.store, async (tx) => {
      const snaps = await Promise.all(jobs.map(({ op }) => tx.get(this.ref(op.coll, op.id))));
      return jobs.map((job, i) => {
        const r = decide(job, snaps[i]!.data(), by);
        if (r.write) tx.set(this.ref(job.op.coll, job.op.id), r.data);
        for (const c of r.conflicts) {
          const { id, updatedAt: _u, ...body } = c;
          tx.set(this.ref(this.db.space.conflicts, id), { ...body, updatedAt: serverTimestamp(), updatedBy: by, applied: [] });
        }
        return r;
      });
    }, { maxAttempts: 5 });

    await this.db.transaction("rw", [...new Set(ops.map((o) => o.coll))].map((c) => this.db.entity(c)).concat([this.db.outbox, this.db.conflictTable] as never), async () => {
      for (const [i, op] of ops.entries()) {
        const result = results[i]!, table = this.db.entity(op.coll);
        await this.db.outbox.delete(op.seq!);
        const rest = await this.db.outbox.where("[coll+id]").equals([op.coll, op.id]).sortBy("seq");
        const rev = result.data.rev as number;
        // Les modifications suivantes s'appuient sur la version que je viens d'écrire, sauf si un tiers est passé entre-temps.
        if (!result.external) for (const o of rest) await this.db.outbox.update(o.seq!, { baseRev: rev });
        const current = await table.get(op.id);
        if ((current?.rev ?? 0) <= rev) await table.put(overlay(fromRemote(op.id, result.data), rest) as never);
        for (const c of result.conflicts) await this.db.conflictTable.put(c);
      }
    });
  }

  private async localCopy(op: PendingOp): Promise<Fields> {
    const row = (await Dexie.ignoreTransaction(() => this.db.entity(op.coll).get(op.id))) as unknown as Fields | undefined;
    const copy: Fields = { createdAt: op.at, ...op.base, ...row };
    for (const f of this.db.space.optional ?? []) if (copy[f] === null) delete copy[f];
    return copy;
  }

  // ───────────────────────── Couvertures ─────────────────────────

  private async pushCover(coverId: string) {
    const row = await this.db.covers.get(coverId);
    if (!row?.full || !row.thumb) return;
    const part = (buf: ArrayBuffer, width: number, height: number) => ({
      bookId: row.bookId, mime: row.mime, width, height, size: buf.byteLength, bytes: Bytes.fromUint8Array(new Uint8Array(buf)), createdAt: serverTimestamp(),
    });
    const k = 240 / row.width;
    await runTransaction(this.store, async (tx) => {
      tx.set(this.ref("coverAssets", coverId), part(row.full!, row.width, row.height));
      tx.set(this.ref("coverThumbs", coverId), part(row.thumb!, 240, Math.round(row.height * k)));
    });
  }

  private async dropCover(coverId: string, bookId: string) {
    // Une version en conflit reste nécessaire jusqu'à la décision.
    const waiting = (await this.db.conflictTable.where("entityId").equals(bookId).toArray()).some((c) => !c.deleted && (c.mine === coverId || c.theirs === coverId));
    if (waiting) return;
    const book = await getDocFromServer(this.ref("books", bookId));
    if (book.exists() && !book.get("deleted") && book.get("coverId") === coverId) return;
    await deleteDoc(this.ref("coverAssets", coverId));
    await deleteDoc(this.ref("coverThumbs", coverId));
    await this.db.covers.delete(coverId);
  }

  private loading = new Map<string, Promise<ArrayBuffer | null>>();
  /** Image demandée par l'interface : cache local, sinon Firestore (une lecture, une seule fois par appareil). */
  cover(coverId: string, size: "full" | "thumb"): Promise<ArrayBuffer | null> {
    const key = `${size}/${coverId}`;
    let p = this.loading.get(key);
    if (!p) {
      p = this.loadCover(coverId, size).finally(() => this.loading.delete(key));
      this.loading.set(key, p);
    }
    return p;
  }
  private async loadCover(coverId: string, size: "full" | "thumb") {
    const row = await this.db.covers.get(coverId);
    if (row?.[size]) return row[size]!;
    try {
      const snap = await getDoc(this.ref(size === "full" ? "coverAssets" : "coverThumbs", coverId));
      if (!snap.exists()) return null;
      const u8 = (snap.get("bytes") as Bytes).toUint8Array();
      const buf = u8.slice().buffer as ArrayBuffer;
      const base: CoverRow = { id: coverId, bookId: snap.get("bookId"), mime: snap.get("mime"), width: snap.get("width"), height: snap.get("height") };
      await this.db.transaction("rw", this.db.covers, async () => {
        const now = await this.db.covers.get(coverId);
        await this.db.covers.put({ ...base, ...now, [size]: buf });
      });
      return buf;
    } catch {
      return null;
    }
  }
}

interface Job { op: PendingOp; copy: Fields; open: Conflict[]; ids: Record<string, string> }
interface Decision { data: Fields; write: boolean; conflicts: Conflict[]; external: boolean }

/** Compare une modification locale à l'état du serveur : créer, fusionner, signaler un conflit, ou ne rien faire. */
function decide({ op, copy, open, ids }: Job, remote: DocumentData | undefined, by: string): Decision {
  const applied = (remote?.applied as string[] | undefined) ?? [];
  if (applied.includes(op.opId)) return { data: remote!, write: false, conflicts: [], external: false };
  const stamp = { updatedAt: serverTimestamp(), updatedBy: by, applied: [...applied, op.opId].slice(-APPLIED_KEPT) };
  const { id: _id, rev: _rev, updatedAt: _u, updatedBy: _b, log: _l, ...mine } = copy;
  if (!remote)
    return { data: { ...clean(mine), ...clean(op.patch), deleted: op.patch.deleted === true, rev: 1, ...stamp }, write: true, conflicts: [], external: false };

  const conflicts: Conflict[] = [], external = remote.rev !== op.baseRev, rev = (remote.rev as number) + 1;
  const clash = (field: string, value: unknown, theirs: unknown) => {
    const now = Date.now();
    // Suite d'une saisie déjà mise de côté : on complète ce conflit au lieu d'en ouvrir un second.
    const known = open.find((c) => c.field === field && equal(c.mine, op.base[field]));
    conflicts.push({
      id: known?.id ?? ids[field]!, rev: (known?.rev ?? 0) + 1, createdAt: known?.createdAt ?? now, updatedAt: now, deleted: false, coll: op.coll, entityId: op.id, field,
      label: String(remote.title ?? remote.name ?? remote.text ?? "").slice(0, 120),
      mine: value ?? null, theirs: theirs ?? null, mineBy: by, theirsBy: String(remote.updatedBy ?? "autre appareil"),
    });
  };
  const keep = (): Decision => ({ data: remote, write: false, conflicts, external });
  const put = (data: Fields): Decision => ({ data: { ...data, rev, ...stamp }, write: true, conflicts, external });

  if (op.patch.deleted === true) {
    if (remote.deleted) return { ...keep(), external: false };
    // Modifié ailleurs entre-temps : on ne détruit pas, on demande.
    if (external) { clash("deleted", true, false); return keep(); }
    return put({ deleted: true, createdAt: remote.createdAt });
  }
  if (remote.deleted && op.patch.deleted !== false) {
    // Supprimé ailleurs pendant que je le modifiais : ma version complète est rétablie, et signalée.
    clash("deleted", false, true);
    return put({ ...clean(mine), ...clean(op.patch), deleted: false });
  }
  const { write, conflicts: found } = mergePatch(remote, op.patch, op.base);
  if (!remote.deleted) for (const c of found) clash(c.field, c.mine, c.theirs);
  const fields = clean(remote.deleted ? op.patch : write);
  const log = remote.deleted ? undefined : appendLog(op.coll, remote, fields, by, Date.now());
  return put({ ...remote, ...fields, ...(log ? { log } : {}) });
}

function fromRemote(id: string, data: DocumentData): Fields & { id: string } {
  const { updatedAt, applied: _a, ...rest } = data;
  return { ...rest, id, updatedAt: updatedAt instanceof Timestamp ? updatedAt.toMillis() : Date.now() };
}
/** Ce que voit l'utilisateur = version du serveur + ses modifications pas encore confirmées. */
function overlay<T extends Fields>(entity: T, ops: PendingOp[] | undefined): T {
  return (ops ?? []).reduce((e, op) => ({ ...e, ...op.patch }), entity);
}

function describe(e: unknown): string {
  switch (code(e)) {
    case "resource-exhausted": return "Quota gratuit du jour atteint. Vos modifications sont gardées ici et partiront après minuit, heure du Pacifique (9 h à Paris).";
    case "permission-denied": return DENIED;
    case "unauthenticated": return "Votre session a expiré. Reconnectez-vous : rien n’est perdu.";
    default: return `Synchronisation interrompue (${code(e)}). Nouvel essai automatique.`;
  }
}
