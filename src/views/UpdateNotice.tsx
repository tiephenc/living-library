import { useRegisterSW } from "virtual:pwa-register/react";

/** Une nouvelle version ne s'installe jamais en pleine écriture : elle attend votre accord. */
export function UpdateNotice() {
  const { needRefresh: [need, setNeed], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && navigator.onLine) reg.update().catch(() => {}); });
    },
  });
  if (!need) return null;
  return (
    <div className="update glass" role="status">
      <span>Une nouvelle version est prête.</span>
      <button type="button" onClick={() => void updateServiceWorker(true)}>Mettre à jour</button>
      <button type="button" className="muted" onClick={() => setNeed(false)}>Plus tard</button>
    </div>
  );
}
