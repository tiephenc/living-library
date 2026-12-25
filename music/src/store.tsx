import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Album, MusicPreferences, Pressing } from "../../src/domain/music";
import type { Conflict } from "../../src/domain/types";
import type { SyncEngine, SyncStatus } from "../../src/data/sync";
import { useTable, type Toast } from "../../src/ui/store";
import { buildIndex, shelve, type Music, type Shelved } from "./domain/logic";
import { DEFAULT_PREFS } from "./data/actions";
import type { LinkField, Work } from "./data/links";

export interface MusicState extends Music {
  uid: string; email: string; engine: SyncEngine; status: SyncStatus;
  byId: Map<string, Album>; trash: Album[]; conflicts: Conflict[]; prefs: MusicPreferences; index: Map<string, string>;
  /** Disques possédés ou prêtés, rangés par artiste ; puis ceux qui sont recherchés. */
  shelf: Shelved[]; wanted: Shelved[]; owned: Set<string>;
  toast: (message: string, action?: Toast["action"]) => void;
  confirm: (message: string, label?: string) => Promise<boolean>;
  openAdd: (o?: AddOptions) => void;
}
export type Start = "wishlist" | "listened" | "owned" | "wanted";
/** `link` : ajout ouvert depuis un livre ou un film ; l'album lui est relié. */
export interface AddOptions { text?: string; start?: Start; listId?: string; link?: { field: LinkField; work: Work } }
export const Context = createContext<MusicState | null>(null);
export function useMusic(): MusicState {
  const v = useContext(Context);
  if (!v) throw new Error("Contexte absent");
  return v;
}

export function useMusicData(engine: SyncEngine) {
  const all = useTable(engine, "musicAlbums"), listens = useTable(engine, "musicListens"), records = useTable(engine, "musicRecords");
  const lists = useTable(engine, "musicLists"), conflicts = useTable(engine, "musicConflicts"), preferences = useTable(engine, "musicPreferences");
  const [status, setStatus] = useState(engine.status);
  useEffect(() => engine.subscribe(setStatus), [engine]);
  const data = useMemo(() => {
    if (!all || !listens || !records || !lists || !conflicts || !preferences) return null;
    const albums = all.filter((a) => !a.trashedAt), byId = new Map(albums.map((a) => [a.id, a]));
    const mine = <T extends { albumId: string }>(rows: T[]) => rows.filter((r) => byId.has(r.albumId));
    const music: Music = { albums, listens: mine(listens), records: mine(records), lists: [...lists].sort((a, b) => a.createdAt - b.createdAt) };
    const placed = shelve(music.records, byId), held = (r: Pressing) => r.state !== "wanted";
    const prefs = { ...DEFAULT_PREFS, id: "main", rev: 0, createdAt: 0, updatedAt: 0, ...preferences[0] } as MusicPreferences;
    return {
      ...music, byId, conflicts, prefs, shelf: placed.filter((x) => held(x.record)), wanted: placed.filter((x) => !held(x.record)), owned: new Set(music.records.filter(held).map((r) => r.albumId)),
      trash: all.filter((a) => a.trashedAt).sort((a, b) => b.trashedAt! - a.trashedAt!), index: buildIndex(music),
    };
  }, [all, listens, records, lists, conflicts, preferences]);
  return useMemo(() => (data ? { ...data, status } : null), [data, status]);
}
