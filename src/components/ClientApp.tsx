"use client";

import dynamic from "next/dynamic";

// Application « local-first » : tout le rendu se fait dans le navigateur.
const Shell = dynamic(() => import("./Shell"), {
  ssr: false,
  loading: () => (
    <div className="grid min-h-dvh place-items-center">
      <p className="serif animate-pulse text-lg italic text-cream/70">On ouvre les volets…</p>
    </div>
  ),
});

export default function ClientApp() {
  return <Shell />;
}
