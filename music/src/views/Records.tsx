import { Fragment, useMemo, useState } from "react";
import type { Pressing, RecordFormat, ShelfGroup } from "../../../src/domain/music";
import { isLight } from "../../../src/domain/dimensions";
import { hash, plural } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Empty, PageHead, Segmented, useProgressive } from "../../../src/ui/kit";
import { useRoute } from "../../../src/ui/router";
import { savePrefs } from "../data/actions";
import { artistLabel, FORMAT, GROUPS, groupShelf, matches, type Shelved } from "../domain/logic";
import { useMusic } from "../store";
import { RecordTile } from "../ui/sleeve";

const HEIGHT: Record<RecordFormat, number> = { lp: 218, ep12: 214, box: 222, ten: 182, seven: 128, cd: 96, cassette: 82 };
/** La tranche d'une pochette : fine, avec juste la place de l'artiste et du titre. */
const Spine = ({ record: r, album: a }: Shelved) => (
  <a href={`#/album/${a.id}`} className={`spine slim ${isLight(a.color) ? "spine-light" : ""}`} data-state={r.state} style={{ "--cloth": a.color, height: HEIGHT[r.format] - (hash(a.id) % 3), width: Math.min(46, 20 + (r.discs - 1) * 5 + (r.format === "box" ? 14 : 0)) } as React.CSSProperties} title={`${artistLabel(a)}, ${a.title}`}>
    <span className="spine-title">{a.title}</span><span className="spine-author">{artistLabel(a)}</span>
  </a>
);

export default function Records() {
  const { shelf, wanted, index, prefs, openAdd } = useMusic(), { params } = useRoute();
  const asked = params.get("vue");
  const [tab, setTab] = useState<Pressing["state"]>(asked === "wanted" || asked === "lent" ? asked : "owned");
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<RecordFormat | null>(null);
  const lent = shelf.filter((x) => x.record.state === "lent").length, source = tab === "wanted" ? wanted : tab === "lent" ? shelf.filter((x) => x.record.state === "lent") : shelf;
  const formats = (Object.keys(FORMAT) as RecordFormat[]).filter((f) => source.some((x) => x.record.format === f));
  const shown = useMemo(() => source.filter((x) => (!format || x.record.format === format) && matches(query, index.get(x.album.id) ?? "")), [source, format, query, index]);
  const { shown: n, sentinel } = useProgressive(shown.length, 72, `${tab}${query}${format}`);
  const add = () => openAdd({ start: tab === "wanted" ? "wanted" : "owned" });
  return (
    <>
      <PageHead title="Vinyles" note={shelf.length ? plural(shelf.length, "disque rangé", "disques rangés") : undefined}><Button kind="primary" icon="plus" onClick={add}>Ajouter un disque</Button></PageHead>
      <div className="toolbar">
        <label className="search-field"><Icon name="search" size={19} /><input type="search" placeholder="Artiste, label, référence, rangement…" aria-label="Rechercher dans les disques" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="toolbar-row"><Segmented<Pressing["state"]> label="Disques" value={tab} onChange={(t) => { setTab(t); setFormat(null); }} options={[{ value: "owned", label: "Collection" }, { value: "wanted", label: "Recherchés" }, { value: "lent", label: lent ? `Prêtés (${lent})` : "Prêtés" }]} /></div>
      </div>
      {source.length > 0 && <div className="toolbar-row shelf-options">
        <Segmented label="Présentation" iconsOnly value={prefs.recordView} onChange={(recordView) => void savePrefs({ recordView })} options={[{ value: "sleeves", label: "Pochettes", icon: "grid" }, { value: "shelf", label: "Étagères", icon: "shelf" }]} />
        {prefs.recordView === "shelf" && <select className="input input-auto" aria-label="Rangement" value={prefs.shelfGroup} onChange={(e) => void savePrefs({ shelfGroup: e.target.value as ShelfGroup })}>{Object.entries(GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        {formats.length > 1 && <span className="chips">{formats.map((f) => <Chip key={f} on={format === f} onClick={() => setFormat(format === f ? null : f)}>{FORMAT[f]}</Chip>)}</span>}</div>}
      {!source.length ? <Empty plant="fig" title={tab === "wanted" ? "Aucun disque recherché" : tab === "lent" ? "Tous vos disques sont là" : "Le meuble est vide"}>{tab === "lent" ? <p>Prêtez un disque depuis la fiche de son album : vous saurez toujours chez qui il est.</p> : <><p>{tab === "wanted" ? "Notez ici les disques à trouver, vous aurez la liste sous la main chez le disquaire." : "Scannez le code-barres d’une pochette, ou reprenez votre collection Discogs."}</p><div className="row"><Button kind="primary" icon="plus" onClick={add}>Ajouter un disque</Button>{tab === "owned" && <a className="btn btn-plain" href="#/echanges">Importer de Discogs</a>}</div></>}</Empty>
        : !shown.length ? <Empty title="Aucun disque ne correspond"><Button onClick={() => { setQuery(""); setFormat(null); }}>Tout afficher</Button></Empty>
        : prefs.recordView === "sleeves" ? <><div className="grid grid-records">{shown.slice(0, n).map((x) => <RecordTile key={x.record.id} {...x} />)}</div>{sentinel}</>
        : prefs.shelfGroup === "artist" ? <div className="record-row">{groupShelf(shown, "artist").map((g) => <Fragment key={g.name}><span className="record-tab" role="heading" aria-level={2}>{g.name}</span>{g.items.map((x) => <span key={x.record.id} className="record-slot"><Spine {...x} /></span>)}</Fragment>)}</div>
        : groupShelf(shown, prefs.shelfGroup).map((g) => <section key={g.name} className="record-shelf"><h2>{g.name}<small>{plural(g.items.length, "disque")}</small></h2><div className="record-row">{g.items.map((x) => <span key={x.record.id} className="record-slot"><Spine {...x} /></span>)}</div></section>)}
    </>
  );
}
