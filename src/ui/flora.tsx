/** Planches botaniques dessinées par le code : palmes, monsteras, fougères, bananiers, figuiers. */
import { memo, type CSSProperties } from "react";

const f = (n: number) => Math.round(n * 10) / 10;
type P = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const at = ([x, y]: P, a: number, r: number): P => [x + Math.cos(rad(a)) * r, y + Math.sin(rad(a)) * r];
const pt = (p: P) => `${f(p[0])} ${f(p[1])}`;

/** Feuille en amande, attachée en `o`. */
function lens(o: P, angle: number, len: number, width: number, bend = 0): string {
  const tip = at(o, angle + bend, len);
  const c1 = at(at(o, angle, len * 0.42), angle - 90, width), c2 = at(at(o, angle, len * 0.42), angle + 90, width);
  return `M${pt(o)}Q${pt(c1)} ${pt(tip)}Q${pt(c2)} ${pt(o)}Z`;
}
/** Tige courbe : du pied (0,0) vers le haut, longueur 200. */
const stem = (t: number, curve: number): P => [curve * t * t, -200 * t];
const stemAngle = (t: number, curve: number) => (Math.atan2(-200, 2 * curve * t) * 180) / Math.PI;
const stemPath = (curve: number) => `M0 0Q0 -100 ${curve} -200`;

interface Shape { fill: string; line: string }

function pinnate(n: number, curve: number, len: (t: number) => number, width: number, open: number, from = 0.08): Shape {
  let fill = "";
  for (let i = 0; i <= n; i++) {
    const t = from + ((1 - from) * i) / n;
    const o = stem(t, curve), a = stemAngle(t, curve), l = len(t), spread = open * (1 - t * 0.45);
    if (i === n) { fill += lens(o, a, l * 1.1, width * 0.8); continue; }
    fill += lens(o, a - spread, l, width, 8) + lens(o, a + spread, l, width, -8);
  }
  return { fill, line: stemPath(curve) };
}

function monstera(): Shape {
  // Contour en cœur, entaillé entre les nervures.
  const lobes = 6;
  const side = (s: 1 | -1) => {
    const pts: string[] = [];
    for (let i = 0; i < lobes; i++) {
      const t = i / (lobes - 1);
      const y = 18 - t * 176;
      const reach = [58, 88, 94, 82, 58, 26][i]!;
      const lift = [-22, -4, 16, 26, 30, 26][i]!;
      const tip: P = [s * reach, y - lift];
      const half = 13;
      const notch: P = [s * reach * (i > 3 ? 0.42 : 0.34), y - lift * 0.3 - 19];
      pts.push(`Q${pt([s * reach * 0.86, y + half - lift * 0.4 + 6])} ${pt(tip)}`);
      if (i < lobes - 1) pts.push(`Q${pt([s * reach * 0.94, y - lift - 15])} ${pt([s * reach * 0.7, y - lift * 0.75 - 13])}`, `Q${pt([s * reach * 0.45, y - lift * 0.45 - 10])} ${pt(notch)}`, `Q${pt([s * reach * 0.44, y - lift * 0.5 - 24])} ${pt([s * reach * 0.66, y - lift * 0.72 - 25])}`);
    }
    return pts.join("");
  };
  const nerves = [0, 1, 2, 3, 4].flatMap((i) => [1, -1].map((s) => {
    const t = i / 5, y = 6 - t * 176, reach = [48, 74, 78, 66, 44][i]!, lift = [-14, 4, 20, 28, 30][i]!;
    return `M0 ${f(y)}Q${f(s * reach * 0.5)} ${f(y - lift * 0.3)} ${f(s * reach)} ${f(y - lift)}`;
  })).join("");
  return { fill: `M0 0${side(1)}Q8 -186 0 -200Z M0 0${side(-1)}Q-8 -186 0 -200Z`, line: `M0 40L0 -192${nerves}` };
}

