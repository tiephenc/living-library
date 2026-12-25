import { useEffect, useMemo, useState } from "react";
import type { ScreenNote, Title, Viewing, WatchStatus } from "../../../src/domain/screen";
import { unique } from "../../../src/domain/filters";
import { formatDate, normalize, plural, splitList } from "../../../src/domain/text";
import { remove, restore } from "../../../src/data/actions";
import { Heard } from "../../../src/ui/heard";
import { Icon } from "../../../src/ui/icons";
import { AutoText, Button, Chip, Datalist, Empty, Field, IconButton, RatingInput, Segmented, Sheet, Stars, useDesktop } from "../../../src/ui/kit";
import { back, go } from "../../../src/ui/router";
import { createList, markSeen, rate, saveNote, setStatus, toggleInList, updateTitle } from "../data/actions";
import { season as loadSeason, similar, whereToWatch, type EpisodeInfo, type Found, type Where } from "../data/catalog";
import { LIBRARY_URL, libraryBooks, type LibraryBook } from "../data/library";
import { refresh, stale } from "../data/refresh";
import { airedEpisodes, duration, episodeLabel, KIND, peopleLabel, progress, seenMap, STATUS } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { addFound, sameTitle } from "./AddTitle";
import { ViewingForm } from "./ViewingForm";

const statuses = (t: Title): WatchStatus[] => (t.kind === "film" ? ["watchlist", "watched", "abandoned"] : ["watchlist", "watching", "watched", "paused", "abandoned"]);

