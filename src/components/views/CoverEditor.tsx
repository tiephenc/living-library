"use client";

import { useEffect, useRef, useState } from "react";
import type { CropParams } from "@/lib/types";
import { DEFAULT_CROP, drawCrop, loadImage } from "@/lib/images";

interface Props {
  source: Blob;
  aspect: number;
  crop: CropParams;
  onChange: (crop: CropParams) => void;
}

/** Recadrage tactile : glisser pour repositionner, curseur pour zoomer. */
export default function CoverEditor({ source, aspect, crop, onChange }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const W = 360;
  const H = Math.round(W / aspect);

  useEffect(() => {
    let alive = true;
    loadImage(source).then((i) => { if (alive) { setImg(i); setError(false); } }, () => alive && setError(true));
    return () => { alive = false; };
  }, [source]);

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx && img) drawCrop(ctx, img, W, H, crop);
  }, [img, crop, H]);

  if (error) return <p className="text-sm text-[#ffb3a1]">Cette image est illisible. Essayez un fichier JPEG ou PNG.</p>;

  return (
    <div className="flex flex-col items-center gap-2">
      <canvas
        ref={ref} width={W} height={H} tabIndex={0}
        aria-label="Aperçu de la couverture : glissez ou utilisez les flèches pour repositionner"
        className="w-48 cursor-grab touch-none rounded-lg shadow-xl active:cursor-grabbing"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const r = e.currentTarget.getBoundingClientRect();
          onChange({ ...crop, x: crop.x + (e.clientX - drag.current.x) / r.width, y: crop.y + (e.clientY - drag.current.y) / r.height });
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          const d: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] };
          const m = d[e.key];
          if (!m) return;
          e.preventDefault();
          onChange({ ...crop, x: crop.x + m[0], y: crop.y + m[1] });
        }}
      />
      <label className="field w-full max-w-xs">
        Zoom
        <input type="range" min={0.6} max={3} step={0.01} value={crop.zoom} className="h-10 accent-[#e0ad66]" onChange={(e) => onChange({ ...crop, zoom: Number(e.target.value) })} />
      </label>
      <div className="flex gap-2">
        <button type="button" className="btn" onClick={() => onChange({ ...crop, x: 0, y: 0, rotation: (crop.rotation + 90) % 360 })}>Pivoter</button>
        <button type="button" className="btn" onClick={() => onChange(DEFAULT_CROP)}>Recentrer</button>
      </div>
    </div>
  );
}
