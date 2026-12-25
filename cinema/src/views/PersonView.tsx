import { useEffect, useMemo, useState } from "react";
import type { Title } from "../../../src/domain/screen";
import { isoDate, normalize, plural } from "../../../src/domain/text";
import { Chip, Empty, IconButton, useProgressive } from "../../../src/ui/kit";
import { back } from "../../../src/ui/router";
import { person, tmdbKey, type Person, type Work } from "../data/catalog";
import { isSeen, share, sortTitles } from "../domain/logic";
import { useCinema } from "../store";
import { Tile } from "../ui/poster";
import { sameTitle } from "./AddTitle";
import { FoundTile } from "./FoundTile";

const TABS = [["directed", "Réalisation"], ["played", "Interprétation"], ["written", "Écriture"]] as const;
/** Filmographie d'un cinéaste ou d'un interprète, avec ce qu'on en a vu. Sans clé TMDB : ce que la collection en connaît. */
export default function PersonView({ who }: { who: string }) {
  const { titles, prefs } = useCinema(), key = !!tmdbKey(prefs.tmdbKey);
  const [p, setP] = useState<Person | null | undefined>(key ? undefined : null);
  const [tab, setTab] = useState<(typeof TABS)[number][0] | null>(null);
  const [only, setOnly] = useState<"all" | "seen" | "unseen">("all");
  const [long, setLong] = useState(false);
  useEffect(() => { let alive = true; void person(who, prefs.tmdbKey).catch(() => null).then((x) => alive && setP(x)); return () => { alive = false; }; }, [who, prefs.tmdbKey]);
  const name = p?.name ?? (/^\d+$/.test(who) ? "" : who);
  const mine = useMemo(() => { const n = normalize(name); return n ? sortTitles(titles.filter((t) => [...t.people, ...t.cast].some((x) => normalize(x) === n)), "year", "desc") : []; }, [titles, name]);
  const tabs = p ? TABS.filter(([k]) => p[k].length) : [];
  // Le métier principal d'abord : celui où la personne a le plus travaillé, la réalisation l'emportant dès quelques films.
  const first = p && (p.directed.length >= 3 || p.directed.length >= p.played.length ? "directed" : p.played.length ? "played" : tabs[0]?.[0]), current = tab ?? (first || null);
  const works: { w: Work; have?: Title }[] = useMemo(() => (p && current ? p[current].map((w) => ({ w, have: sameTitle(titles, w) })) : []), [p, current, titles]);
  const today = isoDate(), out = works.filter((x) => x.w.date && x.w.date <= today), seen = out.filter((x) => x.have && isSeen(x.have)).length;
  const visible = works.filter((x) => only === "all" || (only === "seen") === !!(x.have && isSeen(x.have)));
  const { shown, sentinel } = useProgressive(visible.length, 48, `${current}${only}`);
  if (p === undefined) return <div className="view-loading" />;
  if (!p && !mine.length) return <Empty plant="fig" title={name || "Personne introuvable"}><p>{key ? "Le catalogue ne répond pas ou ne connaît pas cette personne." : "Les filmographies demandent la clé TMDB gratuite."}</p>{!key && <a className="btn btn-plain" href="#/reglages?section=catalogue">Ajouter la clé</a>}</Empty>;
  return (
    <article className="person">
      <IconButton icon="back" label="Retour" onClick={() => back("collection")} />
      <header className="person-head">
        {p?.photo && <img src={p.photo} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}
        <div><h1>{name}</h1>{p?.life && <p className="facts">{p.life}</p>}
          {p?.bio && <p className="description">{long || p.bio.length < 320 ? p.bio : `${p.bio.slice(0, 280).replace(/\s\S*$/, "")}… `}{p.bio.length >= 320 && <button type="button" className="inline-btn" onClick={() => setLong(!long)}>{long ? "Réduire" : "Lire la suite"}</button>}</p>}</div>
      </header>
      {p && current ? <>
        <div className="person-seen"><p><b>{share(seen, out.length)} %</b> {seen} {seen > 1 ? "titres vus" : "titre vu"} sur {out.length}</p><progress max={out.length || 1} value={seen} aria-label="Part de la filmographie déjà vue" /></div>
        <div className="toolbar-row">{tabs.length > 1 && <div className="chips" role="group" aria-label="Métier">{tabs.map(([k, l]) => <Chip key={k} on={k === current} onClick={() => setTab(k)}>{l} ({p[k].length})</Chip>)}</div>}
          <select className="input input-auto" aria-label="Afficher" value={only} onChange={(e) => setOnly(e.target.value as typeof only)}><option value="all">Tout</option><option value="unseen">Pas encore vus</option><option value="seen">Déjà vus</option></select></div>
        <div className="grid">{visible.slice(0, shown).map(({ w }) => <FoundTile key={`${w.kind}${w.tmdbId}`} found={w} note={[w.year ?? "À venir", w.role].filter(Boolean).join(", ")} />)}</div>{sentinel}
      </> : <><p className="hint">{plural(mine.length, "titre")} dans votre collection. {!key && <>La filmographie complète demande la <a href="#/reglages?section=catalogue">clé TMDB gratuite</a>.</>}</p><div className="grid">{mine.map((t) => <Tile key={t.id} title={t} />)}</div></>}
    </article>
  );
}
