/** Tracés de l'emblème, sur une grille de 48. Partagés par le composant `Mark` et par `scripts/icons.mjs`. */
export const EMBLEM = {
  disc: { x: 24, y: 16, r: 13.5, label: 4.8 },
  grooves: "M13.5 16a10.5 10.5 0 0 1 21 0M16.7 14.3a7.500 7.500 0 0 1 5-5.400M31.300 14.300a7.500 7.500 0 0 0-5-5.400",
  leaf: "M24 19.800C20.900 18 20.900 14.300 24 12.200c3.100 2.100 3.100 5.800 0 7.600Z",
  left: "M23 43C18.5 39.5 11.5 38.5 4 39.5V21.5C11.5 20.5 18.5 21.8 23 25.5Z",
  right: "M25 43C29.5 39.5 36.5 38.5 44 39.5V21.5C36.5 20.5 29.5 21.8 25 25.5Z",
  lines: "M8.500 26c4-.3 7.500.4 10.500 2M8.500 30.500c4-.3 7.500.4 10.500 2M8.500 35c4-.3 7.500.4 10.500 2",
  outer: [[40.5, 25], [40.5, 30], [40.5, 35]],
  inner: [[28.3, 28.6], [28.3, 33.3], [28.3, 38]],
};

/** Icône complète. `ground` : fond, `page` : livre, `disc` : disque, `leaf` : feuille. */
export function iconSvg({ ground, page, disc, leaf }) {
  const e = EMBLEM, holes = (at, turn) => at.map(([x, y]) => `<rect x="${(x - 1.3).toFixed(1)}" y="${(y - 1.3).toFixed(1)}" width="2.6" height="2.6" rx=".7" transform="rotate(${turn} ${x} ${y})"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${ground}"/><g transform="translate(64 64) scale(8)">`
    + `<circle cx="${e.disc.x}" cy="${e.disc.y}" r="${e.disc.r}" fill="${disc}"/><path d="${e.grooves}" fill="none" stroke="${ground}" stroke-linecap="round"/><circle cx="${e.disc.x}" cy="${e.disc.y}" r="${e.disc.label}" fill="${ground}"/><path d="${e.leaf}" fill="${leaf}"/>`
    + `<path d="${e.left}${e.right}" fill="${ground}" stroke="${ground}" stroke-width="3.2" stroke-linejoin="round"/><path d="${e.left}${e.right}" fill="${page}" stroke="${page}" stroke-linejoin="round"/>`
    + `<path d="${e.lines}" fill="none" stroke="${ground}" stroke-width="1.3" stroke-linecap="round"/><g fill="${ground}">${holes(e.outer, 3)}${holes(e.inner, 22)}</g></g></svg>\n`;
}
