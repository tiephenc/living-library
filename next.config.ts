import type { NextConfig } from "next";

// STATIC_EXPORT=1 produit le site statique pour GitHub Pages (voir scripts/build-pages.mjs).
// La route de santé (route.ts) est exclue de l'export grâce à pageExtensions.
const isStatic = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = isStatic
  ? {
      output: "export",
      basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
      pageExtensions: ["tsx"],
      images: { unoptimized: true },
    }
  : {};

export default nextConfig;
