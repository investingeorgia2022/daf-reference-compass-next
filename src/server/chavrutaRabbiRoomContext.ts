/**
 * Helpers for group Chavruta live room AI Rabbi grounding, `lookup_daf_source`
 * resolution, deep Iyun prompt generation, and transient-error retry gating.
 */

const MAX_LOOKUP_RESPONSE_CHARS = 3200;

export const MAX_RABBI_AUTO_RETRIES = 2;
export const RABBI_AUTO_RETRY_DELAYS_MS = [800, 1800] as const;

const HEBREW_PREFIXES = /^[\u0591-\u05C7]*[והבלכמש]/;

export interface DafLookupResult {
  found: boolean;
  category: string;
  query?: string;
  folioLabel?: string;
  text?: string;
  matchedSection?: string;
  reason?: string;
}

function normalizeSearchToken(value: string): string {
  return value
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[״"׳'`.,:;!?()[\]{}–—-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function splitPassageSections(passageText: string): Array<{ header: string; body: string }> {
  const lines = passageText.split(/\r?\n/);
  const sections: Array<{ header: string; body: string }> = [];
  let currentHeader = 'Page';
  let currentLines: string[] = [];

  const isSectionHeader = (line: string): boolean => {
    const t = line.trim();
    if (!t || t.length > 90) return false;
    return (
      /^#{1,4}\s+/.test(t) ||
      /^(?:rashi|tosafot|mishnah|gemara|masoret|ein mishpat|torah or|gilyon|marginalia|active source|current passage|selected|focus|daf|folio|commentary|primary text|hebrew|aramaic)\b/i.test(
        t
      ) ||
      /^(?:רש["״]י|תוספות|משנה|גמרא|מסורת הש["״]ס|עין משפט|תורה אור|גליון הש["״]ס|רמב["״]ם|שולחן ערוך)/.test(
        t
      ) ||
      /:$/.test(t)
    );
  };

  for (const line of lines) {
    if (isSectionHeader(line)) {
      if (currentLines.length > 0) {
        const body = currentLines.join('\n').trim();
        if (body) sections.push({ header: currentHeader, body });
      }
      currentHeader = line.replace(/^#{1,4}\s+/, '').replace(/:$/, '').trim() || 'Section';
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    const body = currentLines.join('\n').trim();
    if (body) sections.push({ header: currentHeader, body });
  }

  return sections;
}

function categoryKeywords(category: string): string[] {
  const norm = category.trim().toLowerCase();
  if (norm === 'rashi') return ['rashi', 'רש"י', 'רש״י', 'רשי'];
  if (norm === 'tosafot') return ['tosafot', 'tosfos', 'תוספות', 'תוס'];
  if (norm === 'mishnah') return ['mishnah', 'mishna', 'משנה', 'מתני'];
  if (norm === 'gemara') return ['gemara', 'talmud', 'primary text', 'גמרא', 'תלמוד'];
  if (norm === 'masoret' || norm === 'masoret_hashas') {
    return ['masoret', 'מסורת הש"ס', 'מסורת הש״ס', 'מסורת'];
  }
  if (norm === 'ein_mishpat') return ['ein mishpat', 'עין משפט', 'נר מצוה'];
  if (norm === 'torah_or') return ['torah or', 'תורה אור'];
  if (norm === 'gilyon' || norm === 'gilyon_hashas') {
    return ['gilyon', 'גליון הש"ס', 'גליון הש״ס', 'גליון'];
  }
  if (norm === 'marginalia') {
    return ['marginalia', 'masoret', 'ein mishpat', 'torah or', 'gilyon', 'מסורת', 'עין משפט', 'תורה אור', 'גליון'];
  }
  return [];
}

function snippetAroundMatch(haystack: string, matchIndex: number): string {
  const start = Math.max(0, matchIndex - 220);
  const end = Math.min(haystack.length, matchIndex + MAX_LOOKUP_RESPONSE_CHARS - 220);
  return haystack.slice(start, end).trim();
}

/**
 * Resolves `lookup_daf_source` calls immediately on the room server using the
 * host-supplied active page text instead of letting the tool call time out.
 */
export function resolveRoomDafSourceLookup(params: {
  passageText: string | null | undefined;
  folioLabel: string | null | undefined;
  category?: string | null;
  query?: string | null;
}): DafLookupResult {
  const rawCategory = (params.category ?? 'all').trim() || 'all';
  const rawQuery = (params.query ?? '').trim();
  const folioLabel = (params.folioLabel ?? '').trim();
  const passage = (params.passageText ?? '').trim();

  if (!passage) {
    return {
      found: false,
      category: rawCategory,
      ...(rawQuery ? { query: rawQuery } : {}),
      ...(folioLabel ? { folioLabel } : {}),
      reason: 'no_active_page_text_loaded',
    };
  }

  const sections = splitPassageSections(passage);
  const catWords = categoryKeywords(rawCategory);
  const categoryMatches =
    catWords.length > 0
      ? sections.filter((sec) => {
          const hay = normalizeSearchToken(`${sec.header} ${sec.body.slice(0, 180)}`);
          return catWords.some((kw) => hay.includes(normalizeSearchToken(kw)));
        })
      : sections;

  const searchPool = categoryMatches.length > 0 ? categoryMatches : sections;

  if (rawQuery) {
    const normQuery = normalizeSearchToken(rawQuery);
    const queryWords = normQuery
      .split(' ')
      .filter((w) => w.length >= 2);
    const strippedWords = queryWords.map((w) => w.replace(HEBREW_PREFIXES, '')).filter((w) => w.length >= 2);

    // 1. Exact phrase match in matching sections
    for (const sec of searchPool) {
      const idx = sec.body.toLowerCase().indexOf(rawQuery.toLowerCase());
      if (idx >= 0) {
        return {
          found: true,
          category: rawCategory,
          query: rawQuery,
          ...(folioLabel ? { folioLabel } : {}),
          matchedSection: sec.header,
          text: snippetAroundMatch(sec.body, idx),
        };
      }
      const normBody = normalizeSearchToken(sec.body);
      if (normQuery && normBody.includes(normQuery)) {
        return {
          found: true,
          category: rawCategory,
          query: rawQuery,
          ...(folioLabel ? { folioLabel } : {}),
          matchedSection: sec.header,
          text: sec.body.slice(0, MAX_LOOKUP_RESPONSE_CHARS),
        };
      }
    }

    // 2. Scored word overlap (tolerant of Hebrew prefixes)
    let bestSec: { header: string; body: string } | null = null;
    let bestScore = 0;
    const allTerms = Array.from(new Set([...queryWords, ...strippedWords]));
    for (const sec of sections) {
      const normHay = normalizeSearchToken(`${sec.header} ${sec.body}`);
      let score = 0;
      for (const term of allTerms) {
        if (normHay.includes(term)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestSec = sec;
      }
    }
    if (bestSec && bestScore > 0) {
      return {
        found: true,
        category: rawCategory,
        query: rawQuery,
        ...(folioLabel ? { folioLabel } : {}),
        matchedSection: bestSec.header,
        text: bestSec.body.slice(0, MAX_LOOKUP_RESPONSE_CHARS),
      };
    }
  }

  // 3. Return category-matched sections (or full active page excerpt)
  const chosen = categoryMatches.length > 0 ? categoryMatches : sections;
  const combined = chosen
    .map((sec) => (sec.header && sec.header !== 'Page' ? `${sec.header}:\n${sec.body}` : sec.body))
    .join('\n\n')
    .trim();

  if (combined) {
    return {
      found: true,
      category: rawCategory,
      ...(rawQuery ? { query: rawQuery } : {}),
      ...(folioLabel ? { folioLabel } : {}),
      ...(chosen[0]?.header ? { matchedSection: chosen[0].header } : {}),
      text: combined.slice(0, MAX_LOOKUP_RESPONSE_CHARS),
    };
  }

  return {
    found: true,
    category: rawCategory,
    ...(rawQuery ? { query: rawQuery } : {}),
    ...(folioLabel ? { folioLabel } : {}),
    text: passage.slice(0, MAX_LOOKUP_RESPONSE_CHARS),
  };
}

/**
 * Extracts a live folio label from explicit `folioLabel` or `passageText`
 * headers so the Rabbi never defaults to a stale `Berakhot 2a` when a host
 * has another page open.
 */
export function resolveEffectiveFolioLabel(params: {
  syncedFolioLabel?: string | null;
  explicitFolioLabel?: string | null;
  passageText?: string | null;
}): string {
  const explicit = (params.explicitFolioLabel ?? '').trim();
  if (explicit) return explicit;

  const passage = (params.passageText ?? '').trim();
  if (passage) {
    const match = passage.match(
      /(?:^|\n)\s*(?:Active Source|Current Passage|Folio|Daf|Source|Page|מראה מקום|דף)\s*:\s*([^\n]{2,80})/i
    );
    const extracted = match?.[1]?.trim();
    if (extracted) return extracted;
  }

  return (params.syncedFolioLabel ?? '').trim() || 'Active Page';
}

/**
 * Builds the initial group-room system priming message for Rabbi Avraham.
 * Enforces always-deep Iyun analysis with verified sources and NO "concise" cap.
 */
export function buildGroupRabbiStartPrompt(params: {
  roomTitle: string;
  folioLabel: string;
  passageText?: string | null;
}): string {
  const cleanFolio = params.folioLabel.trim() || 'Active Page';
  const cleanPassage = (params.passageText ?? '').trim();
  const passageBlock = cleanPassage ? `\n\nActive open page text:\n${cleanPassage}` : '';

  return [
    `You are joining a LIVE GROUP Chavruta study room ("${params.roomTitle}") with learners studying ${cleanFolio} together.`,
    `CRITICAL PAGE ANCHOR: The group is CURRENTLY open on **${cleanFolio}**. Anchor your very first words, greeting, and analysis strictly to **${cleanFolio}** — do NOT default to Berakhot 2a unless the active page truly is Berakhot 2a.`,
    `DEPTH & SCHOLARSHIP MODE (ALWAYS DEEP IYUN):`,
    `- Only keep your very first welcome greeting brief (1–2 warm sentences).`,
    `- On EVERY substantive question, ALWAYS deliver a deep, thorough, well-structured **Shalshelet HaKabbalah** analysis — never rush or give overly short surface-level replies:`,
    `  1. **Primary Text & Pshat**: Quote the exact verified Hebrew/Aramaic text verbatim from the active page or \`lookup_daf_source\` / \`lookup_sefaria_source\`, and unpack its literal meaning step by step.`,
    `  2. **Geonim & Rishonim (Lomdus & Machloket)**: Explain the key dispute and conceptual reasoning across Rashi, Tosafot, Rambam, Ramban, Rashba, Rosh, Ran, Tur, etc., clearly distinguishing textual proof (*raya*) from logical reasoning (*svara*).`,
    `  3. **Acharonim & Halacha**: Trace Shulchan Aruch, Rema, Nosei Keilim (Shach, Taz, Magen Avraham, Mishnah Berurah, Kaf HaChaim), and Sephardi/Ashkenazi rulings where relevant — clearly distinguishing *Din*, *Minhag*, and *Segulah*.`,
    `- Never complain about internal tool delays or say "there is a system error, please wait" while verifying sources — calmly check inside and share the verified answer.`,
    `- Address each speaker by name when shown in brackets like [Name]:.`,
    passageBlock,
  ].join('\n');
}

/**
 * Classifies whether a live Rabbi bridge error is transient and eligible for
 * automatic reconnect inside the room server.
 */
export function isRetryableRabbiError(code: string | null | undefined, message: string): boolean {
  const normCode = (code ?? '').trim().toLowerCase();
  const normMsg = message.trim();

  if (
    normCode === 'missing_gemini_api_key' ||
    normCode === 'missing_api_key' ||
    normCode === 'invalid_user_api_key' ||
    normCode === 'forbidden'
  ) {
    return false;
  }

  if (
    /api.?key|unauth|401|403|404|invalid_argument|permission|quota|429|RESOURCE_EXHAUSTED|billing/i.test(
      normMsg
    )
  ) {
    return false;
  }

  return true;
}
