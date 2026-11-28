import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const [lightArtwork, darkArtwork] = process.argv.slice(2);
if (!lightArtwork || !darkArtwork) {
  throw new Error("Usage: node tools/generate-favicons.mjs <light-background PNG> <dark-background PNG>");
}

const publicDir = new URL("../public/", import.meta.url);
const artworkSize = 1254;
// Clip the supplied artwork to the paper silhouette so the header mark
// keeps its folds without carrying a square background onto the page.
const silhouette = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${artworkSize}" height="${artworkSize}">
  <path d="M301 222 H610 C762 222 886 344 886 496 C886 647 764 771 612 771 C532 771 446 734 407 683 Q537 861 616 1049 H301Z" fill="white"/>
</svg>`);

for (const [tone, artwork] of [["light", lightArtwork], ["dark", darkArtwork]]) {
  const { width, height } = await sharp(artwork).metadata();
  if (width !== artworkSize || height !== artworkSize) {
    throw new Error(`Expected the original ${artworkSize}px square ${tone} artwork`);
  }
  const clipped = await sharp(artwork)
    .ensureAlpha()
    .composite([{ input: silhouette, blend: "dest-in" }])
    .png()
    .toBuffer();
  await sharp(clipped)
    .extract({ left: 166, top: 208, width: 856, height: 856 })
    .resize(144, 144)
    .png({ compressionLevel: 9 })
    .toFile(fileURLToPath(new URL(`assets/brand/folded-p-${tone}.png`, publicDir)));
}

// Keep the original paper backgrounds on browser and home-screen icons
// for contrast even when the surrounding UI has a custom theme.
const cropArtwork = (source) => sharp(source)
  .extract({ left: 102, top: 144, width: 984, height: 984 })
  .removeAlpha();
const sizes = [16, 32, 48, 192, 256, 512];
const pngs = new Map();

for (const size of sizes) {
  const png = await cropArtwork(lightArtwork)
    .resize(size, size)
    .png({ compressionLevel: 9, palette: true })
    .toBuffer();
  pngs.set(size, png);
  await writeFile(new URL(`favicon-${size}x${size}.png`, publicDir), png);
}

await cropArtwork(darkArtwork)
  .resize(180, 180)
  .png({ compressionLevel: 9, palette: true })
  .toFile(fileURLToPath(new URL("apple-touch-icon.png", publicDir)));

await writeFile(new URL("favicon.png", publicDir), pngs.get(512));
await writeFile(new URL("favicon-piraiee-light.png", publicDir), pngs.get(48));
await writeFile(new URL("assets/brand/folded-p-logo.png", publicDir), pngs.get(512));
await cropArtwork(darkArtwork)
  .resize(48, 48)
  .png({ compressionLevel: 9, palette: true })
  .toFile(fileURLToPath(new URL("favicon-piraiee-dark.png", publicDir)));

const icoSizes = [16, 32, 48, 256];
const directorySize = 6 + icoSizes.length * 16;
let offset = directorySize;
const header = Buffer.alloc(directorySize);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icoSizes.length, 4);

icoSizes.forEach((size, index) => {
  const image = pngs.get(size);
  const entry = 6 + index * 16;
  header.writeUInt8(size === 256 ? 0 : size, entry);
  header.writeUInt8(size === 256 ? 0 : size, entry + 1);
  header.writeUInt8(0, entry + 2);
  header.writeUInt8(0, entry + 3);
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(image.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += image.length;
});

await writeFile(
  new URL("favicon.ico", publicDir),
  Buffer.concat([header, ...icoSizes.map((size) => pngs.get(size))])
);
