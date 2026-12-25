import { useState, type ReactNode } from "react";
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { firebase } from "../data/firebase";
import { Button, Field } from "../ui/kit";
import { Plant } from "../ui/flora";
import { Mark } from "../ui/mark";

export function authMessage(e: unknown): string {
  switch ((e as { code?: string }).code) {
    case "auth/invalid-credential": case "auth/wrong-password": case "auth/user-not-found": return "Adresse ou mot de passe incorrect.";
    case "auth/email-already-in-use": return "Un compte existe déjà avec cette adresse. Connectez-vous.";
    case "auth/weak-password": case "auth/password-does-not-meet-requirements": return "Choisissez un mot de passe d’au moins 8 caractères.";
    case "auth/invalid-email": return "Cette adresse ne semble pas valide.";
    case "auth/too-many-requests": return "Trop d’essais. Patientez quelques minutes, ou réinitialisez le mot de passe.";
    case "auth/network-request-failed": return "Pas de connexion. Réessayez une fois en ligne.";
    case "auth/operation-not-allowed": return "La connexion par e-mail n’est pas activée dans la console Firebase (Authentication > Méthode de connexion).";
    case "auth/admin-restricted-operation": return "La création de compte est fermée sur cette bibliothèque.";
    case "auth/requires-recent-login": return "Par sécurité, déconnectez-vous puis reconnectez-vous avant cette opération.";
    default: return `La connexion a échoué (${(e as { code?: string }).code ?? "erreur inconnue"}).`;
  }
}

function Plate() {
  return (
    <div className="auth-plate" aria-hidden="true">
      <svg viewBox="0 0 600 900" preserveAspectRatio="xMidYMid slice">
        <circle cx="330" cy="330" r="150" fill="var(--j-sun)" />
        <Plant name="palm" x={330} y={900} rotate={-6} scale={3} fill="var(--j-3)" />
        <Plant name="banana" x={90} y={960} rotate={-22} scale={3.200} fill="var(--j-2)" />
        <Plant name="banana" x={520} y={980} rotate={16} scale={2.900} flip fill="var(--j-2)" />
        <Plant name="monstera" x={120} y={880} rotate={24} scale={1.800} fill="var(--j-1)" />
        <Plant name="fern" x={420} y={940} rotate={10} scale={2.400} fill="var(--j-1)" />
        <Plant name="monstera" x={560} y={760} rotate={-38} scale={1.500} fill="var(--j-0)" />
        <Plant name="fern" x={-10} y={120} rotate={128} scale={1.900} fill="var(--j-0)" />
        <Plant name="palm" x={620} y={-30} rotate={214} scale={2} fill="var(--j-0)" />
      </svg>
    </div>
  );
}

export interface Brand { mark: ReactNode; name: ReactNode; enter: string; found: string }
const LIBRARY_BRAND: Brand = { mark: <Mark size={46} />, name: <>The Living<br />Library</>, enter: "Entrer dans la bibliothèque", found: "Fonder votre bibliothèque" };
export default function AuthView({ brand = LIBRARY_BRAND, note }: { brand?: Brand; note?: string }) {
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const swap = (m: typeof mode) => { setMode(m); setError(""); setInfo(""); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setInfo("");
    if (mode === "up" && password.length < 8) { setError("Choisissez un mot de passe d’au moins 8 caractères."); return; }
    setBusy(true);
    const { auth } = firebase();
    try {
      if (mode === "in") await signInWithEmailAndPassword(auth, email.trim(), password);
      else if (mode === "up") await createUserWithEmailAndPassword(auth, email.trim(), password);
      else {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo("Si un compte existe à cette adresse, un message vient de partir. Pensez à regarder dans les indésirables.");
      }
    } catch (err) { setError(authMessage(err)); } finally { setBusy(false); }
  };

  return (
    <main className="auth">
      <Plate />
      <div className="auth-panel">
        <div className="auth-logo">{brand.mark}<p className="wordmark">{brand.name}</p></div>
        <form onSubmit={submit}>
          <h1>{mode === "in" ? brand.enter : mode === "up" ? brand.found : "Mot de passe oublié"}</h1>
          {note && mode !== "reset" && <p className="hint">{note}</p>}
          <Field label="Adresse e-mail"><input className="input" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {mode !== "reset" && (
            <Field label="Mot de passe" hint={mode === "up" ? "8 caractères au minimum." : undefined}>
              <span className="input-row">
                <input className="input" type={show ? "text" : "password"} autoComplete={mode === "in" ? "current-password" : "new-password"} required value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="inline-btn" onClick={() => setShow(!show)}>{show ? "Masquer" : "Afficher"}</button>
              </span>
            </Field>
          )}
          {error && <p role="alert" className="form-error">{error}</p>}
          {info && <p role="status" className="form-info">{info}</p>}
          <Button kind="primary" type="submit" disabled={busy}>{busy ? "Un instant…" : mode === "in" ? "Se connecter" : mode === "up" ? "Créer mon compte" : "Recevoir un lien"}</Button>
          <div className="auth-links">
            {mode !== "in" && <button type="button" onClick={() => swap("in")}>J’ai déjà un compte</button>}
            {mode !== "up" && <button type="button" onClick={() => swap("up")}>Créer un compte</button>}
            {mode === "in" && <button type="button" onClick={() => swap("reset")}>Mot de passe oublié</button>}
          </div>
        </form>
      </div>
    </main>
  );
}

export function NotConfigured() {
  return (
    <main className="auth">
      <Plate />
      <div className="auth-panel">
        <div className="auth-logo"><Mark size={46} /><p className="wordmark">The Living<br />Library</p></div>
        <div className="prose">
          <h1>Il manque la clé de la maison</h1>
          <p>L’application est construite, mais elle n’est reliée à aucun projet Firebase.</p>
          <p>Renseignez la variable <code>VITE_FIREBASE_CONFIG</code> comme l’explique le fichier <code>README.md</code> du dépôt, puis relancez la publication.</p>
        </div>
      </div>
    </main>
  );
}
