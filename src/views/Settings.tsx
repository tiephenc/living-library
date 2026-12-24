import { useEffect, useMemo, useState } from "react";
import { EmailAuthProvider, reauthenticateWithCredential, signOut, updatePassword } from "firebase/auth";
import { LIMITS, type Conflict, type Preferences } from "../domain/types";
import { formatBytes, formatDate, isoDate, plural } from "../domain/text";
import { applyImport, createBackup, download, parseBackup, planImport, readLegacyDevice, type Backup, type ImportPlan } from "../data/backup";
import { purgeBook, resolveConflict, savePrefs, untrashBook } from "../data/actions";
import { deviceName, local } from "../data/db";
import { firebase } from "../data/firebase";
import { Cover } from "../ui/book";
import { AutoText, Button, Field, PageHead, Segmented, Sheet } from "../ui/kit";
import { useRoute } from "../ui/router";
import { useApp } from "../ui/store";
import { SyncBadge } from "./Shell";
import { authMessage } from "./AuthView";
import { fieldName, showValue } from "./BookView";

export default function Settings() {
  const { prefs, conflicts } = useApp();
  const section = useRoute().params.get("section");
  useEffect(() => { if (section) document.getElementById(section)?.scrollIntoView({ block: "start" }); }, [section]);
  return (
    <div className="settings">
      <PageHead title="Réglages" />
      {conflicts.length > 0 && <Conflicts />}
      <section>
        <h2>Vous</h2>
        <div className="form-grid">
          <Field label="Prénom ou surnom"><AutoText multiline={false} maxLength={60} value={prefs.displayName ?? ""} onSave={(t) => savePrefs({ displayName: t.trim() || null })} /></Field>
          <Field label="Objectif de lectures pour l’année"><input className="input" type="number" min={1} max={999} placeholder="Aucun" value={prefs.yearlyGoal ?? ""} onChange={(e) => void savePrefs({ yearlyGoal: Number(e.target.value) || null })} /></Field>
        </div>
      </section>
      <section>
        <h2>Lumière et mouvement</h2>
        <Segmented<Preferences["theme"]> label="Thème" value={prefs.theme} onChange={(theme) => void savePrefs({ theme })} options={[{ value: "auto", label: "Selon l’appareil" }, { value: "day", label: "Jour" }, { value: "night", label: "Nuit" }]} />
        <label className="check"><input type="checkbox" checked={prefs.motion === "reduced"} onChange={(e) => void savePrefs({ motion: e.target.checked ? "reduced" : "auto" })} />Réduire les animations (le réglage du système est toujours respecté)</label>
      </section>
      <Capacity />
      <Backups />
      <Trash />
      <section>
        <h2>Catalogues</h2>
        <p className="hint">Les recherches interrogent Open Library, la BnF, Google Books et Inventaire. Seuls les mots cherchés leur sont transmis. Merci à <a href="https://openlibrary.org" target="_blank" rel="noreferrer">Open Library</a> et à <a href="https://inventaire.io" target="_blank" rel="noreferrer">Inventaire</a> pour leurs couvertures. Les images de ces deux catalogues sont copiées dans votre bibliothèque ; celles de Google restent chez Google.</p>
        <Field label="Clé Google Books (facultative)" hint="L’application a déjà la sienne. Laissez ce champ vide, sauf pour utiliser votre propre clé de l’API Books. Elle est exclue des sauvegardes."><AutoText multiline={false} autoComplete="off" spellCheck={false} value={prefs.googleApiKey ?? ""} onSave={(t) => savePrefs({ googleApiKey: t.trim() || null })} /></Field>
      </section>
      <Account />
    </div>
  );
}

function Conflicts() {
  const { conflicts, toast } = useApp();
  const pick = async (c: Conflict, choice: "mine" | "theirs" | "both") => { await resolveConflict(c, choice); toast("Version choisie"); };
  return (
    <section id="conflits" className="conflicts">
      <h2>À départager</h2>
      <p className="hint">Deux appareils ont modifié la même information sans se voir. Les deux versions sont gardées jusqu’à votre choix.</p>
      {conflicts.map((c) => (
        <article key={c.id} className="conflict" data-testid="conflict">
          <h3>{fieldName(c.field)}{c.label && ` · ${c.label}`}</h3>
          <div className="versions">{(["theirs", "mine"] as const).map((side) => {
            const v = c[side];
            return <div key={side}><p className="aside">{side === "theirs" ? c.theirsBy : c.mineBy}{side === "theirs" && c.field !== "deleted" && ", version affichée"}</p>
              {c.field === "coverId" ? <ConflictCover id={v as string | null} /> : <p className="version-text">{c.field === "deleted" ? (v ? "Supprimer" : "Garder, avec les modifications") : showValue(v)}</p>}
              <Button onClick={() => void pick(c, side)}>{c.field === "deleted" ? (v ? "Supprimer" : "Garder") : "Choisir"}</Button></div>;
          })}</div>
          {["text", "description", "thoughts", "comment"].includes(c.field) && <Button onClick={() => void pick(c, "both")}>Garder les deux textes à la suite</Button>}
        </article>
      ))}
    </section>
  );
}
function ConflictCover({ id }: { id: string | null }) {
  const { engine } = useApp();
  const [url, setUrl] = useState("");
  useEffect(() => { if (!id) return; let u = ""; void engine.cover(id, "thumb").then((b) => { if (b) setUrl((u = URL.createObjectURL(new Blob([b])))); }); return () => URL.revokeObjectURL(u); }, [id, engine]);
  return id ? <img src={url || undefined} alt="Couverture" className="conflict-cover" /> : <p className="version-text">Sans couverture</p>;
}

