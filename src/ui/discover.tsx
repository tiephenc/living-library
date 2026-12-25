/** « Découvrir », commun aux trois applications : chacune fournit ses œuvres, sa recherche et ses gestes d'ajout. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildTaste, favoriteThemes, reasons, recommend, type Candidate, type Liked, type Medium, type Pick, type Taste } from "../domain/taste";
import { formatRating, isoDate } from "../domain/text";
import { loads, type About } from "../data/about";
import { likedElsewhere, readPool, readShown, readSkipped, skip, writePool, writeShown, type Pool, type Shown, type Source } from "../data/discover";
import type { PlantName } from "./flora";
import { Button, Empty, PageHead, RatingInput, Sheet } from "./kit";
import type { Toast } from "./store";

const DAY = 86_400_000;
const running = new Map<string, Promise<unknown>>();
export interface Loader<T> { (o: { taste: Taste; day: string; signal: AbortSignal }): Promise<{ items: Candidate<T>[]; failed: string[] }> }
/** Une idée n'est montrée qu'avec son image et son résumé. */
export type Idea<T> = Pick<T> & { image: string; about: About };
export interface Discovery<T> { taste: Taste; fresh: Idea<T>[]; picks: Idea<T>[]; busy: boolean; ready: boolean; failed: string[]; elsewhere: boolean; refresh: () => void; dismiss: (c: Pick<T>) => Promise<() => void> }
const looking = new Map<string, Promise<About | null>>();
/** Change quand la façon de chercher change : une réserve d'une version précédente est refaite. */
const VERSION = "2";

