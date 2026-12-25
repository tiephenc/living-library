import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { firebase, isConfigured } from "../../src/data/firebase";
import { Button, Sheet } from "../../src/ui/kit";
import { Mark } from "../../src/ui/mark";
import { go, useRoute } from "../../src/ui/router";
import { useEngine, type Toast } from "../../src/ui/store";
import AuthView, { NotConfigured } from "../../src/views/AuthView";
import { UpdateNotice } from "../../src/views/UpdateNotice";
import { refreshAll } from "./data/refresh";
import { MUSIC } from "./data/space";
import { Context, useMusicData, type AddOptions, type MusicState } from "./store";
import { AddAlbum } from "./views/AddAlbum";
import AlbumView from "./views/AlbumView";
import Albums from "./views/Albums";
import Home from "./views/Home";
import Records from "./views/Records";
import { Shell } from "./views/Shell";

const pages = { Discover: () => import("./views/Discover"), Artist: () => import("./views/Artist"), Journal: () => import("./views/Journal"), Rankings: () => import("./views/Rankings"), Lists: () => import("./views/Lists"), Stats: () => import("./views/Stats"), Exchange: () => import("./views/Exchange"), Settings: () => import("./views/Settings") };
const Discover = lazy(pages.Discover), Artist = lazy(pages.Artist), Journal = lazy(pages.Journal), Rankings = lazy(pages.Rankings), Lists = lazy(pages.Lists), Stats = lazy(pages.Stats), Exchange = lazy(pages.Exchange), Settings = lazy(pages.Settings);

const Splash = ({ text = "Le diamant se pose…" }) => <div className="splash"><Mark size={56} /><p className="aside">{text}</p></div>;
const BRAND = { mark: <Mark size={46} />, name: <>The Living<br />Records</>, enter: "Entrer dans la discothèque", found: "Ouvrir votre discothèque" };

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => (isConfigured ? onAuthStateChanged(firebase().auth, setUser) : undefined), []);
  if (!isConfigured) return <NotConfigured />;
  if (user === undefined) return <Splash />;
  return <>{user ? <MusicApp key={user.uid} uid={user.uid} email={user.email ?? ""} /> : <AuthView brand={BRAND} note="Utilisez le même compte que pour The Living Library et The Living Cinema." />}<UpdateNotice /></>;
}

function MusicApp({ uid, email }: { uid: string; email: string }) {
  const engine = useEngine(uid, MUSIC), data = useMusicData(engine), route = useRoute();
  const [adding, setAdding] = useState<AddOptions | null>(null);
  const [toast, setToast] = useState<(Toast & { id: number }) | null>(null);
  const [ask, setAsk] = useState<{ message: string; label: string; done: (ok: boolean) => void } | null>(null);
  const timer = useRef(0);
  const showToast = useCallback((message: string, action?: Toast["action"]) => { setToast({ message, action, id: Date.now() }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), action ? 7000 : 3800); }, []);
  const confirm = useCallback((message: string, label = "Confirmer") => new Promise<boolean>((resolve) => setAsk({ message, label, done: (ok) => { setAsk(null); resolve(ok); } })), []);
  const openAdd = useCallback((o: AddOptions = {}) => setAdding(o), []);
  useEffect(() => { const t = setTimeout(() => Object.values(pages).forEach((load) => load().catch(() => {})), 400); return () => clearTimeout(t); }, []);

  // Venu d'une fiche de livre ou de film : « #/accueil?ajouter=Titre&lien=film&id=…&titre=…&detail=… ».
  const ready = !!data;
  useEffect(() => {
    const p = route.params, text = p.get("ajouter"), id = p.get("id"), field = p.get("lien");
    if (!ready || text === null) return;
    openAdd({ text, link: id && (field === "book" || field === "film") ? { field, work: { id, title: p.get("titre") ?? text, detail: p.get("detail") } } : undefined });
    go("accueil", { replace: true });
  }, [ready, route.path]);

  // Quelques fiches ajoutées hors connexion ou à la main se complètent d'elles-mêmes. Un import, lui, se complète depuis sa page.
  const synced = data?.status.state === "synced", latest = useRef(data);
  latest.current = data;
  useEffect(() => {
    if (!synced) return;
    const c = new AbortController(), t = setTimeout(() => {
      const fresh = (latest.current?.albums ?? []).filter((a) => a.refreshedAt === null && Date.now() - a.createdAt > 60_000);
      if (fresh.length && fresh.length <= 15) void refreshAll(fresh.map((a) => a.id), c.signal, () => {}).catch(() => {});
    }, 4000);
    return () => { clearTimeout(t); c.abort(); };
  }, [synced]);

  const value = useMemo<MusicState | null>(() => (data ? { uid, email, engine, ...data, toast: showToast, confirm, openAdd } : null), [data, uid, email, engine, showToast, confirm, openAdd]);
  const theme = data?.prefs.theme, motion = data?.prefs.motion;
  useEffect(() => { if (!theme) return; document.documentElement.dataset.theme = theme; document.documentElement.dataset.motion = motion === "reduced" ? "reduced" : "auto"; }, [theme, motion]);

  if (!value) return <Splash />;
  if (!value.status.hydrated && !value.albums.length) return value.status.state === "error"
    ? <div className="splash" role="alert"><Mark size={56} /><h1>La discothèque est encore fermée</h1><p>{value.status.message}</p></div>
    : <Splash text={navigator.onLine ? "Vos albums arrivent sur cet appareil…" : "Première ouverture : une connexion est nécessaire."} />;
  const views: Record<string, () => React.ReactNode> = {
    accueil: () => <Home />, decouvrir: () => <Discover />, albums: () => <Albums key={route.path} />, album: () => <AlbumView key={route.id} id={route.id} />, artiste: () => <Artist key={route.id} name={route.id} />, vinyles: () => <Records />,
    journal: () => <Journal />, classements: () => <Rankings />, listes: () => <Lists />, liste: () => <Lists listId={route.id} />, statistiques: () => <Stats year={Number(route.id) || null} />, echanges: () => <Exchange />, reglages: () => <Settings />,
  };
  return (
    <Context.Provider value={value}>
      <Shell><Suspense fallback={<div className="view-loading" />}>{(views[route.page] ?? views.accueil!)()}</Suspense></Shell>
      {adding && <AddAlbum options={adding} onClose={() => setAdding(null)} />}
      {ask && <Sheet title="Confirmation" onClose={() => ask.done(false)} footer={<><Button onClick={() => ask.done(false)}>Annuler</Button><Button kind="primary" onClick={() => ask.done(true)}>{ask.label}</Button></>}><p>{ask.message}</p></Sheet>}
      <div className="toasts" aria-live="polite" popover="manual" ref={(el) => { if (el && toast) { el.hidePopover(); el.showPopover(); } else if (el?.matches(":popover-open")) el.hidePopover(); }}>
        {toast && <div key={toast.id} className="toast glass"><span>{toast.message}</span>{toast.action && <button type="button" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}</div>}
      </div>
    </Context.Provider>
  );
}
