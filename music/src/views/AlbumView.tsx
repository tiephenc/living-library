import { useEffect, useMemo, useState } from "react";
import type { Album, AlbumKind, Listen, ListenStatus, Pressing } from "../../../src/domain/music";
import { APPS } from "../../../src/data/apps";
import { unique } from "../../../src/domain/filters";
import { formatDate, formatRating, normalize, plural, splitList } from "../../../src/domain/text";
import { remove } from "../../../src/data/actions";
import { Icon } from "../../../src/ui/icons";
import { Button, Chip, Datalist, Empty, Field, IconButton, RatingInput, Sheet, Stars, useDesktop } from "../../../src/ui/kit";
import { back, go } from "../../../src/ui/router";
import { createList, rate, rateTrack, setStatus, spin, toggleInList, toggleLoved, updateAlbum } from "../data/actions";
import { market, type Market } from "../data/catalog";
import { linkOf, works, type LinkField, type Work } from "../data/links";
import { refresh } from "../data/refresh";
import { clock, CONDITION, euros, FORMAT, isVinyl, KIND, lengthLabel, markMap, MEDIUM, readTracks, STATUS, trackAverage, trackKeys, writeTracks } from "../domain/logic";
import { useMusic } from "../store";
import { Disc, Sleeve } from "../ui/sleeve";
import { ListenForm } from "./ListenForm";
import { RecordForm } from "./RecordForm";

const STATUSES: ListenStatus[] = ["wishlist", "listened", "abandoned"];

