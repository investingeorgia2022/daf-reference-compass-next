import localSeedData from "../data/halakha-sources.json";
import { readServerEnv, type AiRouterEnvLike } from "../aiFallbackRouter";
import { rerankSourcesWithCohere } from "../cohereReranker";

export type RagTier = "simple" | "source_lookup" | "practical_psak" | "standard" | "deep";

/**
 * Single source of truth for dynamic RAG source counts per query tier.
 */
export const TIER_RAG_TOP_N: Readonly<Record<RagTier, number>> = {
  simple: 0,
  standard: 5,
  practical_psak: 6,
  source_lookup: 8,
  deep: 10,
};

export interface LocalHalakhaSource {
  id: string;
  title: string;
  ref: string;
  lang: string;
  text: string;
  url?: string | undefined;
}

export interface RagCandidate {
  id: string;
  ref: string;
  title: string;
  text: string;
  excerpt: string;
  lang: string;
  url?: string | undefined;
  origin: "sefaria" | "local";
  rawScore: number;
}

export interface RagSourceItem {
  index: number;
  ref: string;
  title: string;
  excerpt: string;
  score?: number | undefined;
  url?: string | undefined;
}

export interface HalakhaRagResult {
  sources: RagSourceItem[];
  reranked: boolean;
  searchQueries: string[];
  candidateCount: number;
}

export interface HalakhaRagOptions {
  query: string;
  searchQueryHe?: string | undefined;
  tier?: RagTier | undefined;
  needsRag?: boolean | undefined;
  topN?: number | undefined;
  maxCandidates?: number | undefined;
  env?: AiRouterEnvLike | undefined;
  fetchFn?: typeof fetch | undefined;
  localSources?: LocalHalakhaSource[] | undefined;
  expandGeorgian?: ((query: string) => Promise<string | null>) | undefined;
  sefariaTimeoutMs?: number | undefined;
  cohereTimeoutMs?: number | undefined;
}

const SEFARIA_SEARCH_URL = "https://www.sefaria.org/api/search-wrapper";
const DEFAULT_MAX_CANDIDATES = 18;
const DEFAULT_TOP_N = 5;
const MAX_EXCERPT_CHARS = 480;

const GEORGIAN_CHAR_RE = /[\u10A0-\u10FF]/;
const PRACTICAL_POSKIM_RE =
  /shulchan\s+aru[ck]h|mishnah\s+berurah|yalkut\s+yosef|peninei\s+halakh?ah|kitzur\s+shulchan|שולחן\s+ערוך|משנה\s+ברורה|ילקוט\s+יוסף|פניני\s+הלכה/i;

/**
 * Fast zero-latency Georgian -> Hebrew search term map for common Halakha/Torah concepts.
 */
const GEORGIAN_TO_HEBREW_TERMS: ReadonlyArray<[RegExp, string]> = [
  [/პურ|ხმი|ლავაშ|ხალა/i, "לחם פת המוציא"],
  [/ღვინ/i, "יין הגפן קידוש"],
  [/კურთხევ|ბრახ|საკურთხებ/i, "ברכה ברכות"],
  [/შაბათ/i, "שבת"],
  [/მუკც|მუქც/i, "מוקצה כלי שמלאכתו"],
  [/სანთელ|ანთებ/i, "להדליק נר של שבת"],
  [/ქიდუშ|კიდუშ/i, "קידוש ליל שבת"],
  [/ჰავდალ|ავდალ/i, "הבדלה מוצאי שבת"],
  [/ხელ.*დაბან|ნეტილატ|ნეტილათ/i, "נטילת ידים"],
  [/ბირქათ.*მეზონ|ბირკათ|სადილის შემდეგ/i, "ברכת המזון"],
  [/შემა|შმა/i, "קריאת שמע"],
  [/მეზუზ/i, "מזוזה פתח"],
  [/თეფილ|თფილ|ლოცვ/i, "תפילה תפילין"],
  [/ქაშერ|კაშერ|კოშერ/i, "כשרות מאכלות"],
  [/ხორც|რძ|რძიან/i, "בשר בחלב"],
  [/მარხვ/i, "תענית צום"],
  [/ფესახ|პესახ/i, "פסח חמץ מצה"],
  [/როშ.*ჰაშან|ახალი წელი/i, "ראש השנה שופר"],
  [/იომ.*ქიფურ|იომ.*კიპურ/i, "יום כפור"],
  [/სუკოთ|სუქოთ/i, "סוכות לולב סוכה"],
  [/ხანუქ|ხანუკ/i, "חנוכה נרות"],
  [/ფურიმ|პურიმ/i, "פורים מגילה"],
  [/ცედაქ|ქველმოქმედ/i, "צדקה"],
  [/ქორწ|ხუპ|ქეთუბ/i, "קידושין כתובה נישואין"],
  [/თორა|თორის/i, "תורה מצוה"],
  [/თალმუდ|გემარ/i, "תלמוד גמרא"],
  [/შულხან.*არუხ|ჰალახ|ალახ/i, "שולחן ערוך הלכה"],
];

