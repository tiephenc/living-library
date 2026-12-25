// Régénère les icônes PNG des deux applications à partir de leur favicon.svg (Playwright requis).
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const browser = await chromium.launch();
const page = await browser.newPage();
for (const dir of ["public", "cinema/public"]) {
 const svg = readFileSync(`${dir}/favicon.svg`, "utf8");
 for (const [file, size, full] of [["apple-touch-icon", 180, true], ["icon-192", 192], ["icon-512", 512], ["icon-maskable-512", 512, true]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${full ? svg.replace('rx="112"', "") : svg}`);
  await page.screenshot({ path: `${dir}/${file}.png`, omitBackground: true });
 }
}
await browser.close();
