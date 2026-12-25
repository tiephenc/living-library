/** « Découvrir », commun aux trois applications : chacune fournit ses œuvres, sa recherche et ses gestes d'ajout. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildTaste, favoriteThemes, recommend, type Candidate, type Liked, type Medium, type Pick, type Taste } from "../domain/taste";
import { formatRating, isoDate } from "../domain/text";
import { likedElsewhere, readPool, readSkipped, skip, writePool, type Pool, type Source } from "../data/discover";
import type { PlantName } from "./flora";
import { Button, Empty, PageHead, RatingInput, Sheet } from "./kit";
import type { Toast } from "./store";

const DAY = 86_400_000;
const running = new Map<string, Promise<unknown>>();
export interface Loader<T> { (o: { taste: Taste; day: string; signal: AbortSignal }): Promise<{ items: Candidate<T>[]; failed: string[] }> }
export interface Discovery<T> { taste: Taste; fresh: Pick<T>[]; picks: Pick<T>[]; busy: boolean; ready: boolean; failed: string[]; elsewhere: boolean; refresh: () => void; dismiss: (c: Pick<T>) => Promise<() => void> }

export function useDiscovery<T>({ uid, media, likes, others, extra, load, have }: {
  uid: string; media: Medium[]; likes: Liked[]; others: Source[];
  /** Ce qui change la recherche en dehors des goûts : une clé de catalogue. */
  extra: string; load: Loader<T>; have: (c: Candidate<T>) => boolean;
}): Discovery<T> {
  const [far, setFar] = useState<Liked[] | null>(null), [pool, setPool] = useState<Pool<T> | null | undefined>(undefined), [skipped, setSkipped] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const day = isoDate(), alive = useRef(true), loader = useRef(load), slot = `${uid}:${media[0]}`;
  loader.current = load;
  useEffect(() => {
    alive.current = true;
    void Promise.all([readPool<T>(), readSkipped(), likedElsewhere(uid, others)]).then(([p, s, f]) => { if (alive.current) { setPool(p); setSkipped(s); setFar(f); } }).catch(() => { if (alive.current) { setPool(null); setFar([]); } });
    return () => { alive.current = false; };
  }, [uid]);
  const taste = useMemo(() => buildTaste([...likes, ...(far ?? [])], media), [likes, far]);
  // Les œuvres préférées ont changé : il faut chercher ailleurs. Sinon, la réserve du jour est seulement reclassée.
  const signature = useMemo(() => [day, extra, ...taste.loved.slice(0, 8).map((x) => x.like.id)].join("|"), [taste, day, extra]);

  const refresh = useCallback(async () => {
    if (!navigator.onLine || !taste.loved.length) return;
    const now = running.get(slot);
    setBusy(true);
    try {
      if (now) await now;
      else {
        const job = loader.current({ taste, day, signal: AbortSignal.timeout(60_000) }).then(async ({ items, failed }) => {
          // Panne générale : la réserve précédente vaut mieux que rien.
          if (items.length || !failed.length) await writePool<T>({ at: Date.now(), signature, items, failed }); else throw new Error("catalogues muets");
        });
        running.set(slot, job);
        await job.finally(() => running.delete(slot));
      }
      const next = await readPool<T>();
      if (alive.current) setPool(next);
    } catch { if (alive.current) setPool((p) => p ?? { at: 0, signature, items: [], failed: ["Les catalogues"] }); } finally { if (alive.current) setBusy(false); }
  }, [taste, signature, day]);
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (pool === undefined || far === null) return;
    const age = Date.now() - (pool?.at ?? 0);
    // Une panne ou une série de notes ne déclenche pas une recherche à chaque geste.
    if (pool && pool.signature === signature && age < DAY) return;
    const t = setTimeout(() => void latest.current(), pool && age < DAY / 24 && pool.items.length ? 20_000 : 900);
    return () => clearTimeout(t);
  }, [signature, far === null, pool === undefined]);

  const { fresh, picks } = useMemo(() => {
    const o = { have, skipped: new Set(skipped), day }, items = pool?.items ?? [];
    return { fresh: recommend(items.filter((c) => c.fresh), taste, { ...o, limit: 14 }), picks: recommend(items.filter((c) => !c.fresh), taste, { ...o, limit: 30 }) };
  }, [pool, taste, skipped, have, day]);
  const dismiss = useCallback(async (c: Pick<T>) => { setSkipped(await skip(c.key)); return () => void skip(c.key, false).then(setSkipped); }, []);
  return { taste, fresh, picks, busy, ready: pool !== undefined && far !== null, failed: pool?.failed ?? [], elsewhere: !!far?.length, refresh: () => void refresh(), dismiss };
}

export interface Gestures<T> {
  cover: (c: Pick<T>) => ReactNode;
  /** « À lire », « À voir », « À écouter ». */
  wish: string; onWish: (c: Pick<T>) => Promise<void>;
  /** « Déjà lu ? » : la note donnée ajoute l'œuvre et affine la suite. */
  done: string; onDone: (c: Pick<T>, rating: number) => Promise<void>;
  detail: (c: Pick<T>) => ReactNode;
  toast: (message: string, action?: Toast["action"]) => void;
}
const byline = (c: Pick<unknown>) => [c.people.slice(0, 2).join(", "), c.year].filter(Boolean).join(", ");

