import type { Space } from "../../../src/data/db";

/** Règle de migration : voir `src/data/db.ts`. */
export const MUSIC: Space = {
  prefix: "tlm",
  names: ["musicAlbums", "musicListens", "musicRecords", "musicLists", "musicConflicts", "musicPreferences"],
  conflicts: "musicConflicts",
  stores: {
    musicAlbums: "id", musicListens: "id, albumId", musicRecords: "id, albumId", musicLists: "id",
    musicConflicts: "id, entityId", musicPreferences: "id",
  },
};
