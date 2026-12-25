import { memo, useState, type CSSProperties } from "react";
import type { Title } from "../../../src/domain/screen";
import { isLight } from "../../../src/domain/dimensions";
import { hash } from "../../../src/domain/text";
import { Plant, plantAt } from "../../../src/ui/flora";
import { Icon } from "../../../src/ui/icons";
import { Stars } from "../../../src/ui/kit";
import { KIND, peopleLabel, progress } from "../domain/logic";

type Look = Pick<Title, "title" | "poster" | "color" | "year" | "kind">;
/** Affiche du catalogue, ou affiche dessinée quand il n'y en a pas. */
export const Poster = memo(function Poster({ of: t, big }: { of: Look; big?: boolean }) {
  const [state, setState] = useState<{ src: string; ok: boolean } | null>(null);
  const src = t.poster && (big ? t.poster : t.poster.replace("/t/p/w500/", "/t/p/w342/").replace("original_untouched", "medium_portrait"));
  const now = state?.src === src ? state : null, h = hash(t.title);
  return (
    <span data-cover className="cover poster" style={{ "--cloth": t.color } as CSSProperties}>
      {!now?.ok && (
        <span className={`binding ${isLight(t.color) ? "binding-light" : ""}`} aria-hidden="true">
          <svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMax slice"><circle cx={h % 2 ? 34 : 66} cy="92" r="25" fill="var(--stamp)" /><Plant name={plantAt(h)} x={h % 2 ? 78 : 22} y={166} rotate={h % 2 ? -14 : 14} scale={0.500} fill="var(--stamp)" line="var(--cloth)" /></svg>
          <span className="binding-title" data-long={t.title.length > 26 || undefined}>{t.title}</span>
          <span className="binding-author">{[KIND[t.kind], t.year].filter(Boolean).join(", ")}</span>
        </span>
      )}
      {src && now?.ok !== false && <img src={src} alt="" loading={big ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" data-loaded={now?.ok || undefined} onLoad={() => setState({ src, ok: true })} onError={() => setState({ src, ok: false })} />}
    </span>
  );
});

export const Tile = memo(function Tile({ title: t }: { title: Title }) {
  const p = t.kind === "series" && t.seen.length ? progress(t) : null;
  return (
    <a href={`#/titre/${t.id}`} className="tile">
      <span className="tile-cover"><Poster of={t} />{t.favorite && <span className="tile-heart"><Icon name="heart" size={13} filled /></span>}
        {p && p.aired > 0 && p.left > 0 && <span className="tile-progress" aria-hidden="true"><i style={{ width: `${(p.seen / p.aired) * 100}%` }} /></span>}</span>
      <span className="tile-title">{t.title}</span>
      <span className="tile-author">{peopleLabel(t)}</span>
      <span className="tile-meta">{t.rating !== null ? <Stars value={t.rating} size={13} /> : p && p.left > 0 ? `${p.seen} sur ${p.aired}` : t.status === "watchlist" ? "À voir" : t.status === "abandoned" ? "Abandonné" : ""}</span>
    </a>
  );
});

/** Marque : une feuille dans le faisceau d'un projecteur. */
export function CinemaMark({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 11h38v24H5zM16 43h16M24 35v8" />
      <path d="M24 31C15 27 15 19 24 14.500c9 4.500 9 12.500 0 16.500Z" fill="currentColor" stroke="none" />
      <path d="M10 16v.01M10 23v.01M10 30v.01M38 16v.01M38 23v.01M38 30v.01" strokeWidth="2.600" />
    </svg>
  );
}
