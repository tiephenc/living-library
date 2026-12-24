"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Book } from "@/lib/types";
import { db } from "@/lib/store/db";
import { isLight } from "@/lib/domain/dimensions";
import { haptic } from "./context";

const PATHS: Record<string, string> = {
  home: "M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6",
  books: "M5 4h3v16H5zM10 4h3v16h-3zM15.5 5l3-.8 3.5 15.3-3 .8z",
  journal: "M6 3h12v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 0v18M11.5 8h3.5M11.5 12h3.5",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0zM8 5H4v2a4 4 0 0 0 4 4M16 5h4v2a4 4 0 0 1-4 4M12 13v4M8 20h8M9.5 17h5",
  quill: "M20 4C12 4 7 9 6 18l-2 3M6 18c6 0 11-3 14-14M9 13h6",
  plus: "M12 5v14M5 12h14",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  close: "M6 6l12 12M18 6 6 18",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  up: "M6 14l6-6 6 6",
  down: "M6 10l6 6 6-6",
  gear: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  heart: "M12 20S3.5 14.6 3.5 8.8A4.6 4.6 0 0 1 12 6.3a4.6 4.6 0 0 1 8.500 2.5C20.5 14.600 12 20 12 20Z",
  pin: "M12 21s-6.500-6-6.500-11a6.500 6.500 0 0 1 13 0c0 5-6.500 11-6.500 11ZM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4",
  trash: "M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13",
  scan: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8v8M11 8v8M13.500 8v8M16.500 8v8",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  list: "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1",
  filter: "M4 6h16M7 12h10M10 18h4",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  weather: "M7 18h10a4 4 0 0 0 .500-8A6 6 0 0 0 6 9a4.500 4.500 0 0 0 1 9Z",
};

export function Icon({ name, size = 20, filled }: { name: keyof typeof PATHS | string; size?: number; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

const STAR = "M12 2.6l2.83 5.9 6.47.85-4.74 4.48 1.2 6.42L12 17.1l-5.76 3.15 1.2-6.42L2.7 9.35l6.47-.85z";

function Star({ fill, size }: { fill: number; size: number }) {
  return (
    <span className="relative inline-block" style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" width={size} height={size} className="absolute inset-0 opacity-25"><path d={STAR} fill="currentColor" /></svg>
      <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
        <svg viewBox="0 0 24 24" width={size} height={size}><path d={STAR} fill="#e0ad66" /></svg>
      </span>
    </span>
  );
}

/** Note sur 5 par demi-étoiles. Toucher la valeur actuelle l'efface. */
export function Stars({ value, onChange, size = 14, label = "Note" }: { value: number | null; onChange?: (v: number | null) => void; size?: number; label?: string }) {
  const stars = [0, 1, 2, 3, 4].map((i) => <Star key={i} size={size} fill={Math.max(0, Math.min(1, (value ?? 0) - i))} />);
  if (!onChange)
    return value === null ? null : <span className="inline-flex" role="img" aria-label={`${label} : ${value} sur 5`}>{stars}</span>;
  const set = (v: number | null) => { haptic(); onChange(v); };
  return (
    <span className="inline-flex items-center gap-2">
      <span
        role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={5} aria-valuenow={value ?? 0}
        aria-valuetext={value === null ? "Non noté" : `${value} sur 5`}
        className="inline-flex cursor-pointer touch-manipulation py-1"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const v = Math.min(5, Math.max(0.5, Math.ceil(((e.clientX - r.left) / r.width) * 10) / 2));
          set(v === value ? null : v);
        }}
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.5 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.5 : 0;
          if (!step) return;
          e.preventDefault();
          const v = Math.min(5, (value ?? 0) + step);
          set(v <= 0 ? null : v);
        }}
      >
        {stars}
      </span>
      <span className="min-w-8 text-sm tabular-nums opacity-70">{value === null ? "—" : value.toLocaleString("fr-FR")}</span>
    </span>
  );
}

const urlCache = new Map<string, string>();

export function useCoverUrl(coverId?: string | null, size: "thumb" | "full" = "thumb") {
  const key = coverId ? `${coverId}:${size}` : "";
  const [, bump] = useState(0);
  useEffect(() => {
    if (!key || urlCache.has(key)) return;
    let alive = true;
    void db.covers.get(coverId!).then((c) => {
      if (!c) return;
      if (!urlCache.has(key)) urlCache.set(key, URL.createObjectURL(new Blob([c[size]], { type: c.mime })));
      if (alive) bump((n) => n + 1);
    });
    return () => { alive = false; };
  }, [key, coverId, size]);
  return urlCache.get(key);
}

export function BookCover({ book, size = "thumb", className = "" }: { book: Book; size?: "thumb" | "full"; className?: string }) {
  const url = useCoverUrl(book.coverId, size) ?? (book.coverId ? undefined : book.remoteCover);
  const light = isLight(book.spineColor);
  return (
    <span className={`relative block aspect-[2/3] overflow-hidden rounded-[3px_8px_8px_3px] shadow-[0_10px_24px_rgba(0,0,0,0.45)] ${className}`} style={{ background: book.spineColor, containerType: "inline-size" }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`Couverture de ${book.title}`} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span className="flex h-full flex-col justify-between p-[10%] text-center" style={{ color: light ? "#241d14" : "#f4efe3" }}>
          <span className="truncate opacity-75" style={{ fontSize: "8.5cqw" }}>{book.authors[0]}</span>
          <span className="serif line-clamp-4 break-words leading-tight" style={{ fontSize: "12cqw" }}>{book.title}</span>
          <span className="mx-auto h-px w-1/3 bg-current opacity-50" />
        </span>
      )}
      <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.35),rgba(255,255,255,0.18)_5%,transparent_10%)]" />
    </span>
  );
}

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; previous?.focus?.(); };
  }, []);
  return createPortal(
    <div className="anim-fade fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:p-6" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`anim-sheet glass glass-strong flex max-h-[92dvh] w-full flex-col rounded-t-[2rem] outline-none sm:rounded-[2rem] ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <header className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 className="text-xl">{title}</h2>
          <button className="btn icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" /></button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="text-[2rem] leading-tight">{title}</h1>
      </div>
      <div className="flex gap-2">{children}</div>
    </header>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card anim-rise px-6 py-12 text-center">
      <p className="serif text-xl italic">{title}</p>
      <div className="mx-auto mt-3 flex max-w-sm flex-col items-center gap-3 text-sm text-cream/65">{children}</div>
    </div>
  );
}
