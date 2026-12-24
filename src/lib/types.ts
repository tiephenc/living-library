/** Modèle de données de The Living Library. Tout est stocké localement (IndexedDB). */

export type ReadingStatus = "to-read" | "reading" | "read" | "paused" | "abandoned";
export type BookFormat = "poche" | "broche" | "grand" | "relie" | "manga" | "beau";
export type Orientation = "spine" | "face" | "flat";
export type Finish = "paper" | "cloth" | "leather";

export interface Book {
  id: string;
  title: string;
  subtitle?: string;
  authors: string[];
  publisher?: string;
  publishedDate?: string;
  pageCount?: number | null;
  isbn?: string;
  language?: string;
  genres: string[];
  series?: string;
  description?: string;
  status: ReadingStatus;
  favorite: boolean;
  /** 0.5 à 5 par demi-étoile, ou null */
  rating: number | null;
  review?: string;
  tags: string[];
  /** false = livre souhaité, absent des étagères */
  owned: boolean;
  format: BookFormat;
  /** Dimensions manuelles en millimètres ; absentes = calcul automatique */
  dims?: { height?: number; width?: number; thickness?: number };
  spineColor: string;
  finish: Finish;
  orientation: Orientation;
  /** 'study' = rangé dans le Cabinet (ouvrages de référence) */
  placement: "auto" | "study";
  /** Position manuelle sur les étagères */
  shelfOrder: number;
  coverId?: string | null;
  /** Couverture distante non copiable (CORS) : affichée en 2D uniquement */
  remoteCover?: string;
  demo?: boolean;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

export interface CropParams {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
}

export interface Cover {
  id: string;
  bookId: string;
  mime: string;
  /** ArrayBuffer plutôt que Blob : plus fiable sur Safari */
  full: ArrayBuffer;
  thumb: ArrayBuffer;
  original?: ArrayBuffer;
  crop?: CropParams;
  updatedAt: number;
}

export type ReadingState = "reading" | "finished" | "paused" | "abandoned";

export interface Reading {
  id: string;
  bookId: string;
  startDate?: string; // AAAA-MM-JJ
  endDate?: string;
  state: ReadingState;
  rating: number | null;
  review?: string;
  createdAt: number;
  updatedAt: number;
}

export type NoteType = "note" | "quote" | "annotation" | "reflection";

export interface Note {
  id: string;
  bookId: string;
  type: NoteType;
  text: string;
  comment?: string;
  page?: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export type SortKey =
  | "added" | "title" | "author" | "rating" | "pages" | "genre" | "readDate" | "published" | "color" | "manual";

export interface Filters {
  query?: string;
  author?: string;
  genre?: string;
  language?: string;
  status?: ReadingStatus | "";
  minRating?: number;
  maxRating?: number;
  addedYear?: number;
  readYear?: number;
  tag?: string;
  favorite?: boolean;
  owned?: "owned" | "wish" | "";
}

export interface SmartRules {
  filters: Filters;
  sort: SortKey;
  dir: "asc" | "desc";
  limit?: number;
}

export interface BookList {
  id: string;
  name: string;
  description?: string;
  kind: "manual" | "smart";
  bookIds: string[];
  rules?: SmartRules;
  /** Exposée dans la Galerie thématique */
  exposed: boolean;
  createdAt: number;
  updatedAt: number;
}

export type AmbianceId = "sun" | "golden" | "evening" | "rain";

export interface Settings {
  key: "settings";
  ambiance: AmbianceId;
  use3d: boolean;
  reduceMotion: boolean;
  librarySort: SortKey;
  googleApiKey: string;
  lastBackupAt: number | null;
}

export interface Library {
  books: Book[];
  readings: Reading[];
  notes: Note[];
  lists: BookList[];
}
