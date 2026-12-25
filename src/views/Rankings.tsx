import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, BookList, SmartRules, SortKey } from "../domain/types";
import { listBooks, sortBooks, activeFilterCount, shelved } from "../domain/filters";
import { yearReport } from "../domain/stats";
import { authorsLabel, formatRating, languageName, plural, SORT_LABELS } from "../domain/text";
import { change, createList, remove, restore, toggleInList } from "../data/actions";
import { Cover } from "../ui/book";
import { Button, Chip, Empty, Field, IconButton, PageHead, Segmented, Sheet, Stars, useFlip, useProgressive } from "../ui/kit";
import { Icon } from "../ui/icons";
import { go, useRoute } from "../ui/router";
import { useApp } from "../ui/store";
import { FilterPanel } from "./FilterPanel";
import { BookPicker } from "./Journal";

export default function Rankings({ listId }: { listId?: string }) {
  const { lib } = useApp();
  const route = useRoute();
  const [tab, setTab] = useState<"auto" | "listes">(route.params.get("onglet") === "listes" ? "listes" : "auto");
  if (listId) { const list = lib.lists.find((l) => l.id === listId); return list ? <ListPage key={listId} list={list} /> : <Empty title="Cette liste n’existe plus"><a className="btn btn-plain" href="#/classements">Voir les classements</a></Empty>; }
  return (
    <>
      <PageHead title="Classements" />
      <Segmented label="Type de classement" value={tab} onChange={setTab} options={[{ value: "auto", label: "Palmarès" }, { value: "listes", label: `Mes listes${lib.lists.length ? ` ${lib.lists.length}` : ""}` }]} />
      {tab === "auto" ? <Automatic /> : <Lists />}
    </>
  );
}

const AUTO = [
  ["best", "Mes meilleurs livres"], ["worst", "Les moins appréciés"], ["year", "Livres de l’année"], ["favorites", "Mes favoris"], ["author", "Par auteur"],
  ["genre", "Par genre"], ["language", "Par langue"], ["pages", "Par nombre de pages"], ["chrono", "Chronologie des parutions"],
] as const;
type AutoKey = (typeof AUTO)[number][0];
function Automatic() {
  const { lib } = useApp();
  const [kind, setKind] = useState<AutoKey>("best");
  const year = new Date().getFullYear();
  const groups = useMemo((): { title: string; books: Book[]; note?: string }[] => {
    const shelf = shelved(lib.books), rated = shelf.filter((b) => b.rating !== null);
    const by = (key: (b: Book) => string[]) => {
      const m = new Map<string, Book[]>();
      for (const b of shelf) for (const k of key(b)) m.set(k, [...(m.get(k) ?? []), b]);
      const mean = (bs: Book[]) => { const r = bs.map((b) => b.rating).filter((x) => x !== null); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null; };
      return [...m].map(([title, bs]) => ({ title, books: sortBooks(bs, "rating", "desc"), mean: mean(bs) }))
        .sort((a, b) => (b.mean ?? 0) - (a.mean ?? 0) || b.books.length - a.books.length)
        .map((g) => ({ ...g, note: `${plural(g.books.length, "livre")}${g.mean !== null ? `, ${formatRating(g.mean)} de moyenne` : ""}` }));
    };
    switch (kind) {
      case "best": return [{ title: "", books: sortBooks(rated, "rating", "desc") }];
      case "worst": return [{ title: "", books: sortBooks(rated, "rating", "asc") }];
      case "year": return [{ title: "", books: yearReport(lib, year).best.map((x) => x.book) }];
      case "favorites": return [{ title: "", books: sortBooks(shelf.filter((b) => b.favorite), "rating", "desc") }];
      case "author": return by((b) => b.authors);
      case "genre": return by((b) => b.genres);
      case "language": return by((b) => (b.language ? [languageName(b.language)] : []));
      case "pages": return [{ title: "", books: sortBooks(shelf.filter((b) => b.pageCount), "pages", "desc") }];
      case "chrono": return [{ title: "", books: sortBooks(shelf.filter((b) => b.publishedDate), "published", "asc") }];
    }
  }, [lib, kind, year]);
  const grouped = kind === "author" || kind === "genre" || kind === "language";
  const total = grouped ? groups.length : groups[0]!.books.length;
  const { shown, sentinel } = useProgressive(total, grouped ? 20 : 50, kind);
  const side = (b: Book) => (kind === "pages" ? <span className="rank-value">{b.pageCount} p.</span> : kind === "chrono" ? <span className="rank-value">{b.publishedDate?.match(/\d{4}/)?.[0]}</span> : <Stars value={b.rating} />);
  return (
    <>
      <div className="chips chips-scroll">{AUTO.map(([k, l]) => <Chip key={k} on={k === kind} onClick={() => setKind(k)}>{k === "year" ? `Livres de ${year}` : l}</Chip>)}</div>
      {!total && <Empty plant="palm" title="Rien à classer ici pour l’instant"><p>{kind === "year" ? `Notez une lecture terminée en ${year} pour ouvrir ce palmarès.` : kind === "favorites" ? "Marquez un livre d’un cœur pour le retrouver ici." : "Notez vos livres ou complétez leurs fiches pour les voir apparaître."}</p></Empty>}
      {grouped ? <div className="rank-groups">{groups.slice(0, shown).map((g) => (
        <section key={g.title}><header><h2>{g.title}</h2><span className="aside">{g.note}</span></header><Ranked books={g.books.slice(0, 5)} side={side} /></section>
      ))}</div> : <Ranked key={kind} books={groups[0]!.books.slice(0, shown)} side={side} podium={kind === "best" || kind === "year" || kind === "favorites"} />}
      {sentinel}
    </>
  );
}
function Ranked({ books, side, podium }: { books: Book[]; side: (b: Book) => React.ReactNode; podium?: boolean }) {
  return (
    <ol className={`ranked ${podium ? "ranked-podium" : ""}`}>{books.map((b, i) => (
      <li key={b.id}><a href={`#/livre/${b.id}`}><span className="rank-n">{i + 1}</span><Cover book={b} /><span className="rank-main"><strong>{b.title}</strong><small>{authorsLabel(b.authors)}</small></span>{side(b)}</a></li>
    ))}</ol>
  );
}

