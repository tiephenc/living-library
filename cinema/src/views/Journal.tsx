import { useMemo, useState } from "react";
import type { Title, Viewing } from "../../../src/domain/screen";
import { isoDate, plural } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Empty, IconButton, PageHead, Segmented, Stars, useProgressive } from "../../../src/ui/kit";
import { episodeLabel, monthCells, peopleLabel, seenMap, shiftMonth } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { ViewingCard } from "./TitleView";
import { TitlePicker } from "./TitlePicker";
import { ViewingForm } from "./ViewingForm";

const month = (d: string) => new Date(`${d.slice(0, 7)}-15T12:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
type Entry = { key: string; date: string; t: Title; v?: Viewing; episodes?: { s: number; e: number }[] };
const span = (xs: { s: number; e: number }[]) => (xs.length === 1 ? episodeLabel(xs[0]!) : `${plural(xs.length, "épisode")}, de ${episodeLabel(xs[0]!)} à ${episodeLabel(xs.at(-1)!)}`);

export default function Journal() {
  const { titles, viewings, byId } = useCinema();
  const [tab, setTab] = useState<"journal" | "calendrier" | "critiques">("journal");
  const [year, setYear] = useState("");
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState<{ title: Title; viewing?: Viewing } | null>(null);
  const entries = useMemo(() => {
    const out: Entry[] = viewings.map((v) => ({ key: v.id, date: v.date ?? "", t: byId.get(v.titleId)!, v }));
    const told = new Set(viewings.filter((v) => v.episode).map((v) => `${v.titleId}${v.season}:${v.episode}:${v.date}`));
    // Les épisodes d'une même série vus le même jour forment une seule ligne.
    for (const t of titles) if (t.kind === "series") {
      const days = new Map<string, { s: number; e: number }[]>();
      for (const [k, d] of seenMap(t.seen)) if (d && !told.has(`${t.id}${k}:${d}`)) { const [s, e] = k.split(":").map(Number) as [number, number]; days.set(d, [...(days.get(d) ?? []), { s, e }]); }
      for (const [date, eps] of days) out.push({ key: `${t.id}${date}`, date, t, episodes: eps.sort((a, b) => a.s - b.s || a.e - b.e) });
    }
    return out.sort((a, b) => (b.date || "0").localeCompare(a.date || "0") || (b.v?.createdAt ?? 0) - (a.v?.createdAt ?? 0));
  }, [titles, viewings, byId]);
  const years = [...new Set(entries.map((e) => e.date.slice(0, 4)).filter(Boolean))], visible = entries.filter((e) => !year || e.date.startsWith(year));
  const { shown, sentinel } = useProgressive(visible.length, 60, year);
  const groups = new Map<string, Entry[]>();
  for (const e of visible.slice(0, shown)) { const k = e.date ? month(e.date) : "Sans date"; groups.set(k, [...(groups.get(k) ?? []), e]); }
  const reviews = useMemo(() => viewings.filter((v) => v.review).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")), [viewings]);
  return (
    <>
      <PageHead title="Journal" note={plural(viewings.length, "visionnage")}><Button kind="primary" icon="plus" disabled={!titles.length} onClick={() => setPicking(true)}>Consigner</Button></PageHead>
      <div className="toolbar-row"><Segmented label="Vue" value={tab} onChange={setTab} options={[{ value: "journal", label: "Séances" }, { value: "calendrier", label: "Calendrier" }, { value: "critiques", label: "Critiques" }]} />
        {tab === "journal" && years.length > 1 && <select className="input input-auto" aria-label="Année" value={year} onChange={(e) => setYear(e.target.value)}><option value="">Toutes</option>{years.map((y) => <option key={y}>{y}</option>)}</select>}</div>
      {tab === "calendrier" ? <Calendar entries={entries} onEdit={setForm} /> : tab === "journal" ? (!entries.length ? <Empty plant="fern" title="Pas encore de séance"><p>Chaque film vu et chaque épisode daté prennent place ici.</p></Empty> : (
        <div className="diary">{[...groups].map(([name, list]) => (
          <section key={name}><h2>{name}</h2><ol>{list.map(({ key, date, t, v, episodes }) => (
            <Line key={key} entry={{ key, date, t, v, episodes }} onEdit={setForm} />
          ))}</ol></section>
        ))}{sentinel}</div>
      )) : reviews.length ? <div className="reviews">{reviews.map((v) => <ViewingCard key={v.id} viewing={v} title={byId.get(v.titleId)} onEdit={() => setForm({ title: byId.get(v.titleId)!, viewing: v })} />)}</div> : <Empty plant="fig" title="Pas encore de critique"><p>Écrivez-les en consignant un visionnage.</p></Empty>}
      {picking && <TitlePicker onClose={() => setPicking(false)} onPick={(t) => { setPicking(false); setForm({ title: t }); }} />}
      {form && <ViewingForm key={form.viewing?.id ?? form.title.id} {...form} onClose={() => setForm(null)} />}
    </>
  );
}

type Edit = (x: { title: Title; viewing: Viewing }) => void;
function Line({ entry: { date, t, v, episodes }, onEdit }: { entry: Entry; onEdit: Edit }) {
  return (
    <li><span className="diary-day">{date ? Number(date.slice(8)) : "·"}</span><a href={`#/titre/${t.id}`} tabIndex={-1} aria-hidden="true"><Poster of={t} /></a>
      {v ? <button type="button" onClick={() => onEdit({ title: t, viewing: v })}><strong>{t.title}</strong><span>{v.season ? (v.episode ? episodeLabel({ s: v.season, e: v.episode }) : `Saison ${v.season}`) : peopleLabel(t)}</span><small>{v.rewatch && <><Icon name="rotate" size={13} /> Revu</>}{v.place && ` ${v.place}`}</small>{v.review && <em>{v.spoiler ? "Critique avec révélations" : v.review}</em>}</button>
        : <a href={`#/titre/${t.id}`} className="diary-link"><strong>{t.title}</strong><span>{span(episodes!)}</span></a>}
      <Stars value={v?.rating ?? null} /></li>
  );
}