/**
 * Strips HTML tags and decodes common HTML entities to plain text safely on the server.
 */
export function stripHtmlToPlainText(raw: string): string {
  if (!raw) return "";
  const withoutTags = raw.replace(/<[^>]*>/g, " ");
  const decoded = withoutTags
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    });
  return decoded.replace(/\s+/g, " ").trim();
}

/**
 * Extracts a clean Sefaria citation ref by stripping trailing " (Edition [lang])" metadata.
 */
export function parseSefariaRef(hitId: string): string {
  const cleaned = hitId.replace(/\s*\([^()]*\[[a-z]{2,3}\]\)\s*$/i, "").trim();
  return cleaned || hitId.trim();
}

/**
 * Builds a safe canonical Sefaria URL for a citation reference.
 */
export function buildSefariaUrl(ref: string): string {
  const slug = ref.trim().replace(/\s+/g, "_");
  return `https://www.sefaria.org/${encodeURIComponent(slug).replace(/%2C/g, ",").replace(/%3A/g, ".")}`;
}

/**
 * Validates that an external source URL uses http: or https: only.
 */
export function sanitizeSourceUrl(raw?: string | undefined): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function buildHebrewSearchTermsForGeorgian(query: string): string[] {
  const terms: string[] = [];
  for (const [pattern, hebrew] of GEORGIAN_TO_HEBREW_TERMS) {
    if (pattern.test(query)) {
      terms.push(hebrew);
    }
  }
  return Array.from(new Set(terms));
}

function truncateExcerpt(text: string, maxChars = MAX_EXCERPT_CHARS): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

