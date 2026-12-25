import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { APPS } from "../../../src/data/apps";
import { plural } from "../../../src/domain/text";
import { Icon, type IconName } from "../../../src/ui/icons";
import { IconButton, Sheet, useDesktop } from "../../../src/ui/kit";
import { Plant } from "../../../src/ui/flora";
import { go, useRoute } from "../../../src/ui/router";
import { SyncMark } from "../../../src/views/Shell";
import { LIBRARY_URL } from "../data/library";
import { useCinema } from "../store";
import { Mark } from "../../../src/ui/mark";

const NAV: { page: string; icon: IconName; label: string; short: string; also?: string[] }[] = [
  { page: "accueil", icon: "home", label: "Accueil", short: "Accueil" },
  { page: "collection", icon: "film", label: "Films et séries", short: "Collection", also: ["titre", "personne"] },
  { page: "watchlists", icon: "bookmark", label: "Watchlists", short: "À voir", also: ["liste"] },
  { page: "series", icon: "calendar", label: "Mes séries", short: "Séries" },
  { page: "journal", icon: "journal", label: "Journal", short: "Journal" },
];
const MORE: { page: string; icon: IconName; label: string }[] = [
  { page: "decouvrir", icon: "compass", label: "Découvrir" },
  { page: "profil", icon: "user", label: "Profil" },
  { page: "classements", icon: "ranking", label: "Classements" },
  { page: "carnet", icon: "notebook", label: "Carnet" },
  { page: "statistiques", icon: "chart", label: "Statistiques" },
  { page: "echanges", icon: "link", label: "Letterboxd et Bingers" },
  { page: "reglages", icon: "settings", label: "Réglages" },
];

export function Shell({ children }: { children: ReactNode }) {
  const { openAdd, lists, conflicts, status } = useCinema();
  const route = useRoute(), desktop = useDesktop();
  const [menu, setMenu] = useState(false);
  const current = (n: { page: string; also?: string[] }) => (n.page === route.page || n.also?.includes(route.page) ? "page" : undefined);
  const pinned = lists.filter((l) => l.visibility === "home").slice(0, 6);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); go("collection?chercher=1"); }
      if (e.key === "n" && !typing && !e.metaKey && !e.ctrlKey && !document.querySelector("dialog[open]")) { e.preventDefault(); openAdd(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [openAdd]);

  const body = (
    <main className="main" id="contenu">
      {conflicts.length > 0 && route.page !== "reglages" && <a className="banner" href="#/reglages?section=conflits"><Icon name="alert" size={18} />{plural(conflicts.length, "modification")} {conflicts.length > 1 ? "existent" : "existe"} en deux versions. Choisir</a>}
      {status.state === "error" && status.message && <p className="banner banner-error" role="alert"><Icon name="alert" size={18} />{status.message}</p>}
      <div key={route.page + route.id} className="view">{children}</div>
    </main>
  );
  if (desktop) return (
    <div className="desk">
      <nav className="sidebar" aria-label="Navigation principale">
        <svg className="sidebar-plant" viewBox="0 0 248 420" aria-hidden="true" preserveAspectRatio="xMidYMax slice">
          <Plant name="palm" x={196} y={450} rotate={-14} scale={1.600} fill="var(--j-1)" /><Plant name="fern" x={52} y={450} rotate={14} scale={1.300} fill="var(--j-2)" /><Plant name="monstera" x={150} y={452} rotate={-6} scale={0.800} fill="var(--j-3)" />
        </svg>
        <a href="#/accueil" className="brand"><Mark /><span className="wordmark">The Living<br />Cinema</span></a>
        <button type="button" className="add-wide" onClick={() => openAdd()}><Icon name="plus" size={19} />Ajouter un titre</button>
        <ul>{NAV.map((n) => <li key={n.page}><a href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} />{n.label}</a></li>)}</ul>
        <ul className="nav-more">{MORE.map((n) => <li key={n.page}><a href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} size={19} />{n.label}</a></li>)}</ul>
        {pinned.length > 0 && <div className="nav-lists"><p>Mes listes</p>{pinned.map((l) => <a key={l.id} href={`#/liste/${l.id}`}>{l.name}</a>)}</div>}
        <div className="twins"><a className="twin" href={LIBRARY_URL}><Icon name="books" size={19} />The Living Library</a><a className="twin" href={APPS.music}><Icon name="disc" size={19} />The Living Records</a></div>
        <SyncMark status={status} />
      </nav>
      {body}
    </div>
  );
  return (
    <div className="phone">
      <div className="topbar"><span className="topbar-group glass"><SyncMark status={status} compact /><IconButton icon="search" label="Rechercher" onClick={() => go("collection?chercher=1")} /><IconButton icon="menu" label="Menu" onClick={() => setMenu(true)} /></span></div>
      {body}
      <div className="dock">
        <nav className="tabbar glass" aria-label="Navigation principale" style={{ "--i": NAV.findIndex((n) => current(n)) } as CSSProperties}>
          {NAV.some((n) => current(n)) && <span className="tabbar-thumb" aria-hidden="true" />}
          {NAV.map((n) => <a key={n.page} href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} /><span>{n.short}</span></a>)}
        </nav>
        <button type="button" className="fab glass" aria-label="Ajouter un titre" onClick={() => openAdd()}><Icon name="plus" size={26} /></button>
      </div>
      {menu && (
        <Sheet title="The Living Cinema" onClose={() => setMenu(false)}>
          <ul className="menu-list">
            {MORE.map((n) => <li key={n.page}><button type="button" onClick={() => { setMenu(false); go(n.page); }}><Icon name={n.icon} />{n.label}<Icon name="next" size={16} /></button></li>)}
            <li><a className="twin" href={LIBRARY_URL}><Icon name="books" />The Living Library</a></li>
            <li><a className="twin" href={APPS.music}><Icon name="disc" />The Living Records</a></li>
          </ul>
          <div className="menu-sync"><SyncMark status={status} /></div>
        </Sheet>
      )}
    </div>
  );
}
