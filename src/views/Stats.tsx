import { useMemo, useState } from "react";
import type { Book } from "../domain/types";
import { computeStats, yearReport, type Count } from "../domain/stats";
import { authorsLabel, formatDate, formatRating, plural } from "../domain/text";
import { download } from "../data/backup";
import { BookTile, Cover } from "../ui/book";
import { Button, Empty, PageHead, Stars } from "../ui/kit";
import { go } from "../ui/router";
import { useApp } from "../ui/store";
import { drawPoster } from "./poster";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const SHORT = ["an", "év", "ars", "vr", "ai", "uin", "uil", "oût", "ept", "ct", "ov", "éc"];

/** Colonnes d'une seule teinte ; chaque valeur est écrite, l'info-bulle précise. */
function Columns({ data, unit, onPick, label }: { data: (Count & { full?: string })[]; unit: [string, string]; onPick?: (label: string) => void; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className="bars" aria-label={label}>
      {data.map((d) => {
        const tip = `${d.full ?? d.label} : ${plural(d.value, ...unit)}`;
        const inner = <><span className="bar-value">{d.value || ""}</span><span className="bar" style={{ "--v": d.value / max } as React.CSSProperties} data-zero={!d.value || undefined} /><span className="bar-label">{d.label}</span></>;
        return onPick ? <button key={d.label} type="button" className="bar-slot" data-tip={tip} aria-label={tip} onClick={() => onPick(d.label)}>{inner}</button>
          : <span key={d.label} className="bar-slot" data-tip={tip} tabIndex={0} role="img" aria-label={tip}>{inner}</span>;
      })}
    </figure>
  );
}
function Ladder({ title, data, unit }: { title: string; data: Count[]; unit: [string, string] }) {
  if (!data.length) return null;
  const max = data[0]!.value;
  return <section className="ladder"><h2>{title}</h2><ol>{data.slice(0, 6).map((d) => <li key={d.label}><span>{d.label}</span><span className="ladder-track"><i style={{ width: `${(d.value / max) * 100}%` }} /></span><small>{plural(d.value, ...unit)}</small></li>)}</ol></section>;
}
const Extreme = ({ label, book }: { label: string; book: Book | null }) => (book ? <a href={`#/livre/${book.id}`} className="extreme"><Cover book={book} /><span><span className="aside">{label}</span><strong>{book.title}</strong><small>{book.pageCount!.toLocaleString("fr-FR")} pages</small></span></a> : null);

export default function Stats({ year }: { year: number | null }) {
  const { lib } = useApp();
  const s = useMemo(() => computeStats(lib), [lib]);
  const years = [...new Set([...s.years.map((y) => Number(y.label)), new Date().getFullYear()])].sort((a, b) => b - a);
  if (year) return <Year year={year} years={years} />;
  if (!lib.books.length) return <><PageHead title="Statistiques" /><Empty plant="palm" title="Rien à mesurer encore"><p>Les chiffres naîtront de vos lectures.</p></Empty></>;
  return (
    <div className="stats">
      <PageHead title="Statistiques"><span className="chips">{years.slice(0, 4).map((y) => <a key={y} className="chip" href={`#/statistiques/${y}`}>Bilan {y}</a>)}</span></PageHead>
      <p className="statement">
        <b>{plural(s.read, "livre lu", "livres lus")}</b> sur {plural(s.total, "ouvrage")}, en <b>{plural(s.readings, "lecture consignée", "lectures consignées")}</b>
        {s.rereadings > 0 && <> dont {plural(s.rereadings, "relecture")}</>}. {s.pagesRead > 0 && <>Cela fait <b>{plural(s.pagesRead, "page tournée", "pages tournées")}</b>{s.withoutPages > 0 && <> au moins, car {plural(s.withoutPages, "livre lu n’a", "livres lus n’ont")} pas de nombre de pages</>}. </>}
        {s.averageRating !== null && <>Votre note moyenne est de <b>{formatRating(s.averageRating)} sur 5</b>.</>}
      </p>
      <p className="hint">Un livre relu compte une fois dans les livres lus, et autant de fois que nécessaire dans les lectures.{s.undated > 0 && ` ${plural(s.undated, "lecture sans date n’apparaît", "lectures sans date n’apparaissent")} pas dans l’historique annuel.`}</p>
      <div className="stats-grid">
        {s.years.length > 0 && <section><h2>Lectures par année</h2><Columns label="Lectures par année" data={s.years} unit={["lecture", "lectures"]} onPick={(y) => go(`statistiques/${y}`)} /></section>}
        {s.rated > 0 && <section><h2>Répartition des notes</h2><Columns label="Répartition des notes" data={s.ratings.map((r) => ({ ...r, full: `${r.label} sur 5` }))} unit={["livre", "livres"]} /></section>}
        <Ladder title="Auteurs les plus lus" data={s.authors} unit={["livre", "livres"]} />
        <Ladder title="Genres" data={s.genres} unit={["livre", "livres"]} />
        <Ladder title="Langues" data={s.languages} unit={["livre", "livres"]} />
        {(s.longest || s.shortest) && <section><h2>Aux extrêmes</h2><Extreme label="Le plus long" book={s.longest} />{s.shortest !== s.longest && <Extreme label="Le plus court" book={s.shortest} />}</section>}
      </div>
    </div>
  );
}