const WEEK = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
/** Un mois d'affiches : chaque jour montre sa dernière séance, le toucher ouvre la journée. */
function Calendar({ entries, onEdit }: { entries: Entry[]; onEdit: Edit }) {
  const today = isoDate(), [at, setAt] = useState(() => entries[0]?.date.slice(0, 7) || today.slice(0, 7)), [picked, setPicked] = useState<string | null>(null);
  const days = useMemo(() => { const m = new Map<string, Entry[]>(); for (const e of entries) if (e.date) m.set(e.date, [...(m.get(e.date) ?? []), e]); return m; }, [entries]);
  const move = (by: number) => { setAt(shiftMonth(at, by)); setPicked(null); }, cells = monthCells(at), count = cells.reduce((n, d) => n + (d ? days.get(d)?.length ?? 0 : 0), 0);
  return (
    <div className="calendar">
      <header><IconButton icon="back" label="Mois précédent" onClick={() => move(-1)} /><h2 aria-live="polite">{month(at)}<small>{plural(count, "séance")}</small></h2><IconButton icon="next" label="Mois suivant" disabled={at >= today.slice(0, 7)} onClick={() => move(1)} /></header>
      <div className="calendar-week" aria-hidden="true">{WEEK.map((d) => <span key={d}>{d.slice(0, 3)}</span>)}</div>
      <ol className="calendar-days" key={at}>{cells.map((d, i) => { const list = d ? days.get(d) ?? [] : []; return <li key={d ?? i} data-today={d === today || undefined}>{d && (list.length ? <button type="button" aria-pressed={picked === d} aria-label={`${Number(d.slice(8))}, ${plural(list.length, "séance")}`} onClick={() => setPicked(picked === d ? null : d)}><Poster of={list[0]!.t} /><b>{Number(d.slice(8))}</b>{list.length > 1 && <em>+{list.length - 1}</em>}</button> : <span>{Number(d.slice(8))}</span>)}</li>; })}</ol>
      {picked && <div className="diary"><ol>{(days.get(picked) ?? []).map((e) => <Line key={e.key} entry={e} onEdit={onEdit} />)}</ol></div>}
    </div>
  );
}
