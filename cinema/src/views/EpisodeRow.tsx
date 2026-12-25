import type { Title } from "../../../src/domain/screen";
import { IconButton } from "../../../src/ui/kit";
import { markSeen } from "../data/actions";
import { duration, episodeLabel, progress } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { useSeason } from "./EpisodeSheet";

/** Le prochain épisode d'une série : l'affiche mène à la série, le texte à l'épisode, la coche passe au suivant. */
export function EpisodeRow({ title: t }: { title: Title }) {
  const { toast, openEpisode } = useCinema(), p = progress(t), next = p.next;
  const name = useSeason(t, next?.s).find((x) => x.e === next?.e)?.name;
  if (!next) return null;
  const label = episodeLabel(next);
  const check = async () => { await markSeen(t, [[next.s, next.e]], true); toast(`${t.title} : ${label} vu`, { label: "Annuler", run: () => void markSeen(t, [[next.s, next.e]], false) }); };
  return (
    <li className="up-next">
      <a href={`#/titre/${t.id}`} aria-label={`Ouvrir ${t.title}`}><Poster of={t} /></a>
      <button type="button" className="up-next-main" onClick={() => openEpisode(t, next)}><strong>{t.title}</strong><span><b key={label}>{label}</b>{name && ` ${name}`}</span><small>{p.left > 1 ? `encore ${p.left}${t.runtime ? `, ${duration(p.left * t.runtime)}` : ""}` : "le dernier sorti"}</small></button>
      <IconButton icon="check" size={22} className="check-round" label={`Marquer ${label} de ${t.title} comme vu`} onClick={() => void check()} />
      <progress max={p.aired} value={p.seen} aria-label={`Progression de ${t.title}`} />
    </li>
  );
}
