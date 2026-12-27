import { TtlLruCache } from "./translateResilience";

const SEFARIA_TEXTS_BASE = "https://www.sefaria.org/api/texts/";
const SEFARIA_CONTEXT_TIMEOUT_MS = 2_800;

const TRACTATE_TO_SEFARIA: Record<string, string> = {
  berakhot: "Berakhot",
  berachos: "Berakhot",
  shabbat: "Shabbat",
  shabbos: "Shabbat",
  eruvin: "Eruvin",
  pesachim: "Pesachim",
  shekalim: "Shekalim",
  yoma: "Yoma",
  sukkah: "Sukkah",
  beitzah: "Beitzah",
  beitza: "Beitzah",
  rosh_hashanah: "Rosh Hashanah",
  "rosh-hashanah": "Rosh Hashanah",
  taanit: "Ta'anit",
  taanis: "Ta'anit",
  "ta'anit": "Ta'anit",
  megillah: "Megillah",
  moed_katan: "Moed Katan",
  "moed-katan": "Moed Katan",
  chagigah: "Chagigah",
  yevamot: "Yevamot",
  yevamos: "Yevamot",
  ketubot: "Ketubot",
  kesubos: "Ketubot",
  nedarim: "Nedarim",
  nazir: "Nazir",
  sotah: "Sotah",
  gittin: "Gittin",
  kiddushin: "Kiddushin",
  bava_kamma: "Bava Kamma",
  "bava-kamma": "Bava Kamma",
  baba_kamma: "Bava Kamma",
  bava_metzia: "Bava Metzia",
  "bava-metzia": "Bava Metzia",
  baba_metzia: "Bava Metzia",
  bava_batra: "Bava Batra",
  "bava-batra": "Bava Batra",
  baba_batra: "Bava Batra",
  sanhedrin: "Sanhedrin",
  makkot: "Makkot",
  makkos: "Makkot",
  shevuot: "Shevuot",
  shevuos: "Shevuot",
  avodah_zarah: "Avodah Zarah",
  "avodah-zarah": "Avodah Zarah",
  horayot: "Horayot",
  horayos: "Horayot",
  zevachim: "Zevachim",
  menachot: "Menachot",
  menachos: "Menachot",
  chullin: "Chullin",
  bekhorot: "Bekhorot",
  bechoros: "Bekhorot",
  arakhin: "Arakhin",
  temurah: "Temurah",
  keritot: "Keritot",
  kereisos: "Keritot",
  meilah: "Meilah",
  tamid: "Tamid",
  niddah: "Niddah",
};

interface SefariaTextEntry {
  he: string;
  en: string;
  ref: string;
}

interface SefariaPagePayload {
  entries: SefariaTextEntry[];
  ref: string;
}

export interface SefariaTranslationContext {
  ref: string;
  hebrewClean: string;
  englishHint: string;
}

const pageCache = new TtlLruCache<SefariaPagePayload | null>({
  maxEntries: 120,
  ttlMs: 30 * 60 * 1000,
});

