import type { Space } from "../../../src/data/db";

/** Règle de migration : voir `src/data/db.ts`. */
export const CINEMA: Space = {
  prefix: "tlc",
  names: ["screenTitles", "viewings", "screenLists", "screenNotes", "screenConflicts", "screenPreferences"],
  conflicts: "screenConflicts",
  optional: ["episode", "disc"],
  stores: {
    screenTitles: "id", viewings: "id, titleId", screenLists: "id", screenNotes: "id, titleId",
    screenConflicts: "id, entityId", screenPreferences: "id",
  },
};
