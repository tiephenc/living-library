import { useMemo, useState } from "react";
import type { Title } from "../../../src/domain/screen";
import { normalize, plural } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Sheet, useProgressive } from "../../../src/ui/kit";
import { trashTitles, untrashTitles } from "../data/actions";
import { DISC, peopleLabel } from "../domain/logic";
import { useCinema, type CinemaState } from "../store";
import { Poster } from "../ui/poster";

/** Met des titres à la corbeille, avec de quoi revenir en arrière tout de suite. */
export async function discard(titles: Title[], toast: CinemaState["toast"]) {
  const ids = titles.map((t) => t.id);
  await trashTitles(ids);
  toast(titles.length === 1 ? `« ${titles[0]!.title} » est à la corbeille` : `${titles.length} titres sont à la corbeille`, { label: "Annuler", run: () => void untrashTitles(ids) });
}

/** Choisir plusieurs titres et les supprimer ensemble. */
export function Removing({ titles, onClose }: { titles: Title[]; onClose: () => void }) {
  const { toast } = useCinema();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [q, setQ] = useState("");
  const sorted = useMemo(() => [...titles].sort((a, b) => a.title.localeCompare(b.title, "fr")), [titles]);
  const shown = useMemo(() => sorted.filter((t) => normalize(`${t.title} ${t.originalTitle ?? ""} ${t.people.join(" ")}`).includes(normalize(q))), [sorted, q]);
  const { shown: n, sentinel } = useProgressive(shown.length, 60, q);
  const chosen = titles.filter((t) => picked.has(t.id));
  const toggle = (id: string) => setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  return (
    <Sheet title="Supprimer des titres" onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button kind="danger" icon="trash" disabled={!chosen.length} onClick={async () => { await discard(chosen, toast); onClose(); }}>{chosen.length ? `Supprimer ${plural(chosen.length, "titre")}` : "Supprimer"}</Button></>}>
      <p className="hint">Touchez les titres à retirer. Ils vont à la corbeille, dans les réglages, d’où vous pouvez les remettre ou les effacer pour de bon.</p>
      <label className="search-field"><Icon name="search" size={19} /><input type="search" placeholder="Titre ou cinéaste" aria-label="Chercher un titre à supprimer" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="picker remove-picker">{shown.slice(0, n).map((t) => <li key={t.id}><button type="button" aria-pressed={picked.has(t.id)} onClick={() => toggle(t.id)}><Poster of={t} /><span><strong>{t.title}</strong><small>{[peopleLabel(t), t.disc && DISC[t.disc]].filter(Boolean).join(" · ")}</small></span>{picked.has(t.id) && <Icon name="trash" size={19} />}</button></li>)}</ul>{sentinel}
    </Sheet>
  );
}
