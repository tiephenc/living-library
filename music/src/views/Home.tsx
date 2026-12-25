import { useEffect, useMemo, useState } from "react";
import type { Album } from "../../../src/domain/music";
import { formatDate, isoDate, plural } from "../../../src/domain/text";
import { remove } from "../../../src/data/actions";
import { Plant } from "../../../src/ui/flora";
import { Icon } from "../../../src/ui/icons";
import { Button, Empty, Stars, useDesktop } from "../../../src/ui/kit";
import { savePrefs, spin } from "../data/actions";
import { knownName } from "../data/links";
import { artistLabel, computeStats, MEDIUM, pickRecord, type Shelved } from "../domain/logic";
import { useMusic } from "../store";
import { AlbumIdeas } from "./AlbumIdeas";
import { Disc, RecordTile, Sleeve, Tile } from "../ui/sleeve";

const greeting = () => { const h = new Date().getHours(); return h < 5 ? "Encore une face ?" : h < 12 ? "Bonjour" : h < 18 ? "Bon après‑midi" : "Bonsoir"; };

/** La platine, vue de dessus, posée devant la jungle. Le disque tourne dès qu'il est écouté. */
function Turntable({ item, name, note, onNext }: { item: Shelved | null; name: string | null; note: string; onNext?: () => void }) {
  const { listens, toast, openAdd } = useMusic(), desktop = useDesktop();
  const playing = !!item && listens.some((l) => l.recordId === item.record.id && l.date === isoDate());
  const play = async () => { const id = await spin(item!.record); toast(`« ${item!.album.title} » est au journal d’aujourd’hui`, { label: "Annuler", run: () => void remove("musicListens", id) }); };
  return (
    <section className="listening" aria-label="Le disque du jour">
      <svg className="window-jungle" viewBox={desktop ? "0 0 1200 460" : "0 0 430 640"} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {desktop ? <><g className="sway-slow"><Plant name="banana" x={70} y={500} rotate={-12} scale={1.700} fill="var(--j-3)" /><Plant name="bamboo" x={400} y={500} rotate={5} scale={1.700} fill="var(--j-3)" /></g><Plant name="monstera" x={230} y={500} rotate={10} scale={0.950} fill="var(--j-2)" /><Plant name="fern" x={520} y={490} rotate={-14} scale={1.050} fill="var(--j-1)" /></>
          : <><g className="sway-slow"><Plant name="banana" x={20} y={400} rotate={-18} scale={1.500} fill="var(--j-3)" /><Plant name="bamboo" x={400} y={400} rotate={14} scale={1.700} fill="var(--j-3)" /></g></>}
      </svg>
      <div className="listening-text">
        <p className="aside">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1>{greeting()}{name ? `, ${name}` : ""}</h1>
        <p>{note}</p>
        {item && <div className="listening-now"><a href={`#/album/${item.album.id}`}><strong>{item.album.title}</strong><span>{artistLabel(item.album)}</span></a>
          <div className="row">{playing ? <span className="playing"><Icon name="check" size={18} />Écouté aujourd’hui</span> : <Button kind="primary" icon="disc" onClick={() => void play()}>Je l’écoute</Button>}{onNext && <Button icon="dice" onClick={onNext}>Un autre</Button>}</div></div>}
        {!item && <div className="row"><Button kind="primary" icon="plus" onClick={() => openAdd({ start: "owned" })}>Ajouter un vinyle</Button></div>}
      </div>
      <div className="deck" data-playing={playing || undefined}>
        <span className="platter">{item && <Disc key={item.record.id} tint={item.record.tint} album={item.album} />}</span>
        <svg className="tonearm" viewBox="0 0 100 200" aria-hidden="true"><circle cx="72" cy="26" r="20" fill="var(--deck-metal-2)" /><circle cx="72" cy="26" r="12" fill="var(--deck-metal)" /><g className="arm"><path d="M72 4v46q0 14-6 26l-22 62" fill="none" stroke="var(--deck-metal)" strokeWidth="5" strokeLinecap="round" /><path d="m47 132-13 32 11 5 13-32z" fill="var(--deck-ink)" /><rect x="65" y="0" width="14" height="13" rx="3" fill="var(--deck-ink)" /></g></svg>
        <span className="deck-knobs" aria-hidden="true"><i /><i /></span>
      </div>
    </section>
  );
}

const Row = ({ title, href, more, children }: { title: string; href: string; more: string; children: React.ReactNode }) => <section className="shelf-row"><header><h2>{title}</h2><a href={href}>{more}</a></header><div className="strip">{children}</div></section>;
const tiles = (albums: Album[]) => albums.map((a) => <Tile key={a.id} album={a} />);

