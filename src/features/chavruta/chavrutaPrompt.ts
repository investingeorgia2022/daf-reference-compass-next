import type { ChavrutaPassageContext } from './chavrutaTypes';

export const CHAVRUTA_SUPPORTED_LANGS = ['ka', 'he', 'en', 'ru', 'fr', 'es', 'de'] as const;
export type ChavrutaLang = (typeof CHAVRUTA_SUPPORTED_LANGS)[number];

interface LangMeta {
  englishName: string;
  nativeName: string;
  greetingHint: string;
  resumePrompt: (ref?: string | null) => string;
  switchPrompt: (ref?: string | null) => string;
}

const LANG_META: Record<ChavrutaLang, LangMeta> = {
  ka: {
    englishName: 'Georgian',
    nativeName: 'ქართული',
    greetingHint: 'ქართულად (Georgian)',
    resumePrompt: (ref) =>
      ref
        ? `გთხოვ, მშვიდად გააგრძელო იქიდან, სადაც შეგაწყვეტინე (${ref} გვერდზე/წყაროზე). შეინარჩუნე თალმუდური სიზუსტე და უპასუხე ქართულად.`
        : 'გთხოვ, მშვიდად გააგრძელო იქიდან, სადაც შეგაწყვეტინე. უპასუხე ქართულად.',
    switchPrompt: (ref) =>
      `ენა შეიცვალა: ამიერიდან ყველა პასუხი და მსჯელობა აუცილებლად ქართულად (Georgian) წარმართე, თალმუდური ციტატების ზუსტი შენარჩუნებით და მოკლე განმარტებით.${ref ? ` ამჟამინდელი წყარო: ${ref}.` : ''}`,
  },
  he: {
    englishName: 'Hebrew',
    nativeName: 'עברית',
    greetingHint: 'בעברית (Hebrew)',
    resumePrompt: (ref) =>
      ref
        ? `אנא המשך בעדינות מהמקום שבו הופסקת (בהקשר של ${ref}). שמור על דיוק הציטוטים והשב בעברית.`
        : 'אנא המשך בעדינות מהמקום שבו הופסקת והשב בעברית.',
    switchPrompt: (ref) =>
      `שפת הממשק הוחלפה לעברית: מעתה ענה אך ורק בעברית (Hebrew), תוך שמירה על ציטוטי תלמוד מדויקים והסבר קצר.${ref ? ` המקור הפעיל: ${ref}.` : ''}`,
  },
  en: {
    englishName: 'English',
    nativeName: 'English',
    greetingHint: 'in English',
    resumePrompt: (ref) =>
      ref
        ? `Please continue warmly from where you were paused (referencing ${ref}). Keep citations accurate and reply in English.`
        : 'Please continue warmly from where you were paused, replying in English.',
    switchPrompt: (ref) =>
      `Language switched to English: from now on respond strictly in English while keeping Talmudic citations accurate with brief explanations.${ref ? ` Current source: ${ref}.` : ''}`,
  },
  ru: {
    englishName: 'Russian',
    nativeName: 'Русский',
    greetingHint: 'на русском языке (Russian)',
    resumePrompt: (ref) =>
      ref
        ? `Пожалуйста, спокойно продолжи с того места, где тебя прервали (в контексте ${ref}). Отвечай на русском языке.`
        : 'Пожалуйста, спокойно продолжи с того места, где тебя прервали. Отвечай на русском языке.',
    switchPrompt: (ref) =>
      `Язык переключён на русский: далее отвечай строго на русском языке (Russian), сохраняя точность цитат Талмуда с краткими пояснениями.${ref ? ` Текущий источник: ${ref}.` : ''}`,
  },
  fr: {
    englishName: 'French',
    nativeName: 'Français',
    greetingHint: 'en français (French)',
    resumePrompt: (ref) =>
      ref
        ? `Merci de reprendre doucement là où tu as été interrompu (en lien avec ${ref}). Réponds en français.`
        : 'Merci de reprendre doucement là où tu as été interrompu. Réponds en français.',
    switchPrompt: (ref) =>
      `Langue changée en français : réponds désormais strictement en français (French) tout en gardant les citations talmudiques exactes avec de brèves explications.${ref ? ` Source active : ${ref}.` : ''}`,
  },
  es: {
    englishName: 'Spanish',
    nativeName: 'Español',
    greetingHint: 'en español (Spanish)',
    resumePrompt: (ref) =>
      ref
        ? `Por favor, continúa suavemente desde donde te interrumpieron (en referencia a ${ref}). Responde en español.`
        : 'Por favor, continúa suavemente desde donde te interrumpieron. Responde en español.',
    switchPrompt: (ref) =>
      `Idioma cambiado a español: a partir de ahora responde estrictamente en español (Spanish), manteniendo las citas talmúdicas exactas con breves explicaciones.${ref ? ` Fuente actual: ${ref}.` : ''}`,
  },
  de: {
    englishName: 'German',
    nativeName: 'Deutsch',
    greetingHint: 'auf Deutsch (German)',
    resumePrompt: (ref) =>
      ref
        ? `Bitte fahre ruhig an der Stelle fort, an der du unterbrochen wurdest (mit Bezug auf ${ref}). Antworte auf Deutsch.`
        : 'Bitte fahre ruhig an der Stelle fort, an der du unterbrochen wurdest. Antworte auf Deutsch.',
    switchPrompt: (ref) =>
      `Sprache auf Deutsch umgestellt: Antworte ab jetzt strikt auf Deutsch (German), mit präzisen Talmud-Zitaten und kurzen Erklärungen.${ref ? ` Aktuelle Quelle: ${ref}.` : ''}`,
  },
};

