import type {
  ShasAiSuggestion,
  ShasMatchMode,
  ShasSearchRequest,
  ShasSearchResponse,
  ShasSearchResultItem,
  ShasSectionCounts,
  ShasSectionFilter,
} from "@/talmud/types/shasSearch";
import {
  containsHebrewChars,
  emptySectionCounts,
  parseHighlightSnippet,
  parseSefariaSearchId,
  SHAS_SEARCH_SECTIONS,
  stripHebrewNikudAndPunct,
} from "@/talmud/utils/shasSearchEngine";
import { SEDARIM, TRACTATES } from "@/talmud/data/tractates";
import { askJson, type AiCtx } from "./talmudAi";

const HEBREW_ONLY_PIPELINE_VERSION = "hebrew_only_v1";

const SEFARIA_SEARCH_URL = "https://www.sefaria.org/api/search-wrapper";
const SEFARIA_TEXTS_BASE = "https://www.sefaria.org/api/texts/";

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;
const searchCache = new Map<string, { expiresAt: number; value: ShasSearchResponse }>();

const COMMON_ABBREV_EXPANSIONS: Record<string, string> = {
  'ק"ש': "קריאת שמע",
  "ק״ש": "קריאת שמע",
  'א"ר': "אמר רבי",
  "א״ר": "אמר רבי",
  'ת"ר': "תנו רבנן",
  "ת״ר": "תנו רבנן",
  'ת"ש': "תא שמע",
  "ת״ש": "תא שמע",
  'א"ל': "אמר ליה",
  "א״ל": "אמר ליה",
  'ה"נ': "הכי נמי",
  "ה״נ": "הכי נמי",
  'ה"ג': "הכי גרסינן",
  "ה״ג": "הכי גרסינן",
  'מנה"מ': "מנא הני מילי",
  "מנה״מ": "מנא הני מילי",
  'קמ"ל': "קא משמע לן",
  "קמ״ל": "קא משמע לן",
  'ב"ש': "בית שמאי",
  "ב״ש": "בית שמאי",
  'ב"ה': "בית הלל",
  "ב״ה": "בית הלל",
  'יו"ט': "יום טוב",
  "יו״ט": "יום טוב",
  'ר"ג': "רבן גמליאל",
  "ר״ג": "רבן גמליאל",
  'ר"א': "רבי אליעזר",
  "ר״א": "רבי אליעזר",
  'ר"י': "רבי יהושע",
  "ר״י": "רבי יהושע",
  'בע"כ': "בעל כרחו",
  "בע״כ": "בעל כרחו",
};

const SAFE_SECTIONS = new Set<ShasSectionFilter>(SHAS_SEARCH_SECTIONS);
const SAFE_MODES = new Set<ShasMatchMode>(["exact", "all-words", "prefix-abbrev"]);

export function sanitizeShasSearchRequest(raw: Record<string, unknown>): ShasSearchRequest {
  const query = typeof raw["query"] === "string" ? raw["query"].trim().slice(0, 240) : "";

  const rawSections = Array.isArray(raw["sections"]) ? raw["sections"] : [];
  const validSections = rawSections.filter(
    (s): s is ShasSectionFilter => typeof s === "string" && SAFE_SECTIONS.has(s as ShasSectionFilter),
  );
  const sections: ShasSectionFilter[] =
    validSections.length > 0 ? Array.from(new Set(validSections)) : [...SHAS_SEARCH_SECTIONS];

  const rawSeder = typeof raw["sederId"] === "string" ? raw["sederId"].trim() : "all";
  const sederId = SEDARIM.some((s) => s.id === rawSeder) ? rawSeder : "all";

  const rawTractate = typeof raw["tractateId"] === "string" ? raw["tractateId"].trim() : "all";
  const matchedTr = TRACTATES.find((t) => t.id === rawTractate);
  const tractateId = matchedTr ? matchedTr.id : "all";

  const rawMode = typeof raw["matchMode"] === "string" ? raw["matchMode"] : "all-words";
  const matchMode: ShasMatchMode = SAFE_MODES.has(rawMode as ShasMatchMode)
    ? (rawMode as ShasMatchMode)
    : "all-words";

  const includeAiSemantic = Boolean(raw["includeAiSemantic"]);
  const pageNum = Number(raw["page"]);
  const page = Number.isFinite(pageNum) && pageNum >= 0 ? Math.min(20, Math.floor(pageNum)) : 0;
  const pageSizeNum = Number(raw["pageSize"]);
  const pageSize =
    Number.isFinite(pageSizeNum) && pageSizeNum > 0
      ? Math.min(40, Math.max(5, Math.floor(pageSizeNum)))
      : 20;

  return {
    query,
    sections,
    sederId,
    tractateId,
    matchMode,
    includeAiSemantic,
    page,
    pageSize,
  };
}

