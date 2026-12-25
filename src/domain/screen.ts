/** Modèle de The Living Cinema : films, séries, visionnages et listes. Mêmes principes que `types.ts`. */
import type { Conflict, Direction, Entity } from "./types";

export type Kind = "film" | "series";
export type Disc = "dvd" | "bluray" | "uhd";
export type WatchStatus = "watchlist" | "watching" | "watched" | "paused" | "abandoned";
/** Trace d'anciens échanges, retirés depuis. Les règles Firestore exigent encore le champ `known`, qui ne sert plus. */
export type Service = "letterboxd" | "bingers";

export interface Season { n: number; count: number }
/** Repère de diffusion d'un épisode. */
export interface Airing { s: number; e: number; date: string | null; name: string | null }

export interface Title extends Entity {
  kind: Kind;
  title: string;
  originalTitle: string | null;
  year: number | null;
  /** Réalisation d'un film, création d'une série. */
  people: string[];
  cast: string[];
  genres: string[];
  /** Minutes : durée du film, ou d'un épisode. */
  runtime: number | null;
  country: string | null;
  overview: string | null;
  poster: string | null;
  backdrop: string | null;
  color: string;
  tmdbId: number | null;
  imdbId: string | null;
  tvdbId: number | null;
  tvmazeId: number | null;
  status: WatchStatus;
  favorite: boolean;
  rating: number | null;
  tags: string[];
  /** Saisons régulières ; les épisodes spéciaux ne comptent pas dans la progression. */
  seasons: Season[];
  lastAired: Airing | null;
  nextAir: Airing | null;
  /** Épisodes vus : « saison:épisode:AAAA-MM-JJ » (date vide si inconnue). */
  seen: string[];
  /** Livre de The Living Library dont l'œuvre est adaptée. */
  book: LinkedBook | null;
  /** Boîtier possédé, rangé sur l'étagère. Absent si on n'a pas le disque. */
  disc?: Disc | null;
  known: Service[];
  /** Dernière lecture du catalogue. */
  refreshedAt: number | null;
  trashedAt: number | null;
}
export interface LinkedBook { id: string; title: string; author: string | null }

export interface Viewing extends Entity {
  titleId: string;
  date: string | null;
  rating: number | null;
  rewatch: boolean;
  review: string | null;
  spoiler: boolean;
  /** Salle, plateforme, chez un ami… */
  place: string | null;
  tags: string[];
  /** Pour une série : la saison concernée. */
  season: number | null;
  /** Pour un épisode précis de cette saison. Absent des visionnages antérieurs. */
  episode?: number | null;
  known: Service[];
}

export interface ScreenList extends Entity {
  name: string;
  description: string | null;
  titleIds: string[];
  /** Watchlist : ce qui est vu y est coché et passe à la fin. Sinon, simple liste classée. */
  watchlist: boolean;
  visibility: "home" | "normal";
}

export interface ScreenNote extends Entity {
  titleId: string;
  kind: "note" | "quote";
  text: string;
  /** Minutage ou épisode, en texte libre. */
  time: string | null;
  date: string;
  tags: string[];
}

export type ScreenSort = "added" | "title" | "rating" | "year" | "runtime" | "watched";
export interface ScreenPreferences extends Entity {
  displayName: string | null;
  theme: "auto" | "day" | "night";
  motion: "auto" | "reduced";
  sort: ScreenSort;
  dir: Direction;
  yearlyGoal: number | null;
  tmdbKey: string | null;
  /** Les quatre films du profil, dans l'ordre. */
  topFilms: string[];
}

export interface ScreenEntityMap {
  screenTitles: Title;
  viewings: Viewing;
  screenLists: ScreenList;
  screenNotes: ScreenNote;
  screenConflicts: Conflict;
  screenPreferences: ScreenPreferences;
}
export type ScreenEntityName = keyof ScreenEntityMap;
