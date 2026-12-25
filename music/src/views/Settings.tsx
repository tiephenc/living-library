import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import type { Conflict } from "../../../src/domain/types";
import type { MusicPreferences } from "../../../src/domain/music";
import { formatDate, isoDate, plural } from "../../../src/domain/text";
import { resolveConflict } from "../../../src/data/actions";
import { download } from "../../../src/data/backup";
import { deviceName, local } from "../../../src/data/db";
import { firebase } from "../../../src/data/firebase";
import { AutoText, Button, Field, PageHead, Segmented } from "../../../src/ui/kit";
import { useRoute } from "../../../src/ui/router";
import { SyncMark } from "../../../src/views/Shell";
import { purgeAlbum, savePrefs, updateAlbum } from "../data/actions";
import { createBackup, parseBackup, restoreBackup } from "../data/backup";
import { APPS } from "../../../src/data/apps";
import { FORMAT, KIND, MEDIUM, STATE, STATUS } from "../domain/logic";
import { useMusic } from "../store";
import { Sleeve } from "../ui/sleeve";

const FIELDS: Record<string, string> = { title: "Titre", artists: "Artistes", year: "Année", kind: "Type", genres: "Genres", label: "Label", cover: "Pochette", color: "Couleur", status: "Statut", rating: "Note", favorite: "Coup de cœur", review: "Critique", date: "Date", on: "Support", place: "Lieu", relisten: "Réécoute", state: "Situation", format: "Format", discs: "Disques", catno: "Référence", country: "Pays", edition: "Édition", tint: "Teinte", colorName: "Couleur du vinyle", media: "État du disque", sleeve: "État de la pochette", price: "Prix", boughtAt: "Date d’achat", shop: "Disquaire", lentTo: "Prêté à", notes: "Notes", name: "Nom", description: "Description", albumIds: "Ordre de la liste", deleted: "Suppression", trashedAt: "Corbeille", book: "Livre relié", film: "Film relié", theme: "Thème", displayName: "Prénom", yearlyGoal: "Objectif", sort: "Tri", dir: "Ordre" };
const WORDS: Record<string, string> = { ...STATUS, ...STATE, ...FORMAT, ...KIND, ...MEDIUM };
const show = (v: unknown): string => (v === null || v === undefined || v === "" ? "(vide)" : v === true ? "oui" : v === false ? "non" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? (v as { title?: string }).title ?? "réglages" : WORDS[String(v)] ?? String(v));

