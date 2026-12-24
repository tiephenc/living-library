import type { YearReport } from "../domain/stats";
import { formatRating } from "../domain/text";
import { PLANTS, type PlantName } from "../ui/flora";
import { local } from "../data/db";

/** Affiche du bilan annuel, 1080 × 1350, dessinée sur l'appareil à partir des seules données réelles. */
export async function drawPoster(r: YearReport): Promise<Blob> {
  const serif = '"Shippori Mincho", Georgia, serif', sans = '"Instrument Sans Variable", system-ui, sans-serif', fell = '"IM Fell DW Pica", Georgia, serif';
  await Promise.all([`700 60px ${serif}`, `500 40px ${serif}`, `28px ${sans}`, `italic 30px ${fell}`].map((f) => document.fonts.load(f)));
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f1e9d5"; g.fillRect(0, 0, 1080, 1350);
  const plant = (name: PlantName, x: number, y: number, rot: number, k: number, fill: string) => {
    g.save(); g.translate(x, y); g.rotate((rot * Math.PI) / 180); g.scale(k, k);
    g.fillStyle = fill; g.fill(new Path2D(PLANTS[name].fill));
    g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1.2; g.stroke(new Path2D(PLANTS[name].line)); g.restore();
  };
  // La fenêtre, en haut de l'affiche.
  g.save(); g.beginPath(); g.rect(60, 60, 960, 470); g.clip();
  g.fillStyle = "#1d3527"; g.fillRect(60, 60, 960, 470);
  g.fillStyle = "#d9c38a"; g.beginPath(); g.arc(760, 235, 92, 0, 7); g.fill();
  plant("palm", 560, 560, -8, 1.8, "#4d6b4a"); plant("palm", 900, 570, 9, 2, "#4d6b4a");
  plant("banana", 990, 580, -16, 2.2, "#35543c"); plant("banana", 660, 590, -26, 1.7, "#35543c");
  plant("monstera", 860, 560, -18, 1.2, "#28442f"); plant("fern", 720, 560, 8, 1.2, "#28442f"); plant("fern", 1040, 40, 214, 1.4, "#152a1d");
  g.restore();
  const text = (s: string, x: number, y: number, font: string, color: string, max = 900, align: CanvasTextAlign = "left") => {
    g.font = font; g.fillStyle = color; g.textAlign = align;
    let t = s;
    while (t.length > 2 && g.measureText(t).width > max) t = `${t.slice(0, -2).trimEnd()}…`;
    g.fillText(t, x, y);
  };
  text("The Living Library", 110, 132, `500 34px ${serif}`, "#f1e9d5");
  text(String(r.year), 100, 400, `700 210px ${serif}`, "#f1e9d5");
  text("une année de lecture", 112, 464, `italic 38px ${fell}`, "#d9c38a");
  const ink = "#24291f", soft = "#6a6650", red = "#9c4a2c";
  const nf = (n: number) => n.toLocaleString("fr-FR").replace(/\u202f/g, "\u00a0");
  const figures: [string, string][] = [[nf(r.readings), r.readings > 1 ? "lectures achevées" : "lecture achevée"], [r.pages ? nf(r.pages) : "—", "pages"], [formatRating(r.average), "note moyenne"]];
  figures.forEach(([v, l], i) => { text(v, 60 + i * 330, 640, `700 78px ${serif}`, ink, 310); text(l, 62 + i * 330, 684, `26px ${sans}`, soft, 300); });
  const max = Math.max(1, ...r.months);
  r.months.forEach((n, i) => {
    const h = n ? Math.max(8, (n / max) * 110) : 2, x = 62 + i * 81;
    g.fillStyle = n ? "#4d6b4a" : "#cfc6ab"; g.beginPath(); g.roundRect(x, 850 - h, 60, h, n ? [5, 5, 0, 0] : 0); g.fill();
    if (n) text(String(n), x + 30, 838 - h, `24px ${sans}`, ink, 60, "center");
    text("JFMAMJJASOND"[i]!, x + 30, 884, `22px ${sans}`, soft, 60, "center");
  });
  text("Mes plus belles rencontres", 60, 968, `500 38px ${serif}`, ink);
  const best = r.best.slice(0, 4);
  for (const [i, x] of best.entries()) {
    const left = 60 + i * 246, top = 1000;
    const row = x.book.coverId ? await local().covers.get(x.book.coverId) : undefined;
    const buf = row?.thumb ?? row?.full;
    g.fillStyle = x.book.spineColor; g.fillRect(left, top, 130, 195);
    if (buf) try { const bmp = await createImageBitmap(new Blob([buf], { type: row!.mime })); g.drawImage(bmp, left, top, 130, 195); bmp.close(); } catch { /* la reliure de toile suffit */ }
    text(x.book.title, left, 1232, `500 25px ${serif}`, ink, 226);
    text(x.book.authors[0] ?? "", left, 1262, `21px ${sans}`, soft, 226);
    text(`${formatRating(x.rating)} sur 5`, left + 142, 1190, `22px ${sans}`, red, 100);
  }
  if (!best.length) text("Aucune lecture notée cette année.", 60, 1040, `italic 30px ${fell}`, soft);
  if (r.authors[0]) text(`Auteur le plus lu : ${r.authors[0].label}`, 60, 1316, `italic 28px ${fell}`, soft, 960);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Image impossible à créer"))), "image/png"));
}
