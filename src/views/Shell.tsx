import { useEffect, useState, type ReactNode } from "react";
import { APPS } from "../data/apps";
import type { SyncStatus } from "../data/sync";
import { plural } from "../domain/text";
import { Icon, type IconName } from "../ui/icons";
import { IconButton, Sheet, useDesktop } from "../ui/kit";
import { Plant } from "../ui/flora";
import { Mark } from "../ui/mark";
import { SyncProblem } from "./RulesNotice";
import { go, useRoute } from "../ui/router";
import { useApp } from "../ui/store";

const NAV: { page: string; icon: IconName; label: string; short: string; also?: string[] }[] = [
  { page: "accueil", icon: "home", label: "Accueil", short: "Accueil" },
  { page: "bibliotheque", icon: "books", label: "Bibliothèque", short: "Livres", also: ["livre", "collection"] },
  { page: "journal", icon: "journal", label: "Journal", short: "Journal" },
  { page: "classements", icon: "ranking", label: "Classements", short: "Listes", also: ["liste"] },
  { page: "carnet", icon: "notebook", label: "Carnet", short: "Carnet" },
];
/** L’application des films et séries, publiée sous la même adresse. */
export const CINEMA_URL = APPS.cinema;
const MORE: { page: string; icon: IconName; label: string }[] = [
  { page: "envies", icon: "bookmark", label: "Mes envies" },
  { page: "decouvrir", icon: "compass", label: "Découvrir" },
  { page: "statistiques", icon: "chart", label: "Statistiques" },
  { page: "recherche", icon: "search", label: "Recherche" },
  { page: "reglages", icon: "settings", label: "Réglages" },
];

const SYNC: Record<SyncStatus["state"], { label: string; icon: IconName }> = {
  synced: { label: "Synchronisé", icon: "check" },
  syncing: { label: "Synchronisation en cours", icon: "cloud" },
  offline: { label: "Hors connexion", icon: "offline" },
  pending: { label: "Modifications en attente", icon: "clock" },
  error: { label: "Erreur de synchronisation", icon: "alert" },
};
export const SyncBadge = ({ compact }: { compact?: boolean }) => <SyncMark status={useApp().status} compact={compact} />;
export function SyncMark({ status, compact }: { status: SyncStatus; compact?: boolean }) {
  const s = SYNC[status.state];
  const detail = status.message ?? (status.pending ? `${plural(status.pending, "modification")} à envoyer` : undefined);
  return (
    <span className={`sync sync-${status.state}`} role="status" data-testid="sync" data-state={status.state} title={detail ?? s.label}>
      <Icon name={s.icon} size={15} />
      <span className={compact ? "visually-hidden" : ""}>{s.label}{status.state === "pending" && ` (${status.pending})`}</span>
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { openAdd, lib, conflicts, status, engine } = useApp();
  const route = useRoute();
  const desktop = useDesktop();
  const [menu, setMenu] = useState(false);
  const current = (n: { page: string; also?: string[] }) => (n.page === route.page || n.also?.includes(route.page) ? "page" : undefined);
  const pinned = lib.lists.filter((l) => l.visibility === "home").slice(0, 6);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); go("recherche"); }
      if (e.key === "n" && !typing && !e.metaKey && !e.ctrlKey && !document.querySelector("dialog[open]")) { e.preventDefault(); openAdd(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [openAdd]);

  const alerts = (
    <>
      {conflicts.length > 0 && route.page !== "reglages" && (
        <a className="banner" href="#/reglages?section=conflits"><Icon name="alert" size={18} />{plural(conflicts.length, "modification")} {conflicts.length > 1 ? "existent" : "existe"} en deux versions. Choisir</a>
      )}
      <SyncProblem status={status} engine={engine} />
    </>
  );

  if (desktop) return (
    <div className="desk">
      <nav className="sidebar" aria-label="Navigation principale">
        <svg className="sidebar-plant" viewBox="0 0 248 420" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
          <Plant name="banana" x={200} y={450} rotate={-16} scale={1.700} fill="var(--j-1)" />
          <Plant name="monstera" x={40} y={440} rotate={18} scale={1.050} fill="var(--j-2)" />
          <Plant name="fern" x={150} y={450} rotate={-4} scale={1.100} fill="var(--j-3)" />
        </svg>
        <a href="#/accueil" className="brand"><Mark /><span className="wordmark">The Living<br />Library</span></a>
        <button type="button" className="add-wide" onClick={() => openAdd()}><Icon name="plus" size={19} />Ajouter un livre</button>
        <ul>{NAV.map((n) => <li key={n.page}><a href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} />{n.label}</a></li>)}</ul>
        <ul className="nav-more">{MORE.map((n) => <li key={n.page}><a href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} size={19} />{n.label}</a></li>)}</ul>
        {pinned.length > 0 && <div className="nav-lists"><p>Mes listes</p>{pinned.map((l) => <a key={l.id} href={`#/liste/${l.id}`} aria-current={route.page === "liste" && route.id === l.id ? "page" : undefined}>{l.name}</a>)}</div>}
        <div className="twins"><a className="twin" href={CINEMA_URL}><Icon name="film" size={19} />The Living Cinema</a><a className="twin" href={APPS.music}><Icon name="disc" size={19} />The Living Records</a></div>
        <SyncBadge />
      </nav>
      <main className="main" id="contenu">{alerts}<div key={route.page + (route.page === "livre" ? "" : route.id)} className="view">{children}</div></main>
    </div>
  );

  return (
    <div className="phone">
      <div className="topbar">
        <span className="topbar-group glass">
          <SyncBadge compact />
          <IconButton icon="search" label="Rechercher" onClick={() => go("recherche")} />
          <IconButton icon="menu" label="Menu" onClick={() => setMenu(true)} />
        </span>
      </div>
      <main className="main" id="contenu">{alerts}<div key={route.page + (route.page === "livre" ? "" : route.id)} className="view">{children}</div></main>
      <div className="dock">
        <nav className="tabbar glass" aria-label="Navigation principale" style={{ "--i": NAV.findIndex((n) => current(n)) } as React.CSSProperties}>
          {NAV.some((n) => current(n)) && <span className="tabbar-thumb" aria-hidden="true" />}
          {NAV.map((n) => <a key={n.page} href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} /><span>{n.short}</span></a>)}
        </nav>
        <button type="button" className="fab glass" aria-label="Ajouter un livre" onClick={() => openAdd()}><Icon name="plus" size={26} /></button>
      </div>
      {menu && (
        <Sheet title="The Living Library" onClose={() => setMenu(false)}>
          <ul className="menu-list">
            {MORE.map((n) => <li key={n.page}><button type="button" onClick={() => { setMenu(false); go(n.page); }}><Icon name={n.icon} />{n.label}<Icon name="next" size={16} /></button></li>)}
            <li><a className="twin" href={CINEMA_URL}><Icon name="film" />The Living Cinema</a></li>
            <li><a className="twin" href={APPS.music}><Icon name="disc" />The Living Records</a></li>
          </ul>
          <div className="menu-sync"><SyncBadge /></div>
        </Sheet>
      )}
    </div>
  );
}
