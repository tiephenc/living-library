import { useMemo, useState } from "react";
import type { Album } from "../../../src/domain/music";
import { formatRating, plural } from "../../../src/domain/text";
import { Chip, Empty, PageHead, Stars, useProgressive } from "../../../src/ui/kit";
import { artistLabel, byline, computeStats, decadeOf, markMap, trackAverage, trackKeys } from "../domain/logic";
import { useMusic } from "../store";
import { Sleeve } from "../ui/sleeve";

const TABS = [["albums", "Meilleurs albums"], ["year", "L’année"], ["tracks", "Titres"], ["loved", "Coups de cœur"], ["artist", "Par artiste"], ["genre", "Par genre"], ["decade", "Par décennie"]] as const;
type Tab = (typeof TABS)[number][0];
export const bestFirst = (xs: Album[]) => [...xs].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || Number(b.favorite) - Number(a.favorite) || (trackAverage(b)?.mean ?? 0) - (trackAverage(a)?.mean ?? 0) || a.title.localeCompare(b.title, "fr"));
export const Ranked = ({ albums, podium }: { albums: Album[]; podium?: boolean }) => (
  <ol className={`ranked ${podium ? "ranked-podium" : ""}`}>{albums.map((a, i) => <li key={a.id}><a href={`#/album/${a.id}`}><span className="rank-n">{i + 1}</span><Sleeve of={a} /><span className="rank-main"><strong>{a.title}</strong><small>{byline(a)}</small></span><Stars value={a.rating} /></a></li>)}</ol>
);

export default function Rankings() {
  const c = useMusic(), { albums } = c, year = new Date().getFullYear();
  const [tab, setTab] = useState<Tab>("albums");
  const groups = useMemo((): { name: string; note?: string; albums: Album[] }[] => {
    const rated = albums.filter((a) => a.rating !== null);
    const by = (keys: (a: Album) => string[]) => {
      const m = new Map<string, Album[]>();
      for (const a of rated) for (const k of keys(a)) m.set(k, [...(m.get(k) ?? []), a]);
      return [...m].map(([name, xs]) => { const mean = xs.reduce((n, a) => n + a.rating!, 0) / xs.length; return { name, albums: bestFirst(xs), mean, note: `${plural(xs.length, "album")}, ${formatRating(mean)} de moyenne` }; }).sort((a, b) => b.mean - a.mean || b.albums.length - a.albums.length);
    };
    switch (tab) {
      case "albums": return [{ name: "", albums: bestFirst(rated) }];
      case "year": return [{ name: "", albums: computeStats(c, year).best }];
      case "loved": return [{ name: "", albums: bestFirst(albums.filter((a) => a.favorite)) }];
      case "artist": return by((a) => a.artists);
      case "genre": return by((a) => a.genres);
      case "decade": return by((a) => (a.year ? [`Années ${decadeOf(a.year)}`] : []));
      case "tracks": return [{ name: "", albums: [] }];
    }
  }, [tab, albums, c.listens, year]);
  const tracks = useMemo(() => (tab !== "tracks" ? [] : albums.flatMap((a) => { const m = markMap(a.marks); return trackKeys(a.tracks).flatMap((k, i) => { const loved = a.loved.includes(k), mark = m.get(k) ?? null; return mark !== null || loved ? [{ key: a.id + k, a, title: a.tracks[i]!.title, mark, loved }] : []; }); })
    .sort((x, y) => (y.mark ?? 0) - (x.mark ?? 0) || Number(y.loved) - Number(x.loved) || (y.a.rating ?? 0) - (x.a.rating ?? 0))), [tab, albums]);
  const grouped = tab === "artist" || tab === "genre" || tab === "decade", total = tab === "tracks" ? tracks.length : grouped ? groups.length : groups[0]!.albums.length;
  const { shown, sentinel } = useProgressive(total, grouped ? 20 : 50, tab);
  return (
    <>
      <PageHead title="Classements" />
      <div className="chips chips-scroll">{TABS.map(([k, l]) => <Chip key={k} on={k === tab} onClick={() => setTab(k)}>{k === "year" ? `Écoutés en ${year}` : l}</Chip>)}</div>
      {!total && <Empty plant="palm" title="Rien à classer ici pour l’instant"><p>{tab === "tracks" ? "Notez des titres depuis la fiche d’un album." : "Notez vos albums pour les voir apparaître."}</p></Empty>}
      {tab === "tracks" ? <ol key={tab} className="ranked">{tracks.slice(0, shown).map((t, i) => <li key={t.key}><a href={`#/album/${t.a.id}`}><span className="rank-n">{i + 1}</span><Sleeve of={t.a} /><span className="rank-main"><strong>{t.title}</strong><small>{artistLabel(t.a)}, {t.a.title}</small></span><Stars value={t.mark} /></a></li>)}</ol>
        : grouped ? <div className="rank-groups">{groups.slice(0, shown).map((g) => <section key={g.name}><header><h2>{tab === "artist" ? <a href={`#/artiste/${encodeURIComponent(g.name)}`}>{g.name}</a> : g.name}</h2><span className="aside">{g.note}</span></header><Ranked albums={g.albums.slice(0, 5)} /></section>)}</div>
        : <Ranked key={tab} albums={groups[0]!.albums.slice(0, shown)} podium />}
      {sentinel}
    </>
  );
}
