"use client";

import { useEffect, useRef, useState } from "react";
import { cleanIsbn, isValidIsbn } from "@/lib/domain/isbn";

/** Lecture du code-barres EAN-13 (ZXing, chargé à la demande : fonctionne aussi sur iOS). */
export default function Scanner({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const done = useRef(onIsbn);
  const [error, setError] = useState("");
  const [manual, setManual] = useState("");
  useEffect(() => { done.current = onIsbn; });

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      if (cancelled) return;
      let found = false;
      const controls = await new BrowserMultiFormatReader().decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } },
        video.current!,
        (result) => {
          const text = result?.getText();
          if (!found && text && isValidIsbn(text)) { found = true; done.current(cleanIsbn(text)); }
        },
      );
      if (cancelled) controls.stop(); else stop = () => controls.stop();
    })().catch((e) => {
      if (!cancelled) setError(e?.name === "NotAllowedError" ? "Accès à la caméra refusé. Autorisez-le dans les réglages du navigateur, ou utilisez une photo." : "Caméra indisponible sur cet appareil. Utilisez une photo ou saisissez l’ISBN.");
    });
    return () => { cancelled = true; stop?.(); };
  }, []);

  const fromPhoto = async (file: File) => {
    setError("");
    const url = URL.createObjectURL(file);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const text = (await new BrowserMultiFormatReader().decodeFromImageUrl(url)).getText();
      if (!isValidIsbn(text)) throw new Error();
      done.current(cleanIsbn(text));
    } catch {
      setError("Aucun code ISBN lisible sur cette photo. Cadrez le code-barres de près, ou saisissez les chiffres.");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {!error && (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={video} className="h-56 w-full object-cover" muted playsInline />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-20 -translate-y-1/2 rounded-xl border-2 border-brass/80" />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-brass">{error}</p>}
      <label className="btn">
        Photographier le code-barres
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => e.target.files?.[0] && fromPhoto(e.target.files[0])} />
      </label>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (isValidIsbn(manual)) onIsbn(cleanIsbn(manual)); else setError("Cet ISBN n’est pas valide (10 ou 13 chiffres)."); }}>
        <input className="input" inputMode="numeric" aria-label="ISBN" placeholder="ou saisir l’ISBN" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button className="btn btn-primary">Chercher</button>
      </form>
    </div>
  );
}
