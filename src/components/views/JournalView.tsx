"use client";

import { useState } from "react";
import type { Reading, ReadingState } from "@/lib/types";
import { formatDate, today } from "@/lib/domain/text";
import { deleteReading, saveReading } from "@/lib/store/actions";
import { haptic, useApp } from "../context";
import { BookCover, Empty, Icon, PageHeader, Sheet, Stars } from "../ui";
import BookPicker from "./BookPicker";

const STATE_LABELS: Record<ReadingState, string> = { finished: "Terminée", reading: "En cours", paused: "En pause", abandoned: "Abandonnée" };

export function ReadingForm({ bookId, reading, onDone }: { bookId: string; reading?: Reading; onDone: () => void }) {
  const [f, setF] = useState({
    state: reading?.state ?? ("finished" as ReadingState), startDate: reading?.startDate ?? "",
    endDate: reading ? (reading.endDate ?? "") : today(), rating: reading?.rating ?? null, review: reading?.review ?? "",
  });
  const [error, setError] = useState("");
  return (
    <form className="card flex flex-col gap-3 p-3" onSubmit={async (e) => {
      e.preventDefault();
      const open = f.state === "reading" || f.state === "paused";
      const endDate = open ? undefined : f.endDate || undefined;
      if (f.startDate && endDate && endDate < f.startDate) { setError("La date de fin précède la date de début."); return; }
      await saveReading({ ...reading, ...f, bookId, endDate, startDate: f.startDate || undefined });
      haptic(20);
      onDone();
    }}>
      <div className="grid grid-cols-2 gap-3">
        <label className="field col-span-2">État
          <select className="input" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value as ReadingState })}>
            {Object.entries(STATE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="field">Début<input type="date" className="input" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></label>
        <label className="field">Fin<input type="date" className="input" value={f.endDate} disabled={f.state === "reading" || f.state === "paused"} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></label>
      </div>
      <div className="flex items-center gap-3 text-sm">Note de cette lecture <Stars value={f.rating} size={30} label="Note de cette lecture" onChange={(rating) => setF({ ...f, rating })} /></div>
      <label className="field">Impressions<textarea className="input min-h-20" value={f.review} onChange={(e) => setF({ ...f, review: e.target.value })} /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onDone}>Annuler</button>
        <button className="btn btn-primary">Consigner</button>
      </div>
    </form>
  );
}

export function ReadingCard({ reading, showBook }: { reading: Reading; showBook?: boolean }) {
  const { books, confirm } = useApp();
  const [editing, setEditing] = useState(false);
  const book = books.find((b) => b.id === reading.bookId);
  if (!book) return null;
  if (editing) return <ReadingForm bookId={reading.bookId} reading={reading} onDone={() => setEditing(false)} />;
  return (
    <div className="card flex gap-3 p-3">
      {showBook && <a href={`#/livre/${book.id}`} className="w-14 flex-none" aria-label={book.title}><BookCover book={book} /></a>}
      <div className="min-w-0 flex-1">
        {showBook && <a href={`#/livre/${book.id}`} className="serif block truncate text-lg">{book.title}</a>}
        <p className="text-sm opacity-65">
          {STATE_LABELS[reading.state]} · {[formatDate(reading.startDate), formatDate(reading.endDate)].filter(Boolean).join(" → ") || "sans date"}
        </p>
        <Stars value={reading.rating} />
        {reading.review && <p className="serif mt-1 whitespace-pre-line italic">{reading.review}</p>}
      </div>
      <div className="flex flex-col gap-1 sm:flex-row">
        <button className="btn icon-btn" aria-label="Modifier cette lecture" onClick={() => setEditing(true)}><Icon name="edit" size={16} /></button>
        <button className="btn icon-btn" aria-label="Supprimer cette lecture" onClick={async () => {
          if (await confirm("Supprimer définitivement cette entrée du journal ?", "Supprimer")) await deleteReading(reading.id);
        }}><Icon name="trash" size={16} /></button>
      </div>
    </div>
  );
}

export default function JournalView() {
  const { readings } = useApp();
  const [picking, setPicking] = useState(false);
  const [bookId, setBookId] = useState("");
  const date = (r: Reading) => r.endDate || r.startDate || "";
  const open = readings.filter((r) => r.state === "reading" || r.state === "paused");
  const groups = new Map<string, Reading[]>();
  for (const r of readings.filter((r) => r.state === "finished" || r.state === "abandoned").sort((a, b) => date(b).localeCompare(date(a)))) {
    const key = date(r)
      ? new Date(`${date(r)}T12:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
      : "Sans date";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  return (
    <>
      <PageHeader eyebrow={`${readings.length} entrée${readings.length > 1 ? "s" : ""}`} title="Journal">
        <a className="btn" href="#/bilan"><Icon name="chart" />Bilan</a>
      </PageHeader>
      <button className="btn btn-primary mb-5" onClick={() => setPicking(true)}><Icon name="plus" />Consigner une lecture</button>

      {!readings.length && <Empty title="La première page est blanche"><p>Consignez vos lectures, y compris les anciennes : chaque relecture garde ses dates et sa note.</p></Empty>}
      {open.length > 0 && (
        <section className="mb-7">
          <h2 className="eyebrow mb-2">En ce moment</h2>
          <div className="flex flex-col gap-2">{open.map((r) => <ReadingCard key={r.id} reading={r} showBook />)}</div>
        </section>
      )}
      {[...groups].map(([month, items]) => (
        <section key={month} className="relative mb-7 border-l border-brass/30 pl-4">
          <span className="absolute -left-[5px] top-2 h-2.5 w-2.5 rounded-full bg-brass" />
          <h2 className="mb-2 text-xl capitalize">{month} <span className="text-sm text-cream/45">· {items.length}</span></h2>
          <div className="flex flex-col gap-2">{items.map((r) => <ReadingCard key={r.id} reading={r} showBook />)}</div>
        </section>
      ))}

      {picking && <BookPicker title="Quel livre ?" onClose={() => setPicking(false)} onPick={(id) => { setPicking(false); setBookId(id); }} />}
      {bookId && <Sheet title="Nouvelle lecture" onClose={() => setBookId("")}><ReadingForm bookId={bookId} onDone={() => setBookId("")} /></Sheet>}
    </>
  );
}
