import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { APPS } from "../../../src/data/apps";
import { plural } from "../../../src/domain/text";
import { Icon, type IconName } from "../../../src/ui/icons";
import { IconButton, Sheet, useDesktop } from "../../../src/ui/kit";
import { Plant } from "../../../src/ui/flora";
import { Mark } from "../../../src/ui/mark";
import { go, useRoute } from "../../../src/ui/router";
import { SyncMark } from "../../../src/views/Shell";
import { useMusic } from "../store";

const NAV: { page: string; icon: IconName; label: string; short: string; also?: string[] }[] = [
  { page: "accueil", icon: "home", label: "Accueil", short: "Accueil" },
  { page: "albums", icon: "note", label: "Albums", short: "Albums", also: ["album", "artiste"] },
  { page: "vinyles", icon: "disc", label: "Vinyles", short: "Vinyles" },
  { page: "journal", icon: "journal", label: "Journal d’écoute", short: "Journal" },
  { page: "classements", icon: "ranking", label: "Classements", short: "Notes" },
];
const MORE: { page: string; icon: IconName; label: string; also?: string[] }[] = [
  { page: "decouvrir", icon: "compass", label: "Découvrir" },
  { page: "listes", icon: "bookmark", label: "Listes", also: ["liste"] },
  { page: "statistiques", icon: "chart", label: "Statistiques" },
  { page: "echanges", icon: "link", label: "Discogs et imports" },
  { page: "reglages", icon: "settings", label: "Réglages" },
];
const TWINS: { href: string; icon: IconName; name: string }[] = [{ href: APPS.library, icon: "books", name: "The Living Library" }, { href: APPS.cinema, icon: "film", name: "The Living Cinema" }];

export function Shell({ children }: { children: ReactNode }) {
  const { openAdd, lists, conflicts, status } = useMusic();
  const route = useRoute(), desktop = useDesktop();
  const [menu, setMenu] = useState(false);
  const current = (n: { page: string; also?: string[] }) => (n.page === route.page || n.also?.includes(route.page) ? "page" : undefined);
  const pinned = lists.filter((l) => l.visibility === "home").slice(0, 6);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName);
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); go("albums?chercher=1"); }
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
          <Plant name="bamboo" x={206} y={452} rotate={-10} scale={1.700} fill="var(--j-1)" /><Plant name="banana" x={36} y={456} rotate={16} scale={1.200} fill="var(--j-2)" /><Plant name="fern" x={140} y={452} rotate={-4} scale={1.050} fill="var(--j-3)" />
        </svg>
        <a href="#/accueil" className="brand"><Mark /><span className="wordmark">The Living<br />Records</span></a>
        <button type="button" className="add-wide" onClick={() => openAdd()}><Icon name="plus" size={19} />Ajouter un album</button>
        <ul>{NAV.map((n) => <li key={n.page}><a href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} />{n.label}</a></li>)}</ul>
        <ul className="nav-more">{MORE.map((n) => <li key={n.page}><a href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} size={19} />{n.label}</a></li>)}</ul>
        {pinned.length > 0 && <div className="nav-lists"><p>Mes listes</p>{pinned.map((l) => <a key={l.id} href={`#/liste/${l.id}`}>{l.name}</a>)}</div>}
        <div className="twins">{TWINS.map((t) => <a key={t.name} className="twin" href={t.href}><Icon name={t.icon} size={19} />{t.name}</a>)}</div>
        <SyncMark status={status} />
      </nav>
      {body}
    </div>
  );
  return (
    <div className="phone">
      <div className="topbar"><span className="topbar-group glass"><SyncMark status={status} compact /><IconButton icon="search" label="Rechercher" onClick={() => go("albums?chercher=1")} /><IconButton icon="menu" label="Menu" onClick={() => setMenu(true)} /></span></div>
      {body}
      <div className="dock">
        <nav className="tabbar glass" aria-label="Navigation principale" style={{ "--i": NAV.findIndex((n) => current(n)) } as CSSProperties}>
          {NAV.some((n) => current(n)) && <span className="tabbar-thumb" aria-hidden="true" />}
          {NAV.map((n) => <a key={n.page} href={`#/${n.page}`} aria-current={current(n)}><Icon name={n.icon} /><span>{n.short}</span></a>)}
        </nav>
        <button type="button" className="fab glass" aria-label="Ajouter un album" onClick={() => openAdd()}><Icon name="plus" size={26} /></button>
      </div>
      {menu && (
        <Sheet title="The Living Records" onClose={() => setMenu(false)}>
          <ul className="menu-list">
            {MORE.map((n) => <li key={n.page}><button type="button" onClick={() => { setMenu(false); go(n.page); }}><Icon name={n.icon} />{n.label}<Icon name="next" size={16} /></button></li>)}
            {TWINS.map((t) => <li key={t.name}><a className="twin" href={t.href}><Icon name={t.icon} />{t.name}</a></li>)}
          </ul>
          <div className="menu-sync"><SyncMark status={status} /></div>
        </Sheet>
      )}
    </div>
  );
}
