import { useMemo, useState } from "react";
import type { Title } from "../../../src/domain/screen";
import { formatRating, plural } from "../../../src/domain/text";
import { Chip, Empty, PageHead, Stars, useProgressive } from "../../../src/ui/kit";
import { computeStats, duration, peopleLabel, sortTitles } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";

const TABS = [["films", "Meilleurs films"], ["series", "Meilleures séries"], ["year", "L’année"], ["loved", "Coups de cœur"], ["people", "Par cinéaste"], ["genre", "Par genre"], ["decade", "Par décennie"], ["long", "Les plus longs"]] as const;
type Tab = (typeof TABS)[number][0];
export const Ranked = ({ titles, podium, side }: { titles: Title[]; podium?: boolean; side?: (t: Title) => React.ReactNode }) => (
  <ol className={`ranked ${podium ? "ranked-podium" : ""}`}>{titles.map((t, i) => <li key={t.id}><a href={`#/titre/${t.id}`}><span className="rank-n">{i + 1}</span><Poster of={t} /><span className="rank-main"><strong>{t.title}</strong><small>{peopleLabel(t)}</small></span>{side ? side(t) : <Stars value={t.rating} />}</a></li>)}</ol>
);

export default function Rankings() {
  const c = useCinema(), { titles } = c;
  const [tab, setTab] = useState<Tab>("films");
  const year = new Date().getFullYear();
  const groups = useMemo((): { name: string; note?: string; titles: Title[] }[] => {
    const best = (xs: Title[]) => sortTitles(xs, "rating", "desc"), rated = titles.filter((t) => t.rating !== null);
    const by = (keys: (t: Title) => string[]) => {
      const m = new Map<string, Title[]>();
      for (const t of rated) for (const k of keys(t)) m.set(k, [...(m.get(k) ?? []), t]);
      return [...m].map(([name, ts]) => { const mean = ts.reduce((n, t) => n + t.rating!, 0) / ts.length; return { name, titles: best(ts), mean, note: `${plural(ts.length, "titre")}, ${formatRating(mean)} de moyenne` }; }).sort((a, b) => b.mean - a.mean || b.titles.length - a.titles.length);
    };
    switch (tab) {
      case "films": return [{ name: "", titles: best(rated.filter((t) => t.kind === "film")) }];
      case "series": return [{ name: "", titles: best(rated.filter((t) => t.kind === "series")) }];
      case "year": return [{ name: "", titles: computeStats(c, year).best }];
      case "loved": return [{ name: "", titles: best(titles.filter((t) => t.favorite)) }];
      case "people": return by((t) => t.people);
      case "genre": return by((t) => t.genres);
      case "decade": return by((t) => (t.year ? [`Années ${Math.floor(t.year / 10) * 10}`] : []));
      case "long": return [{ name: "", titles: sortTitles(titles.filter((t) => t.kind === "film" && t.runtime), "runtime", "desc") }];
    }
  }, [tab, titles, c.viewings, year]);
  const grouped = tab === "people" || tab === "genre" || tab === "decade", total = grouped ? groups.length : groups[0]!.titles.length;
  const { shown, sentinel } = useProgressive(total, grouped ? 20 : 50, tab);
  return (
    <>
      <PageHead title="Classements" />
      <div className="chips chips-scroll">{TABS.map(([k, l]) => <Chip key={k} on={k === tab} onClick={() => setTab(k)}>{k === "year" ? `Vus en ${year}` : l}</Chip>)}</div>
      {!total && <Empty plant="palm" title="Rien à classer ici pour l’instant"><p>Notez vos films et vos séries pour les voir apparaître.</p></Empty>}
      {grouped ? <div className="rank-groups">{groups.slice(0, shown).map((g) => <section key={g.name}><header><h2>{tab === "people" ? <a href={`#/personne/${encodeURIComponent(g.name)}`}>{g.name}</a> : g.name}</h2><span className="aside">{g.note}</span></header><Ranked titles={g.titles.slice(0, 5)} /></section>)}</div>
        : <Ranked key={tab} titles={groups[0]!.titles.slice(0, shown)} podium={tab !== "long"} side={tab === "long" ? (t) => <span className="rank-value">{duration(t.runtime)}</span> : undefined} />}
      {sentinel}
    </>
  );
}