export function useDiscovery<T>({ uid, media, likes, others, extra, load, have, describe, few }: {
  uid: string; media: Medium[]; likes: Liked[]; others: Source[];
  /** Ce qui change la recherche en dehors des goûts : une clé de catalogue. */
  extra: string; load: Loader<T>; have: (c: Candidate<T>) => boolean;
  describe: (c: Pick<T>, signal: AbortSignal) => Promise<About | null>;
  /** Rangée d'accueil : quelques idées suffisent. */
  few?: boolean;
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
  const signature = useMemo(() => [VERSION, day, extra, ...taste.loved.slice(0, 8).map((x) => x.like.id)].join("|"), [taste, day, extra]);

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

  const ranked = useMemo(() => {
    const o = { have, skipped: new Set(skipped), day }, items = pool?.items ?? [];
    return { fresh: recommend(items.filter((c) => c.fresh), taste, { ...o, limit: 30 }), picks: recommend(items.filter((c) => !c.fresh), taste, { ...o, limit: 60 }) };
  }, [pool, taste, skipped, have, day]);

  // Couverture et résumé, dans l'ordre du classement, jusqu'à remplir la page. Ce qui n'en a pas laisse sa place à la suivante.
  const [shown, setShown] = useState<Map<string, Shown> | null>(null), [describing, setDescribing] = useState(false), teller = useRef(describe);
  teller.current = describe;
  useEffect(() => { let on = true; void readShown().catch(() => new Map<string, Shown>()).then((m) => { if (on) setShown(m); }); return () => { on = false; }; }, [uid]);
  const started = shown !== null, known = useRef(new Map<string, Shown>()), want = few ? { fresh: 4, picks: 8 } : { fresh: 12, picks: 24 };
  if (shown) known.current = shown;
  useEffect(() => {
    if (!started || !navigator.onLine) return;
    const stop = new AbortController(), missed = new Set<string>(), pending = new Set<string>();
    const next = () => {
      for (const list of ["fresh", "picks"] as const) {
        const ok = ranked[list].filter((c) => known.current.get(c.key)?.about || pending.has(c.key)).length;
        const c = ok < want[list] && ranked[list].find((x) => !known.current.has(x.key) && !pending.has(x.key) && !missed.has(x.key));
        if (c) return c;
      }
      return null;
    };
    const find = async (c: Pick<T>): Promise<About | null> => {
      const about = await teller.current(c, AbortSignal.timeout(40_000));
      if (!about) return null;
      for (const src of [c.image, about.image]) if (src && await loads(src)) return { ...about, image: src };
      return null;
    };
    const worker = async () => {
      for (let c = next(); c && !stop.signal.aborted; c = next()) {
        const key = c.key, slotKey = `${slot}:${key}`;
        pending.add(key);
        try {
          const job = looking.get(slotKey) ?? find(c).finally(() => looking.delete(slotKey));
          looking.set(slotKey, job);
          const about = await job;
          if (stop.signal.aborted) return;
          // Hors connexion, une image absente ne prouve rien.
          if (about || navigator.onLine) { known.current = new Map(known.current).set(key, { at: Date.now(), about }); setShown(known.current); } else missed.add(key);
        } catch { missed.add(key); }
        pending.delete(key);
        // Tout est muet : inutile d'insister sur soixante idées.
        if (missed.size >= 12) return;
      }
    };
    if (!next()) return;
    setDescribing(true);
    void Promise.all([worker(), worker(), worker()]).then(() => { if (!stop.signal.aborted) { setDescribing(false); void writeShown(known.current); } });
    return () => { stop.abort(); setDescribing(false); void writeShown(known.current).catch(() => {}); };
  }, [ranked, started, few]);
  const { fresh, picks } = useMemo(() => {
    const full = (list: Pick<T>[], n: number) => list.flatMap((c): Idea<T>[] => { const about = shown?.get(c.key)?.about; return about?.image ? [{ ...c, image: about.image, about }] : []; }).slice(0, n);
    return { fresh: full(ranked.fresh, want.fresh), picks: full(ranked.picks, want.picks) };
  }, [ranked, shown, few]);
  const dismiss = useCallback(async (c: Pick<T>) => { setSkipped(await skip(c.key)); return () => void skip(c.key, false).then(setSkipped); }, []);
  return { taste, fresh, picks, busy: busy || describing, ready: started && pool !== undefined && far !== null, failed: pool?.failed ?? [], elsewhere: !!far?.length, refresh: () => void refresh(), dismiss };
}

export interface Gestures<T> {
  cover: (c: Pick<T>) => ReactNode;
  /** « À lire », « À voir », « À écouter ». */
  wish: string; onWish: (c: Pick<T>) => Promise<void>;
  /** « Déjà lu ? » : la note donnée ajoute l'œuvre et affine la suite. */
  done: string; onDone: (c: Pick<T>, rating: number) => Promise<void>;
  toast: (message: string, action?: Toast["action"]) => void;
}
/** Un guillemet ne reste jamais seul en bout de ligne. */
const tight = (s: string) => s.replace(/« /g, "«\u00a0").replace(/ »/g, "\u00a0»");
const byline = (c: Pick<unknown>) => [c.people.slice(0, 2).join(", "), c.year].filter(Boolean).join(", ");

function IdeaCard<T>({ c, g, onOpen }: { c: Idea<T>; g: Gestures<T>; onOpen: () => void }) {
  return (
    <button type="button" className="idea" onClick={onOpen}>
      <span className="idea-cover">{g.cover(c)}</span>
      <span className="idea-text"><strong className="idea-title">{c.title}</strong><span className="idea-by">{byline(c)}</span><span className="idea-about" lang={c.about.english ? "en" : undefined}>{c.about.text}</span><span className="idea-why">{tight(c.why)}</span></span>
    </button>
  );
}
function IdeaSheet<T>({ c, g, d, onClose }: { c: Idea<T>; g: Gestures<T>; d: Discovery<T>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (run: () => Promise<void>) => { if (busy) return; setBusy(true); try { await run(); onClose(); } catch { setBusy(false); g.toast("L’ajout n’a pas abouti. Réessayez."); } };
  const refuse = async () => { const undo = await d.dismiss(c); g.toast(`« ${c.title} » ne sera plus proposé`, { label: "Annuler", run: undo }); };
  return (
    <Sheet title="Une idée pour vous" onClose={onClose} footer={<><Button icon="eyeOff" disabled={busy} onClick={() => void act(refuse)}>Pas pour moi</Button><Button kind="primary" icon="bookmark" disabled={busy} onClick={() => void act(() => g.onWish(c))}>{g.wish}</Button></>}>
      <div className="idea-head">{g.cover(c)}<div><h3>{c.title}</h3><p>{byline(c)}</p>{c.genres.length > 0 && <p className="hint">{c.genres.slice(0, 4).join(", ")}</p>}{c.score !== null && c.votes >= 5 && <p className="hint">{formatRating(c.score * 5)} sur 5 pour le public</p>}</div></div>
      <p className="preview-text" lang={c.about.english ? "en" : undefined}>{c.about.text}</p>
      <p className="hint idea-source">{c.about.english ? `Résumé en anglais, faute de version française. ${c.about.source}.` : `Résumé : ${c.about.source}.`}</p>
      <h4 className="idea-head-why">Pourquoi ça vous irait</h4>
      <ul className="idea-whys">{reasons(c, d.taste).map((w) => <li key={w}>{tight(w)}</li>)}</ul>
      <div className="idea-done"><p>{g.done}</p><RatingInput value={null} label={g.done} size={30} onChange={(v) => { if (v) void act(() => g.onDone(c, v)); }} /></div>
    </Sheet>
  );
}

/** Rangée d'accueil : absente tant qu'il n'y a rien à proposer. */
export function IdeasRow<T>({ d, g }: { d: Discovery<T>; g: Gestures<T> }) {
  const [open, setOpen] = useState<Idea<T> | null>(null);
  // Les nouveautés ouvrent la marche, sans prendre toute la place.
  const list = [...d.fresh.slice(0, 4), ...d.picks].slice(0, 12);
  return <>
    {list.length >= 2 && <section className="shelf-row"><header><h2>Pour vous</h2><a href="#/decouvrir">Tout découvrir</a></header><div className="strip strip-ideas">{list.map((c) => <IdeaCard key={c.key} c={c} g={g} onOpen={() => setOpen(c)} />)}</div></section>}
    {open && <IdeaSheet c={open} g={g} d={d} onClose={() => setOpen(null)} />}
  </>;
}

export function DiscoverPage<T>({ d, g, plant, empty, freshTitle, note, summary }: { d: Discovery<T>; g: Gestures<T>; plant: PlantName; empty: ReactNode; freshTitle: string; note?: ReactNode; /** Résumé des goûts, quand les thèmes communs ne suffisent pas. */ summary?: ReactNode }) {
  const [open, setOpen] = useState<Idea<T> | null>(null);
  const themes = favoriteThemes(d.taste).slice(0, 3).map((t) => t.label), people = [...d.taste.people.values()].filter((p) => p.score > 0.3).sort((a, b) => b.score - a.score).slice(0, 3).map((p) => p.label);
  const all = d.fresh.length + d.picks.length, and = (xs: string[]) => new Intl.ListFormat("fr", { type: "conjunction" }).format(xs);
  return (
    <div className="discover">
      <PageHead title="Découvrir" />
      {d.ready && !d.taste.loved.length && <Empty plant={plant} title="Dites‑moi d’abord ce que vous aimez">{empty}</Empty>}
      {(themes.length > 0 || people.length > 0) && <p className="statement discover-taste">D’après vos notes, vous aimez {summary ?? <><b>{and([...themes, ...people])}</b>.</>}{d.elsewhere && " Vos autres collections comptent aussi."}</p>}
      {d.taste.loved.length > 0 && <div className="row"><Button icon="rotate" disabled={d.busy} onClick={d.refresh}>Chercher d’autres idées</Button></div>}
      <div className="discover-state" aria-live="polite">{d.busy && <p className="hint">{all ? "Je rassemble d’autres couvertures et résumés…" : "Je parcours les catalogues d’après vos notes…"}</p>}
        {d.ready && !d.busy && d.failed.length > 0 && <p className="hint">{and(d.failed)} : pas de réponse à la dernière recherche. Les idées peuvent être moins variées.</p>}</div>
      {d.fresh.length > 0 && <section><header className="section-head"><h2>{freshTitle}</h2></header><div className="grid ideas">{d.fresh.map((c) => <IdeaCard key={c.key} c={c} g={g} onOpen={() => setOpen(c)} />)}</div></section>}
      {d.picks.length > 0 && <section><header className="section-head"><h2>À découvrir</h2></header><div className="grid ideas">{d.picks.map((c) => <IdeaCard key={c.key} c={c} g={g} onOpen={() => setOpen(c)} />)}</div></section>}
      {d.ready && !d.busy && d.taste.loved.length > 0 && !all && <p className="hint">{navigator.onLine ? "Rien à proposer pour l’instant. Notez encore quelques œuvres, puis relancez la recherche." : "Les idées arriveront au retour de la connexion."}</p>}
      {note}
      {open && <IdeaSheet c={open} g={g} d={d} onClose={() => setOpen(null)} />}
    </div>
  );
}
