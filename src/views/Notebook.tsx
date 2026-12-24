import { useDeferredValue, useMemo, useState } from "react";
import { unique } from "../domain/filters";
import { normalize, plural } from "../domain/text";
import { saveNote, saveQuote } from "../data/actions";
import { Button, Empty, Field, IconButton, PageHead, Segmented, Sheet, useProgressive } from "../ui/kit";
import { Icon } from "../ui/icons";
import { useApp } from "../ui/store";
import { NoteCard, PassageEditor, QuoteCard } from "./BookView";
import { BookPicker } from "./Journal";

type Kind = "all" | "quote" | "note";
export default function Notebook() {
  const { lib, byId } = useApp();
  const [kind, setKind] = useState<Kind>("all");
  const [q, setQ] = useState("");
  const [f, setF] = useState({ book: "", author: "", tag: "", from: "", to: "" });
  const [asc, setAsc] = useState(false);
  const [panel, setPanel] = useState(false);
  const [adding, setAdding] = useState<"quote" | "note" | null>(null);
  const [edit, setEdit] = useState<{ type: "note" | "quote"; id: string } | null>(null);
  const query = useDeferredValue(q);

  // Texte préparé une fois : la recherche reste instantanée sur des milliers de passages.
  const all = useMemo(() => [
    ...lib.quotes.map((x) => ({ type: "quote" as const, item: x, extra: x.comment })), ...lib.notes.map((x) => ({ type: "note" as const, item: x, extra: null })),
  ].map((x) => { const b = byId.get(x.item.bookId)!; return { ...x, book: b, text: normalize([x.item.text, x.extra, x.item.tags.join(" "), b.title, b.authors.join(" "), x.item.page && `p. ${x.item.page}`].filter(Boolean).join(" ")) }; }), [lib.quotes, lib.notes, byId]);
  const found = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    return all.filter((x) => (kind === "all" || x.type === kind) && terms.every((t) => x.text.includes(t)) && (!f.book || x.book.id === f.book) && (!f.author || x.book.authors.includes(f.author))
      && (!f.tag || x.item.tags.includes(f.tag)) && (!f.from || x.item.date >= f.from) && (!f.to || x.item.date <= f.to))
      .sort((a, b) => (b.item.date.localeCompare(a.item.date) || b.item.createdAt - a.item.createdAt) * (asc ? -1 : 1));
  }, [all, query, kind, f, asc]);
  const { shown, sentinel } = useProgressive(found.length, 40, JSON.stringify([query, kind, f, asc]));
  const active = Object.values(f).filter(Boolean).length;
  const books = useMemo(() => [...new Map(all.map((x) => [x.book.id, x.book])).values()].sort((a, b) => a.title.localeCompare(b.title, "fr")), [all]);

  return (
    <>
      <PageHead title="Carnet" note={`${plural(lib.quotes.length, "citation")}, ${plural(lib.notes.length, "note")}`}>
        <Button icon="quote" kind="primary" disabled={!lib.books.length} onClick={() => setAdding("quote")}>Citation</Button><Button icon="edit" disabled={!lib.books.length} onClick={() => setAdding("note")}>Note</Button>
      </PageHead>
      <div className="toolbar">
        <label className="search-field"><Icon name="search" size={19} /><input type="search" placeholder="Un mot, une phrase, un tag…" aria-label="Rechercher dans le carnet" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="toolbar-row">
          <Segmented<Kind> label="Type" value={kind} onChange={setKind} options={[{ value: "all", label: "Tout" }, { value: "quote", label: "Citations" }, { value: "note", label: "Notes" }]} />
          <Button icon="filter" onClick={() => setPanel(true)} aria-label={active ? `Filtres (${active} actifs)` : "Filtres"}><span className="btn-text">Filtres</span>{active > 0 && <b className="count">{active}</b>}</Button>
          <IconButton icon={asc ? "up" : "down"} label={asc ? "Du plus ancien au plus récent" : "Du plus récent au plus ancien"} onClick={() => setAsc(!asc)} />
        </div>
      </div>
      {!found.length && <Empty plant="fig" title={all.length ? "Aucun passage ne correspond" : "Le carnet est vierge"}>{all.length ? <Button onClick={() => { setQ(""); setKind("all"); setF({ book: "", author: "", tag: "", from: "", to: "" }); }}>Tout afficher</Button> : <p>Recopiez une phrase aimée ou déposez une idée. Tout se retrouve ici, au mot près.</p>}</Empty>}
      <div className="passages passages-wall">{found.slice(0, shown).map((x) => x.type === "quote"
        ? <QuoteCard key={x.item.id} quote={x.item} book={x.book} onEdit={() => setEdit({ type: "quote", id: x.item.id })} />
        : <NoteCard key={x.item.id} note={x.item} book={x.book} onEdit={() => setEdit({ type: "note", id: x.item.id })} />)}</div>
      {sentinel}
      {adding && <BookPicker title={adding === "quote" ? "De quel livre vient-elle ?" : "À propos de quel livre ?"} onClose={() => setAdding(null)} onPick={async (b) => { const type = adding; setAdding(null); setEdit({ type, id: type === "quote" ? await saveQuote({ bookId: b.id }) : await saveNote({ bookId: b.id }) }); }} />}
      <PassageEditor edit={edit} onClose={() => setEdit(null)} />
      {panel && <Sheet title="Filtrer le carnet" side onClose={() => setPanel(false)} footer={<><Button onClick={() => setF({ book: "", author: "", tag: "", from: "", to: "" })}>Effacer</Button><Button kind="primary" onClick={() => setPanel(false)}>Voir {plural(found.length, "passage")}</Button></>}>
        <div className="stack-form">
          <Field label="Livre"><select className="input" value={f.book} onChange={(e) => setF({ ...f, book: e.target.value })}><option value="">Tous</option>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></Field>
          <Field label="Auteur"><select className="input" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })}><option value="">Tous</option>{unique(books.flatMap((b) => b.authors)).map((a) => <option key={a}>{a}</option>)}</select></Field>
          <Field label="Tag"><select className="input" value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })}><option value="">Tous</option>{unique(all.flatMap((x) => x.item.tags)).map((t) => <option key={t}>{t}</option>)}</select></Field>
          <div className="form-grid"><Field label="Depuis le"><input className="input" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="Jusqu’au"><input className="input" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></div>
        </div>
      </Sheet>}
    </>
  );
}
