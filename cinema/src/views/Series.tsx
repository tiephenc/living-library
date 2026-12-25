import { useEffect, useMemo, useState } from "react";
import type { Title } from "../../../src/domain/screen";
import { isoDate, plural } from "../../../src/domain/text";
import { Button, Empty, PageHead, Segmented } from "../../../src/ui/kit";
import { season } from "../data/catalog";
import { duration, episodeLabel, lastSeen, progress, upcoming, type Release } from "../domain/logic";
import { useCinema } from "../store";
import { Poster, Tile } from "../ui/poster";
import { EpisodeRow } from "./EpisodeRow";

type Tab = "watch" | "soon" | "mine";
const daysAgo = (n: number) => isoDate(new Date(Date.now() - n * 86_400_000));

export default function Series() {
  const { titles, openAdd } = useCinema(), [tab, setTab] = useState<Tab>("watch");
  const today = isoDate(), stale = daysAgo(30);
  const d = useMemo(() => {
    const all = titles.filter((t) => t.kind === "series").map((t) => ({ t, p: progress(t, today), last: lastSeen(t) })), name = (a: { t: Title }, b: { t: Title }) => a.t.title.localeCompare(b.t.title, "fr");
    // Sans date de visionnage (import), la dernière modification fait foi.
    const when = (x: (typeof all)[number]) => x.last ?? isoDate(new Date(x.t.updatedAt));
    const going = all.filter((x) => x.t.status === "watching" && x.p.next).sort((a, b) => when(b).localeCompare(when(a)) || b.t.updatedAt - a.t.updatedAt);
    return {
      all, going, now: going.filter((x) => when(x) >= stale), old: going.filter((x) => when(x) < stale), fresh: all.filter((x) => x.t.status === "watchlist" && x.p.next).sort((a, b) => b.t.createdAt - a.t.createdAt),
      done: all.filter((x) => x.t.status === "watched" || (x.t.status === "watching" && !x.p.next)).sort(name), paused: all.filter((x) => x.t.status === "paused").sort(name), left: all.filter((x) => x.t.status === "abandoned").sort(name),
    };
  }, [titles, today, stale]);
  if (!d.all.length) return <><PageHead title="Mes séries" /><Empty plant="fern" title="Aucune série suivie"><p>Ajoutez une série : ses épisodes et ses prochaines diffusions apparaîtront ici.</p><Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter une série</Button></Empty></>;
  const left = d.going.reduce((n, x) => n + x.p.left, 0), minutes = d.going.reduce((n, x) => n + x.p.left * (x.t.runtime ?? 0), 0);
  const Rows = ({ name, rows, note }: { name: string; rows: typeof d.all; note?: string }) => rows.length ? <section><header className="section-head"><h2>{name}</h2>{note && <span className="aside">{note}</span>}</header><ul className="up-nexts">{rows.map(({ t }) => <EpisodeRow key={t.id} title={t} />)}</ul></section> : null;
  const Shelf = ({ name, rows }: { name: string; rows: typeof d.all }) => rows.length ? <section><header className="section-head"><h2>{name}</h2><span className="aside">{rows.length}</span></header><div className="grid">{rows.map(({ t }) => <Tile key={t.id} title={t} />)}</div></section> : null;
  return (
    <>
      <PageHead title="Mes séries" note={left ? `${plural(left, "épisode")} à rattraper${minutes >= 60 ? `, soit ${duration(minutes)}` : ""}` : d.fresh.length ? `À jour, ${plural(d.fresh.length, "série")} à commencer` : "Vous êtes à jour"} />
      <Segmented<Tab> label="Vue" value={tab} onChange={setTab} options={[{ value: "watch", label: "À regarder" }, { value: "soon", label: "À venir" }, { value: "mine", label: "Toutes" }]} />
      <div className="home">
        {tab === "watch" && (d.going.length + d.fresh.length ? <>{Rows({ name: "À suivre", rows: d.now })}{Rows({ name: "Pas regardées depuis un moment", rows: d.old })}{Rows({ name: "Pas commencées", rows: d.fresh.slice(0, 20) })}</> : <Empty plant="palm" title="Tout est vu"><p>Les prochains épisodes de vos séries sont dans « À venir ».</p></Empty>)}
        {tab === "soon" && <Upcoming titles={d.all.map((x) => x.t).filter((t) => t.status !== "abandoned" && t.nextAir)} today={today} />}
        {tab === "mine" && <>{Shelf({ name: "En cours", rows: d.going })}{Shelf({ name: "À jour ou terminées", rows: d.done })}{Shelf({ name: "Pas commencées", rows: d.fresh })}{Shelf({ name: "En pause", rows: d.paused })}{Shelf({ name: "Abandonnées", rows: d.left })}</>}
      </div>
    </>
  );
}

const heading = (date: string, today: string) => {
  const n = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000), d = new Date(`${date}T12:00`);
  return n === 0 ? "Aujourd’hui" : n === 1 ? "Demain" : n < 7 ? d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};
function Upcoming({ titles, today }: { titles: Title[]; today: string }) {
  const { prefs } = useCinema(), key = titles.map((t) => `${t.id}${t.nextAir!.s}`).join();
  const [rest, setRest] = useState<Release[]>([]);
  // Le repère de diffusion suffit à l'affichage immédiat ; la saison complète apporte la suite du calendrier.
  useEffect(() => { let alive = true; void Promise.all(titles.slice(0, 40).map(async (t) => upcoming(t, await season(t, t.nextAir!.s, prefs.tmdbKey), today))).then((x) => alive && setRest(x.flat())); return () => { alive = false; }; }, [key, today, prefs.tmdbKey]);
  const days = new Map<string, Release[]>(), covered = new Set(rest.map((r) => r.t.id));
  for (const r of [...rest, ...titles.filter((t) => !covered.has(t.id)).flatMap((t) => upcoming(t, [], today))].sort((a, b) => a.date.localeCompare(b.date) || a.t.title.localeCompare(b.t.title))) days.set(r.date, [...(days.get(r.date) ?? []), r]);
  if (!days.size) return <Empty plant="fern" title="Aucune diffusion annoncée"><p>Les dates apparaissent dès que les catalogues les connaissent.</p></Empty>;
  return (
    <ol className="coming">{[...days].slice(0, 60).map(([date, list]) => (
      <li key={date}><h2>{heading(date, today)}</h2><ul>{list.map(({ t, episodes: x }) => <li key={t.id}><a href={`#/titre/${t.id}`}><Poster of={t} /><span><strong>{t.title}</strong><span>{x.length > 1 ? `${episodeLabel(x[0]!)} à ${episodeLabel(x.at(-1)!)}` : `${episodeLabel(x[0]!)}${x[0]!.name ? `, ${x[0]!.name}` : ""}`}</span></span>{x[0]!.e === 1 && <em>{x[0]!.s === 1 ? "Première" : "Nouvelle saison"}</em>}</a></li>)}</ul></li>
    ))}</ol>
  );
}
