/**
 * Croissance architecturale de la maison. Fonctions pures (testées) :
 * les livres gardent leurs vraies dimensions, c'est la maison qui grandit.
 * Unités : mètres.
 */
import type { Book, Library, SortKey } from "../types";
import { bookDimensions } from "./dimensions";
import { listBooks, sortBooks } from "./filters";

export const WING_CAPACITY = 500;
export const BAY_WIDTH = 0.9;
export const BAY_INNER = 0.84;
export const SHELF_Y = [0.22, 0.6, 0.98, 1.36]; // surface de pose, du bas vers le haut
export const SHELF_CLEAR = 0.345;
export const BAY_HEIGHT = 1.76;
export const TIER_HEIGHT = 2.05;
export const SHELF_DEPTH = 0.3;
const BACK_BAYS = 3;

export type RoomKind = "hall" | "library" | "salon" | "cabinet" | "gallery" | "new";

export interface RoomSection {
  label?: string;
  books: Book[];
}

export interface Room {
  id: string;
  kind: RoomKind;
  name: string;
  subtitle: string;
  sections: RoomSection[];
  count: number;
}

export interface Slot {
  bay: number;
  shelf: number;
  /** position du centre dans la travée, depuis son axe */
  x: number;
  y: number;
}

export interface Placement extends Slot {
  book: Book;
  /** dimensions rendues : largeur sur l'étagère, hauteur, profondeur */
  w: number;
  h: number;
  d: number;
  thickness: number;
  coverWidth: number;
  orientation: "spine" | "face" | "flat";
}

export interface BayInfo {
  index: number;
  tier: number;
  wall: "back" | "left" | "right";
  /** centre de la travée (au nu du mur) et rotation autour de Y */
  x: number;
  z: number;
  rot: number;
  label?: string;
}

export interface RoomLayout {
  width: number;
  depth: number;
  height: number;
  tiers: number;
  bays: BayInfo[];
  placements: Placement[];
  /** emplacements libres en fin d'étagère, pour la décoration */
  free: { bay: number; shelf: number; from: number; to: number }[];
}

export function buildRooms(lib: Library, sort: SortKey = "author"): Room[] {
  const owned = lib.books.filter((b) => b.owned);
  const main = sortBooks(owned.filter((b) => b.placement !== "study"), sort, sort === "added" || sort === "rating" ? "desc" : "asc", lib.readings);
  const byAdded = sortBooks(owned, "added", "desc");
  const current = owned.filter((b) => b.status === "reading");
  const rooms: Room[] = [];
  const room = (id: string, kind: RoomKind, name: string, subtitle: string, sections: RoomSection[]) =>
    rooms.push({ id, kind, name, subtitle, sections, count: sections.reduce((n, s) => n + s.books.length, 0) });

  const onTable = current.length ? current : byAdded;
  room("hall", "hall", "Hall", current.length ? "Vos lectures en cours" : "Derniers arrivés", [
    { label: current.length ? "En cours" : "À l’honneur", books: onTable.slice(0, 8) },
  ]);

  const wings = Math.max(1, Math.ceil(main.length / WING_CAPACITY));
  const roman = (n: number) => {
    const table: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    let out = "";
    for (const [v, s] of table) while (n >= v) { out += s; n -= v; }
    return out;
  };
  for (let i = 0; i < wings; i++) {
    const books = main.slice(i * WING_CAPACITY, (i + 1) * WING_CAPACITY);
    room(`library-${i + 1}`, "library", wings > 1 ? `Bibliothèque ${roman(i + 1)}` : "Grande bibliothèque",
      `${books.length} ouvrage${books.length > 1 ? "s" : ""}`, [{ books }]);
  }

  const loved = owned.filter((b) => b.favorite || (b.rating ?? 0) >= 4.5);
  if (loved.length)
    room("salon", "salon", "Salon de lecture", "Favoris et coups de cœur",
      [{ books: sortBooks(loved, "rating", "desc").slice(0, WING_CAPACITY) }]);

  const noted = new Set(lib.notes.map((n) => n.bookId));
  const study = owned.filter((b) => b.placement === "study");
  const annotated = owned.filter((b) => noted.has(b.id) && b.placement !== "study");
  if (study.length || annotated.length)
    room("cabinet", "cabinet", "Cabinet", "Références et livres annotés", [
      ...(study.length ? [{ label: "Références", books: study }] : []),
      ...(annotated.length ? [{ label: "Annotés", books: annotated.slice(0, 250) }] : []),
    ]);

  const exposed = lib.lists.filter((l) => l.exposed)
    .map((l) => ({ label: l.name, books: listBooks(l, lib.books, lib).filter((b) => b.owned).slice(0, 100) }))
    .filter((s) => s.books.length)
    .slice(0, 8);
  if (exposed.length) room("gallery", "gallery", "Galerie", "Vos collections exposées", exposed);

  if (owned.length)
    room("new", "new", "Acquisitions", "Les derniers livres ajoutés", [{ books: byAdded.slice(0, 24) }]);
  return rooms;
}

