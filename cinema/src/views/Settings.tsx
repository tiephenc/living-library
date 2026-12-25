import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import type { Conflict } from "../../../src/domain/types";
import type { ScreenPreferences, WatchStatus } from "../../../src/domain/screen";
import { formatDate, isoDate, plural } from "../../../src/domain/text";
import { resolveConflict } from "../../../src/data/actions";
import { download } from "../../../src/data/backup";
import { deviceName, local } from "../../../src/data/db";
import { firebase } from "../../../src/data/firebase";
import { AutoText, Button, Field, PageHead, Segmented } from "../../../src/ui/kit";
import { useRoute } from "../../../src/ui/router";
import { SyncMark } from "../../../src/views/Shell";
import { purgeTitle, savePrefs, updateTitle } from "../data/actions";
import { createBackup, parseBackup, restoreBackup } from "../data/backup";
import { LIBRARY_URL } from "../data/library";
import { STATUS } from "../domain/logic";
import { useCinema } from "../store";
import { Poster } from "../ui/poster";
import { Completion } from "./Completion";

const FIELDS: Record<string, string> = { title: "Titre", originalTitle: "Titre original", year: "Année", people: "Réalisation", genres: "Genres", runtime: "Durée", overview: "Synopsis", status: "Statut", rating: "Note", favorite: "Coup de cœur", review: "Critique", date: "Date", place: "Lieu", rewatch: "Déjà vu", spoiler: "Révélations", season: "Saison", episode: "Épisode", topFilms: "Films préférés", disc: "Disque", name: "Nom", description: "Description", titleIds: "Ordre de la liste", text: "Texte", time: "Minutage", deleted: "Suppression", trashedAt: "Corbeille", book: "Livre relié", theme: "Thème", displayName: "Prénom", yearlyGoal: "Objectif", sort: "Tri", dir: "Ordre" };
const show = (v: unknown): string => (v === null || v === undefined || v === "" ? "(vide)" : v === true ? "oui" : v === false ? "non" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? (v as { title?: string }).title ?? "réglages" : STATUS[v as WatchStatus] ?? String(v));

