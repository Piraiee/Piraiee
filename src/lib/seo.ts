const entities: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"'
};

const decodeEntities = (value: string) => value.replace(
  /&(#x[\da-f]+|#\d+|[a-z]+);/gi,
  (_, entity: string) => {
    if (entity.startsWith("#x")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return entities[entity.toLowerCase()] ?? `&${entity};`;
  }
);

export const plainText = (value: string) => decodeEntities(value)
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ")
  .replace(/\s+([,.;:!?])/g, "$1")
  .trim();

const truncateAtWord = (value: string, maxLength: number) => {
  if (value.length <= maxLength) return value;
  const slice = value.slice(0, Math.max(0, maxLength - 1));
  const boundary = slice.lastIndexOf(" ");
  const trimmed = (boundary >= Math.floor(maxLength * 0.7) ? slice.slice(0, boundary) : slice)
    .replace(/[,:;\-–—]+$/g, "")
    .trim();
  return `${trimmed}…`;
};

export const seoDescription = (value: string) => {
  const normalized = plainText(value);
  if (normalized.length > 155) return truncateAtWord(normalized, 155);
  if (/[.!?…]$/.test(normalized)) return normalized;
  return normalized.length < 155 ? `${normalized}.` : truncateAtWord(normalized, 154);
};

export const articleSeoDescription = (excerpt: string, content: string) => {
  const paragraphs = [...content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => plainText(match[1]))
    .filter((text) => text.length >= 90)
    .filter((text) => !/^tags?:/i.test(text));

  return seoDescription(paragraphs[0] || excerpt);
};

export const seoTitleText = (value: string) => plainText(value).replace(/[,:;\-–—]+$/g, "").trim();

export const seoDocumentTitle = (title: string, siteName: string, domain: string) => {
  const normalized = seoTitleText(title);
  if (normalized === siteName) return `${siteName} | ${domain}`;
  const branded = `${normalized} | ${siteName}`;
  return branded.length <= 60 ? branded : truncateAtWord(normalized, 60);
};