export function buildSefariaFilterPath(
  bucket: "bavli" | "mishnah" | "rashi" | "tosafot",
  sederId: string,
  tractateId: string,
): string {
  const tr = tractateId !== "all" ? TRACTATES.find((t) => t.id === tractateId) : undefined;
  const seder =
    tr
      ? SEDARIM.find((s) => s.id === tr.sederId)
      : sederId !== "all"
        ? SEDARIM.find((s) => s.id === sederId)
        : undefined;

  if (bucket === "bavli") {
    if (tr && seder) return `Talmud/Bavli/${seder.nameEn}/${tr.nameEn}`;
    if (seder) return `Talmud/Bavli/${seder.nameEn}`;
    return "Talmud/Bavli";
  }

  if (bucket === "mishnah") {
    if (tr && seder) return `Mishnah/${seder.nameEn}/Mishnah ${tr.nameEn}`;
    if (seder) return `Mishnah/${seder.nameEn}`;
    return "Mishnah";
  }

  if (bucket === "rashi") {
    const base = "Talmud Commentary/Rishonim on Talmud/Rashi";
    if (tr && seder) return `${base}/${seder.nameEn}/Rashi on ${tr.nameEn}`;
    if (seder) return `${base}/${seder.nameEn}`;
    return base;
  }

  const base = "Talmud Commentary/Rishonim on Talmud/Tosafot";
  if (tr && seder) return `${base}/${seder.nameEn}/Tosafot on ${tr.nameEn}`;
  if (seder) return `${base}/${seder.nameEn}`;
  return base;
}

export function expandAbbreviationOrPrefixes(query: string): string | null {
  const clean = query.trim();
  if (!clean) return null;
  let replaced = clean;
  let changed = false;

  for (const [abbr, expansion] of Object.entries(COMMON_ABBREV_EXPANSIONS)) {
    if (replaced.includes(abbr)) {
      replaced = replaced.replaceAll(abbr, expansion);
      changed = true;
    }
  }

  if (changed && replaced !== clean) return replaced;

  // Try stripping common 1-letter Hebrew prefixes on 4+ letter words
  const tokens = clean.split(/\s+/);
  const stemmed = tokens.map((tok) => {
    const plain = tok.replace(/[\u0591-\u05C7]/g, "");
    if (plain.length >= 4 && /^[והבלמשכד][\u05D0-\u05EA]{3,}$/.test(plain)) {
      return plain.slice(1);
    }
    return tok;
  });
  const alt = stemmed.join(" ");
  return alt !== clean ? alt : null;
}

interface SefariaSearchHitRaw {
  _id?: string;
  _score?: number;
  highlight?: Record<string, string[]>;
}

interface SefariaSearchWrapperJson {
  hits?: {
    total?: number | { value?: number };
    hits?: SefariaSearchHitRaw[];
  };
}

function readTotalHits(raw: SefariaSearchWrapperJson | null): number {
  const tot = raw?.hits?.total;
  if (typeof tot === "number") return tot;
  if (tot && typeof tot === "object" && typeof tot.value === "number") return tot.value;
  return 0;
}

