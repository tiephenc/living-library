import { useMemo, useState } from "react";
import type { Album, Listen } from "../../../src/domain/music";
import { normalize, plural } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Empty, PageHead, Segmented, Sheet, Stars, useProgressive } from "../../../src/ui/kit";
import { artistLabel, byline, MEDIUM } from "../domain/logic";
import { useMusic } from "../store";
import { Sleeve } from "../ui/sleeve";
import { ListenCard } from "./AlbumView";
import { ListenForm } from "./ListenForm";

const month = (d: string) => new Date(`${d.slice(0, 7)}-15T12:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

export default function Journal() {
  const { albums, listens, byId } = useMusic();
  const [tab, setTab] = useState<"journal" | "critiques">("journal");
  const [year, setYear] = useState("");
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState<{ album: Album; listen?: Listen } | null>(null);
  const all = useMemo(() => [...listens].sort((a, b) => (b.date ?? "0").localeCompare(a.date ?? "0") || b.createdAt - a.createdAt), [listens]);
  const years = [...new Set(all.flatMap((l) => (l.date ? [l.date.slice(0, 4)] : [])))], visible = all.filter((l) => !year || l.date?.startsWith(year)), reviews = all.filter((l) => l.review);
  const { shown, sentinel } = useProgressive(visible.length, 60, year);
  const groups = new Map<string, Listen[]>();
  for (const l of visible.slice(0, shown)) { const k = l.date ? month(l.date) : "Sans date"; groups.set(k, [...(groups.get(k) ?? []), l]); }
  return (
    <>
      <PageHead title="Journal d’écoute" note={plural(listens.length, "écoute")}><Button kind="primary" icon="plus" disabled={!albums.length} onClick={() => setPicking(true)}>Consigner</Button></PageHead>
      <div className="toolbar-row"><Segmented label="Vue" value={tab} onChange={setTab} options={[{ value: "journal", label: "Écoutes" }, { value: "critiques", label: "Critiques" }]} />
        {tab === "journal" && years.length > 1 && <select className="input input-auto" aria-label="Année" value={year} onChange={(e) => setYear(e.target.value)}><option value="">Toutes</option>{years.map((y) => <option key={y}>{y}</option>)}</select>}</div>
      {tab === "journal" ? (!all.length ? <Empty plant="fern" title="Pas encore d’écoute"><p>Un disque posé sur la platine, un album découvert en marchant : tout prend place ici.</p></Empty> : (
        <div className="diary">{[...groups].map(([name, list]) => (
          <section key={name}><h2>{name}</h2><ol>{list.map((l) => { const a = byId.get(l.albumId)!; return (
            <li key={l.id}><span className="diary-day">{l.date ? Number(l.date.slice(8)) : "·"}</span><a href={`#/album/${a.id}`} tabIndex={-1} aria-hidden="true"><Sleeve of={a} /></a>
              <button type="button" onClick={() => setForm({ album: a, listen: l })}><strong>{a.title}</strong><span>{artistLabel(a)}</span><small>{l.on && <><Icon name={l.on === "vinyl" ? "disc" : "note"} size={13} /> {MEDIUM[l.on]}</>}{l.place && `, ${l.place}`}</small>{l.review && <em>{l.review}</em>}</button>
              <Stars value={l.rating} /></li>
          ); })}</ol></section>
        ))}{sentinel}</div>
      )) : reviews.length ? <div className="reviews">{reviews.map((l) => <ListenCard key={l.id} listen={l} album={byId.get(l.albumId)} onEdit={() => setForm({ album: byId.get(l.albumId)!, listen: l })} />)}</div> : <Empty plant="fig" title="Pas encore de critique"><p>Écrivez-les en consignant une écoute.</p></Empty>}
      {picking && <AlbumPicker title="Qu’avez-vous écouté ?" onClose={() => setPicking(false)} onPick={(a) => { setPicking(false); setForm({ album: a }); }} />}
      {form && <ListenForm key={form.listen?.id ?? form.album.id} {...form} onClose={() => setForm(null)} />}
    </>
  );
}

function AlbumPicker({ title, onPick, onClose }: { title: string; onPick: (a: Album) => void; onClose: () => void }) {
  const { albums, openAdd } = useMusic();
  const [q, setQ] = useState("");
  const shown = useMemo(() => albums.filter((a) => normalize(`${a.title} ${a.artists.join(" ")}`).includes(normalize(q))).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60), [albums, q]);
  return (
    <Sheet title={title} onClose={onClose}>
      <label className="search-field"><Icon name="search" size={19} /><input type="search" autoFocus placeholder="Album ou artiste" aria-label="Chercher un album" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="picker">{shown.map((a) => <li key={a.id}><button type="button" onClick={() => onPick(a)}><Sleeve of={a} /><span><strong>{a.title}</strong><small>{byline(a)}</small></span></button></li>)}</ul>
      <Button icon="plus" onClick={() => { onClose(); openAdd({ text: q, start: "listened" }); }}>Un album qui n’est pas encore là</Button>
    </Sheet>
  );
}