function tokenizeForLocalMatch(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

/**
 * Searches the local curated JSON Halakha seed file across one or more queries.
 */
export function searchLocalHalakhaSources(
  queries: string[],
  limit = 6,
  customSources?: LocalHalakhaSource[] | undefined,
): RagCandidate[] {
  const list: LocalHalakhaSource[] =
    customSources ?? (Array.isArray(localSeedData) ? (localSeedData as LocalHalakhaSource[]) : []);

  const tokens = Array.from(new Set(queries.flatMap((q) => tokenizeForLocalMatch(q))));
  if (tokens.length === 0 || list.length === 0) return [];

  const scored: RagCandidate[] = [];
  for (const item of list) {
    if (!item || typeof item.text !== "string" || typeof item.ref !== "string") continue;
    const haystack = `${item.title ?? ""} ${item.ref} ${item.text}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) {
        score += tok.length >= 4 ? 2 : 1;
      }
    }
    if (score > 0) {
      const safeUrl = sanitizeSourceUrl(item.url);
      scored.push({
        id: item.id || item.ref,
        ref: item.ref.trim(),
        title: (item.title || item.ref).trim(),
        text: item.text.trim(),
        excerpt: truncateExcerpt(item.text),
        lang: item.lang || "he",
        url: safeUrl,
        origin: "local",
        rawScore: score + 0.5,
      });
    }
  }

  return scored.sort((a, b) => b.rawScore - a.rawScore).slice(0, limit);
}

interface SefariaSearchHit {
  _id?: string;
  _score?: number;
  highlight?: {
    naive_lemmatizer?: string[];
    exact?: string[];
  };
}

/**
 * Searches the public Sefaria search-wrapper API and normalizes hits into plain-text candidates.
 */
export async function searchSefariaCandidates(
  query: string,
  opts?: {
    size?: number | undefined;
    timeoutMs?: number | undefined;
    fetchFn?: typeof fetch | undefined;
    tier?: RagTier | undefined;
  },
): Promise<RagCandidate[]> {
  const cleanedQuery = query.trim().slice(0, 300);
  if (!cleanedQuery) return [];

  const fetchFn = opts?.fetchFn ?? fetch;
  const size = Math.min(20, Math.max(1, Math.round(opts?.size ?? 15)));
  const timeoutMs = Math.min(12_000, Math.max(2_000, Math.round(opts?.timeoutMs ?? 6_000)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(SEFARIA_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        query: cleanedQuery,
        type: "text",
        field: "naive_lemmatizer",
        size,
        slop: opts?.tier === "source_lookup" ? 5 : 10,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      console.warn(`[halakha-rag] Sefaria search returned HTTP ${res.status}.`);
      return [];
    }

    const data = (await res.json()) as {
      hits?: { hits?: SefariaSearchHit[] };
    };
    const rawHits = Array.isArray(data.hits?.hits) ? data.hits.hits : [];
    const candidates: RagCandidate[] = [];

    for (const hit of rawHits) {
      const hitId = typeof hit._id === "string" ? hit._id.trim() : "";
      if (!hitId) continue;

      const snippets = Array.isArray(hit.highlight?.naive_lemmatizer)
        ? hit.highlight.naive_lemmatizer
        : Array.isArray(hit.highlight?.exact)
          ? hit.highlight.exact
          : [];
      const plainText = stripHtmlToPlainText(snippets.slice(0, 2).join(" ... "));
      if (!plainText) continue;

      const ref = parseSefariaRef(hitId);
      const isHe = /\[he\]\)\s*$/i.test(hitId) || /[\u0590-\u05FF]/.test(plainText);
      const baseScore =
        typeof hit._score === "number" && Number.isFinite(hit._score) ? hit._score : 0;
      // Gently prioritize practical poskim during practical_psak queries.
      const posekBoost = opts?.tier === "practical_psak" && PRACTICAL_POSKIM_RE.test(ref) ? 20 : 0;

      candidates.push({
        id: hitId,
        ref,
        title: ref,
        text: plainText,
        excerpt: truncateExcerpt(plainText),
        lang: isHe ? "he" : "en",
        url: buildSefariaUrl(ref),
        origin: "sefaria",
        rawScore: baseScore + posekBoost,
      });
    }

    return candidates.sort((a, b) => b.rawScore - a.rawScore);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    console.warn(
      `[halakha-rag] Sefaria search failed (${isTimeout ? "timeout" : "network_error"}).`,
    );
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function deduplicateCandidates(items: RagCandidate[], maxCandidates: number): RagCandidate[] {
  const seen = new Set<string>();
  const out: RagCandidate[] = [];
  for (const item of items) {
    const key = item.ref.toLowerCase().replace(/[^a-z0-9\u0590-\u05ff]+/g, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= maxCandidates) break;
  }
  return out;
}

function pickConciseSefariaQuery(rawQuery: string, searchQueryHe?: string | undefined): string {
  const preferred = (searchQueryHe || "").trim();
  if (preferred) {
    const tokens = Array.from(
      new Set(
        preferred
          .split(/\s+/)
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    );
    if (tokens.length > 0) {
      // Sefaria search-wrapper treats many combined words strictly, so cap at 3 concise keywords.
      return tokens.slice(0, 3).join(" ");
    }
  }
  return rawQuery.trim();
}

/**
 * Full tier-aware RAG pipeline:
 * 1) Uses classifier `searchQueryHe` when available (with Georgian->Hebrew keyword map fallback).
 * 2) Retrieves candidates from Sefaria public search API + local curated JSON seed.
 * 3) Reranks with Cohere (`COHERE_API_KEY`, `COHERE_RERANK_MODEL` default `rerank-v3.5`, `top_n`).
 * 4) Degrades gracefully to top raw search results (`reranked: false`) if Cohere is unavailable.
 */
export async function retrieveAndRerankHalakhaSources(
  opts: HalakhaRagOptions,
): Promise<HalakhaRagResult> {
  const query = opts.query.trim();
  const tierDefaultTopN = opts.tier ? TIER_RAG_TOP_N[opts.tier] : DEFAULT_TOP_N;
  const requestedTopN = opts.topN ?? tierDefaultTopN;

  if (opts.needsRag === false || requestedTopN <= 0 || !query) {
    return { sources: [], reranked: false, searchQueries: [], candidateCount: 0 };
  }

  const topN = Math.min(12, Math.max(1, Math.round(requestedTopN)));
  const maxCandidates = Math.min(
    25,
    Math.max(topN, Math.round(opts.maxCandidates ?? Math.max(DEFAULT_MAX_CANDIDATES, topN * 2))),
  );

  const searchQueries: string[] = [query];
  const isGeorgian = GEORGIAN_CHAR_RE.test(query);
  const providedHe = (opts.searchQueryHe || "").trim();
  if (providedHe) {
    searchQueries.push(providedHe);
  }

  const mappedGroups = isGeorgian ? buildHebrewSearchTermsForGeorgian(query) : [];
  if (mappedGroups.length > 0) {
    searchQueries.push(mappedGroups.join(" "));
  } else if (isGeorgian && !providedHe && opts.expandGeorgian) {
    try {
      const expanded = await opts.expandGeorgian(query);
      const trimmed = expanded?.trim();
      if (trimmed && trimmed.length <= 120) {
        searchQueries.push(trimmed);
      }
    } catch {
      // Non-fatal
    }
  }

  let sefariaQuery = pickConciseSefariaQuery(query, providedHe);
  if (!providedHe && isGeorgian) {
    if (mappedGroups.length > 1) {
      const leadWords = mappedGroups
        .map((group) => group.split(/\s+/)[0]?.trim() || "")
        .filter(Boolean);
      sefariaQuery = Array.from(new Set(leadWords)).slice(0, 3).join(" ");
    } else if (searchQueries.length > 1) {
      sefariaQuery = pickConciseSefariaQuery(query, searchQueries[1]);
    }
  }

  const [sefariaCandidates, localCandidates] = await Promise.all([
    searchSefariaCandidates(sefariaQuery, {
      size: maxCandidates,
      timeoutMs: opts.sefariaTimeoutMs,
      fetchFn: opts.fetchFn,
      tier: opts.tier,
    }),
    Promise.resolve(
      searchLocalHalakhaSources(
        searchQueries,
        opts.tier === "practical_psak" ? 8 : 6,
        opts.localSources,
      ),
    ),
  ]);

  const orderedLocal =
    opts.tier === "practical_psak"
      ? [...localCandidates].sort(
          (a, b) =>
            Number(PRACTICAL_POSKIM_RE.test(b.ref)) - Number(PRACTICAL_POSKIM_RE.test(a.ref)) ||
            b.rawScore - a.rawScore,
        )
      : localCandidates;

  const candidates = deduplicateCandidates([...orderedLocal, ...sefariaCandidates], maxCandidates);

  if (candidates.length === 0) {
    return { sources: [], reranked: false, searchQueries, candidateCount: 0 };
  }

  const rerankModel = readServerEnv("COHERE_RERANK_MODEL", opts.env) || "rerank-v3.5";
  const rerankResult = await rerankSourcesWithCohere({
    query: providedHe ? `${query} ${providedHe}` : query,
    documents: candidates.map((c) => `${c.ref}: ${c.text}`),
    topN,
    model: rerankModel,
    timeoutMs: opts.cohereTimeoutMs ?? 8_000,
    ...(opts.env !== undefined ? { env: opts.env } : {}),
    ...(opts.fetchFn !== undefined ? { fetchFn: opts.fetchFn } : {}),
  });

  const usedCohere = rerankResult.ok && !rerankResult.skipped && rerankResult.results.length > 0;
  const chosen = usedCohere
    ? rerankResult.results.slice(0, topN).map((r, idx) => ({
        item: candidates[r.index]!,
        score: r.relevanceScore,
        index: idx + 1,
      }))
    : candidates.slice(0, topN).map((item, idx) => ({
        item,
        score: undefined,
        index: idx + 1,
      }));

  const sources: RagSourceItem[] = chosen
    .filter((entry) => Boolean(entry.item))
    .map(({ item, score, index }) => ({
      index,
      ref: item.ref,
      title: item.title,
      excerpt: item.excerpt,
      score:
        typeof score === "number" && Number.isFinite(score) ? Number(score.toFixed(4)) : undefined,
      url: sanitizeSourceUrl(item.url),
    }));

  return {
    sources,
    reranked: usedCohere,
    searchQueries,
    candidateCount: candidates.length,
  };
}

/**
 * Builds a strict, tier-aware anti-hallucination system instruction injecting numbered retrieved sources.
 */
export function buildGroundedHalakhaSystemPrompt(
  baseInstruction: string,
  sources: RagSourceItem[],
  tier: RagTier = "standard",
): string {
  const base = baseInstruction.trim();
  if (tier === "simple") {
    return base;
  }

  const tierDirectives: string[] = [];
  if (tier === "source_lookup") {
    tierDirectives.push(
      "- MODE: Exact Source Lookup. Prioritize verbatim quotations and exact reference numbers from the retrieved excerpts.",
    );
  } else if (tier === "practical_psak") {
    tierDirectives.push(
      "- MODE: Practical Psak. Give a clear, practical Halakhic takeaway grounded in the retrieved poskim (e.g., Shulchan Aruch, Mishnah Berurah, Yalkut Yosef, Peninei Halakhah). When relevant to the retrieved sources, clearly distinguish Sephardic vs. Ashkenazic rulings.",
    );
  } else if (tier === "deep") {
    tierDirectives.push(
      "- MODE: Deep Analysis. Provide a thorough, structured Halakhic/Talmudic analysis comparing positions, underlying reasoning, and logical distinctions (chilukim) strictly supported by the retrieved sources.",
    );
  }

  if (sources.length === 0) {
    return [
      base,
      "",
      "GROUNDING RULES (STRICT — ANTI-HALLUCINATION):",
      ...tierDirectives,
      "No verified Halakha or Torah sources were retrieved for this question.",
      "Do NOT invent, guess, or fabricate specific citations, tractate/daf numbers, simanim, or seifim.",
      "Explicitly state in the user's language what source information is missing instead of inventing a citation.",
    ].join("\n");
  }

  const formattedSources = sources.map((s) => `[${s.index}] ${s.ref}\n${s.excerpt}`).join("\n\n");

  return [
    base,
    "",
    "GROUNDING RULES (STRICT — ANTI-HALLUCINATION):",
    ...tierDirectives,
    `You are provided with ${sources.length} retrieved Halakha/Torah sources labeled [1]–[${sources.length}] below.`,
    `- Answer ONLY using the provided sources [1]–[${sources.length}] whenever stating or citing Halakhic rulings.`,
    "- Cite sources inline using their exact reference names and bracket label (for example: Shulchan Aruch, Orach Chayim 308:1 [1]).",
    "- Never invent, alter, or cite any source, daf, siman, seif, or rabbinic opinion not present in the provided sources.",
    "- If the provided sources do not contain enough information to answer definitively, explicitly state what is missing in the user's language instead of fabricating a citation.",
    "",
    "RETRIEVED SOURCES:",
    formattedSources,
  ].join("\n");
}
