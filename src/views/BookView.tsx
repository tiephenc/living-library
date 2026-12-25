import { useEffect, useMemo, useState } from "react";
import type { Book, Note, NoteKind, Quote, ReadingSession, ReadingStatus, Review, SessionState } from "../domain/types";
import { bookDimensions } from "../domain/dimensions";
import { isWish, unique } from "../domain/filters";
import { authorsLabel, FORMAT_LABELS, formatDate, hash, isoDate, languageName, NOTE_LABELS, plural, SESSION_LABELS, splitList, STATUS_LABELS } from "../domain/text";
import { change, dropIfEmpty, remove, restore, saveNote, saveQuote, saveReview, saveSession, setStatus, toggleInList, trashBook, untrashBook, updateBook } from "../data/actions";
import { Cover } from "../ui/book";
import { AutoText, Button, Chip, Datalist, Empty, Field, IconButton, RatingInput, Segmented, Sheet, Stars, useDesktop } from "../ui/kit";
import { Heard } from "../ui/heard";
import { Icon } from "../ui/icons";
import { Plant, plantAt } from "../ui/flora";
import { back, go, useRoute } from "../ui/router";
import { useApp } from "../ui/store";
import { adaptations } from "../data/cinema";
import BookEditor from "./BookEditor";
import { CINEMA_URL } from "./Shell";

const STATUSES = Object.keys(STATUS_LABELS) as ReadingStatus[];
export function StatusPicker({ book }: { book: Book }) {
  const { toast } = useApp();
  return (
    <div className="chips status-picker" role="group" aria-label="Statut de lecture">
      {STATUSES.map((s) => <Chip key={s} on={book.status === s} onClick={async () => { if (book.status === s) return; await setStatus(book.id, s); toast(s === "reading" ? "Bonne lecture" : s === "read" ? "Lecture consignée au journal" : `Statut : ${STATUS_LABELS[s]}`); }}>{STATUS_LABELS[s]}</Chip>)}
    </div>
  );
}
/** Dans la bibliothèque, ou seulement une envie : le passage de l'un à l'autre, en un geste. */
function Ownership({ book }: { book: Book }) {
  const { toast } = useApp();
  if (book.status !== "to-read") return book.owned ? null : <p className="facts">Lu ou commencé sans le posséder.</p>;
  const wish = isWish(book);
  const move = async () => { await updateBook(book.id, { owned: wish }); toast(wish ? `« ${book.title} » rejoint la bibliothèque` : `« ${book.title} » rejoint vos envies`); };
  return <p className="facts">{wish ? "Une envie, à part de votre bibliothèque. " : "Dans votre bibliothèque, à lire. "}<button type="button" className="inline-btn" onClick={() => void move()}>{wish ? "Je l’ai déjà" : "Je ne l’ai pas, c’est une envie"}</button></p>;
}
const FavoriteButton = ({ book }: { book: Book }) => <IconButton icon="heart" filled={book.favorite} className={book.favorite ? "is-favorite" : ""} label={book.favorite ? "Retirer des favoris" : "Ajouter aux favoris"} aria-pressed={book.favorite} onClick={() => void updateBook(book.id, { favorite: !book.favorite })} />;

/** Volet latéral de la bibliothèque sur ordinateur : l'essentiel sans quitter la grille. */
export function QuickPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { byId, lib } = useApp();
  const book = byId.get(id);
  if (!book) return null;
  const quotes = lib.quotes.filter((q) => q.bookId === id), sessions = lib.readingSessions.filter((s) => s.bookId === id);
  return (
    <aside className="quick" aria-label={`Aperçu de ${book.title}`} key={id}>
      <div className="quick-tools"><FavoriteButton book={book} /><IconButton icon="close" label="Fermer l’aperçu" onClick={onClose} /></div>
      <a href={`#/livre/${id}`} className="quick-cover"><Cover book={book} size="full" /></a>
      <h2>{book.title}</h2><p className="byline">{authorsLabel(book.authors)}</p>
      <RatingInput value={book.rating} onChange={(rating) => void updateBook(id, { rating })} size={28} />
      <StatusPicker book={book} />
      <Ownership book={book} />
      <p className="facts">{[book.publisher, book.publishedDate, book.pageCount && `${book.pageCount} pages`, languageName(book.language)].filter(Boolean).join(" · ")}</p>
      {book.description && <p className="quick-text">{book.description}</p>}
      {quotes[0] && <blockquote>{quotes[0].text}</blockquote>}
      <p className="facts">{plural(sessions.filter((s) => s.state === "finished").length, "lecture")} · {plural(quotes.length, "citation")}</p>
      <a href={`#/livre/${id}`} className="btn btn-primary">Ouvrir la fiche</a>
    </aside>
  );
}

