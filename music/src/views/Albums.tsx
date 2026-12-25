import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { AlbumKind, AlbumSort, ListenStatus } from "../../../src/domain/music";
import { unique } from "../../../src/domain/filters";
import { formatRating, plural } from "../../../src/domain/text";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Empty, Field, IconButton, PageHead, Segmented, Sheet, useProgressive } from "../../../src/ui/kit";
import { useRoute } from "../../../src/ui/router";
import { savePrefs } from "../data/actions";
import { decadeOf, filterAlbums, KIND, sortAlbums, SORTS, STATUS, type Filters } from "../domain/logic";
import { useMusic } from "../store";
import { Tile } from "../ui/sleeve";

export default function Albums() {
  const { albums, listens, index, owned, prefs, openAdd } = useMusic(), { params } = useRoute();
  const [f, setF] = useState<Filters>({ tag: params.get("tag") ?? undefined, genre: params.get("genre") ?? undefined, status: (params.get("statut") as ListenStatus | null) ?? undefined });
  const [linked, setLinked] = useState(params.has("lies"));
  const [panel, setPanel] = useState(false);
  const field = useRef<HTMLInputElement>(null), asked = params.get("chercher");
  useEffect(() => { if (asked) field.current?.focus(); }, [asked]);
  const query = useDeferredValue(f.query);
  const shown = useMemo(() => sortAlbums(filterAlbums(albums, { ...f, query }, index, owned).filter((a) => !linked || a.book || a.film), prefs.sort, prefs.dir, listens), [albums, f, query, index, owned, linked, prefs.sort, prefs.dir, listens]);
  const { shown: n, sentinel } = useProgressive(shown.length, 72, JSON.stringify([f, linked, prefs.sort, prefs.dir]));
  const count = [f.kind, f.genre, f.decade, f.minRating, f.favorite, f.tag, f.owned, linked].filter(Boolean).length;
  const decades = [...new Set(albums.flatMap((a) => (a.year ? [decadeOf(a.year)] : [])))].sort((a, b) => b - a);
  const clear = () => { setF({}); setLinked(false); };
  return (
    <>
      <PageHead title="Albums" note={shown.length === albums.length ? plural(albums.length, "album") : `${shown.length} sur ${plural(albums.length, "album")}`} />
      <div className="toolbar">
        <label className="search-field"><Icon name="search" size={19} /><input ref={field} type="search" placeholder="Album, artiste, titre, label…" aria-label="Rechercher dans les albums" value={f.query ?? ""} onChange={(e) => setF({ ...f, query: e.target.value })} /></label>
        <div className="toolbar-row">
          <Segmented<ListenStatus | "all"> label="Statut" value={f.status === "listened" || f.status === "wishlist" ? f.status : "all"} onChange={(k) => setF({ ...f, status: k === "all" ? undefined : k })} options={[{ value: "all", label: "Tout" }, { value: "listened", label: "Écoutés" }, { value: "wishlist", label: "À écouter" }]} />
          <Button icon="filter" onClick={() => setPanel(true)} aria-label={count ? `Filtres (${count} actifs)` : "Filtres"}><span className="btn-text">Filtres</span>{count > 0 && <b className="count">{count}</b>}</Button>
          <span className="sort"><select aria-label="Trier par" value={prefs.sort} onChange={(e) => void savePrefs({ sort: e.target.value as AlbumSort })}>{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><IconButton icon={prefs.dir === "asc" ? "up" : "down"} label={prefs.dir === "asc" ? "Ordre croissant" : "Ordre décroissant"} size={17} onClick={() => void savePrefs({ dir: prefs.dir === "asc" ? "desc" : "asc" })} /></span>
        </div>
      </div>
      {!shown.length ? <Empty plant="bamboo" title={albums.length ? "Aucun album ne correspond" : "Pas encore d’album"}>{albums.length ? <><p>Élargissez la recherche, ou ajoutez cet album.</p><div className="row"><Button onClick={clear}>Tout afficher</Button>{f.query && <Button kind="primary" icon="plus" onClick={() => openAdd({ text: f.query })}>Ajouter « {f.query} »</Button>}</div></> : <Button kind="primary" icon="plus" onClick={() => openAdd()}>Ajouter un album</Button>}</Empty>
        : <><div className="grid grid-square">{shown.slice(0, n).map((a) => <Tile key={a.id} album={a} />)}</div>{sentinel}</>}
      {panel && (
        <Sheet title="Filtres" side onClose={() => setPanel(false)} footer={<><Button onClick={clear}>Effacer</Button><Button kind="primary" onClick={() => setPanel(false)}>Voir {plural(shown.length, "album")}</Button></>}>
          <div className="filters">
            <fieldset><legend>Type</legend><div className="chips">{(Object.keys(KIND) as AlbumKind[]).map((k) => <Chip key={k} on={f.kind === k} onClick={() => setF({ ...f, kind: f.kind === k ? undefined : k })}>{KIND[k]}</Chip>)}</div></fieldset>
            <fieldset><legend>Statut</legend><div className="chips">{(Object.keys(STATUS) as ListenStatus[]).map((s) => <Chip key={s} on={f.status === s} onClick={() => setF({ ...f, status: f.status === s ? undefined : s })}>{STATUS[s]}</Chip>)}</div></fieldset>
            <Field label="Genre"><select className="input" value={f.genre ?? ""} onChange={(e) => setF({ ...f, genre: e.target.value || undefined })}><option value="">Tous</option>{unique(albums.flatMap((a) => a.genres)).map((g) => <option key={g}>{g}</option>)}</select></Field>
            <div className="form-grid"><Field label="Décennie"><select className="input" value={f.decade ?? ""} onChange={(e) => setF({ ...f, decade: Number(e.target.value) || undefined })}><option value="">Toutes</option>{decades.map((d) => <option key={d} value={d}>Années {d}</option>)}</select></Field>
              <Field label="Note minimale"><select className="input" value={f.minRating ?? ""} onChange={(e) => setF({ ...f, minRating: Number(e.target.value) || undefined })}><option value="">Toutes</option>{[5, 4.5, 4, 3.5, 3, 2].map((r) => <option key={r} value={r}>{formatRating(r)} et plus</option>)}</select></Field></div>
            <Field label="Tag"><select className="input" value={f.tag ?? ""} onChange={(e) => setF({ ...f, tag: e.target.value || undefined })}><option value="">Tous</option>{unique(albums.flatMap((a) => a.tags)).map((g) => <option key={g}>{g}</option>)}</select></Field>
            <div className="checks"><label><input type="checkbox" checked={!!f.favorite} onChange={(e) => setF({ ...f, favorite: e.target.checked || undefined })} />Coups de cœur seulement</label><label><input type="checkbox" checked={!!f.owned} onChange={(e) => setF({ ...f, owned: e.target.checked || undefined })} />Dans ma collection de disques</label><label><input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} />Reliés à un livre ou à un film</label></div>
          </div>
        </Sheet>
      )}
    </>
  );
}
