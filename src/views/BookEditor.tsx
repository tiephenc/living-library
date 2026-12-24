import { useEffect, useMemo, useRef, useState } from "react";
import type { Book, BookFormat, Orientation } from "../domain/types";
import { autoThickness, bookDimensions, DIM_LIMITS, FORMAT_PRESETS, SPINE_PALETTE } from "../domain/dimensions";
import { cleanIsbn, isValidIsbn } from "../domain/isbn";
import { unique } from "../domain/filters";
import { FORMAT_LABELS, formatBytes, LANGUAGES, ORIENTATION_LABELS, splitList } from "../domain/text";
import { removeCover, setCover, updateBook } from "../data/actions";
import { DEFAULT_CROP, drawCrop, loadImage, processCover, type Crop } from "../data/images";
import { downloadCover, isCopyable } from "../data/catalog";
import { Cover, Spine } from "../ui/book";
import { Button, Datalist, Field, IconButton, Segmented, Sheet } from "../ui/kit";
import { useApp } from "../ui/store";

type Draft = Omit<Pick<Book, "title" | "subtitle" | "publisher" | "publishedDate" | "isbn" | "language" | "series" | "description" | "format" | "spineColor" | "orientation" | "owned">, never> & {
  authors: string; genres: string; tags: string; pageCount: string; height: string; width: string; thickness: string;
};
const toDraft = (b: Book): Draft => ({
  title: b.title, subtitle: b.subtitle, publisher: b.publisher, publishedDate: b.publishedDate, isbn: b.isbn, language: b.language, series: b.series, description: b.description,
  format: b.format, spineColor: b.spineColor, orientation: b.orientation, owned: b.owned, authors: b.authors.join(", "), genres: b.genres.join(", "), tags: b.tags.join(", "),
  pageCount: b.pageCount ? String(b.pageCount) : "", height: b.height ? String(b.height) : "", width: b.width ? String(b.width) : "", thickness: b.thickness ? String(b.thickness) : "",
});
const number = (s: string, [min, max]: readonly [number, number]) => { const n = Number(s.replace(",", ".")); return s.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : null; };
const fromDraft = (d: Draft): Partial<Book> => {
  const t = (s: string | null) => s?.trim() || null;
  return {
    title: d.title.trim(), subtitle: t(d.subtitle), publisher: t(d.publisher), publishedDate: t(d.publishedDate), isbn: d.isbn ? cleanIsbn(d.isbn).slice(0, 13) || null : null, language: t(d.language), series: t(d.series), description: t(d.description),
    format: d.format, spineColor: d.spineColor, orientation: d.orientation, owned: d.owned, authors: splitList(d.authors), genres: splitList(d.genres), tags: splitList(d.tags),
    pageCount: number(d.pageCount, [1, 50000]), height: number(d.height, DIM_LIMITS.height), width: number(d.width, DIM_LIMITS.width), thickness: number(d.thickness, DIM_LIMITS.thickness),
  };
};

