import { strToU8, zipSync } from "fflate";

/** Bibliothèque d'exemple au format de sauvegarde : sert aux tests et aux captures, jamais livrée dans l'application. */
const RAW: [string, string, number, string, string, string, string, number | null, string][] = [
  ["Pays de neige", "Yasunari Kawabata", 190, "1948", "ja", "Roman japonais", "Albin Michel", 4.5, "read"],
  ["Du côté de chez Swann", "Marcel Proust", 527, "1913", "fr", "Roman", "Grasset", 5, "read"],
  ["Je suis un chat", "Natsume Sōseki", 448, "1906", "ja", "Roman japonais", "Gallimard", 4, "read"],
  ["Les Fleurs du mal", "Charles Baudelaire", 352, "1857", "fr", "Poésie", "Gallimard", 5, "read"],
  ["Le Dit du Genji", "Murasaki Shikibu", 1312, "1008", "ja", "Classique", "Verdier", 4.5, "reading"],
  ["Walden", "Henry David Thoreau", 384, "1854", "en", "Essai", "Le Mot et le Reste", 4, "read"],
  ["Moby Dick", "Herman Melville", 742, "1851", "en", "Roman", "Gallimard", 4.5, "paused"],
  ["Notes de chevet", "Sei Shōnagon", 366, "1002", "ja", "Journal", "Gallimard", 4.5, "read"],
  ["Madame Bovary", "Gustave Flaubert", 480, "1857", "fr", "Roman", "Michel Lévy", 3.5, "read"],
  ["L’Éloge de l’ombre", "Jun’ichirō Tanizaki", 112, "1933", "ja", "Essai", "Verdier", 5, "read"],
  ["Typhon", "Joseph Conrad", 160, "1902", "en", "Roman", "Gallimard", 3.5, "read"],
  ["Les Misérables", "Victor Hugo", 1662, "1862", "fr", "Roman", "Lacroix", 5, "read"],
  ["Orgueil et Préjugés", "Jane Austen", 416, "1813", "en", "Roman", "10/18", 4, "read"],
  ["La Princesse de Clèves", "Madame de La Fayette", 256, "1678", "fr", "Classique", "Barbin", 3, "read"],
  ["Essais", "Michel de Montaigne", 1376, "1580", "fr", "Essai", "Arléa", null, "reading"],
  ["Rashōmon et autres contes", "Ryūnosuke Akutagawa", 288, "1915", "ja", "Nouvelles", "Gallimard", 4, "read"],
  ["Au cœur des ténèbres", "Joseph Conrad", 192, "1899", "en", "Roman", "Flammarion", 4, "read"],
  ["Les Hauts de Hurlevent", "Emily Brontë", 414, "1847", "en", "Roman", "Payot", 4.5, "read"],
  ["Illuminations", "Arthur Rimbaud", 96, "1886", "fr", "Poésie", "La Vogue", 4.5, "read"],
  ["La Vie mode d’emploi", "Georges Perec", 660, "1978", "fr", "Roman", "Hachette", null, "to-read"],
  ["Le Pavillon d’or", "Yukio Mishima", 384, "1956", "ja", "Roman japonais", "Gallimard", null, "to-read"],
  ["Germinal", "Émile Zola", 592, "1885", "fr", "Roman", "Charpentier", 4, "read"],
  ["Frankenstein", "Mary Shelley", 336, "1818", "en", "Roman", "Lackington", 3.5, "read"],
  ["Oreiller d’herbe", "Natsume Sōseki", 208, "1906", "ja", "Roman japonais", "Rivages", 5, "reading"],
  ["Bel-Ami", "Guy de Maupassant", 432, "1885", "fr", "Roman", "Ollendorff", 3.5, "read"],
  ["Souvenirs entomologiques", "Jean-Henri Fabre", 1100, "1879", "fr", "Sciences naturelles", "Delagrave", null, "to-read"],
];
const CLOTH = ["#24402f", "#7a2e2e", "#e4d9bf", "#4a2536", "#2f5552", "#5b6b3c", "#39455e", "#c98a5b", "#a8553a", "#b59a5b", "#3b2a20", "#8fa07c", "#6b4a2f", "#d2b48a"];
const FORMATS = ["broche", "poche", "relie", "grand", "poche", "broche"];

