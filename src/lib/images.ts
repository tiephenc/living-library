/** Recadrage et compression des couvertures dans le navigateur. */
import type { CropParams } from "./types";

export const DEFAULT_CROP: CropParams = { x: 0, y: 0, zoom: 1, rotation: 0 };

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

/** x et y sont exprimés en fraction de la largeur/hauteur de sortie. */
export function drawCrop(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number, c: CropParams) {
  const turned = c.rotation % 180 !== 0;
  const iw = turned ? img.naturalHeight : img.naturalWidth;
  const ih = turned ? img.naturalWidth : img.naturalHeight;
  const scale = Math.max(W / iw, H / ih) * c.zoom;
  ctx.save();
  ctx.fillStyle = "#1a211d";
  ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2 + c.x * W, H / 2 + c.y * H);
  ctx.rotate((c.rotation * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

const toBuffer = (c: HTMLCanvasElement, quality: number) =>
  new Promise<ArrayBuffer>((resolve, reject) =>
    c.toBlob((b) => (b ? b.arrayBuffer().then(resolve, reject) : reject(new Error("Compression impossible"))), "image/jpeg", quality),
  );

function dominantColor(source: HTMLCanvasElement): string {
  const c = canvas(12, 16);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, 12, 16);
  const d = ctx.getImageData(0, 0, 2, 16).data; // bord gauche, le plus proche de la tranche
  const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
  return "#" + sum.map((v) => Math.round(v / (d.length / 4)).toString(16).padStart(2, "0")).join("");
}

export async function processCover(source: Blob, aspect: number, crop: CropParams = DEFAULT_CROP) {
  const img = await loadImage(source);
  const full = canvas(600, 600 / aspect);
  drawCrop(full.getContext("2d")!, img, full.width, full.height, crop);
  const thumb = canvas(220, 220 / aspect);
  thumb.getContext("2d")!.drawImage(full, 0, 0, thumb.width, thumb.height);
  const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  const orig = canvas(img.naturalWidth * k, img.naturalHeight * k);
  orig.getContext("2d")!.drawImage(img, 0, 0, orig.width, orig.height);
  return {
    data: { mime: "image/jpeg", full: await toBuffer(full, 0.84), thumb: await toBuffer(thumb, 0.8), original: await toBuffer(orig, 0.86), crop },
    color: dominantColor(full),
  };
}