export default function Settings() {
  const { prefs, conflicts, trash, email, status, engine, confirm, toast } = useCinema();
  const section = useRoute().params.get("section");
  const [error, setError] = useState("");
  useEffect(() => { if (section) document.getElementById(section)?.scrollIntoView({ block: "start" }); }, [section]);
  const pick = async (c: Conflict, choice: "mine" | "theirs" | "both") => { await resolveConflict(c, choice); toast("Version choisie"); };
  const leave = async () => {
    const n = await local().outbox.count();
    if (!(await confirm(`${n ? `${plural(n, "modification")} restent à envoyer et partiront à votre prochaine connexion ici. ` : ""}Se déconnecter aussi de The Living Library sur ce navigateur ?`, "Se déconnecter"))) return;
    engine.stop();
    await signOut(firebase().auth);
  };
  return (
    <div className="settings">
      <PageHead title="Réglages" />
      {conflicts.length > 0 && <section id="conflits" className="conflicts"><h2>À départager</h2><p className="hint">Deux appareils ont modifié la même information sans se voir. Les deux versions sont gardées jusqu’à votre choix.</p>
        {conflicts.map((c) => <article key={c.id} className="conflict" data-testid="conflict"><h3>{FIELDS[c.field] ?? c.field}{c.label && ` · ${c.label}`}</h3><div className="versions">{(["theirs", "mine"] as const).map((side) => <div key={side}><p className="aside">{side === "theirs" ? c.theirsBy : c.mineBy}</p><p className="version-text">{c.field === "deleted" ? (c[side] ? "Supprimer" : "Garder, avec les modifications") : show(c[side])}</p><Button onClick={() => void pick(c, side)}>Choisir</Button></div>)}</div>
          {["review", "text", "description", "overview"].includes(c.field) && <Button onClick={() => void pick(c, "both")}>Garder les deux textes à la suite</Button>}</article>)}</section>}
      <section><h2>Vous</h2><div className="form-grid">
        <Field label="Prénom ou surnom"><AutoText multiline={false} maxLength={60} value={prefs.displayName ?? ""} onSave={(x) => savePrefs({ displayName: x.trim() || null })} /></Field>
        <Field label="Objectif de films pour l’année"><input className="input" type="number" min={1} max={2000} placeholder="Aucun" value={prefs.yearlyGoal ?? ""} onChange={(e) => void savePrefs({ yearlyGoal: Number(e.target.value) || null })} /></Field></div></section>
      <section><h2>Lumière et mouvement</h2>
        <Segmented<ScreenPreferences["theme"]> label="Thème" value={prefs.theme} onChange={(theme) => void savePrefs({ theme })} options={[{ value: "auto", label: "Selon l’appareil" }, { value: "day", label: "Jour" }, { value: "night", label: "Nuit" }]} />
        <label className="check"><input type="checkbox" checked={prefs.motion === "reduced"} onChange={(e) => void savePrefs({ motion: e.target.checked ? "reduced" : "auto" })} />Réduire les animations</label></section>
      <section id="catalogue"><h2>Catalogue</h2>
        <p className="hint">Avec une clé TMDB, gratuite et sans carte bancaire, les fiches arrivent en français avec affiches, plateformes et suggestions. Créez un compte sur <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">themoviedb.org</a>, demandez une clé pour un usage personnel et collez-la ici. Elle suivra vos appareils.</p>
        <Field label="Clé TMDB" hint="La « clé d’API » ou le « jeton d’accès en lecture » conviennent. Elle est exclue des sauvegardes."><AutoText multiline={false} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={600} value={prefs.tmdbKey ?? ""} onSave={(x) => savePrefs({ tmdbKey: x.trim() || null })} /></Field>
        <p className="hint">This product uses the TMDB API but is not endorsed or certified by TMDB. Plateformes : JustWatch. Sans clé, les séries viennent de <a href="https://www.tvmaze.com" target="_blank" rel="noreferrer">TVmaze</a> (CC BY-SA) et les films de <a href="https://www.wikidata.org" target="_blank" rel="noreferrer">Wikidata</a>.</p>
        <Completion /></section>
      <section id="sauvegarde"><h2>Sauvegardes</h2><p className="hint">Un fichier avec tous vos titres, visionnages, listes et notes. Gardez-en un de temps en temps.</p>
        <div className="row"><Button kind="primary" icon="download" onClick={async () => { download(await createBackup(), `living-cinema-${isoDate()}.json`, "application/json"); toast("Sauvegarde créée"); }}>Exporter la collection</Button>
          <label className="btn btn-plain">Restaurer une sauvegarde<input type="file" accept=".json,application/json" className="visually-hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setError(""); try { const n = await restoreBackup(parseBackup(await f.text())); toast(`Restauration terminée : ${plural(n, "titre ajouté", "titres ajoutés")}`); } catch (x) { setError((x as Error).message); } }} /></label></div>
        {error && <p role="alert" className="form-error">{error}</p>}</section>
      {trash.length > 0 && <section id="corbeille"><h2>Corbeille</h2><ul className="trash">{trash.map((t) => <li key={t.id}><Poster of={t} /><span><strong>{t.title}</strong><small>Retiré le {formatDate(t.trashedAt)}</small></span><Button onClick={() => void updateTitle(t.id, { trashedAt: null })}>Remettre</Button><Button kind="danger" onClick={async () => { if (await confirm(`Supprimer définitivement « ${t.title} », avec ses visionnages et ses notes, sur tous vos appareils ?`, "Supprimer définitivement")) { await purgeTitle(t.id); toast("Titre supprimé définitivement"); } }}>Supprimer</Button></li>)}</ul></section>}
      <section><h2>Compte et synchronisation</h2><p className="sync-line"><SyncMark status={status} /><span>{deviceName()}</span></p>{status.message && <p className="form-error">{status.message}</p>}
        <p>{email}</p><p className="hint">Le même compte que The Living Library. Le mot de passe se change dans <a href={`${LIBRARY_URL}#/reglages`}>ses réglages</a>.</p><Button onClick={() => void leave()}>Se déconnecter</Button></section>
    </div>
  );
}
