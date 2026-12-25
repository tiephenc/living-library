import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ScreenPreferences, Title } from "../../src/domain/screen";
import type { Conflict } from "../../src/domain/types";
import type { SyncEngine, SyncStatus } from "../../src/data/sync";
import { useTable, type Toast } from "../../src/ui/store";
import { buildIndex, type Cinema, type Episode } from "./domain/logic";
import { DEFAULT_PREFS } from "./data/actions";
import type { Found } from "./data/catalog";

export interface CinemaState extends Cinema {
  uid: string; email: string; engine: SyncEngine; status: SyncStatus;
  byId: Map<string, Title>; trash: Title[]; conflicts: Conflict[]; prefs: ScreenPreferences; index: Map<string, string>;
  toast: (message: string, action?: Toast["action"]) => void;
  confirm: (message: string, label?: string) => Promise<boolean>;
  openAdd: (o?: AddOptions) => void;
  /** Panneau d'actions d'un titre de la collection. */
  quick: (id: string) => void;
  /** Fiche d'un épisode. Tenue par l'application : cocher l'épisode déplace la ligne qui l'a ouverte. */
  openEpisode: (t: Title, at: Episode) => void;
  /** Aperçu d'un titre du catalogue. */
  preview: (f: Found) => void;
}
/** Ajout ouvert depuis un livre : la fiche créée lui est reliée. */
export interface AddOptions { text?: string; book?: Title["book"]; listId?: string }
export const Context = createContext<CinemaState | null>(null);
export function useCinema(): CinemaState {
  const v = useContext(Context);
  if (!v) throw new Error("Contexte absent");
  return v;
}

export function useCinemaData(engine: SyncEngine) {
  const all = useTable(engine, "screenTitles"), viewings = useTable(engine, "viewings"), lists = useTable(engine, "screenLists");
  const notes = useTable(engine, "screenNotes"), conflicts = useTable(engine, "screenConflicts"), preferences = useTable(engine, "screenPreferences");
  const [status, setStatus] = useState(engine.status);
  useEffect(() => engine.subscribe(setStatus), [engine]);
  const data = useMemo(() => {
    if (!all || !viewings || !lists || !notes || !conflicts || !preferences) return null;
    const titles = all.filter((t) => !t.trashedAt), byId = new Map(titles.map((t) => [t.id, t]));
    const cinema: Cinema = { titles, viewings: viewings.filter((v) => byId.has(v.titleId)), notes: notes.filter((n) => byId.has(n.titleId)), lists: [...lists].sort((a, b) => a.createdAt - b.createdAt) };
    const prefs = { ...DEFAULT_PREFS, id: "main", rev: 0, createdAt: 0, updatedAt: 0, ...preferences[0] } as ScreenPreferences;
    return { ...cinema, byId, conflicts, prefs, trash: all.filter((t) => t.trashedAt).sort((a, b) => b.trashedAt! - a.trashedAt!), index: buildIndex(cinema) };
  }, [all, viewings, lists, notes, conflicts, preferences]);
  return useMemo(() => (data ? { ...data, status } : null), [data, status]);
}
