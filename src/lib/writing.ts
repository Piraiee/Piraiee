import { posts, type Post, type WritingFormat } from "../data/posts";

export const writingFormat = (post: Post): WritingFormat => post.format ?? "Market Brief";

const bySlug = new Map(posts.map((post) => [post.slug, post] as const));
const readingList = [
  {
    slug: "polish-venture-capital-in-2025-between-recovery-and-recalibration",
    label: "Market analysis",
    description: "A closer look at what the headline funding numbers hid about Poland’s venture market."
  },
  {
    slug: "why-you-should-read-these-16-ai-strategy-playbooks-now",
    label: "For founders",
    description: "Sixteen playbooks to help you decide where AI belongs in your strategy."
  },
  {
    slug: "foreign-startups-seek-growth-in-the-polish-market-overcoming-bureaucracy-and-regulatory-flux",
    label: "From the ecosystem",
    description: "What international founders encounter when they try to build and grow in Poland."
  }
];

export const startHere = readingList.flatMap(({ slug, ...entry }) => {
  const post = bySlug.get(slug);
  return post ? [{ ...entry, post }] : [];
});

const editorPicks: Record<string, readonly string[]> = {
  "polish-venture-capital-in-2025-between-recovery-and-recalibration": [
    "polish-vc-market-grows-155-percent-in-q1-2025",
    "startup-funds-face-marathon-not-sprint-in-polands-venture-ecosystem"
  ],
  "why-you-should-read-these-16-ai-strategy-playbooks-now": [
    "can-ai-write-better-reports-than-experts",
    "the-bitter-lesson-behind-xais-engineers-leap"
  ],
  "foreign-startups-seek-growth-in-the-polish-market-overcoming-bureaucracy-and-regulatory-flux": [
    "what-blocks-polish-startup-growth",
    "poland-leads-a-resilient-region-into-a-capital-efficient-future"
  ],
  "cyberfolks-enters-the-global-e-commerce-premier-league-with-prestashop-acquisition": [
    "the-polish-e-commerce-engine-backed-by-kulczyk",
    "a-turning-point-for-polands-e-commerce-pioneer"
  ]
};

const generic = new Set([
  "about", "across", "after", "also", "announced", "backed", "based", "because", "been", "being",
  "build", "building", "company", "companies", "could", "first", "from", "global", "growth", "have", "helps",
  "including", "into", "million", "more", "most", "their", "them", "they", "this", "through", "together",
  "over", "strategic", "raises", "launches", "secures", "startup", "startups", "team", "that", "than",
  "these", "time", "today", "using", "very", "were", "what", "when", "where", "which", "while", "will",
  "with", "year", "your"
]);

const words = (text: string) =>
  (text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().match(/\p{L}{4,}/gu) ?? [])
    .filter((word) => !generic.has(word));

const terms = new Map(posts.map((post) => [
  post.slug,
  new Map([...words(post.excerpt).map((word) => [word, 1] as const), ...words(post.title).map((word) => [word, 3] as const)])
] as const));
const frequencies = new Map<string, number>();
for (const indexes of terms.values()) {
  for (const word of indexes.keys()) frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
}

export function relatedWriting(post: Post): Post[] {
  const chosen = (editorPicks[post.slug] ?? []).flatMap((slug) => {
    const related = bySlug.get(slug);
    return related && related.slug !== post.slug ? [related] : [];
  });
  if (chosen.length >= 2) return chosen.slice(0, 2);

  const sourceTerms = terms.get(post.slug);
  const ranked = posts
    .filter((candidate) => candidate.slug !== post.slug && !chosen.includes(candidate))
    .map((candidate) => {
      let score = candidate.category === post.category ? 5 : 0;
      for (const [word, weight] of terms.get(candidate.slug) ?? []) {
        const sourceWeight = sourceTerms?.get(word);
        if (!sourceWeight) continue;
        score += Math.min(sourceWeight, weight) * Math.log((posts.length + 1) / ((frequencies.get(word) ?? 0) + 1));
      }
      return { candidate, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.candidate.date.localeCompare(a.candidate.date));
  return [...chosen, ...ranked.slice(0, 2 - chosen.length).map(({ candidate }) => candidate)];
}
