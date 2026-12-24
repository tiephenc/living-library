"use client";

import type { Filters, SortKey } from "@/lib/types";
import { unique } from "@/lib/domain/filters";
import { languageName, STATUS_LABELS } from "@/lib/domain/text";
import { useApp } from "../context";

export const SORT_LABELS: Record<SortKey, string> = {
  added: "Date d’ajout", title: "Titre", author: "Auteur", rating: "Note", pages: "Nombre de pages",
  genre: "Genre", readDate: "Date de lecture", published: "Publication", color: "Couleur", manual: "Ordre manuel",
};

export default function FilterFields({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const { books, readings } = useApp();
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const select = (label: string, value: string | number | undefined, options: [string, string][], onSelect: (v: string) => void) => (
    <label className="field">
      {label}
      <select className="input" value={value ?? ""} onChange={(e) => onSelect(e.target.value)}>
        <option value="">Indifférent</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  const same = (xs: string[]) => xs.map((x) => [x, x] as [string, string]);
  const years = (xs: (string | number)[]) => same(unique(xs.map(String)).reverse());
  const ratings = [5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5].map((n) => [String(n), `${n.toLocaleString("fr-FR")} ★`] as [string, string]);

  return (
    <div className="grid grid-cols-2 gap-3">
      {select("Auteur", filters.author, same(unique(books.flatMap((b) => b.authors))), (v) => set({ author: v || undefined }))}
      {select("Genre", filters.genre, same(unique(books.flatMap((b) => b.genres))), (v) => set({ genre: v || undefined }))}
      {select("Langue", filters.language, unique(books.map((b) => b.language)).map((c) => [c, languageName(c)]), (v) => set({ language: v || undefined }))}
      {select("Statut", filters.status, Object.entries(STATUS_LABELS), (v) => set({ status: (v || undefined) as Filters["status"] }))}
      {select("Note minimale", filters.minRating, ratings, (v) => set({ minRating: v ? Number(v) : undefined }))}
      {select("Note maximale", filters.maxRating, ratings, (v) => set({ maxRating: v ? Number(v) : undefined }))}
      {select("Ajouté en", filters.addedYear, years(books.map((b) => new Date(b.createdAt).getFullYear())), (v) => set({ addedYear: v ? Number(v) : undefined }))}
      {select("Lu en", filters.readYear, years(readings.filter((r) => r.state === "finished" && r.endDate).map((r) => r.endDate!.slice(0, 4))), (v) => set({ readYear: v ? Number(v) : undefined }))}
      {select("Tag", filters.tag, same(unique(books.flatMap((b) => b.tags))), (v) => set({ tag: v || undefined }))}
      {select("Possession", filters.owned, [["owned", "Dans mes étagères"], ["wish", "À acheter"]], (v) => set({ owned: (v || undefined) as Filters["owned"] }))}
      <label className="col-span-2 flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-[#e0ad66]" checked={!!filters.favorite} onChange={(e) => set({ favorite: e.target.checked || undefined })} />
        Favoris uniquement
      </label>
    </div>
  );
}
