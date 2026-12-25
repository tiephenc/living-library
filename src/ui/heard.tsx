/** « À écouter » : les albums de The Living Records reliés à une fiche de livre, de film ou de série. */
import { useEffect, useState } from "react";
import { APPS } from "../data/apps";
import { linkedAlbums, type LinkedAlbum } from "../data/music";

export function Heard({ uid, field, id, title, detail }: { uid: string; field: "book" | "film"; id: string; title: string; detail?: string | number | null }) {
  const [found, setFound] = useState<LinkedAlbum[]>([]);
  useEffect(() => { let alive = true; setFound([]); linkedAlbums(uid, field, id).then((r) => alive && setFound(r)).catch(() => {}); return () => { alive = false; }; }, [uid, field, id]);
  const add = new URLSearchParams({ ajouter: field === "film" ? `${title} soundtrack` : title, lien: field, id, titre: title, ...(detail ? { detail: String(detail) } : {}) });
  return (
    <section><h2>À écouter</h2>
      <div className="chips">
        {found.map((a) => <a key={a.id} className="chip" href={`${APPS.music}#/album/${a.id}`}>{a.title}{a.artists[0] && `, ${a.artists[0]}`}</a>)}
        <a className="chip chip-add" href={`${APPS.music}#/accueil?${add}`}>{field === "film" ? "Trouver la bande originale" : "Relier un album"}</a>
      </div>
    </section>
  );
}
