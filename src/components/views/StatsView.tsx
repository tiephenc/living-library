"use client";

import { useState } from "react";
import { computeStats, yearReport, type Count } from "@/lib/domain/stats";
import { languageName } from "@/lib/domain/text";
import { downloadFile } from "@/lib/backup";
import { useApp } from "../context";
import { Empty, Icon, PageHeader, Stars } from "../ui";
import { drawPoster } from "./poster";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const nf = (n: number) => n.toLocaleString("fr-FR");

function Bars({ data, total }: { data: Count[]; total?: number }) {
  const max = total ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="flex flex-col gap-2">
      {data.map((d) => (
        <li key={d.label} className="text-sm">
          <span className="flex justify-between gap-3"><span className="truncate">{d.label}</span><span className="tabular-nums text-cream/60">{d.value}</span></span>
          <span className="mt-1 block h-1.5 rounded-full bg-cream/10"><span className="block h-full rounded-full bg-gradient-to-r from-moss to-brass" style={{ width: `${(d.value / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

function Columns({ values, labels, caption }: { values: number[]; labels: string[]; caption: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-36 items-end gap-1" role="img" aria-label={`${caption} : ${labels.map((l, i) => `${l} ${values[i]}`).join(", ")}`}>
      {values.map((v, i) => (
        <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-[0.65rem] text-cream/55">
          <span>{v || ""}</span>
          <span className="w-full rounded-t bg-gradient-to-t from-teak to-brass" style={{ height: `${(v / max) * 70}%`, minHeight: v ? 4 : 1 }} />
          <span>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

export default function StatsView() {
  const app = useApp();
  const { books, readings, toast } = app;
  const current = String(new Date().getFullYear());
  const logged = [...new Set(readings.filter((r) => r.endDate && r.state === "finished").map((r) => r.endDate!.slice(0, 4)))].sort().reverse();
  const years = [...new Set([current, ...logged])].sort().reverse();
  const [year, setYear] = useState(logged[0] ?? current);
  const s = computeStats(app);
  const report = yearReport(app, Number(year));

  if (!books.length) return <><PageHeader eyebrow="Statistiques" title="Bilan" /><Empty title="Le bilan viendra avec les premiers livres" /></>;

  const exportPoster = async () => {
    try {
      const blob = await drawPoster(report);
      const file = new File([blob], `bilan-lecture-${year}.png`, { type: "image/png" });
      if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else downloadFile(blob, file.name, "image/png");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast("Export de l’image impossible sur ce navigateur");
    }
  };

  const figures: [string, string][] = [
    [nf(s.owned), "livres possédés"], [nf(s.read), "livres lus"], [nf(s.pagesRead), "pages lues"],
    [s.averageRating ? `${s.averageRating.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ★` : "—", "note moyenne"],
  ];

  return (
    <>
      <PageHeader eyebrow="Statistiques" title="Bilan" />

      <section className="anim-rise relative overflow-hidden rounded-[2rem] border border-brass/30 bg-[radial-gradient(120%_90%_at_90%_0%,#3d5a3c,transparent_60%),linear-gradient(170deg,#1d2d22,#0e1611)] p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Mon année de lecture</p>
            <p className="serif text-6xl italic text-brass">{year}</p>
          </div>
          <select aria-label="Année du bilan" className="input !w-auto" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
        </div>
        {report.count ? (
          <>
            <p className="serif mt-3 text-2xl">{report.count} lecture{report.count > 1 ? "s" : ""} · {nf(report.pages)} pages{report.average && ` · ${report.average.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ★`}</p>
            <div className="mt-4"><Columns values={report.months} labels={MONTHS} caption="Lectures par mois" /></div>
            {report.best.length > 0 && (
              <ol className="mt-4 flex flex-col gap-1">
                {report.best.map((x, i) => (
                  <li key={x.book.id} className="flex items-baseline gap-3">
                    <span className="serif italic text-brass">{i + 1}</span>
                    <a href={`#/livre/${x.book.id}`} className="serif min-w-0 flex-1 truncate">{x.book.title}</a>
                    <Stars value={x.rating} size={11} />
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 text-sm text-cream/65">{[report.topAuthor && `Compagnon de l’année : ${report.topAuthor.label}`, report.topGenre && `Genre : ${report.topGenre.label}`].filter(Boolean).join(" · ")}</p>
            <button className="btn btn-primary mt-4" onClick={exportPoster}><Icon name="chart" />Exporter en image</button>
          </>
        ) : <p className="serif mt-4 italic text-cream/65">Aucune lecture datée cette année. Consignez-en une dans le Journal.</p>}
      </section>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {figures.map(([v, l]) => (
          <div key={l} className="card flex flex-col-reverse p-4"><dt className="text-xs text-cream/55">{l}</dt><dd className="serif text-3xl">{v}</dd></div>
        ))}
      </dl>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-3 text-lg">Extrêmes</h2>
          {[["Le plus long", s.longest], ["Le plus court", s.shortest]].map(([label, b]) => typeof b === "object" && (
            <a key={String(label)} href={`#/livre/${b.id}`} className="flex justify-between gap-3 py-1 text-sm"><span className="text-cream/55">{String(label)}</span><span className="truncate">{b.title} · {b.pageCount} p.</span></a>
          ))}
          {s.wished > 0 && <p className="mt-2 text-sm text-cream/55">{s.wished} livre(s) sur la liste d’achats.</p>}
        </section>
        <section className="card p-4">
          <h2 className="mb-3 text-lg">Répartition des notes</h2>
          <Columns values={s.ratings.map((r) => r.value)} labels={s.ratings.map((r) => r.label.replace(".5", "½"))} caption="Notes" />
        </section>
        {s.years.length > 0 && <section className="card p-4"><h2 className="mb-3 text-lg">Au fil des années</h2><Columns values={s.years.map((y) => y.value)} labels={s.years.map((y) => y.label)} caption="Lectures par année" /></section>}
        {s.authors.length > 0 && <section className="card p-4"><h2 className="mb-3 text-lg">Auteurs les plus lus</h2><Bars data={s.authors.slice(0, 6)} /></section>}
        {s.genres.length > 0 && <section className="card p-4"><h2 className="mb-3 text-lg">Genres sur les étagères</h2><Bars data={s.genres.slice(0, 8)} /></section>}
        <section className="card p-4"><h2 className="mb-3 text-lg">Langues</h2><Bars data={s.languages.slice(0, 8).map((l) => ({ ...l, label: l.label === "?" ? "Non précisée" : languageName(l.label) }))} total={s.owned || 1} /></section>
      </div>
      <p className="mt-4 text-xs text-cream/40">Les pages lues comptent chaque relecture ; un livre marqué « Lu » sans entrée au journal compte une fois.</p>
    </>
  );
}
