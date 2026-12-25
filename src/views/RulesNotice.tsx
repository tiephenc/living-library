import { useEffect, useState } from "react";
import { DENIED, type SyncEngine, type SyncStatus } from "../data/sync";
import { firebase } from "../data/firebase";
import { Icon } from "../ui/icons";
import { Button, Sheet } from "../ui/kit";

const RULES = "https://raw.githubusercontent.com/tiephenc/living-library/main/firestore.rules";

/** À garder monté : l'essai relancé depuis la fenêtre efface l'erreur, donc le bandeau, avant de connaître la réponse.
 * Panne de synchronisation. Un refus du serveur se règle en publiant les règles : le bandeau y mène. */
export function SyncProblem({ status, engine }: { status: SyncStatus; engine: SyncEngine }) {
  const [open, setOpen] = useState(false), message = status.state === "error" ? status.message : undefined, denied = message === DENIED;
  return (
    <>
      {message && <div className="banner banner-error" role="alert"><Icon name="alert" size={18} /><span>{denied ? "Vos ajouts sont gardés ici, mais pas encore synchronisés." : message}{denied && <button type="button" className="inline-btn" onClick={() => setOpen(true)}>Terminer le réglage</button>}</span></div>}
      {open && <RulesSheet engine={engine} onClose={() => setOpen(false)} />}
    </>
  );
}

function RulesSheet({ engine, onClose }: { engine: SyncEngine; onClose: () => void }) {
  const [rules, setRules] = useState<string | null>(null);
  const [state, setState] = useState<"" | "copied" | "failed" | "trying" | "refused">("");
  // Lues d'avance : Safari n'autorise la copie que pendant le geste lui-même.
  useEffect(() => { let alive = true; fetch(RULES, { cache: "no-store" }).then((r) => (r.ok ? r.text() : Promise.reject(new Error()))).then((x) => alive && setRules(x)).catch(() => alive && setState("failed")); return () => { alive = false; }; }, []);
  const copy = () => { if (rules) navigator.clipboard.writeText(rules).then(() => setState("copied"), () => setState("failed")); };
  const retry = async () => {
    setState("trying");
    await engine.retry().catch(() => {});
    if (engine.status.message === DENIED) setState("refused"); else onClose();
  };
  return (
    <Sheet title="Activer la synchronisation" onClose={onClose} footer={<Button kind="primary" icon="rotate" disabled={state === "trying"} onClick={() => void retry()}>{state === "trying" ? "Essai en cours…" : "C’est publié, réessayer"}</Button>}>
      <p>Rien n’est perdu. Le serveur attend seulement la nouvelle version de ses règles, à publier une fois dans la console Firebase.</p>
      <ol className="rules-steps">
        <li><p>Copiez les règles.</p><Button icon={state === "copied" ? "check" : "list"} disabled={!rules} onClick={copy}>{state === "copied" ? "Règles copiées" : "Copier les règles"}</Button></li>
        <li><p>Ouvrez la console. Dans l’éditeur, sélectionnez tout l’ancien texte, collez, puis touchez <b>Publier</b>.</p><a className="btn btn-plain" href={`https://console.firebase.google.com/project/${firebase().store.app.options.projectId}/firestore/rules`} target="_blank" rel="noreferrer"><Icon name="link" />Ouvrir la console</a></li>
        <li><p>Revenez ici et réessayez. La console met parfois une minute à appliquer la nouvelle version.</p></li>
      </ol>
      <div aria-live="polite">{state === "failed" && <p className="form-error">La copie n’a pas marché. <a href={RULES} target="_blank" rel="noreferrer">Ouvrir le texte des règles</a> pour le copier à la main.</p>}{state === "refused" && <p className="form-error">Le serveur refuse encore. Attendez une minute, puis réessayez.</p>}</div>
    </Sheet>
  );
}
