"use client";

/* eslint-disable react-hooks/refs -- la ref du minuteur n’est lue que dans des gestionnaires. */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, DEFAULT_SETTINGS } from "@/lib/store/db";
import { AppContext, haptic, navigate, type AppContextValue } from "./context";
import { Icon, Sheet } from "./ui";
import CollectionView from "./views/CollectionView";
import BookDetail from "./views/BookDetail";
import JournalView from "./views/JournalView";
import RankingsView from "./views/RankingsView";
import NotesView from "./views/NotesView";
import StatsView from "./views/StatsView";
import SettingsView from "./views/SettingsView";
import AddBook from "./views/AddBook";

const HouseView = lazy(() => import("@/three/HouseView"));

const NAV = [
  ["maison", "home", "Maison"],
  ["collection", "books", "Collection"],
  ["journal", "journal", "Journal"],
  ["classements", "trophy", "Classements"],
  ["carnet", "quill", "Carnet"],
] as const;

function useHashRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, "") || "maison";
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const onChange = () => { setHash(read()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const [path, query] = hash.split("?");
  const [page, id] = path.split("/");
  return { page, id, params: new URLSearchParams(query) };
}

interface Toast { message: string; action?: { label: string; run: () => void } }

export default function Shell() {
  const route = useHashRoute();
  const data = useLiveQuery(async () => {
    const [books, readings, notes, lists, settings] = await Promise.all([
      db.books.toArray(), db.readings.toArray(), db.notes.toArray(), db.lists.toArray(), db.settings.get("settings"),
    ]);
    return { books, readings, notes, lists, settings: { ...DEFAULT_SETTINGS, ...settings } };
  });
  const [dbError, setDbError] = useState("");
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [ask, setAsk] = useState<{ message: string; label: string; done: (ok: boolean) => void } | null>(null);
  const timer = useRef<number>(0);

  useEffect(() => {
    db.open().catch((e) => setDbError(String(e?.message ?? e)));
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      navigator.serviceWorker.register(`${base}/sw.js`).then(async () => {
        const sw = await navigator.serviceWorker.ready;
        // Met aussi en cache ce qui a été chargé avant l'activation du service worker.
        const urls = performance.getEntriesByType("resource").map((r) => r.name).filter((n) => n.startsWith(location.origin));
        sw.active?.postMessage({ type: "cache", urls: [location.href.split("#")[0], ...urls] });
      }).catch(() => {});
    }
  }, []);

  const reduce = data?.settings.reduceMotion;
  useEffect(() => { document.documentElement.dataset.motion = reduce ? "reduced" : "full"; }, [reduce]);

  const showToast = useCallback((message: string, action?: Toast["action"]) => {
    haptic(14);
    setToast({ message, action });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);
  const openAdd = useCallback(() => { haptic(); setAdding(true); }, []);
  const confirm = useCallback((message: string, label = "Confirmer") =>
    new Promise<boolean>((resolve) => setAsk({ message, label, done: (ok) => { setAsk(null); resolve(ok); } })), []);

  const value = useMemo<AppContextValue | null>(() => {
    if (!data) return null;
    const books = data.books.filter((b) => !b.deletedAt);
    const ids = new Set(books.map((b) => b.id));
    return {
      books,
      trash: data.books.filter((b) => b.deletedAt),
      readings: data.readings.filter((r) => ids.has(r.bookId)),
      notes: data.notes.filter((n) => ids.has(n.bookId)),
      lists: data.lists.sort((a, b) => a.createdAt - b.createdAt),
      settings: data.settings,
      toast: showToast, openAdd, confirm,
    };
  }, [data, showToast, openAdd, confirm]);

  if (dbError)
    return (
      <div className="mx-auto max-w-md p-8">
        <h1 className="text-2xl">Stockage indisponible</h1>
        <p className="mt-3 text-cream/70">Le navigateur refuse l’accès à la base locale (navigation privée, stockage bloqué ou plein). Vos données n’ont pas été modifiées.</p>
        <p className="mt-3 text-xs text-cream/50">{dbError}</p>
      </div>
    );
  if (!value) return <p className="serif p-10 text-center italic text-cream/60">On dépoussière les étagères…</p>;

  const home = route.page === "maison";
  const active = route.page === "livre" ? "collection" : route.page;
  const views: Record<string, React.ReactNode> = {
    collection: <CollectionView />,
    livre: <BookDetail key={route.id} id={route.id} />,
    journal: <JournalView />,
    classements: <RankingsView listId={route.id} />,
    carnet: <NotesView />,
    bilan: <StatsView />,
    reglages: <SettingsView />,
  };

  return (
    <AppContext.Provider value={value}>
      {home ? (
        <main className="fixed inset-0">
          <Suspense fallback={<p className="serif grid h-full place-items-center italic text-cream/70">La maison sort de la brume…</p>}>
            <HouseView focusBook={route.params.get("livre")} initialRoom={route.params.get("piece")} />
          </Suspense>
        </main>
      ) : (
        <main key={route.page + (route.id ?? "")} className="anim-rise mx-auto w-full max-w-5xl px-4 pb-44 pt-[calc(1.25rem+env(safe-area-inset-top))] md:pb-16 md:pl-28 md:pr-6">
          {views[route.page] ?? <CollectionView />}
        </main>
      )}

      <nav aria-label="Navigation principale" className={`glass ${home ? "" : "glass-strong"} fixed inset-x-3 bottom-[max(0.6rem,env(safe-area-inset-bottom))] z-30 flex justify-between rounded-[1.75rem] p-1.5 md:inset-x-auto md:bottom-auto md:left-3 md:top-1/2 md:-translate-y-1/2 md:flex-col md:gap-1`}>
        {NAV.map(([page, icon, label]) => (
          <a key={page} href={`#/${page}`} onClick={() => haptic()} aria-current={active === page ? "page" : undefined}
            className={`flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.35rem] px-1 py-1 text-[0.65rem] transition-all md:w-20 md:py-2.5 ${active === page ? "bg-cream/90 font-semibold text-ink shadow-inner" : "text-cream/75 hover:bg-cream/10"}`}>
            <Icon name={icon} />
            {label}
          </a>
        ))}
        <button onClick={openAdd} className="btn btn-primary hidden md:mt-2 md:flex md:flex-col md:!rounded-3xl md:py-2 md:!text-[0.65rem]"><Icon name="plus" />Ajouter</button>
      </nav>
      <button onClick={openAdd} aria-label="Ajouter un livre"
        className="btn btn-primary fixed bottom-[calc(max(0.6rem,env(safe-area-inset-bottom))+4.6rem)] right-4 z-30 !h-14 !w-14 !p-0 md:hidden">
        <Icon name="plus" size={26} />
      </button>

      {adding && <AddBook onClose={() => setAdding(false)} />}
      {ask && (
        <Sheet title="Confirmation" onClose={() => ask.done(false)}>
          <p className="text-cream/80">{ask.message}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn" onClick={() => ask.done(false)}>Annuler</button>
            <button className="btn btn-primary" onClick={() => ask.done(true)}>{ask.label}</button>
          </div>
        </Sheet>
      )}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-[60] flex justify-center px-4">
        {toast && (
          <div className="anim-pop glass glass-strong pointer-events-auto flex items-center gap-3 rounded-full py-2 pl-5 pr-2 text-sm">
            <span className="py-1">{toast.message}</span>
            {toast.action && <button className="btn btn-primary" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
            <button className="btn icon-btn" aria-label="Fermer le message" onClick={() => setToast(null)}><Icon name="close" size={16} /></button>
          </div>
        )}
      </div>
    </AppContext.Provider>
  );
}

export { navigate };
