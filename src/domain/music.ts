/** Modèle de The Living Records : albums, écoutes et disques. Mêmes principes que `types.ts`. */
import type { Conflict, Direction, Entity } from "./types";

export type AlbumKind = "album" | "ep" | "single" | "live" | "compilation" | "soundtrack";
/** « none » : présent dans la collection, sans avis sur son écoute (un disque importé, par exemple). */
export type ListenStatus = "wishlist" | "listened" | "abandoned" | "none";

export interface Track { title: string; seconds: number | null; disc: number }

export interface Album extends Entity {
  title: string;
  artists: string[];
  year: number | null;
  kind: AlbumKind;
  genres: string[];
  label: string | null;
  tracks: Track[];
  cover: string | null;
  color: string;
  /** « release group » MusicBrainz : l'œuvre, toutes éditions confondues. */
  mbid: string | null;
  status: ListenStatus;
  favorite: boolean;
  rating: number | null;
  /** Notes des titres : « 4.5|titre normalisé ». Le nom, et non le rang, résiste à un changement d'édition. */
  marks: string[];
  /** Titres préférés, par nom normalisé. */
  loved: string[];
  tags: string[];
  /** Livre de The Living Library et film ou série de The Living Cinema liés à cette musique. */
  book: { id: string; title: string; author: string | null } | null;
  film: { id: string; title: string; year: number | null } | null;
  refreshedAt: number | null;
  trashedAt: number | null;
}

export type Medium = "vinyl" | "cd" | "cassette" | "streaming" | "concert" | "other";
export interface Listen extends Entity {
  albumId: string;
  date: string | null;
  rating: number | null;
  relisten: boolean;
  review: string | null;
  on: Medium | null;
  /** Disque posé sur la platine. */
  recordId: string | null;
  place: string | null;
  tags: string[];
}

export type RecordFormat = "lp" | "ep12" | "ten" | "seven" | "box" | "cd" | "cassette";
/** Échelle Goldmine, celle des disquaires. */
export type Condition = "M" | "NM" | "VG+" | "VG" | "G+" | "G" | "F" | "P";
/** Un exemplaire : possédé, recherché ou prêté. Un même album peut en avoir plusieurs. */
export interface Pressing extends Entity {
  albumId: string;
  state: "owned" | "wanted" | "lent";
  format: RecordFormat;
  discs: number;
  label: string | null;
  catno: string | null;
  year: number | null;
  country: string | null;
  barcode: string | null;
  /** « 180 g, réédition, numéroté »… */
  edition: string | null;
  /** Couleur du vinyle : nom libre et teinte dessinée. */
  colorName: string | null;
  tint: string;
  media: Condition | null;
  sleeve: Condition | null;
  price: number | null;
  boughtAt: string | null;
  shop: string | null;
  /** Rangement : meuble, bac, étagère. */
  place: string | null;
  lentTo: string | null;
  lentOn: string | null;
  notes: string | null;
  discogsId: number | null;
}

export interface MusicList extends Entity {
  name: string;
  description: string | null;
  albumIds: string[];
  visibility: "home" | "normal";
}

export type AlbumSort = "added" | "title" | "artist" | "rating" | "year" | "listened";
export type ShelfGroup = "artist" | "genre" | "decade" | "place";
export interface MusicPreferences extends Entity {
  displayName: string | null;
  theme: "auto" | "day" | "night";
  motion: "auto" | "reduced";
  sort: AlbumSort;
  dir: Direction;
  recordView: "sleeves" | "shelf";
  shelfGroup: ShelfGroup;
  yearlyGoal: number | null;
  discogsUser: string | null;
  discogsToken: string | null;
}

export interface MusicEntityMap {
  musicAlbums: Album;
  musicListens: Listen;
  musicRecords: Pressing;
  musicLists: MusicList;
  musicConflicts: Conflict;
  musicPreferences: MusicPreferences;
}
