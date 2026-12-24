import { initializeApp, type FirebaseApp } from "firebase/app";
import { browserLocalPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth, type Auth } from "firebase/auth";
import {
  connectFirestoreEmulator, initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager, type Firestore,
} from "firebase/firestore";

/**
 * Accepte la configuration Firebase Web en JSON, ou collée telle quelle depuis la console
 * (`const firebaseConfig = { apiKey: "…", … };`). Ces valeurs sont publiques par nature.
 */
export function parseConfig(raw: string | undefined): Record<string, string> | null {
  if (!raw?.trim()) return null;
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(/["']?(\w+)["']?\s*:\s*["']([^"']+)["']/g)) out[m[1]!] = m[2]!;
  return out.apiKey && out.projectId && out.appId ? out : null;
}

const EMULATOR = import.meta.env.VITE_EMULATOR === "1";
const config = EMULATOR
  ? { apiKey: "demo", projectId: "demo-living-library", appId: "demo", authDomain: "localhost" }
  : parseConfig(import.meta.env.VITE_FIREBASE_CONFIG);

export const isConfigured = config !== null;

let app: FirebaseApp | undefined, auth: Auth | undefined, store: Firestore | undefined;

export function firebase(): { auth: Auth; store: Firestore } {
  if (!config) throw new Error("Firebase n’est pas configuré");
  if (!app) {
    app = initializeApp(config);
    auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
    try {
      store = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    } catch {
      // Navigation privée ou navigateur sans IndexedDB : le cache Firestore reste en mémoire.
      store = initializeFirestore(app, { localCache: memoryLocalCache() });
    }
    if (EMULATOR) {
      connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      connectFirestoreEmulator(store, "127.0.0.1", 8080);
    }
  }
  return { auth: auth!, store: store! };
}
