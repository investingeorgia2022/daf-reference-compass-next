import type { ChavrutaDafDataset, ChavrutaDafPassage, ChavrutaFootnote } from "@/talmud/types/talmud";

const TORAT_EMET_BASE = "https://www.toratemetfreeware.com/online/";
const SEFARIA_BASE = "https://www.sefaria.org";

/**
 * Exact Torat Emet online HTML file mapping for all Bavli tractates containing "פירוש חברותא"
 * (Rabbi Yaakov Shulevitz, verified directly against Torat Emet Bavli index f_02337..f_02375).
 */
const TORAT_EMET_CHAVRUTA_FILES: Record<string, { file: string; nameHe: string }> = {
  berakhot: { file: "f_02337.html", nameHe: "ברכות" },
  shabbat: { file: "f_02338.html", nameHe: "שבת" },
  eruvin: { file: "f_02339.html", nameHe: "עירובין" },
  pesachim: { file: "f_02340.html", nameHe: "פסחים" },
  shekalim: { file: "f_02341.html", nameHe: "שקלים" },
  yoma: { file: "f_02343.html", nameHe: "יומא" },
  rosh_hashanah: { file: "f_02342.html", nameHe: "ראש השנה" },
  sukkah: { file: "f_02344.html", nameHe: "סוכה" },
  beitzah: { file: "f_02345.html", nameHe: "ביצה" },
  taanit: { file: "f_02346.html", nameHe: "תענית" },
  megillah: { file: "f_02347.html", nameHe: "מגילה" },
  moed_katan: { file: "f_02348.html", nameHe: "מועד קטן" },
  chagigah: { file: "f_02349.html", nameHe: "חגיגה" },
  yevamot: { file: "f_02350.html", nameHe: "יבמות" },
  ketubot: { file: "f_02351.html", nameHe: "כתובות" },
  nedarim: { file: "f_02352.html", nameHe: "נדרים" },
  nazir: { file: "f_02353.html", nameHe: "נזיר" },
  sotah: { file: "f_02354.html", nameHe: "סוטה" },
  gittin: { file: "f_02355.html", nameHe: "גיטין" },
  kiddushin: { file: "f_02356.html", nameHe: "קידושין" },
  bava_kamma: { file: "f_02357.html", nameHe: "בבא קמא" },
  bava_metzia: { file: "f_02358.html", nameHe: "בבא מציעא" },
  bava_batra: { file: "f_02359.html", nameHe: "בבא בתרא" },
  sanhedrin: { file: "f_02360.html", nameHe: "סנהדרין" },
  makkot: { file: "f_02361.html", nameHe: "מכות" },
  shevuot: { file: "f_02362.html", nameHe: "שבועות" },
  avodah_zarah: { file: "f_02363.html", nameHe: "עבודה זרה" },
  horayot: { file: "f_02364.html", nameHe: "הוריות" },
  zevachim: { file: "f_02366.html", nameHe: "זבחים" },
  menachot: { file: "f_02367.html", nameHe: "מנחות" },
  chullin: { file: "f_02368.html", nameHe: "חולין" },
  bekhorot: { file: "f_02369.html", nameHe: "בכורות" },
  arakhin: { file: "f_02370.html", nameHe: "ערכין" },
  temurah: { file: "f_02371.html", nameHe: "תמורה" },
  keritot: { file: "f_02372.html", nameHe: "כריתות" },
  meilah: { file: "f_02373.html", nameHe: "מעילה" },
  tamid: { file: "f_02374.html", nameHe: "תמיד" },
  niddah: { file: "f_02375.html", nameHe: "נידה" },
};

