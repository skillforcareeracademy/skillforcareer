#!/usr/bin/env node
/**
 * Turns the drawn share cards into small JPEGs the site serves as-is
 * (public/images/share/cards/<theme>.jpg). The drawing is a ~650 KB PNG and
 * WhatsApp drops preview pictures much over 300 KB; these come out ~100 KB.
 *
 * Run against a local server (npm run dev) after changing the card design, and
 * before each season's dates if its year is new:
 *
 *   node scripts/render-share-cards.mjs [baseUrl] [theme ...]
 *   node scripts/render-share-cards.mjs http://localhost:3000 christmas-2027 newyear-2028
 */
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";

const [base = "http://localhost:3000", ...given] = process.argv.slice(2);
const themes = given.length ? given : ["christmas-2026", "newyear-2027", "default-v2", "christmas-2027", "newyear-2028"];
const dir = new URL("../public/images/share/cards/", import.meta.url);
await mkdir(dir, { recursive: true });

for (const theme of themes) {
  const res = await fetch(`${base}/share-image/${theme}?draw=1`);
  if (!res.ok) throw new Error(`${theme}: HTTP ${res.status}`);
  const jpeg = await sharp(Buffer.from(await res.arrayBuffer())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  await writeFile(new URL(`${theme}.jpg`, dir), jpeg);
  console.log(`${theme}.jpg  ${Math.round(jpeg.length / 1024)} KB`);
}
