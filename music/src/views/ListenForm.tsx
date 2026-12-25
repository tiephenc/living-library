import { useMemo, useState } from "react";
import type { Album, Listen, Medium } from "../../../src/domain/music";
import { unique } from "../../../src/domain/filters";
import { isoDate, splitList } from "../../../src/domain/text";
import { remove, restore } from "../../../src/data/actions";
import { Button, Chip, Datalist, Field, IconButton, RatingInput, Sheet } from "../../../src/ui/kit";
import { saveListen, updateAlbum } from "../data/actions";
import { artistLabel, MEDIUM, trackAverage } from "../domain/logic";
import { useMusic } from "../store";

/** Consigner une écoute : date, support, note et critique en une seule fiche. */
export function ListenForm({ album: a, listen: l, onClose }: { album: Album; listen?: Listen; onClose: () => void }) {
  const { listens, records, toast, byId } = useMusic();
  const others = useMemo(() => listens.filter((x) => x.albumId === a.id && x.id !== l?.id), [listens, a.id, l?.id]), copy = records.find((r) => r.albumId === a.id && r.state === "owned");
  const live = byId.get(a.id) ?? a, average = trackAverage(live);
  const [date, setDate] = useState(l ? l.date ?? "" : isoDate());
  const [rating, setRating] = useState<number | null>(l ? l.rating : a.rating);
  const [relisten, setRelisten] = useState(l?.relisten ?? others.length > 0);
  const [review, setReview] = useState(l?.review ?? "");
  const [on, setOn] = useState<Medium | null>(l ? l.on : copy ? (copy.format === "cd" ? "cd" : copy.format === "cassette" ? "cassette" : "vinyl") : null);
  const [place, setPlace] = useState(l?.place ?? "");
  const [tags, setTags] = useState(l?.tags.join(", ") ?? "");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveListen({ albumId: a.id, date: date || null, rating, relisten, review: review.trim() || null, on, recordId: l ? l.recordId : on === "vinyl" && copy ? copy.id : null, place: place.trim() || null, tags: splitList(tags) }, l?.id);
    toast(l ? "Écoute modifiée" : "Écoute consignée au journal");
    onClose();
  };
  return (
    <Sheet title={l ? "Modifier l’écoute" : "J’ai écouté cet album"} onClose={onClose}
      footer={<>{l && <Button kind="danger" onClick={() => { void remove("musicListens", l.id); toast("Écoute supprimée", { label: "Annuler", run: () => void restore("musicListens", l) }); onClose(); }}>Supprimer</Button>}<Button kind="primary" type="submit" form="listen">{l ? "Enregistrer" : "Consigner"}</Button></>}>
      <form id="listen" className="stack-form" onSubmit={save}>
        <p className="viewing-title">{a.title}<small>{artistLabel(a)}</small></p>
        <Field label="Écouté le" hint="Laissez vide si la date est oubliée."><input className="input" type="date" max={isoDate()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="row spread-row"><RatingInput value={rating} onChange={setRating} label="Note de l’album" /><IconButton icon="heart" filled={live.favorite} className={live.favorite ? "is-favorite" : ""} aria-pressed={live.favorite} label={live.favorite ? "Retirer des coups de cœur" : "Coup de cœur"} onClick={() => void updateAlbum(a.id, { favorite: !live.favorite })} /></div>
        {average && average.stars !== rating && <button type="button" className="inline-btn" onClick={() => setRating(average.stars)}>Reprendre la moyenne des titres : {String(average.stars).replace(".", ",")}</button>}
        <fieldset><legend>Support</legend><div className="chips">{(Object.keys(MEDIUM) as Medium[]).map((m) => <Chip key={m} on={on === m} onClick={() => setOn(on === m ? null : m)}>{MEDIUM[m]}</Chip>)}</div></fieldset>
        <Field label="Critique"><textarea className="input" rows={5} maxLength={200000} value={review} onChange={(e) => setReview(e.target.value)} placeholder="Ce que vous en gardez…" /></Field>
        <label className="check"><input type="checkbox" checked={relisten} onChange={(e) => setRelisten(e.target.checked)} />Je le connaissais déjà</label>
        <div className="form-grid"><Field label="Où, avec qui"><input className="input" maxLength={200} list="lieux" value={place} onChange={(e) => setPlace(e.target.value)} /></Field><Field label="Tags, séparés par des virgules"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></Field></div>
        <Datalist id="lieux" values={unique(listens.map((x) => x.place))} />
      </form>
    </Sheet>
  );
}
