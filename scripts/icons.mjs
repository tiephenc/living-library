// Écrit le favicon.svg de chaque application à partir de l'emblème commun, puis les icônes PNG (Playwright requis).
import { chromium } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { iconSvg } from "../src/ui/emblem.mjs";

const APPS = {
  public: { ground: "#1d3527", page: "#f1e9d5", disc: "#d9a05b", leaf: "#8fb37e" },
  "cinema/public": { ground: "#33192a", page: "#f4e8d4", disc: "#d9a957", leaf: "#c9788e" },
  "music/public": { ground: "#14323a", page: "#f1e9d5", disc: "#d9a05b", leaf: "#7fb7b3" },
};
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [dir, colors] of Object.entries(APPS)) {
  if (!existsSync(dir)) continue;
  writeFileSync(`${dir}/favicon.svg`, iconSvg(colors));
  const svg = readFileSync(`${dir}/favicon.svg`, "utf8");
  for (const [file, size, full] of [["apple-touch-icon", 180, true], ["icon-192", 192], ["icon-512", 512], ["icon-maskable-512", 512, true]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${full ? svg.replace('rx="112"', "") : svg}`);
    await page.screenshot({ path: `${dir}/${file}.png`, omitBackground: true });
  }
}
await browser.close();
