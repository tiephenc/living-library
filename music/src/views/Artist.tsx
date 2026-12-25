import { useMemo } from "react";
import { formatRating, plural } from "../../../src/domain/text";
import { Button, Empty, PageHead } from "../../../src/ui/kit";
import { useMusic } from "../store";
import { Tile } from "../ui/sleeve";

export default function Artist({ name }: { name: string }) {
  const { albums, listens, shelf, openAdd } = useMusic();
  const mine = useMemo(() => albums.filter((a) => a.artists.includes(name)).sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999)), [albums, name]);
  const ids = new Set(mine.map((a) => a.id)), rated = mine.filter((a) => a.rating !== null), plays = listens.filter((l) => ids.has(l.albumId)).length, discs = shelf.filter((x) => ids.has(x.album.id)).length;
  const note = [plural(mine.length, "album"), rated.length > 0 && `${formatRating(rated.reduce((n, a) => n + a.rating!, 0) / rated.length)} de moyenne`, plays > 0 && plural(plays, "écoute"), discs > 0 && plural(discs, "disque")].filter(Boolean).join(", ");
  return (
    <>
      <PageHead title={name} note={mine.length ? note : undefined}><Button icon="plus" onClick={() => openAdd({ text: name })}>Un autre album</Button></PageHead>
      {mine.length ? <div className="grid grid-square">{mine.map((a) => <Tile key={a.id} album={a} />)}</div> : <Empty plant="palm" title="Aucun album de cet artiste"><a className="btn btn-plain" href="#/albums">Voir les albums</a></Empty>}
    </>
  );
}
