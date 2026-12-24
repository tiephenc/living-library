import { createContext, useContext } from "react";
import type { Book, Library, Settings } from "@/lib/types";

export interface AppContextValue extends Library {
  /** livres actifs (hors corbeille) — `books` */
  trash: Book[];
  settings: Settings;
  toast: (message: string, action?: { label: string; run: () => void }) => void;
  openAdd: () => void;
  confirm: (message: string, confirmLabel?: string) => Promise<boolean>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("AppContext manquant");
  return value;
}

export function navigate(to: string) {
  window.location.hash = to;
}

export function haptic(ms = 8) {
  try { navigator.vibrate?.(ms); } catch { /* non pris en charge (iOS Safari) */ }
}
