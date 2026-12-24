import type { Book, BookFormat } from "./types";
import { hash } from "./text";

interface Preset { height: number; width: number; /** mm par page */ perPage: number; cover: number }

export const FORMAT_PRESETS: Record<BookFormat, Preset> = {
  poche: { height: 178, width: 110, perPage: 0.047, cover: 1.2 },
  broche: { height: 210, width: 140, perPage: 0.055, cover: 1.6 },
  grand: { height: 240, width: 155, perPage: 0.058, cover: 2 },
  relie: { height: 236, width: 158, perPage: 0.058, cover: 6 },
  manga: { height: 180, width: 122, perPage: 0.065, cover: 1.2 },
  beau: { height: 300, width: 235, perPage: 0.08, cover: 7 },
};
export const DEFAULT_PAGES = 250;
/** Bornes en millimètres : aucun livre invisible, aucun livre absurde. */
export const DIM_LIMITS = { height: [100, 340], width: [70, 300], thickness: [5, 90] } as const;

const clamp = (v: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, v));

/** Épaisseur = pages × épaisseur du papier + couverture, bornée. */
export function autoThickness(pageCount: number | null | undefined, format: BookFormat): number {
  const p = FORMAT_PRESETS[format];
  const pages = pageCount && pageCount > 0 ? pageCount : DEFAULT_PAGES;
  return Math.round(clamp(pages * p.perPage + p.cover, DIM_LIMITS.thickness) * 10) / 10;
}

/** Dimensions effectives en mm : manuelles si renseignées, sinon estimées. */
export function bookDimensions(b: Pick<Book, "format" | "pageCount" | "height" | "width" | "thickness">) {
  const p = FORMAT_PRESETS[b.format] ?? FORMAT_PRESETS.broche;
  return {
    height: clamp(b.height || p.height, DIM_LIMITS.height),
    width: clamp(b.width || p.width, DIM_LIMITS.width),
    thickness: clamp(b.thickness || autoThickness(b.pageCount, b.format), DIM_LIMITS.thickness),
  };
}

export const SPINE_PALETTE = [
  "#24402f", "#5b6b3c", "#8fa07c", "#7a2e2e", "#a8553a", "#c98a5b", "#6b4a2f", "#3b2a20",
  "#b59a5b", "#e4d9bf", "#2f5552", "#4a2536", "#39455e", "#d2b48a",
];
export const colorFor = (s: string) => SPINE_PALETTE[hash(s) % SPINE_PALETTE.length]!;

const channels = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] as const; };
export function isLight(hex: string): boolean {
  const [r, g, b] = channels(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}
export function hue(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

export type ShelfItem = { books: Book[]; kind: "spine" | "face" | "flat"; width: number };
/**
 * Range les livres sur des étagères d'une largeur donnée (px). `scale` = px par mm.
 * Les livres couchés qui se suivent s'empilent, tant que la pile tient sous l'étagère.
 */
export function packShelves(books: Book[], width: number, scale: number, gap = 2): ShelfItem[][] {
  const items: ShelfItem[] = [];
  for (const b of books) {
    const d = bookDimensions(b);
    const last = items.at(-1);
    if (b.orientation === "flat") {
      const stack = last?.kind === "flat" ? last.books.reduce((n, x) => n + bookDimensions(x).thickness, 0) : Infinity;
      if (stack + d.thickness <= 170) { last!.books.push(b); last!.width = Math.max(last!.width, d.height * scale); }
      else items.push({ books: [b], kind: "flat", width: d.height * scale });
    } else items.push({ books: [b], kind: b.orientation, width: (b.orientation === "face" ? d.width : d.thickness) * scale });
  }
  const rows: ShelfItem[][] = [];
  let cursor = Infinity;
  for (const it of items) {
    const w = it.width + (it.kind === "spine" ? gap : 14);
    if (cursor + w > width) { rows.push([]); cursor = 0; }
    rows.at(-1)!.push(it);
    cursor += w;
  }
  return rows;
}
