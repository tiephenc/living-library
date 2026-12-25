import { useMemo } from "react";
import type { Filters, ReadingStatus } from "../domain/types";
import { unique } from "../domain/filters";
import { languageName, STATUS_LABELS } from "../domain/text";
import { Chip, Field } from "../ui/kit";
import { useApp } from "../ui/store";

/** Filtres combinables, partagés par la bibliothèque, la recherche et les listes dynamiques. */
export function FilterPanel({ value: f, onChange, scope = "all" }: { value: Filters; onChange: (f: Filters) => void; scope?: "all" | "library" | "wishes" }) {
  const { lib } = useApp();
  const o = useMemo(() => ({
    authors: unique(lib.books.flatMap((b) => b.authors)), genres: unique(lib.books.flatMap((b) => b.genres)), tags: unique(lib.books.flatMap((b) => b.tags)),
    languages: unique(lib.books.map((b) => b.language)),
    years: [...new Set(lib.readingSessions.map((s) => (s.state === "finished" ? s.endDate?.slice(0, 4) : undefined)).filter((y): y is string => !!y))].sort().reverse(),
  }), [lib]);
  const set = (patch: Partial<Filters>) => onChange(Object.fromEntries(Object.entries({ ...f, ...patch }).filter(([, v]) => v !== undefined && v !== "" && v !== false && !Number.isNaN(v))) as Filters);
  const num = (k: keyof Filters, label: string, ph: string) => <Field label={label}><input className="input" type="number" inputMode="numeric" min={0} placeholder={ph} value={(f[k] as number | undefined) ?? ""} onChange={(e) => set({ [k]: e.target.value ? Number(e.target.value) : undefined })} /></Field>;
  const choice = (k: keyof Filters, label: string, values: string[], name: (v: string) => string = (v) => v) => (
    <Field label={label}><select className="input" value={String(f[k] ?? "")} onChange={(e) => set({ [k]: k === "readYear" ? Number(e.target.value) || undefined : e.target.value || undefined })}>
      <option value="">Tous</option>{values.map((v) => <option key={v} value={v}>{name(v)}</option>)}</select></Field>
  );
  const ratings = ["0.5", "1", "1.5", "2", "2.5", "3", "3.5", "4", "4.5", "5"];
  const rate = (k: "minRating" | "maxRating", label: string) => (
    <Field label={label}><select className="input" value={f[k] ?? ""} onChange={(e) => set({ [k]: Number(e.target.value) || undefined })}><option value="">Indifférente</option>{ratings.map((r) => <option key={r} value={r}>{r.replace(".", ",")}</option>)}</select></Field>
  );
  return (
    <div className="filters">
      <div className="chips">
        {scope !== "wishes" && (Object.keys(STATUS_LABELS) as ReadingStatus[]).map((s) => <Chip key={s} on={f.status === s} onClick={() => set({ status: f.status === s ? undefined : s })}>{STATUS_LABELS[s]}</Chip>)}
        <Chip on={f.favorite} onClick={() => set({ favorite: !f.favorite })}>Favoris</Chip>
        {scope !== "wishes" && <Chip on={f.owned === "owned"} onClick={() => set({ owned: f.owned === "owned" ? undefined : "owned" })}>Possédés</Chip>}
        {scope === "all" && <Chip on={f.owned === "wish"} onClick={() => set({ owned: f.owned === "wish" ? undefined : "wish" })}>Envies</Chip>}
      </div>
      <div className="form-grid">
        {choice("author", "Auteur", o.authors)}{choice("genre", "Genre", o.genres)}{choice("language", "Langue", o.languages, languageName)}
        {choice("tag", "Tag", o.tags)}
        <Field label="Collection"><select className="input" value={f.collection ?? ""} onChange={(e) => set({ collection: e.target.value || undefined })}><option value="">Toutes</option>{lib.collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        {choice("readYear", "Lu en", o.years)}
        {rate("minRating", "Note minimale")}{rate("maxRating", "Note maximale")}
        {num("minPages", "Pages, au moins", "0")}{num("maxPages", "Pages, au plus", "1000")}
        {num("publishedFrom", "Paru depuis", "1900")}{num("publishedTo", "Paru jusqu’à", "2026")}
      </div>
    </div>
  );
}
