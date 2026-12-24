"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, ReadingStatus } from "@/lib/types";
import { bookDimensions } from "@/lib/domain/dimensions";
import { buildRooms, locateBook } from "@/lib/domain/rooms";
import { sortBooks } from "@/lib/domain/filters";
import { authorsLabel, formatDate, FORMAT_LABELS, languageName, STATUS_LABELS } from "@/lib/domain/text";
import { db } from "@/lib/store/db";
import { createList, restoreBook, saveSettings, setStatus, toggleInList, trashBook, updateBook } from "@/lib/store/actions";
import { haptic, navigate, useApp } from "../context";
import { BookCover, Empty, Icon, Sheet, Stars } from "../ui";
import BookEditor from "./BookEditor";
import { ReadingCard, ReadingForm } from "./JournalView";
import { NoteCard, NoteForm } from "./NotesView";

function Review({ book }: { book: Book }) {
  const [text, setText] = useState(book.review ?? "");
  const [saved, setSaved] = useState(true);
  const pending = useRef<string | null>(null);
  useEffect(() => {
    if (pending.current === null) return;
    const t = setTimeout(() => {
      void updateBook(book.id, { review: text }).then(() => setSaved(true));
      pending.current = null;
    }, 500);
    return () => clearTimeout(t);
  }, [text, book.id]);
  // Enregistre immédiatement si l'on quitte la fiche avant la fin du délai.
  useEffect(() => () => { if (pending.current !== null) void updateBook(book.id, { review: pending.current }); }, [book.id]);
  return (
    <label className="field">
      <span className="flex justify-between"><span className="eyebrow">Ma critique</span><span aria-live="polite">{saved ? "Enregistré" : "Enregistrement…"}</span></span>
      <textarea className="input serif min-h-32 !text-[1.05rem] italic leading-relaxed" placeholder="Ce que ce livre a laissé en vous…" value={text}
        onChange={(e) => { setText(e.target.value); pending.current = e.target.value; setSaved(false); }} />
    </label>
  );
}

