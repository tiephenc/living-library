import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Book, Collection, Filters, Preferences, SortKey } from "../domain/types";
import { bookDimensions, packShelves } from "../domain/dimensions";
import { activeFilterCount, filterBooks, isWish, shelved, sortBooks } from "../domain/filters";
import { authorsLabel, languageName, plural, SORT_LABELS, STATUS_LABELS } from "../domain/text";
import { createCollection, change, deleteCollection, savePrefs } from "../data/actions";
import { BookTile, Cover, Flat, Spine } from "../ui/book";
import { Button, Empty, Field, IconButton, PageHead, Segmented, Sheet, Stars, useMedia, useProgressive } from "../ui/kit";
import { Icon } from "../ui/icons";
import { Plant, plantAt, PLANT_NAMES } from "../ui/flora";
import { go } from "../ui/router";
import { useApp } from "../ui/store";
import { FilterPanel } from "./FilterPanel";
import { QuickPanel } from "./BookView";

type View = Preferences["libraryView"];
const SHELVED = [{ value: "shelves", label: "Étagères", icon: "shelf" }, { value: "collections", label: "Collections", icon: "leaf" }] as const;

export default function LibraryView({ collectionId, wishes = false }: { collectionId?: string; wishes?: boolean }) {
  const { lib, prefs, index, openAdd, confirm, toast } = useApp();
  const wide = useMedia("(min-width: 1240px)");
  const [filters, setFilters] = useState<Filters>({});
  const [panel, setPanel] = useState(false);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const collection = collectionId ? lib.collections.find((c) => c.id === collectionId) : undefined;
  // Les envies ne se rangent ni sur les étagères ni en collections : couvertures ou liste seulement.
  const view: View = (collectionId && prefs.libraryView === "collections") || (wishes && prefs.libraryView !== "list") ? "grid" : prefs.libraryView;
  // Une collection montre tout ce qu'on y a mis soi-même, envies comprises.
  const pool = useMemo(() => (collectionId ? lib.books : wishes ? lib.books.filter(isWish) : shelved(lib.books)), [lib.books, collectionId, wishes]);
  const noun = wishes ? "envie" : "livre", wished = wishes ? 0 : lib.books.filter(isWish).length;
  const query = useDeferredValue(filters.query);
  const books = useMemo(() => {
    const f = { ...filters, query, ...(collectionId ? { collection: collectionId } : {}) };
    return sortBooks(filterBooks(pool, f, lib, index), prefs.librarySort, prefs.libraryDir, lib.readingSessions);
  }, [lib, pool, index, filters, query, collectionId, prefs.librarySort, prefs.libraryDir]);
  const count = activeFilterCount(filters);
  const select = useCallback((id: string) => setSelected((s) => (s === id ? null : id)), []);
  const key = JSON.stringify([filters, prefs.librarySort, prefs.libraryDir, view, collectionId]);

  if (collectionId && !collection) return <Empty title="Cette collection n’existe plus"><a className="btn btn-plain" href="#/bibliotheque">Revenir à la bibliothèque</a></Empty>;
  return (
    <div className={`library ${wide && selected && view !== "shelves" ? "with-panel" : ""}`}>
      <div>
        {collection
          ? <PageHead title={collection.name} note={collection.description || plural(books.length, "livre")}>
              <Button icon="edit" onClick={() => setEditing(true)}>Modifier</Button>
              <IconButton icon="trash" label="Supprimer la collection" onClick={async () => { if (await confirm(`Supprimer la collection « ${collection.name} » ? Les livres restent dans la bibliothèque.`, "Supprimer")) { await deleteCollection(collection.id); toast("Collection supprimée"); go("bibliotheque"); } }} />
            </PageHead>
          : <PageHead title={wishes ? "Mes envies" : "Bibliothèque"} note={books.length === pool.length ? plural(pool.length, noun) : `${books.length} sur ${plural(pool.length, noun)}`}>
              {wishes ? <a className="btn btn-plain" href="#/bibliotheque">La bibliothèque</a> : wished > 0 && <a className="btn btn-plain" href="#/envies"><Icon name="bookmark" size={18} />{plural(wished, "envie")}</a>}
            </PageHead>}
        <div className="toolbar">
          <label className="search-field"><Icon name="search" size={19} /><input type="search" placeholder="Titre, auteur, note, citation…" aria-label={wishes ? "Rechercher dans mes envies" : "Rechercher dans la bibliothèque"} value={filters.query ?? ""} onChange={(e) => setFilters({ ...filters, query: e.target.value })} /></label>
          <div className="toolbar-row">
            <Segmented<View> label="Présentation" iconsOnly value={view} onChange={(v) => { setSelected(null); void savePrefs({ libraryView: v }); if (v === "collections" && collectionId) go("bibliotheque"); }}
              options={[{ value: "grid", label: "Couvertures", icon: "grid" }, { value: "list", label: "Liste éditoriale", icon: "list" }, ...(wishes ? [] : SHELVED)]} />
            <Button icon="filter" onClick={() => setPanel(true)} aria-label={count ? `Filtres (${count} actifs)` : "Filtres"}><span className="btn-text">Filtres</span>{count > 0 && <b className="count">{count}</b>}</Button>
            <span className="sort"><select aria-label="Trier par" value={prefs.librarySort} onChange={(e) => void savePrefs({ librarySort: e.target.value as SortKey })}>{Object.entries(SORT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <IconButton icon={prefs.libraryDir === "asc" ? "up" : "down"} label={prefs.libraryDir === "asc" ? "Ordre croissant" : "Ordre décroissant"} size={17} onClick={() => void savePrefs({ libraryDir: prefs.libraryDir === "asc" ? "desc" : "asc" })} /></span>
          </div>
        </div>

        {view === "collections" ? <Collections /> : !books.length
          ? <Empty plant="palm" title={pool.length ? "Aucun livre ne correspond" : wishes ? "Aucune envie pour l’instant" : "Rien sur les étagères"}>
              {pool.length ? <><p>Élargissez la recherche ou retirez un filtre.</p><Button onClick={() => setFilters({})}>Tout afficher</Button></> : <>{wishes && <p>Les livres que vous ajoutez « À lire » se retrouvent ici.</p>}<Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter un livre</Button></>}
            </Empty>
          : view === "grid" ? <Grid key={key} books={books} selected={selected} onSelect={wide ? select : undefined} />
          : view === "list" ? <EditorialList key={key} books={books} selected={selected} onSelect={wide ? select : undefined} />
          : <Shelves books={books} />}
      </div>
      {wide && selected && view !== "shelves" && <QuickPanel id={selected} onClose={() => setSelected(null)} />}
      {panel && <Sheet title="Filtres" side onClose={() => setPanel(false)} footer={<><Button onClick={() => setFilters({ query: filters.query })}>Effacer</Button><Button kind="primary" onClick={() => setPanel(false)}>Voir {plural(books.length, noun)}</Button></>}><FilterPanel scope={collectionId ? "all" : wishes ? "wishes" : "library"} value={filters} onChange={setFilters} /></Sheet>}
      {editing && collection && <CollectionEditor collection={collection} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Grid({ books, selected, onSelect }: { books: Book[]; selected: string | null; onSelect?: (id: string) => void }) {
  const { shown, sentinel } = useProgressive(books.length);
  return <><div className="grid">{books.slice(0, shown).map((b) => <BookTile key={b.id} book={b} selected={selected === b.id} onSelect={onSelect} />)}</div>{sentinel}</>;
}

function EditorialList({ books, selected, onSelect }: { books: Book[]; selected: string | null; onSelect?: (id: string) => void }) {
  const { shown, sentinel } = useProgressive(books.length, 50);
  return (
    <>
      <ul className="editorial">
        {books.slice(0, shown).map((b) => (
          <li key={b.id}>
            <a href={`#/livre/${b.id}`} aria-current={selected === b.id || undefined} onClick={onSelect ? (e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); onSelect(b.id); } } : undefined}>
              <Cover book={b} />
              <span className="editorial-main"><strong>{b.title}</strong><span>{authorsLabel(b.authors)}</span>{b.description && <span className="editorial-text">{b.description}</span>}</span>
              <span className="editorial-side"><Stars value={b.rating} /><small>{isWish(b) ? "Envie" : STATUS_LABELS[b.status]}</small></span>
              <span className="editorial-data"><span>{b.publishedDate?.match(/\d{4}/)?.[0] ?? ""}</span><span>{b.pageCount ? `${b.pageCount} p.` : ""}</span><span>{languageName(b.language)}</span><span>{b.genres[0] ?? ""}</span></span>
            </a>
          </li>
        ))}
      </ul>
      {sentinel}
    </>
  );
}

const GROUPS: { value: Preferences["shelfGroup"]; label: string }[] = [
  { value: "none", label: "Sans regroupement" }, { value: "author", label: "Par auteur" }, { value: "genre", label: "Par genre" }, { value: "status", label: "Par statut" }, { value: "language", label: "Par langue" },
];
function Shelves({ books }: { books: Book[] }) {
  const { prefs } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => { const o = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width))); o.observe(ref.current!); return () => o.disconnect(); }, []);
  const scale = width > 800 ? 1 : 0.78;
  const rows = useMemo(() => {
    if (!width) return [];
    const label = (b: Book) => ({ none: "", author: b.authors[0] ?? "Auteur inconnu", genre: b.genres[0] ?? "Sans genre", status: STATUS_LABELS[b.status], language: languageName(b.language) || "Langue inconnue" })[prefs.shelfGroup];
    const groups = new Map<string, Book[]>();
    for (const b of books.filter((x) => x.owned)) groups.set(label(b), [...(groups.get(label(b)) ?? []), b]);
    return [...groups].flatMap(([name, list]) => packShelves(list, width - 36, scale).map((items, i) => ({ name: i === 0 ? name : "", items })));
  }, [books, width, scale, prefs.shelfGroup]);
  const { shown, sentinel } = useProgressive(rows.length, 12, String(rows.length));
  return (
    <>
      <div className="shelf-tools"><select className="input" aria-label="Regrouper les étagères" value={prefs.shelfGroup} onChange={(e) => void savePrefs({ shelfGroup: e.target.value as Preferences["shelfGroup"] })}>{GROUPS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}</select></div>
      <div className="shelves" ref={ref}>
        {rows.slice(0, shown).map((r, i) => {
          const used = r.items.reduce((n, x) => n + x.width + (x.kind === "spine" ? 2 : 14), 0);
          const room = width - 36 - used;
          return (
            <section key={i} className="shelf" style={{ "--h": `${Math.round((22 + Math.max(...r.items.map((x) => (x.kind === "flat" ? 0 : bookDimensions(x.books[0]!).height)), 190)) * scale)}px` } as React.CSSProperties} aria-label={r.name || undefined}>
              {r.name && <h3>{r.name}</h3>}
              <div className="shelf-books">
                {r.items.map((it) => it.kind === "spine" ? <Spine key={it.books[0]!.id} book={it.books[0]!} scale={scale} />
                  : it.kind === "face" ? <a key={it.books[0]!.id} href={`#/livre/${it.books[0]!.id}`} className="facing" style={{ width: it.width, height: bookDimensions(it.books[0]!).height * scale }} aria-label={it.books[0]!.title}><Cover book={it.books[0]!} /></a>
                  : <span key={it.books[0]!.id} className="stack">{[...it.books].reverse().map((b) => <Flat key={b.id} book={b} scale={scale} />)}</span>)}
                {room > 110 && <svg className="shelf-plant" viewBox="-110 -230 220 270" height={Math.min(190, room * 1.1) * (scale + 0.1)} aria-hidden="true"><Plant name={plantAt(i * 5 + 2)} y={-34} fill="var(--leaf)" line="var(--vein-paper)" /><path d="M-34 -38H34L26 38H-26Z" fill="var(--terracotta)" /><path d="M-38 -42H38V-28H-38Z" fill="var(--terracotta-deep)" /></svg>}
              </div>
              <div className="shelf-board" />
            </section>
          );
        })}
      </div>
      {sentinel}
    </>
  );
}

