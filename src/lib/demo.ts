/** Bibliothèque d'exemple (étiquetée « démo », supprimable en un geste). */
import type { Book, BookFormat, Reading } from "./types";
import { SPINE_PALETTE } from "./domain/dimensions";
import { db, uid } from "./store/db";
import { newBook } from "./store/actions";

type Row = [string, string, number, string, string, BookFormat, (number | null)?];
const CLASSICS: Row[] = [
  ["Les Misérables", "Victor Hugo", 1488, "Roman", "fr", "relie", 5],
  ["Kafka sur le rivage", "Haruki Murakami", 640, "Roman", "ja", "poche", 4.5],
  ["Le Petit Prince", "Antoine de Saint-Exupéry", 96, "Conte", "fr", "broche", 4.5],
  ["Cent ans de solitude", "Gabriel García Márquez", 480, "Roman", "es", "poche", 5],
  ["L’Étranger", "Albert Camus", 186, "Roman", "fr", "poche", 4],
  ["Pays de neige", "Yasunari Kawabata", 190, "Roman", "ja", "poche", 4],
  ["Dune", "Frank Herbert", 896, "Science-fiction", "en", "grand", 4.5],
  ["Walden", "Henry David Thoreau", 384, "Essai", "en", "broche", 3.5],
  ["Orgueil et Préjugés", "Jane Austen", 432, "Roman", "en", "relie"],
  ["Le Nom de la rose", "Umberto Eco", 640, "Roman historique", "it", "poche", 4],
  ["L’Éloge de l’ombre", "Jun’ichirō Tanizaki", 112, "Essai", "ja", "broche", 5],
  ["La Peste", "Albert Camus", 352, "Roman", "fr", "poche"],
  ["Les Fleurs du mal", "Charles Baudelaire", 256, "Poésie", "fr", "relie", 4.5],
  ["Voyage au centre de la Terre", "Jules Verne", 372, "Aventure", "fr", "broche", 3],
  ["Frankenstein", "Mary Shelley", 280, "Science-fiction", "en", "poche"],
  ["Mrs Dalloway", "Virginia Woolf", 232, "Roman", "en", "broche", 3.5],
  ["Le Maître et Marguerite", "Mikhaïl Boulgakov", 576, "Roman", "ru", "poche"],
  ["Akira, tome 1", "Katsuhiro Ōtomo", 362, "Manga", "ja", "grand", 4],
  ["Atlas des forêts tropicales", "Collectif", 320, "Beau livre", "fr", "beau"],
  ["Le Vieil Homme et la mer", "Ernest Hemingway", 144, "Roman", "en", "poche", 2.5],
  ["Ficciones", "Jorge Luis Borges", 224, "Nouvelles", "es", "broche"],
  ["Du côté de chez Swann", "Marcel Proust", 528, "Roman", "fr", "relie"],
  ["Siddhartha", "Hermann Hesse", 160, "Roman", "de", "poche", 3],
  ["Les Racines du ciel", "Romain Gary", 500, "Roman", "fr", "poche"],
];

export async function loadDemo(total = CLASSICS.length) {
  const now = Date.now();
  const books: Book[] = [];
  const readings: Reading[] = [];
  for (let i = 0; i < total; i++) {
    const [title, author, pages, genre, language, format, rating = null] = CLASSICS[i % CLASSICS.length];
    const volume = Math.floor(i / CLASSICS.length);
    const read = rating !== null;
    const book = newBook({
      title: volume ? `${title} — ex. ${volume + 1}` : title,
      authors: [author], pageCount: volume ? Math.round(pages * (0.6 + ((i * 7) % 10) / 12)) : pages,
      genres: [genre], language, format, rating: volume ? null : rating, favorite: !volume && rating === 5,
      status: !volume && read ? "read" : i === 8 ? "reading" : "to-read",
      spineColor: SPINE_PALETTE[(i * 5 + volume) % SPINE_PALETTE.length],
      finish: (["paper", "cloth", "leather"] as const)[i % 3],
      tags: ["démo"], demo: true, createdAt: now - (total - i) * 60_000,
    });
    books.push(book);
    if (!volume && read) {
      const year = new Date().getFullYear() - (i % 3 === 2 ? 1 : 0);
      const month = String((i % (new Date().getMonth() + 1)) + 1).padStart(2, "0");
      readings.push({ id: uid(), bookId: book.id, startDate: `${year}-${month}-01`, endDate: `${year}-${month}-0${1 + (i % 8)}`, state: "finished", rating, createdAt: now, updatedAt: now });
    }
  }
  await db.transaction("rw", [db.books, db.readings], async () => {
    await db.books.bulkAdd(books);
    await db.readings.bulkAdd(readings);
  });
}

export async function removeDemo() {
  const ids = (await db.books.filter((b) => !!b.demo).primaryKeys()) as string[];
  const set = new Set(ids);
  await db.transaction("rw", [db.books, db.covers, db.readings, db.notes, db.lists], async () => {
    await db.books.bulkDelete(ids);
    await db.covers.where("bookId").anyOf(ids).delete();
    await db.readings.where("bookId").anyOf(ids).delete();
    await db.notes.where("bookId").anyOf(ids).delete();
    await db.lists.toCollection().modify((l) => { l.bookIds = l.bookIds.filter((x) => !set.has(x)); });
  });
}
