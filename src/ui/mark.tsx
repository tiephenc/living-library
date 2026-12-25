/**
 * Emblème de la famille : un livre dont la page de droite est une pellicule, devant un disque qui se lève, une feuille au centre.
 * Livres, films, musique : le même dessin partout, seul le fond change d'une application à l'autre.
 * Les icônes installées viennent des `favicon.svg`, écrits par `scripts/icons.mjs` à partir de `EMBLEM`.
 */
import { useId } from "react";
import { EMBLEM as E } from "./emblem.mjs";

const Holes = ({ at, turn }: { at: readonly (readonly [number, number])[]; turn: number }) => <>{at.map(([x, y]) => <rect key={y} x={x - 1.300} y={y - 1.300} width="2.600" height="2.600" rx=".7" transform={`rotate(${turn} ${x} ${y})`} />)}</>;

export function Mark({ size = 34 }: { size?: number }) {
  const id = useId();
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="mark">
      <mask id={`${id}d`} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
        <circle cx={E.disc.x} cy={E.disc.y} r={E.disc.r} fill="#fff" />
        <path d={E.grooves} fill="none" stroke="#000" strokeWidth="1" strokeLinecap="round" /><circle cx={E.disc.x} cy={E.disc.y} r={E.disc.label} fill="#000" />
        <path d={E.left + E.right} fill="#000" stroke="#000" strokeWidth="3.200" strokeLinejoin="round" />
      </mask>
      <mask id={`${id}p`} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
        <rect width="48" height="48" fill="#fff" /><path d={E.lines} fill="none" stroke="#000" strokeWidth="1.300" strokeLinecap="round" />
        <Holes at={E.outer} turn={3} /><Holes at={E.inner} turn={22} />
      </mask>
      <rect width="48" height="48" fill="var(--mark-disc, #d9a05b)" mask={`url(#${id}d)`} />
      <path d={E.leaf} fill="currentColor" />
      <path d={E.left + E.right} fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" mask={`url(#${id}p)`} />
    </svg>
  );
}