export default function Settings() {
  const { prefs, conflicts, trash, email, status, engine, confirm, toast } = useMusic();
  const section = useRoute().params.get("section");
  const [error, setError] = useState("");
  useEffect(() => { if (section) document.getElementById(section)?.scrollIntoView({ block: "start" }); }, [section]);
  const pick = async (c: Conflict, choice: "mine" | "theirs" | "both") => { await resolveConflict(c, choice); toast("Version choisie"); };
  const leave = async () => {
    const n = await local().outbox.count();
    if (!(await confirm(`${n ? `${plural(n, "modification")} restent à envoyer et partiront à votre prochaine connexion ici. ` : ""}Se déconnecter aussi de The Living Library et de The Living Cinema sur ce navigateur ?`, "Se déconnecter"))) return;
    engine.stop();
    await signOut(firebase().auth);
  };
  return (
    <div className="settings">
      <PageHead title="Réglages" />
      {conflicts.length > 0 && <section id="conflits" className="conflicts"><h2>À départager</h2><p className="hint">Deux appareils ont modifié la même information sans se voir. Les deux versions sont gardées jusqu’à votre choix.</p>
        {conflicts.map((c) => <article key={c.id} className="conflict" data-testid="conflict"><h3>{FIELDS[c.field] ?? c.field}{c.label && ` · ${c.label}`}</h3><div className="versions">{(["theirs", "mine"] as const).map((side) => <div key={side}><p className="aside">{side === "theirs" ? c.theirsBy : c.mineBy}</p><p className="version-text">{c.field === "deleted" ? (c[side] ? "Supprimer" : "Garder, avec les modifications") : show(c[side])}</p><Button onClick={() => void pick(c, side)}>Choisir</Button></div>)}</div>
          {["review", "notes", "description"].includes(c.field) && <Button onClick={() => void pick(c, "both")}>Garder les deux textes à la suite</Button>}</article>)}</section>}
      <section><h2>Vous</h2><div className="form-grid">
        <Field label="Prénom ou surnom"><AutoText multiline={false} maxLength={60} value={prefs.displayName ?? ""} onSave={(x) => savePrefs({ displayName: x.trim() || null })} /></Field>
        <Field label="Objectif d’albums pour l’année"><input className="input" type="number" min={1} max={2000} placeholder="Aucun" value={prefs.yearlyGoal ?? ""} onChange={(e) => void savePrefs({ yearlyGoal: Number(e.target.value) || null })} /></Field></div></section>
      <section><h2>Lumière et mouvement</h2>
        <Segmented<MusicPreferences["theme"]> label="Thème" value={prefs.theme} onChange={(theme) => void savePrefs({ theme })} options={[{ value: "auto", label: "Selon l’appareil" }, { value: "day", label: "Jour" }, { value: "night", label: "Nuit" }]} />
        <label className="check"><input type="checkbox" checked={prefs.motion === "reduced"} onChange={(e) => void savePrefs({ motion: e.target.checked ? "reduced" : "auto" })} />Réduire les animations</label></section>
      <section id="catalogue"><h2>Catalogues</h2>
        <p className="hint">Les albums viennent de <a href="https://musicbrainz.org" target="_blank" rel="noreferrer">MusicBrainz</a> et les pochettes de <a href="https://coverartarchive.org" target="_blank" rel="noreferrer">Cover Art Archive</a>, sans compte. Un jeton Discogs, gratuit et facultatif, ajoute ses pressages et ses codes-barres : ouvrez <a href="https://www.discogs.com/settings/developers" target="_blank" rel="noreferrer">vos réglages Discogs</a>, choisissez « Generate new token » et collez-le ici.</p>
        <Field label="Jeton Discogs" hint="Il suit vos appareils et reste exclu des sauvegardes."><AutoText multiline={false} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={200} value={prefs.discogsToken ?? ""} onSave={(x) => savePrefs({ discogsToken: x.trim() || null })} /></Field>
        <p className="hint">This application uses Discogs’ API but is not affiliated with, sponsored or endorsed by Discogs.</p></section>
      <section id="sauvegarde"><h2>Sauvegardes</h2><p className="hint">Un fichier avec tous vos albums, écoutes, disques et listes. Gardez-en un de temps en temps.</p>
        <div className="row"><Button kind="primary" icon="download" onClick={async () => { download(await createBackup(), `living-records-${isoDate()}.json`, "application/json"); toast("Sauvegarde créée"); }}>Exporter la collection</Button>
          <label className="btn btn-plain">Restaurer une sauvegarde<input type="file" accept=".json,application/json" className="visually-hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setError(""); try { const n = await restoreBackup(parseBackup(await f.text())); toast(`Restauration terminée : ${plural(n, "album ajouté", "albums ajoutés")}`); } catch (x) { setError((x as Error).message); } }} /></label></div>
        {error && <p role="alert" className="form-error">{error}</p>}</section>
      {trash.length > 0 && <section><h2>Corbeille</h2><ul className="trash">{trash.map((t) => <li key={t.id}><Sleeve of={t} /><span><strong>{t.title}</strong><small>Retiré le {formatDate(t.trashedAt)}</small></span><Button onClick={() => void updateAlbum(t.id, { trashedAt: null })}>Remettre</Button><Button kind="danger" onClick={async () => { if (await confirm(`Supprimer définitivement « ${t.title} », avec ses écoutes et ses exemplaires, sur tous vos appareils ?`, "Supprimer définitivement")) { await purgeAlbum(t.id); toast("Album supprimé définitivement"); } }}>Supprimer</Button></li>)}</ul></section>}
      <section><h2>Compte et synchronisation</h2><p className="sync-line"><SyncMark status={status} /><span>{deviceName()}</span></p>{status.message && <p className="form-error">{status.message}</p>}
        <p>{email}</p><p className="hint">Le même compte que The Living Library. Le mot de passe se change dans <a href={`${APPS.library}#/reglages`}>ses réglages</a>.</p><Button onClick={() => void leave()}>Se déconnecter</Button></section>
    </div>
  );
}