export default function TitleView({ id }: { id: string }) {
  const { uid, byId, trash, viewings, notes, lists, prefs, toast, confirm } = useCinema();
  const desktop = useDesktop();
  const t = byId.get(id);
  const [log, setLog] = useState<Viewing | "new" | null>(null);
  const [editing, setEditing] = useState(false);
  const [classify, setClassify] = useState(false);
  const [linking, setLinking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [where, setWhere] = useState<Where | null>(null);
  const [more, setMore] = useState<Found[]>([]);
  const mine = useMemo(() => viewings.filter((v) => v.titleId === id).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.createdAt - a.createdAt), [viewings, id]);
  const passages = useMemo(() => notes.filter((n) => n.titleId === id).sort((a, b) => b.createdAt - a.createdAt), [notes, id]);

  const tmdbId = t?.tmdbId;
  useEffect(() => {
    if (!t) return;
    let alive = true;
    if (t.refreshedAt === null || stale(t)) void refresh(t, prefs.tmdbKey).catch(() => {});
    void whereToWatch(t, prefs.tmdbKey).then((w) => alive && setWhere(w)).catch(() => {});
    void similar(t, prefs.tmdbKey).then((r) => alive && setMore(r)).catch(() => {});
    return () => { alive = false; };
    // Une seule fois par fiche et par identifiant de catalogue.
  }, [id, tmdbId, prefs.tmdbKey]);

  if (!t) {
    const gone = trash.find((x) => x.id === id);
    return <Empty plant="fig" title={gone ? `« ${gone.title} » est dans la corbeille` : "Ce titre n’est plus dans la collection"}>{gone ? <Button onClick={() => void updateTitle(id, { trashedAt: null })}>Le remettre</Button> : <a className="btn btn-plain" href="#/collection">Voir la collection</a>}</Empty>;
  }
  const inLists = lists.filter((l) => l.titleIds.includes(id)), editNote = notes.find((n) => n.id === note);
  const pick = async (s: WatchStatus) => {
    if (s === t.status) return;
    if (t.kind === "film" && s === "watched") { setLog("new"); return; }
    if (t.kind === "series" && s === "watched") { const n = progress(t).left; if (n > 0 && !(await confirm(`Marquer comme vus les ${plural(n, "épisode")} qui restent, sans date ?`, "Tout marquer"))) return; }
    await setStatus(t, s);
    toast(`Statut : ${STATUS[s]}`);
  };
  const facts = ([[t.kind === "film" ? "Réalisation" : "Création", t.people.join(", ")], ["Avec", t.cast.join(", ")], ["Titre original", t.originalTitle], ["Sortie", t.year], ["Durée", t.runtime && `${duration(t.runtime)}${t.kind === "series" ? " par épisode" : ""}`], ["Pays", t.country], ["Genres", t.genres.join(", ")]] as [string, React.ReactNode][]).filter(([, v]) => v);
  const links = [
    t.kind === "film" && (t.tmdbId || t.imdbId) && ["Letterboxd", t.tmdbId ? `https://letterboxd.com/tmdb/${t.tmdbId}` : `https://letterboxd.com/imdb/${t.imdbId}`],
    t.imdbId && ["IMDb", `https://www.imdb.com/title/${t.imdbId}/`], t.tmdbId && ["TMDB", `https://www.themoviedb.org/${t.kind === "film" ? "movie" : "tv"}/${t.tmdbId}`], t.tvmazeId && ["TVmaze", `https://www.tvmaze.com/shows/${t.tvmazeId}`],
  ].filter((x): x is [string, string] => !!x);

  return (
    <article className="book">
      <div className="book-tools">
        <IconButton icon="back" label="Retour" onClick={() => back("collection")} />
        <span className="topbar-group glass">
          <IconButton icon="heart" filled={t.favorite} className={t.favorite ? "is-favorite" : ""} aria-pressed={t.favorite} label={t.favorite ? "Retirer des coups de cœur" : "Coup de cœur"} onClick={() => void updateTitle(id, { favorite: !t.favorite })} />
          <IconButton icon="edit" label="Modifier la fiche" onClick={() => setEditing(true)} />
          <IconButton icon="trash" label="Mettre à la corbeille" onClick={async () => { await updateTitle(id, { trashedAt: Date.now() }); go("collection"); toast(`« ${t.title} » est à la corbeille`, { label: "Annuler", run: () => void updateTitle(id, { trashedAt: null }) }); }} />
        </span>
      </div>
      <header className="book-hero title-hero">
        {t.backdrop && <img className="title-backdrop" src={t.backdrop} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}
        <div className="book-cover"><Poster of={t} big /></div>
        <div className="book-title">
          <p className="aside">{[KIND[t.kind], ...t.genres.slice(0, 2)].join(", ")}</p>
          <h1>{t.title}</h1>
          <p className="byline">{[peopleLabel(t), duration(t.runtime)].filter(Boolean).join(", ")}</p>
          <RatingInput value={t.rating} onChange={(r) => void rate(t, r)} size={desktop ? 32 : 36} />
          <div className="chips" role="group" aria-label="Statut">{statuses(t).map((s) => <Chip key={s} on={t.status === s} onClick={() => void pick(s)}>{t.kind === "series" && s === "watched" ? "Vue" : STATUS[s]}</Chip>)}</div>
          <div className="row"><Button icon="eye" onClick={() => setLog("new")}>{t.kind === "series" ? "Écrire une critique" : mine.length ? "Revu" : "Je l’ai vu"}</Button><Button icon="bookmark" onClick={() => setClassify(true)}>Listes</Button></div>
        </div>
      </header>

      <div className="book-body">
        <div className="book-main book-sections">
          {t.kind === "series" && <Episodes title={t} />}
          {t.overview && !desktop && <section><h2>Synopsis</h2><p className="description">{t.overview}</p></section>}
          <section><h2>{t.kind === "film" ? "Visionnages et critiques" : "Critiques"}</h2>
            {mine.map((v) => <ViewingCard key={v.id} viewing={v} onEdit={() => setLog(v)} />)}
            {!mine.length && <p className="hint">{t.kind === "film" ? "Pas encore de visionnage au journal." : "Donnez votre avis sur une saison ou sur la série entière."}</p>}</section>
          <section><h2>Carnet</h2>
            <div className="row"><Button icon="quote" onClick={async () => setNote(await saveNote({ titleId: id, kind: "quote" }))}>Réplique</Button><Button icon="edit" onClick={async () => setNote(await saveNote({ titleId: id }))}>Note</Button></div>
            <div className="passages">{passages.map((n) => <Passage key={n.id} note={n} onEdit={() => setNote(n.id)} />)}</div></section>
          {more.length > 0 && <section><h2>Dans le même esprit</h2><div className="strip similar">{more.map((f) => <Similar key={f.tmdbId} found={f} />)}</div></section>}
        </div>
        <aside className="book-aside">
          {t.overview && desktop && <section><h2>Synopsis</h2><p className="description">{t.overview}</p></section>}
          {where && <section><h2>Où le voir</h2><dl className="facts-list">{where.offers.map((o) => <div key={o.label}><dt>{o.label}</dt><dd>{o.names.join(", ")}</dd></div>)}</dl><p className="hint">En France, d’après <a href={where.link} target="_blank" rel="noreferrer">JustWatch</a>.</p></section>}
          <section><h2>Le livre</h2>
            {t.book ? <div className="linked-book"><a href={`${LIBRARY_URL}#/livre/${encodeURIComponent(t.book.id)}`}><Icon name="books" /><span><strong>{t.book.title}</strong>{t.book.author && <small>{t.book.author}</small>}</span></a><IconButton icon="close" size={17} label="Ne plus relier ce livre" onClick={() => void updateTitle(id, { book: null })} /></div>
              : <><p className="hint">Reliez ce titre au livre dont il est tiré.</p><Button icon="link" onClick={() => setLinking(true)}>Choisir dans The Living Library</Button></>}</section>
          <Heard uid={uid} field="film" id={t.id} title={t.title} detail={t.year} />
          {(inLists.length > 0 || t.tags.length > 0) && <section><h2>Rangé dans</h2><div className="chips">{inLists.map((l) => <a key={l.id} className="chip" href={`#/liste/${l.id}`}>{l.name}</a>)}{t.tags.map((x) => <a key={x} className="chip chip-tag" href={`#/collection?tag=${encodeURIComponent(x)}`}>{x}</a>)}</div></section>}
          <section><h2>Fiche technique</h2><dl className="facts-list">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {links.length > 0 && <div className="chips title-links">{links.map(([n, u]) => <a key={n} className="chip" href={u} target="_blank" rel="noreferrer">{n}</a>)}</div>}</section>
        </aside>
      </div>
      {log && <ViewingForm title={t} viewing={log === "new" ? undefined : log} onClose={() => setLog(null)} />}
      {editing && <Editor title={t} onClose={() => setEditing(false)} />}
      {classify && <Classify title={t} onClose={() => setClassify(false)} />}
      {linking && <BookLink title={t} onClose={() => setLinking(false)} />}
      {editNote && <NoteEditor note={editNote} onClose={() => setNote(null)} />}
    </article>
  );
}