export default function BookView({ id }: { id: string }) {
  const { uid, byId, trash, lib, toast } = useApp();
  const route = useRoute();
  const desktop = useDesktop();
  const [editing, setEditing] = useState<false | "form" | "lookup">(false);
  const [lists, setLists] = useState(false);
  const [history, setHistory] = useState(false);
  const initial = route.params.get("onglet");
  const [tab, setTab] = useState<"lectures" | "critiques" | "carnet">(initial === "carnet" || initial === "critiques" ? initial : "lectures");
  const book = byId.get(id);
  const own = useMemo(() => ({
    sessions: lib.readingSessions.filter((s) => s.bookId === id).sort((a, b) => (b.endDate ?? b.startDate ?? "9").localeCompare(a.endDate ?? a.startDate ?? "9") || b.createdAt - a.createdAt),
    reviews: lib.reviews.filter((r) => r.bookId === id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    notes: lib.notes.filter((n) => n.bookId === id).sort((a, b) => b.createdAt - a.createdAt),
    quotes: lib.quotes.filter((q) => q.bookId === id).sort((a, b) => b.createdAt - a.createdAt),
  }), [lib, id]);

  if (!book) {
    const t = trash.find((b) => b.id === id);
    return <Empty plant="fig" title={t ? `« ${t.title} » est dans la corbeille` : "Ce livre n’est plus dans la bibliothèque"}>{t ? <Button onClick={() => void untrashBook(id)}>Le remettre en rayon</Button> : <a className="btn btn-plain" href="#/bibliotheque">Voir la bibliothèque</a>}</Empty>;
  }
  const finished = own.sessions.filter((s) => s.state === "finished"), latest = own.sessions[0];
  const inLists = lib.lists.filter((l) => l.kind === "manual" && l.bookIds.includes(id));
  const d = bookDimensions(book);
  const facts: [string, React.ReactNode][] = ([
    ["Éditeur", book.publisher], ["Parution", book.publishedDate && formatDate(book.publishedDate)], ["Pages", book.pageCount?.toLocaleString("fr-FR")], ["Langue", languageName(book.language)],
    ["Genre", book.genres.join(", ")], ["Collection éditoriale", book.series], ["ISBN", book.isbn], ["Format", `${FORMAT_LABELS[book.format]}, ${Math.round(d.height)} × ${Math.round(d.width)} × ${String(d.thickness).replace(".", ",")} mm`],
  ] as [string, React.ReactNode][]).filter(([, v]) => v);

  const sections = {
    lectures: <Sessions book={book} sessions={own.sessions} />,
    critiques: <Reviews book={book} reviews={own.reviews} sessions={own.sessions} />,
    carnet: <BookNotes book={book} notes={own.notes} quotes={own.quotes} />,
  };
  return (
    <article className="book">
      <div className="book-tools">
        <IconButton icon="back" label="Retour" onClick={() => back("bibliotheque")} />
        <span className="topbar-group glass">
          <FavoriteButton book={book} />
          <IconButton icon="edit" label="Modifier la fiche" onClick={() => setEditing("form")} />
          <IconButton icon="history" label="Historique des modifications" onClick={() => setHistory(true)} />
          <IconButton icon="trash" label="Mettre à la corbeille" onClick={async () => { await trashBook(id); go("bibliotheque"); toast(`« ${book.title} » est à la corbeille`, { label: "Annuler", run: () => void untrashBook(id) }); }} />
        </span>
      </div>
      <header className="book-hero" style={{ "--cloth": book.spineColor } as React.CSSProperties}>
        <svg className="book-plant" viewBox="0 0 400 400" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><Plant name={plantAt(hash(book.id))} x={290} y={440} rotate={14} scale={1.900} fill="var(--leaf-faint)" line="transparent" /></svg>
        <div className="book-cover"><Cover book={book} size="full" />
          {book.remoteCover && !book.coverId && book.remoteCoverSource && <small>Image : {book.remoteCoverSource}</small>}</div>
        <div className="book-title">
          {book.genres[0] && <p className="aside">{book.genres[0]}</p>}
          <h1>{book.title}</h1>
          {book.subtitle && <p className="subtitle">{book.subtitle}</p>}
          <p className="byline">{book.authors.length ? book.authors.map((a, i) => <span key={a}>{i > 0 && ", "}<a href={`#/recherche?auteur=${encodeURIComponent(a)}`}>{a}</a></span>) : "Auteur inconnu"}</p>
          <RatingInput value={book.rating} onChange={(rating) => void updateBook(id, { rating })} size={desktop ? 32 : 36} />
          <StatusPicker book={book} />
          <Ownership book={book} />
          <p className="facts">
            {finished.length ? `${plural(finished.length, "lecture")}. ` : ""}
            {latest?.startDate && `Commencé le ${formatDate(latest.startDate)}. `}{latest?.endDate && `Terminé le ${formatDate(latest.endDate)}.`}
          </p>
          {((!book.coverId && !book.remoteCover) || !book.description || !book.pageCount) && <button type="button" className="inline-btn" onClick={() => setEditing("lookup")}>Compléter la fiche (couverture, éditeur, pages…)</button>}
        </div>
      </header>

      <div className="book-body">
        <div className="book-main">
          {desktop
            ? <div className="book-sections"><section><h2>Critiques</h2>{sections.critiques}</section><section><h2>Carnet du livre</h2>{sections.carnet}</section></div>
            : <><Segmented label="Sections de la fiche" value={tab} onChange={setTab} options={[{ value: "lectures", label: `Lectures${own.sessions.length ? ` ${own.sessions.length}` : ""}` }, { value: "critiques", label: `Critiques${own.reviews.length ? ` ${own.reviews.length}` : ""}` }, { value: "carnet", label: `Carnet${own.notes.length + own.quotes.length ? ` ${own.notes.length + own.quotes.length}` : ""}` }]} /><section key={tab} className="tab-panel">{sections[tab]}</section></>}
        </div>
        <aside className="book-aside">
          {desktop && <section><h2>Lectures</h2>{sections.lectures}</section>}
          {book.description && <section><h2>À propos</h2><Clamp text={book.description} /></section>}
          <section>
            <h2>Rangé dans</h2>
            <div className="chips">
              {lib.collections.filter((c) => book.collectionIds.includes(c.id)).map((c) => <a key={c.id} className="chip" href={`#/collection/${c.id}`}>{c.name}</a>)}
              {inLists.map((l) => <a key={l.id} className="chip" href={`#/liste/${l.id}`}>{l.name}{` · n° ${l.bookIds.indexOf(id) + 1}`}</a>)}
              {book.tags.map((t) => <a key={t} className="chip chip-tag" href={`#/recherche?tag=${encodeURIComponent(t)}`}>{t}</a>)}
              <button type="button" className="chip chip-add" onClick={() => setLists(true)}><Icon name="plus" size={15} />Classer</button>
            </div>
          </section>
          <OnScreen book={book} />
          <Heard uid={uid} field="book" id={book.id} title={book.title} detail={book.authors[0]} />
          <section><h2>Fiche bibliographique</h2><dl className="facts-list">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
        </aside>
      </div>
      {editing && <BookEditor book={book} lookup={editing === "lookup"} onClose={() => setEditing(false)} />}
      {lists && <Classify book={book} onClose={() => setLists(false)} />}
      {history && <History book={book} onClose={() => setHistory(false)} />}
    </article>
  );
}

/** Films et séries reliés à ce livre dans The Living Cinema. Muet si l'autre application n'a jamais servi. */
function OnScreen({ book }: { book: Book }) {
  const { uid } = useApp();
  const [found, setFound] = useState<Awaited<ReturnType<typeof adaptations>>>([]);
  useEffect(() => { let alive = true; adaptations(uid, book.id).then((r) => alive && setFound(r)).catch(() => {}); return () => { alive = false; }; }, [uid, book.id]);
  const add = new URLSearchParams({ ajouter: book.title, livre: book.id, livreTitre: book.title, ...(book.authors[0] ? { auteur: book.authors[0] } : {}) });
  return (
    <section><h2>À l’écran</h2>
      <div className="chips">
        {found.map((t) => <a key={t.id} className="chip" href={`${CINEMA_URL}#/titre/${t.id}`}>{t.title}{t.year && `, ${t.year}`}</a>)}
        <a className="chip chip-add" href={`${CINEMA_URL}#/accueil?${add}`}>Trouver une adaptation</a>
      </div>
    </section>
  );
}

function Clamp({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return <><p className={`description ${open || text.length < 420 ? "" : "clamped"}`}>{text}</p>{text.length >= 420 && <button type="button" className="inline-btn" onClick={() => setOpen(!open)}>{open ? "Réduire" : "Lire la suite"}</button>}</>;
}

function Classify({ book, onClose }: { book: Book; onClose: () => void }) {
  const { lib } = useApp();
  const [tags, setTags] = useState(book.tags.join(", "));
  const manual = lib.lists.filter((l) => l.kind === "manual");
  return (
    <Sheet title="Classer ce livre" onClose={() => { void updateBook(book.id, { tags: splitList(tags) }); onClose(); }}>
      <div className="stack-form">
        <Field label="Tags, séparés par des virgules"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} list="tous-tags" onBlur={() => void updateBook(book.id, { tags: splitList(tags) })} /></Field>
        <Datalist id="tous-tags" values={unique(lib.books.flatMap((b) => b.tags))} />
        <fieldset><legend>Collections</legend><div className="checks">{lib.collections.map((c) => <label key={c.id}><input type="checkbox" checked={book.collectionIds.includes(c.id)} onChange={(e) => void updateBook(book.id, { collectionIds: e.target.checked ? [...book.collectionIds, c.id] : book.collectionIds.filter((x) => x !== c.id) })} />{c.name}</label>)}{!lib.collections.length && <p className="hint">Créez une collection depuis la bibliothèque, présentation « Collections ».</p>}</div></fieldset>
        <fieldset><legend>Listes</legend><div className="checks">{manual.map((l) => <label key={l.id}><input type="checkbox" checked={l.bookIds.includes(book.id)} onChange={() => void toggleInList(l.id, book.id)} />{l.name}</label>)}{!manual.length && <p className="hint">Créez une liste depuis les classements.</p>}</div></fieldset>
      </div>
    </Sheet>
  );
}

const FIELD_NAMES: Record<string, string> = { title: "Titre", subtitle: "Sous-titre", authors: "Auteurs", publisher: "Éditeur", publishedDate: "Parution", pageCount: "Pages", isbn: "ISBN", language: "Langue", genres: "Genres", series: "Collection éditoriale", description: "Description", rating: "Note", status: "Statut", text: "Texte", page: "Page", comment: "Commentaire" };
export const fieldName = (f: string) => ({ ...FIELD_NAMES, tags: "Tags", spineColor: "Couleur", coverId: "Couverture", bookIds: "Ordre de la liste", deleted: "Suppression", thoughts: "Réflexions", startDate: "Début", endDate: "Fin", state: "État", name: "Nom", trashedAt: "Corbeille", favorite: "Favori", height: "Hauteur", width: "Largeur", thickness: "Épaisseur", format: "Format", orientation: "Orientation", owned: "Possession", kind: "Type", date: "Date", hidden: "Visibilité", rules: "Règles", visibility: "Visibilité", color: "Couleur" })[f] ?? f;
export const showValue = (v: unknown): string => v === null || v === undefined || v === "" ? "(vide)" : Array.isArray(v) ? v.join(", ") : v === true ? "oui" : v === false ? "non" : typeof v === "object" ? "réglages" : STATUS_LABELS[v as ReadingStatus] ?? String(v);
function History({ book, onClose }: { book: Book; onClose: () => void }) {
  const { toast } = useApp();
  const log = [...(book.log ?? [])].reverse();
  return (
    <Sheet title="Historique de la fiche" onClose={onClose}>
      {!log.length && <p className="hint">Les anciennes valeurs de la fiche apparaîtront ici après une modification synchronisée. Les douze dernières étapes sont gardées.</p>}
      <ol className="history">{log.map((l, i) => (
        <li key={i}><p className="aside">{new Date(l.at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}, {l.by}</p>
          {Object.entries(l.prev).map(([f, v]) => <p key={f}><b>{fieldName(f)}</b> valait « {showValue(v).slice(0, 240)} » <button type="button" className="inline-btn" onClick={() => { void change("books", book.id, { [f]: v } as never); toast(`${fieldName(f)} : ancienne valeur rétablie`); }}>Rétablir</button></p>)}</li>
      ))}</ol>
    </Sheet>
  );
}

// ───────────── Lectures ─────────────

function Sessions({ book, sessions }: { book: Book; sessions: ReadingSession[] }) {
  const [form, setForm] = useState<ReadingSession | "new" | null>(null);
  return (
    <>
      <ol className="sessions">
        {sessions.map((s, i) => (
          <li key={s.id}>
            <button type="button" onClick={() => setForm(s)} aria-label={`Modifier la lecture ${sessions.length - i}`}>
              <span className="session-n">{sessions.length - i}</span>
              <span><strong>{s.state === "finished" ? s.endDate ? `Terminée le ${formatDate(s.endDate)}` : "Terminée, sans date" : SESSION_LABELS[s.state]}</strong><small>{s.startDate ? `Commencée le ${formatDate(s.startDate)}` : "Début non noté"}</small></span>
              <Stars value={s.rating} size={13} />
            </button>
            {s.thoughts && <p className="session-thoughts">{s.thoughts}</p>}
          </li>
        ))}
      </ol>
      {!sessions.length && <p className="hint">Aucune lecture consignée. Choisissez « En cours » pour commencer, ou notez une lecture passée.</p>}
      <Button icon="plus" onClick={() => setForm("new")}>{sessions.length ? "Ajouter une relecture" : "Consigner une lecture"}</Button>
      {form && <SessionForm book={book} session={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
    </>
  );
}

export function SessionForm({ book, session, onClose }: { book: Book; session?: ReadingSession; onClose: () => void }) {
  const { toast } = useApp();
  const [state, setState] = useState<SessionState>(session?.state ?? "finished");
  const [startDate, setStart] = useState(session?.startDate ?? "");
  const [endDate, setEnd] = useState(session ? session.endDate ?? "" : isoDate());
  const [rating, setRating] = useState<number | null>(session?.rating ?? null);
  const [thoughts, setThoughts] = useState(session?.thoughts ?? "");
  const [error, setError] = useState("");
  const ended = state === "finished" || state === "abandoned";
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ended && startDate && endDate && endDate < startDate) { setError("La fin précède le début."); return; }
    await saveSession({ bookId: book.id, state, startDate: startDate || null, endDate: ended ? endDate || null : null, rating, thoughts: thoughts.trim() || null }, session?.id);
    toast(session ? "Lecture modifiée" : "Lecture consignée au journal");
    onClose();
  };
  return (
    <Sheet title={session ? "Modifier la lecture" : "Consigner une lecture"} onClose={onClose}
      footer={<>{session && <Button kind="danger" onClick={() => { void remove("readingSessions", session.id); toast("Lecture supprimée", { label: "Annuler", run: () => void restore("readingSessions", session) }); onClose(); }}>Supprimer</Button>}<Button kind="primary" type="submit" form="session-form">{session ? "Enregistrer" : "Consigner"}</Button></>}>
      <form id="session-form" className="stack-form" onSubmit={save}>
        <Segmented label="État" value={state} onChange={setState} options={(Object.keys(SESSION_LABELS) as SessionState[]).map((v) => ({ value: v, label: SESSION_LABELS[v] }))} />
        <div className="form-grid"><Field label="Début"><input className="input" type="date" value={startDate} onChange={(e) => setStart(e.target.value)} /></Field>{ended && <Field label="Fin"><input className="input" type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} /></Field>}</div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="field"><span>Note de cette lecture</span><RatingInput label="Note de cette lecture" value={rating} onChange={setRating} /></div>
        <Field label="Réflexions"><textarea className="input" rows={4} value={thoughts} onChange={(e) => setThoughts(e.target.value)} placeholder="Ce que cette lecture a changé, éclairé, laissé en suspens…" /></Field>
      </form>
    </Sheet>
  );
}

// ───────────── Critiques ─────────────

function Reviews({ book, reviews, sessions }: { book: Book; reviews: Review[]; sessions: ReadingSession[] }) {
  const [edit, setEdit] = useState<string | null>(null);
  const current = reviews.find((r) => r.id === edit);
  return (
    <>
      {reviews.map((r) => <ReviewCard key={r.id} review={r} onEdit={() => setEdit(r.id)} />)}
      {!reviews.length && <p className="hint">Vous n’avez pas encore écrit sur ce livre.</p>}
      <Button icon="edit" onClick={async () => setEdit(await saveReview({ bookId: book.id, rating: book.rating }))}>Écrire une critique</Button>
      {current && <ReviewEditor review={current} sessions={sessions} onClose={() => { setTimeout(() => void dropIfEmpty("reviews", current.id), 50); setEdit(null); }} />}
    </>
  );
}
export function ReviewCard({ review: r, onEdit, book }: { review: Review; onEdit: () => void; book?: Book }) {
  const [reveal, setReveal] = useState(false);
  return (
    <article className="review">
      <header>{book && <a href={`#/livre/${book.id}`} className="review-book"><Cover book={book} /></a>}
        <div>{book && <a href={`#/livre/${book.id}`} className="review-of">{book.title}</a>}{r.title && <h3>{r.title}</h3>}<p className="aside">{formatDate(r.date, "long")}{r.hidden && ", masquée"}</p></div><Stars value={r.rating} /><IconButton icon="edit" size={18} label="Modifier la critique" onClick={onEdit} /></header>
      {r.hidden && !reveal ? <button type="button" className="inline-btn" onClick={() => setReveal(true)}>Afficher cette critique masquée</button> : <p className="review-text">{r.text}</p>}
      {r.tags.length > 0 && <p className="tags">{r.tags.join(", ")}</p>}
    </article>
  );
}
export function ReviewEditor({ review: r, sessions, onClose }: { review: Review; sessions: ReadingSession[]; onClose: () => void }) {
  const { toast } = useApp();
  const save = (patch: Partial<Review>, base?: Record<string, unknown>) => saveReview({ bookId: r.bookId, ...patch }, r.id, base);
  return (
    <Sheet title="Critique" wide onClose={onClose} footer={<><Button kind="danger" onClick={() => { void remove("reviews", r.id); if (r.text) toast("Critique supprimée", { label: "Annuler", run: () => void restore("reviews", r) }); onClose(); }}>Supprimer</Button><Button kind="primary" onClick={onClose}>Terminer</Button></>}>
      <div className="stack-form">
        <AutoText multiline={false} aria-label="Titre de la critique" className="title-input" placeholder="Titre (facultatif)" maxLength={300} value={r.title ?? ""} onSave={(t, b) => save({ title: t || null }, { title: b || null })} />
        <AutoText aria-label="Texte de la critique" className="writing" rows={8} placeholder="Ce que ce livre a laissé en vous…" value={r.text} onSave={(t, b) => save({ text: t }, { text: b })} />
        <div className="form-grid">
          <div className="field"><span>Note associée</span><RatingInput label="Note associée" value={r.rating} onChange={(rating) => void save({ rating })} size={28} /></div>
          <Field label="Date"><input className="input" type="date" value={r.date} onChange={(e) => e.target.value && void save({ date: e.target.value })} /></Field>
          <Field label="Lecture concernée"><select className="input" value={r.sessionId ?? ""} onChange={(e) => void save({ sessionId: e.target.value || null })}><option value="">Le livre en général</option>{sessions.map((s, i) => <option key={s.id} value={s.id}>Lecture {sessions.length - i}{s.endDate ? `, ${formatDate(s.endDate)}` : ""}</option>)}</select></Field>
          <Field label="Tags"><AutoText multiline={false} value={r.tags.join(", ")} onSave={(t) => save({ tags: splitList(t) })} /></Field>
        </div>
        <label className="check"><input type="checkbox" checked={r.hidden} onChange={(e) => void save({ hidden: e.target.checked })} />Masquer cette critique dans les vues principales</label>
        <p className="hint">Enregistrement automatique.</p>
      </div>
    </Sheet>
  );
}

// ───────────── Carnet du livre ─────────────

function BookNotes({ book, notes, quotes }: { book: Book; notes: Note[]; quotes: Quote[] }) {
  const [edit, setEdit] = useState<{ type: "note" | "quote"; id: string } | null>(null);
  const items = [...notes.map((n) => ({ type: "note" as const, item: n })), ...quotes.map((q) => ({ type: "quote" as const, item: q }))].sort((a, b) => b.item.createdAt - a.item.createdAt);
  return (
    <>
      <div className="row">
        <Button icon="quote" onClick={async () => setEdit({ type: "quote", id: await saveQuote({ bookId: book.id }) })}>Citation</Button>
        <Button icon="edit" onClick={async () => setEdit({ type: "note", id: await saveNote({ bookId: book.id }) })}>Note</Button>
      </div>
      {!items.length && <p className="hint">Recopiez une phrase qui vous arrête, ou notez une idée au vol.</p>}
      <div className="passages">{items.map((x) => x.type === "quote" ? <QuoteCard key={x.item.id} quote={x.item} onEdit={() => setEdit({ type: "quote", id: x.item.id })} /> : <NoteCard key={x.item.id} note={x.item} onEdit={() => setEdit({ type: "note", id: x.item.id })} />)}</div>
      <PassageEditor edit={edit} onClose={() => setEdit(null)} />
    </>
  );
}
export function PassageEditor({ edit, onClose }: { edit: { type: "note" | "quote"; id: string } | null; onClose: () => void }) {
  const { lib } = useApp();
  if (!edit) return null;
  if (edit.type === "quote") { const q = lib.quotes.find((x) => x.id === edit.id); return q ? <QuoteEditor quote={q} onClose={onClose} /> : null; }
  const n = lib.notes.find((x) => x.id === edit.id);
  return n ? <NoteEditor note={n} onClose={onClose} /> : null;
}
const Source = ({ book }: { book?: Book }) => (book ? <a href={`#/livre/${book.id}?onglet=carnet`} className="passage-source">{book.title}<small>{authorsLabel(book.authors)}</small></a> : null);
export function QuoteCard({ quote: q, onEdit, book }: { quote: Quote; onEdit: () => void; book?: Book }) {
  return (
    <article className="passage passage-quote">
      <blockquote>{q.text}</blockquote>
      {q.comment && <p className="passage-comment">{q.comment}</p>}
      <footer><Source book={book} /><span className="aside">{q.page && `p. ${q.page}, `}{formatDate(q.date)}{q.tags.length > 0 && `, ${q.tags.join(", ")}`}</span><IconButton icon="edit" size={17} label="Modifier la citation" onClick={onEdit} /></footer>
    </article>
  );
}
export function NoteCard({ note: n, onEdit, book }: { note: Note; onEdit: () => void; book?: Book }) {
  return (
    <article className="passage">
      <p className="passage-text">{n.text || "Note vide"}</p>
      <footer><Source book={book} /><span className="aside">{NOTE_LABELS[n.kind]}, {n.page && `p. ${n.page}, `}{formatDate(n.date)}{n.tags.length > 0 && `, ${n.tags.join(", ")}`}</span><IconButton icon="edit" size={17} label="Modifier la note" onClick={onEdit} /></footer>
    </article>
  );
}
function QuoteEditor({ quote: q, onClose }: { quote: Quote; onClose: () => void }) {
  const { toast } = useApp();
  const save = (patch: Partial<Quote>, base?: Record<string, unknown>) => saveQuote({ bookId: q.bookId, ...patch }, q.id, base);
  // Après la fermeture, qui enregistre d'abord le texte en cours.
  const close = () => { setTimeout(() => void dropIfEmpty("quotes", q.id), 50); onClose(); };
  return (
    <Sheet title="Citation" onClose={close}
      footer={<><Button kind="danger" onClick={() => { void remove("quotes", q.id); if (q.text) toast("Citation supprimée", { label: "Annuler", run: () => void restore("quotes", q) }); onClose(); }}>Supprimer</Button><Button kind="primary" type="submit" form="passage">Terminer</Button></>}>
      <form id="passage" className="stack-form" onSubmit={(e) => { e.preventDefault(); close(); }}>
        <AutoText aria-label="Texte de la citation" className="writing" rows={5} placeholder="Le passage, tel qu’il est écrit" value={q.text} onSave={(t, b) => save({ text: t }, { text: b })} />
        <div className="form-grid"><Field label="Page"><AutoText multiline={false} inputMode="numeric" maxLength={40} value={q.page ?? ""} onSave={(t, b) => save({ page: t || null }, { page: b || null })} /></Field><Field label="Date"><input className="input" type="date" value={q.date} onChange={(e) => e.target.value && void save({ date: e.target.value })} /></Field></div>
        <Field label="Commentaire personnel"><AutoText rows={2} value={q.comment ?? ""} onSave={(t, b) => save({ comment: t || null }, { comment: b || null })} /></Field>
        <Field label="Tags, séparés par des virgules"><AutoText multiline={false} value={q.tags.join(", ")} onSave={(t) => save({ tags: splitList(t) })} /></Field>
      </form>
    </Sheet>
  );
}
function NoteEditor({ note: n, onClose }: { note: Note; onClose: () => void }) {
  const { toast } = useApp();
  const save = (patch: Partial<Note>, base?: Record<string, unknown>) => saveNote({ bookId: n.bookId, ...patch }, n.id, base);
  const close = () => { setTimeout(() => void dropIfEmpty("notes", n.id), 50); onClose(); };
  return (
    <Sheet title="Note" onClose={close}
      footer={<><Button kind="danger" onClick={() => { void remove("notes", n.id); if (n.text) toast("Note supprimée", { label: "Annuler", run: () => void restore("notes", n) }); onClose(); }}>Supprimer</Button><Button kind="primary" onClick={close}>Terminer</Button></>}>
      <div className="stack-form">
        <div className="chips">{(Object.keys(NOTE_LABELS) as NoteKind[]).map((k) => <Chip key={k} on={n.kind === k} onClick={() => void save({ kind: k })}>{NOTE_LABELS[k]}</Chip>)}</div>
        <AutoText aria-label="Texte de la note" className="writing" rows={7} placeholder="Votre pensée, votre remarque…" value={n.text} onSave={(t, b) => save({ text: t }, { text: b })} />
        <div className="form-grid"><Field label="Page"><AutoText multiline={false} maxLength={40} value={n.page ?? ""} onSave={(t, b) => save({ page: t || null }, { page: b || null })} /></Field><Field label="Date"><input className="input" type="date" value={n.date} onChange={(e) => e.target.value && void save({ date: e.target.value })} /></Field></div>
        <Field label="Tags, séparés par des virgules"><AutoText multiline={false} value={n.tags.join(", ")} onSave={(t) => save({ tags: splitList(t) })} /></Field>
        <p className="hint">Enregistrement automatique.</p>
      </div>
    </Sheet>
  );
}
