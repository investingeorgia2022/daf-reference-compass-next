export const NAVIGATE_SOURCE_KINDS = ['talmud', 'sefaria', 'tanakh', 'halakha'] as const;
export type NavigateSourceKind = (typeof NAVIGATE_SOURCE_KINDS)[number];

export const NAVIGATE_SOURCE_MODES = ['in_app', 'open_sefaria'] as const;
export type NavigateSourceMode = (typeof NAVIGATE_SOURCE_MODES)[number];

export interface NavigateSourceRequest {
  ref: string;
  kind: NavigateSourceKind;
  mode: NavigateSourceMode;
}

export interface LocalTalmudDestination {
  tractateId: string;
  dafId: string;
  sectionId?: string;
  highlightQuery?: string;
}

export interface ValidatedSourceTarget {
  ok: true;
  rawRef: string;
  normalizedRef: string;
  embeddedSefariaRef: string;
  canonicalKey: string;
  kind: NavigateSourceKind;
  mode: NavigateSourceMode;
  sefariaUrl: string;
  localTalmud?: LocalTalmudDestination;
  requiresExternalSefaria: boolean;
}

export interface ValidatedSourceRejection {
  ok: false;
  reason: string;
}

export type SourceValidationResult = ValidatedSourceTarget | ValidatedSourceRejection;

interface AllowedTractateSpec {
  id: string;
  lastDaf: number;
  aliases: readonly string[];
}

// Explicit allowlist matching src/talmud/data/tractates.ts (SDK-free & shared across server/client).
const ALLOWED_TRACTATES: readonly AllowedTractateSpec[] = [
  { id: 'Berakhot', lastDaf: 64, aliases: ['berakhot', 'berachot', 'berachoth', 'ברכות'] },
  { id: 'Peah', lastDaf: 16, aliases: ['peah', 'פאה'] },
  { id: 'Demai', lastDaf: 14, aliases: ['demai', 'דמאי'] },
  { id: 'Kilayim', lastDaf: 18, aliases: ['kilayim', 'כלאים'] },
  { id: 'Sheviit', lastDaf: 20, aliases: ['sheviit', 'שביעית'] },
  { id: 'Terumot', lastDaf: 22, aliases: ['terumot', 'תרומות'] },
  { id: 'Maaserot', lastDaf: 10, aliases: ['maaserot', 'מעשרות'] },
  { id: 'Maaser_Sheni', lastDaf: 10, aliases: ['maaser sheni', 'maaser_sheni', 'מעשר שני'] },
  { id: 'Challah', lastDaf: 8, aliases: ['challah', 'chala', 'חלה'] },
  { id: 'Orlah', lastDaf: 6, aliases: ['orlah', 'orla', 'ערלה'] },
  { id: 'Bikkurim', lastDaf: 8, aliases: ['bikkurim', 'bikurim', 'ביכורים'] },
  { id: 'Shabbat', lastDaf: 157, aliases: ['shabbat', 'shabbos', 'שבת'] },
  { id: 'Eruvin', lastDaf: 105, aliases: ['eruvin', 'eyruvin', 'עירובין'] },
  { id: 'Pesachim', lastDaf: 121, aliases: ['pesachim', 'pesahim', 'פסחים'] },
  { id: 'Yoma', lastDaf: 88, aliases: ['yoma', 'יומא'] },
  { id: 'Sukkah', lastDaf: 56, aliases: ['sukkah', 'sukah', 'succah', 'סוכה'] },
  { id: 'Beitzah', lastDaf: 40, aliases: ['beitzah', 'beitza', 'beizah', 'ביצה'] },
  {
    id: 'Rosh_Hashanah',
    lastDaf: 35,
    aliases: ['rosh hashanah', 'rosh_hashanah', 'rosh hashana', 'ראש השנה'],
  },
  { id: 'Taanit', lastDaf: 31, aliases: ['taanit', 'taanis', 'תענית'] },
  { id: 'Megillah', lastDaf: 32, aliases: ['megillah', 'megilah', 'מגילה'] },
  { id: 'Moed_Katan', lastDaf: 29, aliases: ['moed katan', 'moed_katan', 'moed qatan', 'מועד קטן'] },
  { id: 'Chagigah', lastDaf: 27, aliases: ['chagigah', 'chagiga', 'hagigah', 'חגיגה'] },
  { id: 'Yevamot', lastDaf: 122, aliases: ['yevamot', 'yevamos', 'יבמות'] },
  { id: 'Ketubot', lastDaf: 112, aliases: ['ketubot', 'ketubbot', 'kesubos', 'כתובות'] },
  { id: 'Nedarim', lastDaf: 91, aliases: ['nedarim', 'נדרים'] },
  { id: 'Nazir', lastDaf: 66, aliases: ['nazir', 'נזיר'] },
  { id: 'Sotah', lastDaf: 49, aliases: ['sotah', 'sota', 'סוטה'] },
  { id: 'Gittin', lastDaf: 90, aliases: ['gittin', 'gitin', 'גיטין'] },
  { id: 'Kiddushin', lastDaf: 82, aliases: ['kiddushin', 'kidushin', 'קידושין'] },
  { id: 'Bava_Kamma', lastDaf: 119, aliases: ['bava kamma', 'bava_kamma', 'bava kama', 'בבא קמא'] },
  { id: 'Bava_Metzia', lastDaf: 119, aliases: ['bava metzia', 'bava_metzia', 'bava mezia', 'בבא מציעא'] },
  { id: 'Bava_Batra', lastDaf: 176, aliases: ['bava batra', 'bava_batra', 'בבא בתרא'] },
  { id: 'Sanhedrin', lastDaf: 113, aliases: ['sanhedrin', 'סנהדרין'] },
  { id: 'Makkot', lastDaf: 24, aliases: ['makkot', 'makkos', 'makot', 'מכות'] },
  { id: 'Shevuot', lastDaf: 49, aliases: ['shevuot', 'shevuos', 'שבועות'] },
  { id: 'Avodah_Zarah', lastDaf: 76, aliases: ['avodah zarah', 'avodah_zarah', 'avodah zara', 'עבודה זרה'] },
  { id: 'Horayot', lastDaf: 14, aliases: ['horayot', 'horayos', 'הוריות'] },
  { id: 'Zevachim', lastDaf: 120, aliases: ['zevachim', 'zevahim', 'זבחים'] },
  { id: 'Menachot', lastDaf: 110, aliases: ['menachot', 'menachos', 'מנחות'] },
  { id: 'Chullin', lastDaf: 142, aliases: ['chullin', 'chulin', 'hullin', 'חולין'] },
  { id: 'Bekhorot', lastDaf: 61, aliases: ['bekhorot', 'bechorot', 'bechoros', 'בכורות'] },
  { id: 'Arakhin', lastDaf: 34, aliases: ['arakhin', 'arachin', 'ערכין'] },
  { id: 'Temurah', lastDaf: 34, aliases: ['temurah', 'temura', 'תמורה'] },
  { id: 'Keritot', lastDaf: 28, aliases: ['keritot', 'kritot', 'krisos', 'כריתות'] },
  { id: 'Meilah', lastDaf: 22, aliases: ['meilah', 'meila', 'מעילה'] },
  { id: 'Tamid', lastDaf: 33, aliases: ['tamid', 'תמיד'] },
  { id: 'Niddah', lastDaf: 73, aliases: ['niddah', 'nida', 'nidah', 'נדה'] },
];

