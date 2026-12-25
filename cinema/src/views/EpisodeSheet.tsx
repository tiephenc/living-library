import { useEffect, useState } from "react";
import type { Title, Viewing } from "../../../src/domain/screen";
import { formatDate } from "../../../src/domain/text";
import { Button, IconButton, RatingInput, Sheet } from "../../../src/ui/kit";
import { markSeen, rateEpisode } from "../data/actions";
import { season, type EpisodeInfo } from "../data/catalog";
import { airedEpisodes, duration, episodeLabel, seenMap, type Episode } from "../domain/logic";
import { useCinema } from "../store";
import { ViewingCard } from "./TitleView";
import { ViewingForm } from "./ViewingForm";

/** Noms, dates et résumés d'une saison, lus au catalogue ou dans la copie de l'appareil. */
export function useSeason(t: Title, n: number | undefined): EpisodeInfo[] {
  const { prefs } = useCinema();
  const [info, setInfo] = useState<{ key: string; list: EpisodeInfo[] } | null>(null), key = `${t.id}:${n}`;
  useEffect(() => { if (!n) return; let alive = true; void season(t, n, prefs.tmdbKey).then((list) => alive && setInfo({ key, list })); return () => { alive = false; }; }, [key, t.tmdbId, t.tvmazeId, prefs.tmdbKey]);
  return info?.key === key ? info.list : [];
}

export function EpisodeSheet({ title, at, onClose }: { title: Title; at: Episode; onClose: () => void }) {
  const { byId, viewings } = useCinema(), t = byId.get(title.id) ?? title;
  const [now, setNow] = useState(at);
  const [form, setForm] = useState<Viewing | "new" | null>(null);
  const info = useSeason(t, now.s).find((x) => x.e === now.e), k = `${now.s}:${now.e}`, seen = seenMap(t.seen), on = seen.has(k), out = airedEpisodes(t).some((x) => x.s === now.s && x.e === now.e);
  const all = [...t.seasons].filter((s) => s.n > 0).sort((a, b) => a.n - b.n).flatMap(({ n, count }) => Array.from({ length: count }, (_, i) => ({ s: n, e: i + 1 }))), i = all.findIndex((x) => x.s === now.s && x.e === now.e);
  const mine = viewings.filter((v) => v.titleId === t.id && v.season === now.s && v.episode === now.e).sort((a, b) => b.createdAt - a.createdAt), own = mine[0];
  if (form) return <ViewingForm title={t} episode={now} viewing={form === "new" ? own : form} onClose={() => setForm(null)} />;
  return (
    <Sheet title={t.title} onClose={onClose} footer={<><Button icon="edit" onClick={() => setForm("new")}>{own?.review ? "Modifier la critique" : "Écrire"}</Button><Button kind={on ? "plain" : "primary"} icon="check" aria-pressed={on} disabled={!out && !on} onClick={() => void markSeen(t, [[now.s, now.e]], !on)}>{on ? "Vu" : "Marquer comme vu"}</Button></>}>
      <div className="episode-sheet" key={k}>
        <div className="episode-still">{info?.still ? <img src={info.still} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} /> : t.backdrop && <img src={t.backdrop} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}
          <IconButton icon="back" label="Épisode précédent" className="glass" disabled={i <= 0} onClick={() => setNow(all[i - 1]!)} /><IconButton icon="next" label="Épisode suivant" className="glass" disabled={i < 0 || i >= all.length - 1} onClick={() => setNow(all[i + 1]!)} /></div>
        <p className="aside">{episodeLabel(now)}</p>
        <h3>{info?.name || `Épisode ${now.e}`}</h3>
        <p className="facts">{[info?.date && formatDate(info.date, "long"), duration(info?.runtime ?? t.runtime), on && (seen.get(k) ? `vu le ${formatDate(seen.get(k)!)}` : "vu")].filter(Boolean).join(", ")}</p>
        {(out || on) && <RatingInput label={`Ma note pour ${episodeLabel(now)}`} value={own?.rating ?? null} onChange={(r) => void rateEpisode(t, now.s, now.e, r)} />}
        {info?.overview ? <p className="description">{info.overview}</p> : <p className="hint">Pas de résumé dans le catalogue.</p>}
        {mine.filter((v) => v.review).map((v) => <ViewingCard key={v.id} viewing={v} onEdit={() => setForm(v)} />)}
      </div>
    </Sheet>
  );
}
