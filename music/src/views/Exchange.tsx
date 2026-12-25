import { useEffect, useRef, useState } from "react";
import { isoDate, plural } from "../../../src/domain/text";
import { download } from "../../../src/data/backup";
import { AutoText, Button, Field, PageHead, Sheet } from "../../../src/ui/kit";
import { savePrefs } from "../data/actions";
import { CatalogError, discogsProfile } from "../data/catalog";
import { apply, fromDiscogs, inventory, parseFile, plan, type Incoming } from "../data/exchange";
import { refreshAll } from "../data/refresh";
import { useMusic } from "../store";

const problem = (e: unknown) => (e instanceof CatalogError ? e.status === 404 ? "Ce profil Discogs n’existe pas. Vérifiez le pseudo." : e.status === 401 || e.status === 403 ? "Discogs refuse l’accès. Vérifiez le jeton, et qu’il vient bien de ce compte si la collection est privée." : `Discogs a répondu par une erreur (${e.status}). Réessayez dans une minute.` : "Discogs ne répond pas. Vérifiez la connexion, puis réessayez.");

export default function Exchange() {
  const c = useMusic(), { prefs, albums, records, toast } = c;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [incoming, setIncoming] = useState<{ service: string; items: Incoming[] } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; unknown: number; running: boolean } | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const fetchProfile = async () => {
    if (!prefs.discogsUser) return;
    setError(""); setBusy("Lecture du profil…");
    try { const items = fromDiscogs(await discogsProfile(prefs.discogsUser, prefs.discogsToken, (n) => setBusy(`${plural(n, "disque lu", "disques lus")}…`))); if (items.length) setIncoming({ service: "Discogs", items }); else setError("Ce profil ne montre aucun disque."); }
    catch (e) { setError(problem(e)); } finally { setBusy(null); }
  };
  const read = async (file: File) => { setError(""); try { setIncoming(parseFile(await file.text())); } catch (e) { setError((e as Error).message); } };
  const waiting = albums.filter((a) => a.refreshedAt === null);
  const complete = async () => {
    const ids = waiting.map((a) => a.id), ctl = (stop.current = new AbortController()), end = (x: object) => setProgress((p) => p && { ...p, ...x, running: false });
    setError(""); setProgress({ done: 0, total: ids.length, unknown: 0, running: true });
    try { await refreshAll(ids, ctl.signal, (done, unknown) => setProgress({ done, total: ids.length, unknown, running: true })); end({}); } catch (e) { setError((e as Error).message); end({}); }
  };
  return (
    <div className="settings">
      <PageHead title="Discogs et imports" note="Reprendre ce que vous avez déjà noté ailleurs" />
      {error && <p role="alert" className="form-error">{error}</p>}
      <section><h2>Votre profil Discogs</h2><p className="hint">Discogs demande un jeton personnel, gratuit : ouvrez <a href="https://www.discogs.com/settings/developers" target="_blank" rel="noreferrer">vos réglages Discogs</a>, choisissez « Generate new token » et collez-le ici. Sans jeton, passez par un fichier. Vos disques et votre liste de recherche sont lus, rien n’est modifié chez Discogs.</p>
        <Field label="Pseudo Discogs"><AutoText multiline={false} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} value={prefs.discogsUser ?? ""} onSave={(x) => savePrefs({ discogsUser: x.trim() || null })} /></Field>
        <Field label="Jeton Discogs" hint="Il suit vos appareils et reste exclu des sauvegardes."><AutoText multiline={false} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={200} value={prefs.discogsToken ?? ""} onSave={(x) => savePrefs({ discogsToken: x.trim() || null })} /></Field>
        <Button kind="primary" icon="download" disabled={!prefs.discogsUser || !prefs.discogsToken || !!busy} onClick={() => void fetchProfile()}>{busy ?? "Lire mon profil"}</Button></section>
      <section><h2>Un fichier</h2><p className="hint">Export de collection ou de liste de recherche Discogs, ou export Rate Your Music : un fichier CSV dans les trois cas.</p>
        <label className="btn btn-plain">Choisir un fichier CSV<input type="file" accept=".csv,text/csv,text/plain" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void read(f); }} /></label></section>
      {(waiting.length > 0 || progress) && <section className="legacy" role="status"><div><h3>{waiting.length ? `${plural(waiting.length, "fiche attend", "fiches attendent")} sa pochette et ses titres` : "Toutes les fiches ont été traitées"}</h3>
        <p className="hint">{waiting.length ? `MusicBrainz limite la cadence : comptez environ ${plural(Math.max(1, Math.round((waiting.length * 4.6) / 60)), "minute")}. Gardez cette page ouverte ; vous pourrez reprendre plus tard.` : progress && progress.unknown > 0 ? `${plural(progress.unknown, "album n’a", "albums n’ont")} pas été reconnus par MusicBrainz. Vous pouvez les compléter à la main.` : ""}</p></div>
        {progress?.running ? <><Button onClick={() => stop.current?.abort()}>Arrêter</Button><progress max={progress.total} value={progress.done} aria-label="Fiches complétées" /></> : waiting.length > 0 && <Button kind="primary" onClick={() => void complete()}>Compléter</Button>}</section>}
      {records.length > 0 && <section><h2>Inventaire</h2><p className="hint">Vos disques dans un tableau, avec pressages, états et prix payés. Utile pour une assurance.</p><Button icon="download" onClick={() => { download(`\uFEFF${inventory(c)}`, `vinyles-${isoDate()}.csv`, "text/csv"); toast("Inventaire créé"); }}>Télécharger l’inventaire</Button></section>}
      <p className="hint">This application uses Discogs’ API but is not affiliated with, sponsored or endorsed by Discogs.</p>
      {incoming && <Review {...incoming} onClose={() => setIncoming(null)} />}
    </div>
  );
}

function Review({ service, items, onClose }: { service: string; items: Incoming[]; onClose: () => void }) {
  const c = useMusic();
  // Le bilan est figé à l'ouverture : il doit rester celui qui a été montré.
  const [p] = useState(() => plan(items, c));
  const [busy, setBusy] = useState(false);
  const owned = p.records.filter((r) => r.state === "owned").length, wanted = p.records.length - owned, nothing = !p.albums.length && !p.records.length && !p.ratings.length;
  const go = async () => { setBusy(true); await apply(p); c.toast(`${service} : ${plural(p.albums.length, "album ajouté", "albums ajoutés")}`); onClose(); };
  return (
    <Sheet title={`Import ${service}`} onClose={onClose} footer={nothing ? <Button kind="primary" onClick={onClose}>Fermer</Button> : <><Button onClick={onClose}>Annuler</Button><Button kind="primary" disabled={busy} onClick={() => void go()}>{busy ? "Import…" : "Importer"}</Button></>}>
      {nothing ? <p>Tout est déjà dans votre collection.</p> : <dl className="facts-list">{([["Nouveaux albums", p.albums.length], ["Disques pour la collection", owned], ["Disques recherchés", wanted], ["Critiques", p.listens.length], ["Notes ajoutées à des albums présents", p.ratings.length], ["Déjà là, laissés tels quels", p.known]] as const).filter(([, n]) => n > 0).map(([k, n]) => <div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}</dl>}
      {!nothing && <p className="hint">Vos notes et vos fiches actuelles ne sont jamais remplacées. Les pochettes et les titres arrivent ensuite, avec « Compléter ».</p>}
    </Sheet>
  );
}