async function querySefariaBucket(params: {
  query: string;
  filterPath: string;
  hintSection: ShasSectionFilter;
  matchMode: ShasMatchMode;
  size: number;
  from: number;
  signal?: AbortSignal;
}): Promise<{ items: ShasSearchResultItem[]; total: number; ok: boolean }> {
  const { query, filterPath, hintSection, matchMode, size, from, signal } = params;

  const field = matchMode === "exact" ? "exact" : "naive_lemmatizer";
  const slop = matchMode === "exact" ? 0 : 10;

  const body = {
    query,
    type: "text",
    field,
    slop,
    filters: [filterPath],
    filter_fields: ["path"],
    size,
    from,
    sort_type: "relevance",
  };

  try {
    const res = await fetch(SEFARIA_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      return { items: [], total: 0, ok: false };
    }

    const data = (await res.json()) as SefariaSearchWrapperJson;
    const rawHits = Array.isArray(data?.hits?.hits) ? data.hits.hits : [];
    const total = readTotalHits(data);
    const items: ShasSearchResultItem[] = [];

    for (const hit of rawHits) {
      if (!hit?._id) continue;
      const rawSnippetList =
        hit.highlight?.[field] ||
        hit.highlight?.["exact"] ||
        hit.highlight?.["naive_lemmatizer"] ||
        [];
      const rawSnippetHtml = rawSnippetList[0] || "";
      const parsedSnippet = parseHighlightSnippet(rawSnippetHtml);
      const parsedId = parseSefariaSearchId(hit._id, hintSection, parsedSnippet.plainText);
      if (!parsedId) continue;

      items.push({
        id: `sefaria:${parsedId.section}:${parsedId.tractateId}:${parsedId.dafId}:${items.length}:${hit._id.slice(0, 32)}`,
        tractateId: parsedId.tractateId,
        tractateNameHe: parsedId.tractateNameHe,
        tractateNameKa: parsedId.tractateNameKa,
        sederId: parsedId.sederId,
        dafId: parsedId.dafId,
        section: parsedId.section,
        refHe: parsedId.refHe,
        sefariaRef: parsedId.sefariaRef,
        snippetSegments: parsedSnippet.segments,
        plainSnippetHe: parsedSnippet.plainText || parsedId.sefariaRef,
        matchedPhraseHe: parsedSnippet.matchedPhrase || query,
        sourceOrigin: "sefaria",
        score: typeof hit._score === "number" ? hit._score : 1,
      });
    }

    return { items, total, ok: true };
  } catch {
    return { items: [], total: 0, ok: false };
  }
}

