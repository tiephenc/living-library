import type { Book, BookFormat } from "../types";

interface Preset {
  height: number;
  width: number;
  /** mm par page (le papier poche est plus fin, les beaux livres plus épais) */
  perPage: number;
  cover: number;
}

export const FORMAT_PRESETS: Record<BookFormat, Preset> = {
  poche: { height: 178, width: 110, perPage: 0.047, cover: 1.2 },
  broche: { height: 210, width: 140, perPage: 0.055, cover: 1.6 },
  grand: { height: 240, width: 155, perPage: 0.058, cover: 2 },
  relie: { height: 236, width: 158, perPage: 0.058, cover: 6 },
  manga: { height: 180, width: 122, perPage: 0.065, cover: 1.2 },
  beau: { height: 300, width: 235, perPage: 0.08, cover: 7 },
};

export const DEFAULT_PAGES = 250;
export const DIM_LIMITS = { height: [100, 320], width: [70, 280], thickness: [5, 90] } as const;

const clamp = (v: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, v));

export function autoThickness(pageCount: number | null | undefined, format: BookFormat): number {
  const p = FORMAT_PRESETS[format];
  const pages = pageCount && pageCount > 0 ? pageCount : DEFAULT_PAGES;
  return Math.round(clamp(pages * p.perPage + p.cover, DIM_LIMITS.thickness) * 10) / 10;
}

/** Dimensions effectives en mm (manuelles si renseignées, sinon estimées). */
export function bookDimensions(book: Pick<Book, "format" | "pageCount" | "dims">) {
  const p = FORMAT_PRESETS[book.format] ?? FORMAT_PRESETS.broche;
  return {
    height: clamp(book.dims?.height || p.height, DIM_LIMITS.height),
    width: clamp(book.dims?.width || p.width, DIM_LIMITS.width),
    thickness: clamp(book.dims?.thickness || autoThickness(book.pageCount, book.format), DIM_LIMITS.thickness),
  };
}

export const SPINE_PALETTE = [
  "#2f4a3a", "#7a3b2e", "#1f3550", "#b98a48", "#4a2e3f", "#d9cbb0", "#8c5a34", "#33312e",
  "#5d6b45", "#a4503b", "#2d5a5e", "#c7b48c", "#6b2f35", "#39455e",
];

export function colorFromString(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return SPINE_PALETTE[h % SPINE_PALETTE.length];
}

export function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}
