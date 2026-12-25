import { useMemo, useState } from "react";
import type { Title, Viewing } from "../../../src/domain/screen";
import { isoDate, splitList } from "../../../src/domain/text";
import { restore } from "../../../src/data/actions";
import { unique } from "../../../src/domain/filters";
import { Button, Datalist, Field, IconButton, RatingInput, Sheet } from "../../../src/ui/kit";
import { deleteViewing, saveViewing, updateTitle } from "../data/actions";
import { useCinema } from "../store";

/** Consigner un visionnage : date, note, critique, en une seule fiche, comme sur Letterboxd. */
export function ViewingForm({ title: t, viewing: v, onClose }: { title: Title; viewing?: Viewing; onClose: () => void }) {
  const { viewings, toast, byId } = useCinema();
  const others = useMemo(() => viewings.filter((x) => x.titleId === t.id && x.id !== v?.id), [viewings, t.id, v?.id]);
  const [date, setDate] = useState(v ? v.date ?? "" : isoDate());
  const [rating, setRating] = useState<number | null>(v ? v.rating : t.kind === "film" ? t.rating : null);
  const [rewatch, setRewatch] = useState(v?.rewatch ?? (t.kind === "film" && others.length > 0));
  const [review, setReview] = useState(v?.review ?? "");
  const [spoiler, setSpoiler] = useState(v?.spoiler ?? false);
  const [place, setPlace] = useState(v?.place ?? "");
  const [tags, setTags] = useState(v?.tags.join(", ") ?? "");
  const [season, setSeason] = useState(v?.season ? String(v.season) : "");
  const live = byId.get(t.id) ?? t;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveViewing({ titleId: t.id, date: date || null, rating, rewatch, review: review.trim() || null, spoiler, place: place.trim() || null, tags: splitList(tags), season: Number(season) || null }, v?.id);
    toast(v ? "Visionnage modifié" : "Visionnage consigné au journal");
    onClose();
  };
  return (
    <Sheet title={v ? "Modifier le visionnage" : t.kind === "film" ? "J’ai vu ce film" : "Écrire sur cette série"} onClose={onClose}
      footer={<>{v && <Button kind="danger" onClick={() => { void deleteViewing(v); toast("Visionnage supprimé", { label: "Annuler", run: () => void restore("viewings", v) }); onClose(); }}>Supprimer</Button>}<Button kind="primary" type="submit" form="viewing">{v ? "Enregistrer" : "Consigner"}</Button></>}>
      <form id="viewing" className="stack-form" onSubmit={save}>
        <p className="viewing-title">{t.title}{t.year && <small>{t.year}</small>}</p>
        <div className="form-grid">
          <Field label="Vu le" hint="Laissez vide si la date est oubliée."><input className="input" type="date" max={isoDate()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          {t.kind === "series" && t.seasons.length > 0 && <Field label="Saison"><select className="input" value={season} onChange={(e) => setSeason(e.target.value)}><option value="">La série entière</option>{t.seasons.map((s) => <option key={s.n} value={s.n}>Saison {s.n}</option>)}</select></Field>}
        </div>
        <div className="row spread-row"><RatingInput value={rating} onChange={setRating} /><IconButton icon="heart" filled={live.favorite} className={live.favorite ? "is-favorite" : ""} aria-pressed={live.favorite} label={live.favorite ? "Retirer des coups de cœur" : "Coup de cœur"} onClick={() => void updateTitle(t.id, { favorite: !live.favorite })} /></div>
        <Field label="Critique"><textarea className="input" rows={5} maxLength={200000} value={review} onChange={(e) => setReview(e.target.value)} placeholder="Ce que vous en gardez…" /></Field>
        {review.trim() && <label className="check"><input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} />Contient des révélations</label>}
        <label className="check"><input type="checkbox" checked={rewatch} onChange={(e) => setRewatch(e.target.checked)} />Je l’avais déjà vu</label>
        <div className="form-grid"><Field label="Où"><input className="input" maxLength={200} list="lieux" placeholder="Salle, plateforme…" value={place} onChange={(e) => setPlace(e.target.value)} /></Field><Field label="Tags, séparés par des virgules"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></Field></div>
        <Datalist id="lieux" values={unique(viewings.map((x) => x.place))} />
      </form>
    </Sheet>
  );
}