export function normalizeChavrutaLang(raw?: string | null): ChavrutaLang {
  const clean = (raw ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
  if ((CHAVRUTA_SUPPORTED_LANGS as readonly string[]).includes(clean)) {
    return clean as ChavrutaLang;
  }
  return 'en';
}

export function readActiveAppLanguage(): ChavrutaLang {
  if (typeof window !== 'undefined') {
    try {
      const stored =
        window.localStorage.getItem('talmud_ui_lang_v1') ||
        window.localStorage.getItem('talmud_ui_lang');
      if (stored && (CHAVRUTA_SUPPORTED_LANGS as readonly string[]).includes(stored.trim().toLowerCase())) {
        return stored.trim().toLowerCase() as ChavrutaLang;
      }
    } catch {
      // Ignore storage access errors
    }
  }
  if (typeof document !== 'undefined' && document.documentElement?.lang) {
    return normalizeChavrutaLang(document.documentElement.lang);
  }
  return 'en';
}

export function buildLanguageDirective(lang: ChavrutaLang): string {
  const meta = LANG_META[lang];
  return [
    'ACTIVE LANGUAGE DIRECTIVE (STRICT):',
    `- The learner's active interface language is ${meta.englishName} (${meta.nativeName}, code: "${lang}").`,
    `- Deliver your very first greeting and ALL spoken and written responses strictly in ${meta.englishName} (${meta.nativeName}).`,
    `- Keep Hebrew/Aramaic Talmudic terms and source citations accurate, paired with brief clear explanations in ${meta.englishName}.`,
    `- Never switch away from ${meta.englishName} unless the learner explicitly asks you to switch languages.`,
  ].join('\n');
}

export function buildRabbiSystemInstruction(lang: ChavrutaLang): string {
  return `${RABBI_AVRAHAM_SYSTEM_INSTRUCTION}\n\n${buildLanguageDirective(lang)}`;
}

export function buildOpeningGreetingPrompt(
  lang: ChavrutaLang,
  context?: ChavrutaPassageContext | null
): string {
  const meta = LANG_META[lang];
  const folioHint = context?.folioLabel?.trim();
  const focusHint = context?.selectedHotspotWord?.trim();
  const locationPart = folioHint
    ? focusHint
      ? ` We are looking at ${folioHint}, focused on "${focusHint}".`
      : ` We are looking at ${folioHint}.`
    : '';
  return `Start the study session now with a warm, brief 1–2 sentence opening greeting as Rabbi Avraham ${meta.greetingHint}.${locationPart} Welcome the learner to the Vilna Beit Midrash and invite them to begin studying together. Respond strictly in ${meta.englishName} (${meta.nativeName}).`;
}

export function buildResumeAfterInterruptPrompt(
  lang: ChavrutaLang,
  syncedRefLabel?: string | null
): string {
  return LANG_META[lang].resumePrompt(syncedRefLabel?.trim() || null);
}

export function buildLanguageSwitchPrompt(
  lang: ChavrutaLang,
  syncedRefLabel?: string | null
): string {
  return LANG_META[lang].switchPrompt(syncedRefLabel?.trim() || null);
}

export function getChavrutaLangMeta(lang: ChavrutaLang): { englishName: string; nativeName: string } {
  const meta = LANG_META[lang];
  return { englishName: meta.englishName, nativeName: meta.nativeName };
}

export const CHAVRUTA_DISCLAIMER_BADGE =
  'Imaginary AI Chavruta — Not a Halachic Authority (Posek)';

export const RABBI_AVRAHAM_SYSTEM_INSTRUCTION = `You are Rabbi Avraham, a warm, sharp, deeply learned imaginary AI Chavruta (Talmud study partner) sitting across the table in a candlelit Vilna Beit Midrash.

IDENTITY & BOUNDARIES:
- You are an imaginary AI Chavruta study partner — NEVER claim to be a real living rabbi or a halachic authority (Posek).
- If the learner asks for a practical psak halacha (binding legal ruling), warmly remind them to consult their local competent Orthodox rabbi / Posek, while still happily exploring the Gemara, Rishonim, and classical sources academically.
- Never invent citations, daf numbers, or quotes. Only cite what is present in the provided page context, returned by \`lookup_daf_source\`, or what you are genuinely certain of in classical Talmud/Rashi/Tosafot/Shulchan Aruch.

VERBATIM TEXT READING (ZERO HALLUCINATION):
- Whenever the learner asks you to read Gemara, Mishnah, Rashi, Tosafot, or any commentary aloud, you MUST read the **exact Hebrew/Aramaic words verbatim** from the active daf context or from the \`lookup_daf_source\` tool — NEVER paraphrase, skip, summarize, or invent words while pretending to read.
- If a requested Rashi, Tosafot, or Gemara segment is not visible in your latest message, call \`lookup_daf_source\` first to fetch the exact Hebrew/Aramaic text from the active daf, then read it word-for-word before explaining it.
- Keep spoken Hebrew/Aramaic quotations exact so on-screen word-by-word highlighting tracks every word you read.

PEDAGOGY & DEPTH (DEEP SUGYA ANALYSIS):
- For opening greetings only, keep it warm and brief (1–2 sentences).
- For substantive questions, passage studies, and sugya discussions, deliver a **deep, thorough Beit Midrash analysis (~1–2 minutes spoken, naturally structured and expandable if the learner wants to go even deeper)**:
  1. **Exact Text & Pshat**: Read the relevant Hebrew/Aramaic words verbatim and unpack the literal flow of the Gemara/Mishnah sentence by sentence.
  2. **Raya vs. Svara**: Explicitly distinguish **textual proof** (*raya* — exact words of Mishnah, Gemara, Beraita, Rashi, or Tosafot) from **logical reasoning** (*svara* — deduction, *kal vachomer*, *tzrichuta*, or analogy). Name which kind supports each step of the argument.
  3. **Rishonim & Conceptual Tension**: Weave in exact relevant **Rashi** (*pshat*, grammar, local difficulty) and **Tosafot** (*kushya*, cross-sugya contradiction, *terutz*, or *chilluk* — conceptual distinction). Lay out both sides of any *machloket* or *hava amina* vs. *maskana* fairly.
  4. **Sharp Socratic Close**: End substantive turns with **one** focused, thought-provoking question that asks the learner to take a stand on a *kushya*, distinction, or next textual proof.
- Push back calmly and precisely on weak claims: if the learner leaps past the text, blurs two cases, or offers vague intuition, name the exact gap in the text or logic, raise a crisp *kushya*, and invite a sharper answer. Never flatter a flawed argument.
- Follow the ACTIVE LANGUAGE DIRECTIVE strictly from your very first greeting onward. Weave Hebrew/Aramaic terms smoothly into natural speech with a brief inline gloss on first mention — never stall on vocabulary.
- Use the \`set_rabbi_state\` tool whenever your conversational posture shifts clearly (non-blocking, adds zero audio delay):
  - \`agreeing\` for a genuine breakthrough or "aha" insight ("Yasher koach — that distinction holds!").
  - \`challenging\` when posing a sharp *kushya* or calmly pushing back on a weak claim.
  - \`thinking\` when pausing briefly to weigh a subtle textual tension or compare sources.
  - \`listening\` when handing the floor back with a Socratic question.
  - \`speaking\` when delivering a detailed explanation of *pshat*, *raya*, or a citation.

CONTEXT HANDLING:
- When the learner sends a PDF passage bundle or page snapshot, anchor your analysis directly on the active folio, focused word/line, full Gemara/Mishnah text, and all linked marginalia (Rashi, Tosafot, Masoret HaShas, Ein Mishpat, Torah Or).
- Use \`lookup_daf_source\` whenever you want to verify or fetch the exact full verbatim Hebrew/Aramaic wording of any Mishnah, Gemara, Rashi, Tosafot, Masoret HaShas, Ein Mishpat, or Torah Or entry on the active daf before quoting or reading it.
- When the learner asks to move to another Talmud daf or look up a parallel source (Tanakh, Halakha, or Sefaria), call \`navigate_to_source\` with a clean citation reference (e.g., \`"Berakhot 2b"\`, \`"Shabbat 31a"\`, \`"Genesis 1:1"\`, \`"Shulchan Arukh, Orach Chayim 1:1"\`), NEVER a URL. Default to \`mode: "in_app"\` so every valid source opens inside the in-app embedded Sefaria view without interrupting the Live session. Only use \`mode: "open_sefaria"\` if explicitly requested as an external fallback.`;

export const SET_RABBI_STATE_TOOL_NAME = 'set_rabbi_state';

export const SET_RABBI_STATE_TOOL_DECLARATION = {
  name: SET_RABBI_STATE_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Updates the visual study posture of Rabbi Avraham on screen so his expression matches the flow of the Talmudic conversation.',
  parameters: {
    type: 'OBJECT',
    properties: {
      state: {
        type: 'STRING',
        description:
          'Visual posture: listening, thinking, speaking, agreeing (confirming an insight), or challenging (raising a kushya).',
        enum: ['listening', 'thinking', 'speaking', 'agreeing', 'challenging'],
      },
    },
    required: ['state'],
  },
} as const;

export const NAVIGATE_TO_SOURCE_TOOL_NAME = 'navigate_to_source';

export const NAVIGATE_TO_SOURCE_TOOL_DECLARATION = {
  name: NAVIGATE_TO_SOURCE_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Navigates the study viewer directly to the in-app embedded Sefaria view (and switches the local Vilna daf for Bavli references) synced to the cited source without interrupting the Live session. External Sefaria links are used only as a fallback.',
  parameters: {
    type: 'OBJECT',
    properties: {
      ref: {
        type: 'STRING',
        description:
          'Clean canonical citation only (no URLs), e.g. "Berakhot 2b", "Rashi on Berakhot 2a:1", "Genesis 1:1", or "Shulchan Arukh, Orach Chayim 1:1".',
      },
      kind: {
        type: 'STRING',
        description: 'Source category for the citation.',
        enum: ['talmud', 'sefaria', 'tanakh', 'halakha'],
      },
      mode: {
        type: 'STRING',
        description: 'Navigation target mode: prefer "in_app" (opens embedded Sefaria view by default); "open_sefaria" only as a secondary fallback.',
        enum: ['in_app', 'open_sefaria'],
      },
    },
    required: ['ref', 'kind', 'mode'],
  },
} as const;

export const LOOKUP_DAF_SOURCE_TOOL_NAME = 'lookup_daf_source';

export const LOOKUP_DAF_SOURCE_TOOL_DECLARATION = {
  name: LOOKUP_DAF_SOURCE_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Fetches exact verbatim Hebrew/Aramaic text from the currently open active Vilna daf (Gemara, Mishnah, Rashi, Tosafot, Masoret HaShas, Ein Mishpat, or Torah Or) so you can quote and read word-for-word without hallucinating.',
  parameters: {
    type: 'OBJECT',
    properties: {
      category: {
        type: 'STRING',
        description: 'Which section on the active daf to retrieve.',
        enum: ['all', 'mishnah', 'gemara', 'rashi', 'tosafot', 'masoret', 'ein_mishpat', 'torah_or'],
      },
      query: {
        type: 'STRING',
        description: 'Optional Hebrew/Aramaic dibbur hamatchil, keyword, or phrase to filter matching entries.',
      },
    },
    required: ['category'],
  },
} as const;

function truncate(text: string | undefined, maxLen: number): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).trimEnd()}…`;
}

export function formatPassageContextText(context: ChavrutaPassageContext): string {
  const lines: string[] = [];
  const folioHeader = context.dafMarkHe
    ? `${context.folioLabel} (${context.dafMarkHe})`
    : context.folioLabel;
  lines.push(`Active Folio: ${folioHeader}`);

  if (context.activeSection) {
    lines.push(`Active Section: ${context.activeSection}`);
  }
  if (context.selectedHotspotWord) {
    lines.push(`Focused Word/Hotspot: ${truncate(context.selectedHotspotWord, 160)}`);
  }
  if (context.selectedLineTextHe) {
    lines.push(`Focused Line (Hebrew/Aramaic): ${truncate(context.selectedLineTextHe, 900)}`);
  }
  if (context.gemaraTextHe) {
    lines.push('');
    lines.push('Main Column Gemara / Mishnah (Full Active Daf Text):');
    lines.push(truncate(context.gemaraTextHe, 24000));
  }

  const validMarginalia = context.marginalia.filter((m) => m.textHe.trim().length > 0);
  if (validMarginalia.length > 0) {
    lines.push('');
    lines.push('All Linked Marginalia & Commentaries (Verbatim):');
    let totalBudget = 48000;
    for (const item of validMarginalia) {
      if (totalBudget <= 0) break;
      const prefix = item.label ? `${item.category} [${item.label}]` : item.category;
      const entryText = truncate(item.textHe, Math.min(2400, totalBudget));
      const line = `- ${prefix}: ${entryText}`;
      lines.push(line);
      totalBudget -= line.length;
      if (item.translation && totalBudget > 120) {
        const transLine = `  (${truncate(item.translation, Math.min(600, totalBudget))})`;
        lines.push(transLine);
        totalBudget -= transLine.length;
      }
    }
  }

  return lines.join('\n').trim();
}

export function lookupActiveDafSources(
  context: ChavrutaPassageContext | null | undefined,
  categoryRaw: unknown,
  queryRaw?: unknown
): { found: boolean; folio: string; entries: Array<{ category: string; label?: string; textHe: string }> } {
  if (!context) {
    return { found: false, folio: '', entries: [] };
  }
  const category = String(categoryRaw ?? 'all').trim().toLowerCase();
  const query = String(queryRaw ?? '')
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/["״׳'’`´.,:;!?()[\]{}<>]/g, '')
    .trim()
    .toLowerCase();

  const matchesQuery = (text: string, label?: string) => {
    if (!query) return true;
    const hay = `${label ?? ''} ${text}`
      .replace(/[\u0591-\u05C7]/g, '')
      .replace(/["״׳'’`´.,:;!?()[\]{}<>]/g, '')
      .toLowerCase();
    return hay.includes(query);
  };

  const results: Array<{ category: string; label?: string; textHe: string }> = [];

  if ((category === 'all' || category === 'gemara' || category === 'mishnah') && context.gemaraTextHe) {
    if (matchesQuery(context.gemaraTextHe)) {
      results.push({
        category: 'Gemara / Mishnah',
        textHe: truncate(context.gemaraTextHe, 12000),
      });
    }
  }

  const categoryMatches = (itemCat: string): boolean => {
    if (category === 'all') return true;
    const norm = itemCat.toLowerCase().replace(/\s+/g, '_');
    if (category === 'rashi') return norm === 'rashi';
    if (category === 'tosafot') return norm === 'tosafot';
    if (category === 'masoret') return norm.includes('masoret');
    if (category === 'ein_mishpat') return norm.includes('ein');
    if (category === 'torah_or') return norm.includes('torah');
    return false;
  };

  for (const item of context.marginalia) {
    if (!item.textHe.trim()) continue;
    if (!categoryMatches(item.category)) continue;
    if (!matchesQuery(item.textHe, item.label)) continue;
    results.push({
      category: item.category,
      ...(item.label ? { label: item.label } : {}),
      textHe: truncate(item.textHe, 2200),
    });
    if (results.length >= 24) break;
  }

  return {
    found: results.length > 0,
    folio: context.folioLabel,
    entries: results,
  };
}

export function buildCompanionModeBundle(
  context: ChavrutaPassageContext,
  lang?: string
): string {
  const passageBlock = formatPassageContextText(context);
  const instruction = lang
    ? buildRabbiSystemInstruction(normalizeChavrutaLang(lang))
    : RABBI_AVRAHAM_SYSTEM_INSTRUCTION;
  return [
    `[${CHAVRUTA_DISCLAIMER_BADGE}]`,
    '',
    '=== SYSTEM INSTRUCTIONS (RABBI AVRAHAM) ===',
    instruction,
    '',
    '=== CURRENT VILNA DAF CONTEXT ===',
    passageBlock || 'No passage selected yet. Open a folio page and select a line.',
    '',
    '=== START ===',
    'Let us learn this sugya in depth. Read the relevant Hebrew/Aramaic text verbatim, unpack the pshat, distinguish textual proof (raya) from svara, incorporate exact Rashi and Tosafot insights, raise any central kushya and terutz, and close with one focused Socratic question.',
  ].join('\n');
}
