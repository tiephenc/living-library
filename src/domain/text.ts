export const normalize = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/gi, "oe").replace(/æ/gi, "ae").replace(/[’‘]/g, "'").toLowerCase().trim();

export const splitList = (s: string) => [...new Set(s.split(/[,;]/).map((x) => x.trim()).filter(Boolean))];

export const LANGUAGES: Record<string, string> = {
  fr: "Français", en: "Anglais", es: "Espagnol", it: "Italien", de: "Allemand", ja: "Japonais", pt: "Portugais",
  ru: "Russe", zh: "Chinois", ko: "Coréen", ar: "Arabe", nl: "Néerlandais", la: "Latin", el: "Grec", vi: "Vietnamien",
  pl: "Polonais", sv: "Suédois", tr: "Turc", br: "Breton",
};
export const languageName = (code?: string | null) => (code ? LANGUAGES[code] ?? code.toUpperCase() : "");

export const STATUS_LABELS = {
  "to-read": "À lire", reading: "En cours", read: "Lu", paused: "En pause", abandoned: "Abandonné",
} as const;
export const SESSION_LABELS = {
  reading: "En cours", finished: "Terminée", paused: "En pause", abandoned: "Abandonnée",
} as const;
export const FORMAT_LABELS = {
  poche: "Poche", broche: "Broché", grand: "Grand format", relie: "Relié", manga: "Manga", beau: "Beau livre",
} as const;
export const ORIENTATION_LABELS = { spine: "Sur la tranche", face: "De face", flat: "Couché" } as const;
export const NOTE_LABELS = {
  note: "Note libre", reflection: "Réflexion", annotation: "Annotation", observation: "Observation", idea: "Idée", reference: "Référence",
} as const;
export const SORT_LABELS = {
  added: "Date d’ajout", title: "Titre", author: "Auteur", rating: "Note", pages: "Nombre de pages", genre: "Genre",
  language: "Langue", readDate: "Date de lecture", published: "Parution", color: "Couleur de tranche",
} as const;

export function formatDate(d?: string | number | null, style: "short" | "long" = "short"): string {
  if (!d) return "";
  if (typeof d === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const date = typeof d === "number" ? new Date(d) : new Date(`${d}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(d);
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: style === "long" ? "long" : "short", year: "numeric" });
}

export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const authorsLabel = (a: string[]) => (a.length ? a.join(", ") : "Auteur inconnu");
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
export const formatRating = (r: number | null) => (r === null ? "—" : String(Math.round(r * 10) / 10).replace(".", ","));
export const yearOf = (s?: string | null) => { const m = s?.match(/\d{4}/); return m ? Number(m[0]) : null; };

/** Nom de famille approximatif, pour le classement alphabétique. */
export function authorSortKey(authors: string[]): string {
  const a = authors[0];
  if (!a) return "zzz";
  if (a.includes(",")) return normalize(a);
  const parts = a.trim().split(/\s+/);
  return normalize(`${parts.at(-1)} ${parts.slice(0, -1).join(" ")}`);
}
export const titleSortKey = (t: string) => normalize(t).replace(/^(les |le |la |l'|une |un |the |an |a )/, "");

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} Ko`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} Mo`;
  return `${(n / 1024 ** 3).toFixed(2).replace(".", ",")} Go`;
}

export const uid = (): string => crypto.randomUUID();

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
