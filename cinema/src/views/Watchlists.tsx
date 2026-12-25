import { useMemo, useState } from "react";
import type { Kind, ScreenList, Title } from "../../../src/domain/screen";
import { unique } from "../../../src/domain/filters";
import { plural } from "../../../src/domain/text";
import { change, remove, restore } from "../../../src/data/actions";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Empty, Field, IconButton, PageHead, Segmented, Sheet, Stars, useFlip } from "../../../src/ui/kit";
import { go } from "../../../src/ui/router";
import { createList, toggleInList } from "../data/actions";
import { candidates, draw, duration, KIND, peopleLabel, share } from "../domain/logic";
import { useCinema } from "../store";
import { Poster, Tile } from "../ui/poster";

export default function Watchlists({ listId }: { listId?: string }) {
  const c = useCinema(), { titles, lists, byId, openAdd } = c;
  const [kind, setKind] = useState<Kind | "all">("all");
  const [creating, setCreating] = useState(false);
  const [tonight, setTonight] = useState(false);
  if (listId) { const l = lists.find((x) => x.id === listId); return l ? <ListPage key={l.id} list={l} /> : <Empty title="Cette liste n’existe plus"><a className="btn btn-plain" href="#/watchlists">Voir les watchlists</a></Empty>; }
  const wish = titles.filter((t) => t.status === "watchlist" && (kind === "all" || t.kind === kind)).sort((a, b) => b.createdAt - a.createdAt), total = titles.filter((t) => t.status === "watchlist").length;
  return (
    <>
      <PageHead title="Watchlists" note={total ? `${plural(total, "titre")} à voir` : undefined}>{total > 0 && <Button kind="primary" icon="dice" onClick={() => setTonight(true)}>Que voir ce soir ?</Button>}</PageHead>
      <section>
        <header className="section-head"><h2>Mes listes</h2></header>
        <div className="list-cards">
          {lists.map((l) => { const all = l.titleIds.map((id) => byId.get(id)).filter((t): t is Title => !!t), seen = all.filter((t) => t.status === "watched").length; return (
            <a key={l.id} href={`#/liste/${l.id}`} className="list-card"><span className="fan">{all.slice(0, 4).map((t) => <Poster key={t.id} of={t} />)}</span><strong>{l.name}</strong><small>{plural(all.length, "titre")}{seen > 0 && `, ${share(seen, all.length)} % vus`}</small>{seen > 0 && <progress max={all.length} value={seen} aria-label={`${share(seen, all.length)} % de ${l.name} vus`} />}</a>
          ); })}
          <button type="button" className="plate plate-new" onClick={() => setCreating(true)}><Icon name="plus" />Nouvelle liste</button>
        </div>
      </section>
      <section>
        <header className="section-head"><h2>Tout ce qui est à voir</h2></header>
        <div className="toolbar-row wish-filter"><Segmented<Kind | "all"> label="Type" value={kind} onChange={setKind} options={[{ value: "all", label: "Tout" }, { value: "film", label: "Films" }, { value: "series", label: "Séries" }]} /></div>
        {wish.length ? <div className="grid">{wish.map((t) => <Tile key={t.id} title={t} />)}</div> : <Empty plant="bamboo" title="Rien à voir pour l’instant"><p>Ajoutez les titres dont on vous parle, ils vous attendront ici.</p><Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter un titre</Button></Empty>}
      </section>
      {creating && <ListEditor onClose={() => setCreating(false)} />}
      {tonight && <Tonight onClose={() => setTonight(false)} />}
    </>
  );
}

const LENGTHS = [[0, "Peu importe"], [95, "1 h 35 au plus"], [125, "2 h 05 au plus"]] as const;
function Tonight({ list, onClose }: { list?: ScreenList; onClose: () => void }) {
  const c = useCinema();
  const [kind, setKind] = useState<Kind | "all">("all");
  const [max, setMax] = useState(0);
  const [genre, setGenre] = useState("");
  const [seed, setSeed] = useState(() => Date.now());
  const all = useMemo(() => candidates(c, { list }), [c, list]), pool = candidates(c, { list, kind: kind === "all" ? undefined : kind, maxRuntime: max || undefined, genre: genre || undefined }), t = draw(pool, seed);
  return (
    <Sheet title="Que voir ce soir ?" onClose={onClose} footer={<><Button icon="dice" disabled={pool.length < 2} onClick={() => setSeed((n) => n + 1)}>Autre idée</Button>{t && <Button kind="primary" onClick={() => { onClose(); go(`titre/${t.id}`); }}>Ce sera celui-ci</Button>}</>}>
      <Segmented<Kind | "all"> label="Type" value={kind} onChange={setKind} options={[{ value: "all", label: "Tout" }, { value: "film", label: "Film" }, { value: "series", label: "Série" }]} />
      <div className="chips" role="group" aria-label="Durée">{LENGTHS.map(([m, l]) => <Chip key={m} on={max === m} onClick={() => setMax(m)}>{l}</Chip>)}</div>
      <Field label="Genre"><select className="input" value={genre} onChange={(e) => setGenre(e.target.value)}><option value="">Tous</option>{unique(all.flatMap((x) => x.genres)).map((g) => <option key={g}>{g}</option>)}</select></Field>
      <div aria-live="polite">{t ? <div className="pick" key={t.id}><Poster of={t} big /><div><h3>{t.title}</h3><p>{[KIND[t.kind], peopleLabel(t), duration(t.runtime)].filter(Boolean).join(", ")}</p>{t.overview && <p className="hint">{t.overview.length > 260 ? `${t.overview.slice(0, 260)}…` : t.overview}</p>}</div></div>
        : <p className="hint">Rien ne correspond. {max > 0 && "Les titres sans durée connue sont écartés."}</p>}</div>
    </Sheet>
  );
}