const TRACTATE_ALIASES: Record<string, string> = {
  berachos: "berakhot",
  shabbos: "shabbat",
  eiruvin: "eruvin",
  beitza: "beitzah",
  taanis: "taanit",
  megila: "megillah",
  chagiga: "chagigah",
  yevamos: "yevamot",
  kesubos: "ketubot",
  nedorim: "nedarim",
  sota: "sotah",
  gitin: "gittin",
  kidushin: "kiddushin",
  baba_kamma: "bava_kamma",
  baba_kama: "bava_kamma",
  bava_kama: "bava_kamma",
  baba_metzia: "bava_metzia",
  baba_batra: "bava_batra",
  makkos: "makkot",
  shevuos: "shevuot",
  avoda_zara: "avodah_zarah",
  horayos: "horayot",
  menachos: "menachot",
  chulin: "chullin",
  bechoros: "bekhorot",
  bechorot: "bekhorot",
  arachin: "arakhin",
  erechin: "arakhin",
  kereisos: "keritot",
  krisos: "keritot",
  nida: "niddah",
  suka: "sukkah",
};

interface CachedBook {
  file: string;
  nameHe: string;
  fetchedAt: number;
  html: string;
  amudSections: Map<string, { start: number; end: number; labelHe: string }>;
}

export interface LiveChavrutaResponse extends ChavrutaDafDataset {
  sourceTier: "torat-emet" | "sefaria-biur";
  sourceLabelHe: string;
}

const BOOK_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHED_BOOKS = 10;
const DAF_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHED_DAPIM = 200;

const bookCache = new Map<string, CachedBook>();
const dafCache = new Map<string, { fetchedAt: number; data: LiveChavrutaResponse }>();