function Capacity() {
  const { lib, trash, status } = useApp();
  const use = useMemo(() => {
    const covers = [...lib.books, ...trash].reduce((n, b) => n + (b.coverId ? b.coverBytes || LIMITS.coverTarget : 0), 0);
    // Firestore ajoute les noms de champs et les index : on compte le triple du texte pour rester prudent.
    const text = [...lib.books, ...trash, ...lib.notes, ...lib.quotes, ...lib.reviews, ...lib.readingSessions, ...lib.lists, ...lib.collections].reduce((n, e) => n + JSON.stringify(e).length, 0) * 3;
    return { covers, text, total: covers + text, count: lib.books.filter((b) => b.coverId).length };
  }, [lib, trash]);
  const share = use.total / LIMITS.storage;
  return (
    <section>
      <h2>Synchronisation et capacité</h2>
      <p className="sync-line"><SyncBadge /><span>{deviceName()}</span></p>
      {status.message && <p className="form-error">{status.message}</p>}
      <div className="capacity"><progress max={1} value={Math.max(share, 0.002)} aria-label="Espace utilisé" /><p><b>{formatBytes(use.total)}</b> sur 1 Go gratuit, soit {share < 0.01 ? "moins de 1" : Math.round(share * 100)} %</p></div>
      <p className="hint">Estimation : {plural(use.count, "couverture personnelle", "couvertures personnelles")} ({formatBytes(use.covers)}) et vos textes ({formatBytes(use.text)}). Il reste de la place pour environ {Math.max(0, Math.floor((LIMITS.storage - use.total) / (330 * 1024))).toLocaleString("fr-FR")} couvertures importées. Le forfait gratuit ne facture jamais : une fois plein, il refuse les ajouts.</p>
      {share > 0.85 && <p className="form-error">L’espace gratuit est presque plein. Exportez une sauvegarde, puis retirez quelques couvertures personnelles.</p>}
    </section>
  );
}

