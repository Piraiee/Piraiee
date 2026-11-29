import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const publicDir = new URL("../public/", import.meta.url);
const tones = ["light", "dark"];
const art = Object.fromEntries(await Promise.all(tones.map(async (tone) => [
  tone,
  (await sharp(fileURLToPath(new URL(`assets/brand/folded-p-${tone}.png`, publicDir)))
    .resize(80, 80)
    .png({ palette: true, compressionLevel: 9 })
    .toBuffer()).toString("base64")
])));

const wrap = (content) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="104 146 980 980">${content}</svg>\n`;
const mark = (tone) => {
  // A thin, opposite-color outline is still legible on browser skins that
  // don't report their tab color. Only the mark is painted, not the canvas.
  const edge = tone === "light" ? "#fff" : "#171719";
  return `<g class="${tone}"><path d="M301 222H610C762 222 886 344 886 496C886 647 764 771 612 771C532 771 446 734 407 683Q537 861 616 1049H301Z" fill="${edge}" stroke="${edge}" stroke-width="48" stroke-linejoin="round"/><image x="166" y="208" width="856" height="856" xlink:href="data:image/png;base64,${art[tone]}"/></g>`;
};

await writeFile(new URL("favicon.svg", publicDir), wrap(
  '<style>.dark{display:none}@media(prefers-color-scheme:dark){.light{display:none}.dark{display:inline}}</style>'
  + mark("light") + mark("dark")
));

const render = (tone, size) => sharp(Buffer.from(wrap(mark(tone))), { density: 144 })
  .resize(size, size).png({ compressionLevel: 9, palette: true }).toBuffer();
const sizes = [16, 32, 48, 256];
const images = await Promise.all(sizes.map(size => render("light", size)));
for (const [index, size] of sizes.entries()) {
  await writeFile(new URL(`favicon-${size}x${size}.png`, publicDir), images[index]);
}
await writeFile(new URL("favicon-piraiee-light.png", publicDir), images[2]);
await writeFile(new URL("favicon-piraiee-dark.png", publicDir), await render("dark", 48));

const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
for (const [index, size] of sizes.entries()) {
  const entry = 6 + index * 16;
  header[entry] = header[entry + 1] = size % 256;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(images[index].length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += images[index].length;
}
await writeFile(new URL("favicon.ico", publicDir), Buffer.concat([header, ...images]));
