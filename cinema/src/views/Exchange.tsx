import { useEffect, useMemo, useRef, useState } from "react";
import type { Service } from "../../../src/domain/screen";
import { isoDate, plural } from "../../../src/domain/text";
import { download } from "../../../src/data/backup";
import { AutoText, Button, Field, PageHead, Sheet } from "../../../src/ui/kit";
import { savePrefs } from "../data/actions";
import { apply, markSent, plan, read, toBingers, toLetterboxd, type Incoming, type Outgoing, type Plan } from "../data/exchange";
import { feedAvailable, loadFeed, sameUser, syncFeed } from "../data/feed";
import { incomplete, refreshAll } from "../data/refresh";
import { useCinema } from "../store";

const NAMES: Record<Service, string> = { letterboxd: "Letterboxd", bingers: "Bingers" };

const Import = ({ service, onFile }: { service: Service; onFile: (f: File) => Promise<void> }) => <label className="btn btn-plain">Importer l’export {NAMES[service]}<input type="file" accept=".zip,.csv,application/zip,text/csv" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onFile(f); }} /></label>;

export default function Exchange() {
  const c = useCinema(), { prefs, toast } = c;
  const [incoming, setIncoming] = useState<{ data: Incoming; plan: Plan; from: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState<{ service: Service; out: Outgoing } | null>(null);
  const [feedUser, setFeedUser] = useState<string | null>(null);
  useEffect(() => { void loadFeed().then((f) => setFeedUser(f?.user ?? null)).catch(() => {}); }, []);
  const lb = useMemo(() => toLetterboxd(c), [c.titles, c.viewings]), bg = useMemo(() => toBingers(c), [c.titles, c.viewings]);

  const open = async (file: File) => {
    setError("");
    try { const data = read(new Uint8Array(await file.arrayBuffer()), file.name); setIncoming({ data, from: file.name, plan: await plan(data) }); } catch (e) { setError((e as Error).message); }
  };
  const confirm = async () => {
    setBusy(true);
    try { await apply(await plan(incoming!.data), incoming!.data.service); toast(`Import de ${NAMES[incoming!.data.service]} terminé`); } catch (e) { setError((e as Error).message); }
    setBusy(false); setIncoming(null);
  };
  const send = (service: Service) => {
    if (service === "letterboxd") for (const f of lb.files) download(f.text, f.name, "text/csv");
    else download(bg.zip as BlobPart, `living-cinema-pour-bingers-${isoDate()}.zip`, "application/zip");
    setSending({ service, out: service === "letterboxd" ? lb : bg });
  };
  const linked = feedUser && sameUser(prefs.letterboxdUser, feedUser);
  const p = incoming?.plan;
  return (
    <div className="settings">
      <PageHead title="Letterboxd et Bingers" note="Ce qui entre, ce qui sort" />
      {error && <p role="alert" className="form-error">{error}</p>}
      <Completion />
      <section>
        <h2>Letterboxd</h2>
        {feedAvailable && <>
          <Field label="Pseudo Letterboxd"><AutoText multiline={false} autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={60} value={prefs.letterboxdUser ?? ""} onSave={(x) => savePrefs({ letterboxdUser: x.trim() || null })} /></Field>
          <p className="hint" role="status">{linked ? `Relié : les films consignés par ${feedUser} arrivent ici tout seuls, dans l’heure environ.` : feedUser ? `Le journal relevé est celui de ${feedUser}. Écrivez ce pseudo pour le relier à votre collection.` : "Le journal Letterboxd n’a pas encore été relevé. Il l’est toutes les heures."}</p>
          {linked && <Button icon="rotate" disabled={busy} onClick={async () => { setBusy(true); try { const n = await syncFeed(prefs.letterboxdUser!); toast(n ? `${plural(n, "visionnage ajouté", "visionnages ajoutés")}` : "Déjà à jour"); } catch { setError("Le journal Letterboxd n’a pas pu être lu. Réessayez dans un moment."); } setBusy(false); }}>Relever maintenant</Button>}
        </>}
        <h3>De Letterboxd vers ici</h3>
        <p className="hint">Pour tout reprendre d’un coup, watchlist et listes comprises : sur <a href="https://letterboxd.com/settings/data/" target="_blank" rel="noreferrer">letterboxd.com</a>, « Export your data », puis choisissez ici le fichier .zip reçu.</p>
        <Import service="letterboxd" onFile={open} />
        <h3>D’ici vers Letterboxd</h3>
        <p className="hint">Letterboxd n’ouvre pas son accès automatique aux projets personnels. Le site prépare un fichier avec vos seules nouveautés ; vous le déposez sur leur page d’import.</p>
        <Button icon="upload" kind={lb.count ? "primary" : "plain"} disabled={!lb.count} onClick={() => send("letterboxd")}>{lb.count ? `Préparer ${plural(lb.count, "nouveauté")}` : "Rien de nouveau à envoyer"}</Button>
      </section>
      <section>
        <h2>Bingers</h2>
        <h3>De Bingers vers ici</h3>
        <p className="hint">Dans Bingers, ouvrez les réglages et exportez vos données. Choisissez ici le .zip obtenu. Vous pouvez recommencer quand vous voulez : seules les nouveautés sont ajoutées.</p>
        <Import service="bingers" onFile={open} />
        <h3>D’ici vers Bingers</h3>
        <p className="hint">Le fichier suit le format de Trakt, que Bingers sait importer. Bingers ajoute ce qui lui manque, mais ne remplace pas une note déjà donnée chez lui.</p>
        <Button icon="upload" kind={bg.count ? "primary" : "plain"} disabled={!bg.count} onClick={() => send("bingers")}>{bg.count ? `Préparer ${plural(bg.count, "nouveauté")}` : "Rien de nouveau à envoyer"}</Button>
      </section>
      {incoming && p && (
        <Sheet title={`Import de ${NAMES[incoming.data.service]}`} onClose={() => setIncoming(null)} footer={<><Button onClick={() => setIncoming(null)}>Annuler</Button><Button kind="primary" disabled={busy} onClick={() => void confirm()}>{busy ? "Import…" : "Importer"}</Button></>}>
          <p>Source : {incoming.from}</p>
          <dl className="facts-list" data-testid="plan">
            <div><dt>Titres à ajouter</dt><dd>{p.add.length}</dd></div><div><dt>Fiches à compléter</dt><dd>{p.update.filter((u) => Object.keys(u.patch).some((k) => k !== "known")).length}</dd></div>
            <div><dt>Visionnages à ajouter</dt><dd>{p.viewings.length}</dd></div><div><dt>Épisodes à cocher</dt><dd>{p.episodes}</dd></div><div><dt>Listes</dt><dd>{p.lists.length}</dd></div>
          </dl>
          {incoming.data.notes.map((n) => <p key={n} className="hint">{n}</p>)}
          <p className="hint">Rien de ce qui est déjà dans la collection ne sera supprimé, ni vos notes remplacées.</p>
        </Sheet>
      )}
      {sending && (
        <Sheet title={`Déposer sur ${NAMES[sending.service]}`} onClose={() => setSending(null)} footer={<><Button onClick={() => setSending(null)}>Plus tard</Button><Button kind="primary" onClick={async () => { await markSent(sending.out, sending.service); setSending(null); toast("Noté : seules les prochaines nouveautés seront préparées"); }}>C’est importé</Button></>}>
          {sending.service === "letterboxd" ? <ol className="steps">
            {lb.files.some((f) => f.name.includes("vus")) && <li>Ouvrez <a href="https://letterboxd.com/import/" target="_blank" rel="noreferrer">letterboxd.com/import</a> et déposez <b>letterboxd-films-vus.csv</b>.</li>}
            {lb.files.some((f) => f.name.includes("watchlist")) && <li>Ouvrez <a href="https://letterboxd.com/watchlist/" target="_blank" rel="noreferrer">votre watchlist</a>, choisissez l’import, puis <b>letterboxd-watchlist.csv</b>. Ne le mélangez pas aux films vus.</li>}
          </ol> : <ol className="steps"><li>Ouvrez <a href="https://bingers.app/import" target="_blank" rel="noreferrer">bingers.app/import</a> et connectez-vous à votre compte.</li><li>Déposez le fichier .zip téléchargé, sans l’ouvrir : il est reconnu comme un export Trakt.</li></ol>}
          <p className="hint">Touchez « C’est importé » seulement une fois l’import réussi. Sinon, ces nouveautés resteront à préparer.</p>
        </Sheet>
      )}
    </div>
  );
}

/** Un import n'apporte que des titres : affiches, durées et saisons viennent ensuite du catalogue. */
function Completion() {
  const { titles, prefs } = useCinema();
  const todo = titles.filter((t) => incomplete(t, prefs.tmdbKey));
  const [state, setState] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  if (!todo.length && !state && !message) return null;
  const run = async () => {
    const c = (stop.current = new AbortController()), total = todo.length;
    setMessage(""); setState({ done: 0, total });
    try { const r = await refreshAll(todo, prefs.tmdbKey, c.signal, (done) => setState({ done, total })); setMessage(`${plural(r.done, "fiche traitée", "fiches traitées")}${r.unknown ? `, dont ${r.unknown} inconnue(s) des catalogues` : ""}.`); } catch (e) { setMessage((e as Error).message); }
    setState(null);
  };
  return (
    <section className="legacy">
      {state ? <><p role="status">Fiches complétées : {state.done} sur {state.total}. Gardez cette page ouverte.</p><Button onClick={() => stop.current?.abort()}>Arrêter</Button><progress max={state.total} value={state.done} aria-label="Fiches complétées" /></>
        : <><p role="status">{message || `${plural(todo.length, "fiche attend", "fiches attendent")} affiche, durée et générique.`}</p>{todo.length > 0 && <Button kind="primary" onClick={() => void run()}>Compléter</Button>}</>}
    </section>
  );
}
