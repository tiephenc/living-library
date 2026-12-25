/** Pont vers The Living Cinema : les titres reliés à un livre. Lecture seule, une lecture Firestore par titre trouvé. */
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import type { Title } from "../domain/screen";
import { localTable } from "./bridge";
import { firebase } from "./firebase";

type Adaptation = Pick<Title, "id" | "title" | "year">;

/** La copie de l'appareil connaît ce qui n'est pas encore envoyé ; Firestore, ce qui vient d'un autre appareil. La version la plus récente l'emporte. */
export async function adaptations(uid: string, bookId: string): Promise<Adaptation[]> {
  const [here, there] = await Promise.all([
    localTable<Title>(`tlc-${uid}`, "screenTitles"),
    getDocs(query(collection(firebase().store, "users", uid, "screenTitles"), where("book.id", "==", bookId), limit(10))).then((r) => r.docs.map((d) => ({ ...(d.data() as Title), id: d.id })), () => [] as Title[]),
  ]);
  const rows = new Map(there.map((t) => [t.id, t]));
  for (const t of here ?? []) if (t.rev >= (rows.get(t.id)?.rev ?? 0)) rows.set(t.id, t);
  return [...rows.values()].filter((t) => !t.deleted && !t.trashedAt && t.book?.id === bookId).map(({ id, title, year }) => ({ id, title, year }));
}