const TRACTATE_ALIAS_MAP = new Map<string, AllowedTractateSpec>();
for (const spec of ALLOWED_TRACTATES) {
  TRACTATE_ALIAS_MAP.set(spec.id.toLowerCase(), spec);
  TRACTATE_ALIAS_MAP.set(spec.id.toLowerCase().replace(/_/g, ' '), spec);
  for (const alias of spec.aliases) {
    TRACTATE_ALIAS_MAP.set(alias.toLowerCase().replace(/[\s_]+/g, ' ').trim(), spec);
  }
}

const MAX_REF_LENGTH = 160;
const SEFARIA_ORIGIN = 'https://www.sefaria.org';

const FORBIDDEN_PATTERN =
  /(?:javascript:|data:|vbscript:|file:|blob:|about:|ftp:|https?:|\/\/|\\\\|\.\.|[<>[\]{}|;`@%?#])/i;
// Safe citation characters: Latin/Hebrew letters, digits, whitespace, punctuation used in refs.
const SAFE_REF_PATTERN = /^[A-Za-z\u0590-\u05FF0-9\s.:,\-'"׳״()]+$/;
const HAS_LETTER_PATTERN = /[A-Za-z\u0590-\u05FF]/;
const COMMENTARY_PREFIX_PATTERN = /^(?:Rashi|Tosafot|Tosfos|Maharsha|Maharam|Rosh|Rif|Ran|Ritva|Rashba|רש["״׳']?י|תוספות)\s+(?:on|על)\s+/i;

export function isNavigateSourceKind(value: unknown): value is NavigateSourceKind {
  return (
    typeof value === 'string' &&
    (NAVIGATE_SOURCE_KINDS as readonly string[]).includes(value.trim())
  );
}

export function isNavigateSourceMode(value: unknown): value is NavigateSourceMode {
  return (
    typeof value === 'string' &&
    (NAVIGATE_SOURCE_MODES as readonly string[]).includes(value.trim())
  );
}

export function buildSefariaUrl(safeRef: string): string {
  const slug = safeRef
    .trim()
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '');
  const candidate = `${SEFARIA_ORIGIN}/${encodeURIComponent(slug)}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.origin !== SEFARIA_ORIGIN) {
      return SEFARIA_ORIGIN;
    }
    return parsed.toString();
  } catch {
    return SEFARIA_ORIGIN;
  }
}