// ───────────── Épisodes ─────────────

function Episodes({ title: t }: { title: Title }) {
  const { prefs, toast } = useCinema();
  const p = useMemo(() => progress(t), [t]), seen = useMemo(() => seenMap(t.seen), [t.seen]), aired = useMemo(() => new Set(airedEpisodes(t).map((x) => `${x.s}:${x.e}`)), [t]);
  const seasons = [...t.seasons].filter((s) => s.n > 0).sort((a, b) => a.n - b.n);
  const [open, setOpen] = useState<number | null>(p.next?.s ?? seasons.at(-1)?.n ?? null);
  const current = seasons.find((s) => s.n === open) ?? seasons[0];
  const [info, setInfo] = useState<{ n: number; list: EpisodeInfo[] } | null>(null);
  const n = current?.n;
  useEffect(() => { if (!n) return; let alive = true; void loadSeason(t, n, prefs.tmdbKey).then((list) => alive && setInfo({ n, list })); return () => { alive = false; }; }, [t.id, t.tmdbId, t.tvmazeId, n, prefs.tmdbKey]);
  if (!current) return <section><h2>Épisodes</h2><p className="hint">Aucun catalogue n’a encore donné la liste des épisodes. {t.refreshedAt === null ? "Elle arrive dès que la fiche est complétée." : "Précisez le nombre d’épisodes avec « Modifier la fiche »."}</p></section>;
  const names = info?.n === current.n ? new Map(info.list.map((e) => [e.e, e])) : new Map<number, EpisodeInfo>();
  const numbers = Array.from({ length: current.count }, (_, i) => i + 1), left = numbers.filter((e) => aired.has(`${current.n}:${e}`) && !seen.has(`${current.n}:${e}`));
  const until = async (e: number) => {
    const before = airedEpisodes(t).filter((x) => (x.s < current.n || (x.s === current.n && x.e <= e)) && !seen.has(`${x.s}:${x.e}`));
    await markSeen(t, before.map((x) => [x.s, x.e]), true, null);
    toast(`${plural(before.length, "épisode marqué", "épisodes marqués")} jusqu’à ${episodeLabel({ s: current.n, e })}`);
  };
  return (
    <section>
      <header className="section-head"><h2>Épisodes</h2><span className="aside">{p.seen} sur {p.aired}{p.total > p.aired && `, ${p.total - p.aired} à venir`}</span></header>
      <progress max={p.aired || 1} value={p.seen} aria-label="Progression" />
      {p.next && <div className="next-episode"><div><p className="aside">À suivre</p><strong>{episodeLabel(p.next)}</strong>{names.get(p.next.e) && p.next.s === current.n && <span>{names.get(p.next.e)!.name}</span>}</div><Button kind="primary" icon="check" onClick={() => void markSeen(t, [[p.next!.s, p.next!.e]], true)}>Vu</Button></div>}
      {t.nextAir && <p className="hint">Prochaine diffusion : {episodeLabel(t.nextAir)}{t.nextAir.date && `, le ${formatDate(t.nextAir.date, "long")}`}.</p>}
      <div className="chips chips-scroll" role="group" aria-label="Saisons">{seasons.map((s) => <Chip key={s.n} on={s.n === current.n} onClick={() => setOpen(s.n)}>Saison {s.n}</Chip>)}</div>
      <ol className="episodes">{numbers.map((e) => { const k = `${current.n}:${e}`, on = seen.has(k), out = aired.has(k), x = names.get(e), date = seen.get(k); return (
        <li key={k} data-future={!out || undefined}>
          <label><input type="checkbox" checked={on} disabled={!out && !on} onChange={(ev) => void markSeen(t, [[current.n, e]], ev.target.checked)} /><span className="episode-n">{e}</span><span><strong>{x?.name || `Épisode ${e}`}</strong><small>{on ? (date ? `Vu le ${formatDate(date)}` : "Vu") : x?.date ? formatDate(x.date) : ""}</small></span></label>
          {out && !on && p.next && (p.next.s !== current.n || p.next.e !== e) && <button type="button" className="inline-btn" onClick={() => void until(e)}>Jusqu’ici</button>}
        </li>
      ); })}</ol>
      {left.length > 0 && <Button icon="check" onClick={async () => { await markSeen(t, left.map((e) => [current.n, e]), true); toast(`Saison ${current.n} terminée`); }}>Toute la saison {current.n}</Button>}
    </section>
  );
}