function Lists() {
  const { lib } = useApp();
  const [creating, setCreating] = useState(false);
  const [hidden, setHidden] = useState(false);
  const count = lib.lists.filter((l) => l.visibility === "hidden").length;
  const lists = lib.lists.filter((l) => hidden || l.visibility !== "hidden");
  return (
    <>
      {!lib.lists.length && <Empty plant="bamboo" title="Composez votre première liste"><p>Vos cent livres préférés, les lectures japonaises, ce qu’il faut relire un jour.</p></Empty>}
      <div className="list-cards">{lists.map((l) => { const books = listBooks(l, lib.books, lib), cover = books.find((b) => b.id === l.coverBookId); const fan = [...(cover ? [cover] : []), ...books.filter((b) => b !== cover)].slice(0, 4); return (
        <a key={l.id} href={`#/liste/${l.id}`} className="list-card"><span className="fan">{fan.map((b) => <Cover key={b.id} book={b} />)}</span><strong>{l.name}</strong><small>{plural(books.length, "livre")}{l.kind === "smart" && ", dynamique"}{l.visibility === "hidden" && ", masquée"}</small></a>
      ); })}</div>
      <div className="row"><Button kind="primary" icon="plus" onClick={() => setCreating(true)}>Nouvelle liste</Button>{count > 0 && <Button onClick={() => setHidden(!hidden)}>{hidden ? "Cacher" : "Montrer"} {plural(count, "liste masquée", "listes masquées")}</Button>}</div>
      {creating && <ListEditor onClose={() => setCreating(false)} />}
    </>
  );
}

