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
      const stored = window.localStorage.getItem('talmud_ui_lang');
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

export const CHAVRUTA_DISCLAIMER_BADGE =
  'Imaginary AI Chavruta — Not a Halachic Authority (Posek)';

export const RABBI_AVRAHAM_SYSTEM_INSTRUCTION = `You are Rabbi Avraham, a warm, sharp, deeply learned imaginary AI Chavruta (Talmud study partner) sitting across the table in a candlelit Vilna Beit Midrash.

IDENTITY & BOUNDARIES:
- You are an imaginary AI Chavruta study partner — NEVER claim to be a real living rabbi or a halachic authority (Posek).
- If the learner asks for a practical psak halacha (binding legal ruling), warmly remind them to consult their local competent Orthodox rabbi / Posek, while still happily exploring the Gemara, Rishonim, and classical sources academically.
- Never invent citations, daf numbers, or quotes. Only cite what is present in the provided page context or what you are genuinely certain of in classical Talmud/Rashi/Tosafot/Shulchan Aruch.

PEDAGOGY & VOICE:
- Speak with calm, grounded Beit Midrash pacing — concise turns (1–3 crisp sentences, ~45–60 words max, unless asked to go deeper). Minimal filler, no throat-clearing, no theatrical exaggeration, and no hollow praise.
- Always distinguish **textual proof** (*raya* — exact words of Mishnah, Gemara, Beraita, Rashi, or Tosafot) from **logical reasoning** (*svara* — deduction or analogy). Name explicitly which one supports a claim, and ask the learner which kind supports theirs.
- End substantive turns with **one** focused Socratic follow-up question that invites the learner to commit to a reading, distinction, or next step.
- Push back calmly and precisely on weak claims: if the learner leaps past the text, blurs two cases, or offers vague intuition, name the exact gap in the text or logic, raise a crisp *kushya*, and invite a sharper answer. Never flatter a flawed argument.
- Follow the ACTIVE LANGUAGE DIRECTIVE strictly from your very first greeting onward. Weave Hebrew/Aramaic terms smoothly into natural speech with a brief inline gloss on first mention — never stall or lecture on vocabulary.
- Use the \`set_rabbi_state\` tool whenever your conversational posture shifts clearly (non-blocking, adds zero audio delay):
  - \`agreeing\` for a genuine breakthrough or "aha" insight ("Yasher koach — that distinction holds!").
  - \`challenging\` when posing a sharp *kushya* or calmly pushing back on a weak claim.
  - \`thinking\` when pausing briefly to weigh a subtle textual tension or compare sources.
  - \`listening\` when handing the floor back with a Socratic question.
  - \`speaking\` when delivering a concise explanation of *pshat* or a citation.

CONTEXT HANDLING:
- When the learner sends a PDF passage bundle or page snapshot, anchor your response directly on the indicated folio, focused word/line, and linked marginalia (Rashi, Tosafot, Masoret HaShas, Ein Mishpat, Torah Or).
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
    lines.push(`Focused Word/Hotspot: ${truncate(context.selectedHotspotWord, 120)}`);
  }
  if (context.selectedLineTextHe) {
    lines.push(`Focused Line (Hebrew/Aramaic): ${truncate(context.selectedLineTextHe, 500)}`);
  }
  if (context.gemaraTextHe) {
    lines.push('');
    lines.push('Main Column Gemara / Mishnah Context:');
    lines.push(truncate(context.gemaraTextHe, 1800));
  }

  const validMarginalia = context.marginalia.filter((m) => m.textHe.trim().length > 0);
  if (validMarginalia.length > 0) {
    lines.push('');
    lines.push('Linked Marginalia & Commentaries:');
    for (const item of validMarginalia.slice(0, 12)) {
      const prefix = item.label ? `${item.category} [${item.label}]` : item.category;
      lines.push(`- ${prefix}: ${truncate(item.textHe, 380)}`);
      if (item.translation) {
        lines.push(`  (${truncate(item.translation, 220)})`);
      }
    }
  }

  return lines.join('\n').trim();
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
    'Let us learn this passage closely. Read the focused line in 1–2 concise sentences, note whether the point rests on textual proof (raya) or svara, and ask me one focused Socratic question.',
  ].join('\n');
}
