import { memo, useState, type CSSProperties } from "react";
import type { Album, Pressing } from "../../../src/domain/music";
import { isLight } from "../../../src/domain/dimensions";
import { hash, plural } from "../../../src/domain/text";
import { Plant, plantAt } from "../../../src/ui/flora";
import { Icon } from "../../../src/ui/icons";
import { Stars } from "../../../src/ui/kit";
import { artistLabel, byline, FORMAT, STATUS } from "../domain/logic";

type Look = Pick<Album, "title" | "artists" | "cover" | "color">;

/** Pochette du catalogue, ou pochette dessinée tant qu'il n'y en a pas. */
export const Sleeve = memo(function Sleeve({ of: a, big }: { of: Look; big?: boolean }) {
  const [state, setState] = useState<{ src: string; ok: boolean } | null>(null);
  const src = a.cover && (big ? a.cover.replace(/\/front-500$/, "/front-1200") : a.cover), now = state?.src === src ? state : null, h = hash(a.title);
  return (
    <span data-cover className="cover sleeve" style={{ "--cloth": a.color } as CSSProperties}>
      {!now?.ok && (
        <span className={`binding ${isLight(a.color) ? "binding-light" : ""}`} aria-hidden="true">
          <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
            {[46, 37, 28, 19].map((r) => <circle key={r} cx={h % 2 ? 88 : 12} cy="96" r={r} fill="none" stroke="var(--stamp)" strokeWidth="4" />)}
            <Plant name={plantAt(h)} x={h % 2 ? 24 : 76} y={112} rotate={h % 2 ? 12 : -12} scale={0.420} fill="var(--stamp)" line="var(--cloth)" />
          </svg>
          <span className="binding-title" data-long={a.title.length > 24 || undefined}>{a.title}</span>
          <span className="binding-author">{artistLabel(a)}</span>
        </span>
      )}
      {src && now?.ok !== false && <img src={src} alt="" loading={big ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" data-loaded={now?.ok || undefined} onLoad={() => setState({ src, ok: true })} onError={() => setState({ src, ok: false })} />}
    </span>
  );
});

/** Le disque lui-même : sa couleur, ses sillons, et la pochette en guise d'étiquette. */
export function Disc({ tint, album, className = "" }: { tint: string; album: Look; className?: string }) {
  return (
    <span className={`disc ${className} ${isLight(tint) ? "disc-light" : ""}`} style={{ "--tint": tint, "--cloth": album.color } as CSSProperties} aria-hidden="true">
      <span className="disc-label">{album.cover && <img key={album.cover} src={album.cover} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}</span>
    </span>
  );
}

export const Tile = memo(function Tile({ album: a }: { album: Album }) {
  return (
    <a href={`#/album/${a.id}`} className="tile">
      <span className="tile-cover"><Sleeve of={a} />{a.favorite && <span className="tile-heart"><Icon name="heart" size={13} filled /></span>}</span>
      <span className="tile-title">{a.title}</span>
      <span className="tile-author">{byline(a)}</span>
      <span className="tile-meta">{a.rating !== null ? <Stars value={a.rating} size={13} /> : a.status === "wishlist" || a.status === "abandoned" ? STATUS[a.status] : ""}</span>
    </a>
  );
});

/** Un exemplaire dans le bac : le disque dépasse de sa pochette. */
export const RecordTile = memo(function RecordTile({ record: r, album: a }: { record: Pressing; album: Album }) {
  return (
    <a href={`#/album/${a.id}`} className="tile record-tile" data-state={r.state}>
      <span className="tile-cover">{r.format !== "cd" && r.format !== "cassette" && <Disc tint={r.tint} album={a} />}<Sleeve of={a} /></span>
      <span className="tile-title">{a.title}</span>
      <span className="tile-author">{artistLabel(a)}</span>
      <span className="tile-meta">{r.state === "lent" ? `Prêté${r.lentTo ? ` à ${r.lentTo}` : ""}` : [r.discs > 1 ? plural(r.discs, "disque") : FORMAT[r.format], r.colorName ?? r.year].filter(Boolean).join(", ")}</span>
    </a>
  );
});
