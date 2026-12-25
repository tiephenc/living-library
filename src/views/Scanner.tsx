import { useEffect, useRef, useState } from "react";
import { cleanIsbn, isValidIsbn } from "../domain/isbn";
import { Button } from "../ui/kit";

/** Lecture des codes EAN-13 dans le navigateur (ZXing, chargé à la demande : Safari n'offre pas de détecteur natif). */
const ISBN: Codes = { valid: isValidIsbn, clean: cleanIsbn, name: "ISBN", the: "l’ISBN", where: "du dos du livre", wrong: "Cet ISBN n’est pas valide. Il compte 10 ou 13 chiffres." };
export interface Codes { valid: (s: string) => boolean; clean: (s: string) => string; name: string; the: string; where: string; wrong: string }
export default function Scanner({ onIsbn, codes = ISBN }: { onIsbn: (code: string) => void; codes?: Codes }) {
  const { valid, clean, name, the, where, wrong } = codes;
  const video = useRef<HTMLVideoElement>(null);
  const done = useRef(onIsbn);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [manual, setManual] = useState("");
  useEffect(() => { done.current = onIsbn; });

  useEffect(() => {
    let stop: (() => void) | undefined, cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
      const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
      if (cancelled) return;
      let found = false;
      const controls = await new BrowserMultiFormatOneDReader(undefined, { delayBetweenScanAttempts: 120 }).decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }, video.current!, (result) => {
          const text = result?.getText();
          if (!found && text && valid(text)) { found = true; done.current(clean(text)); }
        });
      if (cancelled) controls.stop(); else { stop = () => controls.stop(); setReady(true); }
    })().catch((e) => {
      if (!cancelled) setError(e?.name === "NotAllowedError" ? `L’accès à la caméra est refusé. Autorisez-le dans les réglages du navigateur, prenez une photo, ou tapez ${the}.` : `La caméra n’est pas disponible. Prenez une photo du code-barres, ou tapez ${the}.`);
    });
    return () => { cancelled = true; stop?.(); };
  }, []);

  const photo = async (file: File) => {
    setError("");
    const url = URL.createObjectURL(file);
    try {
      const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
      const text = (await new BrowserMultiFormatOneDReader().decodeFromImageUrl(url)).getText();
      if (!valid(text)) throw new Error();
      done.current(clean(text));
    } catch { setError("Aucun code lisible sur cette photo. Cadrez le code-barres de près et à plat, ou tapez les chiffres."); } finally { URL.revokeObjectURL(url); }
  };
  return (
    <div className="scanner">
      {!error && <div className="scanner-view"><video ref={video} muted playsInline /><span className="scanner-frame" />{!ready && <p>Ouverture de la caméra…</p>}</div>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <p className="hint">Placez le code-barres {where} dans le cadre.</p>
      <form className="input-row" onSubmit={(e) => { e.preventDefault(); if (valid(manual)) onIsbn(clean(manual)); else setError(wrong); }}>
        <input className="input" inputMode="numeric" aria-label={name} placeholder={`ou taper ${the}`} value={manual} onChange={(e) => setManual(e.target.value)} /><Button type="submit">Chercher</Button>
      </form>
      <label className="btn btn-plain">Photographier le code-barres<input type="file" accept="image/*" capture="environment" className="visually-hidden" onChange={(e) => e.target.files?.[0] && void photo(e.target.files[0])} /></label>
    </div>
  );
}
