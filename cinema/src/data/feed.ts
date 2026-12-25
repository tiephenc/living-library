/** Journal Letterboxd public, relevé par GitHub Actions (`.github/workflows/letterboxd.yml`) : le navigateur ne peut pas lire le flux RSS lui-même. */
import { apply, plan, readFeed, type Feed } from "./exchange";

const URL_FEED: string | null = import.meta.env.VITE_LETTERBOXD_FEED || null;
export const feedAvailable = !!URL_FEED;
export async function loadFeed(): Promise<Feed | null> {
  if (!URL_FEED) return null;
  const r = await fetch(URL_FEED, { cache: "no-cache", signal: AbortSignal.timeout(12_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const f = (await r.json()) as Feed;
  return typeof f?.user === "string" && Array.isArray(f.entries) ? f : null;
}
export const sameUser = (a: string | null, b: string) => a?.trim().toLowerCase() === b.toLowerCase();

let running: Promise<number> | null = null;
/** Ajoute ce que le journal contient de nouveau. Renvoie le nombre de visionnages ajoutés. */
export function syncFeed(user: string): Promise<number> {
  return (running ??= (async () => {
    const f = await loadFeed();
    if (!f || !sameUser(user, f.user)) return 0;
    const p = await plan(readFeed(f), true);
    await apply(p, "letterboxd");
    return p.viewings.length;
  })().finally(() => { running = null; }));
}
