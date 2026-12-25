import { memo, useRef, useState, type CSSProperties } from "react";
import type { Title } from "../../../src/domain/screen";
import { isLight } from "../../../src/domain/dimensions";
import { hash } from "../../../src/domain/text";
import { Plant, plantAt } from "../../../src/ui/flora";
import { Icon } from "../../../src/ui/icons";
import { Stars } from "../../../src/ui/kit";
import { KIND, peopleLabel, progress } from "../domain/logic";
import { useCinema } from "../store";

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

/** Appui long au doigt : ouvre les actions sans suivre le lien. */
export function useHold(run: () => void) {
  const timer = useRef(0), held = useRef(false), stop = () => clearTimeout(timer.current);
  return {
    onPointerDown: (e: React.PointerEvent) => { held.current = false; if (e.pointerType === "touch") timer.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(8); run(); }, 420); },
    onPointerMove: (e: React.PointerEvent) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 4) stop(); },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onContextMenu: (e: React.MouseEvent) => { if (held.current) e.preventDefault(); },
    onClick: (e: React.MouseEvent) => { if (held.current) { e.preventDefault(); held.current = false; } },
  };
}
export const Tile = memo(function Tile({ title: t }: { title: Title }) {
  const { quick } = useCinema(), hold = useHold(() => quick(t.id));
  const p = t.kind === "series" && t.seen.length ? progress(t) : null;
  return (
    <div className="tile">
      <a href={`#/titre/${t.id}`} className="tile-link" {...hold}>
        <span className="tile-cover"><Poster of={t} />{t.favorite && <span className="tile-heart"><Icon name="heart" size={13} filled /></span>}
          {p && p.aired > 0 && p.left > 0 && <span className="tile-progress" aria-hidden="true"><i style={{ width: `${(p.seen / p.aired) * 100}%` }} /></span>}</span>
        <span className="tile-title">{t.title}</span>
        <span className="tile-author">{peopleLabel(t)}</span>
        <span className="tile-meta">{t.rating !== null ? <Stars value={t.rating} size={13} /> : p && p.left > 0 ? `${p.seen} sur ${p.aired}` : t.status === "watchlist" ? "À voir" : t.status === "abandoned" ? "Abandonné" : ""}</span>
      </a>
      <button type="button" className="tile-more" aria-label={`Actions pour ${t.title}`} onClick={() => quick(t.id)}><Icon name="more" size={18} /></button>
    </div>
  );
});
