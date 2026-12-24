import type { yearReport } from "@/lib/domain/stats";

/** Affiche du bilan annuel (1080×1350), dessinée localement. */
export async function drawPoster(report: ReturnType<typeof yearReport>): Promise<Blob> {
  await Promise.all([document.fonts.load('italic 200px "Fraunces Variable"'), document.fonts.load('32px "Instrument Sans Variable"')]);
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, 1350);
  bg.addColorStop(0, "#24382a");
  bg.addColorStop(1, "#0b120e");
  g.fillStyle = bg;
  g.fillRect(0, 0, 1080, 1350);
  // Feuillage stylisé dans les angles
  const leaf = (x: number, y: number, angle: number, len: number, color: string) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.5, -len * 0.24, len, 0);
    g.quadraticCurveTo(len * 0.5, len * 0.24, 0, 0);
    g.fill();
    g.restore();
  };
  for (let i = 0; i < 9; i++) leaf(1100, -20, 1.55 + i * 0.2, 250 + (i % 3) * 80, i % 2 ? "#3f5c3899" : "#5d7a4888");

  const serif = '"Fraunces Variable", Georgia, serif';
  const sans = '"Instrument Sans Variable", sans-serif';
  const text = (s: string, x: number, y: number, font: string, color = "#f4efe3", max = 920) => {
    g.font = font;
    g.fillStyle = color;
    let t = s;
    while (t.length > 3 && g.measureText(t).width > max) t = t.slice(0, -2) + "…";
    g.fillText(t, x, y);
  };
  text("THE LIVING LIBRARY", 80, 110, `600 26px ${sans}`, "#e0ad66");
  text("Mon année de lecture", 80, 180, `44px ${serif}`);
  text(String(report.year), 70, 370, `italic 200px ${serif}`, "#e0ad66");
  const figures: [string, string][] = [
    [String(report.count), "lectures"],
    [report.pages.toLocaleString("fr-FR").replace(/\u202f/g, " "), "pages"],
    [report.average ? report.average.toFixed(1).replace(".", ",") : "—", "note moyenne"],
  ];
  figures.forEach(([v, l], i) => {
    text(v, 80 + i * 320, 480, `72px ${serif}`, "#f4efe3", 300);
    text(l, 80 + i * 320, 522, `28px ${sans}`, "#f4efe399");
  });
  const max = Math.max(1, ...report.months);
  report.months.forEach((n, i) => {
    const h = (n / max) * 190;
    g.fillStyle = n ? "#c68f52" : "#f4efe322";
    g.fillRect(80 + i * 77, 790 - Math.max(h, 4), 56, Math.max(h, 4));
    text("JFMAMJJASOND"[i], 98 + i * 77, 830, `24px ${sans}`, "#f4efe399");
  });
  text("MES PLUS BELLES RENCONTRES", 80, 910, `600 24px ${sans}`, "#e0ad66");
  report.best.forEach((x, i) => {
    const y = 975 + i * 66;
    text(`${i + 1}`, 80, y, `italic 40px ${serif}`, "#e0ad66");
    text(x.book.title, 140, y, `38px ${serif}`, "#f4efe3", 700);
    text(`${String(x.rating).replace(".", ",")} ★`, 900, y, `30px ${sans}`, "#e0ad66");
  });
  if (report.topAuthor) text(`Compagnon de l’année : ${report.topAuthor.label}`, 80, 1300, `italic 30px ${serif}`, "#f4efe3aa");
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas"))), "image/png"));
}
