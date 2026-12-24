/** Couvertures : lecture locale, recadrage, redimensionnement, compression WebP/JPEG sous une taille stricte. */
import { LIMITS } from "../domain/types";

export interface Crop { x: number; y: number; zoom: number; rotation: number }
export const DEFAULT_CROP: Crop = { x: 0, y: 0, zoom: 1, rotation: 0 };

/** Le navigateur applique l'orientation EXIF lors du décodage. */
export async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** x et y : décalage en fraction du cadre. */
export function drawCrop(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number, c: Crop) {
  const turned = c.rotation % 180 !== 0;
  const iw = turned ? img.naturalHeight : img.naturalWidth, ih = turned ? img.naturalWidth : img.naturalHeight;
  const scale = Math.max(W / iw, H / ih) * c.zoom;
  ctx.save();
  ctx.fillStyle = "#e9e0cb";
  ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2 + c.x * W, H / 2 + c.y * H);
  ctx.rotate((c.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}
const encode = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));

/** Baisse la qualité, puis la résolution, jusqu'à passer sous la cible. Safari sans encodeur WebP repasse en JPEG. */
async function compress(source: HTMLCanvasElement, target: number, max: number): Promise<{ blob: Blob; width: number; height: number }> {
  let best: { blob: Blob; width: number; height: number } | null = null;
  for (let k = 1; k > 0.3; k *= 0.8) {
    const c = k === 1 ? source : canvas(source.width * k, source.height * k);
    if (c !== source) c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
    for (const q of [0.88, 0.8, 0.7, 0.6]) {
      let blob = await encode(c, "image/webp", q);
      if (blob?.type !== "image/webp") blob = await encode(c, "image/jpeg", q);
      if (!blob) continue;
      if (!best || blob.size < best.blob.size) best = { blob, width: c.width, height: c.height };
      if (blob.size <= target) return { blob, width: c.width, height: c.height };
    }
  }
  if (!best || best.blob.size > max) throw new Error("Cette image reste trop lourde après compression.");
  return best;
}

function edgeColor(source: HTMLCanvasElement): string {
  const c = canvas(12, 16);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, 12, 16);
  const d = ctx.getImageData(0, 0, 2, 16).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k]! += d[i + k]!;
  return "#" + sum.map((v) => Math.round(v / (d.length / 4)).toString(16).padStart(2, "0")).join("");
}

export async function processCover(source: Blob, aspect: number, crop: Crop = DEFAULT_CROP) {
  const img = await loadImage(source);
  const width = Math.min(900, Math.max(480, img.naturalWidth));
  const big = canvas(width, width / aspect);
  drawCrop(big.getContext("2d")!, img, big.width, big.height, crop);
  const small = canvas(240, 240 / aspect);
  const g = small.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(big, 0, 0, small.width, small.height);
  const full = await compress(big, LIMITS.coverTarget, LIMITS.coverMax);
  const thumb = await compress(small, 28 * 1024, LIMITS.thumbMax);
  // Même type pour les deux, quel que soit le navigateur.
  return {
    cover: { mime: full.blob.type, width: full.width, height: full.height, full: await full.blob.arrayBuffer(), thumb: await thumb.blob.arrayBuffer() },
    color: edgeColor(big),
  };
}
