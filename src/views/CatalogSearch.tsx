import { useEffect, useRef, useState, type ReactNode } from "react";
import { extractIsbn, looksMistyped } from "../domain/isbn";
import { authorsLabel, languageName, yearOf } from "../domain/text";
import { fetchDescription, isCopyable, searchCatalogs, type Candidate, type CoverChoice, type SearchState } from "../data/catalog";
import { Button } from "../ui/kit";
import { Icon } from "../ui/icons";
import { useApp } from "../ui/store";

const small = (url: string) => url.replace("-L.jpg", "-M.jpg").replace("/600x1000/", "/300x500/").replace("&fife=w600", "");
const factsOf = (c: Candidate) => [c.publisher, yearOf(c.publishedDate), c.pageCount && `${c.pageCount} p.`, c.language && c.language !== "fr" && languageName(c.language)].filter(Boolean).join(" · ");

export function CatalogCover({ cover }: { cover?: CoverChoice }) {
  const [broken, setBroken] = useState<string | null>(null);
  return <span className="result-cover">{cover && broken !== cover.url
    ? <img src={small(cover.url)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(cover.url)} onLoad={(e) => { if (e.currentTarget.naturalWidth < 10) setBroken(cover.url); }} />
    : <Icon name="leaf" />}</span>;
}

/** Recherche dans les catalogues : saisie, réponses, et aperçu d'un livre avec le choix de la couverture et de l'édition. */
export function CatalogSearch({ text, onText, action, label, onPick, footer }: {
  text: string; onText: (t: string) => void;
  /** Bouton de chaque réponse ; par défaut, elle s'ouvre. */
  action?: (c: Candidate) => ReactNode;
  /** Libellé du bouton de l'aperçu. */
  label: string; onPick: (c: Candidate) => void; footer?: ReactNode;
}) {
  const { prefs } = useApp();
  const [state, setState] = useState<SearchState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Candidate | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const from = useRef<HTMLElement | null>(null);

  // Après l'ouverture du panneau, qui place lui-même le curseur sur son premier bouton.
  useEffect(() => { if (text) return; const f = requestAnimationFrame(() => input.current?.focus()); return () => cancelAnimationFrame(f); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const q = text.trim();
    setError(""); setOpen(null);
    if (q.length < 3) { setState(null); setBusy(false); return; }
    const abort = new AbortController();
    setBusy(true);
    const t = setTimeout(async () => {
      try { setState(await searchCatalogs(q, prefs.googleApiKey, abort.signal, setState)); }
      catch (e) { if (!abort.signal.aborted) { setState(null); setError((e as Error).message); } }
      finally { if (!abort.signal.aborted) setBusy(false); }
    }, extractIsbn(q) ? 0 : 600);
    return () => { abort.abort(); clearTimeout(t); };
  }, [text, prefs.googleApiKey]);

  if (open) return <Preview start={open} label={label} onPick={onPick} onBack={() => { setOpen(null); requestAnimationFrame(() => from.current?.isConnected && from.current.focus()); }} />;
  return (
    <>
      <label className="search-field"><Icon name="search" size={19} /><input ref={input} type="search" enterKeyHint="search" placeholder="Titre, auteur ou ISBN" aria-label="Titre, auteur ou ISBN" value={text} onChange={(e) => onText(e.target.value)} /></label>
      <div aria-live="polite">
        {busy && <p className="hint">Recherche dans les catalogues…</p>}
        {looksMistyped(text) && <p className="hint">Cet ISBN semble contenir une erreur : sa clé de contrôle ne correspond pas.</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        {state?.corrected && <p className="hint">Résultats pour « {state.corrected} ».</p>}
        {state && !busy && state.failed.length > 0 && <p className="hint">{state.failed.join(" et ")} {state.failed.length > 1 ? "ne répondent" : "ne répond"} pas pour l’instant. Résultats partiels.</p>}
        {state && !busy && !state.results.length && <p className="hint">Aucun résultat{state.isbn ? ` pour l’ISBN ${state.isbn}` : ""}.</p>}
      </div>
      <ul className="results">
        {state?.results.map((c) => (
          <li key={`${c.title}|${c.authors[0]}|${c.isbn}`}>
            <button type="button" className="result-open" aria-label={`Voir ${c.title}`} onClick={(e) => { from.current = e.currentTarget; setOpen(c); }}>
              <CatalogCover cover={c.cover} />
              <span className="result-main"><strong>{c.title}</strong><span>{authorsLabel(c.authors)}</span><small>{factsOf(c)}</small>
                <small className="aside">{c.editions?.length ? `${c.editions.length + 1} éditions` : c.sources.join(", ")}</small></span>
            </button>
            {action?.(c)}
          </li>
        ))}
      </ul>
      {!busy && (state || error) && footer}
    </>
  );
}

function Preview({ start, label, onPick, onBack }: { start: Candidate; label: string; onPick: (c: Candidate) => void; onBack: () => void }) {
  const editions = [start, ...(start.editions ?? [])];
  const [n, setN] = useState(0);
  const c = editions[n]!;
  // Les couvertures de cette édition d'abord, puis celles des autres.
  const covers = [...(c.covers ?? []), ...editions.flatMap((e) => (e === c ? [] : e.covers ?? []))].filter((x, i, all) => all.findIndex((y) => y.url === x.url) === i).slice(0, 12);
  const [picked, setPicked] = useState<string | null>(null);
  const cover = covers.find((x) => x.url === picked) ?? covers[0];
  const [text, setText] = useState(start.description);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { back.current?.focus(); }, []);
  useEffect(() => { let alive = true; void fetchDescription(start).then((d) => { if (alive && d) setText(d); }); return () => { alive = false; }; }, [start]);
  return (
    <div className="preview">
      <button ref={back} type="button" className="inline-btn" onClick={onBack}>Retour aux résultats</button>
      <div className="preview-head">
        <CatalogCover cover={cover} />
        <div className="result-main"><h3>{c.title}</h3>{c.subtitle && <span>{c.subtitle}</span>}<span>{authorsLabel(c.authors)}</span><small>{factsOf(c)}</small>{c.series && <small>{c.series}</small>}{c.isbn && <small>ISBN {c.isbn}</small>}<small className="aside">{c.sources.join(", ")}</small></div>
      </div>
      <Button kind="primary" onClick={() => onPick({ ...c, cover, description: c.description ?? text, workKey: c.workKey ?? start.workKey, genres: c.genres.length ? c.genres : start.genres })}>{label}</Button>
      {covers.length > 1 && <fieldset><legend>Couverture</legend><div className="cover-choices">{covers.map((x, i) => (
        <button key={x.url} type="button" aria-label={`Couverture ${i + 1}, ${x.source}`} aria-pressed={x === cover} onClick={() => setPicked(x.url)}><CatalogCover cover={x} /></button>))}</div></fieldset>}
      {cover && !isCopyable(cover.source) && <p className="hint">Cette image reste chez {cover.source} : elle s’affiche avec une connexion.</p>}
      {editions.length > 1 && <label className="field"><span>Édition</span><select className="input" value={n} onChange={(e) => { setN(Number(e.target.value)); setPicked(null); }}>{editions.map((e, i) => <option key={i} value={i}>{[factsOf(e) || "Sans précision", e.isbn].filter(Boolean).join(" · ")}</option>)}</select></label>}
      {text && <p className="preview-text">{text}</p>}
    </div>
  );
}
