import { useState } from "react";
import type { Album, MusicList } from "../../../src/domain/music";
import { plural } from "../../../src/domain/text";
import { change, remove, restore } from "../../../src/data/actions";
import { Icon } from "../../../src/ui/icons";
import { Button, Empty, Field, IconButton, PageHead, Sheet, Stars, useFlip } from "../../../src/ui/kit";
import { go } from "../../../src/ui/router";
import { createList, toggleInList } from "../data/actions";
import { byline } from "../domain/logic";
import { useMusic } from "../store";
import { Sleeve } from "../ui/sleeve";

export default function Lists({ listId }: { listId?: string }) {
  const { lists, byId } = useMusic();
  const [creating, setCreating] = useState(false);
  if (listId) { const l = lists.find((x) => x.id === listId); return l ? <ListPage key={l.id} list={l} /> : <Empty title="Cette liste n’existe plus"><a className="btn btn-plain" href="#/listes">Voir les listes</a></Empty>; }
  return (
    <>
      <PageHead title="Listes" note="Un ordre, une humeur, une époque" />
      <div className="list-cards">
        {lists.map((l) => { const all = l.albumIds.map((id) => byId.get(id)).filter((a): a is Album => !!a); return <a key={l.id} href={`#/liste/${l.id}`} className="list-card"><span className="fan">{all.slice(0, 4).map((a) => <Sleeve key={a.id} of={a} />)}</span><strong>{l.name}</strong><small>{plural(all.length, "album")}</small></a>; })}
        <button type="button" className="plate plate-new" onClick={() => setCreating(true)}><Icon name="plus" />Nouvelle liste</button>
      </div>
      {creating && <ListEditor onClose={() => setCreating(false)} />}
    </>
  );
}

function ListPage({ list }: { list: MusicList }) {
  const { byId, openAdd, toast } = useMusic();
  const [editing, setEditing] = useState(false);
  const all = list.albumIds.map((id) => byId.get(id)).filter((a): a is Album => !!a), ref = useFlip(all.map((a) => a.id).join());
  const move = (id: string, to: Album | undefined) => { if (!to) return; const ids = list.albumIds.filter((x) => x !== id); ids.splice(list.albumIds.indexOf(to.id), 0, id); void change("musicLists", list.id, { albumIds: ids }); };
  return (
    <div className="list-page">
      <header className="list-hero">{all[0] && <Sleeve of={all[0]} />}
        <div><a href="#/listes" className="aside">Liste</a><h1>{list.name}</h1>{list.description && <p>{list.description}</p>}<p className="facts">{plural(all.length, "album")}</p>
          <div className="row"><Button kind="primary" icon="plus" onClick={() => openAdd({ listId: list.id })}>Ajouter</Button><IconButton icon="edit" label="Modifier la liste" onClick={() => setEditing(true)} />
            <IconButton icon="pin" filled={list.visibility === "home"} aria-pressed={list.visibility === "home"} label={list.visibility === "home" ? "Retirer du menu" : "Épingler au menu"} onClick={() => void change("musicLists", list.id, { visibility: list.visibility === "home" ? "normal" : "home" })} />
            <IconButton icon="trash" label="Supprimer la liste" onClick={() => { void remove("musicLists", list.id); go("listes"); toast("Liste supprimée", { label: "Annuler", run: () => void restore("musicLists", list) }); }} /></div></div>
      </header>
      {!all.length && <Empty plant="bamboo" title="Liste vide"><p>Cherchez un album, il sera aussi ajouté à votre collection.</p></Empty>}
      <ol className="sortable" ref={ref}>{all.map((a, i) => (
        <li key={a.id} data-key={a.id}><span className="rank-n">{i + 1}</span><a href={`#/album/${a.id}`}><Sleeve of={a} /><span className="rank-main"><strong>{a.title}</strong><small>{byline(a)}</small>{a.rating !== null && <Stars value={a.rating} size={13} />}</span></a>
          <span className="sort-tools"><IconButton icon="up" size={17} label={`Monter ${a.title}`} disabled={i === 0} onClick={() => move(a.id, all[i - 1])} /><IconButton icon="down" size={17} label={`Descendre ${a.title}`} disabled={i === all.length - 1} onClick={() => move(a.id, all[i + 1])} /><IconButton icon="close" size={17} label={`Retirer ${a.title}`} onClick={() => void toggleInList(list.id, a.id)} /></span></li>
      ))}</ol>
      {editing && <ListEditor list={list} onClose={() => setEditing(false)} />}
    </div>
  );
}

function ListEditor({ list, onClose }: { list?: MusicList; onClose: () => void }) {
  const [name, setName] = useState(list?.name ?? "");
  const [description, setDescription] = useState(list?.description ?? "");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const d = { name: name.trim(), description: description.trim() || null };
    if (!d.name) return;
    if (list) await change("musicLists", list.id, d); else go(`liste/${await createList(d)}`);
    onClose();
  };
  return (
    <Sheet title={list ? "Modifier la liste" : "Nouvelle liste"} onClose={onClose} footer={<Button kind="primary" type="submit" form="list-form">{list ? "Enregistrer" : "Créer la liste"}</Button>}>
      <form id="list-form" className="stack-form" onSubmit={save}>
        <Field label="Titre"><input className="input" required maxLength={200} placeholder="Pour les dimanches de pluie" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Description"><textarea className="input" rows={2} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </form>
    </Sheet>
  );
}