function Idea<T>({ c, g, onOpen }: { c: Pick<T>; g: Gestures<T>; onOpen: () => void }) {
  return (
    <button type="button" className="tile idea" onClick={onOpen}>
      <span className="tile-cover">{g.cover(c)}</span>
      <span className="tile-title">{c.title}</span>
      <span className="tile-author">{byline(c)}</span>
      <span className="idea-why">{c.why}</span>
    </button>
  );
}
function IdeaSheet<T>({ c, g, d, onClose }: { c: Pick<T>; g: Gestures<T>; d: Discovery<T>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (run: () => Promise<void>) => { if (busy) return; setBusy(true); try { await run(); onClose(); } catch { setBusy(false); g.toast("L’ajout n’a pas abouti. Réessayez."); } };
  const refuse = async () => { const undo = await d.dismiss(c); g.toast(`« ${c.title} » ne sera plus proposé`, { label: "Annuler", run: undo }); };
  return (
    <Sheet title="Une idée pour vous" onClose={onClose} footer={<><Button icon="eyeOff" disabled={busy} onClick={() => void act(refuse)}>Pas pour moi</Button><Button kind="primary" icon="bookmark" disabled={busy} onClick={() => void act(() => g.onWish(c))}>{g.wish}</Button></>}>
      <div className="idea-head">{g.cover(c)}<div><h3>{c.title}</h3><p>{byline(c)}</p>{c.genres.length > 0 && <p className="hint">{c.genres.slice(0, 4).join(", ")}</p>}{c.score !== null && c.votes >= 5 && <p className="hint">{formatRating(c.score * 5)} sur 5 pour le public</p>}</div></div>
      <ul className="idea-whys">{[...c.whys].sort((a, b) => b.weight - a.weight).slice(0, 3).map((w) => <li key={w.from}>{w.text}</li>)}</ul>
      {g.detail(c)}
      <div className="idea-done"><p>{g.done}</p><RatingInput value={null} label={g.done} size={30} onChange={(v) => { if (v) void act(() => g.onDone(c, v)); }} /></div>
    </Sheet>
  );
}

/** Rangée d'accueil : absente tant qu'il n'y a rien à proposer. */
export function IdeasRow<T>({ d, g }: { d: Discovery<T>; g: Gestures<T> }) {
  const [open, setOpen] = useState<Pick<T> | null>(null);
  // Les nouveautés ouvrent la marche, sans prendre toute la place.
  const list = [...d.fresh.slice(0, 4), ...d.picks].slice(0, 12);
  return <>
    {list.length >= 3 && <section className="shelf-row"><header><h2>Pour vous</h2><a href="#/decouvrir">Tout découvrir</a></header><div className="strip strip-ideas">{list.map((c) => <Idea key={c.key} c={c} g={g} onOpen={() => setOpen(c)} />)}</div></section>}
    {open && <IdeaSheet c={open} g={g} d={d} onClose={() => setOpen(null)} />}
  </>;
}

export function DiscoverPage<T>({ d, g, plant, empty, freshTitle, note }: { d: Discovery<T>; g: Gestures<T>; plant: PlantName; empty: ReactNode; freshTitle: string; note?: ReactNode }) {
  const [open, setOpen] = useState<Pick<T> | null>(null);
  const themes = favoriteThemes(d.taste).slice(0, 3).map((t) => t.label), people = [...d.taste.people.values()].filter((p) => p.score > 0.3).sort((a, b) => b.score - a.score).slice(0, 3).map((p) => p.label);
  const all = d.fresh.length + d.picks.length, and = (xs: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(xs);
  return (
    <div className="discover">
      <PageHead title="Découvrir" />
      {d.ready && !d.taste.loved.length && <Empty plant={plant} title="Dites‑moi d’abord ce que vous aimez">{empty}</Empty>}
      {(themes.length > 0 || people.length > 0) && <p className="statement discover-taste">D’après vos notes, vous aimez <b>{and([...themes, ...people])}</b>.{d.elsewhere && " Vos autres collections comptent aussi."}</p>}
      {d.taste.loved.length > 0 && <div className="row"><Button icon="rotate" disabled={d.busy} onClick={d.refresh}>Chercher d’autres idées</Button></div>}
      <div className="discover-state" aria-live="polite">{d.busy && <p className="hint">{all ? "Je cherche de nouvelles idées…" : "Je parcours les catalogues d’après vos notes…"}</p>}
        {d.ready && !d.busy && d.failed.length > 0 && <p className="hint">{and(d.failed)} : pas de réponse à la dernière recherche. Les idées peuvent être moins variées.</p>}</div>
      {d.fresh.length > 0 && <section><header className="section-head"><h2>{freshTitle}</h2></header><div className="grid ideas">{d.fresh.map((c) => <Idea key={c.key} c={c} g={g} onOpen={() => setOpen(c)} />)}</div></section>}
      {d.picks.length > 0 && <section><header className="section-head"><h2>À découvrir</h2></header><div className="grid ideas">{d.picks.map((c) => <Idea key={c.key} c={c} g={g} onOpen={() => setOpen(c)} />)}</div></section>}
      {d.ready && !d.busy && d.taste.loved.length > 0 && !all && <p className="hint">{navigator.onLine ? "Rien à proposer pour l’instant. Notez encore quelques œuvres, puis relancez la recherche." : "Les idées arriveront au retour de la connexion."}</p>}
      {note}
      {open && <IdeaSheet c={open} g={g} d={d} onClose={() => setOpen(null)} />}
    </div>
  );
}
