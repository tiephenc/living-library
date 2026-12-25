import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

// BASE_PATH est fourni par GitHub Actions (« /living-library/ ») ; « / » en développement.
const base = `/${(process.env.BASE_PATH ?? "").replace(/^\/|\/$/g, "")}/`.replace("//", "/");

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "The Living Library", short_name: "Living Library", description: "Bibliothèque personnelle, journal de lecture et carnet.",
        lang: "fr", start_url: ".", scope: ".", id: "living-library", display: "standalone", orientation: "any",
        background_color: "#1d3527", theme_color: "#1d3527", categories: ["books", "lifestyle"],
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "index.html",
        // Les applications jumelles vivent dans des sous-dossiers, chacune avec son propre service worker.
        navigateFallbackDenylist: [/\/(cinema|music)(\/|$)/],
        // Pas de `cleanupOutdatedCaches` : Workbox cherche les caches par préfixe d'adresse et viderait ceux de « cinema/ » et « music/ ».
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 3_000_000,
        runtimeCaching: [{
          // Couvertures des catalogues déjà vues : gardées par le navigateur, jamais envoyées à Firestore.
          // Seulement les balises <img> : une copie de couverture (fetch) a besoin d'une réponse lisible, pas de celle du cache.
          urlPattern: ({ url, request }) => request.destination === "image" && (/(^|\.)covers\.openlibrary\.org$|^books\.google\./.test(url.hostname) || (url.hostname === "inventaire.io" && url.pathname.startsWith("/img/"))),
          handler: "CacheFirst",
          options: { cacheName: "couvertures-catalogues", expiration: { maxEntries: 300, maxAgeSeconds: 90 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } },
        }],
      },
    }),
  ],
  build: {
    target: "es2022",
    rollupOptions: { output: { manualChunks: (id: string) => (/node_modules\/(@firebase|firebase|idb)\//.test(id) ? "firebase" : undefined) } },
  },
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" } },
      { test: { name: "rules", include: ["tests/rules/**/*.test.ts"], environment: "node", testTimeout: 20_000, hookTimeout: 30_000 } },
    ],
  },
});
