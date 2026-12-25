/** Modèle de données. Chaque interface `*Doc` correspond à un document Firestore indépendant. */
import type { MusicEntityMap } from "./music";
import type { ScreenEntityMap } from "./screen";

export type ReadingStatus = "to-read" | "reading" | "read" | "paused" | "abandoned";
export type BookFormat = "poche" | "broche" | "grand" | "relie" | "manga" | "beau";
/** Orientation graphique sur l'étagère : tranche, face ou couché. */
export type Orientation = "spine" | "face" | "flat";

/** Champs techniques communs, gérés par la synchronisation. */
export interface Entity {
  id: string;
  /** Version : +1 à chaque écriture confirmée par le serveur (0 = jamais envoyé). */
  rev: number;
  createdAt: number;
  /** Date de la dernière modification connue (ms). */
  updatedAt: number;
  updatedBy?: string;
  deleted?: boolean;
  log?: LogEntry[];
}

export interface LogEntry {
  at: number;
  by: string;
  /** Valeurs remplacées par cette modification. */
  prev: Record<string, unknown>;
}

export interface Book extends Entity {
  title: string;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  publishedDate: string | null;
  pageCount: number | null;
  isbn: string | null;
  language: string | null;
  genres: string[];
  series: string | null;
  description: string | null;
  status: ReadingStatus;
  favorite: boolean;
  /** 0,5 à 5 par demi-étoile, ou null. */
  rating: number | null;
  tags: string[];
  collectionIds: string[];
  /** false + « à lire » = une envie, hors de la bibliothèque (voir `isWish`). */
  owned: boolean;
  format: BookFormat;
  height: number | null;
  width: number | null;
  thickness: number | null;
  spineColor: string;
  orientation: Orientation;
  /** Couverture personnelle synchronisée (coverAssets + coverThumbs). */
  coverId: string | null;
  coverBytes: number;
  /** Couverture distante d'un catalogue : affichée depuis sa source, jamais recopiée d'office. */
  remoteCover: string | null;
  remoteCoverSource: string | null;
  /** Mis à la corbeille le… */
  trashedAt: number | null;
}

export type SessionState = "reading" | "finished" | "paused" | "abandoned";

export interface ReadingSession extends Entity {
  bookId: string;
  startDate: string | null; // AAAA-MM-JJ
  endDate: string | null;
  state: SessionState;
  rating: number | null;
  thoughts: string | null;
}

export interface Review extends Entity {
  bookId: string;
  sessionId: string | null;
  title: string | null;
  text: string;
  date: string;
  rating: number | null;
  tags: string[];
  /** Masquée des vues principales (visible seulement sur demande). */
  hidden: boolean;
}

export type NoteKind = "note" | "reflection" | "annotation" | "observation" | "idea" | "reference";

export interface Note extends Entity {
  bookId: string;
  kind: NoteKind;
  text: string;
  page: string | null;
  date: string;
  tags: string[];
}

export interface Quote extends Entity {
  bookId: string;
  text: string;
  page: string | null;
  date: string;
  tags: string[];
  comment: string | null;
}

export type SortKey =
  | "added" | "title" | "author" | "rating" | "pages" | "genre" | "language" | "readDate" | "published" | "color";
export type Direction = "asc" | "desc";

export interface Filters {
  query?: string;
  author?: string;
  genre?: string;
  language?: string;
  status?: ReadingStatus;
  minRating?: number;
  maxRating?: number;
  minPages?: number;
  maxPages?: number;
  publishedFrom?: number;
  publishedTo?: number;
  readYear?: number;
  tag?: string;
  collection?: string;
  favorite?: boolean;
  owned?: "owned" | "wish";
}

export interface SmartRules {
  filters: Filters;
  sort: SortKey;
  dir: Direction;
  limit: number | null;
}

export interface BookList extends Entity {
  name: string;
  description: string | null;
  kind: "manual" | "smart";
  bookIds: string[];
  rules: SmartRules | null;
  /** Livre dont la couverture illustre la liste. */
  coverBookId: string | null;
  /** « home » = épinglée à l'accueil ; « hidden » = masquée des vues principales. */
  visibility: "home" | "normal" | "hidden";
}

export interface Collection extends Entity {
  name: string;
  description: string | null;
  color: string;
  plant: number;
}

export interface Conflict extends Entity {
  coll: EntityName;
  entityId: string;
  field: string;
  /** Libellé de l'élément au moment du conflit. */
  label: string;
  mine: unknown;
  theirs: unknown;
  mineBy: string;
  theirsBy: string;
}

export interface Preferences extends Entity {
  displayName: string | null;
  theme: "auto" | "day" | "night";
  motion: "auto" | "reduced";
  libraryView: "grid" | "list" | "shelves" | "collections";
  librarySort: SortKey;
  libraryDir: Direction;
  shelfGroup: "none" | "author" | "genre" | "status" | "language";
  yearlyGoal: number | null;
  googleApiKey: string | null;
}

export interface EntityMap extends ScreenEntityMap, MusicEntityMap {
  books: Book;
  readingSessions: ReadingSession;
  reviews: Review;
  notes: Note;
  quotes: Quote;
  lists: BookList;
  collections: Collection;
  conflicts: Conflict;
  preferences: Preferences;
}
export type EntityName = keyof EntityMap;
/** Collections de The Living Library ; celles de The Living Cinema sont dans `screen.ts`, celles de The Living Records dans `music.ts`. */
export const ENTITY_NAMES: EntityName[] = [
  "books", "readingSessions", "reviews", "notes", "quotes", "lists", "collections", "conflicts", "preferences",
];

export interface Library {
  books: Book[];
  readingSessions: ReadingSession[];
  reviews: Review[];
  notes: Note[];
  quotes: Quote[];
  lists: BookList[];
  collections: Collection[];
}

export const LIMITS = {
  coverMax: 400 * 1024,
  coverTarget: 300 * 1024,
  thumbMax: 48 * 1024,
  /** Quota Spark de Firestore : 1 Gio stocké. */
  storage: 1024 ** 3,
} as const;
