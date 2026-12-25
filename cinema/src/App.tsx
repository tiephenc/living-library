import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { firebase, isConfigured } from "../../src/data/firebase";
import { Button, Sheet } from "../../src/ui/kit";
import { go, useRoute } from "../../src/ui/router";
import { useEngine, type Toast } from "../../src/ui/store";
import { plural } from "../../src/domain/text";
import AuthView, { NotConfigured } from "../../src/views/AuthView";
import { UpdateNotice } from "../../src/views/UpdateNotice";
import { CINEMA } from "./data/space";
import { syncFeed } from "./data/feed";
import { incomplete, refreshAll, stale } from "./data/refresh";
import { Context, useCinemaData, type AddOptions, type CinemaState } from "./store";
import { Mark } from "../../src/ui/mark";
import type { Title } from "../../src/domain/screen";
import type { Found } from "./data/catalog";
import type { Episode } from "./domain/logic";
import { AddTitle } from "./views/AddTitle";
import Collection from "./views/Collection";
import { EpisodeSheet } from "./views/EpisodeSheet";
import { FoundSheet } from "./views/FoundTile";
import Home from "./views/Home";
import { Quick } from "./views/Quick";
import { Shell } from "./views/Shell";
import TitleView from "./views/TitleView";
import Watchlists from "./views/Watchlists";

const pages = { Series: () => import("./views/Series"), Journal: () => import("./views/Journal"), Rankings: () => import("./views/Rankings"), Notebook: () => import("./views/Notebook"), Stats: () => import("./views/Stats"), Exchange: () => import("./views/Exchange"), Settings: () => import("./views/Settings"), Person: () => import("./views/PersonView"), Profile: () => import("./views/Profile"), Discover: () => import("./views/Discover") };
const Series = lazy(pages.Series), Journal = lazy(pages.Journal), Rankings = lazy(pages.Rankings), Notebook = lazy(pages.Notebook), Stats = lazy(pages.Stats), Exchange = lazy(pages.Exchange), Settings = lazy(pages.Settings), PersonView = lazy(pages.Person), Profile = lazy(pages.Profile), Discover = lazy(pages.Discover);

const Splash = ({ text = "La lumière baisse…" }) => <div className="splash"><Mark size={56} /><p className="aside">{text}</p></div>;
const BRAND = { mark: <Mark size={46} />, name: <>The Living<br />Cinema</>, enter: "Entrer dans la salle", found: "Ouvrir votre cinéma" };

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => (isConfigured ? onAuthStateChanged(firebase().auth, setUser) : undefined), []);
  if (!isConfigured) return <NotConfigured />;
  if (user === undefined) return <Splash />;
  return <>{user ? <CinemaApp key={user.uid} uid={user.uid} email={user.email ?? ""} /> : <AuthView brand={BRAND} note="Utilisez le même compte que pour The Living Library." />}<UpdateNotice /></>;
}

