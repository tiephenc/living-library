import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";

/** The Living Records : troisième application du dépôt, publiée dans le sous-dossier « music/ » de la première. */
const base = `/${(process.env.BASE_PATH ?? "").replace(/^\/|\/$/g, "")}/music/`.replace("//", "/");

export default defineConfig({
  root: resolve(import.meta.dirname, "music"),
  envDir: import.meta.dirname,
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "The Living Records", short_name: "Living Records", description: "Albums, notes, journal d’écoute et collection de vinyles.",
        lang: "fr", start_url: ".", scope: ".", id: "living-records", display: "standalone", orientation: "any",
        background_color: "#14323a", theme_color: "#14323a", categories: ["music", "lifestyle"],
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "index.html",
        cacheId: "living-records",
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 3_000_000,
        runtimeCaching: [{
          urlPattern: ({ url, request }) => request.destination === "image" && /^coverartarchive\.org$/.test(url.hostname),
          handler: "CacheFirst",
          options: { cacheName: "pochettes", expiration: { maxEntries: 400, maxAgeSeconds: 90 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } },
        }],
      },
    }),
  ],
  build: {
    target: "es2022",
    emptyOutDir: true,
    rollupOptions: { output: { manualChunks: (id: string) => (/node_modules\/(@firebase|firebase|idb)\//.test(id) ? "firebase" : undefined) } },
  },
});