export default function Home() {
  const c = useMusic(), { albums, listens, shelf, wanted, byId, prefs, openAdd, uid } = c;
  const [seed, setSeed] = useState(() => Number(isoDate().replace(/-/g, "")));
  const year = new Date().getFullYear();
  // Le prénom choisi dans The Living Library est repris, s'il est connu de cet appareil.
  useEffect(() => { if (prefs.displayName === null && prefs.rev === 0) void knownName(uid).then((n) => { if (n) void savePrefs({ displayName: n }); }).catch(() => {}); }, [uid]);
  const d = useMemo(() => {
    const by = (f: (a: Album) => number) => [...albums].sort((a, b) => f(b) - f(a));
    return {
      wish: by((a) => a.createdAt).filter((a) => a.status === "wishlist").slice(0, 14), loved: by((a) => a.rating ?? 0).filter((a) => a.favorite).slice(0, 14), linked: albums.filter((a) => a.film || a.book).slice(0, 14),
      recent: [...listens].filter((l) => l.date).sort((a, b) => b.date!.localeCompare(a.date!) || b.createdAt - a.createdAt).slice(0, 5), stats: computeStats(c, year), fresh: [...shelf].sort((a, b) => b.record.createdAt - a.record.createdAt).slice(0, 14),
    };
  }, [albums, listens, shelf, year]);
  // Le tirage ne bouge pas quand l'écoute du jour s'ajoute : il ne dépend que de la graine et de la collection.
  const vinyl = useMemo(() => shelf.filter((x) => x.record.state === "owned"), [shelf]), today = useMemo(() => pickRecord(vinyl, listens.filter((l) => l.date !== isoDate()), seed), [vinyl.map((x) => x.record.id).join(), seed]);
  const item = today && vinyl.find((x) => x.record.id === today.record.id) || null, s = d.stats, lent = shelf.filter((x) => x.record.state === "lent");
  return (
    <div className="home">
      <Turntable item={item} name={prefs.displayName} note={item ? "Celui-ci n’a pas tourné depuis un moment." : "La platine attend son premier disque."} onNext={vinyl.length > 1 ? () => setSeed((n) => n + 1) : undefined} />
      {!albums.length && <Empty plant="bamboo" title="Commencez par un album que vous aimez"><p>Cherchez-le par son nom, scannez le code-barres d’un vinyle, ou reprenez votre collection Discogs.</p><div className="row"><Button kind="primary" icon="plus" onClick={() => openAdd({ start: "listened" })}>Ajouter un album</Button><a className="btn btn-plain" href="#/echanges">Importer de Discogs</a></div></Empty>}
      {d.wish.length > 0 && <Row title="À écouter" href="#/albums?statut=wishlist" more="Tous les albums à écouter">{tiles(d.wish)}</Row>}
      <AlbumIdeas />
      {(d.recent.length > 0 || s.listens > 0) && (
        <div className="columns">
          <section><header className="section-head"><h2>Dernières écoutes</h2><a href="#/journal">Le journal</a></header>
            <ol className="closed">{d.recent.map((l) => { const a = byId.get(l.albumId)!; return <li key={l.id}><a href={`#/album/${a.id}`}><Sleeve of={a} /><span><strong>{a.title}</strong><small>{artistLabel(a)}{l.on && `, ${MEDIUM[l.on].toLowerCase()}`}</small></span><span className="closed-side"><Stars value={l.rating} size={13} /><small>{formatDate(l.date)}</small></span></a></li>; })}</ol></section>
          <section className="almanac"><header className="section-head"><h2>L’année {year}</h2><a href={`#/statistiques/${year}`}>Le bilan</a></header>
            <p className="almanac-text"><b>{plural(s.albums.length, "album")}</b> en <b>{plural(s.listens, "écoute")}</b>{s.minutes > 60 && <>, soit <b>{plural(Math.round(s.minutes / 60), "heure")}</b> de musique</>}.</p>
            {prefs.yearlyGoal && <p className="goal"><progress max={prefs.yearlyGoal} value={Math.min(prefs.yearlyGoal, s.albums.length)} aria-label="Objectif de l’année" />{s.albums.length} albums sur {prefs.yearlyGoal}</p>}</section>
        </div>
      )}
      {d.fresh.length > 0 && <Row title="Derniers disques rangés" href="#/vinyles" more="Toute la collection">{d.fresh.map((x) => <RecordTile key={x.record.id} {...x} />)}</Row>}
      {wanted.length > 0 && <Row title="Disques recherchés" href="#/vinyles?vue=wanted" more="La liste">{wanted.slice(0, 14).map((x) => <RecordTile key={x.record.id} {...x} />)}</Row>}
      {lent.length > 0 && <section><header className="section-head"><h2>Chez les autres</h2><a href="#/vinyles?vue=lent">Disques prêtés</a></header><ol className="closed">{lent.map(({ record: r, album: a }) => <li key={r.id}><a href={`#/album/${a.id}`}><Sleeve of={a} /><span><strong>{a.title}</strong><small>{artistLabel(a)}</small></span><span className="closed-side"><small>{r.lentTo}</small><small>{formatDate(r.lentOn)}</small></span></a></li>)}</ol></section>}
      {d.loved.length > 0 && <Row title="Coups de cœur" href="#/classements" more="Les classements">{tiles(d.loved)}</Row>}
      {d.linked.length > 0 && <Row title="Venus d’un livre ou d’un film" href="#/albums?lies=1" more="Tous ces albums">{tiles(d.linked)}</Row>}
    </div>
  );
}
