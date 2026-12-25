import { useMemo } from "react";
import type { Title } from "../../../src/domain/screen";
import { isoDate, plural } from "../../../src/domain/text";
import { Button, Empty, PageHead } from "../../../src/ui/kit";
import { markSeen } from "../data/actions";
import { episodeLabel, progress } from "../domain/logic";
import { useCinema } from "../store";
import { Poster, Tile } from "../ui/poster";
import { Agenda } from "./Home";

export default function Series() {
  const { titles, openAdd } = useCinema();
  const today = isoDate();
  const d = useMemo(() => {
    const all = titles.filter((t) => t.kind === "series").map((t) => ({ t, p: progress(t, today) })), late = (x: { t: Title }) => x.t.updatedAt;
    return {
      all, next: all.filter((x) => x.t.status === "watching" && x.p.next).sort((a, b) => late(b) - late(a)), current: all.filter((x) => x.t.status === "watched" || (x.t.status === "watching" && !x.p.next)).map((x) => x.t),
      paused: all.filter((x) => x.t.status === "paused").map((x) => x.t), soon: all.map((x) => x.t).filter((t) => t.nextAir?.date && t.nextAir.date >= today && t.status !== "abandoned").sort((a, b) => a.nextAir!.date!.localeCompare(b.nextAir!.date!)),
    };
  }, [titles, today]);
  if (!d.all.length) return <><PageHead title="Suivi des séries" /><Empty plant="fern" title="Aucune série suivie"><p>Ajoutez une série : ses épisodes et ses prochaines diffusions apparaîtront ici.</p><Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter une série</Button></Empty></>;
  const left = d.next.reduce((n, x) => n + x.p.left, 0);
  return (
    <>
      <PageHead title="Suivi des séries" note={left ? `${plural(left, "épisode")} à rattraper` : "Vous êtes à jour"} />
      <div className="home">
        {d.next.length > 0 && <section><header className="section-head"><h2>Prochains épisodes</h2></header><ul className="resume">{d.next.map(({ t, p }) => (
          <li key={t.id}><a href={`#/titre/${t.id}`}><Poster of={t} /><span><strong>{t.title}</strong><small>{episodeLabel(p.next!)}, {p.seen} sur {p.aired}</small><progress max={p.aired} value={p.seen} aria-label={`Progression de ${t.title}`} /></span></a><Button icon="check" aria-label={`Marquer ${episodeLabel(p.next!)} de ${t.title} comme vu`} onClick={() => void markSeen(t, [[p.next!.s, p.next!.e]], true)}>Vu</Button></li>
        ))}</ul></section>}
        <section><header className="section-head"><h2>Calendrier</h2></header>{d.soon.length ? <Agenda titles={d.soon} /> : <p className="hint">Aucune diffusion annoncée pour vos séries.</p>}</section>
        {d.current.length > 0 && <section><header className="section-head"><h2>À jour ou terminées</h2></header><div className="grid">{d.current.map((t) => <Tile key={t.id} title={t} />)}</div></section>}
        {d.paused.length > 0 && <section><header className="section-head"><h2>En pause</h2></header><div className="grid">{d.paused.map((t) => <Tile key={t.id} title={t} />)}</div></section>}
      </div>
    </>
  );
}