function Similar({ found: f }: { found: Found }) {
  const { titles, prefs, toast } = useCinema();
  const have = sameTitle(titles, f);
  const add = async () => { if (have) { go(`titre/${have.id}`); return; } const id = await addFound(f, "watchlist", prefs.tmdbKey); toast(`« ${f.title} » rejoint la watchlist`, { label: "Ouvrir", run: () => go(`titre/${id}`) }); };
  return <button type="button" className="tile" onClick={() => void add()} aria-label={have ? `Ouvrir ${f.title}` : `Ajouter ${f.title} à la watchlist`}><span className="tile-cover"><Poster of={{ title: f.title, poster: f.poster ?? null, year: f.year ?? null, kind: f.kind, color: "#3b2a33" }} /><span className="tile-add"><Icon name={have ? "check" : "plus"} size={15} /></span></span><span className="tile-title">{f.title}</span><span className="tile-author">{f.year}</span></button>;
}

// ───────────── Journal et carnet ─────────────

export function ViewingCard({ viewing: v, title: t, onEdit }: { viewing: Viewing; title?: Title; onEdit: () => void }) {
  const [reveal, setReveal] = useState(false);
  return (
    <article className="review">
      <header>{t && <a href={`#/titre/${t.id}`} className="review-book" aria-label={t.title}><Poster of={t} /></a>}
        <div>{t && <a href={`#/titre/${t.id}`} className="review-of">{t.title}</a>}<p className="aside">{v.date ? formatDate(v.date, "long") : "Sans date"}{v.season && `, saison ${v.season}`}{v.rewatch && ", revu"}{v.place && `, ${v.place}`}</p></div><Stars value={v.rating} /><IconButton icon="edit" size={18} label="Modifier le visionnage" onClick={onEdit} /></header>
      {v.review && (v.spoiler && !reveal ? <button type="button" className="inline-btn" onClick={() => setReveal(true)}>Afficher cette critique, qui contient des révélations</button> : <p className="review-text">{v.review}</p>)}
      {v.tags.length > 0 && <p className="tags">{v.tags.join(", ")}</p>}
    </article>
  );
}
export function Passage({ note: n, title: t, onEdit }: { note: ScreenNote; title?: Title; onEdit: () => void }) {
  return (
    <article className={`passage ${n.kind === "quote" ? "passage-quote" : ""}`}>
      {n.kind === "quote" ? <blockquote>{n.text || "Réplique vide"}</blockquote> : <p className="passage-text">{n.text || "Note vide"}</p>}
      <footer>{t && <a href={`#/titre/${t.id}`} className="passage-source">{t.title}<small>{peopleLabel(t)}</small></a>}<span className="aside">{n.time && `${n.time}, `}{formatDate(n.date)}{n.tags.length > 0 && `, ${n.tags.join(", ")}`}</span><IconButton icon="edit" size={17} label={n.kind === "quote" ? "Modifier la réplique" : "Modifier la note"} onClick={onEdit} /></footer>
    </article>
  );
}
export function NoteEditor({ note: n, onClose }: { note: ScreenNote; onClose: () => void }) {
  const { toast } = useCinema();
  const text = useMemo(() => ({ now: n.text }), [n.id]);
  const save = (patch: Partial<ScreenNote>) => saveNote({ titleId: n.titleId, ...patch }, n.id);
  // Une note ouverte puis refermée vide ne laisse pas de trace.
  const close = () => { setTimeout(() => { if (!text.now.trim()) void remove("screenNotes", n.id); }, 300); onClose(); };
  return (
    <Sheet title={n.kind === "quote" ? "Réplique" : "Note"} onClose={close} footer={<><Button kind="danger" onClick={() => { text.now = "x"; void remove("screenNotes", n.id); if (n.text) toast("Supprimé du carnet", { label: "Annuler", run: () => void restore("screenNotes", n) }); onClose(); }}>Supprimer</Button><Button kind="primary" onClick={close}>Terminer</Button></>}>
      <div className="stack-form">
        <AutoText aria-label={n.kind === "quote" ? "Texte de la réplique" : "Texte de la note"} className="writing" rows={5} value={n.text} onSave={(x) => { text.now = x; return save({ text: x }); }} onInput={(e) => { text.now = e.currentTarget.value; }} />
        <div className="form-grid"><Field label="Minutage ou épisode"><AutoText multiline={false} maxLength={40} value={n.time ?? ""} onSave={(x) => save({ time: x || null })} /></Field><Field label="Tags, séparés par des virgules"><AutoText multiline={false} value={n.tags.join(", ")} onSave={(x) => save({ tags: splitList(x) })} /></Field></div>
        <p className="hint">Enregistrement automatique.</p>
      </div>
    </Sheet>
  );
}

