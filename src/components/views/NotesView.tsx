"use client";

import { useState } from "react";
import type { Note, NoteType } from "@/lib/types";
import { formatDate, normalize, splitList } from "@/lib/domain/text";
import { deleteNote, saveNote } from "@/lib/store/actions";
import { haptic, useApp } from "../context";
import { Empty, Icon, PageHeader, Sheet } from "../ui";
import BookPicker from "./BookPicker";

const TYPES: Record<NoteType, string> = { note: "Note", quote: "Citation", annotation: "Annotation", reflection: "Réflexion" };

export function NoteForm({ bookId, note, onDone }: { bookId: string; note?: Note; onDone?: () => void }) {
  const [type, setType] = useState<NoteType>(note?.type ?? "note");
  const [text, setText] = useState(note?.text ?? "");
  const [page, setPage] = useState(note?.page ?? "");
  const [tags, setTags] = useState(note?.tags.join(", ") ?? "");
  const [comment, setComment] = useState(note?.comment ?? "");
  return (
    <form className="card flex flex-col gap-3 p-3" onSubmit={async (e) => {
      e.preventDefault();
      if (!text.trim()) return;
      await saveNote({ ...note, bookId, type, text: text.trim(), page: page.trim(), tags: splitList(tags), comment: comment.trim() });
      haptic(20);
      if (!note) { setText(""); setPage(""); setTags(""); setComment(""); }
      onDone?.();
    }}>
      <div className="scroll-x" role="group" aria-label="Type de note">
        {(Object.keys(TYPES) as NoteType[]).map((t) => <button type="button" key={t} className="chip" aria-pressed={type === t} onClick={() => setType(t)}>{TYPES[t]}</button>)}
      </div>
      <textarea className="input serif min-h-24" required aria-label="Texte" placeholder={type === "quote" ? "« La phrase qu’il faut garder… »" : "Écrivez…"} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="grid grid-cols-[6rem_1fr] gap-2">
        <input className="input" aria-label="Page" placeholder="Page" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value)} />
        <input className="input" aria-label="Tags" placeholder="Tags, séparés par des virgules" value={tags} onChange={(e) => setTags(e.target.value)} />
      </div>
      {type === "quote" && <input className="input" aria-label="Commentaire" placeholder="Mon commentaire (facultatif)" value={comment} onChange={(e) => setComment(e.target.value)} />}
      <div className="flex justify-end gap-2">
        {onDone && <button type="button" className="btn" onClick={onDone}>Annuler</button>}
        <button className="btn btn-primary">{note ? "Enregistrer" : "Ajouter au carnet"}</button>
      </div>
    </form>
  );
}

export function NoteCard({ note, showBook }: { note: Note; showBook?: boolean }) {
  const { books, confirm } = useApp();
  const [editing, setEditing] = useState(false);
  const book = books.find((b) => b.id === note.bookId);
  if (editing) return <NoteForm bookId={note.bookId} note={note} onDone={() => setEditing(false)} />;
  return (
    <article className="card p-4">
      <p className="eyebrow">{TYPES[note.type]}{note.page && ` · p. ${note.page}`}</p>
      <p className={`serif mt-1 whitespace-pre-line break-words text-[1.05rem] leading-relaxed ${note.type === "quote" ? "italic" : ""}`}>
        {note.type === "quote" ? `« ${note.text} »` : note.text}
      </p>
      {note.comment && <p className="mt-1 text-sm opacity-70">{note.comment}</p>}
      {showBook && book && <a href={`#/livre/${book.id}`} className="mt-2 block text-sm underline decoration-brass/60 underline-offset-4">{book.title}{book.authors[0] && `, ${book.authors[0]}`}</a>}
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className="text-xs opacity-50">
          {note.tags.map((t) => `#${t} `)}
          <span className="block">Créée le {formatDate(note.createdAt)}{note.updatedAt - note.createdAt > 60_000 && ` · modifiée le ${formatDate(note.updatedAt)}`}</span>
        </p>
        <div className="flex gap-1">
          <button className="btn icon-btn" aria-label="Modifier la note" onClick={() => setEditing(true)}><Icon name="edit" size={16} /></button>
          <button className="btn icon-btn" aria-label="Supprimer la note" onClick={async () => {
            if (await confirm("Supprimer définitivement cette note ?", "Supprimer")) await deleteNote(note.id);
          }}><Icon name="trash" size={16} /></button>
        </div>
      </div>
    </article>
  );
}

export default function NotesView() {
  const { notes, books } = useApp();
  const [q, setQ] = useState("");
  const [type, setType] = useState<NoteType | "">("");
  const [tag, setTag] = useState("");
  const [picking, setPicking] = useState(false);
  const [bookId, setBookId] = useState("");
  const titles = new Map(books.map((b) => [b.id, `${b.title} ${b.authors.join(" ")}`]));
  const tags = [...new Set(notes.flatMap((n) => n.tags))].sort();
  const needle = normalize(q);
  const found = notes
    .filter((n) => (!type || n.type === type) && (!tag || n.tags.includes(tag)))
    .filter((n) => !needle || normalize(`${n.text} ${n.comment ?? ""} ${n.tags.join(" ")} ${titles.get(n.bookId)}`).includes(needle))
    .sort((a, b) => b.createdAt - a.createdAt);

  return (
    <>
      <PageHeader eyebrow="Privé · sur cet appareil" title="Carnet" />
      <div className="glass mb-3 flex items-center gap-2 rounded-full py-1.5 pl-4 pr-2">
        <Icon name="search" />
        <input type="search" className="min-h-11 min-w-0 flex-1 bg-transparent outline-none placeholder:text-cream/40" aria-label="Rechercher dans mes notes" placeholder="Un mot, une expression…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="scroll-x mb-2">
        <button className="chip" aria-pressed={!type} onClick={() => setType("")}>Tout ({notes.length})</button>
        {(Object.keys(TYPES) as NoteType[]).map((t) => <button key={t} className="chip" aria-pressed={type === t} onClick={() => setType(t)}>{TYPES[t]}s</button>)}
      </div>
      {tags.length > 0 && <div className="scroll-x mb-2">{tags.map((t) => <button key={t} className="chip" aria-pressed={tag === t} onClick={() => setTag(tag === t ? "" : t)}>#{t}</button>)}</div>}
      <button className="btn btn-primary my-3" disabled={!books.length} onClick={() => setPicking(true)}><Icon name="plus" />Nouvelle note</button>

      {!notes.length ? <Empty title="Un carnet encore vierge"><p>Citations avec leur page, annotations, réflexions : tout se retrouve ici.</p></Empty>
        : !found.length ? <Empty title="Rien ne correspond à cette recherche" />
        : <div className="columns-1 gap-3 md:columns-2">{found.map((n) => <div key={n.id} className="mb-3 break-inside-avoid"><NoteCard note={n} showBook /></div>)}</div>}

      {picking && <BookPicker title="À propos de quel livre ?" onClose={() => setPicking(false)} onPick={(id) => { setPicking(false); setBookId(id); }} />}
      {bookId && <Sheet title="Nouvelle note" onClose={() => setBookId("")}><NoteForm bookId={bookId} onDone={() => setBookId("")} /></Sheet>}
    </>
  );
}
