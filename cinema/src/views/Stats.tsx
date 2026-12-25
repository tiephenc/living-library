import { useMemo } from "react";
import { formatRating, plural } from "../../../src/domain/text";
import { Empty, PageHead } from "../../../src/ui/kit";
import { go } from "../../../src/ui/router";
import { Columns, Ladder } from "../../../src/views/Charts";
import { computeStats } from "../domain/logic";
import { useCinema } from "../store";
import { Ranked } from "./Rankings";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const T: [string, string] = ["titre", "titres"];

export default function Stats({ year }: { year: number | null }) {
  const c = useCinema(), now = new Date().getFullYear();
  const s = useMemo(() => computeStats(c, year ?? undefined), [c.titles, c.viewings, year]), all = useMemo(() => computeStats(c), [c.titles, c.viewings]);
  const years = [...new Set([now, ...all.years.map((y) => Number(y.label)), ...(year ? [year] : [])])].sort((a, b) => b - a), hours = Math.round(s.minutes / 60);
  return (
    <div className={year ? "year" : "stats"}>
      {year ? <header className="year-head"><p className="aside"><a href="#/statistiques">Statistiques</a></p><h1>{year}</h1><div className="row"><select className="input input-auto" aria-label="Année du bilan" value={year} onChange={(e) => go(`statistiques/${e.target.value}`)}>{years.map((y) => <option key={y}>{y}</option>)}</select></div></header>
        : <PageHead title="Statistiques"><span className="chips">{years.slice(0, 4).map((y) => <a key={y} className="chip" href={`#/statistiques/${y}`}>Bilan {y}</a>)}</span></PageHead>}
      {!s.titles.length ? <Empty plant="palm" title={year ? `Rien de daté en ${year}` : "Rien à mesurer encore"}><p>Les chiffres naîtront de vos séances.</p></Empty> : <>
        <p className="statement"><b>{plural(s.films, "film")}</b>{s.viewings > s.films && <> en {plural(s.viewings, "visionnage")}</>} et <b>{plural(s.episodes, "épisode")}</b>{s.series > 0 && <> de {plural(s.series, "série")}</>}.
          {hours > 0 && <> Cela fait <b>{plural(hours, "heure")}</b>{s.withoutRuntime > 0 && <> au moins, car {plural(s.withoutRuntime, "titre n’a", "titres n’ont")} pas de durée connue</>}.</>}{s.average !== null && <> Note moyenne : <b>{formatRating(s.average)} sur 5</b>.</>}</p>
        <div className="stats-grid">
          {year ? <section><h2>Mois après mois</h2><Columns label="Films et épisodes par mois" data={s.months.map((value, i) => ({ label: MONTHS[i]![0]!.toUpperCase() + "\u200b".repeat(i), full: MONTHS[i], value }))} unit={["séance", "séances"]} /></section>
            : all.years.length > 0 && <section><h2>Films et épisodes par année</h2><Columns label="Films et épisodes par année" data={all.years} unit={["séance", "séances"]} onPick={(y) => go(`statistiques/${y}`)} /></section>}
          {s.average !== null && <section><h2>Répartition des notes</h2><Columns label="Répartition des notes" data={s.ratings.map((r) => ({ ...r, full: `${r.label} sur 5` }))} unit={T} /></section>}
          <Ladder title="Cinéastes" data={s.people} unit={T} /><Ladder title="Genres" data={s.genres} unit={T} /><Ladder title="Visages familiers" data={s.cast.filter((x) => x.value > 1)} unit={T} /><Ladder title="Pays" data={s.countries} unit={T} />
          {s.decades.length > 1 && <section><h2>Décennies</h2><Columns label="Titres par décennie" data={s.decades} unit={T} /></section>}
        </div>
        {year && s.best.length > 0 && <section><h2>Mon classement {year}</h2><Ranked titles={s.best.slice(0, 10)} podium /></section>}
      </>}
    </div>
  );
}