function banana(curve: number): Shape {
  const n = 16;
  const w = (t: number) => 40 * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)) ** 0.7;
  const edge = (s: number) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, o = stem(t, curve), a = stemAngle(t, curve);
    const p = at(o, a + s * 90, i === n ? 0 : w(t));
    // Déchirures du vent, toutes les quelques nervures.
    return (i === 5 && s > 0) || (i === 9 && s < 0) || (i === 12 && s > 0) ? `L${pt(at(o, a + s * 90, w(t) * 0.35))}L${pt(at(p, a, 5))}` : `L${pt(p)}`;
  });
  const veins = Array.from({ length: n - 2 }, (_, i) => {
    const t = (i + 1) / n, o = stem(t, curve), a = stemAngle(t, curve);
    return [1, -1].map((s) => `M${pt(o)}L${pt(at(at(o, a + s * 90, w(t) * 0.84), a, 9))}`).join("");
  }).join("");
  return { fill: `M0 0${edge(1).join("")}Z M0 0${edge(-1).join("")}Z`, line: stemPath(curve) + veins };
}

function branch(curve: number): Shape {
  let fill = "", line = stemPath(curve);
  for (let i = 0; i < 9; i++) {
    const t = 0.12 + i * 0.098, o = stem(t, curve), s = i % 2 ? 1 : -1, a = stemAngle(t, curve) + s * 52, l = 62 - i * 3;
    fill += lens(o, a, l, 17 - i * 0.7, s * -8);
    line += `M${pt(o)}L${pt(at(o, a - s * 4, l * 0.78))}`;
  }
  return { fill: fill + lens(stem(1, curve), stemAngle(1, curve), 38, 10), line };
}

export const PLANTS = {
  palm: pinnate(17, 60, (t) => 88 * Math.sin(Math.PI * (0.22 + t * 0.68)) + 12, 5.5, 58),
  monstera: monstera(),
  fern: pinnate(26, 42, (t) => 58 * (1 - t) ** 0.8 + 5, 5, 74, 0.04),
  banana: banana(46),
  fig: branch(30),
  bamboo: pinnate(6, 34, (t) => 74 - t * 22, 7, 38, 0.3),
} satisfies Record<string, Shape>;
export type PlantName = keyof typeof PLANTS;
export const PLANT_NAMES = Object.keys(PLANTS) as PlantName[];
export const plantAt = (i: number) => PLANT_NAMES[((i % PLANT_NAMES.length) + PLANT_NAMES.length) % PLANT_NAMES.length]!;

/** Une plante placée dans un SVG existant. */
export const Plant = memo(function Plant({ name, x = 0, y = 0, rotate = 0, scale = 1, flip, fill = "currentColor", line = "var(--vein, rgba(255,255,255,.28))", className, style }: {
  name: PlantName; x?: number; y?: number; rotate?: number; scale?: number; flip?: boolean; fill?: string; line?: string; className?: string; style?: CSSProperties;
}) {
  const s = PLANTS[name];
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${flip ? -scale : scale} ${scale})`}>
      <g className={className} style={style}>
        <path d={s.fill} fill={fill} />
        <path d={s.line} fill="none" stroke={line} strokeWidth={1.1} strokeLinecap="round" />
      </g>
    </g>
  );
});

/** Gravure isolée, pour les états vides et les séparations. */
export function Specimen({ name, size = 120, className }: { name: PlantName; size?: number; className?: string }) {
  return (
    <svg className={`specimen ${className ?? ""}`} viewBox="-110 -245 220 300" width={size} height={size * 1.36} aria-hidden="true">
      <Plant name={name} fill="var(--leaf)" line="var(--vein-paper)" />
    </svg>
  );
}

/** Marque : une feuille née d'un livre ouvert. */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M24 41C19 37 12 36 5 37V17c7-1 14 0 19 4 5-4 12-5 19-4v20c-7-1-14 0-19 4Z" />
      <path d="M24 41V14" />
      <path d="M24 21C16 17 16 8 24 3c8 5 8 14 0 18Z" fill="currentColor" stroke="none" />
      <path d="M11 24c3 0 6 .6 8 1.8M11 30c3 0 6 .6 8 1.8M37 24c-3 0-6 .6-8 1.8M37 30c-3 0-6 .6-8 1.8" strokeWidth="1.3" />
    </svg>
  );
}
