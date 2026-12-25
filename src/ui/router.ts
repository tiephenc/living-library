import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

/** Routes en « # » : compatibles GitHub Pages, sans configuration serveur. */
export interface Route { page: string; id: string; params: URLSearchParams; path: string }
const parse = (): Route => {
  const path = location.hash.replace(/^#\/?/, "") || "accueil";
  const [main, query] = path.split("?");
  const [page = "accueil", id = ""] = main!.split("/");
  return { page, id: decodeURIComponent(id), params: new URLSearchParams(query), path };
};

let route = parse();
const listeners = new Set<() => void>();
const scrolls = new Map<string, number>();
const emit = () => { route = parse(); for (const l of listeners) l(); };
export const reducedMotion = () => document.documentElement.dataset.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Le retour arrière du navigateur retrouve la position de lecture. */
addEventListener("hashchange", () => {
  if (parse().path === route.path) return;
  scrolls.set(route.path, scrollY);
  emit();
  requestAnimationFrame(() => scrollTo(0, scrolls.get(route.path) ?? 0));
});

export function go(path: string, options: { replace?: boolean; animate?: boolean } = {}) {
  const target = `#/${path}`;
  if (location.hash === target) return;
  scrolls.set(route.path, scrollY);
  const samePage = path.split(/[/?]/)[0] === route.page;
  const run = () => {
    if (options.replace) history.replaceState(null, "", target); else history.pushState(null, "", target);
    flushSync(emit);
    if (!options.replace) scrollTo(0, 0);
  };
  if (options.animate !== false && !options.replace && !samePage && !reducedMotion() && document.startViewTransition) {
    const t = document.startViewTransition(run);
    t.ready.catch(() => {});
    t.finished.catch(() => {});
  } else run();
}
export const back = (fallback: string) => (history.length > 1 ? history.back() : go(fallback));

/** Tous les liens internes passent par `go` ; la couverture touchée devient l'élément partagé de la transition. */
document.addEventListener("click", (e) => {
  const a = (e.target as Element).closest?.("a[href^='#/']");
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const cover = a.querySelector<HTMLElement>("[data-cover]");
  if (cover && /^#\/(livre|titre|album)\//.test(a.getAttribute("href")!)) cover.style.viewTransitionName = "couverture";
  go(a.getAttribute("href")!.slice(2));
  setTimeout(() => { if (cover) cover.style.viewTransitionName = ""; }, 600);
});

export const useRoute = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => route);
export const bookLink = (id: string) => `#/livre/${id}`;