async function generateAiSemanticExpansions(
  query: string,
  req: ShasSearchRequest,
  aiCtx?: AiCtx,
): Promise<ShasAiSuggestion[]> {
  try {
    const scopeHint =
      req.tractateId !== "all"
        ? `Tractate ${req.tractateId}`
        : req.sederId !== "all"
          ? `Seder ${req.sederId}`
          : "All of Talmud Bavli";

    const json = await askJson(
      "Convert the user's Talmudic search query (which may be Georgian, English, Hebrew, or Aramaic) into 1 to 3 exact, real Hebrew/Aramaic phrases from the Babylonian Talmud, Mishnah, Rashi, or Tosafot so they can be verified against a live full-text Talmud index. Never invent non-existent phrases or citations.",
      `{"suggestions":[{"titleKa":"Short Georgian label explaining the Talmudic concept","queryHe":"Exact unpointed 2-4 word Hebrew/Aramaic phrase that literally appears in Talmud Bavli","tractateId":"Optional exact Sefaria tractate id like Berakhot or Taanit","dafId":"Optional daf like 2a"}]}`,
      { query, scope: scopeHint, sections: req.sections },
      aiCtx,
    );

    const list = Array.isArray(json["suggestions"]) ? json["suggestions"] : [];
    const out: ShasAiSuggestion[] = [];
    for (const s of list.slice(0, 3)) {
      if (!s || typeof s !== "object") continue;
      const obj = s as Record<string, unknown>;
      const rawQueryHe = obj["queryHe"];
      const rawTitleKa = obj["titleKa"];
      const rawTractateId = obj["tractateId"];
      const rawDafId = obj["dafId"];
      const queryHe = typeof rawQueryHe === "string" ? stripHebrewNikudAndPunct(rawQueryHe) : "";
      const titleKa = typeof rawTitleKa === "string" ? rawTitleKa.trim() : queryHe;
      if (!queryHe || !containsHebrewChars(queryHe)) continue;
      const tr =
        typeof rawTractateId === "string"
          ? TRACTATES.find((t) => t.id.toLowerCase() === rawTractateId.toLowerCase())
          : undefined;
      out.push({
        titleKa: titleKa || queryHe,
        queryHe,
        ...(tr?.id ? { tractateId: tr.id } : {}),
        ...(typeof rawDafId === "string" && rawDafId.trim() ? { dafId: rawDafId.trim() } : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function executeShasSearch(
  rawBody: Record<string, unknown>,
  aiCtx?: AiCtx,
  signal?: AbortSignal,
): Promise<ShasSearchResponse> {
  const req = sanitizeShasSearchRequest(rawBody);
  if (req.query.length < 2) {
    return {
      items: [],
      totalHits: 0,
      countsBySection: emptySectionCounts(),
      hasMore: false,
    };
  }

  const cacheKey = `${HEBREW_ONLY_PIPELINE_VERSION}::${JSON.stringify(req)}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const sectionSet = new Set<ShasSectionFilter>(req.sections);
  const hasHebrew = containsHebrewChars(req.query);

  // Use AI semantic query expansion when explicitly requested or when query is Georgian/Latin
  let aiSuggestions: ShasAiSuggestion[] = [];
  if (req.includeAiSemantic || !hasHebrew) {
    aiSuggestions = await generateAiSemanticExpansions(req.query, req, aiCtx);
  }

  // Primary Hebrew queries to execute against Sefaria
  const queriesToRun: Array<{ query: string; aiReasonKa?: string; tractateHint?: string }> = [];
  if (hasHebrew) {
    queriesToRun.push({ query: stripHebrewNikudAndPunct(req.query) });
    if (req.matchMode === "prefix-abbrev") {
      const expanded = expandAbbreviationOrPrefixes(req.query);
      if (expanded) {
        queriesToRun.push({ query: stripHebrewNikudAndPunct(expanded) });
      }
    }
  }

  for (const s of aiSuggestions) {
    if (!queriesToRun.some((q) => q.query === s.queryHe)) {
      queriesToRun.push({
        query: s.queryHe,
        aiReasonKa: s.titleKa,
        ...(s.tractateId ? { tractateHint: s.tractateId } : {}),
      });
    }
  }

  const primaryQuery = queriesToRun[0];
  if (!primaryQuery) {
    return {
      items: [],
      totalHits: 0,
      countsBySection: emptySectionCounts(),
      hasMore: false,
      ...(aiSuggestions.length > 0 ? { aiSuggestions } : {}),
      degradedOffline: false,
    };
  }
  const from = req.page * req.pageSize;
  const perBucketSize = Math.max(8, Math.min(20, Math.ceil(req.pageSize / Math.max(1, req.sections.length)) + 6));

  type BucketSpec = {
    bucket: "bavli" | "mishnah" | "rashi" | "tosafot";
    hintSection: ShasSectionFilter;
  };
  const buckets: BucketSpec[] = [];

  if (sectionSet.has("gemara") || sectionSet.has("mishnah")) {
    buckets.push({
      bucket: "bavli",
      hintSection: sectionSet.has("gemara") ? "gemara" : "mishnah",
    });
  }
  if (sectionSet.has("mishnah")) {
    buckets.push({ bucket: "mishnah", hintSection: "mishnah" });
  }
  if (sectionSet.has("rashi")) {
    buckets.push({ bucket: "rashi", hintSection: "rashi" });
  }
  if (sectionSet.has("tosafot")) {
    buckets.push({ bucket: "tosafot", hintSection: "tosafot" });
  }

  const calls: Array<
    Promise<{
      bucket: BucketSpec["bucket"];
      aiReasonKa?: string;
      result: { items: ShasSearchResultItem[]; total: number; ok: boolean };
    }>
  > = [];

  // Execute primary query across requested Sefaria buckets in parallel
  for (const spec of buckets) {
    const filterPath = buildSefariaFilterPath(spec.bucket, req.sederId, req.tractateId);
    calls.push(
      querySefariaBucket({
        query: primaryQuery.query,
        filterPath,
        hintSection: spec.hintSection,
        matchMode: req.matchMode,
        size: perBucketSize,
        from,
        ...(signal ? { signal } : {}),
      }).then((result) => ({
        bucket: spec.bucket,
        ...(primaryQuery.aiReasonKa ? { aiReasonKa: primaryQuery.aiReasonKa } : {}),
        result,
      })),
    );
  }

  // Secondary queries (expanded abbreviations / extra AI verified suggestions)
  for (const extra of queriesToRun.slice(1, 3)) {
    for (const spec of buckets) {
      const targetTractate = req.tractateId !== "all" ? req.tractateId : extra.tractateHint || "all";
      const filterPath = buildSefariaFilterPath(spec.bucket, req.sederId, targetTractate);
      calls.push(
        querySefariaBucket({
          query: extra.query,
          filterPath,
          hintSection: spec.hintSection,
          matchMode: "all-words",
          size: 6,
          from: 0,
          ...(signal ? { signal } : {}),
        }).then((result) => ({
          bucket: spec.bucket,
          ...(extra.aiReasonKa ? { aiReasonKa: extra.aiReasonKa } : {}),
          result,
        })),
      );
    }
  }

  const settled = await Promise.all(calls);
  const anySucceeded = settled.some((s) => s.result.ok);

  const countsBySection: ShasSectionCounts = emptySectionCounts();
  const dedupMap = new Map<string, ShasSearchResultItem>();

  for (const entry of settled) {
    const { result, bucket, aiReasonKa } = entry;
    if (result.ok) {
      if (bucket === "rashi") {
        countsBySection.rashi = Math.max(countsBySection.rashi, result.total);
      } else if (bucket === "tosafot") {
        countsBySection.tosafot = Math.max(countsBySection.tosafot, result.total);
      } else if (bucket === "mishnah") {
        countsBySection.mishnah = Math.max(countsBySection.mishnah, result.total);
      } else if (bucket === "bavli") {
        if (sectionSet.has("gemara")) {
          countsBySection.gemara = Math.max(countsBySection.gemara, result.total);
        }
      }
    }

    for (const rawItem of result.items) {
      // Enforce section, seder & tractate filters strictly
      if (!sectionSet.has(rawItem.section)) continue;
      if (req.sederId !== "all" && rawItem.sederId !== req.sederId) continue;
      if (req.tractateId !== "all" && rawItem.tractateId !== req.tractateId) continue;

      const item: ShasSearchResultItem = aiReasonKa
        ? { ...rawItem, aiReasonKa, sourceOrigin: "ai-verified" }
        : rawItem;

      const snippetKey = stripHebrewNikudAndPunct(item.plainSnippetHe).slice(0, 40);
      const dedupKey = `${item.section}|${item.tractateId}|${item.dafId}|${snippetKey}`;
      const existing = dedupMap.get(dedupKey);
      if (!existing || item.score > existing.score) {
        dedupMap.set(dedupKey, item);
      }
    }
  }

  const items = Array.from(dedupMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, req.pageSize);

  for (const item of items) {
    countsBySection[item.section] = Math.max(countsBySection[item.section], 1);
  }

  const totalHits = Math.max(
    items.length,
    (sectionSet.has("mishnah") ? countsBySection.mishnah : 0) +
      (sectionSet.has("gemara") ? countsBySection.gemara : 0) +
      (sectionSet.has("rashi") ? countsBySection.rashi : 0) +
      (sectionSet.has("tosafot") ? countsBySection.tosafot : 0),
  );

  const response: ShasSearchResponse = {
    items,
    totalHits,
    countsBySection,
    hasMore: totalHits > from + items.length && items.length >= req.pageSize,
    ...(aiSuggestions.length > 0 ? { aiSuggestions } : {}),
    degradedOffline: !anySucceeded,
  };

  if (anySucceeded) {
    if (searchCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }
    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: response });
  }

  return response;
}

function stripSafeHtml(s: string): string {
  return String(s || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function flattenTextArray(val: unknown): string[] {
  if (!val) return [];
  if (typeof val === "string") {
    const clean = stripSafeHtml(val);
    return clean ? [clean] : [];
  }
  if (Array.isArray(val)) {
    const out: string[] = [];
    for (const entry of val) {
      out.push(...flattenTextArray(entry));
    }
    return out;
  }
  return [];
}

/**
 * Fetches context paragraphs from Sefaria's allowlisted `/api/texts/` endpoint for the Preview drawer.
 */
export async function fetchShasContextPreview(
  rawRef: string,
  signal?: AbortSignal,
): Promise<{
  hebrewParagraphs: string[];
  englishParagraphs: string[];
  referenceHe: string;
}> {
  const safeRef = String(rawRef || "")
    .trim()
    .slice(0, 120)
    .replace(/[^a-zA-Z0-9\s.,:'"_\-()]/g, "");

  if (!safeRef) {
    return { hebrewParagraphs: [], englishParagraphs: [], referenceHe: "" };
  }

  const url = `${SEFARIA_TEXTS_BASE}${encodeURIComponent(safeRef.replace(/\s+/g, "_"))}?context=1&pad=0`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) {
    throw new Error(`sefaria_preview_${res.status}`);
  }
  const data = (await res.json()) as Record<string, unknown>;
  const hebrewParagraphs = flattenTextArray(data["he"]).slice(0, 8);
  const englishParagraphs = flattenTextArray(data["text"]).slice(0, 8);
  const rawHeRef = data["heRef"];
  const referenceHe = typeof rawHeRef === "string" ? rawHeRef : safeRef;

  return { hebrewParagraphs, englishParagraphs, referenceHe };
}