export function sampleBackup(extra = 0): Buffer {
  const now = Date.now(), year = new Date().getFullYear(), meta = (i: number) => ({ createdAt: now - (i + 1) * 5.3e8, updatedAt: now - i * 1e7 });
  const rows = [...RAW, ...Array.from({ length: extra }, (_, i): (typeof RAW)[number] => { const r = RAW[(i * 7) % RAW.length]!; return [`${r[0]}, tome ${i + 2}`, r[1], 80 + ((i * 97) % 900), String(1900 + (i % 120)), r[4], r[5], r[6], ((i % 9) + 2) / 2, i % 3 ? "read" : "to-read"]; })];
  const books = rows.map(([title, author, pageCount, publishedDate, language, genre, publisher, rating, status], i) => ({
    id: `b${i}`, ...meta(i), title, subtitle: null, authors: [author], publisher, publishedDate, pageCount, isbn: null, language, genres: [genre], series: null, description: null, status, favorite: rating === 5, rating,
    tags: i % 4 ? [] : ["à relire"], collectionIds: language === "ja" ? ["c0"] : genre === "Poésie" ? ["c1"] : genre === "Essai" ? ["c2"] : [], owned: i !== 19, format: FORMATS[i % 6], height: null, width: null, thickness: null,
    spineColor: CLOTH[(i * 5) % CLOTH.length], orientation: i % 11 === 5 ? "face" : i % 13 === 10 || i % 13 === 11 ? "flat" : "spine", coverId: null, coverBytes: 0, remoteCover: null, remoteCoverSource: null, trashedAt: null,
  }));
  const day = (y: number, i: number) => `${y}-${String(1 + ((i * 5) % 12)).padStart(2, "0")}-${String(3 + ((i * 7) % 24)).padStart(2, "0")}`;
  const readingSessions = books.filter((b) => b.status === "read" || b.status === "reading").map((b, i) => ({ id: `s${i}`, ...meta(i), bookId: b.id, startDate: (b.status === "reading" ? `${year}-12-02` : null) as string | null, endDate: b.status === "read" ? day(year - (i % 3), i) : null, state: b.status === "read" ? "finished" : "reading", rating: b.rating, thoughts: null as string | null }));
  readingSessions.push({ id: "sr", ...meta(2), bookId: "b0", startDate: `${year - 6}-01-04`, endDate: `${year - 6}-01-20`, state: "finished", rating: 3.5, thoughts: "Lu trop vite, un hiver sans neige." });
  const quote = (id: string, bookId: string, text: string, page: string) => ({ id, ...meta(3), bookId, text, page, date: `${year}-03-14`, tags: ["incipit"], comment: null });
  return Buffer.from(zipSync({ "bibliotheque.json": strToU8(JSON.stringify({
    app: "the-living-library", version: 2, exportedAt: new Date().toISOString(), books, readingSessions,
    reviews: [{ id: "r0", ...meta(1), bookId: "b0", sessionId: null, title: "La neige comme distance", text: "Rien n’est dit, tout est posé là, entre deux silences. La relecture m’a rendu sensible aux reflets : la vitre du train, le miroir, la nuit.", date: `${year}-02-11`, rating: 4.5, tags: ["hiver"], hidden: false }],
    notes: [{ id: "n0", ...meta(2), bookId: "b0", kind: "observation", text: "Le paysage se superpose au visage dans la vitre du train : toute l’esthétique du livre est dans cette image.", page: "14", date: `${year}-02-10`, tags: ["reflets"] }],
    quotes: [quote("q0", "b1", "Longtemps, je me suis couché de bonne heure.", "11"), quote("q1", "b3", "Là, tout n’est qu’ordre et beauté, Luxe, calme et volupté.", "84")],
    lists: [
      { id: "l0", ...meta(1), name: "Les livres qui m’ont marqué", description: "Ceux dont je me souviens de l’endroit où je les ai lus.", kind: "manual", bookIds: ["b9", "b1", "b0", "b11", "b17", "b3"], rules: null, coverBookId: null, visibility: "home" },
      { id: "l1", ...meta(1), name: "Mes lectures japonaises", description: null, kind: "smart", bookIds: [], rules: { filters: { language: "ja" }, sort: "rating", dir: "desc", limit: null }, coverBookId: null, visibility: "home" }],
    collections: [["c0", "Japon", "#2f5552", 5], ["c1", "Poésie", "#7a2e2e", 2], ["c2", "Essais et marches", "#5b6b3c", 0]].map(([id, name, color, plant], i) => ({ id, ...meta(i), name, description: null, color, plant })),
    covers: [], preferences: { displayName: "Camille", theme: "day", yearlyGoal: 24 },
  })) }));
}
