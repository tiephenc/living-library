import { useMemo } from "react";
import type { Book } from "../domain/types";
import { bookDimensions } from "../domain/dimensions";
import { isWish, listBooks, shelved } from "../domain/filters";
import { computeStats, yearReport } from "../domain/stats";
import { authorsLabel, formatDate, formatRating, hash, isoDate, plural } from "../domain/text";
import { BookTile, Cover } from "../ui/book";
import { Button, Empty, Stars, useDesktop } from "../ui/kit";
import { Plant } from "../ui/flora";
import { useApp } from "../ui/store";
import { BookIdeas } from "./BookIdeas";
import { Columns } from "./Charts";

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "La nuit est à vous" : h < 12 ? "Bonjour" : h < 18 ? "Bon après‑midi" : "Bonsoir";
}

/** La fenêtre : jungle au-dehors, lectures en cours posées sur le rebord. */
function Window({ books, name }: { books: Book[]; name: string | null }) {
  const desktop = useDesktop();
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const shown = books.slice(0, desktop ? 4 : 3);
  return (
    <section className="window" aria-label="Lectures en cours">
      <svg className="window-jungle" viewBox={desktop ? "0 0 1200 460" : "0 0 430 460"} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {desktop ? <>
          <circle cx="850" cy="170" r="92" fill="var(--j-sun)" />
          <path d="M0 360Q200 260 420 320T860 270T1200 310V460H0Z" fill="var(--j-4)" />
          <g className="sway-slow"><Plant name="palm" x={640} y={470} rotate={-8} scale={1.500} fill="var(--j-3)" /><Plant name="palm" x={1010} y={480} rotate={10} scale={1.750} fill="var(--j-3)" flip /><Plant name="palm" x={330} y={480} rotate={-4} scale={1.200} fill="var(--j-3)" /></g>
          <g className="sway"><Plant name="banana" x={1120} y={500} rotate={-20} scale={2.100} fill="var(--j-2)" /><Plant name="banana" x={1190} y={520} rotate={8} scale={2.100} flip fill="var(--j-2)" /><Plant name="banana" x={20} y={520} rotate={12} scale={1.900} fill="var(--j-2)" /></g>
          <Plant name="fern" x={760} y={490} rotate={16} scale={1.200} fill="var(--j-1)" /><Plant name="fern" x={560} y={490} rotate={-22} scale={1.100} fill="var(--j-1)" />
          <Plant name="monstera" x={1010} y={470} rotate={-22} scale={1.050} fill="var(--j-1)" /><Plant name="monstera" x={1150} y={440} rotate={-40} scale={1.250} fill="var(--j-0)" />
          <Plant name="fern" x={900} y={-30} rotate={168} scale={1} fill="var(--j-0)" /><Plant name="palm" x={1220} y={-20} rotate={222} scale={1.500} fill="var(--j-0)" />
        </> : <>
          <circle cx="352" cy="222" r="60" fill="var(--j-sun)" />
          <path d="M0 340Q110 270 220 310T430 280V460H0Z" fill="var(--j-4)" />
          <g className="sway-slow"><Plant name="palm" x={210} y={470} rotate={-6} scale={1.350} fill="var(--j-3)" /><Plant name="palm" x={360} y={480} rotate={8} scale={1.500} flip fill="var(--j-3)" /></g>
          <g className="sway"><Plant name="banana" x={410} y={490} rotate={-14} scale={1.600} fill="var(--j-2)" /><Plant name="banana" x={10} y={500} rotate={16} scale={1.400} fill="var(--j-2)" /></g>
          <Plant name="fern" x={130} y={470} rotate={-12} scale={1} fill="var(--j-1)" /><Plant name="monstera" x={400} y={440} rotate={-34} scale={0.950} fill="var(--j-0)" />
          <defs><linearGradient id="brume" x2="0" y2="1"><stop offset=".45" stopColor="var(--j-sky)" stopOpacity=".88" /><stop offset="1" stopColor="var(--j-sky)" stopOpacity="0" /></linearGradient></defs>
          <rect y="-200" width="430" height="440" fill="url(#brume)" />
          <Plant name="fern" x={420} y={-24} rotate={206} scale={0.900} fill="var(--j-0)" />
        </>}
      </svg>
      <span className="window-frame" aria-hidden="true" />
      <div className="window-text">
        <p className="aside">{today}</p>
        <h1>{greeting()}{name ? `, ${name}` : ""}</h1>
        <p>{books.length ? `${plural(books.length, "livre ouvert", "livres ouverts")} sur le rebord de la fenêtre.` : "Aucun livre ouvert pour l’instant."}</p>
      </div>
      <div className="sill">
        {shown.map((b) => (
          <a key={b.id} href={`#/livre/${b.id}`} className="sill-book" style={{ height: `${Math.round((bookDimensions(b).height / 240) * 100)}%` }} aria-label={`${b.title}, ${authorsLabel(b.authors)}`}><Cover book={b} /></a>
        ))}
      </div>
    </section>
  );
}

