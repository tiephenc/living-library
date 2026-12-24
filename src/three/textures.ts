/** Textures dessinées dans le navigateur : aucune image à télécharger, hors-ligne natif. */
import * as THREE from "three";
import type { Placement } from "@/lib/domain/rooms";
import type { Book } from "@/lib/types";
import { isLight } from "@/lib/domain/dimensions";

export const SERIF = '"Fraunces Variable", Georgia, serif';
export const SANS = '"Instrument Sans Variable", system-ui, sans-serif';

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

export function toTexture(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

// Générateur déterministe : la maison a le même visage d'une visite à l'autre.
export function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function woodCanvas(base: string, planks = 8, seed = 7) {
  const [c, g] = canvas(512, 512);
  const r = seeded(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  const w = 512 / planks;
  for (let i = 0; i < planks; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? "255,220,170" : "0,0,0"},${r() * 0.12})`;
    g.fillRect(i * w, 0, w, 512);
    for (let k = 0; k < 22; k++) {
      g.strokeStyle = `rgba(30,14,4,${0.08 + r() * 0.16})`;
      g.lineWidth = 0.5 + r() * 1.6;
      const x = i * w + r() * w;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + r() * 12 - 6, 170, x + r() * 12 - 6, 340, x, 512);
      g.stroke();
    }
    g.fillStyle = "rgba(10,4,0,0.55)";
    g.fillRect(i * w, 0, 2, 512);
    g.fillRect(i * w, r() * 512, w, 2);
  }
  return c;
}

export function concreteCanvas() {
  const [c, g] = canvas(512, 512);
  const r = seeded(19);
  g.fillStyle = "#8d877b";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? "255,250,235" : "20,18,12"},${r() * 0.07})`;
    g.beginPath();
    g.arc(r() * 512, r() * 512, r() * r() * 16, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "rgba(0,0,0,0.14)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 256);
  g.strokeRect(0, 256, 512, 256);
  return c;
}

export type LeafKind = "monstera" | "palm" | "fern";

export function leafCanvas(kind: LeafKind) {
  const [c, g] = canvas(256, 256);
  g.translate(128, 250);
  const blade = (len: number, width: number, angle: number, color: string, x = 0, y = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-width, -len * 0.55, 0, -len);
    g.quadraticCurveTo(width, -len * 0.55, 0, 0);
    g.fill();
    g.strokeStyle = "rgba(200,230,150,0.35)";
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -len * 0.92);
    g.stroke();
    g.restore();
  };
  if (kind === "palm") {
    for (let i = -7; i <= 7; i++) blade(235 - Math.abs(i) * 12, 15, i * 0.2, i % 2 ? "#3d6b35" : "#55803b");
  } else if (kind === "fern") {
    for (let i = 0; i < 16; i++) {
      const y = -14 - i * 14;
      const len = 105 * (1 - i / 19);
      blade(len, 13, -1.15, i % 2 ? "#4c7a3a" : "#5f8f45", 0, y);
      blade(len, 13, 1.15, i % 2 ? "#5f8f45" : "#46703a", 0, y);
    }
    g.fillStyle = "#39552a";
    g.fillRect(-2, -230, 4, 230);
  } else {
    g.fillStyle = "#2f5a32";
    g.beginPath();
    g.moveTo(0, -40);
    g.bezierCurveTo(-150, -50, -135, -225, 0, -240);
    g.bezierCurveTo(135, -225, 150, -50, 0, -40);
    g.fill();
    g.fillRect(-3, -60, 6, 60);
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 4; i++) for (const side of [-1, 1]) blade(70, 8, side * (1.75 - i * 0.22), "#000", side * 108, -75 - i * 38 + 18);
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.ellipse((i % 2 ? 1 : -1) * 28, -85 - i * 22, 9, 5, i % 2 ? -0.6 : 0.6, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = "source-over";
    g.strokeStyle = "rgba(180,215,130,0.45)";
    g.lineWidth = 2.5;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(0, -60 - i * 34);
      g.quadraticCurveTo(-40, -80 - i * 34, -78, -110 - i * 28);
      g.moveTo(0, -60 - i * 34);
      g.quadraticCurveTo(40, -80 - i * 34, 78, -110 - i * 28);
      g.stroke();
    }
  }
  return c;
}

export function gradientCanvas(stops: [number, string][]) {
  const [c, g] = canvas(8, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, 8, 128);
  return c;
}

