import { useEffect, useRef, useState } from "react";
import { cleanIsbn, isValidIsbn } from "../domain/isbn";
import { Button } from "../ui/kit";

/** Lecture des codes EAN-13 dans le navigateur (ZXing, chargé à la demande : Safari n'offre pas de détecteur natif). */
export default function Scanner({ onIsbn }: { onIsbn: (isbn: string) => void }) {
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
          if (!found && text && isValidIsbn(text)) { found = true; done.current(cleanIsbn(text)); }
        });
      if (cancelled) controls.stop(); else { stop = () => controls.stop(); setReady(true); }
    })().catch((e) => {
      if (!cancelled) setError(e?.name === "NotAllowedError" ? "L’accès à la caméra est refusé. Autorisez-le dans les réglages du navigateur, prenez une photo, ou tapez l’ISBN." : "La caméra n’est pas disponible. Prenez une photo du code-barres, ou tapez l’ISBN.");
    });
    return () => { cancelled = true; stop?.(); };
  }, []);

  const photo = async (file: File) => {
    setError("");
    const url = URL.createObjectURL(file);
    try {
      const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
      const text = (await new BrowserMultiFormatOneDReader().decodeFromImageUrl(url)).getText();
      if (!isValidIsbn(text)) throw new Error();
      done.current(cleanIsbn(text));
    } catch { setError("Aucun ISBN lisible sur cette photo. Cadrez le code-barres de près et à plat, ou tapez les chiffres."); } finally { URL.revokeObjectURL(url); }
  };
  return (
    <div className="scanner">
      {!error && <div className="scanner-view"><video ref={video} muted playsInline /><span className="scanner-frame" />{!ready && <p>Ouverture de la caméra…</p>}</div>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <p className="hint">Placez le code-barres du dos du livre dans le cadre.</p>
      <form className="input-row" onSubmit={(e) => { e.preventDefault(); if (isValidIsbn(manual)) onIsbn(cleanIsbn(manual)); else setError("Cet ISBN n’est pas valide. Il compte 10 ou 13 chiffres."); }}>
        <input className="input" inputMode="numeric" aria-label="ISBN" placeholder="ou taper l’ISBN" value={manual} onChange={(e) => setManual(e.target.value)} /><Button type="submit">Chercher</Button>
      </form>
      <label className="btn btn-plain">Photographier le code-barres<input type="file" accept="image/*" capture="environment" className="visually-hidden" onChange={(e) => e.target.files?.[0] && void photo(e.target.files[0])} /></label>
    </div>
  );
}
