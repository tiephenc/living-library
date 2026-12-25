import { useEffect, useMemo, useState } from "react";
import type { Kind, Title, WatchStatus } from "../../../src/domain/screen";
import { normalize, splitList } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Field, Segmented, Sheet } from "../../../src/ui/kit";
import { go } from "../../../src/ui/router";
import { addTitle, setStatus, toggleInList, updateTitle } from "../data/actions";
import { search, tmdbKey, toFields, type Found } from "../data/catalog";
import { refresh } from "../data/refresh";
import { local } from "../../../src/data/db";
import { KIND, peopleLabel } from "../domain/logic";
import { useCinema, type AddOptions } from "../store";
import { Poster } from "../ui/poster";
import { ViewingForm } from "./ViewingForm";

export const sameTitle = (titles: Title[], f: Pick<Found, "kind" | "title" | "year" | "tmdbId" | "imdbId" | "tvmazeId">) => titles.find((t) => t.kind === f.kind && ((f.tmdbId && t.tmdbId === f.tmdbId) || (f.imdbId && t.imdbId === f.imdbId) || (f.tvmazeId && t.tvmazeId === f.tvmazeId) || (normalize(t.title) === normalize(f.title) && t.year === (f.year ?? null))));

/** Enregistre un résultat de catalogue ; le générique, la durée et les saisons arrivent ensuite, sans faire attendre. */
export async function addFound(f: Found, status: WatchStatus, key: string | null, book: Title["book"] = null): Promise<string> {
  const id = await addTitle({ ...toFields(f), kind: f.kind, title: f.title, status: f.kind === "series" && status === "watched" ? "watching" : status, book });
  const complete = (async () => {
    const t = await local().entity("screenTitles").get(id);
    if (t) await refresh(t, key).catch(() => {});
    const now = await local().entity("screenTitles").get(id);
    // « Vue » pour une série : tous ses épisodes diffusés, une fois connus.
    if (now && f.kind === "series" && status === "watched") await setStatus(now, "watched");
  })();
  if (f.kind === "series" && status === "watched") await complete;
  return id;
}

