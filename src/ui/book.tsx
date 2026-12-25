import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Book } from "../domain/types";
import { bookDimensions, isLight } from "../domain/dimensions";
import { isWish } from "../domain/filters";
import { authorsLabel, hash } from "../domain/text";
import { local } from "../data/db";
import { Plant, plantAt } from "./flora";
import { Stars } from "./kit";
import { Icon } from "./icons";
import { useApp } from "./store";

/** Adresses d'images déjà ouvertes, avec éviction des plus anciennes pour ménager la mémoire du téléphone. */
const urls = new Map<string, string>();
function remember(key: string, buf: ArrayBuffer, mime: string) {
  const url = URL.createObjectURL(new Blob([buf], { type: mime }));
  urls.set(key, url);
  if (urls.size > 260) { const [k, u] = urls.entries().next().value!; urls.delete(k); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  return url;
}

function useCoverUrl(book: Book, size: "thumb" | "full", visible: boolean): string | null {
  const { engine } = useApp();
  const key = book.coverId ? `${size}/${book.coverId}` : "";
  const [url, setUrl] = useState<string | null>(() => urls.get(key) ?? null);
  useEffect(() => {
    if (!key) { setUrl(null); return; }
    const known = urls.get(key);
    if (known) { setUrl(known); return; }
    if (!visible) return;
    let alive = true;
    void engine.cover(book.coverId!, size).then(async (buf) => {
      const mime = (await local().covers.get(book.coverId!))?.mime ?? "image/webp";
      if (alive && buf) setUrl(urls.get(key) ?? remember(key, buf, mime));
    });
    return () => { alive = false; };
  }, [key, visible, engine, book.coverId, size]);
  return url;
}

/** Couverture personnelle, sinon image du catalogue, sinon reliure de toile dessinée pour ce livre. */
export const Cover = memo(function Cover({ book, size = "thumb", className = "" }: { book: Book; size?: "thumb" | "full"; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(size === "full");
  const [broken, setBroken] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (visible) return;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setVisible(true); o.disconnect(); } }, { rootMargin: "400px" });
    o.observe(ref.current!);
    return () => o.disconnect();
  }, [visible]);
  const own = useCoverUrl(book, size, visible);
  const thumb = useCoverUrl(book, "thumb", visible && size === "full");
  const src = own ?? thumb ?? (book.coverId ? null : book.remoteCover);
  const { width, height } = bookDimensions(book);
  const show = src && src !== broken;
  return (
    <span ref={ref} data-cover className={`cover ${className}`} style={{ aspectRatio: `${width} / ${height}`, "--cloth": book.spineColor } as CSSProperties}>
      {!(show && loaded) && <Binding book={book} />}
      {show && <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" data-loaded={loaded || undefined}
        onLoad={(e) => { if (e.currentTarget.naturalWidth < 10) setBroken(src); else setLoaded(true); }} onError={() => setBroken(src)} />}
    </span>
  );
});

function Binding({ book }: { book: Book }) {
  const h = hash(book.id), light = isLight(book.spineColor);
  return (
    <span className={`binding ${light ? "binding-light" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMax slice">
        <Plant name={plantAt(h)} x={h % 2 ? 78 : 22} y={168} rotate={h % 2 ? -14 : 14} scale={0.52} fill="var(--stamp)" line="var(--cloth)" />
      </svg>
      <span className="binding-title" data-long={book.title.length > 34 || undefined}>{book.title}</span>
      <span className="binding-author">{authorsLabel(book.authors)}</span>
    </span>
  );
}

export const BookTile = memo(function BookTile({ book, selected, onSelect }: { book: Book; selected?: boolean; onSelect?: (id: string) => void }) {
  return (
    <a href={`#/livre/${book.id}`} className="tile" aria-current={selected || undefined}
      onClick={onSelect ? (e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); onSelect(book.id); } } : undefined}>
      <span className="tile-cover"><Cover book={book} />{book.favorite && <span className="tile-heart"><Icon name="heart" size={13} filled /></span>}</span>
      <span className="tile-title">{book.title}</span>
      <span className="tile-author">{authorsLabel(book.authors)}</span>
      <span className="tile-meta">{book.rating !== null ? <Stars value={book.rating} size={13} /> : book.status === "reading" ? "En cours" : isWish(book) ? "Envie" : !book.owned ? "Non possédé" : ""}</span>
    </a>
  );
});

/** Dos de livre : hauteur et épaisseur réelles, à l'échelle. */
export const Spine = memo(function Spine({ book, scale }: { book: Book; scale: number }) {
  const d = bookDimensions(book), w = d.thickness * scale, H = d.height * scale, style = hash(book.id) % 4;
  const author = w >= 20 && H > 150;
  // Le titre tient sur le dos : sa taille suit l'épaisseur, puis la place disponible.
  const font = Math.max(7, Math.min(19, w * 0.52, ((H - 34) * (author ? 0.66 : 1)) / (book.title.length * 0.56)));
  return (
    <a href={`#/livre/${book.id}`} className={`spine spine-${style} ${isLight(book.spineColor) ? "spine-light" : ""}`} title={`${book.title} · ${authorsLabel(book.authors)}`} aria-label={`${book.title}, ${authorsLabel(book.authors)}`}
      style={{ width: w, height: H, "--cloth": book.spineColor, fontSize: font } as CSSProperties}>
      {w >= 9 && <span className="spine-title">{book.title}</span>}
      {author && <span className="spine-author">{book.authors[0]?.split(" ").at(-1)}</span>}
    </a>
  );
});
export function Flat({ book, scale }: { book: Book; scale: number }) {
  const d = bookDimensions(book), h = d.thickness * scale;
  return (
    <a href={`#/livre/${book.id}`} className={`flat ${isLight(book.spineColor) ? "spine-light" : ""}`} title={book.title} aria-label={`${book.title}, ${authorsLabel(book.authors)}`}
      style={{ width: d.height * scale, height: h, "--cloth": book.spineColor, fontSize: Math.min(15, Math.max(8, h * 0.55)) } as CSSProperties}>{h >= 10 && <span>{book.title}</span>}</a>
  );
}
