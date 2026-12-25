import { useEffect, useState } from "react";
import type { Album, Condition, Pressing, RecordFormat } from "../../../src/domain/music";
import { unique } from "../../../src/domain/filters";
import { isoDate } from "../../../src/domain/text";
import { remove, restore } from "../../../src/data/actions";
import { Button, Datalist, Field, Segmented, Sheet } from "../../../src/ui/kit";
import { saveRecord, VINYL_BLACK } from "../data/actions";
import { editions, type Edition } from "../data/catalog";
import { artistLabel, CONDITION, FORMAT, isVinyl } from "../domain/logic";
import { useMusic } from "../store";
import { Disc } from "../ui/sleeve";

const TINTS: [string, string][] = [[VINYL_BLACK, "Noir"], ["#7a1f2b", "Rouge"], ["#c4622d", "Orange"], ["#d8a93a", "Jaune"], ["#2f6b4a", "Vert"], ["#28527a", "Bleu"], ["#5c3d74", "Violet"], ["#d58d98", "Rose"], ["#ece4cf", "Blanc"], ["#b9c3bd", "Transparent"]];
const text = (s: string) => s.trim() || null;

/** Un exemplaire : son pressage, son état, ce qu'il a coûté et où il se trouve. */
export function RecordForm({ album: a, record: r, start, state = "owned", onClose }: { album: Album; record?: Pressing; start?: Edition; state?: Pressing["state"]; onClose: () => void }) {
  const { records, prefs, toast } = useMusic();
  const from = r ?? start;
  const [f, setF] = useState({
    state: r?.state ?? state, format: from?.format ?? ("lp" as RecordFormat), discs: String(from?.discs ?? 1), label: from?.label ?? "", catno: from?.catno ?? "", year: String(from?.year ?? ""), country: from?.country ?? "", barcode: from?.barcode ?? "",
    edition: from?.edition ?? "", colorName: r?.colorName ?? "", tint: r?.tint ?? VINYL_BLACK, media: r?.media ?? "", sleeve: r?.sleeve ?? "", price: r?.price === null || r?.price === undefined ? "" : String(r.price).replace(".", ","), boughtAt: r?.boughtAt ?? "", shop: r?.shop ?? "", place: r?.place ?? "",
    lentTo: r?.lentTo ?? "", lentOn: r?.lentOn ?? "", notes: r?.notes ?? "", discogsId: from?.discogsId ?? null as number | null,
  });
  const [list, setList] = useState<Edition[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [every, setEvery] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const look = async () => { setLooking(true); setFailed(false); try { setList(await editions(a, prefs.discogsToken)); } catch { setFailed(true); } finally { setLooking(false); } };
  // Un nouvel exemplaire commence par le choix du pressage ; un code-barres l'a déjà désigné.
  useEffect(() => { if (!r && !start && (a.mbid || prefs.discogsToken)) void look(); }, []);
  const take = (e: Edition) => { setF({ ...f, format: e.format ?? f.format, discs: String(e.discs ?? 1), label: e.label ?? "", catno: e.catno ?? "", year: String(e.year ?? ""), country: e.country ?? "", barcode: e.barcode ?? "", edition: e.edition ?? "", discogsId: e.discogsId ?? null }); setList(null); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(f.price.replace(",", ".")), lent = f.state === "lent";
    await saveRecord({
      albumId: a.id, state: f.state, format: f.format, discs: Math.min(100, Math.max(1, Math.round(Number(f.discs)) || 1)), label: text(f.label), catno: text(f.catno), year: Number(f.year) || null, country: text(f.country), barcode: text(f.barcode), edition: text(f.edition), colorName: text(f.colorName), tint: f.tint,
      media: (f.media || null) as Condition | null, sleeve: (f.sleeve || null) as Condition | null, price: f.price.trim() && price >= 0 ? price : null, boughtAt: f.boughtAt || null, shop: text(f.shop), place: text(f.place), lentTo: lent ? text(f.lentTo) : null, lentOn: lent ? f.lentOn || isoDate() : null, notes: text(f.notes), discogsId: f.discogsId,
    }, r?.id);
    toast(r ? "Exemplaire modifié" : f.state === "wanted" ? `« ${a.title} » rejoint les disques recherchés` : `« ${a.title} » rejoint la collection`);
    onClose();
  };
  const shown = (list ?? []).filter((e) => every || e.vinyl), mine = f.state !== "wanted";
  return (
    <Sheet title={r ? "Modifier l’exemplaire" : f.state === "wanted" ? "Rechercher ce disque" : "Ajouter à la collection"} onClose={onClose}
      footer={<>{r && <Button kind="danger" onClick={() => { void remove("musicRecords", r.id); toast("Exemplaire retiré", { label: "Annuler", run: () => void restore("musicRecords", r) }); onClose(); }}>Retirer</Button>}<Button kind="primary" type="submit" form="record">Enregistrer</Button></>}>
      <div className="record-head">{isVinyl(f) ? <Disc tint={f.tint} album={a} /> : null}<p className="viewing-title">{a.title}<small>{artistLabel(a)}</small></p></div>
      <div aria-live="polite">
        {looking && <p className="hint">Recherche des pressages… MusicBrainz répond en une ou deux secondes.</p>}
        {failed && <p className="form-error">Le catalogue ne répond pas. Remplissez à la main, ou <button type="button" className="inline-btn" onClick={() => void look()}>réessayez</button>.</p>}
      </div>
      {list && <section className="editions" aria-label="Pressages"><header className="section-head"><h3>Quel pressage ?</h3>{list.some((e) => !e.vinyl) && <button type="button" className="inline-btn" onClick={() => setEvery(!every)}>{every ? "Vinyles seulement" : "Tous les supports"}</button>}</header>
        {shown.length ? <ul>{shown.map((e) => <li key={e.key}><button type="button" onClick={() => take(e)}><b>{e.year ?? "?"}</b><span><strong>{[e.label, e.catno].filter(Boolean).join(", ") || "Label inconnu"}</strong><small>{[FORMAT[e.format ?? "lp"], (e.discs ?? 1) > 1 && `${e.discs} disques`, e.country, e.edition].filter(Boolean).join(", ")}</small></span></button></li>)}</ul>
          : <p className="hint">Aucun vinyle connu pour cet album. Remplissez la fiche à la main.</p>}
        <button type="button" className="inline-btn" onClick={() => setList(null)}>Je ne sais pas, continuer sans choisir</button></section>}
      <form id="record" className="stack-form" onSubmit={save}>
        <Segmented<Pressing["state"]> label="Situation" value={f.state} onChange={(s) => setF({ ...f, state: s })} options={[{ value: "owned", label: "Je l’ai" }, { value: "wanted", label: "Je le cherche" }, { value: "lent", label: "Prêté" }]} />
        {f.state === "lent" && <div className="form-grid"><Field label="Prêté à"><input className="input" required maxLength={100} value={f.lentTo} onChange={set("lentTo")} /></Field><Field label="Depuis le"><input className="input" type="date" max={isoDate()} value={f.lentOn} onChange={set("lentOn")} /></Field></div>}
        <div className="form-grid"><Field label="Format"><select className="input" value={f.format} onChange={set("format")}>{Object.entries(FORMAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label="Nombre de disques"><input className="input" type="number" min={1} max={100} value={f.discs} onChange={set("discs")} /></Field></div>
        <div className="form-grid"><Field label="Label"><input className="input" maxLength={200} value={f.label} onChange={set("label")} /></Field><Field label="Référence"><input className="input" maxLength={80} value={f.catno} onChange={set("catno")} /></Field></div>
        <div className="form-grid"><Field label="Année du pressage"><input className="input" type="number" min={1890} max={2100} value={f.year} onChange={set("year")} /></Field><Field label="Pays"><input className="input" maxLength={60} value={f.country} onChange={set("country")} /></Field></div>
        <Field label="Édition"><input className="input" maxLength={300} placeholder="180 g, réédition, numéroté…" value={f.edition} onChange={set("edition")} /></Field>
        {isVinyl(f) && <fieldset><legend>Couleur du vinyle</legend><div className="swatches">{TINTS.map(([c, name]) => <button key={c} type="button" className="swatch" aria-label={name} title={name} aria-pressed={f.tint === c} style={{ background: c }} onClick={() => setF({ ...f, tint: c, colorName: c === VINYL_BLACK ? "" : name })} />)}<label className="swatch swatch-free" title="Autre couleur"><input type="color" aria-label="Autre couleur" value={f.tint} onChange={set("tint")} /></label></div></fieldset>}
        {isVinyl(f) && f.tint !== VINYL_BLACK && <Field label="Nom de la couleur"><input className="input" maxLength={80} placeholder="Rouge marbré, splatter…" value={f.colorName} onChange={set("colorName")} /></Field>}
        {mine && <>
          <div className="form-grid">{(["media", "sleeve"] as const).map((k) => <Field key={k} label={k === "media" ? "État du disque" : "État de la pochette"}><select className="input" value={f[k]} onChange={set(k)}><option value="">Non précisé</option>{Object.entries(CONDITION).map(([c, l]) => <option key={c} value={c}>{l} ({c})</option>)}</select></Field>)}</div>
          <div className="form-grid"><Field label="Prix payé, en euros"><input className="input" inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" title="Par exemple 24,90" value={f.price} onChange={set("price")} /></Field><Field label="Acheté le"><input className="input" type="date" max={isoDate()} value={f.boughtAt} onChange={set("boughtAt")} /></Field></div>
          <div className="form-grid"><Field label="Chez"><input className="input" maxLength={200} list="disquaires" placeholder="Disquaire, brocante…" value={f.shop} onChange={set("shop")} /></Field><Field label="Rangement"><input className="input" maxLength={200} list="rangements" placeholder="Meuble du salon, bac 2…" value={f.place} onChange={set("place")} /></Field></div>
        </>}
        <Field label="Notes"><textarea className="input" rows={2} maxLength={20000} value={f.notes} onChange={set("notes")} /></Field>
        <Datalist id="disquaires" values={unique(records.map((x) => x.shop))} /><Datalist id="rangements" values={unique(records.map((x) => x.place))} />
        {r && !list && <Button icon="search" disabled={looking} onClick={() => void look()}>Choisir le pressage dans le catalogue</Button>}
      </form>
    </Sheet>
  );
}
