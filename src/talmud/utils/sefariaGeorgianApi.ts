// @ts-nocheck
import { getTranslationEngine, translateToGeorgianLive } from './georgianTranslator';
import {
  cleanSefariaText,
  FALLBACK_SEFARIA_CATALOG,
  localizeBookTitleKa,
  localizeCategoryKa,
  localizeSectionLabelKa,
  SefariaCatalogNode,
} from './sefariaGeorgianCatalog';
import {
  getCachedGeorgianTranslation,
  setCachedGeorgianTranslation,
} from './sefariaGeorgianStorage';

export interface SefariaTextSegment {
  index: number;
  segmentNumber: number;
  displayLabel?: string;
  ref: string;
  heRef: string;
  hebrewText: string;
  englishText: string;
}

export interface SefariaReaderPage {
  ref: string;
  heRef: string;
  book: string;
  bookTitleKa: string;
  heTitle: string;
  categories: string[];
  next: string | null;
  prev: string | null;
  sectionRef: string;
  segments: SefariaTextSegment[];
  isRtlOnly?: boolean;
}

export interface SefariaTocSectionItem {
  label: string;
  heLabel?: string;
  ref: string;
  groupTitle?: string;
  rangeLabel?: string;
}

export interface SefariaBookToc {
  title: string;
  heTitle: string;
  titleKa: string;
  categories: string[];
  descriptionEn?: string;
  descriptionHe?: string;
  sectionLabelKa: string;
  isTalmud: boolean;
  sections: SefariaTocSectionItem[];
  parashiyot?: SefariaTocSectionItem[];
}

export interface SefariaLinkItem {
  id: string;
  ref: string;
  anchorRef: string;
  sourceRef: string;
  category: string;
  categoryKa: string;
  commentatorEn: string;
  commentatorHe: string;
  commentatorKa: string;
  heRef: string;
  hebrewText: string;
  englishText: string;
}

export interface SefariaSearchHit {
  ref: string;
  heRef: string;
  categories: string[];
  path: string;
  lang: string;
  versionTitle: string;
  snippet: string;
}

const SEFARIA_PROXY = '/api/talmud/sefaria';

