"use client";

import { useState } from "react";
import type { Book, BookFormat, CropParams, Finish, Orientation } from "@/lib/types";
import { autoThickness, bookDimensions, DIM_LIMITS, FORMAT_PRESETS, SPINE_PALETTE } from "@/lib/domain/dimensions";
import { cleanIsbn } from "@/lib/domain/isbn";
import { FORMAT_LABELS, LANGUAGES, splitList } from "@/lib/domain/text";
import { db } from "@/lib/store/db";
import { addBook, removeCover, saveCover, updateBook } from "@/lib/store/actions";
import { DEFAULT_CROP, processCover } from "@/lib/images";
import { useApp } from "../context";
import { BookCover } from "../ui";
import CoverEditor from "./CoverEditor";

export default function BookEditor({ book, initialTitle = "", initialIsbn = "", onSaved }: { book?: Book; initialTitle?: string; initialIsbn?: string; onSaved: (id: string) => void }) {
  const { books } = useApp();
  const [f, setF] = useState(() => ({
    title: book?.title ?? initialTitle, subtitle: book?.subtitle ?? "", authors: book?.authors.join(", ") ?? "",
    publisher: book?.publisher ?? "", publishedDate: book?.publishedDate ?? "", pageCount: book?.pageCount ? String(book.pageCount) : "",
    isbn: book?.isbn ?? initialIsbn, language: book?.language ?? (book ? "" : "fr"), genres: book?.genres.join(", ") ?? "", series: book?.series ?? "",
    description: book?.description ?? "", tags: book?.tags.join(", ") ?? "", owned: book?.owned ?? true,
    format: (book?.format ?? "broche") as BookFormat, finish: (book?.finish ?? "paper") as Finish,
    orientation: (book?.orientation ?? "spine") as Orientation, placement: book?.placement ?? ("auto" as const),
    spineColor: book?.spineColor ?? "", height: String(book?.dims?.height ?? ""), width: String(book?.dims?.width ?? ""), thickness: String(book?.dims?.thickness ?? ""),
  }));
  const [source, setSource] = useState<Blob | null>(null);
  const [fresh, setFresh] = useState(false);
  const [crop, setCrop] = useState<CropParams>(DEFAULT_CROP);
  const [dropCover, setDropCover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const pages = Math.max(0, Math.round(Number(f.pageCount) || 0)) || null;
  const dims = { height: Number(f.height) || undefined, width: Number(f.width) || undefined, thickness: Number(f.thickness) || undefined };
  const effective = bookDimensions({ format: f.format, pageCount: pages, dims });

  const text = (k: "title" | "subtitle" | "authors" | "publisher" | "publishedDate" | "isbn" | "genres" | "series" | "tags", label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field">{label}<input className="input" value={f[k]} onChange={(e) => set(k, e.target.value)} {...props} /></label>
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) { setError("Le titre est nécessaire."); return; }
    setBusy(true);
    setError("");
    try {
      const data = {
        title: f.title.trim(), subtitle: f.subtitle.trim(), authors: splitList(f.authors), publisher: f.publisher.trim(),
        publishedDate: f.publishedDate.trim(), pageCount: pages, isbn: cleanIsbn(f.isbn), language: f.language, genres: splitList(f.genres),
        series: f.series.trim(), description: f.description.trim(), tags: splitList(f.tags), owned: f.owned, format: f.format,
        finish: f.finish, orientation: f.orientation, placement: f.placement,
        dims: dims.height || dims.width || dims.thickness ? dims : undefined,
        ...(f.spineColor ? { spineColor: f.spineColor } : {}),
      };
      // L'image est traitée avant d'écrire, pour ne pas créer de livre à moitié enregistré.
      const processed = source ? await processCover(source, effective.width / effective.height, crop) : null;
      let id = book?.id;
      if (id) await updateBook(id, data);
      else id = (await addBook(data)).id;
      if (processed) await saveCover(id, processed.data, !f.spineColor && fresh ? processed.color : undefined);
      else if (dropCover) await removeCover(id);
      onSaved(id);
    } catch (err) {
      setError(err instanceof Error && err.name === "QuotaExceededError" ? "Espace de stockage insuffisant sur cet appareil." : `Enregistrement impossible : ${err instanceof Error ? err.message : err}`);
      setBusy(false);
    }
  };

  const recrop = async () => {
    const cover = await db.covers.get(book!.coverId!);
    if (!cover) return;
    setSource(new Blob([cover.original ?? cover.full], { type: cover.mime }));
    setCrop(cover.original && cover.crop ? cover.crop : DEFAULT_CROP);
    setFresh(false);
  };

  const duplicate = !book && f.title.trim() && books.find((b) => (f.isbn && b.isbn === cleanIsbn(f.isbn)) || (b.title.toLowerCase() === f.title.trim().toLowerCase() && b.authors.join(", ").toLowerCase() === f.authors.trim().toLowerCase()));

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {text("title", "Titre *", { required: true, autoComplete: "off" })}
      {text("authors", "Auteur(s), séparés par des virgules", { list: "known-authors" })}
      <datalist id="known-authors">{[...new Set(books.flatMap((b) => b.authors))].map((a) => <option key={a} value={a} />)}</datalist>
      {duplicate && <p className="text-sm text-brass">Un livre semblable est déjà dans la bibliothèque. L’enregistrement créera un second exemplaire.</p>}
      {!book && <button className="btn btn-primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>}

      <details open={!!book} className="card p-3">
        <summary className="min-h-10 cursor-pointer py-2 font-medium">Couverture et apparence</summary>
        <div className="flex flex-col gap-4 pt-2">
          {source ? (
            <CoverEditor source={source} aspect={effective.width / effective.height} crop={crop} onChange={setCrop} />
          ) : (
            book && !dropCover && <BookCover book={book} size="full" className="mx-auto w-32" />
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <label className="btn">
              {source || book?.coverId ? "Remplacer l’image" : "Importer une couverture"}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setSource(file); setCrop(DEFAULT_CROP); setFresh(true); setDropCover(false);
              }} />
            </label>
            {book?.coverId && !source && !dropCover && <button type="button" className="btn" onClick={recrop}>Recadrer</button>}
            {(source || book?.coverId || book?.remoteCover) && !dropCover && (
              <button type="button" className="btn btn-danger" onClick={() => { setSource(null); setDropCover(!!book); }}>Retirer</button>
            )}
          </div>
          <fieldset>
            <legend className="field mb-2">Couleur de tranche</legend>
            <div className="flex flex-wrap gap-2">
              {SPINE_PALETTE.map((c) => (
                <button type="button" key={c} aria-label={`Couleur ${c}`} aria-pressed={f.spineColor === c} className="h-10 w-10 rounded-full border-2" style={{ background: c, borderColor: f.spineColor === c ? "#fff" : "transparent" }} onClick={() => set("spineColor", c)} />
              ))}
              <input type="color" aria-label="Couleur libre" className="h-10 w-14 rounded-lg bg-transparent" value={f.spineColor || "#2f4a3a"} onChange={(e) => set("spineColor", e.target.value)} />
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className="field">Format
              <select className="input" value={f.format} onChange={(e) => set("format", e.target.value as BookFormat)}>
                {Object.entries(FORMAT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="field">Matière
              <select className="input" value={f.finish} onChange={(e) => set("finish", e.target.value as Finish)}>
                <option value="paper">Papier</option><option value="cloth">Toile</option><option value="leather">Cuir</option>
              </select>
            </label>
            <label className="field">Présentation
              <select className="input" value={f.orientation} onChange={(e) => set("orientation", e.target.value as Orientation)}>
                <option value="spine">Tranche visible</option><option value="face">De face</option><option value="flat">Couché</option>
              </select>
            </label>
            <label className="field">Rangement
              <select className="input" value={f.placement} onChange={(e) => set("placement", e.target.value as "auto" | "study")}>
                <option value="auto">Grande bibliothèque</option><option value="study">Cabinet (référence)</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(["height", "width", "thickness"] as const).map((k) => (
              <label key={k} className="field">{{ height: "Hauteur", width: "Largeur", thickness: "Épaisseur" }[k]} (mm)
                <input className="input" type="number" inputMode="decimal" step="0.1" min={DIM_LIMITS[k][0]} max={DIM_LIMITS[k][1]} value={f[k]}
                  placeholder={String(k === "thickness" ? autoThickness(pages, f.format) : FORMAT_PRESETS[f.format][k])} onChange={(e) => set(k, e.target.value)} />
              </label>
            ))}
          </div>
          <p className="text-xs text-cream/55" data-testid="dims-summary">
            Rendu : {effective.height} × {effective.width} × {effective.thickness.toLocaleString("fr-FR")} mm. Champs vides = calcul automatique selon le format et les pages.
          </p>
        </div>
      </details>

      <details open={!!book} className="card p-3">
        <summary className="min-h-10 cursor-pointer py-2 font-medium">Informations bibliographiques</summary>
        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          {text("subtitle", "Sous-titre")}
          {text("publisher", "Éditeur")}
          {text("publishedDate", "Date de publication")}
          <label className="field">Nombre de pages<input className="input" type="number" inputMode="numeric" min={1} value={f.pageCount} onChange={(e) => set("pageCount", e.target.value)} /></label>
          {text("isbn", "ISBN", { inputMode: "numeric" })}
          <label className="field">Langue
            <select className="input" value={f.language} onChange={(e) => set("language", e.target.value)}>
              <option value="">Non précisée</option>
              {Object.entries(LANGUAGES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              {f.language && !LANGUAGES[f.language] && <option value={f.language}>{f.language}</option>}
            </select>
          </label>
          {text("genres", "Genre(s)")}
          {text("series", "Série ou collection")}
          {text("tags", "Tags personnels")}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-[#e0ad66]" checked={!f.owned} onChange={(e) => set("owned", !e.target.checked)} />
            À acheter (pas encore sur les étagères)
          </label>
          <label className="field sm:col-span-2">Description<textarea className="input min-h-28" value={f.description} onChange={(e) => set("description", e.target.value)} /></label>
        </div>
      </details>

      {error && <p role="alert" className="text-sm text-[#ffb3a1]">{error}</p>}
      <button className="btn btn-primary" disabled={busy}>{busy ? "Enregistrement…" : book ? "Enregistrer les modifications" : "Enregistrer"}</button>
    </form>
  );
}
