import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Filters } from "../domain/types";
import { activeFilterCount, filterBooks } from "../domain/filters";
import { normalize, plural } from "../domain/text";
import { BookTile } from "../ui/book";
import { Button, Empty, PageHead, Sheet, useDesktop, useProgressive } from "../ui/kit";
import { Icon } from "../ui/icons";
import { useRoute } from "../ui/router";
import { useApp } from "../ui/store";
import { FilterPanel } from "./FilterPanel";

/** Extrait autour du premier mot trouvé, mots surlignés. */
function Excerpt({ text, terms }: { text: string; terms: string[] }) {
  // Normalisation caractère par caractère, pour garder la correspondance avec le texte d'origine.
  const flat = [...text].map((c) => normalize(c)[0] ?? " ").join(""), chars = [...text];
  const hits = terms.map((t) => flat.indexOf(t)).filter((i) => i >= 0);
  const start = Math.max(0, Math.min(...(hits.length ? hits : [0])) - 70), end = start + 240;
  const marks = new Set<number>();
  for (const t of terms) for (let i = flat.indexOf(t, start); i >= 0 && i < end; i = flat.indexOf(t, i + t.length)) for (let k = 0; k < t.length; k++) marks.add(i + k);
  const out: React.ReactNode[] = [];
  for (let i = start; i < Math.min(end, chars.length);) { const on = marks.has(i); let j = i; while (j < Math.min(end, chars.length) && marks.has(j) === on) j++; const s = chars.slice(i, j).join(""); out.push(on ? <mark key={i}>{s}</mark> : s); i = j; }
  return <>{start > 0 && "…"}{out}{end < chars.length && "…"}</>;
}

export default function Search() {
  const { lib, byId, index } = useApp();
  const route = useRoute();
  const desktop = useDesktop();
  const input = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState<Filters>(() => ({ author: route.params.get("auteur") ?? undefined, tag: route.params.get("tag") ?? undefined }));
  const [q, setQ] = useState("");
  const [panel, setPanel] = useState(false);
  const query = useDeferredValue(q);
  const terms = useMemo(() => normalize(query).split(/\s+/).filter(Boolean), [query]);
  const active = activeFilterCount(filters);
  useEffect(() => { if (!active) input.current?.focus(); /* une seule fois */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const passages = useMemo(() => [
    ...lib.quotes.map((x) => ({ id: x.id, bookId: x.bookId, kind: "Citation", tab: "carnet", text: x.text, extra: [x.comment, x.tags.join(" ")], page: x.page })),
    ...lib.notes.map((x) => ({ id: x.id, bookId: x.bookId, kind: "Note", tab: "carnet", text: x.text, extra: [x.tags.join(" ")], page: x.page })),
    ...lib.reviews.filter((x) => !x.hidden).map((x) => ({ id: x.id, bookId: x.bookId, kind: "Critique", tab: "critiques", text: x.title ? `${x.title}. ${x.text}` : x.text, extra: [x.tags.join(" ")], page: null })),
  ].map((p) => ({ ...p, flat: normalize([p.text, ...p.extra].join(" ")) })), [lib]);
  const on = terms.length > 0 || active > 0;
  const books = useMemo(() => {
    if (!on) return [];
    const found = filterBooks(lib.books, { ...filters, query }, lib, index);
    // Les titres et auteurs qui répondent directement passent devant.
    const direct = (b: (typeof found)[number]) => { const t = normalize(`${b.title} ${b.authors.join(" ")}`); return terms.every((x) => t.includes(x)) ? 0 : 1; };
    return found.map((b) => ({ b, d: direct(b) })).sort((a, b) => a.d - b.d || (b.b.rating ?? 0) - (a.b.rating ?? 0)).map((x) => x.b);
  }, [on, lib, filters, query, index, terms]);
  const allowed = useMemo(() => new Set(active ? filterBooks(lib.books, filters, lib).map((b) => b.id) : lib.books.map((b) => b.id)), [active, lib, filters]);
  const texts = useMemo(() => (terms.length ? passages.filter((p) => allowed.has(p.bookId) && terms.every((t) => p.flat.includes(t))) : []), [passages, terms, allowed]);
  const collections = terms.length ? [...lib.collections.map((c) => ({ id: c.id, name: c.name, href: `#/collection/${c.id}`, type: "Collection" })), ...lib.lists.map((l) => ({ id: l.id, name: l.name, href: `#/liste/${l.id}`, type: "Liste" }))].filter((c) => terms.every((t) => normalize(c.name).includes(t))) : [];
  const { shown, sentinel } = useProgressive(books.length, 48, JSON.stringify([query, filters]));

  return (
    <div className={desktop ? "search-page" : ""}>
      <div>
        <PageHead title="Recherche" />
        <div className="toolbar"><label className="search-field search-big"><Icon name="search" /><input ref={input} type="search" placeholder="Titre, auteur, ISBN, citation, idée…" aria-label="Recherche globale" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          {!desktop && <Button icon="filter" onClick={() => setPanel(true)}>Filtres{active > 0 && <b className="count">{active}</b>}</Button>}</div>
        {on && !books.length && !texts.length && !collections.length && <Empty plant="palm" title="Aucune trace dans la bibliothèque"><p>Essayez un mot plus court{active > 0 && ", ou retirez un filtre"}.</p></Empty>}
        {!on && <p className="hint">La recherche couvre les livres, les critiques, les notes et les citations. Les accents ne comptent pas.{desktop && " Raccourci : Ctrl K."}</p>}
        {collections.length > 0 && <div className="chips">{collections.map((c) => <a key={c.id} className="chip" href={c.href}>{c.type} : {c.name}</a>)}</div>}
        {texts.length > 0 && <section className="hits"><h2>Dans le carnet et les critiques <small>{texts.length}</small></h2><ul>{texts.slice(0, 30).map((p) => <li key={p.id}><a href={`#/livre/${p.bookId}?onglet=${p.tab}`}><p className={p.kind === "Citation" ? "hit-quote" : ""}><Excerpt text={p.text} terms={terms} /></p><span className="aside">{p.kind}, {byId.get(p.bookId)?.title}{p.page && `, p. ${p.page}`}</span></a></li>)}</ul></section>}
        {books.length > 0 && <section><h2 className="hits-title">{plural(books.length, "livre")}</h2><div className="grid">{books.slice(0, shown).map((b) => <BookTile key={b.id} book={b} />)}</div>{sentinel}</section>}
      </div>
      {desktop && <aside className="search-filters"><header className="section-head"><h2>Filtres</h2>{active > 0 && <button type="button" className="inline-btn" onClick={() => setFilters({})}>Effacer</button>}</header><FilterPanel value={filters} onChange={setFilters} /></aside>}
      {panel && <Sheet title="Filtres" onClose={() => setPanel(false)} footer={<><Button onClick={() => setFilters({})}>Effacer</Button><Button kind="primary" onClick={() => setPanel(false)}>Voir {plural(books.length, "livre")}</Button></>}><FilterPanel value={filters} onChange={setFilters} /></Sheet>}
    </div>
  );
}
