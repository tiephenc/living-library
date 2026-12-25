import { useMemo } from "react";
import { formatRating, plural } from "../../../src/domain/text";
import { Empty, PageHead } from "../../../src/ui/kit";
import { go } from "../../../src/ui/router";
import { Columns, Ladder } from "../../../src/views/Charts";
import { computeStats, euros } from "../domain/logic";
import { useMusic } from "../store";
import { Ranked } from "./Rankings";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const A: [string, string] = ["album", "albums"], L: [string, string] = ["écoute", "écoutes"];

export default function Stats({ year }: { year: number | null }) {
  const c = useMusic(), now = new Date().getFullYear();
  const s = useMemo(() => computeStats(c, year ?? undefined), [c.albums, c.listens, c.records, year]), all = useMemo(() => computeStats(c), [c.albums, c.listens, c.records]);
  const years = [...new Set([now, ...all.years.map((y) => Number(y.label)), ...(year ? [year] : [])])].sort((a, b) => b - a), hours = Math.round(s.minutes / 60);
  return (
    <div className={year ? "year" : "stats"}>
      {year ? <header className="year-head"><p className="aside"><a href="#/statistiques">Statistiques</a></p><h1>{year}</h1><div className="row"><select className="input input-auto" aria-label="Année du bilan" value={year} onChange={(e) => go(`statistiques/${e.target.value}`)}>{years.map((y) => <option key={y}>{y}</option>)}</select></div></header>
        : <PageHead title="Statistiques"><span className="chips">{years.slice(0, 4).map((y) => <a key={y} className="chip" href={`#/statistiques/${y}`}>Bilan {y}</a>)}</span></PageHead>}
      {!s.albums.length && !s.records ? <Empty plant="palm" title={year ? `Rien de daté en ${year}` : "Rien à mesurer encore"}><p>Les chiffres naîtront de vos écoutes.</p></Empty> : <>
        <p className="statement">{s.albums.length > 0 && <><b>{plural(s.albums.length, ...A)}</b> en <b>{plural(s.listens, ...L)}</b>.{hours > 0 && <> Cela fait <b>{plural(hours, "heure")}</b> de musique{s.withoutLength > 0 && " au moins"}.</>}{s.average !== null && <> Note moyenne : <b>{formatRating(s.average)} sur 5</b>.</>} </>}
          {s.records > 0 && <><b>{plural(s.records, "disque")}</b> {year ? "achetés dans l’année" : "sur les étagères"}{s.priced > 0 && <>, pour <b>{euros(Math.round(s.spent))}</b>{s.priced < s.records && ` (${plural(s.priced, "prix connu", "prix connus")})`}</>}.</>}</p>
        <div className="stats-grid">
          {year ? s.listens > 0 && <section><h2>Mois après mois</h2><Columns label="Écoutes par mois" data={s.months.map((value, i) => ({ label: MONTHS[i]![0]!.toUpperCase() + "\u200b".repeat(i), full: MONTHS[i], value }))} unit={L} /></section>
            : all.years.length > 0 && <section><h2>Écoutes par année</h2><Columns label="Écoutes par année" data={all.years} unit={L} onPick={(y) => go(`statistiques/${y}`)} /></section>}
          {s.average !== null && <section><h2>Répartition des notes</h2><Columns label="Répartition des notes" data={s.ratings.map((r) => ({ ...r, full: `${r.label} sur 5` }))} unit={A} /></section>}
          <Ladder title="Artistes les plus écoutés" data={s.artists} unit={L} /><Ladder title="Genres" data={s.genres} unit={A} /><Ladder title="Sur la platine" data={s.turntable} unit={L} />
          {s.decades.length > 1 && <section><h2>Décennies</h2><Columns label="Albums par décennie" data={s.decades} unit={A} /></section>}
        </div>
        {year && s.best.length > 0 && <section><h2>Mon classement {year}</h2><Ranked albums={s.best.slice(0, 10)} podium /></section>}
      </>}
    </div>
  );
}
