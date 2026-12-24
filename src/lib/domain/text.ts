export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export const splitList = (s: string) => s.split(/[,;]/).map((x) => x.trim()).filter(Boolean);

export const LANGUAGES: Record<string, string> = {
  fr: "Français", en: "Anglais", es: "Espagnol", it: "Italien", de: "Allemand",
  ja: "Japonais", pt: "Portugais", ru: "Russe", zh: "Chinois", ar: "Arabe", nl: "Néerlandais", la: "Latin",
};
export const languageName = (code?: string) => (code ? LANGUAGES[code] ?? code.toUpperCase() : "");

export const STATUS_LABELS = {
  "to-read": "À lire", reading: "En cours", read: "Lu", paused: "En pause", abandoned: "Abandonné",
} as const;

export const FORMAT_LABELS = {
  poche: "Poche", broche: "Broché", grand: "Grand format", relie: "Relié", manga: "Manga", beau: "Beau livre",
} as const;

export function formatDate(d?: string | number): string {
  if (!d) return "";
  const date = typeof d === "number" ? new Date(d) : new Date(d.length === 10 ? `${d}T12:00:00` : d);
  if (Number.isNaN(date.getTime())) return String(d);
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const authorsLabel = (a: string[]) => (a.length ? a.join(", ") : "Auteur inconnu");

/** Nom de famille approximatif pour le classement alphabétique */
export function authorSortKey(authors: string[]): string {
  const a = authors[0];
  if (!a) return "zzz";
  if (a.includes(",")) return normalize(a);
  const parts = a.trim().split(/\s+/);
  return normalize(`${parts[parts.length - 1]} ${parts.slice(0, -1).join(" ")}`);
}

export const titleSortKey = (t: string) => normalize(t).replace(/^(le |la |les |l'|l’|un |une |the |a )/, "");