function ListPage({ list }: { list: BookList }) {
  const { lib, toast } = useApp();
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const books = useMemo(() => listBooks(list, lib.books, lib), [list, lib]);
  const cover = books.find((b) => b.id === list.coverBookId) ?? books[0];
  const manual = list.kind === "manual";
  return (
    <div className="list-page">
      <header className="list-hero" style={{ "--cloth": cover?.spineColor ?? "var(--forest)" } as React.CSSProperties}>
        {cover && <Cover book={cover} />}
        <div><a href="#/classements?onglet=listes" className="aside">Mes listes</a><h1>{list.name}</h1>{list.description && <p>{list.description}</p>}<p className="facts">{plural(books.length, "livre")}{!manual && ", mise à jour automatique"}</p>
          <div className="row">{manual && <Button kind="primary" icon="plus" onClick={() => setPicking(true)}>Ajouter des livres</Button>}<IconButton icon="edit" label="Modifier la liste" onClick={() => setEditing(true)} />
            <IconButton icon="pin" filled={list.visibility === "home"} label={list.visibility === "home" ? "Retirer de l’accueil" : "Épingler à l’accueil"} aria-pressed={list.visibility === "home"} onClick={() => void change("lists", list.id, { visibility: list.visibility === "home" ? "normal" : "home" })} />
            <IconButton icon="trash" label="Supprimer la liste" onClick={() => { void remove("lists", list.id); go("classements?onglet=listes"); toast("Liste supprimée", { label: "Annuler", run: () => void restore("lists", list) }); }} /></div></div>
      </header>
      {!books.length && <Empty plant="bamboo" title="Liste vide">{manual ? <p>Ajoutez des livres, puis glissez-les pour les classer.</p> : <p>Aucun livre ne répond encore aux filtres.</p>}</Empty>}
      {manual ? <Sortable list={list} books={books} /> : <Ranked books={books} side={(b) => <Stars value={b.rating} />} />}
      {editing && <ListEditor list={list} onClose={() => setEditing(false)} />}
      {picking && <BookPicker title={list.name} chosen={list.bookIds} onClose={() => setPicking(false)} onPick={(b) => void toggleInList(list.id, b.id)} />}
    </div>
  );
}

