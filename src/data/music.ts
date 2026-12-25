/** Pont vers The Living Records : les albums reliés à un livre, à un film ou à une série. Lecture seule. */
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import type { Album } from "../domain/music";
import { localTable } from "./bridge";
import { firebase } from "./firebase";

export type LinkedAlbum = Pick<Album, "id" | "title" | "artists">;
/** Même règle que pour le cinéma : la copie de l'appareil et Firestore se complètent, la version la plus récente l'emporte. */
export async function linkedAlbums(uid: string, field: "book" | "film", id: string): Promise<LinkedAlbum[]> {
  const [here, there] = await Promise.all([
    localTable<Album>(`tlm-${uid}`, "musicAlbums"),
    getDocs(query(collection(firebase().store, "users", uid, "musicAlbums"), where(`${field}.id`, "==", id), limit(10))).then((r) => r.docs.map((d) => ({ ...(d.data() as Album), id: d.id })), () => [] as Album[]),
  ]);
  const rows = new Map(there.map((a) => [a.id, a]));
  for (const a of here ?? []) if (a.rev >= (rows.get(a.id)?.rev ?? 0)) rows.set(a.id, a);
  return [...rows.values()].filter((a) => !a.deleted && !a.trashedAt && a[field]?.id === id).map(({ id, title, artists }) => ({ id, title, artists }));
}