/** Range des livres en travées ; chaque section commence une nouvelle travée. */
export function packSections(sections: RoomSection[], facing: boolean) {
  const placements: Placement[] = [];
  const free: RoomLayout["free"] = [];
  const labels: (string | undefined)[] = [];
  const top = SHELF_Y.length - 1;
  let bay = -1;
  let shelf = top;
  let cursor = 0;
  const closeShelf = () => {
    if (bay >= 0 && BAY_INNER - cursor > 0.1) free.push({ bay, shelf, from: -BAY_INNER / 2 + cursor, to: BAY_INNER / 2 });
  };
  const closeBay = () => {
    closeShelf();
    for (let s = shelf - 1; bay >= 0 && s >= 0; s--) free.push({ bay, shelf: s, from: -BAY_INNER / 2, to: BAY_INNER / 2 });
  };
  const newBay = (label?: string) => {
    bay++;
    labels[bay] = label;
    shelf = top;
    cursor = 0;
  };
  for (const section of sections) {
    closeBay();
    newBay(section.label);
    for (const book of section.books) {
      const dim = bookDimensions(book);
      const orientation = facing ? "face" : book.orientation;
      const t = dim.thickness / 1000;
      const bh = dim.height / 1000;
      const bw = dim.width / 1000;
      // Le rendu ne dépasse jamais la hauteur libre (mise à l'échelle uniforme des seuls hors-format).
      const k = Math.min(1, (SHELF_CLEAR - 0.008) / bh, (SHELF_DEPTH + 0.01) / bw);
      const size =
        orientation === "face" ? { w: bw * k, h: bh * k, d: t }
        : orientation === "flat" ? { w: bh * k, h: t, d: bw * k }
        : { w: t, h: bh * k, d: bw * k };
      const gap = orientation === "spine" ? 0.0015 : 0.018;
      if (cursor + size.w > BAY_INNER) {
        closeShelf();
        shelf--;
        cursor = 0;
        if (shelf < 0) newBay(section.label);
      }
      placements.push({
        book, bay, shelf, orientation, ...size, thickness: t, coverWidth: bw * k,
        x: -BAY_INNER / 2 + cursor + size.w / 2,
        y: SHELF_Y[shelf] + size.h / 2,
      });
      cursor += size.w + gap;
    }
  }
  closeBay();
  return { placements, free, labels, bayCount: bay + 1 };
}

export function layoutRoom(room: Room): RoomLayout {
  const display = room.kind === "hall" || room.kind === "new" || room.kind === "salon";
  const packed = packSections(room.sections, display);
  const minBays = room.kind === "library" ? 2 : 1;
  const bayCount = Math.max(minBays, packed.bayCount);
  for (let b = packed.bayCount; b < bayCount; b++)
    for (let s = 0; s < SHELF_Y.length; s++) packed.free.push({ bay: b, shelf: s, from: -BAY_INNER / 2, to: BAY_INNER / 2 });

  // Mur du fond, puis mezzanine, puis murs latéraux sur deux niveaux.
  const tiers = bayCount > BACK_BAYS ? 2 : 1;
  const sideNeeded = Math.max(0, bayCount - BACK_BAYS * 2);
  const perSide = Math.ceil(sideNeeded / 4); // 2 murs × 2 niveaux
  const backCols = tiers === 2 ? BACK_BAYS : bayCount;
  const width = Math.max(3.8, backCols * BAY_WIDTH + 1.7);
  const depth = Math.max(4.6, perSide * BAY_WIDTH + 3);
  const height = tiers === 2 ? 4.7 : 3.2;

  const bays: BayInfo[] = [];
  for (let i = 0; i < bayCount; i++) {
    let info: BayInfo;
    if (i < BACK_BAYS * tiers) {
      const tier = tiers === 2 ? Math.floor(i / BACK_BAYS) : 0;
      const col = tiers === 2 ? i % BACK_BAYS : i;
      info = { index: i, tier, wall: "back", x: (col - (backCols - 1) / 2) * BAY_WIDTH, z: -depth / 2, rot: 0 };
    } else {
      const k = i - BACK_BAYS * 2;
      const tier = Math.floor(k / (perSide * 2));
      const local = k % (perSide * 2);
      const left = local < perSide;
      const along = -depth / 2 + 0.45 + (local % perSide) * BAY_WIDTH + BAY_WIDTH / 2;
      info = { index: i, tier, wall: left ? "left" : "right", x: left ? -width / 2 : width / 2, z: along, rot: left ? Math.PI / 2 : -Math.PI / 2 };
    }
    info.label = packed.labels[i];
    bays.push(info);
  }
  return { width, depth, height, tiers, bays, placements: packed.placements, free: packed.free };
}

/** Position monde d'un point exprimé dans le repère d'une travée (z = profondeur depuis le mur). */
export function bayToWorld(bay: BayInfo, x: number, y: number, z: number): [number, number, number] {
  const c = Math.cos(bay.rot), s = Math.sin(bay.rot);
  return [bay.x + x * c + z * s, y + bay.tier * TIER_HEIGHT, bay.z - x * s + z * c];
}

/** Emplacement lisible d'un livre dans la maison. */
export function locateBook(rooms: Room[], bookId: string) {
  const order: RoomKind[] = ["library", "cabinet", "hall", "salon", "gallery", "new"];
  for (const kind of order) {
    for (const room of rooms.filter((r) => r.kind === kind)) {
      if (!room.sections.some((s) => s.books.some((b) => b.id === bookId))) continue;
      const layout = layoutRoom(room);
      const p = layout.placements.find((x) => x.book.id === bookId)!;
      return {
        roomId: room.id,
        label: `${room.name} · travée ${p.bay + 1} · étagère ${SHELF_Y.length - p.shelf}${layout.bays[p.bay].tier ? " · mezzanine" : ""}`,
      };
    }
  }
  return null;
}