export default function BookDetail({ id }: { id: string }) {
  const app = useApp();
  const { books, readings, notes, lists, settings, toast, confirm } = app;
  const book = books.find((b) => b.id === id);
  const [tab, setTab] = useState<"fiche" | "lectures" | "notes">("fiche");
  const [editing, setEditing] = useState(false);
  const [listing, setListing] = useState(false);
  const [addingReading, setAddingReading] = useState(false);
  const [newList, setNewList] = useState("");

  const location = useMemo(
    () => (book?.owned ? locateBook(buildRooms({ books, readings, notes, lists }, settings.librarySort), id) : null),
    [book?.owned, books, readings, notes, lists, settings.librarySort, id],
  );

  if (!book)
    return <Empty title="Ce livre n’est plus sur les étagères"><a className="btn" href="#/collection">Retour à la collection</a></Empty>;

  const myReadings = readings.filter((r) => r.bookId === id).sort((a, b) => (b.endDate || b.startDate || "").localeCompare(a.endDate || a.startDate || ""));
  const myNotes = notes.filter((n) => n.bookId === id).sort((a, b) => b.createdAt - a.createdAt);
  const finished = myReadings.filter((r) => r.state === "finished");
  const dims = bookDimensions(book);
  const rows: [string, string | undefined | null | false][] = [
    ["Éditeur", book.publisher], ["Publication", book.publishedDate], ["Pages", book.pageCount ? String(book.pageCount) : ""],
    ["ISBN", book.isbn], ["Langue", languageName(book.language)], ["Genre", book.genres.join(", ")], ["Série / collection", book.series],
  ];

  const move = async (delta: -1 | 1) => {
    const shelf = sortBooks(books.filter((b) => b.owned && b.placement !== "study"), "manual", "asc");
    const i = shelf.findIndex((b) => b.id === id);
    const other = shelf[i + delta];
    if (i < 0 || !other) return;
    haptic();
    await db.books.update(id, { shelfOrder: other.shelfOrder, updatedAt: Date.now() });
    await db.books.update(other.id, { shelfOrder: book.shelfOrder, updatedAt: Date.now() });
  };
  const goManual = async () => {
    // Fige l'ordre affiché : rien ne bouge au moment du passage en manuel.
    const current = buildRooms(app, settings.librarySort).filter((r) => r.kind === "library").flatMap((r) => r.sections[0].books);
    await db.transaction("rw", db.books, async () => {
      for (const [i, b] of current.entries()) await db.books.update(b.id, { shelfOrder: i });
    });
    await saveSettings({ librarySort: "manual" });
  };

  return (
    <>
      <div className="mb-3 flex justify-between">
        <button className="btn" onClick={() => (history.length > 1 ? history.back() : navigate("/collection"))}><Icon name="back" />Retour</button>
        <button className="btn" onClick={() => setEditing(true)}><Icon name="edit" />Modifier</button>
      </div>

      <article className="paper anim-rise overflow-hidden rounded-[1.75rem]">
        <header className="flex flex-col items-center gap-6 px-5 pb-5 pt-7 text-center sm:flex-row sm:items-end sm:px-9 sm:text-left">
          <div className="w-40 flex-none [perspective:900px] sm:w-48">
            <div className="[transform:rotateY(-14deg)] transition-transform duration-500 hover:[transform:rotateY(0deg)]">
              <BookCover book={book} size="full" />
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{[book.genres[0], book.series].filter(Boolean).join(" · ") || "Fiche d’ouvrage"}</p>
            <h1 className="mt-1 break-words text-3xl leading-tight sm:text-4xl">{book.title}</h1>
            {book.subtitle && <p className="serif mt-1 italic opacity-70">{book.subtitle}</p>}
            <p className="mt-2">{authorsLabel(book.authors)}</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
              <Stars value={book.rating} size={34} label="Ma note" onChange={(v) => updateBook(id, { rating: v })} />
              <button className="btn icon-btn" aria-pressed={book.favorite} aria-label={book.favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
                style={book.favorite ? { color: "#a4503b" } : undefined}
                onClick={() => { haptic(14); void updateBook(id, { favorite: !book.favorite }); }}>
                <Icon name="heart" filled={book.favorite} />
              </button>
            </div>
          </div>
        </header>

        <div className="border-y border-ink/10 px-5 py-3 sm:px-9">
          <div className="scroll-x" role="group" aria-label="Statut de lecture">
            {(Object.keys(STATUS_LABELS) as ReadingStatus[]).map((s) => (
              <button key={s} className="chip" aria-pressed={book.status === s} onClick={() => { haptic(); void setStatus(id, s); }}>{STATUS_LABELS[s]}</button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {location && <a className="btn btn-primary" href={`#/maison?livre=${id}`}><Icon name="pin" />Voir dans la maison</a>}
            <button className="btn" onClick={() => setListing(true)}><Icon name="trophy" />Listes</button>
            <button className="btn" onClick={() => { setTab("lectures"); setAddingReading(true); }}><Icon name="journal" />Noter une lecture</button>
          </div>
        </div>

        <div className="flex gap-2 px-5 pt-4 sm:px-9" role="tablist">
          {([["fiche", "Fiche"], ["lectures", `Lectures (${myReadings.length})`], ["notes", `Notes (${myNotes.length})`]] as const).map(([t, label]) => (
            <button key={t} role="tab" aria-selected={tab === t} className="chip" onClick={() => setTab(t)}>{label}</button>
          ))}
        </div>

        <div className="px-5 pb-8 pt-4 sm:px-9" role="tabpanel">
          {tab === "fiche" && (
            <div className="anim-fade grid gap-7 sm:grid-cols-2">
              <section className="flex flex-col gap-4">
                <Review key={book.id} book={book} />
                {book.description && (
                  <div>
                    <h2 className="eyebrow mb-1">Présentation</h2>
                    <p className="serif whitespace-pre-line leading-relaxed">{book.description}</p>
                  </div>
                )}
              </section>
              <section className="flex flex-col gap-5">
                <dl>
                  {rows.filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 border-b border-dotted border-ink/25 py-1.5 text-sm">
                      <dt className="opacity-60">{k}</dt><dd className="text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
                <dl className="text-sm">
                  <h2 className="eyebrow mb-1">Mon exemplaire</h2>
                  {[
                    ["Lectures terminées", String(finished.length)],
                    ["Dernière lecture", finished[0] ? [formatDate(finished[0].startDate), formatDate(finished[0].endDate)].filter(Boolean).join(" → ") || "sans date" : "—"],
                    ["Ajouté le", formatDate(book.createdAt)],
                    ["Format", `${FORMAT_LABELS[book.format]} · ${Math.round(dims.height)} × ${Math.round(dims.width)} mm`],
                    ["Épaisseur", `${dims.thickness.toLocaleString("fr-FR")} mm ${book.dims?.thickness ? "(manuelle)" : "(selon les pages)"}`],
                    ["Emplacement", location?.label ?? (book.owned ? "—" : "Liste d’achats")],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 border-b border-dotted border-ink/25 py-1.5">
                      <dt className="opacity-60">{k}</dt><dd className="text-right">{v}</dd>
                    </div>
                  ))}
                  <div className="flex items-center justify-between py-2">
                    <dt className="opacity-60">Tranche</dt>
                    <dd className="h-5 w-14 rounded" style={{ background: book.spineColor }} />
                  </div>
                </dl>
                {book.tags.length > 0 && <div className="flex flex-wrap gap-2">{book.tags.map((t) => <span key={t} className="chip">#{t}</span>)}</div>}
                {book.owned && book.placement === "auto" && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {settings.librarySort === "manual" ? (
                      <>
                        <span className="opacity-60">Déplacer sur l’étagère</span>
                        <button className="btn icon-btn" aria-label="Déplacer vers la gauche" onClick={() => move(-1)}><Icon name="back" /></button>
                        <button className="btn icon-btn" aria-label="Déplacer vers la droite" onClick={() => move(1)}><Icon name="next" /></button>
                      </>
                    ) : (
                      <button className="btn" onClick={goManual}>Ranger à la main</button>
                    )}
                  </div>
                )}
                <button className="btn self-start" style={{ color: "#8f2f1f" }} onClick={async () => {
                  if (!(await confirm(`Mettre « ${book.title} » à la corbeille ? Ses notes et lectures sont conservées.`, "Mettre à la corbeille"))) return;
                  await trashBook(id);
                  toast("Livre placé dans la corbeille", { label: "Annuler", run: () => void restoreBook(id) });
                  navigate("/collection");
                }}><Icon name="trash" />Retirer de la bibliothèque</button>
              </section>
            </div>
          )}

          {tab === "lectures" && (
            <div className="anim-fade flex flex-col gap-3">
              {addingReading ? <ReadingForm bookId={id} onDone={() => setAddingReading(false)} /> : (
                <button className="btn btn-primary self-start" onClick={() => setAddingReading(true)}><Icon name="plus" />Nouvelle lecture</button>
              )}
              {myReadings.map((r) => <ReadingCard key={r.id} reading={r} />)}
              {!myReadings.length && <p className="serif italic opacity-60">Aucune lecture consignée. Chaque relecture aura sa propre entrée.</p>}
            </div>
          )}

          {tab === "notes" && (
            <div className="anim-fade flex flex-col gap-3">
              <NoteForm bookId={id} />
              {myNotes.map((n) => <NoteCard key={n.id} note={n} />)}
            </div>
          )}
        </div>
      </article>

      {editing && <Sheet title="Modifier l’ouvrage" wide onClose={() => setEditing(false)}><BookEditor book={book} onSaved={() => { setEditing(false); toast("Fiche mise à jour"); }} /></Sheet>}
      {listing && (
        <Sheet title="Mes listes" onClose={() => setListing(false)}>
          <div className="flex flex-col gap-1">
            {lists.filter((l) => l.kind === "manual").map((l) => (
              <label key={l.id} className="flex min-h-12 items-center gap-3">
                <input type="checkbox" className="h-5 w-5 accent-[#e0ad66]" checked={l.bookIds.includes(id)} onChange={() => { haptic(); void toggleInList(l.id, id); }} />
                {l.name}
              </label>
            ))}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={async (e) => {
            e.preventDefault();
            if (!newList.trim()) return;
            await createList({ name: newList.trim(), bookIds: [id] });
            setNewList("");
          }}>
            <input className="input" aria-label="Nom de la nouvelle liste" placeholder="Nouvelle liste…" value={newList} onChange={(e) => setNewList(e.target.value)} />
            <button className="btn btn-primary">Créer</button>
          </form>
        </Sheet>
      )}
    </>
  );
}
