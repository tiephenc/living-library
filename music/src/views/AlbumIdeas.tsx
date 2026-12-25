import { useMemo } from "react";
import { likedAlbums, type Source } from "../../../src/data/discover";
import { local } from "../../../src/data/db";
import type { Medium, Pick } from "../../../src/domain/taste";
import { IdeasRow, useDiscovery, type Gestures } from "../../../src/ui/discover";
import { go } from "../../../src/ui/router";
import { rate } from "../data/actions";
import type { Found } from "../data/catalog";
import { aboutAlbum, discoverAlbums, ownedAlbums } from "../data/discover";
import { lastListened } from "../domain/logic";
import { useMusic } from "../store";
import { Sleeve } from "../ui/sleeve";
import { addFound } from "./AddAlbum";

const MEDIA: Medium[] = ["album"], OTHERS: Source[] = ["books", "screen"];
export function useAlbumIdeas(few = false) {
  const { uid, albums, trash, listens, toast } = useMusic();
  const likes = useMemo(() => likedAlbums(albums, lastListened(listens)), [albums, listens]), have = useMemo(() => ownedAlbums([...albums, ...trash]), [albums, trash]);
  const d = useDiscovery<Found>({ uid, media: MEDIA, likes, others: OTHERS, extra: "", have, few, describe: aboutAlbum, load: (o) => discoverAlbums({ ...o, albums }) });
  const open = (id: string) => ({ label: "Ouvrir", run: () => go(`album/${id}`) });
  const g: Gestures<Found> = {
    toast, wish: "À écouter", done: "Déjà écouté ? Notez‑le",
    cover: (c: Pick<Found>) => <Sleeve of={{ title: c.title, artists: c.people, cover: c.image, color: "#24414a" }} />,
    onWish: async (c) => { const id = await addFound(c.item, "wishlist"); toast(`« ${c.title} » rejoint les albums à écouter`, open(id)); },
    onDone: async (c, rating) => {
      const id = await addFound(c.item, "listened"), a = await local().entity("musicAlbums").get(id);
      if (a) await rate(a, rating);
      toast(`« ${c.title} » rejoint la discothèque`, open(id));
    },
  };
  return { d, g };
}
export function AlbumIdeas() { const { d, g } = useAlbumIdeas(true); return <IdeasRow d={d} g={g} />; }