export default function BookEditor({ book, onClose }: { book: Book; onClose: () => void }) {
  const { lib, toast } = useApp();
  // La fiche telle qu'elle était à l'ouverture : seuls les champs réellement modifiés seront envoyés.
  const [origin] = useState(book);
  const [d, setD] = useState(() => toDraft(book));
  const [source, setSource] = useState<Blob | null>(null);
  const [crop, setCrop] = useState<Crop>(DEFAULT_CROP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const preview: Book = useMemo(() => ({ ...book, ...fromDraft(d), title: d.title || "Sans titre" }), [book, d]);
  const dims = bookDimensions(preview), preset = FORMAT_PRESETS[d.format];
  const options = useMemo(() => ({ authors: unique(lib.books.flatMap((b) => b.authors)), genres: unique(lib.books.flatMap((b) => b.genres)), publishers: unique(lib.books.map((b) => b.publisher)), series: unique(lib.books.map((b) => b.series)) }), [lib]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.title.trim()) { setError("Le titre est nécessaire."); return; }
    if (d.isbn && d.isbn !== origin.isbn && !isValidIsbn(d.isbn)) { setError("Cet ISBN n’est pas valide : il compte 10 ou 13 chiffres, dont une clé de contrôle."); return; }
    setBusy(true); setError("");
    try {
      const was = fromDraft(toDraft(origin)) as Record<string, unknown>;
      const patch = Object.fromEntries(Object.entries(fromDraft(d)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k])));
      if (Object.keys(patch).length) await updateBook(book.id, patch, origin as unknown as Record<string, unknown>);
      if (source) {
        const { cover, color } = await processCover(source, dims.width / dims.height, crop);
        await setCover(book.id, cover, d.spineColor === origin.spineColor ? { spineColor: color } : {});
        toast(`Couverture enregistrée (${formatBytes(cover.full.byteLength)})`);
      } else toast("Fiche enregistrée");
      onClose();
    } catch (err) { setError(err instanceof Error ? err.message : "L’enregistrement a échoué."); setBusy(false); }
  };
  const text = (k: "subtitle" | "publisher" | "publishedDate" | "series" | "isbn", label: string, extra: React.ComponentProps<"input"> = {}) =>
    <Field label={label}><input className="input" value={d[k] ?? ""} onChange={(e) => set(k, e.target.value)} {...extra} /></Field>;

  return (
    <Sheet title="Modifier la fiche" wide onClose={onClose} footer={<><Button onClick={onClose}>Annuler</Button><Button kind="primary" type="submit" form="book-form" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></>}>
      <form id="book-form" className="editor" onSubmit={save}>
        <section className="editor-look">
          <div className="editor-stage">
            {source ? <CropTool source={source} aspect={dims.width / dims.height} crop={crop} onChange={setCrop} onError={() => { setSource(null); setError("Cette image est illisible. Essayez un fichier JPEG, PNG ou WebP."); }} />
              : <div className="editor-preview"><Cover book={preview} size="full" /><Spine book={preview} scale={0.8} /></div>}
          </div>
          <div className="row">
            <label className="btn btn-plain">{book.coverId || source ? "Remplacer la couverture" : "Importer une couverture"}
              <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setCrop(DEFAULT_CROP); setSource(f); setError(""); } e.target.value = ""; }} /></label>
            {!source && !book.coverId && book.remoteCover && isCopyable(book.remoteCoverSource) &&
              <Button onClick={async () => { try { setSource(await downloadCover(book.remoteCover!)); } catch (e) { setError((e as Error).message); } }}>En garder une copie</Button>}
            {source && <Button onClick={() => setSource(null)}>Renoncer</Button>}
            {!source && (book.coverId || book.remoteCover) && <Button kind="danger" onClick={async () => { await removeCover(book.id); toast("Couverture retirée"); }}>Retirer</Button>}
          </div>
          <p className="hint" data-testid="dims">{Math.round(dims.height)} × {Math.round(dims.width)} × {String(dims.thickness).replace(".", ",")} mm{!d.thickness && ", épaisseur calculée d’après les pages"}</p>
          <Segmented<Orientation> label="Orientation sur l’étagère" value={d.orientation} onChange={(v) => set("orientation", v)} options={(Object.keys(ORIENTATION_LABELS) as Orientation[]).map((v) => ({ value: v, label: ORIENTATION_LABELS[v] }))} />
          <fieldset><legend>Couleur de tranche</legend><div className="swatches">{SPINE_PALETTE.map((c) => <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Couleur ${c}`} aria-pressed={c === d.spineColor} onClick={() => set("spineColor", c)} />)}
            <label className="swatch swatch-free" style={{ background: d.spineColor }}><span className="visually-hidden">Autre couleur</span><input type="color" value={d.spineColor} onChange={(e) => set("spineColor", e.target.value)} /></label></div></fieldset>
          <div className="form-grid">
            <Field label="Format"><select className="input" value={d.format} onChange={(e) => set("format", e.target.value as BookFormat)}>{Object.entries(FORMAT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {([["height", "Hauteur (mm)", preset.height], ["width", "Largeur (mm)", preset.width], ["thickness", "Épaisseur (mm)", autoThickness(preview.pageCount, d.format)]] as const).map(([k, l, ph]) =>
              <Field key={k} label={l}><input className="input" inputMode="decimal" placeholder={String(ph).replace(".", ",")} value={d[k]} onChange={(e) => set(k, e.target.value)} /></Field>)}
          </div>
        </section>
        <section className="stack-form">
          <Field label="Titre"><input className="input" required maxLength={500} value={d.title} onChange={(e) => set("title", e.target.value)} /></Field>
          {text("subtitle", "Sous-titre", { maxLength: 500 })}
          <Field label="Auteurs, séparés par des virgules"><input className="input" value={d.authors} list="auteurs" onChange={(e) => set("authors", e.target.value)} /></Field>
          <div className="form-grid">
            {text("publisher", "Éditeur", { list: "editeurs", maxLength: 300 })}{text("publishedDate", "Date de publication", { placeholder: "1942", maxLength: 40 })}
            <Field label="Nombre de pages"><input className="input" inputMode="numeric" value={d.pageCount} onChange={(e) => set("pageCount", e.target.value)} /></Field>
            {text("isbn", "ISBN", { inputMode: "numeric" })}
            <Field label="Langue"><select className="input" value={d.language ?? ""} onChange={(e) => set("language", e.target.value || null)}><option value="">Non précisée</option>{Object.entries({ ...LANGUAGES, ...(d.language && !LANGUAGES[d.language] ? { [d.language]: d.language } : {}) }).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            {text("series", "Collection éditoriale", { list: "series", maxLength: 300 })}
          </div>
          <Field label="Genres, séparés par des virgules"><input className="input" value={d.genres} list="genres" onChange={(e) => set("genres", e.target.value)} /></Field>
          <Field label="Tags, séparés par des virgules"><input className="input" value={d.tags} onChange={(e) => set("tags", e.target.value)} /></Field>
          <Field label="Description"><textarea className="input" rows={5} maxLength={20000} value={d.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field>
          <label className="check"><input type="checkbox" checked={d.owned} onChange={(e) => set("owned", e.target.checked)} />Je possède ce livre</label>
          {error && <p role="alert" className="form-error">{error}</p>}
        </section>
        <Datalist id="auteurs" values={options.authors} /><Datalist id="genres" values={options.genres} /><Datalist id="editeurs" values={options.publishers} /><Datalist id="series" values={options.series} />
      </form>
    </Sheet>
  );
}

/** Recadrage tactile : glisser pour placer, curseur pour agrandir, flèches au clavier. */
function CropTool({ source, aspect, crop, onChange, onError }: { source: Blob; aspect: number; crop: Crop; onChange: (c: Crop) => void; onError: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const W = 480, H = Math.round(W / aspect);
  useEffect(() => {
    let alive = true;
    loadImage(source).then((i) => alive && setImg(i), () => alive && onError());
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  useEffect(() => { const g = ref.current?.getContext("2d"); if (g && img) drawCrop(g, img, W, H, crop); }, [img, crop, H]);
  return (
    <div className="crop">
      <canvas ref={ref} width={W} height={H} tabIndex={0} aria-label="Cadrage : glissez l’image, ou utilisez les flèches"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={(e) => { if (!last.current) return; const r = e.currentTarget.getBoundingClientRect(); onChange({ ...crop, x: crop.x + (e.clientX - last.current.x) / r.width, y: crop.y + (e.clientY - last.current.y) / r.height }); last.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }}
        onKeyDown={(e) => { const m = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (m) { e.preventDefault(); onChange({ ...crop, x: crop.x + m[0] * 0.02, y: crop.y + m[1] * 0.02 }); } }} />
      <div className="crop-tools"><label><span className="visually-hidden">Zoom</span><input type="range" min={0.6} max={3} step={0.01} value={crop.zoom} aria-label="Zoom" onChange={(e) => onChange({ ...crop, zoom: Number(e.target.value) })} /></label>
        <IconButton icon="rotate" label="Pivoter" onClick={() => onChange({ ...crop, x: 0, y: 0, rotation: (crop.rotation + 90) % 360 })} /></div>
    </div>
  );
}
