import { useState } from "react";
import type { WatchStatus } from "../../../src/domain/screen";
import { Icon } from "../../../src/ui/icons";
import { Button, IconButton, Sheet } from "../../../src/ui/kit";
import { go } from "../../../src/ui/router";
import type { Found } from "../data/catalog";
import { KIND, peopleLabel } from "../domain/logic";
import { useCinema } from "../store";
import { Poster, Tile } from "../ui/poster";
import { addFound, sameTitle } from "./AddTitle";

const look = (f: Found) => ({ title: f.title, poster: f.poster ?? null, year: f.year ?? null, kind: f.kind, color: "#3b2a33" });
function useAdd() {
  const { prefs, toast } = useCinema();
  return async (f: Found, status: WatchStatus) => {
    const id = await addFound(f, status, prefs.tmdbKey);
    toast(`« ${f.title} » rejoint ${status === "watchlist" ? "la watchlist" : "la collection"}`, { label: "Ouvrir", run: () => go(`titre/${id}`) });
    return id;
  };
}

/** Titre d'un catalogue : la vignette habituelle s'il est dans la collection, sinon un aperçu et un ajout en un geste. */
export function FoundTile({ found: f, note }: { found: Found; note?: string | null }) {
  const { titles, preview } = useCinema(), add = useAdd(), have = sameTitle(titles, f);
  const [busy, setBusy] = useState(false);
  if (have) return <Tile title={have} />;
  return (
    <div className="tile tile-found">
      <button type="button" className="tile-link" onClick={() => preview(f)} aria-label={`Aperçu de ${f.title}`}><span className="tile-cover"><Poster of={look(f)} /></span><span className="tile-title">{f.title}</span><span className="tile-author">{note || f.year || "À venir"}</span><span className="tile-meta" /></button>
      <IconButton icon="bookmark" size={18} className="tile-more" disabled={busy} label={`Ajouter ${f.title} à la watchlist`} onClick={() => { setBusy(true); void add(f, "watchlist").finally(() => setBusy(false)); }} />
    </div>
  );
}

export function FoundSheet({ found: f, onClose }: { found: Found; onClose: () => void }) {
  const add = useAdd(), { quick } = useCinema();
  const choose = async (s: WatchStatus) => { onClose(); const id = await add(f, s); if (s === "watched" && f.kind === "film") quick(id); };
  return (
    <Sheet title={KIND[f.kind]} onClose={onClose} footer={<><Button icon="eye" onClick={() => void choose("watched")}>{f.kind === "film" ? "Déjà vu" : "Déjà vue"}</Button><Button kind="primary" icon="bookmark" onClick={() => void choose("watchlist")}>À voir</Button></>}>
      <div className="pick"><Poster of={look(f)} big /><div><h3>{f.title}</h3><p>{[f.originalTitle, peopleLabel({ people: f.people ?? [], year: f.year ?? null })].filter(Boolean).join(", ")}</p>{f.overview && <p className="hint">{f.overview}</p>}</div></div>
      {f.tmdbId && <a className="inline-btn" href={`https://www.themoviedb.org/${f.kind === "film" ? "movie" : "tv"}/${f.tmdbId}`} target="_blank" rel="noreferrer">Voir sur TMDB <Icon name="next" size={14} /></a>}
    </Sheet>
  );
}