export function labelCanvas(text: string) {
  const [c, g] = canvas(512, 72);
  g.fillStyle = "#c39a5c";
  g.fillRect(0, 0, 512, 72);
  g.fillStyle = "#23180a";
  g.font = `italic 34px ${SERIF}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let t = text;
  while (t.length > 3 && g.measureText(t).width > 480) t = t.slice(0, -2) + "…";
  g.fillText(t, 256, 39);
  return c;
}

export const ATLAS = { size: 2048, cols: 40, rows: 5 };
export const PER_ATLAS = ATLAS.cols * ATLAS.rows;
const CELL_W = Math.floor(ATLAS.size / ATLAS.cols);
const CELL_H = Math.floor(ATLAS.size / ATLAS.rows);

function fit(g: CanvasRenderingContext2D, text: string, max: number) {
  let t = text;
  while (t.length > 2 && g.measureText(t).width > max) t = t.slice(0, -2) + "…";
  return t;
}

/** Une tranche dessinée en millimètres, pour que le texte ne soit pas déformé. */
export function drawSpine(g: CanvasRenderingContext2D, book: Book, x: number, y: number, w: number, h: number, tmm: number, hmm: number) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = book.spineColor;
  g.fillRect(x, y, w, h);
  const shade = g.createLinearGradient(x, 0, x + w, 0);
  shade.addColorStop(0, "rgba(0,0,0,0.4)");
  shade.addColorStop(0.25, "rgba(255,255,255,0.1)");
  shade.addColorStop(0.7, "rgba(255,255,255,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = shade;
  g.fillRect(x, y, w, h);
  const ink = isLight(book.spineColor) ? "#2a2014" : "#f1e3c2";
  g.fillStyle = ink;
  if (book.finish === "leather") for (const at of [0.05, 0.09, 0.86, 0.9]) g.fillRect(x, y + h * at, w, 4);
  else if (book.finish === "cloth") for (const at of [0.06, 0.92]) g.fillRect(x + w * 0.1, y + h * at, w * 0.8, 2);
  if (tmm >= 8) {
    g.translate(x + w / 2, y + h / 2);
    g.scale(w / tmm, h / hmm);
    g.rotate(Math.PI / 2);
    g.textAlign = "left";
    g.textBaseline = "middle";
    const size = Math.min(tmm * 0.55, 10.5);
    const author = (book.authors[0] ?? "").split(" ").pop() ?? "";
    g.font = `600 ${size}px ${SERIF}`;
    g.fillText(fit(g, book.title, hmm * (author ? 0.57 : 0.76)), -hmm * 0.39, 0);
    if (author) {
      g.font = `${Math.min(size * 0.7, 6.5)}px ${SANS}`;
      g.globalAlpha = 0.8;
      g.textAlign = "right";
      g.fillText(fit(g, author.toUpperCase(), hmm * 0.22), hmm * 0.4, 0);
    }
  }
  g.restore();
}

/** Atlas + géométrie fusionnée : jusqu'à 200 tranches lisibles en un seul appel de dessin. */
export function spineSheet(items: { p: Placement; matrix: THREE.Matrix4 }[]) {
  const [c, g] = canvas(ATLAS.size, ATLAS.size);
  const pos: number[] = [], uv: number[] = [], normal: number[] = [], index: number[] = [];
  items.forEach(({ p, matrix }, i) => {
    const col = i % ATLAS.cols, row = Math.floor(i / ATLAS.cols);
    drawSpine(g, p.book, col * CELL_W, row * CELL_H, CELL_W, CELL_H, p.thickness * 1000, (p.orientation === "flat" ? p.w : p.h) * 1000);
    const u0 = (col * CELL_W + 0.5) / ATLAS.size, u1 = ((col + 1) * CELL_W - 0.5) / ATLAS.size;
    const v1 = 1 - (row * CELL_H + 0.5) / ATLAS.size, v0 = 1 - ((row + 1) * CELL_H - 0.5) / ATLAS.size;
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    // Livre couché : la tranche pivote d'un quart de tour.
    const uvs = p.orientation === "flat" ? [[u0, v1], [u0, v0], [u1, v0], [u1, v1]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    const n = new THREE.Vector3(0, 0, 1).transformDirection(matrix);
    const base = pos.length / 3;
    corners.forEach(([x, y], k) => {
      const v = new THREE.Vector3(x * p.w, y * p.h, p.d / 2 + 0.0008).applyMatrix4(matrix);
      pos.push(v.x, v.y, v.z);
      uv.push(...uvs[k]);
      normal.push(n.x, n.y, n.z);
    });
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return { geometry, texture: toTexture(c) };
}

/** Couverture composée pour les livres sans image. */
export function fallbackCover(book: Book) {
  const [c, g] = canvas(300, 450);
  const ink = isLight(book.spineColor) ? "#241d14" : "#f4efe3";
  g.fillStyle = book.spineColor;
  g.fillRect(0, 0, 300, 450);
  g.strokeStyle = ink;
  g.globalAlpha = 0.45;
  g.strokeRect(18, 18, 264, 414);
  g.globalAlpha = 1;
  g.fillStyle = ink;
  g.textAlign = "center";
  g.font = `34px ${SERIF}`;
  const lines: string[] = [];
  for (const word of book.title.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last && g.measureText(`${last} ${word}`).width < 230) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  lines.slice(0, 5).forEach((l, i) => g.fillText(fit(g, l, 240), 150, 150 + i * 44));
  g.font = `18px ${SANS}`;
  g.fillText(fit(g, (book.authors[0] ?? "").toUpperCase(), 240), 150, 390);
  return c;
}