export function normalizeTractateKey(tractateId: string): string {
  const clean = String(tractateId || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return TRACTATE_ALIASES[clean] || clean;
}

export function normalizeDafId(dafId: string): { canonical: string; num: number; amud: "a" | "b" } | null {
  let clean = String(dafId || "")
    .trim()
    .toLowerCase()
    .replace(/[()[\]\s]/g, "");
  if (/^\d{1,3}:$/.test(clean)) clean = `${clean.slice(0, -1)}b`;
  else if (/^\d{1,3}\.?$/.test(clean)) clean = `${clean.replace(/\.$/, "")}a`;
  else clean = clean.replace(/\.$/, "");
  const m = /^(\d{1,3})([ab])$/i.exec(clean);
  if (!m) return null;
  const num = parseInt(m[1] || "2", 10);
  const amud = (m[2] || "a").toLowerCase() as "a" | "b";
  if (!Number.isFinite(num) || num < 2 || num > 250) return null;
  return { canonical: `${num}${amud}`, num, amud };
}

export function numberToHebrewGematria(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return "";
  let n = Math.floor(num);
  let out = "";
  const hundreds: Array<[number, string]> = [
    [400, "ת"],
    [300, "ש"],
    [200, "ר"],
    [100, "ק"],
  ];
  for (const [val, ch] of hundreds) {
    while (n >= val) {
      out += ch;
      n -= val;
    }
  }
  if (n === 15) return `${out}טו`;
  if (n === 16) return `${out}טז`;
  const tens: Record<number, string> = {
    90: "צ",
    80: "פ",
    70: "ע",
    60: "ס",
    50: "נ",
    40: "מ",
    30: "ל",
    20: "כ",
    10: "י",
  };
  const t = Math.floor(n / 10) * 10;
  if (tens[t]) out += tens[t];
  const ones: Record<number, string> = {
    9: "ט",
    8: "ח",
    7: "ז",
    6: "ו",
    5: "ה",
    4: "ד",
    3: "ג",
    2: "ב",
    1: "א",
  };
  const o = n % 10;
  if (ones[o]) out += ones[o];
  return out;
}

export function hebrewAmudLabelToCanonical(label: string): string | null {
  const clean = String(label || "").replace(/["״׳'\s]/g, "");
  const m = /^([א-ת]{1,4})([.:])$/.exec(clean);
  if (!m) return null;
  const valMap: Record<string, number> = {
    א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9,
    י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50,
    ס: 60, ע: 70, פ: 80, ף: 80, צ: 90, ץ: 90, ק: 100, ר: 200, ש: 300, ת: 400,
  };
  let sum = 0;
  for (const ch of m[1] || "") {
    const v = valMap[ch];
    if (!v) return null;
    sum += v;
  }
  if (sum < 2 || sum > 250) return null;
  const amud = m[2] === ":" ? "b" : "a";
  return `${sum}${amud}`;
}

function decodeHtmlEntities(text: string): string {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    });
}

function stripTagsPreserveMarkers(html: string): string {
  // Replace inline gray note badges <nobr><b style='background-color:RGB(216,216,216)...'>&nbsp;258&nbsp;</b></nobr>
  // with clean bracket tokens [258] before stripping tags.
  const withNotes = String(html || "")
    .replace(
      /<nobr>\s*<b[^>]*background-color:\s*RGB\(\s*216\s*,\s*216\s*,\s*216\s*\)[^>]*>([\s\S]*?)<\/b>\s*<\/nobr>/gi,
      (_, inner) => {
        const num = decodeHtmlEntities(inner).replace(/[^\dא-ת]/g, "").trim();
        return num ? ` [${num}] ` : " ";
      },
    )
    .replace(/<br\s*\/?>|<\/?(?:p|div|li|tr|td|hr|table|center|blockquote)\b[^>]*>/gi, " ")
    .replace(/<img\b[^>]*title=['"]?מיקום עמוד מדויק['"]?[^>]*>/gi, " ")
    .replace(/<\/?(?:b|u|i|span|nobr|small|big|strong|em|font|a)\b[^>]*>/gi, "")
    .replace(/<[^>]+>/g, " ");

  return decodeHtmlEntities(withNotes)
    .replace(/\s+\[([0-9]{1,4}|[א-ת]{1,3})\]\s*/g, " [$1] ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildAmudIndex(html: string): Map<string, { start: number; end: number; labelHe: string }> {
  const sections = new Map<string, { start: number; end: number; labelHe: string }>();
  const markers: Array<{ canonical: string; pos: number; labelHe: string }> = [];

  // Primary: TOC anchor links `<a href="#HtmpReportNumNNNN_L2">ו.</a>` pointing to `<a name="HtmpReportNumNNNN_L2"></a>`
  const tocRe = /<a\s+href="#(HtmpReportNum\d+_L\d+)"[^>]*>([^<]+)<\/a>/gi;
  let m: RegExpExecArray | null;
  const seenAnchor = new Set<string>();
  while ((m = tocRe.exec(html)) !== null) {
    const anchorId = m[1] || "";
    const rawLabel = decodeHtmlEntities(m[2] || "").trim();
    const canonical = hebrewAmudLabelToCanonical(rawLabel);
    if (!canonical || seenAnchor.has(canonical)) continue;
    const nameNeedle = `name="${anchorId}"`;
    const altNeedle = `name='${anchorId}'`;
    let pos = html.indexOf(nameNeedle);
    if (pos < 0) pos = html.indexOf(altNeedle);
    if (pos < 0) continue;
    const openAnchor = html.lastIndexOf("<a", pos);
    pos = openAnchor >= 0 ? openAnchor : pos;
    seenAnchor.add(canonical);
    const numOnly = rawLabel.replace(/[.:]$/, "");
    const amudSuffix = rawLabel.endsWith(":") ? 'ע"ב' : 'ע"א';
    markers.push({ canonical, pos, labelHe: `${numOnly} ${amudSuffix}` });
  }

  // Fallback: inline blue daf headings `<span style='color:RGB(47,109,187);'><u>דף ו - א</u></span>`
  if (markers.length === 0) {
    const headingRe = /<u>\s*דף\s+([א-ת]{1,4})\s*[-–]\s*([אב])\s*<\/u>/gi;
    while ((m = headingRe.exec(html)) !== null) {
      const amudPunct = m[2] === "ב" ? ":" : ".";
      const canonical = hebrewAmudLabelToCanonical(`${m[1]}${amudPunct}`);
      if (!canonical || seenAnchor.has(canonical)) continue;
      seenAnchor.add(canonical);
      const amudSuffix = m[2] === "ב" ? 'ע"ב' : 'ע"א';
      markers.push({ canonical, pos: m.index, labelHe: `${m[1]} ${amudSuffix}` });
    }
  }

  markers.sort((a, b) => a.pos - b.pos);
  for (let i = 0; i < markers.length; i++) {
    const cur = markers[i];
    if (!cur) continue;
    const nextPos = markers[i + 1]?.pos ?? html.length;
    sections.set(cur.canonical, {
      start: cur.pos,
      end: nextPos,
      labelHe: cur.labelHe,
    });
  }

  return sections;
}

async function getToratEmetBook(
  tractateId: string,
  signal?: AbortSignal,
): Promise<CachedBook | null> {
  const norm = normalizeTractateKey(tractateId);
  const entry = TORAT_EMET_CHAVRUTA_FILES[norm];
  if (!entry) return null;

  const existing = bookCache.get(norm);
  if (existing && Date.now() - existing.fetchedAt < BOOK_CACHE_TTL_MS) {
    return existing;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch(`${TORAT_EMET_BASE}${entry.file}`, {
      signal: controller.signal,
      headers: { Accept: "text/html,*/*" },
    });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const decoder = new TextDecoder("windows-1255");
    const html = decoder.decode(buf);
    if (!html || html.length < 500) return null;

    const amudSections = buildAmudIndex(html);
    if (amudSections.size === 0) return null;

    const cached: CachedBook = {
      file: entry.file,
      nameHe: entry.nameHe,
      fetchedAt: Date.now(),
      html,
      amudSections,
    };

    if (bookCache.size >= MAX_CACHED_BOOKS) {
      const oldestKey = bookCache.keys().next().value;
      if (oldestKey) bookCache.delete(oldestKey);
    }
    bookCache.set(norm, cached);
    return cached;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function parseToratEmetSliceToPassages(
  tractateId: string,
  dafId: string,
  sliceHtml: string,
): ChavrutaDafPassage[] {
  // 1. Collect all blue footnotes present inside this amud slice
  const footnotesMap = new Map<string, ChavrutaFootnote>();
  const footnoteBlockRe =
    /<span[^>]*color:\s*RGB\(\s*51\s*,\s*119\s*,\s*204\s*\)[^>]*>([\s\S]*?)(?=<BR><P>|<p><\/p>|<span[^>]*font-size:17px|<hr|$)/gi;
  let fnMatch: RegExpExecArray | null;
  while ((fnMatch = footnoteBlockRe.exec(sliceHtml)) !== null) {
    const rawBlock = fnMatch[1] || "";
    const numMatch =
      /<nobr>\s*<b[^>]*>([\s\S]*?)<\/b>\s*<\/nobr>/i.exec(rawBlock) ||
      /^\s*([0-9]{1,4}|[א-ת]{1,3})\./.exec(decodeHtmlEntities(rawBlock).trim());
    const marker = numMatch?.[1]
      ? decodeHtmlEntities(numMatch[1]).replace(/[^\dא-ת]/g, "").trim()
      : "";
    if (!marker) continue;

    const withoutBadge = rawBlock.replace(
      /<nobr>\s*<b[^>]*>[\s\S]*?<\/b>\s*<\/nobr>/i,
      " ",
    );
    const cleanBody = stripTagsPreserveMarkers(withoutBadge)
      .replace(/^\s*[-.:]\s*/, "")
      .trim();

    if (cleanBody) {
      footnotesMap.set(marker, {
        marker,
        textHe: cleanBody,
      });
    }
  }

  // 2. Remove footnote blocks & blue amud header blocks so only main commentary blocks remain
  const bodyOnlyHtml = sliceHtml
    .replace(
      /<span[^>]*color:\s*RGB\(\s*51\s*,\s*119\s*,\s*204\s*\)[^>]*>[\s\S]*?(?=<BR><P>|<p><\/p>|<span[^>]*font-size:17px|<hr|$)/gi,
      "",
    )
    .replace(
      /<span[^>]*font-size:\s*2[48]px[^>]*>[\s\S]*?<u>\s*דף[\s\S]*?<\/u>[\s\S]*?<\/span>/gi,
      "",
    );

  // 3. Split on paragraph spans `font-size:17px` (or `<P>`)
  const rawChunks = bodyOnlyHtml.split(/<P>\s*<span[^>]*font-size:\s*17px[^>]*>/i);
  const parsedParagraphs: Array<{
    text: string;
    section: "mishnah" | "gemara";
    boldPhrases: string[];
    gemaraQuotes: string[];
    footnoteMarkers: string[];
  }> = [];

  for (const chunk of rawChunks) {
    const trimmedChunk = chunk
      .replace(/^(?:<a\b[^>]*>)*[\s\S]{0,120}?<\/a>\s*/gi, (m) =>
        m.includes("HtmpReportNum") || m.includes("דף") ? "" : m,
      )
      .trim();
    if (!trimmedChunk) continue;
    if (/^<u>\s*דף\s+[א-ת]/i.test(trimmedChunk)) continue;

    // Detect Mishnah heading markers
    const isMishnah = /מתני'|משנה|מתניתין/.test(trimmedChunk.slice(0, 140));
    const boldPhrases = [...trimmedChunk.matchAll(/<b[^>]*font-size:\s*20px[^>]*>([\s\S]*?)<\/b>/gi)]
      .map((b) => stripTagsPreserveMarkers(b[1] || ""))
      .filter((s) => s.length >= 2);
    // Extract inline Gemara quote spans from Torat Emet <b> tags (both font-size:20px and
    // regular bold quote phrases), skipping gray footnote badges and single-letter Hebrew prefixes (e.g. <b>ש</b>).
    const extractedQuotes = [...trimmedChunk.matchAll(/<b(\b[^>]*)>([\s\S]*?)<\/b>/gi)]
      .filter((m) => !/background-color:\s*RGB\(\s*216\s*,\s*216\s*,\s*216\s*\)/i.test(m[1] || ""))
      .map((m) => stripTagsPreserveMarkers(m[2] || "").replace(/\[([0-9]{1,4}|[א-ת]{1,3})\]/g, " ").replace(/\s+/g, " ").trim())
      .filter((q) => {
        const lettersOnly = q.replace(/[^\u05D0-\u05EA]/g, "");
        return lettersOnly.length >= 3 && q.split(/\s+/).filter(Boolean).length >= 1;
      });
    const uniqueChunkQuotes: string[] = [];
    const seenChunkQuote = new Set<string>();
    for (const q of [...boldPhrases, ...extractedQuotes]) {
      const cleanQ = q.replace(/\[([0-9]{1,4}|[א-ת]{1,3})\]/g, " ").replace(/\s+/g, " ").trim();
      const lettersOnly = cleanQ.replace(/[^\u05D0-\u05EA]/g, "");
      if (lettersOnly.length < 3 || seenChunkQuote.has(cleanQ)) continue;
      seenChunkQuote.add(cleanQ);
      uniqueChunkQuotes.push(cleanQ);
    }

    const text = stripTagsPreserveMarkers(trimmedChunk)
      .replace(/^דף\s+[א-ת]{1,4}\s*[-–]\s*[אב]\s*/, "")
      .trim();

    if (
      !text ||
      text.length < 18 ||
      /^פרק\s+(ראשון|שני|שלישי|רביעי|חמישי|שישי|שביעי|שמיני|תשיעי|עשירי)/.test(text)
    ) {
      continue;
    }

    const markers = [...text.matchAll(/\[([0-9]{1,4}|[א-ת]{1,3})\]/g)].map((x) => x[1] || "");
    parsedParagraphs.push({
      text,
      section: isMishnah ? "mishnah" : "gemara",
      boldPhrases,
      gemaraQuotes: uniqueChunkQuotes,
      footnoteMarkers: markers.filter(Boolean),
    });
  }

  if (parsedParagraphs.length === 0) return [];

  // 4. Group paragraphs into readable study passages (~3 paragraphs per section or on explicit section breaks)
  const passages: ChavrutaDafPassage[] = [];
  let group: typeof parsedParagraphs = [];

  const flushGroup = () => {
    if (group.length === 0) return;
    const idx = passages.length + 1;
    const combinedBold = group.flatMap((g) => g.boldPhrases);
    const firstSentence = (group[0]?.text || "").split(/[:.\n]/)[0]?.trim() || "";
    const leadQuote =
      combinedBold.slice(0, 3).join(" ").trim() ||
      firstSentence.split(/\s+/).slice(0, 6).join(" ");
    const cleanDh = leadQuote.replace(/\s+/g, " ").slice(0, 68);
    const sourcePhrase = combinedBold.slice(0, 6).join(" ").trim() || undefined;

    const footnoteSet = new Set<string>();
    const groupFootnotes: ChavrutaFootnote[] = [];
    for (const para of group) {
      for (const mk of para.footnoteMarkers) {
        if (footnoteSet.has(mk)) continue;
        footnoteSet.add(mk);
        const fn = footnotesMap.get(mk);
        if (fn) groupFootnotes.push(fn);
      }
    }

    const groupQuotes: string[] = [];
    const seenGroupQuotes = new Set<string>();
    for (const para of group) {
      for (const q of para.gemaraQuotes) {
        if (!seenGroupQuotes.has(q)) {
          seenGroupQuotes.add(q);
          groupQuotes.push(q);
        }
      }
    }

    passages.push({
      id: `chav-te-${tractateId}-${dafId}-${idx}`,
      section: group[0]?.section || "gemara",
      dibburHamatchil: cleanDh || `פירוש חברותא — קטע ${idx}`,
      ...(sourcePhrase ? { sourcePhraseHe: sourcePhrase } : {}),
      ...(groupQuotes.length > 0 ? { gemaraQuotesHe: groupQuotes } : {}),
      paragraphsHe: group.map((g) => g.text),
      footnotes: groupFootnotes,
      translationHe: group.map((g) => g.text).join("\n\n"),
      translationKa: "",
      explanationKa: "",
    });
    group = [];
  };

  for (let i = 0; i < parsedParagraphs.length; i++) {
    const p = parsedParagraphs[i];
    if (!p) continue;
    const startsNewTopic =
      group.length >= 3 ||
      (group.length >= 1 &&
        (/^(מתני|גמ'|תנו רבנן|ת"ר|אמר |איתמר|בעי |תא שמע|גופא|אלא )/.test(p.text) ||
          (p.section === "mishnah" && group[0]?.section !== "mishnah")));
    if (startsNewTopic) {
      flushGroup();
    }
    group.push(p);
  }
  flushGroup();

  return passages;
}

async function fetchSefariaBiurFallback(
  tractateId: string,
  dafId: string,
  signal?: AbortSignal,
): Promise<LiveChavrutaResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const ref = `${tractateId}.${dafId}`;
    const url = `${SEFARIA_BASE}/api/texts/${encodeURIComponent(ref)}?commentary=1&context=0`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      heRef?: string;
      commentary?: Array<{
        index_title?: string;
        collectiveTitle?: { en?: string; he?: string };
        he?: unknown;
        anchorText?: string;
        ref?: string;
      }>;
    };

    const rawCommentary = Array.isArray(json.commentary) ? json.commentary : [];
    const steinsaltzLinks = rawCommentary.filter((c) => {
      const titleEn = String(c?.collectiveTitle?.en || c?.index_title || "").toLowerCase();
      const titleHe = String(c?.collectiveTitle?.he || "");
      return titleEn.includes("steinsaltz") || titleHe.includes("שטיינזלץ") || titleHe.includes("ביאור");
    });

    const flattenHe = (v: unknown): string[] => {
      if (typeof v === "string") return [v.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()];
      if (Array.isArray(v)) return v.flatMap(flattenHe).filter(Boolean);
      return [];
    };

    const passages: ChavrutaDafPassage[] = [];
    for (let i = 0; i < steinsaltzLinks.length; i++) {
      const c = steinsaltzLinks[i];
      if (!c) continue;
      const lines = flattenHe(c.he).filter((l) => l.length > 0);
      if (lines.length === 0) continue;
      const anchor = c.anchorText ? c.anchorText.replace(/<[^>]+>/g, " ").trim() : "";
      passages.push({
        id: `chav-sef-${tractateId}-${dafId}-${i + 1}`,
        section: "gemara",
        dibburHamatchil: anchor || `ביאור על הדף — קטע ${i + 1}`,
        ...(anchor ? { sourcePhraseHe: anchor, gemaraQuotesHe: [anchor] } : {}),
        paragraphsHe: lines,
        footnotes: [],
        translationHe: lines.join("\n\n"),
        translationKa: "",
        explanationKa: "",
      });
    }

    if (passages.length === 0) return null;

    return {
      key: `${tractateId}:${dafId}`,
      tractateId,
      dafId,
      titleHe: `ביאור הדף • ${json.heRef || `${tractateId} ${dafId}`}`,
      headerNoteHe: "פירוש חברותא לדף זה נטען באמצעות ביאור ספריא הזמין.",
      passages,
      sourceTier: "sefaria-biur",
      sourceLabelHe: "ביאור ספריא",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export async function fetchLiveChavrutaDataset(
  tractateId: string,
  dafId: string,
  signal?: AbortSignal,
): Promise<LiveChavrutaResponse | null> {
  const normDaf = normalizeDafId(dafId);
  const normTractate = normalizeTractateKey(tractateId);
  if (!normDaf || !normTractate) return null;

  const cacheKey = `${normTractate}:${normDaf.canonical}`;
  const cachedDaf = dafCache.get(cacheKey);
  if (cachedDaf && Date.now() - cachedDaf.fetchedAt < DAF_CACHE_TTL_MS) {
    return cachedDaf.data;
  }

  const book = await getToratEmetBook(tractateId, signal);
  if (book) {
    const sec = book.amudSections.get(normDaf.canonical);
    if (sec) {
      const sliceHtml = book.html.slice(sec.start, sec.end);
      const passages = parseToratEmetSliceToPassages(tractateId, normDaf.canonical, sliceHtml);
      if (passages.length > 0) {
        const result: LiveChavrutaResponse = {
          key: `${tractateId}:${normDaf.canonical}`,
          tractateId,
          dafId: normDaf.canonical,
          titleHe: `פירוש חברותא • מסכת ${book.nameHe} דף ${sec.labelHe}`,
          subtitleHe: "הרב יעקב שולביץ שליט״א — פירוש רצוף על הש״ס",
          headerNoteHe: `מסכת ${book.nameHe} דף ${sec.labelHe} — פירוש חברותא המלא עם הערות וציונים.`,
          passages,
          sourceTier: "torat-emet",
          sourceLabelHe: "פירוש חברותא (מאגר תורת אמת)",
        };
        if (dafCache.size >= MAX_CACHED_DAPIM) {
          const oldest = dafCache.keys().next().value;
          if (oldest) dafCache.delete(oldest);
        }
        dafCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
        return result;
      }
    }
  }

  const sefariaFallback = await fetchSefariaBiurFallback(tractateId, normDaf.canonical, signal);
  if (sefariaFallback) {
    if (dafCache.size >= MAX_CACHED_DAPIM) {
      const oldest = dafCache.keys().next().value;
      if (oldest) dafCache.delete(oldest);
    }
    dafCache.set(cacheKey, { fetchedAt: Date.now(), data: sefariaFallback });
    return sefariaFallback;
  }

  return null;
}
