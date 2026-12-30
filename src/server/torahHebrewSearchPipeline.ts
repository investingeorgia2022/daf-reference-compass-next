/**
 * Hebrew/Aramaic-only search boundary for Torah source retrieval.
 *
 * User-facing questions may be in any language. Only a separately translated,
 * validated Hebrew/Aramaic search phrase may reach embeddings, pgvector, Sefaria
 * free-text search, or offline-reference matching. Canonical source references
 * are parsed separately from the original question and may still be fetched by ref.
 */

const HEBREW_LETTER_RE = /[\u05D0-\u05EA]/;
const ALLOWED_SEARCH_CHAR_RE = /^[\u0590-\u05FF0-9\s.,:()\-״׳'’־]+$/;
const INTERNAL_SEARCH_TOKEN_RE =
  /\b(?:RETRIEVED_SOURCES|NONE|N\/A|NULL|UNDEFINED|UNKNOWN|ERROR|TORAH_META|JSON|QUERY)\b/i;

/** Returns a concise Hebrew/Aramaic search phrase, or null when any other script remains. */
export function sanitizeHebrewSearchText(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const firstLine = (raw.split(/\r?\n/)[0] ?? '').trim();
  if (/[{}[\]]/.test(firstLine)) return null;

  const cleaned = firstLine
    .replace(/^["']+|["']+$/g, '')
    .replace(/^(?:query|search|terms|result|output)\s*[:=-]\s*/i, '')
    .replace(/^["']+|["']+$/g, '')
    .replace(/[<>|_*#]/g, ' ')
    .replace(/[?!.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2 || cleaned.length > 180) return null;
  if (!ALLOWED_SEARCH_CHAR_RE.test(cleaned) || INTERNAL_SEARCH_TOKEN_RE.test(cleaned)) return null;
  if (!HEBREW_LETTER_RE.test(cleaned)) return null;
  if (/[.?!;]/.test(cleaned)) return null;

  const tokens = cleaned.split(' ').filter(Boolean);
  if (tokens.length === 0 || tokens.length > 12) return null;
  return tokens.join(' ').slice(0, 180);
}

/** True only when the entire searchable phrase is Hebrew/Aramaic (numbers/punctuation allowed). */
export function isHebrewOnlySearchText(raw: unknown): boolean {
  return sanitizeHebrewSearchText(raw) !== null;
}

/**
 * Small deterministic translations for already-known concept anchors. These
 * phrases are search text, not evidence. Unknown concepts must be translated by
 * the configured language model or fail closed.
 */
export function buildKnownHebrewConceptSearchQuery(mappedConcept: string | null): string | null {
  if (!mappedConcept) return null;
  const rules: ReadonlyArray<{ pattern: RegExp; query: string }> = [
    { pattern: /yoreh de'?ah\s+120.*tevilat keilim/i, query: 'טבילת כלים כלי זכוכית בקבוק יין אריזה' },
    { pattern: /yoreh de'?ah\s+201.*mikveh/i, query: 'מקווה דיני מקווה טבילה' },
    { pattern: /yoreh de'?ah\s+(?:285|291).*mezuzah/i, query: 'מזוזה קביעת מזוזה' },
    { pattern: /orach chayim\s+301.*wet clothes/i, query: 'בגדים שנשרו במים בגדים השרויים במים טלטול בגדים רטובים סחיטה' },
    { pattern: /orach chayim\s+263.*shabbat candles/i, query: 'הדלקת נרות שבת' },
    { pattern: /orach chayim\s+267.*kabbalat shabbat/i, query: 'קבלת שבת תפילה' },
    { pattern: /orach chayim\s+296.*havdalah/i, query: 'הבדלה יציאת שבת' },
    { pattern: /orach chayim\s+271.*kiddush/i, query: 'קידוש שבת יין' },
    { pattern: /orach chayim\s+308.*muktzeh/i, query: 'מוקצה שבת טלטול' },
    { pattern: /eruvin\s+2a.*eruv/i, query: 'עירובין מבוי' },
  ];
  const match = rules.find((rule) => rule.pattern.test(mappedConcept));
  return match ? sanitizeHebrewSearchText(match.query) : null;
}
