"use client";

import { useState } from "react";
import type { Book, BookList, SortKey } from "@/lib/types";
import { listBooks, sortBooks } from "@/lib/domain/filters";
import { createList, deleteList, updateList } from "@/lib/store/actions";
import { haptic, navigate, useApp } from "../context";
import { Empty, Icon, PageHeader, Sheet } from "../ui";
import BookPicker from "./BookPicker";
import { BookRow } from "./CollectionView";
import FilterFields, { SORT_LABELS } from "./FilterFields";

const BOARDS = [
  ["top", "Top 10"], ["year", "Meilleurs de l’année"], ["least", "Moins aimés"], ["rating", "Par note"],
  ["author", "Par auteur"], ["genre", "Par genre"], ["pages", "Par pages"], ["readDate", "Par lecture"],
] as const;
type Board = (typeof BOARDS)[number][0];

let lastTab: Board | "lists" = "top";

function Ranked({ books, group }: { books: Book[]; group?: (b: Book) => string }) {
  const [limit, setLimit] = useState(80);
  return (
    <>
      <ol className="flex flex-col gap-2">
        {books.slice(0, limit).map((b, i) => {
          const heading = group && (i === 0 || group(books[i - 1]) !== group(b)) ? group(b) : null;
          return (
            <li key={b.id}>
              {heading && <h2 className="mb-1 mt-3 text-xl">{heading}</h2>}
              <BookRow book={b} rank={group ? undefined : i + 1} />
            </li>
          );
        })}
      </ol>
      {books.length > limit && <button className="btn mt-4" onClick={() => setLimit(limit + 200)}>Afficher la suite ({books.length - limit})</button>}
    </>
  );
}

function Boards({ board }: { board: Board }) {
  const { books, readings } = useApp();
  const years = [...new Set(readings.filter((r) => r.state === "finished" && r.endDate).map((r) => r.endDate!.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(years[0] ?? String(new Date().getFullYear()));
  const rated = books.filter((b) => b.rating !== null);

  let list: Book[];
  let group: ((b: Book) => string) | undefined;
  if (board === "top") list = sortBooks(rated, "rating", "desc").slice(0, 10);
  else if (board === "least") list = sortBooks(rated, "rating", "asc").slice(0, 10);
  else if (board === "year") {
    // Note donnée lors de la lecture de l'année, à défaut la note actuelle.
    const score = new Map<string, number>();
    for (const r of readings) {
      if (r.state !== "finished" || !r.endDate?.startsWith(year)) continue;
      const rating = r.rating ?? books.find((b) => b.id === r.bookId)?.rating;
      if (rating) score.set(r.bookId, Math.max(score.get(r.bookId) ?? 0, rating));
    }
    list = books.filter((b) => score.has(b.id)).sort((a, b) => score.get(b.id)! - score.get(a.id)! || Number(b.favorite) - Number(a.favorite));
  } else {
    const dir = board === "rating" || board === "pages" || board === "readDate" ? "desc" : "asc";
    list = sortBooks(books, board as SortKey, dir, readings);
    if (board === "author") group = (b) => b.authors[0] ?? "Auteur inconnu";
    if (board === "genre") group = (b) => b.genres[0] ?? "Sans genre";
  }

  return (
    <>
      {board === "year" && (
        <label className="field mb-3 max-w-40">Année de lecture
          <select className="input" value={year} onChange={(e) => setYear(e.target.value)}>{(years.length ? years : [year]).map((y) => <option key={y}>{y}</option>)}</select>
        </label>
      )}
      {list.length ? <Ranked key={board} books={list} group={group} /> : <Empty title="Pas encore de classement"><p>Notez vos livres (et datez vos lectures) : ce palmarès se composera tout seul.</p></Empty>}
      {board === "top" && list.length > 0 && (
        <button className="btn mt-4" onClick={async () => {
          const l = await createList({ name: "Mes 10 livres préférés", bookIds: list.map((b) => b.id) });
          navigate(`/classements/${l.id}`);
        }}>Figer pour l’ordonner à la main</button>
      )}
    </>
  );
}

function ManualList({ list, books }: { list: BookList; books: Book[] }) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [draft, setDraft] = useState<string[] | null>(null);
  const visible = books.map((b) => b.id);
  const order = draft ?? visible;
  const byId = new Map(books.map((b) => [b.id, b]));

  const persist = async (ids: string[]) => {
    await updateList(list.id, { bookIds: [...ids, ...list.bookIds.filter((id) => !ids.includes(id))] });
    setDraft(null);
  };
  const moved = (from: number, to: number) => {
    const next = [...order];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };
  const finish = () => { if (draft) void persist(draft); setDragging(null); };

  return (
    <ol className="flex flex-col gap-2">
      {order.map((id, i) => {
        const b = byId.get(id);
        return b && (
          <li key={id} data-index={i} className={`transition-transform ${dragging === id ? "relative z-10 scale-[1.02] opacity-90" : ""}`}>
            <BookRow book={b} rank={i + 1} extra={
              <div className="flex flex-none items-center">
                <div className="flex flex-col">
                  <button className="grid h-9 w-9 place-items-center disabled:opacity-20" aria-label={`Monter ${b.title}`} disabled={i === 0} onClick={() => { haptic(); void persist(moved(i, i - 1)); }}><Icon name="up" size={16} /></button>
                  <button className="grid h-9 w-9 place-items-center disabled:opacity-20" aria-label={`Descendre ${b.title}`} disabled={i === order.length - 1} onClick={() => { haptic(); void persist(moved(i, i + 1)); }}><Icon name="down" size={16} /></button>
                </div>
                <button className="grid h-14 w-9 cursor-grab touch-none place-items-center text-cream/50" aria-label={`Glisser ${b.title}`}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDragging(id); haptic(12); }}
                  onPointerMove={(e) => {
                    if (dragging !== id) return;
                    if (e.clientY < 90) window.scrollBy(0, -12);
                    if (e.clientY > window.innerHeight - 140) window.scrollBy(0, 12);
                    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-index]");
                    if (!over) return;
                    const to = Number(over.dataset.index), from = order.indexOf(id);
                    if (to !== from) setDraft(moved(from, to));
                  }}
                  onPointerUp={finish} onPointerCancel={finish}>
                  <Icon name="grip" />
                </button>
                <button className="grid h-9 w-9 place-items-center text-cream/50" aria-label={`Retirer ${b.title} de la liste`} onClick={() => updateList(list.id, { bookIds: list.bookIds.filter((x) => x !== id) })}><Icon name="close" size={16} /></button>
              </div>
            } />
          </li>
        );
      })}
    </ol>
  );
}