function stripHtmlAndMarks(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeForMatch(raw: string): string {
  return stripHtmlAndMarks(raw)
    .replace(/[״׳"'().,:;!?—–\-/\\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeHe(raw: string): string[] {
  return normalizeHeForMatch(raw)
    .split(" ")
    .filter((w) => /[\u05D0-\u05EA]/.test(w) && w.length >= 2);
}

export function resolveSefariaTractateName(raw: string): string {
  const clean = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if (!clean) return "";
  if (TRACTATE_TO_SEFARIA[clean]) return TRACTATE_TO_SEFARIA[clean];
  const dashed = clean.replace(/_/g, "-");
  if (TRACTATE_TO_SEFARIA[dashed]) return TRACTATE_TO_SEFARIA[dashed];
  return "";
}

export function normalizeSefariaDaf(raw: string): string {
  const m = raw.trim().toLowerCase().match(/(\d{1,3})\s*([ab])?/);
  if (!m) return "";
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num < 2 || num > 180) return "";
  return `${num}${m[2] || "a"}`;
}

export function buildSefariaLookupRef(
  tractate: string,
  daf: string,
  sectionType: string,
): string {
  const sefTractate = resolveSefariaTractateName(tractate);
  const normDaf = normalizeSefariaDaf(daf);
  if (!sefTractate || !normDaf) return "";
  const sec = sectionType.trim().toLowerCase();
  if (sec === "rashi") return `Rashi on ${sefTractate} ${normDaf}`;
  if (sec === "tosafot") return `Tosafot on ${sefTractate} ${normDaf}`;
  if (
    sec === "gemara" ||
    sec === "mishnah" ||
    sec === "meforshim" ||
    sec === "chavruta"
  ) {
    return `${sefTractate} ${normDaf}`;
  }
  return "";
}

function flattenSefariaSegments(
  heRaw: unknown,
  enRaw: unknown,
  baseRef: string,
): SefariaTextEntry[] {
  const entries: SefariaTextEntry[] = [];
  if (Array.isArray(heRaw)) {
    const enArr = Array.isArray(enRaw) ? enRaw : [];
    const len = Math.max(heRaw.length, enArr.length);
    for (let i = 0; i < len; i++) {
      const h = heRaw[i];
      const e = enArr[i];
      if (Array.isArray(h)) {
        const subEn = Array.isArray(e) ? e : [];
        const subLen = Math.max(h.length, subEn.length);
        for (let j = 0; j < subLen; j++) {
          const heStr = typeof h[j] === "string" ? stripHtmlAndMarks(h[j]) : "";
          const enStr = typeof subEn[j] === "string" ? stripHtmlAndMarks(subEn[j]) : "";
          if (heStr || enStr) {
            entries.push({
              he: heStr,
              en: enStr,
              ref: `${baseRef}:${i + 1}:${j + 1}`,
            });
          }
        }
      } else {
        const heStr = typeof h === "string" ? stripHtmlAndMarks(h) : "";
        const enStr = typeof e === "string" ? stripHtmlAndMarks(e) : "";
        if (heStr || enStr) {
          entries.push({
            he: heStr,
            en: enStr,
            ref: `${baseRef}:${i + 1}`,
          });
        }
      }
    }
  } else if (typeof heRaw === "string" || typeof enRaw === "string") {
    const heStr = typeof heRaw === "string" ? stripHtmlAndMarks(heRaw) : "";
    const enStr = typeof enRaw === "string" ? stripHtmlAndMarks(enRaw) : "";
    if (heStr || enStr) {
      entries.push({ he: heStr, en: enStr, ref: baseRef });
    }
  }
  return entries;
}

export function matchBestSefariaEntry(
  entries: SefariaTextEntry[],
  hebrewOriginal: string,
  headingHe?: string,
): SefariaTextEntry | null {
  if (entries.length === 0) return null;
  const queryNorm = normalizeHeForMatch(hebrewOriginal);
  const queryTokens = tokenizeHe(hebrewOriginal);
  const headNorm = normalizeHeForMatch(headingHe || "");
  const headTokens = tokenizeHe(headingHe || "");

  if (queryTokens.length === 0 && headTokens.length === 0) return null;

  let best: SefariaTextEntry | null = null;
  let bestScore = 0;

  for (const entry of entries) {
    if (!entry.he) continue;
    const entryNorm = normalizeHeForMatch(entry.he);
    const entryTokens = tokenizeHe(entry.he);
    if (entryTokens.length === 0) continue;

    const entrySet = new Set(entryTokens);
    let score = 0;

    // Strong boost if the Rashi/Tosafot dibbur hamatchil matches the start of the entry.
    if (headNorm) {
      const opening = entryNorm.slice(0, Math.max(headNorm.length + 18, 40));
      if (opening.startsWith(headNorm)) {
        score += 6;
      } else if (opening.includes(headNorm)) {
        score += 4;
      } else if (headTokens.length > 0) {
        const headHits = headTokens.filter((t) => entrySet.has(t)).length;
        if (headHits / headTokens.length >= 0.75) {
          score += 2.5;
        }
      }
    }

    // Word-level overlap between the displayed Hebrew snippet and the Sefaria segment.
    if (queryTokens.length > 0) {
      let overlap = 0;
      for (const tok of queryTokens) {
        if (entrySet.has(tok)) overlap += 1;
      }
      const queryRatio = overlap / queryTokens.length;
      const entryRatio = overlap / Math.min(entryTokens.length, queryTokens.length + 4);
      score += queryRatio * 5 + entryRatio * 2;
    }

    // Exact substring boost for short clean quotes.
    const probe = queryNorm.slice(0, 24).trim();
    if (probe.length >= 8 && entryNorm.includes(probe)) {
      score += 3;
    }

    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  // Require clear lexical evidence so we never attach an unrelated segment as context.
  if (!best || bestScore < 3.5) return null;
  return best;
}

export async function lookupSefariaTranslationContext(
  params: {
    tractate: string;
    daf: string;
    sectionType: string;
    hebrewOriginal: string;
    headingHe?: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<SefariaTranslationContext | null> {
  const ref = buildSefariaLookupRef(params.tractate, params.daf, params.sectionType);
  if (!ref) return null;
  if (!/[\u05D0-\u05EA]/.test(params.hebrewOriginal)) return null;

  let payload = pageCache.get(ref);
  if (payload === undefined) {
    try {
      const url = `${SEFARIA_TEXTS_BASE}${encodeURIComponent(ref)}?context=0&pad=0`;
      const res = await fetchImpl(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(SEFARIA_CONTEXT_TIMEOUT_MS),
      });
      if (!res.ok) {
        pageCache.set(ref, null, 2 * 60 * 1000);
        return null;
      }
      const data = (await res.json()) as { he?: unknown; text?: unknown; ref?: unknown };
      const resolvedRef = typeof data?.ref === "string" && data.ref.trim() ? data.ref.trim() : ref;
      const entries = flattenSefariaSegments(data?.he, data?.text, resolvedRef);
      payload = { entries, ref: resolvedRef };
      pageCache.set(ref, payload);
    } catch {
      return null;
    }
  }

  if (!payload || payload.entries.length === 0) return null;
  const matched = matchBestSefariaEntry(
    payload.entries,
    params.hebrewOriginal,
    params.headingHe,
  );
  if (!matched) return null;

  return {
    ref: matched.ref,
    hebrewClean: matched.he.slice(0, 2400),
    englishHint: matched.en.slice(0, 2400),
  };
}

export function clearSefariaTranslationContextCacheForTests(): void {
  pageCache.clear();
}
