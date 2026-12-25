import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Kind, ScreenSort, WatchStatus } from "../../../src/domain/screen";
import { unique } from "../../../src/domain/filters";
import { formatRating, plural } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Empty, Field, IconButton, PageHead, Segmented, Sheet, useProgressive } from "../../../src/ui/kit";
import { useRoute } from "../../../src/ui/router";
import { savePrefs } from "../data/actions";
import { filterTitles, sortTitles, SORTS, STATUS, type Filters } from "../domain/logic";
import { useCinema } from "../store";
import { Tile } from "../ui/poster";
import { DiscShelf } from "./DiscShelf";
import { Removing } from "./Removing";

const VIEW = "tlc-presentation";
export default function Collection() {
  const { titles, viewings, index, prefs, openAdd } = useCinema();
  const { params } = useRoute();
  const [f, setF] = useState<Filters>({ tag: params.get("tag") ?? undefined });
  const [books, setBooks] = useState(params.has("livres"));
  // Propre à chaque appareil : l'étagère sur l'ordinateur, les affiches sur le téléphone, par exemple.
  const [view, setView] = useState<"grid" | "shelf">(() => (localStorage.getItem(VIEW) === "shelf" ? "shelf" : "grid"));
  const [panel, setPanel] = useState(false), [removing, setRemoving] = useState(false);
  const field = useRef<HTMLInputElement>(null), asked = params.get("chercher");
  useEffect(() => { if (asked) field.current?.focus(); }, [asked]);
  const query = useDeferredValue(f.query);
  const shown = useMemo(() => sortTitles(filterTitles(titles, { ...f, query }, index).filter((t) => !books || t.book), prefs.sort, prefs.dir, viewings), [titles, f, query, index, books, prefs.sort, prefs.dir, viewings]);
  const { shown: n, sentinel } = useProgressive(shown.length, 72, JSON.stringify([f, books, prefs.sort, prefs.dir]));
  const count = [f.status, f.genre, f.decade, f.minRating, f.favorite, f.tag, f.disc, books].filter(Boolean).length;
  const decades = [...new Set(titles.flatMap((t) => (t.year ? [Math.floor(t.year / 10) * 10] : [])))].sort((a, b) => b - a);
  const clear = () => { setF({}); setBooks(false); };
  return (
    <>
      <PageHead title="Films et séries" note={shown.length === titles.length ? plural(titles.length, "titre") : `${shown.length} sur ${plural(titles.length, "titre")}`} />
      <div className="toolbar">
        <label className="search-field"><Icon name="search" size={19} /><input ref={field} type="search" placeholder="Titre, cinéaste, acteur, critique…" aria-label="Rechercher dans la collection" value={f.query ?? ""} onChange={(e) => setF({ ...f, query: e.target.value })} /></label>
        <div className="toolbar-row">
          <Segmented<"grid" | "shelf"> label="Présentation" iconsOnly value={view} onChange={(v) => { setView(v); localStorage.setItem(VIEW, v); }} options={[{ value: "grid", label: "Affiches", icon: "grid" }, { value: "shelf", label: "Étagère à DVD", icon: "shelf" }]} />
          <Segmented<Kind | "all"> label="Type" value={f.kind ?? "all"} onChange={(k) => setF({ ...f, kind: k === "all" ? undefined : k })} options={[{ value: "all", label: "Tout" }, { value: "film", label: "Films" }, { value: "series", label: "Séries" }]} />
          <Button icon="filter" onClick={() => setPanel(true)} aria-label={count ? `Filtres (${count} actifs)` : "Filtres"}><span className="btn-text">Filtres</span>{count > 0 && <b className="count">{count}</b>}</Button>
          {view === "grid" && shown.length > 0 && <Button icon="trash" onClick={() => setRemoving(true)} aria-label="Supprimer des titres"><span className="btn-text">Supprimer</span></Button>}
          <span className="sort"><select aria-label="Trier par" value={prefs.sort} onChange={(e) => void savePrefs({ sort: e.target.value as ScreenSort })}>{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><IconButton icon={prefs.dir === "asc" ? "up" : "down"} label={prefs.dir === "asc" ? "Ordre croissant" : "Ordre décroissant"} size={17} onClick={() => void savePrefs({ dir: prefs.dir === "asc" ? "desc" : "asc" })} /></span>
        </div>
      </div>
      {!shown.length ? <Empty plant="palm" title={titles.length ? "Aucun titre ne correspond" : "La collection est vide"}>{titles.length ? <><p>Élargissez la recherche, ou ajoutez ce titre.</p><div className="row"><Button onClick={clear}>Tout afficher</Button>{f.query && <Button kind="primary" icon="plus" onClick={() => openAdd({ text: f.query })}>Ajouter « {f.query} »</Button>}</div></> : <Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter un titre</Button>}</Empty>
        : view === "shelf" ? <DiscShelf titles={shown} />
        : <><div className="grid">{shown.slice(0, n).map((t) => <Tile key={t.id} title={t} />)}</div>{sentinel}</>}
      {removing && <Removing titles={shown} onClose={() => setRemoving(false)} />}
      {panel && (
        <Sheet title="Filtres" side onClose={() => setPanel(false)} footer={<><Button onClick={clear}>Effacer</Button><Button kind="primary" onClick={() => setPanel(false)}>Voir {plural(shown.length, "titre")}</Button></>}>
          <div className="filters">
            <fieldset><legend>Statut</legend><div className="chips">{(Object.keys(STATUS) as WatchStatus[]).map((s) => <Chip key={s} on={f.status === s} onClick={() => setF({ ...f, status: f.status === s ? undefined : s })}>{STATUS[s]}</Chip>)}</div></fieldset>
            <Field label="Genre"><select className="input" value={f.genre ?? ""} onChange={(e) => setF({ ...f, genre: e.target.value || undefined })}><option value="">Tous</option>{unique(titles.flatMap((t) => t.genres)).map((g) => <option key={g}>{g}</option>)}</select></Field>
            <div className="form-grid"><Field label="Décennie"><select className="input" value={f.decade ?? ""} onChange={(e) => setF({ ...f, decade: Number(e.target.value) || undefined })}><option value="">Toutes</option>{decades.map((d) => <option key={d} value={d}>Années {d}</option>)}</select></Field>
              <Field label="Note minimale"><select className="input" value={f.minRating ?? ""} onChange={(e) => setF({ ...f, minRating: Number(e.target.value) || undefined })}><option value="">Toutes</option>{[5, 4.5, 4, 3.5, 3, 2].map((r) => <option key={r} value={r}>{formatRating(r)} et plus</option>)}</select></Field></div>
            <Field label="Tag"><select className="input" value={f.tag ?? ""} onChange={(e) => setF({ ...f, tag: e.target.value || undefined })}><option value="">Tous</option>{unique(titles.flatMap((t) => t.tags)).map((g) => <option key={g}>{g}</option>)}</select></Field>
            <div className="checks"><label><input type="checkbox" checked={!!f.favorite} onChange={(e) => setF({ ...f, favorite: e.target.checked || undefined })} />Coups de cœur seulement</label><label><input type="checkbox" checked={!!f.disc} onChange={(e) => setF({ ...f, disc: e.target.checked || undefined })} />Que je possède en disque</label><label><input type="checkbox" checked={books} onChange={(e) => setBooks(e.target.checked)} />Tirés d’un livre de ma bibliothèque</label></div>
          </div>
        </Sheet>
      )}
    </>
  );
}