export default function AlbumView({ id }: { id: string }) {
  const { byId, trash, listens, records, lists, toast } = useMusic(), desktop = useDesktop();
  const a = byId.get(id);
  const [log, setLog] = useState<Listen | "new" | null>(null);
  const [copy, setCopy] = useState<Pressing | Pressing["state"] | null>(null);
  const [editing, setEditing] = useState(false);
  const [classify, setClassify] = useState(false);
  const [linking, setLinking] = useState<LinkField | null>(null);
  const mine = useMemo(() => listens.filter((l) => l.albumId === id).sort((x, y) => (y.date ?? "").localeCompare(x.date ?? "") || y.createdAt - x.createdAt), [listens, id]);
  const copies = useMemo(() => records.filter((r) => r.albumId === id).sort((x, y) => Number(x.state === "wanted") - Number(y.state === "wanted") || x.createdAt - y.createdAt), [records, id]);
  const pending = !!a && a.refreshedAt === null;
  useEffect(() => { if (pending) void refresh(id).catch(() => {}); }, [id, pending]);

  if (!a) {
    const gone = trash.find((x) => x.id === id);
    return <Empty plant="fig" title={gone ? `« ${gone.title} » est dans la corbeille` : "Cet album n’est plus dans la collection"}>{gone ? <Button onClick={() => void updateAlbum(id, { trashedAt: null })}>Le remettre</Button> : <a className="btn btn-plain" href="#/albums">Voir les albums</a>}</Empty>;
  }
  const held = copies.find((r) => r.state !== "wanted"), inLists = lists.filter((l) => l.albumIds.includes(id));
  const facts = ([["Type", KIND[a.kind]], ["Sortie", a.year], ["Label", a.label], ["Durée", lengthLabel(a.tracks)], ["Écoutes", mine.length || null]] as [string, React.ReactNode][]).filter(([, v]) => v);
  const query = encodeURIComponent(`${a.artists[0] ?? ""} ${a.title}`.trim());
  return (
    <article className="book">
      <div className="book-tools">
        <IconButton icon="back" label="Retour" onClick={() => back("albums")} />
        <span className="topbar-group glass">
          <IconButton icon="heart" filled={a.favorite} className={a.favorite ? "is-favorite" : ""} aria-pressed={a.favorite} label={a.favorite ? "Retirer des coups de cœur" : "Coup de cœur"} onClick={() => void updateAlbum(id, { favorite: !a.favorite })} />
          <IconButton icon="edit" label="Modifier la fiche" onClick={() => setEditing(true)} />
          <IconButton icon="trash" label="Mettre à la corbeille" onClick={async () => { await updateAlbum(id, { trashedAt: Date.now() }); go("albums"); toast(`« ${a.title} » est à la corbeille`, { label: "Annuler", run: () => void updateAlbum(id, { trashedAt: null }) }); }} />
        </span>
      </div>
      <header className="book-hero album-hero">
        <div className="book-cover" data-disc={(held && isVinyl(held)) || undefined}>{held && isVinyl(held) && <Disc tint={held.tint} album={a} />}<Sleeve of={a} big /></div>
        <div className="book-title">
          <p className="aside">{[KIND[a.kind], ...a.genres.slice(0, 2)].join(", ")}</p>
          <h1>{a.title}</h1>
          <p className="byline">{a.artists.length ? a.artists.map((x, i) => <span key={x}>{i > 0 && ", "}<a href={`#/artiste/${encodeURIComponent(x)}`}>{x}</a></span>) : "Artiste inconnu"}{a.year && `, ${a.year}`}</p>
          <RatingInput value={a.rating} onChange={(r) => void rate(a, r)} size={desktop ? 32 : 36} label="Note de l’album" />
          <div className="chips" role="group" aria-label="Statut">{STATUSES.map((s) => <Chip key={s} on={a.status === s} onClick={() => void setStatus(a, a.status === s ? "none" : s)}>{STATUS[s]}</Chip>)}</div>
          <div className="row"><Button icon="note" onClick={() => setLog("new")}>{mine.length ? "Réécouté" : "Je l’ai écouté"}</Button><Button icon="bookmark" onClick={() => setClassify(true)}>Listes</Button>{!desktop && <IconButton icon="edit" label="Modifier la fiche" onClick={() => setEditing(true)} />}{!desktop && <IconButton icon="heart" filled={a.favorite} aria-pressed={a.favorite} label={a.favorite ? "Retirer des coups de cœur" : "Coup de cœur"} onClick={() => void updateAlbum(id, { favorite: !a.favorite })} />}</div>
        </div>
      </header>

      <div className="book-body">
        <div className="book-main book-sections">
          <Tracks album={a} />
          <section><h2>Écoutes et critiques</h2>
            {mine.map((l) => <ListenCard key={l.id} listen={l} onEdit={() => setLog(l)} />)}
            {!mine.length && <p className="hint">Pas encore d’écoute au journal.</p>}</section>
        </div>
        <aside className="book-aside">
          <section><h2>Mes exemplaires</h2>
            {copies.map((r) => <Copy key={r.id} record={r} album={a} onEdit={() => setCopy(r)} />)}
            <div className="row copy-add"><Button icon="disc" onClick={() => setCopy("owned")}>{held ? "Un autre exemplaire" : "Je l’ai en vinyle"}</Button>{!copies.length && <Button onClick={() => setCopy("wanted")}>Je le cherche</Button>}</div></section>
          <section><h2>Le livre, le film</h2>
            {(["book", "film"] as const).map((field) => { const w = a[field]; return w && <div key={field} className="linked-book"><a href={`${field === "book" ? `${APPS.library}#/livre/` : `${APPS.cinema}#/titre/`}${encodeURIComponent(w.id)}`}><Icon name={field === "book" ? "books" : "film"} /><span><strong>{w.title}</strong><small>{"author" in w ? w.author : w.year}</small></span></a><IconButton icon="close" size={17} label={`Ne plus relier ${w.title}`} onClick={() => void updateAlbum(id, { [field]: null })} /></div>; })}
            <div className="row">{!a.film && <Button icon="film" onClick={() => setLinking("film")}>Relier un film ou une série</Button>}{!a.book && <Button icon="books" onClick={() => setLinking("book")}>Relier un livre</Button>}</div></section>
          {(inLists.length > 0 || a.tags.length > 0) && <section><h2>Rangé dans</h2><div className="chips">{inLists.map((l) => <a key={l.id} className="chip" href={`#/liste/${l.id}`}>{l.name}</a>)}{a.tags.map((x) => <a key={x} className="chip chip-tag" href={`#/albums?tag=${encodeURIComponent(x)}`}>{x}</a>)}</div></section>}
          <section><h2>En détail</h2><dl className="facts-list">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {a.genres.length > 0 && <div className="chips title-links">{a.genres.map((g) => <a key={g} className="chip" href={`#/albums?genre=${encodeURIComponent(g)}`}>{g}</a>)}</div>}
            <div className="chips title-links">{a.mbid && <a className="chip" href={`https://musicbrainz.org/release-group/${a.mbid}`} target="_blank" rel="noreferrer">MusicBrainz</a>}<a className="chip" href={`https://www.discogs.com/search/?type=master&q=${query}`} target="_blank" rel="noreferrer">Discogs</a></div></section>
        </aside>
      </div>
      {log && <ListenForm album={a} listen={log === "new" ? undefined : log} onClose={() => setLog(null)} />}
      {copy && <RecordForm album={a} {...(typeof copy === "string" ? { state: copy } : { record: copy })} onClose={() => setCopy(null)} />}
      {editing && <Editor album={a} onClose={() => setEditing(false)} />}
      {classify && <Classify album={a} onClose={() => setClassify(false)} />}
      {linking && <WorkLink album={a} field={linking} onClose={() => setLinking(null)} />}
    </article>
  );
}

// ───────────── Titres ─────────────

/** Chaque titre se note comme l'album ; la moyenne propose une note, sans jamais l'imposer. */
function Tracks({ album: a }: { album: Album }) {
  const [open, setOpen] = useState<string | null>(null);
  const keys = useMemo(() => trackKeys(a.tracks), [a.tracks]), marks = useMemo(() => markMap(a.marks), [a.marks]), average = trackAverage(a), discs = [...new Set(a.tracks.map((t) => t.disc))];
  if (!a.tracks.length) return <section><h2>Titres</h2><p className="hint">{a.refreshedAt === null ? "La liste des titres arrive du catalogue…" : "Aucun catalogue n’a donné la liste des titres. Vous pouvez l’écrire avec « Modifier la fiche »."}</p></section>;
  return (
    <section>
      <header className="section-head"><h2>Titres</h2><span className="aside">{plural(a.tracks.length, "titre")}{lengthLabel(a.tracks) && `, ${lengthLabel(a.tracks)}`}</span></header>
      {average && <p className="track-average">Moyenne des titres : <b>{formatRating(average.mean)}</b> <small>({average.count} sur {a.tracks.length} notés)</small>{average.stars !== a.rating && <button type="button" className="inline-btn" onClick={() => void rate(a, average.stars)}>Donner {formatRating(average.stars)} à l’album</button>}</p>}
      {discs.map((d) => <div key={d}>{discs.length > 1 && <h3 className="disc-title">Disque {d}</h3>}
        <ol className="tracks">{a.tracks.map((t, i) => { if (t.disc !== d) return null; const k = keys[i]!, mark = marks.get(k) ?? null, loved = a.loved.includes(k), n = a.tracks.slice(0, i + 1).filter((x) => x.disc === d).length; return (
          <li key={k} data-open={open === k || undefined}>
            <button type="button" className="track" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}><span className="track-n">{n}</span><span className="track-title">{t.title}</span>{mark !== null ? <Stars value={mark} size={14} /> : <span className="track-rate">Noter</span>}<small>{clock(t.seconds)}</small></button>
            <IconButton icon="heart" size={18} filled={loved} aria-pressed={loved} className={loved ? "is-favorite" : ""} label={loved ? `Retirer ${t.title} des titres préférés` : `Titre préféré : ${t.title}`} onClick={() => void toggleLoved(a.id, k)} />
            {open === k && <div className="track-rating"><RatingInput label={`Note de ${t.title}`} value={mark} size={30} onChange={(v) => void rateTrack(a.id, k, v)} /></div>}
          </li>
        ); })}</ol></div>)}
    </section>
  );
}

// ───────────── Écoutes et exemplaires ─────────────

export function ListenCard({ listen: l, album: a, onEdit }: { listen: Listen; album?: Album; onEdit: () => void }) {
  return (
    <article className="review">
      <header>{a && <a href={`#/album/${a.id}`} className="review-book" aria-label={a.title}><Sleeve of={a} /></a>}
        <div>{a && <a href={`#/album/${a.id}`} className="review-of">{a.title}</a>}<p className="aside">{[l.date ? formatDate(l.date, "long") : "Sans date", l.on && MEDIUM[l.on].toLowerCase(), l.relisten && "réécoute", l.place].filter(Boolean).join(", ")}</p></div><Stars value={l.rating} /><IconButton icon="edit" size={18} label="Modifier l’écoute" onClick={onEdit} /></header>
      {l.review && <p className="review-text">{l.review}</p>}
      {l.tags.length > 0 && <p className="tags">{l.tags.join(", ")}</p>}
    </article>
  );
}

function Copy({ record: r, album: a, onEdit }: { record: Pressing; album: Album; onEdit: () => void }) {
  const { listens, prefs, toast } = useMusic();
  const [price, setPrice] = useState<Market | "busy" | "failed" | null>(null);
  const plays = listens.filter((l) => l.recordId === r.id).length;
  const ask = async () => { setPrice("busy"); try { setPrice(await market(r.discogsId!, prefs.discogsToken)); } catch { setPrice("failed"); } };
  const lines = [[r.label, r.catno].filter(Boolean).join(", "), [r.year && `Pressage ${r.year}`, r.country, r.edition].filter(Boolean).join(", "), [r.media && `Disque : ${CONDITION[r.media].toLowerCase()}`, r.sleeve && `pochette : ${CONDITION[r.sleeve].toLowerCase()}`].filter(Boolean).join(", "),
    r.state !== "wanted" && [r.price !== null && euros(r.price), r.shop && `chez ${r.shop}`, r.boughtAt && `le ${formatDate(r.boughtAt)}`].filter(Boolean).join(", "), r.place && `Rangé : ${r.place}`, plays > 0 && `Posé ${plural(plays, "fois", "fois")} sur la platine`, r.notes].filter(Boolean);
  return (
    <article className="copy">
      <header>{isVinyl(r) && <Disc tint={r.tint} album={a} />}<div><strong>{r.discs > 1 && `${r.discs} × `}{FORMAT[r.format]}{r.colorName && `, ${r.colorName.toLowerCase()}`}</strong><small>{r.state === "lent" ? `Prêté à ${r.lentTo ?? "quelqu’un"}${r.lentOn ? ` depuis le ${formatDate(r.lentOn)}` : ""}` : r.state === "wanted" ? "Recherché" : "Dans la collection"}</small></div><IconButton icon="edit" size={18} label="Modifier l’exemplaire" onClick={onEdit} /></header>
      {lines.map((x) => <p key={String(x)}>{x}</p>)}
      <div className="row">{r.state === "owned" && <Button icon="disc" onClick={async () => { const l = await spin(r); toast("Écoute du jour consignée", { label: "Annuler", run: () => void remove("musicListens", l) }); }}>Sur la platine</Button>}
        {r.discogsId && prefs.discogsToken && (price === null || price === "failed" ? <button type="button" className="inline-btn" onClick={() => void ask()}>{price ? "Discogs ne répond pas, réessayer" : "Prix du moment"}</button> : price === "busy" ? <span className="hint">Demande à Discogs…</span>
          : <span className="hint">{price.lowest !== null ? `À partir de ${euros(price.lowest)}, ${plural(price.forSale, "exemplaire")} en vente.` : "Aucun exemplaire en vente."} <a href={price.url} target="_blank" rel="noreferrer">Data provided by Discogs</a></span>)}</div>
    </article>
  );
}

// ───────────── Fenêtres ─────────────

function Classify({ album: a, onClose }: { album: Album; onClose: () => void }) {
  const { lists, albums } = useMusic();
  const [tags, setTags] = useState(a.tags.join(", "));
  const [name, setName] = useState("");
  const save = () => void updateAlbum(a.id, { tags: splitList(tags) });
  return (
    <Sheet title="Listes et tags" onClose={() => { save(); onClose(); }}>
      <div className="stack-form">
        <fieldset><legend>Listes</legend><div className="checks">{lists.map((l) => <label key={l.id}><input type="checkbox" checked={l.albumIds.includes(a.id)} onChange={() => void toggleInList(l.id, a.id)} />{l.name}</label>)}</div>
          <form className="input-row" onSubmit={async (e) => { e.preventDefault(); if (name.trim()) { await createList({ name: name.trim(), albumIds: [a.id] }); setName(""); } }}><input className="input" aria-label="Nouvelle liste" placeholder="Nouvelle liste" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit" disabled={!name.trim()}>Créer</Button></form></fieldset>
        <Field label="Tags, séparés par des virgules"><input className="input" list="tous-tags" value={tags} onChange={(e) => setTags(e.target.value)} onBlur={save} /></Field>
        <Datalist id="tous-tags" values={unique(albums.flatMap((x) => x.tags))} />
      </div>
    </Sheet>
  );
}

function WorkLink({ album: a, field, onClose }: { album: Album; field: LinkField; onClose: () => void }) {
  const { uid } = useMusic();
  const [list, setList] = useState<Work[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => { works(uid, field).then(setList).catch(() => setError(true)); }, [uid, field]);
  const film = field === "film", words = normalize(q).split(/\s+/).filter(Boolean), title = normalize(a.title), near = (w: Work) => Number(title.includes(normalize(w.title)));
  const shown = (list ?? []).filter((w) => { const x = normalize(`${w.title} ${w.detail ?? ""}`); return words.every((k) => x.includes(k)); }).sort((x, y) => near(y) - near(x)).slice(0, 60);
  return (
    <Sheet title={film ? "Relier un film ou une série" : "Relier un livre"} onClose={onClose}>
      <label className="search-field"><Icon name="search" size={19} /><input type="search" autoFocus placeholder={film ? "Titre ou année" : "Titre ou auteur"} aria-label={film ? "Chercher un film ou une série" : "Chercher un livre"} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {error && <p className="form-error">{film ? "The Living Cinema" : "The Living Library"} n’a pas pu être lue. Réessayez une fois en ligne.</p>}
      <ul className="picker plain-picker">{shown.map((w) => <li key={w.id}><button type="button" onClick={async () => { await updateAlbum(a.id, linkOf(field, w)); onClose(); }}><Icon name={film ? "film" : "books"} /><span><strong>{w.title}</strong><small>{w.detail}</small></span></button></li>)}</ul>
      {list && !shown.length && <p className="hint">{film ? "Ce titre n’est pas dans votre cinéma." : "Ce livre n’est pas dans votre bibliothèque."}</p>}
      <a className="btn btn-plain" href={`${film ? APPS.cinema : APPS.library}#/accueil?ajouter=${encodeURIComponent(q || a.title)}`}>L’ajouter à {film ? "The Living Cinema" : "The Living Library"}</a>
    </Sheet>
  );
}

function Editor({ album: a, onClose }: { album: Album; onClose: () => void }) {
  const { toast } = useMusic();
  const [f, setF] = useState({ title: a.title, artists: a.artists.join(", "), year: String(a.year ?? ""), kind: a.kind, genres: a.genres.join(", "), label: a.label ?? "", cover: a.cover ?? "", color: a.color, tracks: writeTracks(a.tracks) });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const cover = f.cover.trim();
    // Un nom d'artiste peut contenir une virgule : la liste n'est relue que si elle a changé.
    await updateAlbum(a.id, { title: f.title.trim() || a.title, artists: f.artists === a.artists.join(", ") ? a.artists : splitList(f.artists), year: Number(f.year) || null, kind: f.kind, genres: splitList(f.genres), label: f.label.trim() || null, cover: /^https:\/\//.test(cover) ? cover : null, color: f.color, ...(f.tracks !== writeTracks(a.tracks) ? { tracks: readTracks(f.tracks) } : {}) });
    onClose();
  };
  const again = async () => { setBusy(true); try { const ok = await refresh(a.id, undefined, true); toast(ok ? "Fiche complétée depuis MusicBrainz" : "MusicBrainz ne reconnaît pas cet album"); if (ok) onClose(); } catch { toast("MusicBrainz ne répond pas pour l’instant"); } finally { setBusy(false); } };
  return (
    <Sheet title="Modifier la fiche" onClose={onClose} footer={<><Button kind="danger" onClick={async () => { await updateAlbum(a.id, { trashedAt: Date.now() }); onClose(); go("albums"); toast(`« ${a.title} » est à la corbeille`, { label: "Annuler", run: () => void updateAlbum(a.id, { trashedAt: null }) }); }}>Corbeille</Button><Button kind="primary" type="submit" form="album-form">Enregistrer</Button></>}>
      <Button icon="rotate" disabled={busy} onClick={() => void again()}>{busy ? "Recherche…" : "Compléter depuis MusicBrainz"}</Button>
      <form id="album-form" className="stack-form" onSubmit={save}>
        <Field label="Titre"><input className="input" required maxLength={500} value={f.title} onChange={set("title")} /></Field>
        <Field label="Artistes, séparés par des virgules"><input className="input" maxLength={1000} value={f.artists} onChange={set("artists")} /></Field>
        <div className="form-grid"><Field label="Année"><input className="input" type="number" min={1890} max={2100} value={f.year} onChange={set("year")} /></Field><Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as AlbumKind })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
        <Field label="Genres"><input className="input" maxLength={1000} value={f.genres} onChange={set("genres")} /></Field>
        <Field label="Label"><input className="input" maxLength={200} value={f.label} onChange={set("label")} /></Field>
        <Field label="Titres" hint="Un par ligne, avec la durée si vous la connaissez : « Dreams 4:14 ». Une ligne vide passe au disque suivant."><textarea className="input" rows={8} value={f.tracks} onChange={set("tracks")} /></Field>
        <div className="form-grid"><Field label="Adresse de la pochette"><input className="input" type="url" maxLength={1000} placeholder="https://…" value={f.cover} onChange={set("cover")} /></Field><Field label="Couleur de la tranche"><input className="input" type="color" value={f.color} onChange={set("color")} /></Field></div>
      </form>
    </Sheet>
  );
}
