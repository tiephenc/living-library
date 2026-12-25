import Dexie from "dexie";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Book, Conflict, EntityMap, EntityName, Library, Preferences } from "../domain/types";
import { buildIndex } from "../domain/filters";
import { DEFAULT_PREFS, onEnqueue } from "../data/actions";
import { LIBRARY, openLocal, type Space } from "../data/db";
import { firebase } from "../data/firebase";
import { SyncEngine, type SyncStatus } from "../data/sync";

export interface Toast { message: string; action?: { label: string; run: () => void } }
export interface AppState {
  uid: string;
  email: string;
  lib: Library;
  /** Tous les livres hors corbeille, par identifiant. */
  byId: Map<string, Book>;
  trash: Book[];
  conflicts: Conflict[];
  prefs: Preferences;
  index: Map<string, string>;
  status: SyncStatus;
  engine: SyncEngine;
  toast: (message: string, action?: Toast["action"]) => void;
  confirm: (message: string, label?: string) => Promise<boolean>;
  openAdd: (initial?: string) => void;
}
export const AppContext = createContext<AppState | null>(null);
export function useApp(): AppState {
  const v = useContext(AppContext);
  if (!v) throw new Error("Contexte absent");
  return v;
}

/** Suit une table. La première modification s'affiche aussitôt ; une rafale (import, synchronisation) est regroupée. */
export function useTable<K extends EntityName>(engine: SyncEngine, name: K): EntityMap[K][] | null {
  const [rows, setRows] = useState<EntityMap[K][] | null>(null);
  useEffect(() => {
    const key = `idb://${engine.db.name}/${name}/`;
    let stopped = false, reading = false, stale = false, last = 0, timer = 0;
    const read = async () => {
      if (reading) { stale = true; return; }
      reading = true; stale = false;
      try {
        const found = await engine.db.entity(name).filter((e) => !e.deleted).toArray();
        if (!stopped) setRows(found);
      } catch (e) { if (!stopped) console.error(e); }
      reading = false; last = performance.now();
      if (stale && !stopped) plan();
    };
    const plan = () => {
      clearTimeout(timer);
      const wait = last + BURST - performance.now();
      if (wait <= 0) void read(); else timer = window.setTimeout(read, wait);
    };
    const changed = (parts: object) => { if (Object.keys(parts).some((k) => k.startsWith(key))) plan(); };
    Dexie.on("storagemutated", changed);
    void read();
    return () => { stopped = true; clearTimeout(timer); Dexie.on.storagemutated.unsubscribe(changed); };
  }, [engine, name]);
  return rows;
}
const BURST = 120;

export function useEngine(uid: string, space: Space = LIBRARY): SyncEngine {
  const engine = useMemo(() => new SyncEngine(openLocal(uid, space), firebase().store, uid), [uid, space]);
  useEffect(() => {
    onEnqueue(() => void engine.flush());
    void engine.start();
    return () => { onEnqueue(() => {}); engine.stop(); };
  }, [engine]);
  return engine;
}

/** Vue en mémoire de la base locale ; chaque table ne se recharge que si elle change. */
export function useLibraryData(engine: SyncEngine) {
  const books = useTable(engine, "books"), readingSessions = useTable(engine, "readingSessions"), reviews = useTable(engine, "reviews");
  const notes = useTable(engine, "notes"), quotes = useTable(engine, "quotes"), lists = useTable(engine, "lists");
  const collections = useTable(engine, "collections"), conflicts = useTable(engine, "conflicts"), preferences = useTable(engine, "preferences");
  const [status, setStatus] = useState(engine.status);
  useEffect(() => engine.subscribe(setStatus), [engine]);

  const data = useMemo(() => {
    if (!books || !readingSessions || !reviews || !notes || !quotes || !lists || !collections || !conflicts || !preferences) return null;
    const active = books.filter((b) => !b.trashedAt);
    const byId = new Map(active.map((b) => [b.id, b]));
    const own = <T extends { bookId: string }>(rows: T[]) => rows.filter((r) => byId.has(r.bookId));
    const lib: Library = {
      books: active, readingSessions: own(readingSessions), reviews: own(reviews), notes: own(notes), quotes: own(quotes),
      lists: [...lists].sort((a, b) => a.createdAt - b.createdAt), collections: [...collections].sort((a, b) => a.name.localeCompare(b.name, "fr")),
    };
    const prefs = { ...DEFAULT_PREFS, id: "main", rev: 0, createdAt: 0, updatedAt: 0, ...preferences[0] } as Preferences;
    return { lib, byId, prefs, conflicts, trash: books.filter((b) => b.trashedAt).sort((a, b) => b.trashedAt! - a.trashedAt!) };
  }, [books, readingSessions, reviews, notes, quotes, lists, collections, conflicts, preferences]);

  const lib = data?.lib;
  const index = useMemo(() => (lib ? buildIndex(lib.books, lib) : new Map<string, string>()), [lib]);
  return useMemo(() => (data ? { ...data, index, status } : null), [data, index, status]);
}

export function Provider({ value, children }: { value: AppState; children: ReactNode }) {
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