function Backups() {
  const { engine, toast } = useApp();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [incoming, setIncoming] = useState<{ backup: Backup; plan: ImportPlan; from: string } | null>(null);
  const [legacy, setLegacy] = useState<Backup | null>(null);
  const [mode, setMode] = useState<"merge" | "keep">("merge");
  useEffect(() => { void readLegacyDevice().then(setLegacy).catch(() => {}); }, []);
  const open = async (backup: Backup, from: string) => setIncoming({ backup, from, plan: await planImport(backup) });

  const exporting = async () => {
    setError(""); setBusy("Préparation…");
    try {
      const r = await createBackup(engine, (n, t) => setBusy(`Couvertures : ${n} sur ${t}`));
      download(r.bytes as BlobPart, `living-library-${isoDate()}.zip`, "application/zip");
      if (r.missing.length) setError(`La sauvegarde est créée, mais ${plural(r.missing.length, "couverture n’a", "couvertures n’ont")} pas pu être récupérée(s) : ${r.missing.slice(0, 5).join(", ")}. Reconnectez-vous et recommencez pour les inclure.`);
      else toast(`Sauvegarde créée : ${plural(r.books, "livre")}, ${plural(r.covers, "couverture")}`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  };
  const p = incoming?.plan;
  return (
    <section id="sauvegarde">
      <h2>Sauvegardes</h2>
      <p className="hint">La synchronisation n’est pas une sauvegarde : une suppression se propage partout. Gardez de temps en temps une archive dans iCloud Drive ou sur votre ordinateur. Elle contient toutes vos données et vos couvertures personnelles.</p>
      <div className="row"><Button kind="primary" icon="download" disabled={!!busy} onClick={() => void exporting()}>{busy || "Exporter la bibliothèque"}</Button>
        <label className="btn btn-plain">Restaurer une sauvegarde<input type="file" accept=".zip,application/zip" className="visually-hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setError(""); try { await open(parseBackup(new Uint8Array(await f.arrayBuffer())), f.name); } catch (x) { setError((x as Error).message); } }} /></label></div>
      {legacy && <div className="legacy"><p>L’ancienne version de l’application a laissé <b>{plural(legacy.books.length, "livre")}</b> sur cet appareil.</p><Button onClick={() => void open(legacy, "l’ancienne version")}>Les reprendre ici</Button></div>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {incoming && p && (
        <Sheet title="Avant de restaurer" onClose={() => setIncoming(null)} footer={<><Button onClick={() => setIncoming(null)}>Annuler</Button><Button kind="primary" disabled={!!busy} onClick={async () => { setBusy("Restauration…"); try { await applyImport(incoming.backup, mode); toast(`Restauration terminée : ${plural(p.added.length + (mode === "keep" ? p.duplicates.length : 0), "livre ajouté", "livres ajoutés")}`); setIncoming(null); } catch (e) { setError((e as Error).message); setIncoming(null); } finally { setBusy(""); } }}>{busy || "Restaurer"}</Button></>}>
          <p>Source : {incoming.from}, du {formatDate(isoDate(new Date(incoming.backup.exportedAt)))}.</p>
          <dl className="facts-list" data-testid="import-plan">
            <div><dt>Livres à ajouter</dt><dd>{p.added.length}</dd></div><div><dt>Livres déjà présents, laissés tels quels</dt><dd>{p.same.length}</dd></div><div><dt>Doublons probables</dt><dd>{p.duplicates.length}</dd></div>
            <div><dt>Couvertures à ajouter</dt><dd>{p.covers}</dd></div><div><dt>Lectures</dt><dd>{p.counts.readingSessions}</dd></div><div><dt>Critiques</dt><dd>{p.counts.reviews}</dd></div><div><dt>Notes</dt><dd>{p.counts.notes}</dd></div><div><dt>Citations</dt><dd>{p.counts.quotes}</dd></div><div><dt>Listes</dt><dd>{p.counts.lists}</dd></div><div><dt>Collections</dt><dd>{p.counts.collections}</dd></div>
          </dl>
          {p.duplicates.length > 0 && <><Segmented label="Doublons" value={mode} onChange={setMode} options={[{ value: "merge", label: "Réunir les doublons" }, { value: "keep", label: "Garder les deux" }]} /><p className="hint">{mode === "merge" ? "Les champs vides de votre fiche sont complétés, rien n’est remplacé." : "Chaque version garde sa fiche."} {p.duplicates.slice(0, 4).map((d) => d.incoming.title).join(", ")}</p></>}
          <p className="hint">Rien de ce qui est déjà dans la bibliothèque ne sera supprimé ni remplacé.</p>
        </Sheet>
      )}
    </section>
  );
}

function Trash() {
  const { trash, confirm, toast } = useApp();
  if (!trash.length) return null;
  return (
    <section>
      <h2>Corbeille</h2>
      <ul className="trash">{trash.map((b) => <li key={b.id}><Cover book={b} /><span><strong>{b.title}</strong><small>Retiré le {formatDate(b.trashedAt)}</small></span><Button onClick={() => void untrashBook(b.id)}>Remettre</Button><Button kind="danger" onClick={async () => { if (await confirm(`Supprimer définitivement « ${b.title} », avec ses lectures, critiques, notes et citations, sur tous vos appareils ?`, "Supprimer définitivement")) { await purgeBook(b.id); toast("Livre supprimé définitivement"); } }}>Supprimer</Button></li>)}</ul>
    </section>
  );
}

function Account() {
  const { email, confirm, toast, engine } = useApp();
  const [form, setForm] = useState(false);
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const leave = async () => {
    const n = await local().outbox.count() + await local().coverOps.count();
    if (n && !(await confirm(`${plural(n, "modification n’a", "modifications n’ont")} pas encore été envoyée(s). Elles restent sur cet appareil et partiront à votre prochaine connexion ici. Se déconnecter ?`, "Se déconnecter"))) return;
    engine.stop();
    await signOut(firebase().auth);
  };
  const update = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (next.length < 8) { setError("Choisissez un mot de passe d’au moins 8 caractères."); return; }
    const user = firebase().auth.currentUser!;
    try { await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, now)); await updatePassword(user, next); setForm(false); setNow(""); setNext(""); toast("Mot de passe changé"); } catch (x) { setError(authMessage(x)); }
  };
  return (
    <section>
      <h2>Compte</h2>
      <p>{email}</p>
      <div className="row"><Button onClick={() => setForm(!form)}>Changer le mot de passe</Button><Button onClick={() => void leave()}>Se déconnecter</Button></div>
      {form && <form className="stack-form" onSubmit={update}><input type="email" autoComplete="username" value={email} readOnly hidden /><Field label="Mot de passe actuel"><input className="input" type="password" autoComplete="current-password" required value={now} onChange={(e) => setNow(e.target.value)} /></Field><Field label="Nouveau mot de passe"><input className="input" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} /></Field>{error && <p role="alert" className="form-error">{error}</p>}<Button kind="primary" type="submit">Changer</Button></form>}
      <p className="hint">Vos données restent sur cet appareil après la déconnexion, pour ne rien perdre de ce qui n’était pas envoyé. Sur un appareil partagé, effacez aussi les données du site dans le navigateur.</p>
    </section>
  );
}