function normalizeTractateLookupKey(raw: string): string {
  return raw
    .trim()
    .replace(/^masechet\s+/i, '')
    .replace(/^tractate\s+/i, '')
    .replace(/^בבלי\s+/, '')
    .replace(/^מסכת\s+/, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function parseHebrewDafNumeral(he: string): number | null {
  const clean = he.replace(/['"׳״\s]/g, '');
  if (!clean) return null;
  const vals: Record<string, number> = {
    א: 1,
    ב: 2,
    ג: 3,
    ד: 4,
    ה: 5,
    ו: 6,
    ז: 7,
    ח: 8,
    ט: 9,
    י: 10,
    כ: 20,
    ך: 20,
    ל: 30,
    מ: 40,
    ם: 40,
    נ: 50,
    ן: 50,
    ס: 60,
    ע: 70,
    פ: 80,
    ף: 80,
    צ: 90,
    ץ: 90,
    ק: 100,
    ר: 200,
    ש: 300,
    ת: 400,
  };
  let total = 0;
  for (const ch of clean) {
    const v = vals[ch];
    if (!v) return null;
    total += v;
  }
  return total >= 2 ? total : null;
}

export function parseLocalTalmudRef(ref: string): LocalTalmudDestination | undefined {
  const stripped = ref
    .trim()
    .replace(COMMENTARY_PREFIX_PATTERN, '')
    .replace(/\s+/g, ' ');

  // Pattern 1: "Berakhot 2a", "Berakhot.2b.1", "Rosh Hashanah 16a:2", "Bava Metzia 59b"
  const enMatch = stripped.match(
    /^([A-Za-z\u0590-\u05FF][A-Za-z\u0590-\u05FF\s_'-]*?)[\s.]+(\d{1,3})([abAB])(?:[:.](\d{1,3})(?:-\d{1,3})?)?$/
  );
  if (enMatch) {
    const rawName = enMatch[1] ?? '';
    const numStr = enMatch[2] ?? '';
    const amud = (enMatch[3] ?? 'a').toLowerCase();
    const spec = TRACTATE_ALIAS_MAP.get(normalizeTractateLookupKey(rawName));
    const num = Number.parseInt(numStr, 10);
    if (spec && Number.isFinite(num) && num >= 2 && num <= spec.lastDaf) {
      const sectionId = COMMENTARY_PREFIX_PATTERN.test(ref.trim())
        ? /rashi|רש/i.test(ref)
          ? 'daf-section-rashi'
          : /tosafot|tosfos|תוספות/i.test(ref)
            ? 'daf-section-tosafot'
            : undefined
        : undefined;
      return {
        tractateId: spec.id,
        dafId: `${num}${amud}`,
        ...(sectionId ? { sectionId } : {}),
      };
    }
  }

  // Pattern 2: "ברכות ב." / "ברכות דף ב ע״א" / "ברכות ב:"
  const heMatch = stripped.match(
    /^([\u0590-\u05FF\s]+?)\s+(?:דף\s+)?([\u0590-\u05FF'״׳]+)(?:\s*(ע["״׳']?א|ע["״׳']?ב|[.:]))?$/
  );
  if (heMatch) {
    const rawName = heMatch[1] ?? '';
    const rawNum = heMatch[2] ?? '';
    const rawAmud = heMatch[3] ?? '';
    const spec = TRACTATE_ALIAS_MAP.get(normalizeTractateLookupKey(rawName));
    const num = parseHebrewDafNumeral(rawNum);
    if (spec && num !== null && num >= 2 && num <= spec.lastDaf) {
      const amud = rawAmud === ':' || /ב/.test(rawAmud) ? 'b' : 'a';
      return {
        tractateId: spec.id,
        dafId: `${num}${amud}`,
      };
    }
  }

  return undefined;
}

export function normalizeCanonicalSourceKey(
  rawRef: string,
  localTalmud?: LocalTalmudDestination
): string {
  if (localTalmud) {
    return `talmud:${localTalmud.tractateId.toLowerCase()}:${localTalmud.dafId.toLowerCase()}`;
  }
  return `ref:${rawRef
    .trim()
    .toLowerCase()
    .replace(/[._\s]+/g, ' ')
    .replace(/:\d+(?:-\d+)?$/, '')
    .trim()}`;
}

export function validateAndParseSourceRef(
  rawRefInput: unknown,
  rawKind: unknown = 'talmud',
  rawMode: unknown = 'in_app'
): SourceValidationResult {
  if (typeof rawRefInput !== 'string') {
    return { ok: false, reason: 'Source reference must be a string.' };
  }
  const trimmed = rawRefInput.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return { ok: false, reason: 'Source reference is empty.' };
  }
  if (trimmed.length > MAX_REF_LENGTH) {
    return { ok: false, reason: 'Source reference is too long.' };
  }
  // Reject ASCII control characters (0x00–0x1F, 0x7F)
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return { ok: false, reason: 'Source reference contains invalid control characters.' };
    }
  }
  if (FORBIDDEN_PATTERN.test(trimmed)) {
    return { ok: false, reason: 'Source reference contains disallowed URL or syntax characters.' };
  }
  if (!SAFE_REF_PATTERN.test(trimmed) || !HAS_LETTER_PATTERN.test(trimmed)) {
    return { ok: false, reason: 'Source reference format is not recognized.' };
  }

  const kind: NavigateSourceKind = isNavigateSourceKind(rawKind) ? rawKind : 'sefaria';
  const mode: NavigateSourceMode = isNavigateSourceMode(rawMode) ? rawMode : 'in_app';

  const localTalmud = parseLocalTalmudRef(trimmed);
  const normalizedRef = localTalmud
    ? `${localTalmud.tractateId.replace(/_/g, ' ')} ${localTalmud.dafId}`
    : trimmed.replace(/_/g, ' ');
  const embeddedSefariaRef = COMMENTARY_PREFIX_PATTERN.test(trimmed)
    ? trimmed.replace(/_/g, ' ')
    : localTalmud
      ? `${localTalmud.tractateId.replace(/_/g, ' ')} ${localTalmud.dafId}`
      : trimmed.replace(/_/g, ' ');

  const sefariaUrl = buildSefariaUrl(
    COMMENTARY_PREFIX_PATTERN.test(trimmed)
      ? trimmed
      : localTalmud
        ? `${localTalmud.tractateId}.${localTalmud.dafId}`
        : trimmed
  );
  const canonicalKey = normalizeCanonicalSourceKey(trimmed, localTalmud);
  // Every valid allowlisted citation opens in the in-app embedded Sefaria view first;
  // external https://www.sefaria.org/... URLs are strictly a secondary fallback.
  const requiresExternalSefaria = false;

  return {
    ok: true,
    rawRef: trimmed,
    normalizedRef,
    embeddedSefariaRef,
    canonicalKey,
    kind,
    mode,
    sefariaUrl,
    ...(localTalmud ? { localTalmud } : {}),
    requiresExternalSefaria,
  };
}

export function validateNavigateSourceArgs(args: unknown): SourceValidationResult {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return { ok: false, reason: 'Invalid navigate_to_source arguments.' };
  }
  const obj = args as Record<string, unknown>;
  const ref = obj['ref'];
  const kind = obj['kind'];
  const mode = obj['mode'];
  if (!isNavigateSourceKind(kind)) {
    return { ok: false, reason: 'Unsupported navigation kind.' };
  }
  if (!isNavigateSourceMode(mode)) {
    return { ok: false, reason: 'Unsupported navigation mode.' };
  }
  return validateAndParseSourceRef(ref, kind, mode);
}

export function getActiveTalmudKey(tractateId?: string, dafId?: string): string | null {
  const cleanTractate = (tractateId ?? '').trim();
  const cleanDaf = (dafId ?? '').trim().toLowerCase();
  if (!cleanTractate || !cleanDaf) return null;
  const spec = TRACTATE_ALIAS_MAP.get(normalizeTractateLookupKey(cleanTractate));
  const canonId = spec ? spec.id : cleanTractate.replace(/[\s-]+/g, '_');
  return `talmud:${canonId.toLowerCase()}:${cleanDaf}`;
}

export function isSameActiveSource(
  target: ValidatedSourceTarget,
  activeTractateId?: string,
  activeDafId?: string
): boolean {
  if (!target.localTalmud) return false;
  const activeKey = getActiveTalmudKey(activeTractateId, activeDafId);
  return activeKey !== null && activeKey === target.canonicalKey;
}
