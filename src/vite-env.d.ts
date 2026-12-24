/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />
interface ImportMetaEnv {
  readonly VITE_FIREBASE_CONFIG?: string;
  readonly VITE_GOOGLE_BOOKS_KEY?: string;
  readonly VITE_EMULATOR?: string;
}
