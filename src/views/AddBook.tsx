import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, ReadingStatus } from "../domain/types";
import { isValidIsbn, toIsbn13 } from "../domain/isbn";
import { authorsLabel, normalize, splitList } from "../domain/text";
import { addBook, saveSession, setStatus, updateBook } from "../data/actions";
import { fetchDescription, searchCatalogs, type Candidate } from "../data/catalog";
import { Button, Chip, Field, Segmented, Sheet } from "../ui/kit";
import { Icon } from "../ui/icons";
import { go } from "../ui/router";
import { useApp } from "../ui/store";
import Scanner from "./Scanner";

type Mode = "search" | "scan" | "manual";
const START: { value: ReadingStatus | "wish"; label: string }[] = [{ value: "to-read", label: "À lire" }, { value: "reading", label: "Je le lis" }, { value: "read", label: "Déjà lu" }, { value: "wish", label: "À acheter" }];

export default function AddBook({ initial, onClose }: { initial: string; onClose: () => void }) {
  const { lib, prefs, toast } = useApp();
  const [mode, setMode] = useState<Mode>("search");
  const [text, setText] = useState(initial);
  const [state, setState] = useState<{ results: Candidate[]; failed: string[]; isbn: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [start, setStart] = useState<ReadingStatus | "wish">("to-read");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { if (mode === "search") input.current?.focus(); }, [mode]);
  useEffect(() => {
    const q = text.trim();
    setError("");
    if (q.length < 3) { setState(null); setBusy(false); return; }
    const abort = new AbortController();
    setBusy(true);
    const t = setTimeout(async () => {
      try { setState(await searchCatalogs(q, prefs.googleApiKey, abort.signal)); }
      catch (e) { if (!abort.signal.aborted) { setState(null); setError((e as Error).message); } }
      finally { if (!abort.signal.aborted) setBusy(false); }
    }, isValidIsbn(q) ? 0 : 650);
    return () => { abort.abort(); clearTimeout(t); };
  }, [text, prefs.googleApiKey]);

  const owned = useMemo(() => {
    const isbns = new Map<string, Book>(), titles = new Map<string, Book>();
    for (const b of lib.books) { if (b.isbn) isbns.set(toIsbn13(b.isbn), b); titles.set(`${normalize(b.title)}|${normalize(b.authors[0] ?? "")}`, b); }
    return (c: { title: string; authors: string[]; isbn?: string }) => (c.isbn && isbns.get(toIsbn13(c.isbn))) || titles.get(`${normalize(c.title)}|${normalize(c.authors[0] ?? "")}`);
  }, [lib.books]);

  const finish = async (id: string, name: string) => {
    if (start === "reading") await setStatus(id, "reading");
    // « Déjà lu » sans date connue : une lecture au journal, dont la date reste à préciser.
    if (start === "read") await saveSession({ bookId: id, state: "finished" });
    toast(`« ${name} » rejoint la bibliothèque`, { label: "Ouvrir", run: () => go(`livre/${id}`) });
    onClose();
  };
  const choose = async (c: Candidate) => {
    const cut = (s: string | undefined, n: number) => s?.slice(0, n) || null;
    const id = await addBook({
      title: c.title.slice(0, 500), subtitle: cut(c.subtitle, 500), authors: c.authors.slice(0, 30), publisher: cut(c.publisher, 300), publishedDate: cut(c.publishedDate, 40),
      pageCount: c.pageCount ?? null, isbn: c.isbn ? toIsbn13(c.isbn).slice(0, 13) : null, language: cut(c.language, 12), genres: c.genres.slice(0, 5), description: cut(c.description, 15000),
      remoteCover: cut(c.cover?.url, 1000), remoteCoverSource: c.cover?.source ?? null, owned: start !== "wish",
    });
    void fetchDescription(c).then((d) => { if (d && !c.description) void updateBook(id, { description: d }); });
    await finish(id, c.title);
  };
  const manual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await finish(await addBook({ title: title.trim(), authors: splitList(author), owned: start !== "wish" }), title.trim());
  };
  const toManual = () => { if (!isValidIsbn(text)) setTitle(text); setMode("manual"); };

  return (
    <Sheet title="Ajouter un livre" onClose={onClose} footer={mode === "manual" ? <Button kind="primary" type="submit" form="add-manual">Ajouter à la bibliothèque</Button> : undefined}>
      <Segmented<Mode> label="Méthode d’ajout" value={mode} onChange={setMode} options={[{ value: "search", label: "Chercher", icon: "search" }, { value: "scan", label: "Scanner", icon: "barcode" }, { value: "manual", label: "Écrire", icon: "edit" }]} />
      <div className="chips add-start" role="group" aria-label="Statut de départ">{START.map((s) => <Chip key={s.value} on={start === s.value} onClick={() => setStart(s.value)}>{s.label}</Chip>)}</div>

      {mode === "search" && (
        <>
          <label className="search-field"><Icon name="search" size={19} /><input ref={input} type="search" enterKeyHint="search" placeholder="Titre, auteur ou ISBN" aria-label="Titre, auteur ou ISBN" value={text} onChange={(e) => setText(e.target.value)} /></label>
          <div aria-live="polite">
            {busy && <p className="hint">Recherche dans les catalogues…</p>}
            {error && <p role="alert" className="form-error">{error}</p>}
            {state && !busy && state.failed.length > 0 && <p className="hint">{state.failed.join(" et ")} ne répond pas pour l’instant. Résultats partiels.</p>}
            {state && !busy && !state.results.length && <p className="hint">Aucun résultat{state.isbn ? ` pour l’ISBN ${state.isbn}` : ""}.</p>}
          </div>
          <ul className="results">
            {state?.results.map((c, i) => {
              const have = owned(c);
              return (
                <li key={`${c.isbn ?? c.title}-${i}`}>
                  <span className="result-cover">{c.cover ? <img src={c.cover.url.replace("-L.jpg", "-M.jpg")} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} /> : <Icon name="leaf" />}</span>
                  <span className="result-main"><strong>{c.title}</strong><span>{authorsLabel(c.authors)}</span><small>{[c.publisher, c.publishedDate?.match(/\d{4}/)?.[0], c.pageCount && `${c.pageCount} p.`].filter(Boolean).join(" · ")}</small><small className="aside">{c.sources.join(" et ")}</small></span>
                  {have ? <button type="button" className="inline-btn" onClick={() => { onClose(); go(`livre/${have.id}`); }}>Déjà là</button> : <Button icon="plus" aria-label={`Ajouter ${c.title}`} onClick={() => void choose(c)}><span className="btn-text">Ajouter</span></Button>}
                </li>
              );
            })}
          </ul>
          {!busy && (state || error) && <Button onClick={toManual}>Écrire la fiche à la main</Button>}
        </>
      )}
      {mode === "scan" && <Scanner onIsbn={(isbn) => { navigator.vibrate?.(30); setText(isbn); setMode("search"); }} />}
      {mode === "manual" && (
        <form id="add-manual" className="stack-form" onSubmit={manual}>
          <Field label="Titre"><input className="input" required autoFocus maxLength={500} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Auteur" hint="Plusieurs auteurs : séparez-les par une virgule. Le reste se complète plus tard."><input className="input" value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
          {start === "read" && <p className="hint">Une lecture sera consignée sans date. Vous pourrez la préciser dans la fiche.</p>}
        </form>
      )}
    </Sheet>
  );
}