function Collections() {
  const { lib } = useApp();
  const [creating, setCreating] = useState(false);
  const loose = shelved(lib.books).filter((b) => !b.collectionIds.length);
  return (
    <>
      <div className="plates">
        {lib.collections.map((c) => {
          const books = lib.books.filter((b) => b.collectionIds.includes(c.id));
          return (
            <a key={c.id} href={`#/collection/${c.id}`} className="plate" style={{ "--plate": c.color } as React.CSSProperties}>
              <svg viewBox="0 0 300 200" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><Plant name={plantAt(c.plant)} x={214} y={226} rotate={12} scale={1.150} fill="rgba(255,255,255,.17)" line="rgba(255,255,255,.2)" /></svg>
              <span className="plate-text"><strong>{c.name}</strong><small>{plural(books.length, "livre")}</small></span>
              <span className="plate-books">{books.slice(0, 5).map((b) => <Cover key={b.id} book={b} />)}</span>
            </a>
          );
        })}
        <button type="button" className="plate plate-new" onClick={() => setCreating(true)}><Icon name="plus" size={26} />Nouvelle collection</button>
      </div>
      {loose.length > 0 && lib.collections.length > 0 && <section className="shelf-row"><header><h2>Pas encore classés</h2><span>{plural(loose.length, "livre")}</span></header><div className="strip">{loose.slice(0, 30).map((b) => <BookTile key={b.id} book={b} />)}</div></section>}
      {creating && <CollectionEditor onClose={() => setCreating(false)} />}
    </>
  );
}