function ListForm({ list, onDone }: { list?: BookList; onDone: (id: string) => void }) {
  const [name, setName] = useState(list?.name ?? "");
  const [description, setDescription] = useState(list?.description ?? "");
  const [kind, setKind] = useState<BookList["kind"]>(list?.kind ?? "manual");
  const [rules, setRules] = useState(list?.rules ?? { filters: {}, sort: "rating" as SortKey, dir: "desc" as const, limit: undefined as number | undefined });
  const [exposed, setExposed] = useState(list?.exposed ?? false);
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault();
      if (!name.trim()) return;
      const data = { name: name.trim(), description: description.trim(), kind, rules: kind === "smart" ? rules : undefined, exposed };
      if (list) { await updateList(list.id, data); onDone(list.id); }
      else onDone((await createList(data)).id);
    }}>
      <label className="field">Nom<input className="input" required value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">Description<input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      {!list && (
        <div className="flex gap-2">
          <button type="button" className="chip" aria-pressed={kind === "manual"} onClick={() => setKind("manual")}>Manuelle</button>
          <button type="button" className="chip" aria-pressed={kind === "smart"} onClick={() => setKind("smart")}>Dynamique (filtres)</button>
        </div>
      )}
      {kind === "smart" && (
        <>
          <FilterFields filters={rules.filters} onChange={(filters) => setRules({ ...rules, filters })} />
          <div className="grid grid-cols-3 gap-2">
            <label className="field">Tri<select className="input" value={rules.sort} onChange={(e) => setRules({ ...rules, sort: e.target.value as SortKey })}>{Object.entries(SORT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="field">Ordre<select className="input" value={rules.dir} onChange={(e) => setRules({ ...rules, dir: e.target.value as "desc" })}><option value="desc">Décroissant</option><option value="asc">Croissant</option></select></label>
            <label className="field">Limite<input className="input" type="number" min={1} placeholder="∞" value={rules.limit ?? ""} onChange={(e) => setRules({ ...rules, limit: Number(e.target.value) || undefined })} /></label>
          </div>
        </>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-[#e0ad66]" checked={exposed} onChange={(e) => setExposed(e.target.checked)} />
        Exposer dans la Galerie de la maison
      </label>
      <button className="btn btn-primary">{list ? "Enregistrer" : "Créer la liste"}</button>
    </form>
  );
}

const TEMPLATES: (Partial<BookList> & { name: string })[] = [
  { name: "Mes 100 livres préférés" },
  { name: "Les livres qui m’ont marqué" },
  { name: "Lectures japonaises", kind: "smart", rules: { filters: { language: "ja" }, sort: "rating", dir: "desc" } },
  { name: "À relire" },
  { name: "À acheter", kind: "smart", rules: { filters: { owned: "wish" }, sort: "added", dir: "desc" } },
  { name: "Découvertes de l’année", kind: "smart", rules: { filters: { addedYear: new Date().getFullYear(), minRating: 4 }, sort: "rating", dir: "desc" } },
];

export default function RankingsView({ listId }: { listId?: string }) {
  const app = useApp();
  const { books, lists, confirm, toast } = app;
  const [tab, setTabState] = useState(lastTab);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const setTab = (t: typeof tab) => setTabState((lastTab = t));
  const list = lists.find((l) => l.id === listId);

  if (list) {
    const items = listBooks(list, books, app);
    return (
      <>
        <a className="btn mb-3" href="#/classements" onClick={() => setTab("lists")}><Icon name="back" />Mes listes</a>
        <PageHeader eyebrow={`${list.kind === "smart" ? "Liste dynamique" : "Liste ordonnée"} · ${items.length} livre${items.length > 1 ? "s" : ""}`} title={list.name}>
          <button className="btn icon-btn" aria-label="Modifier la liste" onClick={() => setEditing(true)}><Icon name="edit" /></button>
          <button className="btn icon-btn" aria-label="Supprimer la liste" onClick={async () => {
            if (!(await confirm(`Supprimer la liste « ${list.name} » ? Les livres restent dans la bibliothèque.`, "Supprimer"))) return;
            await deleteList(list.id);
            navigate("/classements");
          }}><Icon name="trash" /></button>
        </PageHeader>
        {list.description && <p className="serif mb-4 italic text-cream/70">{list.description}</p>}
        <div className="mb-4 flex flex-wrap gap-2">
          {list.kind === "manual"
            ? <button className="btn btn-primary" onClick={() => setPicking(true)}><Icon name="plus" />Ajouter des livres</button>
            : <button className="btn" onClick={async () => { await updateList(list.id, { kind: "manual", bookIds: items.map((b) => b.id), rules: undefined }); toast("Liste figée : vous pouvez l’ordonner"); }}>Convertir en liste manuelle</button>}
        </div>
        {!items.length ? <Empty title="Cette liste est vide" /> : list.kind === "manual" ? <ManualList list={list} books={items} /> : <Ranked books={items} />}
        {editing && <Sheet title="Modifier la liste" onClose={() => setEditing(false)}><ListForm list={list} onDone={() => setEditing(false)} /></Sheet>}
        {picking && (
          <BookPicker title={`Ajouter à « ${list.name} »`} selected={list.bookIds} onClose={() => setPicking(false)}
            onPick={(id) => { haptic(); void updateList(list.id, { bookIds: list.bookIds.includes(id) ? list.bookIds.filter((x) => x !== id) : [...list.bookIds, id] }); }} />
        )}
      </>
    );
  }

  const templates = TEMPLATES.filter((t) => !lists.some((l) => l.name === t.name));
  return (
    <>
      <PageHeader eyebrow="Notes, favoris et listes" title="Classements" />
      <div className="scroll-x mb-5" role="tablist">
        <button role="tab" className="chip" aria-selected={tab === "lists"} onClick={() => setTab("lists")}>Mes listes ({lists.length})</button>
        {BOARDS.map(([id, label]) => <button key={id} role="tab" className="chip" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab !== "lists" ? <Boards board={tab} /> : (
        <>
          <button className="btn btn-primary mb-4" onClick={() => setCreating(true)}><Icon name="plus" />Nouvelle liste</button>
          <ul className="grid gap-3 sm:grid-cols-2">
            {lists.map((l) => {
              const items = listBooks(l, books, app);
              return (
                <li key={l.id}>
                  <a href={`#/classements/${l.id}`} className="card anim-rise block p-4">
                    <p className="eyebrow">{l.kind === "smart" ? "Dynamique" : "Manuelle"}{l.exposed && " · en galerie"}</p>
                    <h2 className="text-xl">{l.name}</h2>
                    <div className="mt-2 flex h-16 items-end gap-0.5 border-b-4 border-teak">
                      {items.slice(0, 24).map((b) => <span key={b.id} className="w-2.5 rounded-t-sm" style={{ background: b.spineColor, height: `${55 + ((b.pageCount ?? 250) % 45)}%` }} />)}
                    </div>
                    <p className="mt-2 text-xs text-cream/55">{items.length} livre{items.length > 1 ? "s" : ""}</p>
                  </a>
                </li>
              );
            })}
          </ul>
          {templates.length > 0 && (
            <section className="mt-7">
              <h2 className="eyebrow mb-2">Idées de listes</h2>
              <div className="flex flex-wrap gap-2">
                {templates.map((t) => <button key={t.name} className="chip" onClick={async () => navigate(`/classements/${(await createList(t)).id}`)}>+ {t.name}</button>)}
              </div>
            </section>
          )}
        </>
      )}
      {creating && <Sheet title="Nouvelle liste" onClose={() => setCreating(false)}><ListForm onDone={(id) => navigate(`/classements/${id}`)} /></Sheet>}
    </>
  );
}