const START: { value: WatchStatus; label: string }[] = [{ value: "watchlist", label: "À voir" }, { value: "watching", label: "Je le regarde" }, { value: "watched", label: "Déjà vu" }];
export function AddTitle({ options, onClose }: { options: AddOptions; onClose: () => void }) {
  const { titles, prefs, toast, lists } = useCinema();
  const [text, setText] = useState(options.text ?? "");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [start, setStart] = useState<WatchStatus>("watchlist");
  const [found, setFound] = useState<{ results: Found[]; failed: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [year, setYear] = useState("");
  const [people, setPeople] = useState("");
  const [log, setLog] = useState<Title | null>(null);
  const list = lists.find((l) => l.id === options.listId);

  useEffect(() => {
    if (manual || text.trim().length < 2) { setFound(null); setBusy(false); return; }
    const c = new AbortController();
    setBusy(true);
    const t = setTimeout(() => search(text, kind === "all" ? null : kind, prefs.tmdbKey, c.signal).then((r) => { setFound(r); setBusy(false); }).catch(() => { if (!c.signal.aborted) { setFound({ results: [], failed: ["Le catalogue"] }); setBusy(false); } }), 320);
    return () => { clearTimeout(t); c.abort(); };
  }, [text, kind, manual, prefs.tmdbKey]);

  const finish = async (id: string, f: Pick<Title, "title" | "kind">) => {
    if (list && !list.titleIds.includes(id)) await toggleInList(list.id, id);
    if (start === "watched" && f.kind === "film") { const t = await local().entity("screenTitles").get(id); if (t) { setLog(t); return; } }
    toast(`« ${f.title} » rejoint ${list ? `« ${list.name} »` : start === "watchlist" ? "la watchlist" : "la collection"}`, { label: "Ouvrir", run: () => go(`titre/${id}`) });
    onClose();
  };
  const choose = async (f: Found) => {
    const have = sameTitle(titles, f);
    if (have) {
      if (options.book) await updateTitle(have.id, { book: options.book });
      if (list) { if (!list.titleIds.includes(have.id)) await toggleInList(list.id, have.id); toast(`« ${have.title} » rejoint « ${list.name} »`); onClose(); return; }
      onClose(); go(`titre/${have.id}`); return;
    }
    await finish(await addFound(f, start, prefs.tmdbKey, options.book ?? null), f);
  };
  const write = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const k: Kind = kind === "series" ? "series" : "film";
    await finish(await addTitle({ kind: k, title: text.trim(), year: Number(year) || null, people: splitList(people), status: start, book: options.book ?? null, refreshedAt: Date.now() }), { title: text.trim(), kind: k });
  };
  const known = useMemo(() => new Set((found?.results ?? []).filter((f) => sameTitle(titles, f))), [found, titles]);
  if (log) return <ViewingForm title={log} onClose={onClose} />;
  return (
    <Sheet title={options.book ? "Trouver l’adaptation" : list ? `Ajouter à « ${list.name} »` : "Ajouter un titre"} onClose={onClose} footer={manual ? <><Button onClick={() => setManual(false)}>Revenir à la recherche</Button><Button kind="primary" type="submit" form="add-title">Ajouter</Button></> : undefined}>
      {options.book && <p className="hint">La fiche sera reliée au livre « {options.book.title} ».</p>}
      <Segmented<Kind | "all"> label="Type" value={kind} onChange={setKind} options={[{ value: "all", label: manual ? "Film" : "Tout" }, ...(manual ? [] : [{ value: "film" as const, label: "Films" }]), { value: "series", label: "Séries" }]} />
      <div className="chips" role="group" aria-label="Statut de départ">{START.map((s) => <Chip key={s.value} on={start === s.value} onClick={() => setStart(s.value)}>{s.label}</Chip>)}</div>
      {manual ? (
        <form id="add-title" className="stack-form" onSubmit={write}>
          <Field label="Titre"><input className="input" required autoFocus maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <div className="form-grid"><Field label="Année"><input className="input" type="number" min={1880} max={2100} value={year} onChange={(e) => setYear(e.target.value)} /></Field><Field label={kind === "series" ? "Création" : "Réalisation"}><input className="input" value={people} onChange={(e) => setPeople(e.target.value)} /></Field></div>
        </form>
      ) : <>
        <label className="search-field search-big"><Icon name="search" size={20} /><input type="search" autoFocus placeholder="Titre, et l’année si besoin" aria-label="Chercher un film ou une série" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div aria-live="polite">{busy && !found && <p className="hint">Recherche…</p>}
          {found && !found.results.length && !busy && <p className="hint">{found.failed.length ? "" : "Aucun titre trouvé. "}Vérifiez l’orthographe, essayez le titre original, ou écrivez la fiche à la main.</p>}
          {found && found.failed.length > 0 && <p className="form-error">{found.failed.join(" et ")} ne répond pas pour l’instant.</p>}</div>
        <ul className="results" aria-busy={busy}>{found?.results.map((f, i) => (
          <li key={`${f.source}${f.tmdbId ?? f.tvmazeId ?? f.imdbId ?? i}${f.kind}`}>
            <button type="button" className="result-open" onClick={() => void choose(f)}>
              <span className="result-cover"><Poster of={{ title: f.title, poster: f.poster ?? null, color: "#3b2a33", year: f.year ?? null, kind: f.kind }} /></span>
              <span className="result-main"><strong>{f.title}</strong><span>{[KIND[f.kind], peopleLabel({ people: f.people ?? [], year: f.year ?? null })].join(", ")}</span>{f.originalTitle && <span className="aside">{f.originalTitle}</span>}</span>
            </button>
            {known.has(f) && !list ? <button type="button" className="inline-btn" onClick={() => void choose(f)}>Déjà là</button> : <Button icon="plus" aria-label={`Ajouter ${f.title}`} onClick={() => void choose(f)}><span className="btn-text">Ajouter</span></Button>}
          </li>
        ))}</ul>
        <div className="row"><Button onClick={() => setManual(true)}>Écrire la fiche à la main</Button></div>
        {!tmdbKey(prefs.tmdbKey) && <p className="hint">Sans clé TMDB, les films viennent de Wikidata, souvent sans affiche. <a href="#/reglages?section=catalogue" onClick={onClose}>Ajouter la clé gratuite</a></p>}
      </>}
    </Sheet>
  );
}
