import { useState } from "react";
import type { WatchStatus } from "../../../src/domain/screen";
import { Icon } from "../../../src/ui/icons";
import { RatingInput, Sheet } from "../../../src/ui/kit";
import { markSeen, rate, setStatus, updateTitle } from "../data/actions";
import { episodeLabel, peopleLabel, progress } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { DiscChips } from "./DiscShelf";
import { discard } from "./Removing";
import { Classify } from "./TitleView";
import { ViewingForm } from "./ViewingForm";

/** Tout ce qu'on fait d'un titre sans ouvrir sa fiche : vu, aimé, à voir, noté, consigné, rangé. */
export function Quick({ id, onClose }: { id: string; onClose: () => void }) {
  const { byId, toast } = useCinema(), t = byId.get(id);
  const [step, setStep] = useState<"log" | "lists" | null>(null);
  if (!t) return null;
  if (step === "log") return <ViewingForm title={t} onClose={onClose} />;
  if (step === "lists") return <Classify title={t} onClose={onClose} />;
  const film = t.kind === "film", next = film ? null : progress(t).next, seen = film ? t.status === "watched" : t.status === "watching" || t.status === "watched";
  const status = (s: WatchStatus) => { if (t.status !== s) void setStatus(t, s); };
  return (
    <Sheet title={t.title} onClose={onClose}>
      <div className="actions">
        <a className="quick-head" href={`#/titre/${id}`} onClick={onClose}><Poster of={t} /><span><strong>{peopleLabel(t)}</strong><small>Ouvrir la fiche</small></span><Icon name="next" size={17} /></a>
        <div className="quick-marks">
          <button type="button" aria-pressed={seen} onClick={() => { if (!seen) status(film ? "watched" : "watching"); }}><Icon name="eye" size={30} />{film ? "Vu" : seen ? "Suivie" : "Suivre"}</button>
          <button type="button" aria-pressed={t.favorite} data-heart onClick={() => void updateTitle(id, { favorite: !t.favorite })}><Icon name="heart" size={30} filled={t.favorite} />J’aime</button>
          <button type="button" aria-pressed={t.status === "watchlist"} onClick={() => status("watchlist")}><Icon name="bookmark" size={30} filled={t.status === "watchlist"} />À voir</button>
        </div>
        <RatingInput value={t.rating} onChange={(r) => { void rate(t, r); if (film && r !== null && t.status !== "watched") status("watched"); }} size={42} />
        <DiscChips title={t} />
        <ul className="menu-list">
          {next && <li><button type="button" onClick={async () => { await markSeen(t, [[next.s, next.e]], true); toast(`${t.title} : ${episodeLabel(next)} vu`); }}><Icon name="check" />{episodeLabel(next)} est vu<Icon name="next" size={16} /></button></li>}
          <li><button type="button" onClick={() => setStep("log")}><Icon name="journal" />{film ? "Consigner une séance" : "Écrire une critique"}<Icon name="next" size={16} /></button></li>
          <li><button type="button" onClick={() => setStep("lists")}><Icon name="list" />Ajouter à une liste<Icon name="next" size={16} /></button></li>
          <li><button type="button" className="danger" onClick={() => { void discard([t], toast); onClose(); }}><Icon name="trash" />Supprimer de la collection</button></li>
        </ul>
      </div>
    </Sheet>
  );
}
