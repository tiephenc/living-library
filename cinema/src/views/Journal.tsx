import { useMemo, useState } from "react";
import type { Title, Viewing } from "../../../src/domain/screen";
import { normalize, plural } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Empty, PageHead, Segmented, Sheet, Stars, useProgressive } from "../../../src/ui/kit";
import { episodeLabel, peopleLabel, seenMap } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { ViewingCard } from "./TitleView";
import { ViewingForm } from "./ViewingForm";

const month = (d: string) => new Date(`${d.slice(0, 7)}-15T12:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
type Entry = { key: string; date: string; t: Title; v?: Viewing; episodes?: { s: number; e: number }[] };
const span = (xs: { s: number; e: number }[]) => (xs.length === 1 ? episodeLabel(xs[0]!) : `${plural(xs.length, "épisode")}, de ${episodeLabel(xs[0]!)} à ${episodeLabel(xs.at(-1)!)}`);

export default function Journal() {
  const { titles, viewings, byId } = useCinema();
  const [tab, setTab] = useState<"journal" | "critiques">("journal");
  const [year, setYear] = useState("");
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState<{ title: Title; viewing?: Viewing } | null>(null);
  const entries = useMemo(() => {
    const out: Entry[] = viewings.map((v) => ({ key: v.id, date: v.date ?? "", t: byId.get(v.titleId)!, v }));
    // Les épisodes d'une même série vus le même jour forment une seule ligne.
    for (const t of titles) if (t.kind === "series") {
      const days = new Map<string, { s: number; e: number }[]>();
      for (const [k, d] of seenMap(t.seen)) if (d) { const [s, e] = k.split(":").map(Number) as [number, number]; days.set(d, [...(days.get(d) ?? []), { s, e }]); }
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
      <div className="toolbar-row"><Segmented label="Vue" value={tab} onChange={setTab} options={[{ value: "journal", label: "Séances" }, { value: "critiques", label: "Critiques" }]} />
        {tab === "journal" && years.length > 1 && <select className="input input-auto" aria-label="Année" value={year} onChange={(e) => setYear(e.target.value)}><option value="">Toutes</option>{years.map((y) => <option key={y}>{y}</option>)}</select>}</div>
      {tab === "journal" ? (!entries.length ? <Empty plant="fern" title="Pas encore de séance"><p>Chaque film vu et chaque épisode daté prennent place ici.</p></Empty> : (
        <div className="diary">{[...groups].map(([name, list]) => (
          <section key={name}><h2>{name}</h2><ol>{list.map(({ key, date, t, v, episodes }) => (
            <li key={key}><span className="diary-day">{date ? Number(date.slice(8)) : "·"}</span><a href={`#/titre/${t.id}`} tabIndex={-1} aria-hidden="true"><Poster of={t} /></a>
              {v ? <button type="button" onClick={() => setForm({ title: t, viewing: v })}><strong>{t.title}</strong><span>{v.season ? `Saison ${v.season}` : peopleLabel(t)}</span><small>{v.rewatch && <><Icon name="rotate" size={13} /> Revu</>}{v.place && ` ${v.place}`}</small>{v.review && <em>{v.spoiler ? "Critique avec révélations" : v.review}</em>}</button>
                : <a href={`#/titre/${t.id}`} className="diary-link"><strong>{t.title}</strong><span>{span(episodes!)}</span></a>}
              <Stars value={v?.rating ?? null} /></li>
          ))}</ol></section>
        ))}{sentinel}</div>
      )) : reviews.length ? <div className="reviews">{reviews.map((v) => <ViewingCard key={v.id} viewing={v} title={byId.get(v.titleId)} onEdit={() => setForm({ title: byId.get(v.titleId)!, viewing: v })} />)}</div> : <Empty plant="fig" title="Pas encore de critique"><p>Écrivez-les en consignant un visionnage.</p></Empty>}
      {picking && <TitlePicker onClose={() => setPicking(false)} onPick={(t) => { setPicking(false); setForm({ title: t }); }} />}
      {form && <ViewingForm key={form.viewing?.id ?? form.title.id} {...form} onClose={() => setForm(null)} />}
    </>
  );
}

function TitlePicker({ onPick, onClose }: { onPick: (t: Title) => void; onClose: () => void }) {
  const { titles, openAdd } = useCinema();
  const [q, setQ] = useState("");
  const shown = useMemo(() => titles.filter((t) => normalize(`${t.title} ${t.originalTitle ?? ""} ${t.people.join(" ")}`).includes(normalize(q))).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60), [titles, q]);
  return (
    <Sheet title="Qu’avez-vous vu ?" onClose={onClose}>
      <label className="search-field"><Icon name="search" size={19} /><input type="search" autoFocus placeholder="Titre ou cinéaste" aria-label="Chercher un titre" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="picker">{shown.map((t) => <li key={t.id}><button type="button" onClick={() => onPick(t)}><Poster of={t} /><span><strong>{t.title}</strong><small>{peopleLabel(t)}</small></span></button></li>)}</ul>
      <Button icon="plus" onClick={() => { onClose(); openAdd({ text: q }); }}>Un titre qui n’est pas encore là</Button>
    </Sheet>
  );
}
