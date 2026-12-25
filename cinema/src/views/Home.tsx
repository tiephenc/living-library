import { useEffect, useMemo, useState } from "react";
import type { Title } from "../../../src/domain/screen";
import { formatDate, isoDate, plural } from "../../../src/domain/text";
import { Plant } from "../../../src/ui/flora";
import { Icon } from "../../../src/ui/icons";
import { Button, Empty, Stars, useDesktop } from "../../../src/ui/kit";
import { markSeen, savePrefs } from "../data/actions";
import { libraryName } from "../data/library";
import { candidates, computeStats, draw, duration, episodeLabel, peopleLabel, progress } from "../domain/logic";
import { useCinema } from "../store";
import { Poster, Tile } from "../ui/poster";
import { TitleIdeas } from "./TitleIdeas";

const greeting = () => { const h = new Date().getHours(); return h < 5 ? "Dernière séance" : h < 12 ? "Bonjour" : h < 18 ? "Bon après‑midi" : "Bonsoir"; };

/** Une toile tendue dans la jungle, à la tombée du jour : le titre du soir y est projeté. */
function OpenAir({ title: t, note, name, onNext }: { title: Title | null; note: string; name: string | null; onNext?: () => void }) {
  const desktop = useDesktop();
  return (
    <section className="openair" aria-label="Ce soir">
      <svg className="window-jungle" viewBox={desktop ? "0 0 1200 460" : "0 0 430 600"} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {desktop ? <>
          <circle cx="118" cy="330" r="46" fill="var(--c-moon)" /><path d="M0 380Q240 300 500 360T1200 330V460H0Z" fill="var(--j-4)" />
          <g className="sway-slow"><Plant name="palm" x={250} y={480} rotate={-10} scale={1.200} fill="var(--j-3)" /><Plant name="palm" x={560} y={490} rotate={6} scale={1.500} fill="var(--j-3)" /></g>
          <Plant name="banana" x={20} y={500} rotate={14} scale={1.200} fill="var(--j-2)" /><Plant name="fern" x={400} y={490} rotate={-16} scale={0.900} fill="var(--j-1)" />
        </> : <><circle cx="352" cy="150" r="34" fill="var(--c-moon)" /><path d="M0 470Q120 400 240 440T430 420V600H0Z" fill="var(--j-4)" /><g className="sway-slow"><Plant name="palm" x={40} y={560} rotate={-12} scale={1.800} fill="var(--j-3)" /><Plant name="palm" x={400} y={560} rotate={10} scale={1.900} flip fill="var(--j-3)" /></g></>}
      </svg>
      <div className="openair-text">
        <p className="aside">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1>{greeting()}{name ? `, ${name}` : ""}</h1>
        <p>{note}</p>
      </div>
      <div className="canvas">
        {t ? <>
          <a href={`#/titre/${t.id}`} className="canvas-cloth" aria-label={`Ouvrir ${t.title}`}>
            {t.backdrop ? <img src={t.backdrop} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} /> : null}
            <span className="canvas-title"><strong>{t.title}</strong><small>{[peopleLabel(t), duration(t.runtime)].filter(Boolean).join(", ")}</small></span>
          </a>
          {onNext && <button type="button" className="canvas-next glass" onClick={onNext}><Icon name="dice" size={18} />Autre idée</button>}
        </> : <span className="canvas-cloth"><span className="canvas-title"><strong>L’écran est prêt</strong><small>Ajoutez un titre à voir</small></span></span>}
      </div>
      <svg className="openair-front" viewBox={desktop ? "0 0 1200 460" : "0 0 430 600"} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {desktop ? <><Plant name="fern" x={1130} y={500} rotate={-20} scale={1.200} fill="var(--j-0)" /><Plant name="monstera" x={1190} y={470} rotate={-26} scale={0.800} fill="var(--j-1)" /><Plant name="fern" x={600} y={500} rotate={18} scale={0.900} fill="var(--j-0)" /></>
          : <><Plant name="fern" x={10} y={640} rotate={20} scale={0.900} fill="var(--j-0)" /><Plant name="monstera" x={420} y={630} rotate={-24} scale={0.700} fill="var(--j-0)" /></>}
      </svg>
    </section>
  );
}

const Row = ({ title, href, more, titles }: { title: string; href: string; more: string; titles: Title[] }) => <section className="shelf-row"><header><h2>{title}</h2><a href={href}>{more}</a></header><div className="strip">{titles.map((t) => <Tile key={t.id} title={t} />)}</div></section>;

