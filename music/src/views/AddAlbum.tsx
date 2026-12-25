import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { Album, AlbumKind } from "../../../src/domain/music";
import { splitList } from "../../../src/domain/text";
import { local } from "../../../src/data/db";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Field, IconButton, Segmented, Sheet } from "../../../src/ui/kit";
import { go } from "../../../src/ui/router";
import { addAlbum, toggleInList, updateAlbum } from "../data/actions";
import { cleanBarcode, isBarcode, search, type Found } from "../data/catalog";
import { linkOf } from "../data/links";
import { refresh } from "../data/refresh";
import { albumKey, byline, KIND } from "../domain/logic";
import { useMusic, type AddOptions, type Start } from "../store";
import { Sleeve } from "../ui/sleeve";
import { ListenForm } from "./ListenForm";
import { RecordForm } from "./RecordForm";

const Scanner = lazy(() => import("../../../src/views/Scanner"));
const CODES = { valid: isBarcode, clean: cleanBarcode, name: "Code-barres", the: "le code", where: "du dos de la pochette", wrong: "Ce code n’est pas valide. Il compte 12 ou 13 chiffres." };

export const sameAlbum = (albums: Album[], f: Pick<Found, "title" | "artists" | "mbid">) => albums.find((a) => (f.mbid && a.mbid === f.mbid) || (!!f.artists[0] && a.artists.some((x) => albumKey(x, a.title) === albumKey(f.artists[0]!, f.title))));

/** Enregistre un résultat de catalogue ; les titres et le label arrivent ensuite, sans faire attendre. */
export async function addFound(f: Found, status: Album["status"], extra: Partial<Pick<Album, "book" | "film">> = {}): Promise<string> {
  const { source: _s, edition, ...fields } = f;
  const id = await addAlbum({ ...fields, label: edition?.label ?? null, status, ...extra });
  void refresh(id).catch(() => {});
  return id;
}

