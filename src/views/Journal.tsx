import { useMemo, useState } from "react";
import type { Book, ReadingSession } from "../domain/types";
import { authorsLabel, normalize, plural, SESSION_LABELS } from "../domain/text";
import { Cover } from "../ui/book";
import { Button, Empty, PageHead, Segmented, Sheet, Stars, useProgressive } from "../ui/kit";
import { Icon } from "../ui/icons";
import { useApp } from "../ui/store";
import { ReviewCard, ReviewEditor, SessionForm } from "./BookView";

const month = (d: string) => new Date(`${d.slice(0, 7)}-15T12:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

export default function Journal() {
  const { lib, byId } = useApp();
  const [tab, setTab] = useState<"journal" | "critiques">("journal");
  const [year, setYear] = useState("");
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState<{ book: Book; session?: ReadingSession } | null>(null);
  const [review, setReview] = useState<string | null>(null);

  const entries = useMemo(() => {
    const date = (s: ReadingSession) => (s.state === "finished" || s.state === "abandoned" ? s.endDate : s.startDate) ?? "";
    // Rang de chaque lecture pour un même livre : « 2e lecture ».
    const rank = new Map<string, number>(), seen = new Map<string, number>();
    for (const s of [...lib.readingSessions].sort((a, b) => date(a).localeCompare(date(b)) || a.createdAt - b.createdAt)) { const n = (seen.get(s.bookId) ?? 0) + 1; seen.set(s.bookId, n); rank.set(s.id, n); }
    return lib.readingSessions.map((s) => ({ s, date: date(s), n: rank.get(s.id)! })).sort((a, b) => (b.date || "0").localeCompare(a.date || "0") || b.s.createdAt - a.s.createdAt);
  }, [lib.readingSessions]);
  const years = [...new Set(entries.map((e) => e.date.slice(0, 4)).filter(Boolean))];
  const visible = entries.filter((e) => !year || e.date.startsWith(year));
  const { shown, sentinel } = useProgressive(visible.length, 60, year);
  const groups = new Map<string, typeof visible>();
  for (const e of visible.slice(0, shown)) { const k = e.date ? month(e.date) : "Sans date"; groups.set(k, [...(groups.get(k) ?? []), e]); }
  const reviews = useMemo(() => [...lib.reviews].filter((r) => r.text && !r.hidden).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt), [lib.reviews]);
  const editing = lib.reviews.find((r) => r.id === review);

  return (
    <>
      <PageHead title="Journal" note={plural(entries.filter((e) => e.s.state === "finished").length, "lecture achevée", "lectures achevées")}><Button kind="primary" icon="plus" onClick={() => setPicking(true)} disabled={!lib.books.length}>Consigner</Button></PageHead>
      <div className="toolbar-row">
        <Segmented label="Vue" value={tab} onChange={setTab} options={[{ value: "journal", label: "Lectures" }, { value: "critiques", label: "Critiques" }]} />
        {tab === "journal" && years.length > 1 && <select className="input input-auto" aria-label="Année" value={year} onChange={(e) => setYear(e.target.value)}><option value="">Toutes</option>{years.map((y) => <option key={y}>{y}</option>)}</select>}
      </div>
      {tab === "journal" ? (
        !entries.length ? <Empty plant="fern" title="Votre première page est blanche"><p>Chaque lecture achevée prend place ici, relectures comprises.</p></Empty> :
        <div className="diary">
          {[...groups].map(([name, list]) => (
            <section key={name}>
              <h2>{name}</h2>
              <ol>{list.map(({ s, date, n }) => { const b = byId.get(s.bookId)!; return (
                <li key={s.id}>
                  <span className="diary-day">{date ? Number(date.slice(8)) : "·"}</span>
                  <a href={`#/livre/${b.id}`} tabIndex={-1} aria-hidden="true"><Cover book={b} /></a>
                  <button type="button" onClick={() => setForm({ book: b, session: s })}>
                    <strong>{b.title}</strong><span>{authorsLabel(b.authors)}</span>
                    <small>{s.state !== "finished" && SESSION_LABELS[s.state]}{n > 1 && <><Icon name="rotate" size={13} /> {n}e lecture</>}</small>
                    {s.thoughts && <em>{s.thoughts}</em>}
                  </button>
                  <Stars value={s.rating} />
                </li>
              ); })}</ol>
            </section>
          ))}
          {sentinel}
        </div>
      ) : !reviews.length ? <Empty plant="fig" title="Pas encore de critique"><p>Écrivez-les depuis la fiche d’un livre.</p></Empty>
        : <div className="reviews">{reviews.map((r) => <ReviewCard key={r.id} review={r} book={byId.get(r.bookId)} onEdit={() => setReview(r.id)} />)}</div>}
      {picking && <BookPicker title="Quel livre avez-vous lu ?" onClose={() => setPicking(false)} onPick={(b) => { setPicking(false); setForm({ book: b }); }} />}
      {form && <SessionForm key={form.session?.id ?? form.book.id} {...form} onClose={() => setForm(null)} />}
      {editing && <ReviewEditor review={editing} sessions={lib.readingSessions.filter((s) => s.bookId === editing.bookId)} onClose={() => setReview(null)} />}
    </>
  );
}

export function BookPicker({ title, onPick, onClose, chosen }: { title: string; onPick: (b: Book) => void; onClose: () => void; chosen?: string[] }) {
  const { lib } = useApp();
  const [q, setQ] = useState("");
  const books = useMemo(() => { const t = normalize(q); return lib.books.filter((b) => normalize(`${b.title} ${b.authors.join(" ")}`).includes(t)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60); }, [lib.books, q]);
  return (
    <Sheet title={title} onClose={onClose} footer={chosen ? <Button kind="primary" onClick={onClose}>Terminer</Button> : undefined}>
      <label className="search-field"><Icon name="search" size={19} /><input type="search" autoFocus placeholder="Titre ou auteur" aria-label="Chercher un livre" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="picker">{books.map((b) => <li key={b.id}><button type="button" aria-pressed={chosen?.includes(b.id)} onClick={() => onPick(b)}><Cover book={b} /><span><strong>{b.title}</strong><small>{authorsLabel(b.authors)}</small></span>{chosen?.includes(b.id) && <Icon name="check" />}</button></li>)}</ul>
      {!books.length && <p className="hint">Aucun livre de ce nom dans la bibliothèque.</p>}
    </Sheet>
  );
}
