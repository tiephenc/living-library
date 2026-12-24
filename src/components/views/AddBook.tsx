"use client";

import { useState } from "react";
import { downloadCover, fetchDescription, searchBooks, type BookCandidate } from "@/lib/bibliography";
import { cleanIsbn, isValidIsbn, toIsbn13 } from "@/lib/domain/isbn";
import { normalize } from "@/lib/domain/text";
import { bookDimensions } from "@/lib/domain/dimensions";
import { addBook, saveCover, updateBook } from "@/lib/store/actions";
import { processCover } from "@/lib/images";
import { haptic, navigate, useApp } from "../context";
import { Icon, Sheet } from "../ui";
import BookEditor from "./BookEditor";
import Scanner from "./Scanner";

type Tab = "search" | "scan" | "manual";

export default function AddBook({ onClose }: { onClose: () => void }) {
  const { books, settings, toast, confirm } = useApp();
  const [tab, setTab] = useState<Tab>("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<BookCandidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState("");
  const [message, setMessage] = useState("");

  const run = async (q: string) => {
    if (!q.trim()) return;
    setBusy(true);
    setMessage("");
    setResults(null);
    try {
      const { results, failed } = await searchBooks(q.trim(), settings.googleApiKey);
      setResults(results);
      if (failed.length) setMessage(`${failed.join(", ")} indisponible pour l’instant : résultats partiels.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Recherche impossible.");
    }
    setBusy(false);
  };

  const owned = (c: BookCandidate) =>
    books.find((b) => (c.isbn && b.isbn && toIsbn13(b.isbn) === toIsbn13(c.isbn)) || (normalize(b.title) === normalize(c.title) && normalize(b.authors[0] ?? "") === normalize(c.authors[0] ?? "")));

  const add = async (c: BookCandidate, key: string) => {
    if (owned(c) && !(await confirm(`« ${c.title} » semble déjà présent. Ajouter un autre exemplaire ?`, "Ajouter quand même"))) return;
    setAdding(key);
    try {
      const book = await addBook({
        title: c.title, subtitle: c.subtitle, authors: c.authors, publisher: c.publisher, publishedDate: c.publishedDate,
        pageCount: c.pageCount ?? null, isbn: c.isbn ? cleanIsbn(c.isbn) : "", language: c.language,
        genres: c.genres, description: await fetchDescription(c),
      });
      const blob = await downloadCover(c.covers);
      if (blob) {
        try {
          const d = bookDimensions(book);
          const { data, color } = await processCover(blob, d.width / d.height);
          await saveCover(book.id, data, color);
        } catch { toast("Livre ajouté, mais la couverture est illisible."); }
      } else if (c.covers.length) await updateBook(book.id, { remoteCover: c.covers[0] });
      haptic(30);
      toast(`« ${book.title} » a rejoint la bibliothèque`, { label: "Ouvrir", run: () => { onClose(); navigate(`/livre/${book.id}`); } });
    } catch (e) {
      setMessage(`Ajout impossible : ${e instanceof Error ? e.message : e}`);
    }
    setAdding("");
  };

  return (
    <Sheet title="Ajouter un livre" wide onClose={onClose}>
      <div className="mb-4 flex gap-2" role="tablist">
        {([["search", "Rechercher", "search"], ["scan", "Scanner", "scan"], ["manual", "Saisir", "edit"]] as const).map(([t, label, icon]) => (
          <button key={t} role="tab" aria-selected={tab === t} className="chip flex-1 justify-center" onClick={() => setTab(t)}><Icon name={icon} size={16} />{label}</button>
        ))}
      </div>

      {tab === "scan" && (
        <Scanner onIsbn={(isbn) => { haptic(40); setQuery(isbn); setTab("search"); void run(isbn); }} />
      )}

      {tab === "manual" && (
        <BookEditor initialIsbn={isValidIsbn(query) ? cleanIsbn(query) : ""} initialTitle={isValidIsbn(query) ? "" : query}
          onSaved={(id) => { onClose(); toast("Livre rangé sur les étagères", { label: "Ouvrir", run: () => navigate(`/livre/${id}`) }); }} />
      )}

      {tab === "search" && (
        <>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(query); }}>
            <input className="input" type="search" enterKeyHint="search" aria-label="Titre, auteur ou ISBN" placeholder="Titre, auteur ou ISBN" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button className="btn btn-primary" disabled={busy || !query.trim()}>Chercher</button>
          </form>
          <div aria-live="polite">
            {busy && <p className="serif animate-pulse py-6 text-center italic">On consulte les catalogues…</p>}
            {message && <p className="py-3 text-sm text-brass">{message}</p>}
            {results && !results.length && (
              <div className="py-6 text-center">
                <p className="serif italic">Aucun ouvrage trouvé.</p>
                <button className="btn mt-3" onClick={() => setTab("manual")}>Le saisir à la main</button>
              </div>
            )}
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {results?.map((c, i) => {
              const key = `${c.isbn}-${i}`;
              return (
                <li key={key} className="card anim-rise flex items-center gap-3 p-2.5" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
                  <span className="relative grid h-20 w-14 flex-none place-items-center overflow-hidden rounded bg-black/30 text-[0.6rem] text-cream/40">
                    sans image
                    {c.covers[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.covers[0]} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="serif line-clamp-2 leading-snug">{c.title}</span>
                    <span className="block truncate text-xs text-cream/65">{c.authors.join(", ") || "Auteur inconnu"}</span>
                    <span className="block truncate text-[0.7rem] text-cream/40">{[c.publisher, c.publishedDate?.slice(0, 4), c.pageCount && `${c.pageCount} p.`, c.source].filter(Boolean).join(" · ")}</span>
                    {owned(c) && <span className="text-[0.7rem] text-brass">Déjà dans la bibliothèque</span>}
                  </span>
                  <button className="btn icon-btn btn-primary" aria-label={`Ajouter ${c.title}`} disabled={!!adding} onClick={() => add(c, key)}>
                    {adding === key ? <span className="animate-spin">◌</span> : <Icon name="plus" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