async function fetchJsonWithFallback(
  proxyUrl: string,
  directFallbackUrl?: string,
  signal?: AbortSignal
): Promise<unknown> {
  try {
    const res = await fetch(proxyUrl, { signal });
    if (res.ok) {
      return await res.json();
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
  }

  if (directFallbackUrl) {
    const directRes = await fetch(directFallbackUrl, { signal });
    if (directRes.ok) {
      return await directRes.json();
    }
  }
  throw new Error('სეფარიას სერვერთან დაკავშირება ვერ მოხერხდა');
}

/** Fetch the complete Sefaria library catalog tree (with graceful fallback). */
export async function fetchSefariaCatalog(signal?: AbortSignal): Promise<SefariaCatalogNode[]> {
  try {
    const data = await fetchJsonWithFallback(
      `${SEFARIA_PROXY}?action=index`,
      'https://www.sefaria.org/api/index',
      signal
    );
    if (Array.isArray(data) && data.length > 0) {
      return data as SefariaCatalogNode[];
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
  }
  return FALLBACK_SEFARIA_CATALOG;
}

function toHebrewNumeral(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return String(n);
  const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
  const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
  const hundreds = ['', 'ק', 'ר', 'ש', 'ת'];
  let rem = Math.floor(n);
  let out = '';
  while (rem >= 400) {
    out += 'ת';
    rem -= 400;
  }
  if (rem >= 100) {
    out += hundreds[Math.floor(rem / 100)];
    rem %= 100;
  }
  if (rem === 15) return `${out}טו`;
  if (rem === 16) return `${out}טז`;
  if (rem >= 10) {
    out += tens[Math.floor(rem / 10)];
    rem %= 10;
  }
  if (rem > 0) out += ones[rem];
  return out;
}

const TORAH_PARASHIYOT_BY_BOOK: Record<string, SefariaTocSectionItem[]> = {
  Genesis: [
    { label: 'ბერეშითი', heLabel: 'בראשית', ref: 'Genesis 1:1-6:8', rangeLabel: '1:1–6:8' },
    { label: 'ნოახი', heLabel: 'נח', ref: 'Genesis 6:9-11:32', rangeLabel: '6:9–11:32' },
    { label: 'ლეხ ლეხა', heLabel: 'לך לך', ref: 'Genesis 12:1-17:27', rangeLabel: '12:1–17:27' },
    { label: 'ვაიერა', heLabel: 'וירא', ref: 'Genesis 18:1-22:24', rangeLabel: '18:1–22:24' },
    { label: 'ხაიეი სარა', heLabel: 'חיי שרה', ref: 'Genesis 23:1-25:18', rangeLabel: '23:1–25:18' },
    { label: 'თოლდოთი', heLabel: 'תולדות', ref: 'Genesis 25:19-28:9', rangeLabel: '25:19–28:9' },
    { label: 'ვაიეცე', heLabel: 'ויצא', ref: 'Genesis 28:10-32:3', rangeLabel: '28:10–32:3' },
    { label: 'ვაიიშლახი', heLabel: 'וישלח', ref: 'Genesis 32:4-36:43', rangeLabel: '32:4–36:43' },
    { label: 'ვაიეშევი', heLabel: 'וישב', ref: 'Genesis 37:1-40:23', rangeLabel: '37:1–40:23' },
    { label: 'მიკეცი', heLabel: 'מקץ', ref: 'Genesis 41:1-44:17', rangeLabel: '41:1–44:17' },
    { label: 'ვაიიგაში', heLabel: 'ויגש', ref: 'Genesis 44:18-47:27', rangeLabel: '44:18–47:27' },
    { label: 'ვაიეხი', heLabel: 'ויחי', ref: 'Genesis 47:28-50:26', rangeLabel: '47:28–50:26' },
  ],
  Exodus: [
    { label: 'შემოთი', heLabel: 'שמות', ref: 'Exodus 1:1-6:1', rangeLabel: '1:1–6:1' },
    { label: 'ვაერა', heLabel: 'וארא', ref: 'Exodus 6:2-9:35', rangeLabel: '6:2–9:35' },
    { label: 'ბო', heLabel: 'בא', ref: 'Exodus 10:1-13:16', rangeLabel: '10:1–13:16' },
    { label: 'ბეშალახი', heLabel: 'בשלח', ref: 'Exodus 13:17-17:16', rangeLabel: '13:17–17:16' },
    { label: 'ითრო', heLabel: 'יתרו', ref: 'Exodus 18:1-20:23', rangeLabel: '18:1–20:23' },
    { label: 'მიშფატიმი', heLabel: 'משפטים', ref: 'Exodus 21:1-24:18', rangeLabel: '21:1–24:18' },
    { label: 'თერუმა', heLabel: 'תרומה', ref: 'Exodus 25:1-27:19', rangeLabel: '25:1–27:19' },
    { label: 'თეცავე', heLabel: 'תצוה', ref: 'Exodus 27:20-30:10', rangeLabel: '27:20–30:10' },
    { label: 'ქი თისა', heLabel: 'כי תשא', ref: 'Exodus 30:11-34:35', rangeLabel: '30:11–34:35' },
    { label: 'ვაიაკჰელი', heLabel: 'ויקהל', ref: 'Exodus 35:1-38:20', rangeLabel: '35:1–38:20' },
    { label: 'ფეკუდეი', heLabel: 'פקודי', ref: 'Exodus 38:21-40:38', rangeLabel: '38:21–40:38' },
  ],
  Leviticus: [
    { label: 'ვაიკრა', heLabel: 'ויקרא', ref: 'Leviticus 1:1-5:26', rangeLabel: '1:1–5:26' },
    { label: 'ცავი', heLabel: 'צו', ref: 'Leviticus 6:1-8:36', rangeLabel: '6:1–8:36' },
    { label: 'შმინი', heLabel: 'שמיני', ref: 'Leviticus 9:1-11:47', rangeLabel: '9:1–11:47' },
    { label: 'თაზრიაყ', heLabel: 'תזריע', ref: 'Leviticus 12:1-13:59', rangeLabel: '12:1–13:59' },
    { label: 'მეცორაყ', heLabel: 'מצורע', ref: 'Leviticus 14:1-15:33', rangeLabel: '14:1–15:33' },
    { label: 'ახარეი მოთი', heLabel: 'אחרי מות', ref: 'Leviticus 16:1-18:30', rangeLabel: '16:1–18:30' },
    { label: 'კედოშიმი', heLabel: 'קדושים', ref: 'Leviticus 19:1-20:27', rangeLabel: '19:1–20:27' },
    { label: 'ემორი', heLabel: 'אמור', ref: 'Leviticus 21:1-24:23', rangeLabel: '21:1–24:23' },
    { label: 'ბეჰარი', heLabel: 'בהר', ref: 'Leviticus 25:1-26:2', rangeLabel: '25:1–26:2' },
    { label: 'ბეხუკოთაი', heLabel: 'בחוקותי', ref: 'Leviticus 26:3-27:34', rangeLabel: '26:3–27:34' },
  ],
  Numbers: [
    { label: 'ბამიდბარი', heLabel: 'במדבר', ref: 'Numbers 1:1-4:20', rangeLabel: '1:1–4:20' },
    { label: 'ნასო', heLabel: 'נשא', ref: 'Numbers 4:21-7:89', rangeLabel: '4:21–7:89' },
    { label: 'ბეჰაყალოთხა', heLabel: 'בהעלותך', ref: 'Numbers 8:1-12:16', rangeLabel: '8:1–12:16' },
    { label: 'შლახი', heLabel: 'שלח לך', ref: 'Numbers 13:1-15:41', rangeLabel: '13:1–15:41' },
    { label: 'კორახი', heLabel: 'קרח', ref: 'Numbers 16:1-18:32', rangeLabel: '16:1–18:32' },
    { label: 'ხუკათი', heLabel: 'חקת', ref: 'Numbers 19:1-22:1', rangeLabel: '19:1–22:1' },
    { label: 'ბალაკი', heLabel: 'בלק', ref: 'Numbers 22:2-25:9', rangeLabel: '22:2–25:9' },
    { label: 'ფინხასი', heLabel: 'פינחס', ref: 'Numbers 25:10-30:1', rangeLabel: '25:10–30:1' },
    { label: 'მატოთი', heLabel: 'מטות', ref: 'Numbers 30:2-32:42', rangeLabel: '30:2–32:42' },
    { label: 'მასყეი', heLabel: 'מסעי', ref: 'Numbers 33:1-36:13', rangeLabel: '33:1–36:13' },
  ],
  Deuteronomy: [
    { label: 'დევარიმი', heLabel: 'דברים', ref: 'Deuteronomy 1:1-3:22', rangeLabel: '1:1–3:22' },
    { label: 'ვაეთხანანი', heLabel: 'ואתחנן', ref: 'Deuteronomy 3:23-7:11', rangeLabel: '3:23–7:11' },
    { label: 'ყეკევი', heLabel: 'עקב', ref: 'Deuteronomy 7:12-11:25', rangeLabel: '7:12–11:25' },
    { label: 'რეე', heLabel: 'ראה', ref: 'Deuteronomy 11:26-16:17', rangeLabel: '11:26–16:17' },
    { label: 'შოფტიმი', heLabel: 'שופטים', ref: 'Deuteronomy 16:18-21:9', rangeLabel: '16:18–21:9' },
    { label: 'ქი თეცე', heLabel: 'כי תצא', ref: 'Deuteronomy 21:10-25:19', rangeLabel: '21:10–25:19' },
    { label: 'ქი თავო', heLabel: 'כי תבוא', ref: 'Deuteronomy 26:1-29:8', rangeLabel: '26:1–29:8' },
    { label: 'ნიცავიმი', heLabel: 'נצבים', ref: 'Deuteronomy 29:9-30:20', rangeLabel: '29:9–30:20' },
    { label: 'ვაიელეხი', heLabel: 'וילך', ref: 'Deuteronomy 31:1-31:30', rangeLabel: '31:1–31:30' },
    { label: 'ჰააზინუ', heLabel: 'האזינו', ref: 'Deuteronomy 32:1-32:52', rangeLabel: '32:1–32:52' },
    { label: 'ვეზოთ ჰაბერახა', heLabel: 'וזאת הברכה', ref: 'Deuteronomy 33:1-34:12', rangeLabel: '33:1–34:12' },
  ],
};

/** Build navigable chapters / dapim / complex nodes for any Sefaria book. */
export async function fetchSefariaBookToc(
  bookTitle: string,
  signal?: AbortSignal
): Promise<SefariaBookToc> {
  const payload = await fetchJsonWithFallback(
    `${SEFARIA_PROXY}?action=toc&title=${encodeURIComponent(bookTitle)}`,
    `https://www.sefaria.org/api/v2/raw/index/${encodeURIComponent(bookTitle)}`,
    signal
  );

  const indexObj = payload?.index || payload || {};
  const shapeArr = Array.isArray(payload?.shape) ? payload.shape : null;

  const title = String(indexObj.title || bookTitle);
  const schemaPrimaryHe =
    (Array.isArray(indexObj.schema?.titles)
      ? indexObj.schema.titles.find((t: { lang?: string; primary?: boolean; text?: string }) => t.lang === 'he' && t.primary)?.text ||
        indexObj.schema.titles.find((t: { lang?: string; text?: string }) => t.lang === 'he')?.text
      : '') ||
    (Array.isArray(indexObj.titles)
      ? indexObj.titles.find((t: { lang?: string; primary?: boolean; text?: string }) => t.lang === 'he' && t.primary)?.text ||
        indexObj.titles.find((t: { lang?: string; text?: string }) => t.lang === 'he')?.text
      : '');
  const heTitle = String(indexObj.heTitle || indexObj.schema?.heTitle || schemaPrimaryHe || '');
  const categories = Array.isArray(indexObj.categories) ? indexObj.categories.map(String) : [];
  const addressTypes: string[] = Array.isArray(indexObj.schema?.addressTypes)
    ? indexObj.schema.addressTypes
    : [];
  const sectionNames: string[] = Array.isArray(indexObj.schema?.sectionNames)
    ? indexObj.schema.sectionNames
    : [];

  const isTalmud =
    addressTypes[0] === 'Talmud' ||
    (categories.includes('Talmud') && categories.includes('Bavli'));

  const sections: SefariaTocSectionItem[] = [];

  // Complex schema with named sub-nodes (e.g. Tanya, Siddur, complex Halakhah/Midrash)
  const schemaNodes = Array.isArray(indexObj.schema?.nodes) ? indexObj.schema.nodes : null;

  if (schemaNodes && schemaNodes.length > 0) {
    interface SchemaTitleEntry {
      lang?: string;
      primary?: boolean;
      text?: string;
    }
    interface SchemaNodeEntry {
      titles?: SchemaTitleEntry[];
      title?: string;
      heTitle?: string;
      key?: string;
      default?: boolean;
      nodes?: SchemaNodeEntry[];
    }
    const collectNodes = (nodes: SchemaNodeEntry[], prefixTitle: string, group?: string) => {
      for (const node of nodes) {
        if (!node) continue;
        const nodeTitleEn =
          node.titles?.find((t) => t.lang === 'en' && t.primary)?.text ||
          node.title ||
          node.key ||
          '';
        const nodeTitleHe =
          node.titles?.find((t) => t.lang === 'he' && t.primary)?.text ||
          node.heTitle ||
          '';
        const fullRef = node.default
          ? prefixTitle
          : nodeTitleEn
            ? `${prefixTitle}, ${nodeTitleEn}`
            : prefixTitle;

        const localizedGroup = group ? localizeBookTitleKa(group) : undefined;
        const localizedNode = nodeTitleEn ? localizeSectionLabelKa(nodeTitleEn) : '';

        if (Array.isArray(node.nodes) && node.nodes.length > 0) {
          collectNodes(node.nodes, fullRef, localizedNode || localizedGroup);
        } else {
          sections.push({
            label: localizedNode || (node.default ? localizeBookTitleKa(title) : 'სექცია'),
            heLabel: nodeTitleHe || undefined,
            ref: fullRef,
            groupTitle: localizedGroup,
          });
        }
      }
    };
    collectNodes(schemaNodes, title);
  } else {
    // Simple JaggedArray book: derive chapter/daf count from shape or schema.lengths
    let count = 0;
    if (shapeArr && shapeArr[0]) {
      const ch = shapeArr[0].chapters;
      if (Array.isArray(ch)) count = ch.length;
      else if (typeof shapeArr[0].length === 'number') count = shapeArr[0].length;
    }
    if (!count && Array.isArray(indexObj.schema?.lengths) && indexObj.schema.lengths.length > 0) {
      count = Number(indexObj.schema.lengths[0]) || 0;
    }
    if (!count && typeof indexObj.length === 'number') {
      count = indexObj.length;
    }
    if (!count) count = isTalmud ? 60 : 12;

    if (isTalmud) {
      // Sefaria Talmud shape length covers amudim starting at 2a (index 2 => 2a, 3 => 2b, 4 => 3a...)
      const maxAmudIndex = Math.min(count, 350);
      const startIdx = maxAmudIndex >= 3 ? 2 : 0;
      for (let i = startIdx; i < maxAmudIndex; i++) {
        const dafNum = Math.floor(i / 2) + 1;
        if (dafNum < 2) continue;
        const side = i % 2 === 0 ? 'a' : 'b';
        const dafCode = `${dafNum}${side}`;
        sections.push({
          label: `${dafNum}${side === 'a' ? 'ა' : 'ბ'}`,
          heLabel: `${toHebrewNumeral(dafNum)}${side === 'a' ? '.' : ':'}`,
          ref: `${title} ${dafCode}`,
        });
      }
    } else {
      const capped = Math.min(count, 250);
      for (let i = 1; i <= capped; i++) {
        sections.push({
          label: String(i),
          heLabel: toHebrewNumeral(i),
          ref: `${title} ${i}`,
        });
      }
    }
  }

  const firstSecName = (sectionNames[0] || '').toLowerCase();
  const sectionLabelKa = isTalmud
    ? 'დაფები (דפים)'
    : firstSecName.includes('siman')
      ? 'სიმანები (סימנים)'
      : firstSecName.includes('halakhah')
        ? 'ჰალახები'
        : schemaNodes && schemaNodes.length > 0
          ? 'სექციები'
          : 'თავები (פרקים)';

  // Weekly Torah portions (Parashiyot) from Sefaria alt-structures or canonical 54-parasha table
  const parashaNodes = Array.isArray(indexObj.alts?.Parasha?.nodes)
    ? indexObj.alts.Parasha.nodes
    : null;
  let parashiyot: SefariaTocSectionItem[] | undefined;
  if (parashaNodes && parashaNodes.length > 0) {
    const parsedParashiyot: SefariaTocSectionItem[] = [];
    for (const pNode of parashaNodes) {
      if (!pNode || typeof pNode !== 'object') continue;
      const pRef = String(pNode.wholeRef || '').trim();
      if (!pRef) continue;
      const pTitleEn =
        (Array.isArray(pNode.titles)
          ? pNode.titles.find((t: { lang?: string; primary?: boolean; text?: string }) => t.lang === 'en' && t.primary)?.text ||
            pNode.titles.find((t: { lang?: string; text?: string }) => t.lang === 'en')?.text
          : '') ||
        pNode.title ||
        '';
      const pTitleHe =
        (Array.isArray(pNode.titles)
          ? pNode.titles.find((t: { lang?: string; primary?: boolean; text?: string }) => t.lang === 'he' && t.primary)?.text ||
            pNode.titles.find((t: { lang?: string; text?: string }) => t.lang === 'he')?.text
          : '') ||
        pNode.heTitle ||
        '';
      const rangeRaw = pRef.startsWith(`${title} `) ? pRef.slice(title.length + 1) : '';
      parsedParashiyot.push({
        label: pTitleEn ? localizeSectionLabelKa(pTitleEn) : pRef,
        heLabel: pTitleHe || undefined,
        ref: pRef,
        rangeLabel: rangeRaw ? rangeRaw.replace(/-/g, '–') : undefined,
      });
    }
    if (parsedParashiyot.length > 0) {
      parashiyot = parsedParashiyot;
    }
  }
  if (!parashiyot && TORAH_PARASHIYOT_BY_BOOK[title]) {
    parashiyot = TORAH_PARASHIYOT_BY_BOOK[title];
  }

  return {
    title,
    heTitle,
    titleKa: localizeBookTitleKa(title),
    categories,
    descriptionEn: typeof indexObj.enDesc === 'string' ? indexObj.enDesc : indexObj.enShortDesc,
    descriptionHe: typeof indexObj.heDesc === 'string' ? indexObj.heDesc : indexObj.heShortDesc,
    sectionLabelKa,
    isTalmud,
    sections:
      sections.length > 0
        ? sections
        : [{ label: '1', heLabel: 'א', ref: `${title} 1` }],
    parashiyot,
  };
}

function flattenSegments(input: unknown): string[] {
  if (typeof input === 'string') return [cleanSefariaText(input)];
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const item of input) {
    if (typeof item === 'string') {
      out.push(cleanSefariaText(item));
    } else if (Array.isArray(item)) {
      const joined = item
        .map((sub) => (typeof sub === 'string' ? cleanSefariaText(sub) : ''))
        .filter(Boolean)
        .join(' ');
      out.push(joined);
    } else {
      out.push('');
    }
  }
  return out;
}

/** Fetch a chapter, daf, or section from Sefaria and normalize into numbered segments. */
export async function fetchSefariaText(
  ref: string,
  signal?: AbortSignal
): Promise<SefariaReaderPage> {
  const data = await fetchJsonWithFallback(
    `${SEFARIA_PROXY}?action=text&ref=${encodeURIComponent(ref)}`,
    `https://www.sefaria.org/api/texts/${encodeURIComponent(ref)}?context=0&commentary=0&pad=1`,
    signal
  );

  if (data?.error) {
    throw new Error(String(data.error));
  }

  const sectionRef = String(data?.sectionRef || data?.ref || ref);
  const resolvedRef = String(data?.ref || ref);
  const heRef = String(data?.heRef || resolvedRef);
  const book = String(data?.book || data?.indexTitle || resolvedRef.split(/\s+\d/)[0] || resolvedRef);
  const heTitle = String(data?.heTitle || heRef);
  const categories = Array.isArray(data?.categories) ? data.categories.map(String) : [];

  const isSpanningText = Array.isArray(data?.he?.[0]) || Array.isArray(data?.text?.[0]);
  const segments: SefariaTextSegment[] = [];

  if (isSpanningText) {
    const heChapters: unknown[][] = Array.isArray(data?.he) ? data.he : [];
    const enChapters: unknown[][] = Array.isArray(data?.text) ? data.text : [];
    const chapterCount = Math.max(heChapters.length, enChapters.length);
    const startChapter = Number(data?.sections?.[0]) || 1;
    const startVerse = Number(data?.sections?.[1]) || 1;
    let runningIdx = 0;

    for (let chIdx = 0; chIdx < chapterCount; chIdx++) {
      const chapNum = startChapter + chIdx;
      const verseStart = chIdx === 0 ? startVerse : 1;
      const heVerses = Array.isArray(heChapters[chIdx]) ? heChapters[chIdx] : [];
      const enVerses = Array.isArray(enChapters[chIdx]) ? enChapters[chIdx] : [];
      const verseCount = Math.max(heVerses.length, enVerses.length);

      for (let vIdx = 0; vIdx < verseCount; vIdx++) {
        const he = typeof heVerses[vIdx] === 'string' ? cleanSefariaText(heVerses[vIdx]) : '';
        const en = typeof enVerses[vIdx] === 'string' ? cleanSefariaText(enVerses[vIdx]) : '';
        if (!he && !en) continue;
        const verseNum = verseStart + vIdx;
        segments.push({
          index: runningIdx++,
          segmentNumber: verseNum,
          displayLabel: `${chapNum}:${verseNum}`,
          ref: `${book} ${chapNum}:${verseNum}`,
          heRef: `${heTitle} ${toHebrewNumeral(chapNum)}:${toHebrewNumeral(verseNum)}`,
          hebrewText: he,
          englishText: en,
        });
      }
    }
  } else {
    const heList = flattenSegments(data?.he);
    const enList = flattenSegments(data?.text);
    const maxLen = Math.max(heList.length, enList.length);

    // Determine starting segment number if a specific verse/segment ref was opened
    const isSingleSegment =
      Array.isArray(data?.sections) &&
      data.sections.length >= 2 &&
      maxLen === 1 &&
      Number(data.sections[data.sections.length - 1]) > 0;
    const baseSegmentNum = isSingleSegment ? Number(data.sections[data.sections.length - 1]) : 1;

    for (let i = 0; i < maxLen; i++) {
      const he = heList[i] || '';
      const en = enList[i] || '';
      if (!he && !en) continue;
      const segNum = baseSegmentNum + i;
      const segRef =
        maxLen === 1 && resolvedRef.includes(':')
          ? resolvedRef
          : `${sectionRef}:${segNum}`;
      segments.push({
        index: i,
        segmentNumber: segNum,
        ref: segRef,
        heRef: `${heRef}:${toHebrewNumeral(segNum)}`,
        hebrewText: he,
        englishText: en,
      });
    }
  }

  return {
    ref: resolvedRef,
    heRef,
    book,
    bookTitleKa: localizeBookTitleKa(book),
    heTitle,
    categories,
    next: typeof data?.next === 'string' && data.next ? data.next : null,
    prev: typeof data?.prev === 'string' && data.prev ? data.prev : null,
    sectionRef,
    segments,
  };
}

/** Fetch all linked commentaries, midrashim, halakha, and cross-references for a tapped segment. */
export async function fetchSefariaLinks(
  ref: string,
  signal?: AbortSignal
): Promise<SefariaLinkItem[]> {
  const raw = await fetchJsonWithFallback(
    `${SEFARIA_PROXY}?action=links&ref=${encodeURIComponent(ref)}`,
    `https://www.sefaria.org/api/links/${encodeURIComponent(ref)}?with_text=1`,
    signal
  );

  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const links: SefariaLinkItem[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const sourceRef = String(item.ref || item.sourceRef || '');
    if (!sourceRef) continue;
    const dedupKey = `${sourceRef}|${item.category || ''}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const heRaw = Array.isArray(item.he) ? item.he.join(' ') : item.he;
    const enRaw = Array.isArray(item.text) ? item.text.join(' ') : item.text;
    const hebrewText = cleanSefariaText(heRaw);
    const englishText = cleanSefariaText(enRaw);
    // Keep link metadata even when Sefaria omits with_text content; the UI can report that accurately.

    const category = String(item.category || 'Commentary');
    const commentatorEn = String(
      item.collectiveTitle?.en || item.index_title || sourceRef.split(/\s+\d/)[0] || category
    );
    const commentatorHe = String(
      item.collectiveTitle?.he || item.sourceHeRef || item.heRef || commentatorEn
    );

    links.push({
      id: `${sourceRef}-${i}`,
      ref: sourceRef,
      anchorRef: String(item.anchorRef || ref),
      sourceRef,
      category,
      categoryKa: localizeCategoryKa(category),
      commentatorEn,
      commentatorHe,
      commentatorKa: localizeBookTitleKa(commentatorEn),
      heRef: String(item.sourceHeRef || item.heRef || commentatorHe),
      hebrewText,
      englishText,
    });
  }

  return links;
}

/** Search full text across the entire Sefaria library via our CORS-safe server proxy. */
export async function searchSefariaLibrary(
  query: string,
  filters: string[] = [],
  size = 20,
  start = 0,
  signal?: AbortSignal
): Promise<{ hits: SefariaSearchHit[]; total: number; resolvedQueries?: string[] }> {
  const trimmed = query.trim();
  if (!trimmed) return { hits: [], total: 0 };

  const res = await fetch(SEFARIA_PROXY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'search',
      query: trimmed,
      filters,
      size,
      start,
    }),
    signal,
  });

  if (!res.ok) {
    throw new Error('გლობალური ძიება დროებით მიუწვდომელია');
  }
  const data = await res.json();
  const resolvedQueries = Array.isArray(data?.resolvedQueries)
    ? data.resolvedQueries.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
    : undefined;
  return {
    hits: Array.isArray(data?.hits) ? (data.hits as SefariaSearchHit[]) : [],
    total: Number(data?.total) || 0,
    ...(resolvedQueries && resolvedQueries.length > 0 ? { resolvedQueries } : {}),
  };
}

/** Build a content-aware cache key so changed Sefaria text cannot reuse an old translation. */
export function buildSefariaTranslationCacheKey(
  refKey: string,
  engine: string,
  hebrewText: string,
  englishText = ''
): string {
  const normalized = [hebrewText, englishText]
    .map((value) => (value || '').replace(/\\s+/g, ' ').trim())
    .join('\\u241f');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `sef-v3:${engine}:${refKey}:${normalized.length}:${(hash >>> 0).toString(36)}`;
}

/** Translate a Sefaria segment or commentary into Georgian using dual Hebrew+English context + local cache. */
export async function translateSefariaSegmentKa(
  refKey: string,
  hebrewText: string,
  englishText?: string
): Promise<string> {
  const engine = getTranslationEngine();
  const cleanHe = (hebrewText || '').trim();
  const cleanEn = (englishText || '').trim();
  const normalizedKey = buildSefariaTranslationCacheKey(refKey, engine, cleanHe, cleanEn);
  const cached = getCachedGeorgianTranslation(normalizedKey);
  if (cached) return cached;

  const sourceText = cleanEn || cleanHe;
  if (!sourceText) return '';

  const fromLang: 'en' | 'iw' = cleanEn.length > 0 ? 'en' : 'iw';
  const refSection = /rashi/i.test(refKey)
    ? 'rashi'
    : /tosafot/i.test(refKey)
      ? 'tosafot'
      : 'meforshim';
  const translated = await translateToGeorgianLive(sourceText, fromLang, {
    hebrewOriginal: cleanHe || undefined,
    englishHint: cleanEn || undefined,
    section: refSection,
  });
  if (translated && translated.trim()) {
    setCachedGeorgianTranslation(normalizedKey, translated.trim());
    return translated.trim();
  }
  return '';
}
