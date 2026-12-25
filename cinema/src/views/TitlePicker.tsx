import { useMemo, useState } from "react";
import type { Kind, Title } from "../../../src/domain/screen";
import { normalize } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Sheet } from "../../../src/ui/kit";
import { peopleLabel } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";

export function TitlePicker({ title = "Qu’avez-vous vu ?", kind, onPick, onClose }: { title?: string; kind?: Kind; onPick: (t: Title) => void; onClose: () => void }) {
  const { titles, openAdd } = useCinema();
  const [q, setQ] = useState("");
  const shown = useMemo(() => titles.filter((t) => (!kind || t.kind === kind) && normalize(`${t.title} ${t.originalTitle ?? ""} ${t.people.join(" ")}`).includes(normalize(q))).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60), [titles, q, kind]);
  return (
    <Sheet title={title} onClose={onClose}>
      <label className="search-field"><Icon name="search" size={19} /><input type="search" autoFocus placeholder="Titre ou cinéaste" aria-label="Chercher un titre" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="picker">{shown.map((t) => <li key={t.id}><button type="button" onClick={() => onPick(t)}><Poster of={t} /><span><strong>{t.title}</strong><small>{peopleLabel(t)}</small></span></button></li>)}</ul>
      <Button icon="plus" onClick={() => { onClose(); openAdd({ text: q }); }}>Un titre qui n’est pas encore là</Button>
    </Sheet>
  );
}
