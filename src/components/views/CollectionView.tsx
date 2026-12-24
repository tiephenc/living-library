"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, Filters, SortKey } from "@/lib/types";
import { filterBooks, sortBooks } from "@/lib/domain/filters";
import { authorsLabel, STATUS_LABELS } from "@/lib/domain/text";
import { loadDemo } from "@/lib/demo";
import { useApp } from "../context";
import { BookCover, Empty, Icon, PageHeader, Sheet, Stars } from "../ui";
import FilterFields, { SORT_LABELS } from "./FilterFields";

// L'état du catalogue survit à la navigation vers une fiche.
let memory = { filters: {} as Filters, sort: "added" as SortKey, dir: "desc" as "asc" | "desc", mode: "grid" as "grid" | "list", limit: 60 };

export function BookRow({ book, rank, extra }: { book: Book; rank?: number; extra?: React.ReactNode }) {
  return (
    <div className="card book-tile !rounded-2xl flex items-center gap-3 p-2.5" style={{ containIntrinsicSize: "auto 104px" }}>
      {rank !== undefined && <span className="serif w-7 flex-none text-center text-xl italic text-brass">{rank}</span>}
      <a href={`#/livre/${book.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <BookCover book={book} className="w-14 flex-none" />
        <span className="min-w-0">
          <span className="serif block truncate text-[1.05rem]">{book.title} {book.favorite && <span className="text-brass" aria-label="Favori">♥</span>}</span>
          <span className="block truncate text-sm text-cream/60">{authorsLabel(book.authors)}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-cream/45">
            <Stars value={book.rating} />
            <span>{[book.owned ? STATUS_LABELS[book.status] : "À acheter", book.pageCount && `${book.pageCount} p.`, book.genres[0]].filter(Boolean).join(" · ")}</span>
          </span>
        </span>
      </a>
      {extra}
    </div>
  );
}

export default function CollectionView() {
  const { books, readings, notes, openAdd, toast } = useApp();
  const [state, setState] = useState(memory);
  const [filtering, setFiltering] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const update = (patch: Partial<typeof memory>) => setState((s) => (memory = { ...s, limit: 60, ...patch }));
  const { filters, sort, dir, mode, limit } = state;

  const results = useMemo(
    () => sortBooks(filterBooks(books, filters, { readings, notes }), sort, dir, readings),
    [books, readings, notes, filters, sort, dir],
  );
  const active = Object.entries(filters).filter(([k, v]) => k !== "query" && v).length;

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setState((s) => (memory = { ...s, limit: s.limit + 60 }));
    }, { rootMargin: "600px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [results.length, limit]);

  return (
    <>
      <PageHeader eyebrow={`${books.filter((b) => b.owned).length} sur les étagères`} title="Collection">
        <a href="#/bilan" className="btn icon-btn" aria-label="Statistiques et bilan"><Icon name="chart" /></a>
        <a href="#/reglages" className="btn icon-btn" aria-label="Réglages et sauvegardes"><Icon name="gear" /></a>
      </PageHeader>

      <div className="sticky top-2 z-20 mb-4 flex flex-col gap-2">
        <div className="glass flex items-center gap-2 rounded-full p-1.5 pl-4">
          <Icon name="search" />
          <input type="search" aria-label="Rechercher dans la collection" placeholder="Titre, auteur, ISBN, note…"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-cream/40"
            value={filters.query ?? ""} onChange={(e) => update({ filters: { ...filters, query: e.target.value } })} />
          <button className="btn icon-btn relative" aria-label={`Filtres${active ? ` (${active} actifs)` : ""}`} onClick={() => setFiltering(true)}>
            <Icon name="filter" />
            {active > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 w-5 place-items-center rounded-full bg-brass text-[0.65rem] font-bold text-ink">{active}</span>}
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="group" aria-label="Mode d’affichage">
          <button className="chip" aria-pressed={mode === "grid"} onClick={() => update({ mode: "grid" })}><Icon name="grid" size={16} />Grille</button>
          <button className="chip" aria-pressed={mode === "list"} onClick={() => update({ mode: "list" })}><Icon name="list" size={16} />Liste</button>
          <a className="chip" href="#/maison?piece=library-1"><Icon name="home" size={16} />3D</a>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <select aria-label="Trier par" className="input !w-auto !min-h-10 !rounded-full !py-1 !text-sm" value={sort}
            onChange={(e) => {
              const s = e.target.value as SortKey;
              update({ sort: s, dir: ["title", "author", "genre", "manual", "color"].includes(s) ? "asc" : "desc" });
            }}>
            {Object.entries(SORT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn icon-btn" aria-label={dir === "asc" ? "Ordre croissant" : "Ordre décroissant"} onClick={() => update({ dir: dir === "asc" ? "desc" : "asc" })}>
            <Icon name={dir === "asc" ? "up" : "down"} />
          </button>
        </div>
      </div>

      {!books.length ? (
        <Empty title="Les étagères attendent leur premier livre">
          <p>Ajoutez un ouvrage par recherche, scan du code-barres ou saisie manuelle.</p>
          <button className="btn btn-primary" onClick={openAdd}><Icon name="plus" />Ajouter un livre</button>
          <button className="btn" onClick={() => loadDemo().then(() => toast("Bibliothèque d’exemple installée"))}>Découvrir avec des livres d’exemple</button>
        </Empty>
      ) : !results.length ? (
        <Empty title="Aucun livre ne correspond">
          <button className="btn" onClick={() => update({ filters: {} })}>Effacer la recherche et les filtres</button>
        </Empty>
      ) : (
        <>
          <p className="mb-3 text-xs text-cream/50" aria-live="polite">{results.length} résultat{results.length > 1 ? "s" : ""}</p>
          {mode === "grid" ? (
            <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6">
              {results.slice(0, limit).map((b) => (
                <li key={b.id} className="book-tile">
                  <a href={`#/livre/${b.id}`} className="group block">
                    <BookCover book={b} className="transition-transform duration-300 group-hover:-translate-y-1.5 group-active:scale-95" />
                    <span className="serif mt-2 line-clamp-2 text-sm leading-snug">{b.title}</span>
                    <span className="block truncate text-xs text-cream/50">{authorsLabel(b.authors)}</span>
                    <Stars value={b.rating} size={12} />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col gap-2">{results.slice(0, limit).map((b) => <li key={b.id}><BookRow book={b} /></li>)}</ul>
          )}
          {limit < results.length && <div ref={sentinel} className="h-10" />}
        </>
      )}

      {filtering && (
        <Sheet title="Filtres" onClose={() => setFiltering(false)}>
          <FilterFields filters={filters} onChange={(f) => update({ filters: f })} />
          <div className="mt-4 flex gap-2">
            <button className="btn flex-1" onClick={() => update({ filters: { query: filters.query } })}>Réinitialiser</button>
            <button className="btn btn-primary flex-1" onClick={() => setFiltering(false)}>Voir {results.length} livre{results.length > 1 ? "s" : ""}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