const Row = ({ title, href, more, books }: { title: string; href: string; more: string; books: Book[] }) => (
  <section className="shelf-row">
    <header><h2>{title}</h2><a href={href}>{more}</a></header>
    <div className="strip">{books.map((b) => <BookTile key={b.id} book={b} />)}</div>
  </section>
);

export default function Home() {
  const { lib, byId, prefs, openAdd } = useApp();
  const year = new Date().getFullYear();
  const data = useMemo(() => {
    const shelf = shelved(lib.books);
    const by = (f: (b: Book) => number, books = shelf) => [...books].sort((a, b) => f(b) - f(a));
    const finished = lib.readingSessions.filter((s) => s.state === "finished" && s.endDate).sort((a, b) => b.endDate!.localeCompare(a.endDate!));
    const passages = lib.quotes.filter((q) => q.text.length > 12);
    // Sélection du jour : un coup de cœur ou un livre très aimé, stable pendant la journée.
    const day = hash(isoDate());
    const loved = shelf.filter((b) => (b.favorite || (b.rating ?? 0) >= 4) && b.status !== "reading").sort((a, b) => (a.id < b.id ? -1 : 1));
    return {
      reading: by((b) => b.updatedAt).filter((b) => b.status === "reading"),
      latest: by((b) => b.createdAt).filter((b) => b.owned).slice(0, 12),
      wishes: by((b) => b.createdAt, lib.books.filter(isWish)).slice(0, 12),
      finished: finished.slice(0, 5),
      favorites: by((b) => b.rating ?? 0).filter((b) => b.favorite).slice(0, 12),
      quote: passages.length ? passages.sort((a, b) => (a.id < b.id ? -1 : 1))[day % passages.length]! : null,
      pick: loved.length ? loved[day % loved.length]! : null,
      report: yearReport(lib, year),
      stats: computeStats(lib),
      lists: lib.lists.filter((l) => l.visibility === "home").slice(0, 4),
    };
  }, [lib, year]);
  const pickReview = data.pick ? lib.reviews.filter((r) => r.bookId === data.pick!.id && !r.hidden && r.text).sort((a, b) => b.date.localeCompare(a.date))[0] : undefined;

  return (
    <div className="home">
      <Window books={data.reading} name={prefs.displayName} />
      {!lib.books.length && (
        <Empty plant="monstera" title="Les étagères attendent leur premier livre">
          <p>Cherchez un titre, scannez un code-barres, ou écrivez simplement le nom de l’ouvrage.</p>
          <div className="row"><Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter un livre</Button><a className="btn btn-plain" href="#/reglages?section=sauvegarde">Restaurer une sauvegarde</a></div>
        </Empty>
      )}
      {data.latest.length > 0 && <Row title="Derniers arrivés" href="#/bibliotheque" more="Toute la bibliothèque" books={data.latest} />}
      {data.wishes.length > 0 && <Row title="Mes envies" href="#/envies" more="Toutes les envies" books={data.wishes} />}

      {lib.books.length > 0 && <BookIdeas />}

      {(data.quote || data.pick) && (
        <div className="spread">
          {data.quote && (
            <figure className="spread-quote">
              <blockquote>{data.quote.text.length > 320 ? `${data.quote.text.slice(0, 320)}…` : data.quote.text}</blockquote>
              <figcaption><a href={`#/livre/${data.quote.bookId}?onglet=carnet`}>{byId.get(data.quote.bookId)?.title}</a>{data.quote.page && `, p. ${data.quote.page}`}</figcaption>
            </figure>
          )}
          {data.pick && (
            <article className="spread-pick">
              <a href={`#/livre/${data.pick.id}`} tabIndex={-1} aria-hidden="true"><Cover book={data.pick} /></a>
              <div>
                <p className="aside">À rouvrir aujourd’hui</p>
                <h2><a href={`#/livre/${data.pick.id}`}>{data.pick.title}</a></h2>
                <p>{authorsLabel(data.pick.authors)}</p>
                <Stars value={data.pick.rating} />
                {pickReview && <p className="excerpt">{pickReview.text}</p>}
              </div>
            </article>
          )}
        </div>
      )}

      {data.finished.length > 0 && (
        <div className="columns">
          <section>
            <header className="section-head"><h2>Livres refermés</h2><a href="#/journal">Le journal</a></header>
            <ol className="closed">
              {data.finished.map((s) => { const b = byId.get(s.bookId)!; return (
                <li key={s.id}><a href={`#/livre/${b.id}`}><Cover book={b} /><span><strong>{b.title}</strong><small>{authorsLabel(b.authors)}</small></span><span className="closed-side"><Stars value={s.rating ?? b.rating} size={13} /><small>{formatDate(s.endDate)}</small></span></a></li>
              ); })}
            </ol>
          </section>
          <section className="almanac">
            <header className="section-head"><h2>L’année {year}</h2><a href={`#/statistiques/${year}`}>Le bilan</a></header>
            <p className="almanac-text">
              {data.report.readings
                ? <><b>{plural(data.report.readings, "lecture achevée", "lectures achevées")}</b>{data.report.pages > 0 && <>, soit <b>{plural(data.report.pages, "page")}</b></>}{data.report.average !== null && <>, notées <b>{formatRating(data.report.average)}</b> en moyenne</>}.</>
                : "Aucune lecture achevée pour l’instant."}
              {data.report.authors[0] && data.report.authors[0].value > 1 && <> Auteur le plus fréquenté : <b>{data.report.authors[0].label}</b>.</>}
            </p>
            {data.report.readings > 0 && <Columns label={`Lectures de ${year}, mois par mois`} data={data.report.months.map((value, i) => ({ label: "JFMAMJJASOND"[i]! + "\u200b".repeat(i), full: new Date(year, i, 15).toLocaleDateString("fr-FR", { month: "long" }), value }))} unit={["lecture", "lectures"]} />}
            <p className="hint">Depuis le début : {plural(data.stats.read, "livre lu", "livres lus")}{data.stats.averageRating !== null && `, note moyenne ${formatRating(data.stats.averageRating)}`}{data.stats.genres[0] && `, surtout ${data.stats.genres[0].label.toLocaleLowerCase("fr")}`}.</p>
            {prefs.yearlyGoal && <p className="goal"><progress max={prefs.yearlyGoal} value={Math.min(prefs.yearlyGoal, data.report.readings)} />{data.report.readings} sur {prefs.yearlyGoal}</p>}
          </section>
        </div>
      )}

      {data.favorites.length > 0 && <Row title="Coups de cœur" href="#/classements" more="Les classements" books={data.favorites} />}
      {data.lists.length > 0 && (
        <section>
          <header className="section-head"><h2>Listes favorites</h2><a href="#/classements?onglet=listes">Toutes les listes</a></header>
          <div className="list-cards">{data.lists.map((l) => { const books = listBooks(l, lib.books, lib); return (
            <a key={l.id} href={`#/liste/${l.id}`} className="list-card">
              <span className="fan">{books.slice(0, 4).map((b) => <Cover key={b.id} book={b} />)}</span>
              <strong>{l.name}</strong><small>{plural(books.length, "livre")}</small>
            </a>
          ); })}</div>
        </section>
      )}
    </div>
  );
}
