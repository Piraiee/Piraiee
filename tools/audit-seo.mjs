const base = new URL(process.argv[2] || "http://127.0.0.1:8788/");
const sitemapResponse = await fetch(new URL("/sitemap.xml", base));
if (!sitemapResponse.ok) throw new Error(`Sitemap returned ${sitemapResponse.status}`);
const sitemap = await sitemapResponse.text();
const canonicalUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const failures = [];
const pages = [];
let cursor = 0;

const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}=(["'])(.*?)\\1`, "i"))?.[2] || "";
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((match) => match[0]);
const meta = (html, key, value) => tags(html, "meta").find((tag) => attribute(tag, key).toLowerCase() === value.toLowerCase());
const decode = (value) => value
  .replace(/&amp;/g, "&")
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">");

const worker = async () => {
  while (cursor < canonicalUrls.length) {
    const canonicalUrl = new URL(canonicalUrls[cursor++]);
    const url = new URL(canonicalUrl.pathname, base);
    const response = await fetch(url);
    const html = await response.text();
    const title = decode(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1].trim() || "");
    const description = decode(attribute(meta(html, "name", "description") || "", "content"));
    const canonical = attribute(tags(html, "link").find((tag) => attribute(tag, "rel") === "canonical") || "", "href");
    const robots = attribute(meta(html, "name", "robots") || "", "content");
    const ogTitle = attribute(meta(html, "property", "og:title") || "", "content");
    const ogDescription = attribute(meta(html, "property", "og:description") || "", "content");
    const ogImage = attribute(meta(html, "property", "og:image") || "", "content");
    const ogWidth = attribute(meta(html, "property", "og:image:width") || "", "content");
    const ogHeight = attribute(meta(html, "property", "og:image:height") || "", "content");
    const twitterCard = attribute(meta(html, "name", "twitter:card") || "", "content");
    const twitterImage = attribute(meta(html, "name", "twitter:image") || "", "content");

    const page = { url: url.toString(), status: response.status, title, description, canonical, robots, ogTitle, ogDescription, ogImage, ogWidth, ogHeight, twitterCard, twitterImage };
    pages.push(page);
    const defects = [];
    if (response.status !== 200) defects.push(`status ${response.status}`);
    if (canonical !== canonicalUrl.toString()) defects.push(`canonical ${canonical || "missing"}`);
    if (/noindex/i.test(robots)) defects.push(`robots ${robots}`);
    if (title.length < 10 || title.length > 60) defects.push(`title length ${title.length}`);
    if (description.length < 70 || description.length > 160) defects.push(`description length ${description.length}`);
    if (!ogTitle || !ogDescription) defects.push("missing Open Graph title/description");
    if (!ogImage) defects.push("missing Open Graph image");
    if (ogWidth !== "1200" || ogHeight !== "630") defects.push(`Open Graph dimensions ${ogWidth}x${ogHeight}`);
    if (twitterCard !== "summary_large_image" || twitterImage !== ogImage) defects.push("Twitter card mismatch");
    if (defects.length) failures.push({ url: page.url, defects });
  }
};

await Promise.all(Array.from({ length: 16 }, worker));

const imageUrls = [...new Set(pages.map((page) => page.ogImage).filter(Boolean))];
for (const imageUrl of imageUrls) {
  const canonicalImage = new URL(imageUrl);
  const imageFetchUrl = canonicalImage.hostname === "piraiee.com"
    ? new URL(canonicalImage.pathname + canonicalImage.search, base)
    : canonicalImage;
  const response = await fetch(imageFetchUrl);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const png = bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = png ? view.getUint32(16) : 0;
  const height = png ? view.getUint32(20) : 0;
  if (!response.ok || response.headers.get("content-type") !== "image/png" || width !== 1200 || height !== 630) {
    failures.push({ url: imageUrl, defects: [`social image ${response.status} ${response.headers.get("content-type")} ${width}x${height}`] });
  }
}

const duplicates = (key) => Object.entries(Object.groupBy(pages, (page) => page[key]))
  .filter(([value, group]) => value && group.length > 1)
  .map(([value, group]) => ({ value, urls: group.map((page) => page.url) }));

const report = {
  base: base.origin,
  pages: pages.length,
  socialImages: imageUrls.length,
  failures,
  duplicateTitles: duplicates("title"),
  duplicateDescriptions: duplicates("description")
};
console.log(JSON.stringify(report, null, 2));
process.exitCode = failures.length || report.duplicateTitles.length || report.duplicateDescriptions.length ? 1 : 0;