const START: { value: Start; label: string }[] = [{ value: "wishlist", label: "À écouter" }, { value: "listened", label: "Déjà écouté" }, { value: "owned", label: "J’ai le vinyle" }, { value: "wanted", label: "Je le cherche" }];
export function AddAlbum({ options, onClose }: { options: AddOptions; onClose: () => void }) {
  const { albums, lists, prefs, toast } = useMusic();
  const [text, setText] = useState(options.text ?? "");
  const [start, setStart] = useState<Start>(options.start ?? "wishlist");
  const [found, setFound] = useState<Found[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"search" | "scan" | "manual">("search");
  const [f, setF] = useState({ artist: "", year: "", kind: "album" as AlbumKind });
  const [next, setNext] = useState<{ album: Album; found?: Found } | null>(null);
  const list = lists.find((l) => l.id === options.listId), physical = start === "owned" || start === "wanted";

  useEffect(() => {
    if (mode !== "search" || text.trim().length < 2) { setFound(null); setBusy(false); return; }
    const c = new AbortController();
    setBusy(true);
    const t = setTimeout(() => search(text, prefs.discogsToken, c.signal).then((r) => { if (!c.signal.aborted) { setFound(r); setFailed(false); setBusy(false); } }).catch(() => { if (!c.signal.aborted) { setFound([]); setFailed(true); setBusy(false); } }), 450);
    return () => { clearTimeout(t); c.abort(); };
  }, [text, mode, prefs.discogsToken]);

  const finish = async (id: string, hit?: Found) => {
    if (list && !list.albumIds.includes(id)) await toggleInList(list.id, id);
    const album = await local().entity("musicAlbums").get(id);
    if (!album) return;
    // Une écoute ou un disque a ses propres détails : la fiche correspondante s'ouvre à la suite.
    if (start !== "wishlist") { setNext({ album, found: hit }); return; }
    toast(`« ${album.title} » rejoint ${list ? `« ${list.name} »` : "les albums à écouter"}`, { label: "Ouvrir", run: () => go(`album/${id}`) });
    onClose();
  };
  const link = options.link ? linkOf(options.link.field, options.link.work) : {};
  const status = physical ? "none" as const : start === "listened" ? "listened" as const : "wishlist" as const;
  const choose = async (hit: Found) => {
    const have = sameAlbum(albums, hit);
    if (!have) return finish(await addFound(hit, status, link), hit);
    if (options.link) await updateAlbum(have.id, link);
    if (physical || start === "listened" || list) return finish(have.id, hit);
    onClose(); go(`album/${have.id}`);
  };
  const write = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim()) await finish(await addAlbum({ title: text.trim(), artists: splitList(f.artist), year: Number(f.year) || null, kind: f.kind, status, refreshedAt: Date.now(), ...link }));
  };
  const known = useMemo(() => new Set((found ?? []).filter((x) => sameAlbum(albums, x))), [found, albums]);
  if (next) return start === "listened" ? <ListenForm album={next.album} onClose={onClose} /> : <RecordForm album={next.album} state={start === "wanted" ? "wanted" : "owned"} start={next.found?.edition} onClose={onClose} />;
  return (
    <Sheet title={options.link ? (options.link.field === "film" ? "Trouver la bande originale" : "Relier un album") : list ? `Ajouter à « ${list.name} »` : "Ajouter un album"} onClose={onClose} footer={mode === "manual" ? <><Button onClick={() => setMode("search")}>Revenir à la recherche</Button><Button kind="primary" type="submit" form="add-album">Ajouter</Button></> : undefined}>
      {options.link && <p className="hint">L’album sera relié à « {options.link.work.title} ».</p>}
      <div className="chips" role="group" aria-label="Point de départ">{START.map((s) => <Chip key={s.value} on={start === s.value} onClick={() => setStart(s.value)}>{s.label}</Chip>)}</div>
      {mode === "manual" ? (
        <form id="add-album" className="stack-form" onSubmit={write}>
          <Field label="Titre"><input className="input" required autoFocus maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <Field label="Artiste" hint="Plusieurs artistes : séparez-les par des virgules."><input className="input" maxLength={500} value={f.artist} onChange={(e) => setF({ ...f, artist: e.target.value })} /></Field>
          <div className="form-grid"><Field label="Année"><input className="input" type="number" min={1890} max={2100} value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} /></Field><Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as AlbumKind })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
        </form>
      ) : <>
        <Segmented<"search" | "scan"> label="Méthode" value={mode} onChange={setMode} options={[{ value: "search", label: "Chercher", icon: "search" }, { value: "scan", label: "Scanner", icon: "barcode" }]} />
        {mode === "scan" ? <Suspense fallback={<p className="hint">Ouverture de la caméra…</p>}><Scanner codes={CODES} onIsbn={(code) => { setText(code); if (start === "wishlist") setStart("owned"); setMode("search"); }} /></Suspense> : <>
          <label className="search-field search-big"><Icon name="search" size={20} /><input type="search" autoFocus placeholder="Album, artiste ou code-barres" aria-label="Chercher un album" value={text} onChange={(e) => setText(e.target.value)} />{text && <IconButton icon="close" size={16} label="Effacer la recherche" onClick={() => setText("")} />}</label>
          <div aria-live="polite">{busy && !found && <p className="hint">Recherche…</p>}
            {failed && !busy && <p className="form-error">MusicBrainz ne répond pas pour l’instant.</p>}
            {found && !found.length && !busy && !failed && <p className="hint">{isBarcode(text) ? "Ce code-barres est inconnu. Cherchez plutôt l’artiste et le titre : vous choisirez le pressage ensuite." : "Aucun album trouvé. Ajoutez le nom de l’artiste, ou écrivez la fiche à la main."}</p>}</div>
          <ul className="results" aria-busy={busy}>{found?.map((x, i) => (
            <li key={x.mbid ?? x.edition?.key ?? i}>
              <button type="button" className="result-open" onClick={() => void choose(x)}>
                <span className="result-cover"><Sleeve of={{ title: x.title, artists: x.artists, cover: x.cover ?? null, color: "#24414a" }} /></span>
                <span className="result-main"><strong>{x.title}</strong><span>{byline(x)}</span>{(x.kind !== "album" || x.edition) && <span className="aside">{x.edition ? [x.edition.label, x.edition.catno, x.edition.year].filter(Boolean).join(", ") : KIND[x.kind]}</span>}</span>
              </button>
              {known.has(x) && start === "wishlist" && !list ? <button type="button" className="inline-btn" onClick={() => void choose(x)}>Déjà là</button> : <Button icon="plus" aria-label={`Ajouter ${x.title}`} onClick={() => void choose(x)}><span className="btn-text">Ajouter</span></Button>}
            </li>
          ))}</ul>
        </>}
        <div className="row"><Button onClick={() => { if (isBarcode(text)) setText(""); setMode("manual"); }}>Écrire la fiche à la main</Button></div>
      </>}
    </Sheet>
  );
}