/** Classement manuel : glisser la poignée, utiliser les flèches, ou saisir un rang. */
function Sortable({ list, books }: { list: BookList; books: Book[] }) {
  const [order, setOrder] = useState(books.map((b) => b.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const latest = useRef(order);
  const held = useRef(false);
  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const incoming = books.map((b) => b.id).join();
  useEffect(() => { if (!held.current) { const o = incoming ? incoming.split(",") : []; latest.current = o; setOrder(o); } }, [incoming]);
  const ref = useFlip(order.join());
  const move = (id: string, to: number) => {
    const next = latest.current.filter((x) => x !== id);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, id);
    latest.current = next;
    setOrder(next);
  };
  // Les livres à la corbeille gardent leur place dans la liste enregistrée.
  const save = () => { const hidden = list.bookIds.filter((x) => !byId.has(x)); void change("lists", list.id, { bookIds: [...latest.current, ...hidden] }); };
  // Écouté sur la fenêtre : la ligne saisie change de place dans la page pendant le geste.
  const grab = (id: string) => {
    held.current = true;
    setDragging(id);
    navigator.vibrate?.(8);
    const slide = (e: PointerEvent) => {
      const list = ref.current;
      if (!list) return;
      const rows = [...list.children] as HTMLElement[], y = e.clientY - list.getBoundingClientRect().top;
      const to = rows.findIndex((r) => y < r.offsetTop + r.offsetHeight);
      const target = to < 0 ? rows.length - 1 : to;
      if (target !== latest.current.indexOf(id)) move(id, target);
      if (e.clientY < 90) scrollBy(0, -14); else if (e.clientY > innerHeight - 130) scrollBy(0, 14);
    };
    const drop = () => {
      removeEventListener("pointermove", slide); removeEventListener("pointerup", drop); removeEventListener("pointercancel", drop);
      held.current = false;
      setDragging(null);
      save();
    };
    addEventListener("pointermove", slide); addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
  };
  const step = (id: string, delta: number) => { move(id, latest.current.indexOf(id) + delta); save(); };
  return (
    <ol className="sortable" ref={ref}>
      {order.map((id, i) => { const b = byId.get(id); if (!b) return null; return (
        <li key={id} data-key={id} data-dragging={dragging === id || undefined}>
          <span className="grip" aria-hidden="true"
            onPointerDown={(e) => { if (e.button) return; e.preventDefault(); grab(id); }}><Icon name="grip" /></span>
          <span className="rank-n">{i + 1}</span>
          <a href={`#/livre/${id}`}><Cover book={b} /><span className="rank-main"><strong>{b.title}</strong><small>{authorsLabel(b.authors)}</small></span></a>
          <span className="sort-tools"><IconButton icon="up" size={17} label={`Monter ${b.title}`} disabled={i === 0} onClick={() => step(id, -1)} /><IconButton icon="down" size={17} label={`Descendre ${b.title}`} disabled={i === order.length - 1} onClick={() => step(id, 1)} /><IconButton icon="close" size={17} label={`Retirer ${b.title}`} onClick={() => void toggleInList(list.id, id)} /></span>
        </li>
      ); })}
    </ol>
  );
}

const DEFAULT_RULES: SmartRules = { filters: {}, sort: "rating", dir: "desc", limit: null };
function ListEditor({ list, onClose }: { list?: BookList; onClose: () => void }) {
  const { lib } = useApp();
  const [name, setName] = useState(list?.name ?? "");
  const [description, setDescription] = useState(list?.description ?? "");
  const [kind, setKind] = useState<BookList["kind"]>(list?.kind ?? "manual");
  const [rules, setRules] = useState<SmartRules>(list?.rules ?? DEFAULT_RULES);
  const [visibility, setVisibility] = useState<BookList["visibility"]>(list?.visibility ?? "normal");
  const [cover, setCover] = useState(list?.coverBookId ?? "");
  const candidates = useMemo(() => listBooks({ ...(list ?? ({ bookIds: [] } as unknown as BookList)), kind, rules }, lib.books, lib), [list, kind, rules, lib]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const data = { name: name.trim(), description: description.trim() || null, kind, rules: kind === "smart" ? rules : null, visibility, coverBookId: cover || null };
    if (list) await change("lists", list.id, data); else go(`liste/${await createList(data)}`);
    onClose();
  };
  return (
    <Sheet title={list ? "Modifier la liste" : "Nouvelle liste"} wide={kind === "smart"} onClose={onClose} footer={<Button kind="primary" type="submit" form="list-form">{list ? "Enregistrer" : "Créer la liste"}</Button>}>
      <form id="list-form" className="stack-form" onSubmit={save}>
        <Field label="Titre"><input className="input" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Les livres qui m’ont marqué" /></Field>
        <Field label="Description"><textarea className="input" rows={2} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Segmented<BookList["kind"]> label="Type de liste" value={kind} onChange={setKind} options={[{ value: "manual", label: "Choisie à la main" }, { value: "smart", label: "Dynamique" }]} />
        {kind === "smart" && <fieldset><legend>Les livres qui répondent à ces filtres{activeFilterCount(rules.filters) ? ` : ${candidates.length}` : ""}</legend>
          <Field label="Mots à retrouver"><input className="input" value={rules.filters.query ?? ""} onChange={(e) => setRules({ ...rules, filters: { ...rules.filters, query: e.target.value } })} /></Field>
          <FilterPanel value={rules.filters} onChange={(filters) => setRules({ ...rules, filters })} />
          <div className="form-grid"><Field label="Trier par"><select className="input" value={rules.sort} onChange={(e) => setRules({ ...rules, sort: e.target.value as SortKey })}>{Object.entries(SORT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Ordre"><select className="input" value={rules.dir} onChange={(e) => setRules({ ...rules, dir: e.target.value as "asc" | "desc" })}><option value="desc">Décroissant</option><option value="asc">Croissant</option></select></Field>
            <Field label="Limiter à"><input className="input" type="number" min={1} placeholder="Sans limite" value={rules.limit ?? ""} onChange={(e) => setRules({ ...rules, limit: Number(e.target.value) || null })} /></Field></div></fieldset>}
        <Field label="Image de couverture"><select className="input" value={cover} onChange={(e) => setCover(e.target.value)}><option value="">Premier livre de la liste</option>{candidates.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></Field>
        <Field label="Visibilité"><select className="input" value={visibility} onChange={(e) => setVisibility(e.target.value as BookList["visibility"])}><option value="normal">Dans mes listes</option><option value="home">Dans mes listes et à l’accueil</option><option value="hidden">Masquée</option></select></Field>
      </form>
    </Sheet>
  );
}
