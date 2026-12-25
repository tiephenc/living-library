import { useMemo, useState } from "react";
import { normalize } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Empty, PageHead, Segmented } from "../../../src/ui/kit";
import { useCinema } from "../store";
import { NoteEditor, Passage } from "./TitleView";

export default function Notebook() {
  const { notes, byId } = useCinema();
  const [kind, setKind] = useState<"all" | "quote" | "note">("all");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const shown = useMemo(() => notes.filter((n) => (kind === "all" || n.kind === kind) && normalize(`${n.text} ${n.tags.join(" ")} ${byId.get(n.titleId)?.title}`).includes(normalize(q))).sort((a, b) => b.createdAt - a.createdAt), [notes, kind, q, byId]);
  const note = notes.find((n) => n.id === edit);
  return (
    <>
      <PageHead title="Carnet" note="Répliques et notes" />
      <div className="toolbar"><label className="search-field"><Icon name="search" size={19} /><input type="search" placeholder="Une phrase, un titre, un tag" aria-label="Chercher dans le carnet" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: "all", label: "Tout" }, { value: "quote", label: "Répliques" }, { value: "note", label: "Notes" }]} /></div>
      {shown.length ? <div className="passages passages-wall">{shown.map((n) => <Passage key={n.id} note={n} title={byId.get(n.titleId)} onEdit={() => setEdit(n.id)} />)}</div> : <Empty plant="fig" title={notes.length ? "Rien ne correspond" : "Le carnet est vide"}><p>Notez une réplique ou une idée depuis la fiche d’un titre.</p></Empty>}
      {note && <NoteEditor note={note} onClose={() => setEdit(null)} />}
    </>
  );
}
