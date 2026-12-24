/** Sauvegarde complète versionnée : archive ZIP (library.json + images des couvertures). */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import type { Book, BookList, Cover, Note, Reading, Settings } from "./types";
import { normalize } from "./domain/text";
import { toIsbn13 } from "./domain/isbn";
import { db as defaultDb, type LibraryDB } from "./store/db";

export const BACKUP_VERSION = 1;

export interface BackupData {
  books: Book[];
  readings: Reading[];
  notes: Note[];
  lists: BookList[];
  covers: Cover[];
  settings?: Partial<Settings>;
  exportedAt: string;
}

export async function createBackup(database: LibraryDB = defaultDb): Promise<Uint8Array> {
  const [books, readings, notes, lists, covers, settings] = await Promise.all([
    database.books.toArray(), database.readings.toArray(), database.notes.toArray(),
    database.lists.toArray(), database.covers.toArray(), database.settings.get("settings"),
  ]);
  const files: Zippable = {};
  const coverMeta = covers.map(({ full, thumb, original, ...meta }) => {
    const put = (name: string, buf: ArrayBuffer) => { files[name] = [new Uint8Array(buf.slice(0)), { level: 0 }]; };
    put(`covers/${meta.id}.jpg`, full);
    put(`covers/${meta.id}.thumb.jpg`, thumb);
    if (original) put(`covers/${meta.id}.orig.jpg`, original);
    return meta;
  });
  const safeSettings = settings ? { ...settings, googleApiKey: "" } : undefined;
  files["library.json"] = strToU8(JSON.stringify({
    app: "the-living-library", version: BACKUP_VERSION, exportedAt: new Date().toISOString(),
    books, readings, notes, lists, covers: coverMeta, settings: safeSettings,
  }));
  return zipSync(files);
}

export function parseBackup(bytes: Uint8Array): BackupData {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error("Ce fichier n’est pas une sauvegarde lisible (archive ZIP attendue).");
  }
  if (!files["library.json"]) throw new Error("Archive invalide : library.json est absent.");
  const json = JSON.parse(strFromU8(files["library.json"]));
  if (json.app !== "the-living-library") throw new Error("Cette archive ne provient pas de The Living Library.");
  if (json.version > BACKUP_VERSION) throw new Error("Sauvegarde créée par une version plus récente : mettez l’application à jour.");
  for (const key of ["books", "readings", "notes", "lists", "covers"])
    if (!Array.isArray(json[key])) throw new Error(`Sauvegarde corrompue : « ${key} » manquant.`);
  if (json.books.some((b: Book) => !b.id || typeof b.title !== "string" || !Array.isArray(b.authors)))
    throw new Error("Sauvegarde corrompue : certains livres sont incomplets.");
  const buffer = (name: string) => files[name]?.slice().buffer as ArrayBuffer | undefined;
  const covers: Cover[] = json.covers.map((c: Omit<Cover, "full" | "thumb">) => {
    const full = buffer(`covers/${c.id}.jpg`);
    if (!full) throw new Error("Sauvegarde corrompue : une couverture est manquante.");
    return { ...c, full, thumb: buffer(`covers/${c.id}.thumb.jpg`) ?? full, original: buffer(`covers/${c.id}.orig.jpg`) };
  });
  return { ...json, covers };
}

const titleKey = (b: Book) => `${normalize(b.title)}|${normalize(b.authors[0] ?? "")}`;

/** Doublons probables : même ISBN, ou même titre + auteur, sous un identifiant différent. */
export function findDuplicates(existing: Book[], incoming: Book[]): Map<string, string> {
  const ids = new Set(existing.map((b) => b.id));
  const byIsbn = new Map(existing.filter((b) => b.isbn).map((b) => [toIsbn13(b.isbn!), b.id]));
  const byTitle = new Map(existing.map((b) => [titleKey(b), b.id]));
  const out = new Map<string, string>();
  for (const b of incoming) {
    if (ids.has(b.id)) continue;
    const match = (b.isbn && byIsbn.get(toIsbn13(b.isbn))) || byTitle.get(titleKey(b));
    if (match) out.set(b.id, match);
  }
  return out;
}

export interface ImportOptions {
  mode: "merge" | "replace";
  duplicates: "keep" | "merge";
}

export async function applyImport(data: BackupData, options: ImportOptions, database: LibraryDB = defaultDb) {
  const report = { added: 0, updated: 0, kept: 0, merged: 0 };
  const tables = [database.books, database.covers, database.readings, database.notes, database.lists, database.settings];
  await database.transaction("rw", tables, async () => {
    if (options.mode === "replace") await Promise.all(tables.map((t) => t.clear()));
    const existing = await database.books.toArray();
    const byId = new Map(existing.map((b) => [b.id, b]));
    const dupes = options.duplicates === "merge" ? findDuplicates(existing, data.books) : new Map<string, string>();
    const remap = (id: string) => dupes.get(id) ?? id;
    const acceptedCovers = new Set<string>();

    for (const book of data.books) {
      const target = dupes.get(book.id);
      if (target) {
        // Fusion : on complète les champs vides, sans rien écraser.
        const current = byId.get(target)!;
        const merged: Record<string, unknown> = { ...current };
        for (const [k, v] of Object.entries(book)) {
          const old = merged[k];
          if (old === undefined || old === null || old === "" || (Array.isArray(old) && !old.length)) merged[k] = v;
        }
        merged.tags = [...new Set([...current.tags, ...book.tags])];
        merged.favorite = current.favorite || book.favorite;
        merged.id = current.id;
        if (!current.coverId && book.coverId) acceptedCovers.add(book.coverId);
        await database.books.put(merged as unknown as Book);
        report.merged++;
        continue;
      }
      const current = byId.get(book.id);
      if (current && current.updatedAt >= book.updatedAt) { report.kept++; continue; }
      await database.books.put(book);
      if (book.coverId) acceptedCovers.add(book.coverId);
      if (current) report.updated++; else report.added++;
    }

    for (const cover of data.covers) {
      if (!acceptedCovers.has(cover.id)) continue;
      await database.covers.where("bookId").equals(remap(cover.bookId)).delete();
      await database.covers.put({ ...cover, bookId: remap(cover.bookId) });
    }
    for (const r of data.readings) {
      const current = await database.readings.get(r.id);
      if (!current || current.updatedAt < r.updatedAt) await database.readings.put({ ...r, bookId: remap(r.bookId) });
    }
    for (const n of data.notes) {
      const current = await database.notes.get(n.id);
      if (!current || current.updatedAt < n.updatedAt) await database.notes.put({ ...n, bookId: remap(n.bookId) });
    }
    for (const list of data.lists) {
      const incoming = { ...list, bookIds: [...new Set(list.bookIds.map(remap))] };
      const current = await database.lists.get(list.id);
      if (!current) { await database.lists.put(incoming); continue; }
      const [first, second] = current.updatedAt >= incoming.updatedAt ? [current, incoming] : [incoming, current];
      await database.lists.put({ ...first, bookIds: [...new Set([...first.bookIds, ...second.bookIds])] });
    }
    if (data.settings && options.mode === "replace") {
      await database.settings.put({ ...(data.settings as Settings), key: "settings" });
    }
  });
  return report;
}

export function downloadFile(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
