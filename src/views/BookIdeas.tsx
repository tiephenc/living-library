import { useCallback, useEffect, useMemo, useState } from "react";
import type { Book } from "../domain/types";
import { addBook, bookDefaults, saveSession, updateBook } from "../data/actions";
import { fetchDescription, guessFormat, toFields, type Candidate } from "../data/catalog";
import { keepCover } from "../data/covers";
import { likedBooks, type Source } from "../data/discover";
import { discoverBooks, ownedBooks } from "../data/discover-books";
import type { Medium, Pick } from "../domain/taste";
import { Cover } from "../ui/book";
import { IdeasRow, useDiscovery, type Gestures } from "../ui/discover";
import { go } from "../ui/router";
import { useApp } from "../ui/store";

const MEDIA: Medium[] = ["book"], OTHERS: Source[] = ["screen", "music"];
/** Reliure ou couverture d'un livre qui n'est pas encore dans la bibliothèque. */
const look = (c: Pick<Candidate>): Book => ({ ...bookDefaults({ title: c.title, authors: c.people, remoteCover: c.image }), id: c.key, rev: 0, createdAt: 0, updatedAt: 0 });

function Blurb({ c }: { c: Candidate }) {
  const [text, setText] = useState<string | undefined>(c.description);
  useEffect(() => { let on = true; void fetchDescription(c).then((t) => { if (on) setText(t); }); return () => { on = false; }; }, [c]);
  return text ? <p className="preview-text">{text}</p> : null;
}
export function useBookIdeas() {
  const { uid, lib, prefs, toast } = useApp();
  const likes = useMemo(() => likedBooks(lib.books, lib.readingSessions), [lib.books, lib.readingSessions]), have = useMemo(() => ownedBooks(lib.books), [lib.books]);
  const d = useDiscovery<Candidate>({ uid, media: MEDIA, likes, others: OTHERS, extra: prefs.googleApiKey ? "google" : "", have, load: (o) => discoverBooks({ ...o, books: lib.books, apiKey: prefs.googleApiKey }) });
  const add = useCallback(async (c: Pick<Candidate>, more: Partial<Book>) => {
    const f = toFields(c.item), id = await addBook({ ...f, genres: f.genres.length ? f.genres : c.genres.slice(0, 5), ...guessFormat(c.item), remoteCover: c.item.cover?.url.slice(0, 1000) ?? null, remoteCoverSource: c.item.cover?.source ?? null, ...more });
    if (c.item.cover) void keepCover(id, c.item.cover);
    void fetchDescription(c.item).then((t) => { if (t && !c.item.description) void updateBook(id, { description: t }); });
    return id;
  }, []);
  const g: Gestures<Candidate> = {
    toast, wish: "À lire", done: "Déjà lu ? Notez‑le", cover: (c) => <Cover book={look(c)} />, detail: (c) => <Blurb c={c.item} />,
    onWish: async (c) => { const id = await add(c, { owned: false }); toast(`« ${c.title} » rejoint vos livres à acheter`, { label: "Ouvrir", run: () => go(`livre/${id}`) }); },
    onDone: async (c, rating) => { const id = await add(c, { rating }); await saveSession({ bookId: id, state: "finished", rating }); toast(`« ${c.title} » rejoint la bibliothèque`, { label: "Ouvrir", run: () => go(`livre/${id}`) }); },
  };
  return { d, g };
}
export function BookIdeas() { const { d, g } = useBookIdeas(); return <IdeasRow d={d} g={g} />; }