const COLORS = ["#24402f", "#5b6b3c", "#2f5552", "#7a2e2e", "#4a2536", "#a8553a", "#6b4a2f", "#8a7338", "#39455e"];
export function CollectionEditor({ collection, onClose }: { collection?: Collection; onClose: () => void }) {
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [color, setColor] = useState(collection?.color ?? COLORS[0]!);
  const [plant, setPlant] = useState(collection?.plant ?? 0);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const data = { name: name.trim(), description: description.trim() || null, color, plant };
    if (collection) await change("collections", collection.id, data); else await createCollection(data);
    onClose();
  };
  return (
    <Sheet title={collection ? "Modifier la collection" : "Nouvelle collection"} onClose={onClose} footer={<Button kind="primary" type="submit" form="collection-form">{collection ? "Enregistrer" : "Créer la collection"}</Button>}>
      <form id="collection-form" className="stack-form" onSubmit={save}>
        <Field label="Nom"><input className="input" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Littérature japonaise" /></Field>
        <Field label="Description"><textarea className="input" rows={2} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <fieldset><legend>Couleur</legend><div className="swatches">{COLORS.map((c) => <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Couleur ${c}`} aria-pressed={c === color} onClick={() => setColor(c)} />)}</div></fieldset>
        <fieldset><legend>Planche</legend><div className="swatches">{PLANT_NAMES.map((p, i) => <button key={p} type="button" className="swatch swatch-plant" style={{ background: color }} aria-label={`Plante ${i + 1}`} aria-pressed={i === plant} onClick={() => setPlant(i)}><svg viewBox="-110 -215 220 230"><Plant name={p} fill="#fff9" /></svg></button>)}</div></fieldset>
      </form>
    </Sheet>
  );
}