// ───────────── Fenêtres ─────────────

function Classify({ title: t, onClose }: { title: Title; onClose: () => void }) {
  const { lists, titles } = useCinema();
  const [tags, setTags] = useState(t.tags.join(", "));
  const [name, setName] = useState("");
  const save = () => void updateTitle(t.id, { tags: splitList(tags) });
  return (
    <Sheet title="Listes et tags" onClose={() => { save(); onClose(); }}>
      <div className="stack-form">
        <fieldset><legend>Watchlists et listes</legend><div className="checks">{lists.map((l) => <label key={l.id}><input type="checkbox" checked={l.titleIds.includes(t.id)} onChange={() => void toggleInList(l.id, t.id)} />{l.name}</label>)}</div>
          <form className="input-row" onSubmit={async (e) => { e.preventDefault(); if (name.trim()) { await createList({ name: name.trim(), titleIds: [t.id] }); setName(""); } }}><input className="input" aria-label="Nouvelle watchlist" placeholder="Nouvelle watchlist" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" disabled={!name.trim()}>Créer</Button></form></fieldset>
        <Field label="Tags, séparés par des virgules"><input className="input" list="tous-tags" value={tags} onChange={(e) => setTags(e.target.value)} onBlur={save} /></Field>
        <Datalist id="tous-tags" values={unique(titles.flatMap((x) => x.tags))} />
      </div>
    </Sheet>
  );
}

function BookLink({ title: t, onClose }: { title: Title; onClose: () => void }) {
  const { uid } = useCinema();
  const [books, setBooks] = useState<LibraryBook[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => { libraryBooks(uid).then(setBooks).catch(() => setError(true)); }, [uid]);
  const words = normalize(q).split(/\s+/).filter(Boolean), near = (b: LibraryBook) => Number(normalize(b.title) === normalize(t.title) || normalize(b.title) === normalize(t.originalTitle ?? ""));
  const shown = (books ?? []).filter((b) => { const x = normalize(`${b.title} ${b.authors.join(" ")}`); return words.every((w) => x.includes(w)); }).sort((a, b) => near(b) - near(a)).slice(0, 60);
  return (
    <Sheet title="Le livre à l’origine" onClose={onClose}>
      <label className="search-field"><Icon name="search" size={19} /><input type="search" autoFocus placeholder="Titre ou auteur" aria-label="Chercher un livre" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {error && <p className="form-error">La bibliothèque n’a pas pu être lue. Réessayez une fois en ligne.</p>}
      <ul className="picker plain-picker">{shown.map((b) => <li key={b.id}><button type="button" onClick={async () => { await updateTitle(t.id, { book: { id: b.id, title: b.title, author: b.authors[0] ?? null } }); onClose(); }}><Icon name="books" /><span><strong>{b.title}</strong><small>{b.authors.join(", ")}</small></span></button></li>)}</ul>
      {books && !shown.length && <p className="hint">Ce livre n’est pas dans votre bibliothèque.</p>}
      <a className="btn btn-plain" href={`${LIBRARY_URL}#/accueil?ajouter=${encodeURIComponent(q || t.title)}`}>L’ajouter à The Living Library</a>
    </Sheet>
  );
}