function CinemaApp({ uid, email }: { uid: string; email: string }) {
  const engine = useEngine(uid, CINEMA), data = useCinemaData(engine), route = useRoute();
  const [adding, setAdding] = useState<AddOptions | null>(null);
  const [toast, setToast] = useState<(Toast & { id: number }) | null>(null);
  const [ask, setAsk] = useState<{ message: string; label: string; done: (ok: boolean) => void } | null>(null);
  const timer = useRef(0);
  const showToast = useCallback((message: string, action?: Toast["action"]) => { setToast({ message, action, id: Date.now() }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), action ? 7000 : 3800); }, []);
  const confirm = useCallback((message: string, label = "Confirmer") => new Promise<boolean>((resolve) => setAsk({ message, label, done: (ok) => { setAsk(null); resolve(ok); } })), []);
  const [acting, quick] = useState<string | null>(null);
  const [episode, setEpisode] = useState<{ t: Title; at: Episode } | null>(null);
  const openEpisode = useCallback((t: Title, at: Episode) => setEpisode({ t, at }), []);
  const [found, preview] = useState<Found | null>(null);
  const openAdd = useCallback((o: AddOptions = {}) => setAdding(o), []);
  useEffect(() => { const t = setTimeout(() => Object.values(pages).forEach((load) => load().catch(() => {})), 400); return () => clearTimeout(t); }, []);

  // Venu d'une fiche de The Living Library : « #/accueil?ajouter=Titre&livre=…&livreTitre=…&auteur=… ».
  const ready = !!data;
  useEffect(() => {
    const text = route.params.get("ajouter");
    if (!ready || text === null) return;
    const id = route.params.get("livre");
    openAdd({ text, book: id ? { id, title: route.params.get("livreTitre") ?? text, author: route.params.get("auteur") } : undefined });
    go("accueil", { replace: true });
  }, [ready, route.path]);

  // Une fois la collection à jour : nouveautés Letterboxd, puis quelques fiches à compléter ou à rafraîchir.
  const synced = data?.status.state === "synced", user = data?.prefs.letterboxdUser, latest = useRef(data);
  latest.current = data;
  useEffect(() => {
    if (!synced) return;
    const c = new AbortController();
    let last = 0;
    const run = async () => {
      if (Date.now() - last < 15 * 60_000 || !navigator.onLine) return;
      last = Date.now();
      if (user) await syncFeed(user).then((n) => { if (n && !c.signal.aborted) showToast(`Letterboxd : ${plural(n, "visionnage ajouté", "visionnages ajoutés")}`); }).catch(() => {});
      await new Promise((r) => setTimeout(r, 1500));
      const now = latest.current;
      if (!now || c.signal.aborted) return;
      const fresh = now.titles.filter((t) => t.refreshedAt === null);
      // Au-delà d'un petit nombre, c'est un import : il se complète depuis la page des échanges, avec sa progression.
      await refreshAll([...(fresh.length <= 25 ? fresh.filter((t) => incomplete(t, now.prefs.tmdbKey)) : []), ...now.titles.filter((t) => t.refreshedAt !== null && stale(t)).slice(0, 20)], now.prefs.tmdbKey, c.signal, () => {}).catch(() => {});
    };
    const visible = () => { if (document.visibilityState === "visible") void run(); };
    void run();
    document.addEventListener("visibilitychange", visible);
    return () => { c.abort(); document.removeEventListener("visibilitychange", visible); };
  }, [synced, user]);

  const value = useMemo<CinemaState | null>(() => (data ? { uid, email, engine, ...data, toast: showToast, confirm, openAdd, quick, openEpisode, preview } : null), [data, uid, email, engine, showToast, confirm, openAdd, openEpisode]);
  const theme = data?.prefs.theme, motion = data?.prefs.motion;
  useEffect(() => { if (!theme) return; document.documentElement.dataset.theme = theme; document.documentElement.dataset.motion = motion === "reduced" ? "reduced" : "auto"; }, [theme, motion]);

  if (!value) return <Splash />;
  if (!value.status.hydrated && !value.titles.length) return value.status.state === "error"
    ? <div className="splash" role="alert"><Mark size={56} /><h1>La salle est encore fermée</h1><p>{value.status.message}</p></div>
    : <Splash text={navigator.onLine ? "Votre collection arrive sur cet appareil…" : "Première ouverture : une connexion est nécessaire."} />;
  const views: Record<string, () => React.ReactNode> = {
    accueil: () => <Home />, collection: () => <Collection key={route.path} />, titre: () => <TitleView key={route.id} id={route.id} />, watchlists: () => <Watchlists />, liste: () => <Watchlists listId={route.id} />,
    series: () => <Series />, journal: () => <Journal />, classements: () => <Rankings />, carnet: () => <Notebook />, statistiques: () => <Stats year={Number(route.id) || null} />, decouvrir: () => <Discover />, echanges: () => <Exchange />, profil: () => <Profile />, personne: () => <PersonView key={route.id} who={route.id} />, reglages: () => <Settings />,
  };
  return (
    <Context.Provider value={value}>
      <Shell><Suspense fallback={<div className="view-loading" />}>{(views[route.page] ?? views.accueil!)()}</Suspense></Shell>
      {adding && <AddTitle options={adding} onClose={() => setAdding(null)} />}
      {acting && <Quick key={acting} id={acting} onClose={() => quick(null)} />}
      {episode && <EpisodeSheet title={episode.t} at={episode.at} onClose={() => setEpisode(null)} />}
      {found && <FoundSheet found={found} onClose={() => preview(null)} />}
      {ask && <Sheet title="Confirmation" onClose={() => ask.done(false)} footer={<><Button onClick={() => ask.done(false)}>Annuler</Button><Button kind="primary" onClick={() => ask.done(true)}>{ask.label}</Button></>}><p>{ask.message}</p></Sheet>}
      <div className="toasts" aria-live="polite" popover="manual" ref={(el) => { if (el && toast) { el.hidePopover(); el.showPopover(); } else if (el?.matches(":popover-open")) el.hidePopover(); }}>
        {toast && <div key={toast.id} className="toast glass"><span>{toast.message}</span>{toast.action && <button type="button" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}</div>}
      </div>
    </Context.Provider>
  );
}