export default function Home() {
  const c = useCinema(), { titles, viewings, byId, prefs, openAdd, toast, uid } = c;
  const [seed, setSeed] = useState(() => Number(isoDate().replace(/-/g, "")));
  const year = new Date().getFullYear(), today = isoDate();
  // Le prénom choisi dans The Living Library est repris, s'il est connu de cet appareil.
  useEffect(() => { if (prefs.displayName === null && prefs.rev === 0) void libraryName(uid).then((n) => { if (n) void savePrefs({ displayName: n }); }).catch(() => {}); }, [uid]);
  const d = useMemo(() => {
    const by = (f: (t: Title) => number) => [...titles].sort((a, b) => f(b) - f(a));
    return {
      going: by((t) => t.updatedAt).filter((t) => t.kind === "series" && t.status === "watching").map((t) => ({ t, p: progress(t, today) })).filter((x) => x.p.next).slice(0, 8),
      soon: titles.filter((t) => t.nextAir?.date && t.nextAir.date >= today && t.status !== "abandoned").sort((a, b) => a.nextAir!.date!.localeCompare(b.nextAir!.date!)).slice(0, 5),
      wish: by((t) => t.createdAt).filter((t) => t.status === "watchlist").slice(0, 14), loved: by((t) => t.rating ?? 0).filter((t) => t.favorite).slice(0, 14), books: titles.filter((t) => t.book).slice(0, 14),
      recent: [...viewings].filter((v) => v.date).sort((a, b) => b.date!.localeCompare(a.date!) || b.createdAt - a.createdAt).slice(0, 5), stats: computeStats(c, year),
    };
  }, [titles, viewings, year, today]);
  const pool = useMemo(() => candidates(c, {}), [titles]), tonight = draw(pool, seed) ?? d.going[0]?.t ?? null, s = d.stats;
  return (
    <div className="home">
      <OpenAir title={tonight} name={prefs.displayName} note={pool.length ? `${plural(pool.length, "titre")} dans la watchlist. Et si c’était celui-ci ?` : titles.length ? "Votre watchlist est vide." : "Votre cinéma ouvre ce soir."} onNext={pool.length > 1 ? () => setSeed((n) => n + 1) : undefined} />
      {!titles.length && <Empty plant="palm" title="La première séance vous attend"><p>Cherchez un film ou une série, ou reprenez tout ce que vous avez déjà noté ailleurs.</p><div className="row"><Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter un titre</Button><a className="btn btn-plain" href="#/echanges">Importer de Letterboxd ou Bingers</a></div></Empty>}
      {d.going.length > 0 && (
        <section><header className="section-head"><h2>Reprendre</h2><a href="#/series">Suivi des séries</a></header>
          <ul className="resume">{d.going.map(({ t, p }) => <li key={t.id}><a href={`#/titre/${t.id}`}><Poster of={t} /><span><strong>{t.title}</strong><small>{episodeLabel(p.next!)}{p.left > 1 && `, ${p.left} à voir`}</small><progress max={p.aired} value={p.seen} aria-label={`Progression de ${t.title}`} /></span></a>
            <Button icon="check" aria-label={`Marquer ${episodeLabel(p.next!)} de ${t.title} comme vu`} onClick={async () => { await markSeen(t, [[p.next!.s, p.next!.e]], true); toast(`${t.title} : ${episodeLabel(p.next!)} vu`, { label: "Annuler", run: () => void markSeen(t, [[p.next!.s, p.next!.e]], false) }); }}>Vu</Button></li>)}</ul></section>
      )}
      {d.wish.length > 0 && <Row title="À voir" href="#/watchlists" more="Toute la watchlist" titles={d.wish} />}
      {titles.length > 0 && <TitleIdeas />}
      {(d.recent.length > 0 || s.viewings + s.episodes > 0) && (
        <div className="columns">
          <section><header className="section-head"><h2>Dernières séances</h2><a href="#/journal">Le journal</a></header>
            <ol className="closed">{d.recent.map((v) => { const t = byId.get(v.titleId)!; return <li key={v.id}><a href={`#/titre/${t.id}`}><Poster of={t} /><span><strong>{t.title}</strong><small>{peopleLabel(t)}</small></span><span className="closed-side"><Stars value={v.rating} size={13} /><small>{formatDate(v.date)}</small></span></a></li>; })}</ol>{!d.recent.length && <p className="hint">Les films consignés apparaîtront ici.</p>}</section>
          <section className="almanac"><header className="section-head"><h2>L’année {year}</h2><a href={`#/statistiques/${year}`}>Le bilan</a></header>
            <p className="almanac-text"><b>{plural(s.films, "film")}</b> et <b>{plural(s.episodes, "épisode")}</b>{s.minutes > 60 && <>, soit <b>{plural(Math.round(s.minutes / 60), "heure")}</b> devant l’écran</>}.</p>
            {prefs.yearlyGoal && <p className="goal"><progress max={prefs.yearlyGoal} value={Math.min(prefs.yearlyGoal, s.films)} aria-label="Objectif de l’année" />{s.films} films sur {prefs.yearlyGoal}</p>}</section>
        </div>
      )}
      {d.soon.length > 0 && <section><header className="section-head"><h2>Bientôt à l’antenne</h2><a href="#/series">Calendrier</a></header><Agenda titles={d.soon} /></section>}
      {d.loved.length > 0 && <Row title="Coups de cœur" href="#/classements" more="Les classements" titles={d.loved} />}
      {d.books.length > 0 && <Row title="Des livres à l’écran" href="#/collection?livres=1" more="Toutes les adaptations" titles={d.books} />}
    </div>
  );
}

export const Agenda = ({ titles }: { titles: Title[] }) => (
  <ol className="agenda">{titles.map((t) => <li key={t.id}><a href={`#/titre/${t.id}`}><time dateTime={t.nextAir!.date!}><b>{Number(t.nextAir!.date!.slice(8))}</b>{new Date(`${t.nextAir!.date}T12:00`).toLocaleDateString("fr-FR", { month: "short" })}</time><Poster of={t} /><span><strong>{t.title}</strong><small>{episodeLabel(t.nextAir!)}{t.nextAir!.name && `, ${t.nextAir!.name}`}</small></span></a></li>)}</ol>
);