function Year({ year, years }: { year: number; years: number[] }) {
  const { lib, toast } = useApp();
  const r = useMemo(() => yearReport(lib, year), [lib, year]);
  const before = useMemo(() => yearReport(lib, year - 1), [lib, year]);
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      const blob = await drawPoster(r);
      const file = new File([blob], `living-library-${year}.png`, { type: "image/png" });
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch((e) => { if (e.name !== "AbortError") download(blob, file.name, "image/png"); });
      else download(blob, file.name, "image/png");
    } catch { toast("L’image n’a pas pu être créée."); } finally { setBusy(false); }
  };
  return (
    <div className="year">
      <header className="year-head"><p className="aside"><a href="#/statistiques">Statistiques</a></p><h1>{year}</h1>
        <div className="row"><select className="input input-auto" aria-label="Année du bilan" value={year} onChange={(e) => go(`statistiques/${e.target.value}`)}>{[...new Set([year, ...years])].sort((a, b) => b - a).map((y) => <option key={y}>{y}</option>)}</select>
          {r.readings > 0 && <Button kind="primary" icon="download" disabled={busy} onClick={() => void share()}>{busy ? "Création…" : "Exporter en image"}</Button>}</div></header>
      {!r.readings ? <Empty plant="fern" title={`Aucune lecture achevée en ${year}`}><p>Consignez vos lectures avec leur date de fin pour composer ce bilan.</p></Empty> : <>
        <p className="statement"><b>{plural(r.readings, "lecture achevée", "lectures achevées")}</b>{r.books.length !== r.readings && <> de {plural(r.books.length, "livre différent", "livres différents")}</>}{r.pages > 0 && <>, <b>{plural(r.pages, "page")}</b></>}{r.average !== null && <>, <b>{formatRating(r.average)}</b> de moyenne</>}.
          {before.readings > 0 && <> L’an passé : {plural(before.readings, "lecture")}{before.pages > 0 && ` et ${plural(before.pages, "page")}`}.</>}</p>
        <section><h2>Mois après mois</h2><Columns label="Lectures par mois" data={r.months.map((value, i) => ({ label: MONTHS[i]![0]!.toUpperCase() + (innerWidth > 700 ? SHORT[i]! : ""), full: MONTHS[i], value }))
          .map((d, i) => ({ ...d, label: d.label + "\u200b".repeat(i) }))} unit={["lecture", "lectures"]} /></section>
        {r.best.length > 0 && <section><h2>Mon classement {year}</h2><ol className="ranked ranked-podium">{r.best.slice(0, 10).map((x, i) => <li key={x.book.id}><a href={`#/livre/${x.book.id}`}><span className="rank-n">{i + 1}</span><Cover book={x.book} /><span className="rank-main"><strong>{x.book.title}</strong><small>{authorsLabel(x.book.authors)}</small></span><Stars value={x.rating} /></a></li>)}</ol></section>}
        {r.favorites.length > 0 && <section className="shelf-row"><header><h2>Coups de cœur</h2></header><div className="strip">{r.favorites.map((b) => <BookTile key={b.id} book={b} />)}</div></section>}
        <div className="stats-grid"><Ladder title="Auteurs de l’année" data={r.authors} unit={["lecture", "lectures"]} /><Ladder title="Genres" data={r.genres} unit={["lecture", "lectures"]} />
          {r.discoveries.length > 0 && <section><h2>Découvertes</h2><p className="aside">Auteurs lus pour la première fois d’après votre journal</p><p className="discoveries">{r.discoveries.slice(0, 20).join(", ")}</p></section>}</div>
        <section><h2>Toutes les lectures</h2><ol className="closed">{[...r.entries].reverse().map(({ session: s, book: b }) => <li key={s.id}><a href={`#/livre/${b.id}`}><Cover book={b} /><span><strong>{b.title}</strong><small>{authorsLabel(b.authors)}</small></span><span className="closed-side"><Stars value={s.rating ?? b.rating} size={13} /><small>{formatDate(s.endDate)}</small></span></a></li>)}</ol></section>
      </>}
    </div>
  );
}
