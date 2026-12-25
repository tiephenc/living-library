import { useMemo } from "react";
import type { Source } from "../../../src/data/discover";
import { likedTitles } from "../../../src/data/discover";
import type { Medium, Pick } from "../../../src/domain/taste";
import { IdeasRow, useDiscovery, type Gestures } from "../../../src/ui/discover";
import { go } from "../../../src/ui/router";
import { local } from "../../../src/data/db";
import { rate } from "../data/actions";
import { tmdbKey, type Found } from "../data/catalog";
import { discoverTitles, ownedTitles } from "../data/discover";
import { lastWatched } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { addFound } from "./AddTitle";

const MEDIA: Medium[] = ["film", "series"], OTHERS: Source[] = ["books", "music"];
export function useTitleIdeas() {
  const { uid, titles, viewings, prefs, toast } = useCinema();
  const likes = useMemo(() => likedTitles(titles, lastWatched(viewings)), [titles, viewings]), have = useMemo(() => ownedTitles(titles), [titles]);
  const d = useDiscovery<Found>({ uid, media: MEDIA, likes, others: OTHERS, extra: tmdbKey(prefs.tmdbKey) ? "tmdb" : "", have, load: (o) => discoverTitles({ ...o, own: prefs.tmdbKey }) });
  const open = (id: string) => ({ label: "Ouvrir", run: () => go(`titre/${id}`) });
  const g: Gestures<Found> = {
    toast, wish: "À voir", done: "Déjà vu ? Notez‑le",
    cover: (c: Pick<Found>) => <Poster of={{ title: c.title, poster: c.image, color: "#3b2a33", year: c.year, kind: c.item.kind }} />,
    detail: (c) => (c.item.overview ? <p className="preview-text">{c.item.overview}</p> : null),
    onWish: async (c) => { const id = await addFound(c.item, "watchlist", prefs.tmdbKey); toast(`« ${c.title} » rejoint la watchlist`, open(id)); },
    onDone: async (c, rating) => {
      const id = await addFound(c.item, "watched", prefs.tmdbKey), t = await local().entity("screenTitles").get(id);
      if (t) await rate(t, rating);
      toast(`« ${c.title} » rejoint la collection`, open(id));
    },
  };
  return { d, g, keyed: !!tmdbKey(prefs.tmdbKey) };
}
export function TitleIdeas() { const { d, g } = useTitleIdeas(); return <IdeasRow d={d} g={g} />; }