function ListPage({ list }: { list: ScreenList }) {
  const { byId, openAdd, toast } = useCinema();
  const [editing, setEditing] = useState(false);
  const [tonight, setTonight] = useState(false);
  const all = list.titleIds.map((id) => byId.get(id)).filter((t): t is Title => !!t);
  // Dans une watchlist, ce qui est vu descend en bas, sans perdre son rang.
  const shown = list.watchlist ? [...all.filter((t) => t.status !== "watched"), ...all.filter((t) => t.status === "watched")] : all, left = all.filter((t) => t.status !== "watched").length;
  const ref = useFlip(shown.map((t) => t.id).join());
  const move = (id: string, to: Title | undefined) => { if (!to) return; const ids = list.titleIds.filter((x) => x !== id), at = list.titleIds.indexOf(to.id); ids.splice(at, 0, id); void change("screenLists", list.id, { titleIds: ids }); };
  return (
    <div className="list-page">
      <header className="list-hero">{all[0] && <Poster of={all[0]} />}
        <div><a href="#/watchlists" className="aside">{list.watchlist ? "Watchlist" : "Liste"}</a><h1>{list.name}</h1>{list.description && <p>{list.description}</p>}<p className="facts">{plural(all.length, "titre")}{list.watchlist && all.length > 0 && `, ${left ? `${left} à voir` : "tout est vu"}`}</p>{all.length > left && <p className="list-seen"><progress max={all.length} value={all.length - left} aria-label="Part de la liste déjà vue" />{share(all.length - left, all.length)} %</p>}
          <div className="row"><Button kind="primary" icon="plus" onClick={() => openAdd({ listId: list.id })}>Ajouter</Button>{left > 1 && <Button icon="dice" onClick={() => setTonight(true)}>Ce soir</Button>}<IconButton icon="edit" label="Modifier la liste" onClick={() => setEditing(true)} />
            <IconButton icon="pin" filled={list.visibility === "home"} aria-pressed={list.visibility === "home"} label={list.visibility === "home" ? "Retirer du menu" : "Épingler au menu"} onClick={() => void change("screenLists", list.id, { visibility: list.visibility === "home" ? "normal" : "home" })} />
            <IconButton icon="trash" label="Supprimer la liste" onClick={() => { void remove("screenLists", list.id); go("watchlists"); toast("Liste supprimée", { label: "Annuler", run: () => void restore("screenLists", list) }); }} /></div></div>
      </header>
      {!all.length && <Empty plant="bamboo" title="Liste vide"><p>Cherchez un titre, il sera aussi ajouté à votre collection.</p></Empty>}
      <ol className="sortable" ref={ref}>{shown.map((t, i) => { const done = list.watchlist && t.status === "watched", same = shown.filter((x) => (list.watchlist && x.status === "watched") === done), at = same.indexOf(t); return (
        <li key={t.id} data-key={t.id} data-done={done || undefined}><span className="rank-n">{done ? <Icon name="check" size={20} /> : i + 1}</span>
          <a href={`#/titre/${t.id}`}><Poster of={t} /><span className="rank-main"><strong>{t.title}</strong><small>{[peopleLabel(t), duration(t.runtime)].filter(Boolean).join(", ")}</small>{t.rating !== null && <Stars value={t.rating} size={13} />}</span></a>
          <span className="sort-tools"><IconButton icon="up" size={17} label={`Monter ${t.title}`} disabled={at === 0} onClick={() => move(t.id, same[at - 1])} /><IconButton icon="down" size={17} label={`Descendre ${t.title}`} disabled={at === same.length - 1} onClick={() => move(t.id, same[at + 1])} /><IconButton icon="close" size={17} label={`Retirer ${t.title}`} onClick={() => void toggleInList(list.id, t.id)} /></span></li>
      ); })}</ol>
      {editing && <ListEditor list={list} onClose={() => setEditing(false)} />}
      {tonight && <Tonight list={list} onClose={() => setTonight(false)} />}
    </div>
  );
}

function ListEditor({ list, onClose }: { list?: ScreenList; onClose: () => void }) {
  const [name, setName] = useState(list?.name ?? "");
  const [description, setDescription] = useState(list?.description ?? "");
  const [watchlist, setWatchlist] = useState(list?.watchlist ?? true);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = { name: name.trim(), description: description.trim() || null, watchlist };
    if (!d.name) return;
    if (list) await change("screenLists", list.id, d); else go(`liste/${await createList(d)}`);
    onClose();
  };
  return (
    <Sheet title={list ? "Modifier la liste" : "Nouvelle liste"} onClose={onClose} footer={<Button kind="primary" type="submit" form="list-form">{list ? "Enregistrer" : "Créer la liste"}</Button>}>
      <form id="list-form" className="stack-form" onSubmit={save}>
        <Field label="Titre"><input className="input" required maxLength={200} placeholder="À voir avec les amis" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Description"><textarea className="input" rows={2} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <label className="check"><input type="checkbox" checked={watchlist} onChange={(e) => setWatchlist(e.target.checked)} />C’est une watchlist : les titres vus sont cochés et passent en bas</label>
      </form>
    </Sheet>
  );
}
