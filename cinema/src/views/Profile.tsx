import { useMemo, useState } from "react";
import type { Title } from "../../../src/domain/screen";
import { formatRating } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { IconButton, PageHead, Stars } from "../../../src/ui/kit";
import { Columns } from "../../../src/views/Charts";
import { savePrefs } from "../data/actions";
import { computeStats, spent } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { TitlePicker } from "./TitlePicker";

/** Le profil : quatre films, quelques chiffres, les notes et les dernières séances. */
export default function Profile() {
  const c = useCinema(), { titles, viewings, lists, byId, prefs } = c, year = new Date().getFullYear();
  const [slot, setSlot] = useState<number | null>(null);
  const d = useMemo(() => {
    const all = computeStats(c), now = computeStats(c, year), films = titles.filter((t) => t.kind === "film" && t.rating !== null);
    const series = titles.filter((t) => t.kind === "series"), minutes = computeStats({ ...c, titles: series, viewings: [] }).minutes;
    return {
      all, now, minutes, films: all.minutes - minutes, mean: films.length ? films.reduce((n, t) => n + t.rating!, 0) / films.length : null,
      ratings: Array.from({ length: 10 }, (_, i) => ({ label: formatRating((i + 1) / 2), full: `${formatRating((i + 1) / 2)} sur 5`, value: films.filter((t) => t.rating === (i + 1) / 2).length })),
      recent: [...viewings].filter((v) => v.date && !v.episode).sort((a, b) => b.date!.localeCompare(a.date!) || b.createdAt - a.createdAt).slice(0, 6),
    };
  }, [titles, viewings, year]);
  const top = prefs.topFilms.map((id) => byId.get(id)).filter((t): t is Title => !!t).slice(0, 4), ids = top.map((t) => t.id);
  const put = (t: Title) => { const next = ids.filter((x) => x !== t.id); next.splice(Math.min(slot!, next.length), slot! < ids.length && !ids.includes(t.id) ? 1 : 0, t.id); void savePrefs({ topFilms: next.slice(0, 4) }); setSlot(null); };
  const counts: [number, string, string][] = [[d.all.films, d.all.films > 1 ? "films" : "film", "collection"], [d.now.films, `en ${year}`, `statistiques/${year}`], [d.all.series, d.all.series > 1 ? "séries" : "série", "series"], [d.all.episodes, d.all.episodes > 1 ? "épisodes" : "épisode", "series"], [lists.length, lists.length > 1 ? "listes" : "liste", "watchlists"]];
  return (
    <>
      <PageHead title={prefs.displayName ?? "Mon profil"}><a className="btn btn-plain" href={`#/statistiques/${year}`}>Bilan {year}</a></PageHead>
      <ul className="counts">{counts.map(([n, l, href]) => <li key={l}><a href={`#/${href}`}><b>{n}</b>{l}</a></li>)}</ul>
      <div className="home profile">
        <section><header className="section-head"><h2>Quatre films</h2></header>
          <ol className="top-four">{[0, 1, 2, 3].map((i) => { const t = top[i]; return <li key={t?.id ?? i}>{t ? <><a href={`#/titre/${t.id}`} aria-label={t.title}><Poster of={t} big /></a><IconButton icon="edit" size={16} className="glass" label={`Remplacer ${t.title}`} onClick={() => setSlot(i)} /><IconButton icon="close" size={16} className="glass" label={`Retirer ${t.title}`} onClick={() => void savePrefs({ topFilms: ids.filter((x) => x !== t.id) })} /></> : i === top.length ? <button type="button" onClick={() => setSlot(i)}><Icon name="plus" />Choisir</button> : <span />}</li>; })}</ol></section>
        <div className="columns">
          <section><header className="section-head"><h2>Mes notes de films</h2>{d.mean !== null && <span className="aside">{formatRating(d.mean)} en moyenne</span>}</header>{d.mean !== null ? <Columns label="Répartition des notes de films" data={d.ratings} unit={["film", "films"]} /> : <p className="hint">Vos notes se rangeront ici.</p>}</section>
          <section className="screen-time"><header className="section-head"><h2>Devant l’écran</h2><a href="#/statistiques">Statistiques</a></header>
            <p><b>{spent(d.films)}</b> de films</p><p><b>{spent(d.minutes)}</b> de séries</p>
            {prefs.yearlyGoal && <p className="goal"><progress max={prefs.yearlyGoal} value={Math.min(prefs.yearlyGoal, d.now.films)} aria-label="Objectif de l’année" />{d.now.films} films sur {prefs.yearlyGoal} cette année</p>}</section>
        </div>
        {d.recent.length > 0 && <section><header className="section-head"><h2>Vus récemment</h2><a href="#/journal">Le journal</a></header><ul className="recent">{d.recent.map((v) => { const t = byId.get(v.titleId)!; return <li key={v.id}><a href={`#/titre/${t.id}`} aria-label={`${t.title}${v.rating ? `, ${formatRating(v.rating)} sur 5` : ""}`}><Poster of={t} /><span><Stars value={v.rating} size={13} />{v.rewatch && <Icon name="rotate" size={13} />}{v.review && <Icon name="list" size={13} />}</span></a></li>; })}</ul></section>}
      </div>
      {slot !== null && <TitlePicker title="Un de vos quatre films" kind="film" onPick={put} onClose={() => setSlot(null)} />}
    </>
  );
}