function Editor({ title: t, onClose }: { title: Title; onClose: () => void }) {
  const { prefs, toast } = useCinema();
  const [f, setF] = useState({ title: t.title, originalTitle: t.originalTitle ?? "", year: String(t.year ?? ""), people: t.people.join(", "), genres: t.genres.join(", "), runtime: String(t.runtime ?? ""), overview: t.overview ?? "", poster: t.poster ?? "", seasons: [...t.seasons].sort((a, b) => a.n - b.n).map((s) => s.count).join(", ") });
  const [kind, setKind] = useState(t.kind);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const counts = splitCounts(f.seasons), seasons = counts.map((count, i) => ({ n: i + 1, count })), before = [...t.seasons].sort((a, b) => a.n - b.n).map((s) => s.count).join();
    await updateTitle(t.id, { kind, title: f.title.trim() || t.title, originalTitle: f.originalTitle.trim() || null, year: Number(f.year) || null, people: splitList(f.people), genres: splitList(f.genres), runtime: Number(f.runtime) || null, overview: f.overview.trim() || null, poster: /^https:\/\//.test(f.poster.trim()) ? f.poster.trim() : null, ...(kind === "series" && counts.join() !== before ? { seasons, lastAired: null, nextAir: null } : {}) });
    onClose();
  };
  const again = async () => { setBusy(true); try { const ok = await refresh({ ...t, refreshedAt: null }, prefs.tmdbKey); toast(ok ? "Fiche complétée depuis le catalogue" : "Aucun catalogue ne reconnaît ce titre"); if (ok) onClose(); } catch { toast("Le catalogue ne répond pas pour l’instant"); } finally { setBusy(false); } };
  return (
    <Sheet title="Modifier la fiche" onClose={onClose} footer={<Button kind="primary" type="submit" form="title-form">Enregistrer</Button>}>
      <Button icon="rotate" disabled={busy} onClick={() => void again()}>{busy ? "Recherche…" : "Compléter depuis le catalogue"}</Button>
      <form id="title-form" className="stack-form" onSubmit={save}>
        <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: "film", label: "Film" }, { value: "series", label: "Série" }]} />
        <Field label="Titre"><input className="input" required maxLength={500} value={f.title} onChange={set("title")} /></Field>
        <Field label="Titre original"><input className="input" maxLength={500} value={f.originalTitle} onChange={set("originalTitle")} /></Field>
        <div className="form-grid"><Field label="Année"><input className="input" type="number" min={1880} max={2100} value={f.year} onChange={set("year")} /></Field><Field label="Durée en minutes"><input className="input" type="number" min={1} max={2000} value={f.runtime} onChange={set("runtime")} /></Field></div>
        <Field label={kind === "film" ? "Réalisation" : "Création"}><input className="input" value={f.people} onChange={set("people")} /></Field>
        <Field label="Genres"><input className="input" value={f.genres} onChange={set("genres")} /></Field>
        {kind === "series" && <Field label="Épisodes par saison" hint="Dans l’ordre des saisons, par exemple : 10, 10, 8."><input className="input" inputMode="numeric" value={f.seasons} onChange={set("seasons")} /></Field>}
        <Field label="Adresse de l’affiche"><input className="input" type="url" maxLength={1000} placeholder="https://…" value={f.poster} onChange={set("poster")} /></Field>
        <Field label="Synopsis"><textarea className="input" rows={4} maxLength={20000} value={f.overview} onChange={set("overview")} /></Field>
      </form>
    </Sheet>
  );
}
const splitCounts = (s: string) => s.split(/[,;\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2000).slice(0, 100);
