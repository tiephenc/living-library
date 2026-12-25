import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { separateWishes } from "./data/actions";
import { firebase, isConfigured } from "./data/firebase";
import { Button, Sheet } from "./ui/kit";
import { Mark } from "./ui/mark";
import { Provider, useEngine, useLibraryData, type AppState, type Toast } from "./ui/store";
import { go, useRoute } from "./ui/router";
import { Shell } from "./views/Shell";
import AuthView, { NotConfigured } from "./views/AuthView";
import Home from "./views/Home";
import LibraryView from "./views/LibraryView";
import BookView from "./views/BookView";
import AddBook from "./views/AddBook";
import { UpdateNotice } from "./views/UpdateNotice";

const pages = {
  Journal: () => import("./views/Journal"), Rankings: () => import("./views/Rankings"), Notebook: () => import("./views/Notebook"),
  Stats: () => import("./views/Stats"), Search: () => import("./views/Search"), Settings: () => import("./views/Settings"), Discover: () => import("./views/Discover"),
};
const Journal = lazy(pages.Journal), Rankings = lazy(pages.Rankings), Notebook = lazy(pages.Notebook);
const Stats = lazy(pages.Stats), Search = lazy(pages.Search), Settings = lazy(pages.Settings), Discover = lazy(pages.Discover);
/** Les écrans secondaires sont chargés dès que l'accueil est posé : une coupure réseau ne peut plus en bloquer un. */
const preload = () => Object.values(pages).forEach((load) => load().catch(() => {}));

export const Splash = ({ text = "On ouvre les volets…" }) => <div className="splash"><Mark size={56} /><p className="aside">{text}</p></div>;

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => (isConfigured ? onAuthStateChanged(firebase().auth, setUser) : undefined), []);
  if (!isConfigured) return <NotConfigured />;
  if (user === undefined) return <Splash />;
  return <>{user ? <LibraryApp key={user.uid} uid={user.uid} email={user.email ?? ""} /> : <AuthView />}<UpdateNotice /></>;
}

function LibraryApp({ uid, email }: { uid: string; email: string }) {
  const engine = useEngine(uid);
  const data = useLibraryData(engine);
  const route = useRoute();
  const [adding, setAdding] = useState<string | null>(null);
  const [toast, setToast] = useState<(Toast & { id: number }) | null>(null);
  const [ask, setAsk] = useState<{ message: string; label: string; done: (ok: boolean) => void } | null>(null);
  const timer = useRef(0);

  const showToast = useCallback((message: string, action?: Toast["action"]) => {
    setToast({ message, action, id: Date.now() });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), action ? 7000 : 3800);
  }, []);
  const confirm = useCallback((message: string, label = "Confirmer") =>
    new Promise<boolean>((resolve) => setAsk({ message, label, done: (ok) => { setAsk(null); resolve(ok); } })), []);
  const openAdd = useCallback((initial = "") => setAdding(initial), []);

  // Venu de The Living Cinema : « #/accueil?ajouter=Titre » ouvre l'ajout, prérempli.
  const ready = !!data;
  useEffect(() => {
    const text = route.params.get("ajouter");
    if (!ready || text === null) return;
    openAdd(text);
    go("accueil", { replace: true });
  }, [ready, route.path, route.params, openAdd]);

  // Une fois l'appareil à jour : les « À lire » d'avant la séparation rejoignent les envies.
  const fresh = data?.status.state === "synced", separated = useRef(false);
  useEffect(() => {
    if (!fresh || separated.current) return;
    separated.current = true;
    void separateWishes().catch((e) => { separated.current = false; console.error(e); });
  }, [fresh]);

  // Un message ne suit pas le lecteur d'une page à l'autre, sauf s'il vient d'apparaître (« à la corbeille »).
  useEffect(() => { setToast((t) => (t && Date.now() - t.id > 600 ? null : t)); }, [route.page, route.id]);
  useEffect(() => { const t = setTimeout(preload, 400); return () => clearTimeout(t); }, []);

  const value = useMemo<AppState | null>(() => (data ? { uid, email, engine, ...data, toast: showToast, confirm, openAdd } : null), [data, uid, email, engine, showToast, confirm, openAdd]);

  const theme = data?.prefs.theme, motion = data?.prefs.motion;
  useEffect(() => {
    if (!theme) return;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = motion === "reduced" ? "reduced" : "auto";
  }, [theme, motion]);

  if (!value) return <Splash />;
  if (!value.status.hydrated && !value.lib.books.length)
    return <Splash text={navigator.onLine ? "Votre bibliothèque arrive sur cet appareil…" : "Première ouverture : une connexion est nécessaire pour récupérer votre bibliothèque."} />;

  const views: Record<string, () => React.ReactNode> = {
    accueil: () => <Home />,
    bibliotheque: () => <LibraryView />,
    envies: () => <LibraryView key="envies" wishes />,
    livre: () => <BookView key={route.id} id={route.id} />,
    journal: () => <Journal />,
    classements: () => <Rankings />,
    liste: () => <Rankings listId={route.id} />,
    collection: () => <LibraryView collectionId={route.id} />,
    carnet: () => <Notebook />,
    statistiques: () => <Stats year={Number(route.id) || null} />,
    decouvrir: () => <Discover />,
    recherche: () => <Search />,
    reglages: () => <Settings />,
  };
  return (
    <Provider value={value}>
      <Shell>
        <Suspense fallback={<div className="view-loading" />}>{(views[route.page] ?? views.accueil!)()}</Suspense>
      </Shell>
      {adding !== null && <AddBook initial={adding} onClose={() => setAdding(null)} />}
      {ask && (
        <Sheet title="Confirmation" onClose={() => ask.done(false)}
          footer={<><Button onClick={() => ask.done(false)}>Annuler</Button><Button kind="primary" onClick={() => ask.done(true)}>{ask.label}</Button></>}>
          <p>{ask.message}</p>
        </Sheet>
      )}
      <div className="toasts" aria-live="polite" popover="manual" ref={(el) => { if (el && toast) { el.hidePopover(); el.showPopover(); } else if (el?.matches(":popover-open")) el.hidePopover(); }}>
        {toast && (
          <div key={toast.id} className="toast glass">
            <span>{toast.message}</span>
            {toast.action && <button type="button" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
          </div>
        )}
      </div>
    </Provider>
  );
}
