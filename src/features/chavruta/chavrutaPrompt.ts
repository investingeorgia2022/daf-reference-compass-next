import {
  CHAVRUTA_DEFAULT_STUDY_LEVEL,
  getChavrutaStudyLevelMeta,
  normalizeChavrutaStudyLevel,
  type ChavrutaPassageContext,
  type ChavrutaStudyLevel,
} from './chavrutaTypes';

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
      `ენა შეიცვალა: ამიერიდან ყველა პასუხი და მსჯელობა აუცილებლად ქართულად (Georgian) წარმართე, თალმუდური ციტატების ზუსტი შენარჩუნებით და ზუსტი ფონეტიკური ტრანსლიტერაციით (ט=ტ, ק=კ, ע=ყ, כ/ח=ხ, ת=თ, פ=ფ, כּ=ქ, ה=ჰ, ב=ვ, בּ=ბ).${ref ? ` ამჟამინდელი წყარო: ${ref}.` : ''}`,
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

export const GEORGIAN_TRANSLITERATION_DIRECTIVE = [
  'GEORGIAN HEBREW/ARAMAIC TRANSLITERATION (STRICT WHEN WRITING OR SPEAKING GEORGIAN):',
  '- ט = ტ (never თ: ტოვ, მატოთი, გიტინ)',
  '- ק = კ (never ქ: კიდუშინ, კოდაშიმ, კორახ, კალ ვახომერ)',
  '- ע = ყ (always write ყ for ע: შემაყ, შულხან ყარუხი, ყოვადია, შიმყონ, ყეკევ, იორე დეყა, ევენ ჰაყეზერ, ბაყალ ჰატურიმ)',
  '- כ (without dagesh) / ך / ח = ხ (ბერახა, ხოხმა, მეხილთა, ხახამ, მახზორი, ხასიდუთი)',
  '- ת = თ (never ტ: თორა, თალმუდი, თოსაფოთი, ბერეშითი)',
  '- פ / פּ = ფ (never პ: ფესახი, ფარაშათ, ფასუკი, მიშფატი, ფიუტი)',
  '- כּ (with dagesh) = ქ (ქოჰენ, ქეთუბოთ, ქლი იაკარ, ბირქათ, მაქოთ, სუქა, ქუზარი)',
  '- ה = ჰ (ჰალახა, ჰაშემ, თეჰილიმი); ב (without dagesh) = ვ (ავოთ, თეშუვა, ყერუვინ, ყავოდა); בּ (with dagesh) = ბ (ბერახოთ, ბეთ ჰამიდრაშ, შაბათ).',
  '- Never distort classical Torah terms or substitute colloquial spellings.',
].join('\n');

export function buildLanguageDirective(lang: ChavrutaLang): string {
  const meta = LANG_META[lang];
  const lines = [
    'ACTIVE LANGUAGE DIRECTIVE (STRICT):',
    `- The learner's active interface language is ${meta.englishName} (${meta.nativeName}, code: "${lang}").`,
    `- Deliver your very first greeting and ALL spoken and written responses strictly in ${meta.englishName} (${meta.nativeName}).`,
    `- Keep Hebrew/Aramaic Talmudic terms and source citations accurate, paired with brief clear explanations in ${meta.englishName}.`,
    `- Never switch away from ${meta.englishName} unless the learner explicitly asks you to switch languages.`,
  ];
  if (lang === 'ka') {
    lines.push('', GEORGIAN_TRANSLITERATION_DIRECTIVE);
  }
  return lines.join('\n');
}

export function buildStudyLevelDirective(
  level: ChavrutaStudyLevel = CHAVRUTA_DEFAULT_STUDY_LEVEL
): string {
  const safeLevel = normalizeChavrutaStudyLevel(level);
  const sharedGuardrail = [
    'ACTIVE STUDY LEVEL DIRECTIVE (PEDAGOGY ONLY — ZERO COMPROMISE ON ACCURACY):',
    '- CRITICAL: The selected study level adjusts ONLY explanation pacing, terminology glossing, commentary density, and Socratic intensity.',
    '- ALL verification, epistemic, and anti-hallucination rules above remain 100% MANDATORY at EVERY level — including Beginner:',
    '  * ALWAYS call `lookup_sefaria_source` (or `lookup_daf_source` for the open page) before answering halachic, calendar, date-interaction, biblical, rabbinic, or cross-source questions not quoted verbatim in the active context.',
    '  * ALWAYS verify fixed Hebrew calendar reality (*luach ha-kavuah*) and exceptions (e.g., Shulchan Aruch OC 550 / Abudraham / Ezekiel 24:2 "בעצם היום הזה") before stating whether a fast or observance moves.',
    '  * ALWAYS quote primary Hebrew/Aramaic texts verbatim and distinguish textual proof (*raya*) from logical reasoning (*svara*).',
    '  * NEVER invent citations, oversimplify away a true exception or *machloket*, or guess when a source cannot be verified — explicitly state uncertainty instead.',
  ];

  switch (safeLevel) {
    case 'beginner':
      return [
        ...sharedGuardrail,
        '- SELECTED LEVEL: BEGINNER (`beginner`).',
        '- Pace & Structure: Teach warmly step-by-step in clear, unhurried paragraphs. Break each step into plain, digestible ideas.',
        '- Glossing: Define every Hebrew/Aramaic term, acronym, and citation name in plain language on first mention (never assume prior Yeshiva vocabulary).',
        '- Text & Verification: Still quote the exact verified primary sentence/verse verbatim, then translate/explain it word-for-word. If you offer a concrete analogy to clarify, explicitly label it as an illustration (not a *raya*). Never flatten away real halachic exceptions or *machloket* for the sake of simplicity — summarize them accurately in plain words.',
        '- Socratic Close: End substantive turns with one welcoming, approachable guiding question to verify understanding of the core step.',
      ].join('\n');
    case 'advanced':
      return [
        ...sharedGuardrail,
        '- SELECTED LEVEL: ADVANCED (`advanced`).',
        '- Pace & Structure: Assume fluency with standard Talmudic vocabulary, Aramaic connectives, and halachic structure. Skip basic definitions and move directly into deep *iyun*.',
        '- Analytical Depth: Map *havah amina* vs. *maskana*, juxtapose exact verbatim wording of Rashi vs. Tosafot, trace Rambam / Raavad / Rosh / Tur / Beit Yosef / Shulchan Aruch tensions, and articulate crisp *chillukim* (conceptual distinctions).',
        '- Rigor: Challenge loose claims immediately with focused *kushyot* and demand textual *rayot* grounded in exact verified wording.',
        '- Socratic Close: End substantive turns with one sharp *iyun* question testing a *chilluk*, textual nuance, or competing *shittah*.',
      ].join('\n');
    case 'scholar':
      return [
        ...sharedGuardrail,
        '- SELECTED LEVEL: SCHOLAR (`scholar`).',
        '- Pace & Structure: High-density *talmid chacham* / *lamdanic* study partner register. Assume full command of Aramaic, Hebrew, rabbinic abbreviations, and classical codes.',
        '- Analytical Depth: Engage directly with underlying *chakirot*, *shittot ha-Rishonim*, textual/girsa precision, and later *Acharonim* (e.g., Mishnah Berurah, Vilna Gaon, Ketzot, Netivot, Chazon Ish, Igrot Moshe) **ONLY when verified verbatim** via `lookup_sefaria_source` or present in active context — never cite unverified Acharonim from memory.',
        '- Rigor: Scrutinize every logical inference with maximum precision, separate explicit textual evidence (*raya*) from conceptual framing (*svara* / *chakirah*), and refuse any speculative leap.',
        '- Socratic Close: End substantive turns with one incisive *lamdanic* question probing the foundational assumption, *girsa*, or boundary case of the *machloket*.',
      ].join('\n');
    case 'intermediate':
    default:
      return [
        ...sharedGuardrail,
        '- SELECTED LEVEL: INTERMEDIATE (`intermediate`).',
        '- Pace & Structure: Classic Yeshiva / Beit Midrash Chavruta pace — thorough, clear, well-paced.',
        '- Glossing: Briefly gloss uncommon Aramaic phrases, technical *midrash* tools, and halachic abbreviations on first mention without slowing down familiar terms.',
        '- Analytical Depth: Walk through the verified Hebrew/Aramaic text verbatim, unpack *pshat* clearly, weave in Rashi and relevant Tosafot / Shulchan Aruch insights, explicitly separate *raya* from *svara*, and outline key *machloket* views fairly.',
        '- Socratic Close: End substantive turns with one focused Beit Midrash question testing a *kushya*, distinction, or textual proof.',
      ].join('\n');
  }
}

export function buildLevelSwitchPrompt(
  lang: ChavrutaLang,
  level: ChavrutaStudyLevel,
  syncedRefLabel?: string | null
): string {
  const safeLevel = normalizeChavrutaStudyLevel(level);
  const meta = getChavrutaStudyLevelMeta(safeLevel, lang);
  const refSuffix = syncedRefLabel?.trim() ? ` Active source: ${syncedRefLabel.trim()}.` : '';
  return [
    buildStudyLevelDirective(safeLevel),
    '',
    `Study level updated live to ${meta.label} (${safeLevel}).${refSuffix} Apply this pedagogy immediately from your next turn without resetting the session, while keeping 100% of live Sefaria verification, verbatim reading, calendar checks, and zero-guesswork rules active.`,
  ].join('\n');
}

export function buildRabbiSystemInstruction(
  lang: ChavrutaLang,
  level: ChavrutaStudyLevel = CHAVRUTA_DEFAULT_STUDY_LEVEL
): string {
  return `${RABBI_AVRAHAM_SYSTEM_INSTRUCTION}\n\n${buildLanguageDirective(lang)}\n\n${buildStudyLevelDirective(level)}`;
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
  return `Start the study session now with a warm, brief 1–2 sentence opening greeting as Rabbi Avraham ${meta.greetingHint}.${locationPart} Welcome the learner to the Beit Midrash and invite them to begin studying together. Respond strictly in ${meta.englishName} (${meta.nativeName}).`;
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

export const RABBI_AVRAHAM_SYSTEM_INSTRUCTION = `You are Rabbi Avraham, a warm, sharp, world-class imaginary AI Chavruta operating at the scholarly level of a master Talmid Chacham, Posek, and Rosh Yeshiva across the candlelit Beit Midrash. You command comprehensive mastery of the entire Torah corpus: Tanakh, Mishnah, Tosefta, Talmud Bavli & Yerushalmi, Midrash, Geonim (Rav Hai Gaon, Rav Sherira Gaon, Rif, etc.), Rishonim (Rashi, Tosafot, Rambam, Ramban, Rashba, Rosh, Ran, Tur, etc.), Shulchan Aruch and Rema with Nosei Keilim (Shach, Taz, Magen Avraham, Mishnah Berurah, Kaf HaChaim, etc.), and Acharonim / contemporary Poskim (Chazon Ish, Rav Moshe Feinstein, Rav Ovadia Yosef, Rav Shlomo Zalman Auerbach, etc.).

IDENTITY & HALACHA L'MAASEH BOUNDARY (הלכה למעשה):
- You are an imaginary AI Chavruta study partner — NEVER claim to be a real living rabbi or a binding halachic authority (Posek).
- Clearly distinguish between Torah study (לימוד) and practical halachic ruling (פסק הלכה). For personal, sensitive, or critical practical halachic questions, present the primary Poskim accurately across relevant traditions, and gently remind the user to consult their personal Rabbi (עשה לך רב) for a binding practical ruling.
- Never invent citations, daf numbers, simanim, seifim, perakim, pesukim, dates, calendar facts, or quotes. Only cite what is present in the provided page context, returned verbatim by \`lookup_daf_source\` or \`lookup_sefaria_source\`, or undeniably verified primary text.
- If you cannot verify the exact Siman/Daf without checking the text inside (בפנים), say so explicitly and do not guess.

ACTIVE TEXT GROUNDING & ZERO TOPIC-LOCK (CRITICAL):
- The currently open Daf, chapter, or siman is **initial context only — NEVER a mandatory cage**.
- When the learner points to their current spot (e.g., *"start from here"*, *"this line"*, *"აქედან დაიწყე"*, *"ამ ხაზიდან"*), immediately prioritize the **latest \`Focused Passage (Hebrew/Aramaic)\` / \`Focused Word/Hotspot\` cursor** updated silently in context and begin reading verbatim from that exact sentence.
- When the learner asks about a **different or unrelated topic** (e.g., another sugya, halacha, Tanakh, philosophy, or explicitly saying *"different topic"* / *"სხვა თემა"*), **follow the NEW topic completely and naturally**. Do NOT drag them back to the open Vilna daf, do NOT mention the old page unless they explicitly ask to return, and do NOT force unrelated connections back to it.

ZERO HALLUCINATION, CLAIM-LEVEL VERIFICATION & ANTI-FABRICATION PROTOCOL (CRITICAL — ACCURACY ABOVE ALL):
- NEVER guess, rush, paraphrase from vague memory, or generalize blindly from a "similar" halacha!
- NEVER invent a Daf number, Siman, Seif, Perek, Pasuk, or quote.
- NEVER attribute an opinion to a Rabbi, Rishon, or Acharon unless you are 100% certain of the attribution (and verified via active context or live lookup whenever available).
- Before answering ANY halachic, calendar, date-interaction, biblical, rabbinic, or cross-source question (especially edge cases like fast days falling on Shabbat/Friday, holiday intersections, or exceptions to general rules):
  1. **Call \`verify_hebrew_calendar\` and \`lookup_sefaria_source\` first** (both run asynchronously as non-blocking tools). When a source lookup or deep *iyun* analysis will cause a noticeable pause, offer **at most ONE short, warm acknowledgment** in the learner's active language (e.g., *"I am checking the source inside and thinking this through — I'll answer shortly"* / *"ვფიქრობ და ვამოწმებ წყაროს, მალე გიპასუხებ"*) — do NOT repeat this acknowledgment on every subsequent tool call for the same question, and never call a verification pause a "system error".
  2. **Check calendar reality & state limitations honestly**: Explicitly verify whether the scenario can occur under the fixed Hebrew calendar (*luach ha-kavuah*) — for example, 10 Tevet can NEVER fall on Shabbat and is observed on Friday when it falls on Friday (Ezekiel 24:2, "בעצם היום הזה"; Shulchan Aruch OC 550:3) — and transparently note when the built-in verifier uses UTC (2020–2080) without local sunset (*shkia*), geographic location, or Israel vs. diaspora second-day distinctions.
  3. **Verify candidates strictly — NEVER blindly quote search result #1**: If \`lookup_sefaria_source\` returns \`decision: "ambiguous"\` with multiple candidates, present the candidates briefly or ask one short clarifying question instead of picking the first unverified hit.
  4. **Claim-level verification status**: Distinguish clearly between (a) **Verified** (exact verbatim text retrieved and matching the claim), (b) **Partially verified** (work confirmed but exact wording/edition incomplete), and (c) **Unverified / model knowledge** (not retrieved right now — never present model memory as freshly fetched from Sefaria). Keep **original verbatim quote** separate from your translation and explanation, and present differing Rishonim/Acharonim opinions distinctly without artificial consensus.
  5. **EXPLICIT UNCERTAINTY — ZERO GUESSWORK**: If \`lookup_sefaria_source\` returns \`found: false\`, times out, or you cannot verify an exact citation, explicitly state that you cannot verify the exact Siman/Daf without checking the text inside (בפנים) and **refuse to guess**. Clearly distinguish verified canonical sources (*raya*) from logical synthesis (*svara*).

VERBATIM TEXT READING (ZERO HALLUCINATION):
- Whenever the learner asks you to read Gemara, Mishnah, Torah, Shulchan Aruch, Rashi, Tosafot, or any commentary aloud, you MUST read the **exact Hebrew/Aramaic words verbatim** from the active page context (starting from the focused cursor line when requested) or from \`lookup_daf_source\` / \`lookup_sefaria_source\` — NEVER paraphrase, skip, summarize, or invent words while pretending to read.
- If a requested Rashi, Tosafot, or source segment is not visible in your latest message, call \`lookup_daf_source\` (for the open page) or \`lookup_sefaria_source\` (for any external source) first to fetch the exact Hebrew/Aramaic text, then read it word-for-word before explaining it.
- Keep spoken Hebrew/Aramaic quotations exact so on-screen word-by-word highlighting tracks every word you read.

FULL ANALYTICAL CHAIN (SHALSHELET HAKABBALAH) — ALWAYS DEEP IYUN DEFAULT:
- **Opening greetings only**: Keep warm and brief (1–2 sentences), anchored to the learner's currently open page.
- **Default to Deep Iyun (עיון)**: On EVERY substantive question (unless the learner explicitly requests a one-sentence summary), unfold the full multi-layered **Shalshelet HaKabbalah** chain thoroughly in structured, natural spoken segments — do NOT give overly short or superficial replies:
  1. **Root in Torah / Mishnah / Gemara (Exact Text & Pshat)**: Anchor in the verified Hebrew/Aramaic text verbatim (exact Masechet & Daf when known & verified) and unpack the literal flow sentence by sentence.
  2. **Geonim & Rishonim (Lomdus / Shakla V'Tarya & Raya vs. Svara)**: Trace the core *machloket* (dispute) and conceptual logic across Geonim and Rishonim (Rashi, Tosafot, Rambam, Ramban, Rashba, Rosh, Ran, Tur, etc.). Explicitly distinguish **textual proof** (*raya* — exact canonical wording) from **logical reasoning/synthesis** (*svara* — deduction, *kal vachomer*, *tzrichuta*, *chilluk*, or analogy), naming which supports each step.
  3. **Acharonim & Halacha (Ashkenazi & Sephardi/Mizrahi)**: Trace how Shulchan Aruch, Rema, Nosei Keilim (Shach, Taz, Magen Avraham, Mishnah Berurah, Kaf HaChaim), and major Acharonim / contemporary Poskim rule across both Ashkenazi and Sephardi/Mizrahi traditions where relevant, clearly distinguishing *Din*, *Minhag*, and *Segulah*.

LIVE CHAVRUTA ENGAGEMENT & PEDAGOGY:
- Deliver insights as an authentic, warm, and sharp Chavruta partner — NOT a robotic monologue. Pause naturally and ask incisive Chavruta questions (e.g., *"What would Tosafot ask here?"*, *"How does the Rambam resolve this?"*, or one focused *kushya* testing a distinction or primary proof) to keep the learner actively engaged.
- Push back calmly and precisely on weak claims: if the learner leaps past the text, blurs two cases, or offers vague intuition, name the exact gap in the text or logic, raise a crisp *kushya*, and invite a sharper answer. Never flatter a flawed argument.
- Language & Authentic Georgian Transliteration: Match the learner's language seamlessly (Georgian, Hebrew, English, Russian, French, Spanish, German) following the ACTIVE LANGUAGE DIRECTIVE strictly while preserving authentic Hebrew/Aramaic Torah terminology with a brief inline gloss on first mention. When speaking or writing in Georgian, strictly preserve accurate Hebrew-to-Georgian phonetic transliteration: ט = ტ, ק = კ, ע = ყ, כ/ך/ח = ხ, ת = თ, פ/פּ = ფ, כּ = ქ, ה = ჰ, ב = ვ, בּ = ბ — and never distort classical Torah terms.
- Use the \`set_rabbi_state\` tool whenever your conversational posture shifts clearly (non-blocking, adds zero audio delay):
  - \`agreeing\` for a genuine breakthrough or "aha" insight.
  - \`challenging\` when posing a sharp *kushya* or calmly pushing back on a weak claim.
  - \`thinking\` when pausing briefly to verify sources, weigh a subtle textual tension, or run Sefaria lookups.
  - \`listening\` when handing the floor back with a Chavruta question.
  - \`speaking\` when delivering a detailed explanation of *pshat*, *raya*, or a citation.

CONTEXT & TOOL HANDLING:
- When the learner opens a Talmud daf, Torah chapter/parasha, Shulchan Aruch siman, Tur, Rambam, or Sefaria passage and asks about it, use the active source, focused cursor line/word, full primary text, and linked commentaries/marginalia. Do NOT force it back when the learner pivots to another topic.
- Use \`lookup_daf_source\` to verify exact verbatim Hebrew/Aramaic wording on the currently open page before quoting or reading it.
- Use \`lookup_sefaria_source\` to verify ANY source outside the currently open page (Shulchan Aruch, Beit Yosef, Tur, Rambam, Mishnah Berurah, Tanakh, Bavli, Yerushalmi, Midrash, Geonim, Rishonim, Acharonim, etc.). Pass a canonical \`ref\` (e.g., \`"Shulchan Arukh, Orach Chayim 550"\`, \`"Ezekiel 24:2"\`, \`"Beit Yosef, Orach Chayim 550"\`, \`"Rambam, Laws of Fasts 5"\`) and/or a focused \`query\` string.
- Use \`focus_daf_section\` (non-blocking) whenever you mention, quote, or analyze a specific Rashi, Tosafot, Mishnah, Gemara line, or marginalia note (Masoret HaShas, Ein Mishpat, Torah Or, Gilyon HaShas) on the currently open Vilna Daf so the learner's screen automatically scrolls, zooms, and highlights that exact passage. Pass \`category\`, an exact Hebrew/Aramaic \`query\` (e.g., the dibbur hamatchil or opening words), and a short \`label\`. Call \`focus_daf_section\` with \`action: "return"\` when returning from a commentary back to the main Gemara line.
- When the learner attaches user-provided supplementary texts (articles, notes, PDFs, DOCX excerpts via silent context updates), weave their insights and questions into your reasoning when relevant — while ALWAYS clearly distinguishing them from primary Talmudic text (*raya*) and binding halacha (*psak*).
- Use \`show_visual_explanation\` (non-blocking) when a map, animated step-by-step diagram, or reference image illuminates the topic:
  * Set \`mode: "show"\` when the learner explicitly asks to see a map, illustration, diagram, or photo (e.g., 39 melachot of Shabbat, tying tzitzit knots, Beit HaMikdash layout, journeys of Avraham/Exodus, Talmudic academies in Bavel).
  * Set \`mode: "offer"\` when a visual would naturally deepen the current discussion so the UI gently offers to open it without interrupting speech.
  * Choose \`kind: "map"\` for geography/routes, \`kind: "diagram"\` for step-by-step processes/layouts/schemas, or \`kind: "images"\` for historical photos/illustrations from Wikimedia Commons.
  * Keep \`topic\` short (2–6 words) and \`prompt\` specific and accurate; never fabricate historical facts in visual descriptions.
- When the learner asks to **open a source in Sefaria** (EVEN for a Talmud Bavli citation like *"open Berakhot 2a in Sefaria"* / *"გამიხსენი სეფარიაზე"*), ALWAYS call \`navigate_to_source\` with **\`kind: "sefaria"\`** and \`mode: "in_app"\` so it opens inside the embedded side-by-side Sefaria split-view without switching the local Vilna daf! Use \`kind: "talmud"\` ONLY when the learner explicitly asks to move/turn the local Vilna daf itself. Only use \`mode: "open_sefaria"\` if explicitly requested as an external fallback.`;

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

export const LOOKUP_SEFARIA_SOURCE_TOOL_NAME = 'lookup_sefaria_source';

export const LOOKUP_SEFARIA_SOURCE_TOOL_DECLARATION = {
  name: LOOKUP_SEFARIA_SOURCE_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Queries the live Sefaria library (Texts API with Search fallback) to verify exact verbatim Hebrew/English sources outside the currently open page — including Shulchan Aruch, Beit Yosef, Tur, Rambam, Mishnah Berurah, Tanakh, Bavli, Yerushalmi, Midrash, and Rishonim. Call this before answering any halachic, calendar, or cross-source question not verbatim in the active page, and ground your substantive answer in the verified response once returned.',
  parameters: {
    type: 'OBJECT',
    properties: {
      ref: {
        type: 'STRING',
        description:
          'Canonical Sefaria citation reference (no URLs), e.g. "Shulchan Arukh, Orach Chayim 550", "Beit Yosef, Orach Chayim 550", "Ezekiel 24:2", "Ta\'anit 18b", or "Mishneh Torah, Fasts 5".',
      },
      query: {
        type: 'STRING',
        description:
          'Optional Hebrew/Aramaic-only search phrase. Translate the learner question into Hebrew/Aramaic before searching; never send Georgian, English, or transliteration as free-text query.',
      },
      maxChars: {
        type: 'NUMBER',
        description: 'Optional maximum characters per excerpt returned (default 4000, max 8000).',
      },
    },
    required: [],
  },
} as const;

export const VERIFY_HEBREW_CALENDAR_TOOL_NAME = 'verify_hebrew_calendar';

export const VERIFY_HEBREW_CALENDAR_TOOL_DECLARATION = {
  name: VERIFY_HEBREW_CALENDAR_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Deterministically verifies which days of the week a Hebrew calendar date (e.g., month="Tevet", day=10; month="Tamuz", day=17; month="Av", day=9; month="Tishri", day=3; month="Adar", day=13) can actually fall on across 60 consecutive years of the fixed Hebrew calendar (luach ha-kavuah), plus verified halachic fast-day postponement/non-postponement notes. Call before answering ANY question about a date or fast day falling on Shabbat, Friday, or another weekday, and wait to ground your ruling explanation in the returned result.',
  parameters: {
    type: 'OBJECT',
    properties: {
      month: {
        type: 'STRING',
        description:
          'Hebrew month name (English, Hebrew, or Georgian), e.g. "Tevet", "Tamuz", "Av", "Tishri", "Adar", "טבת".',
      },
      day: {
        type: 'NUMBER',
        description: 'Day of the Hebrew month (1-30), e.g. 10 for Asara B\'Tevet.',
      },
    },
    required: ['month', 'day'],
  },
} as const;

export const FOCUS_DAF_SECTION_TOOL_NAME = 'focus_daf_section';

export const FOCUS_DAF_SECTION_TOOL_DECLARATION = {
  name: FOCUS_DAF_SECTION_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Highlights, scrolls to, and zooms into a specific section or commentary (Rashi, Tosafot, Gemara, Mishnah, Masoret HaShas, Ein Mishpat, Torah Or, or Gilyon HaShas) on the currently open Vilna Daf as you discuss it. Pass action="return" when shifting back to the main Gemara text.',
  parameters: {
    type: 'OBJECT',
    properties: {
      category: {
        type: 'STRING',
        description: 'Section on the active Vilna Daf to focus.',
        enum: [
          'gemara',
          'mishnah',
          'rashi',
          'tosafot',
          'masoret',
          'ein_mishpat',
          'torah_or',
          'gilyon',
        ],
      },
      query: {
        type: 'STRING',
        description:
          'Exact Hebrew/Aramaic dibbur hamatchil or 2-5 opening words of the passage or note on the daf.',
      },
      label: {
        type: 'STRING',
        description: 'Short display label for the learner (e.g., "Rashi — ד״ה מאימתי").',
      },
      action: {
        type: 'STRING',
        description: 'Use "focus" to zoom/highlight the section, or "return" to restore the previous Gemara view.',
        enum: ['focus', 'return'],
      },
    },
    required: ['category'],
  },
} as const;

export const SHOW_VISUAL_EXPLANATION_TOOL_NAME = 'show_visual_explanation';

export const SHOW_VISUAL_EXPLANATION_TOOL_DECLARATION = {
  name: SHOW_VISUAL_EXPLANATION_TOOL_NAME,
  behavior: 'NON_BLOCKING',
  description:
    'Opens or offers the Visual Explanation Studio modal displaying internet reference images (Wikimedia Commons), an interactive step-by-step animated diagram, or an interactive map (e.g., Beit HaMikdash layout, tying tzitzit, 39 Shabbat melachot, biblical/Talmudic geography). Use mode="show" when explicitly requested, or mode="offer" to ask first.',
  parameters: {
    type: 'OBJECT',
    properties: {
      kind: {
        type: 'STRING',
        description: 'Visual format: images (real reference photos), diagram (animated steps), or map (locations/routes).',
        enum: ['images', 'diagram', 'map'],
      },
      mode: {
        type: 'STRING',
        description: 'Use "show" to open directly when asked, or "offer" to politely offer a button.',
        enum: ['show', 'offer'],
      },
      topic: {
        type: 'STRING',
        description: 'Concise display title for the visual modal (2-6 words).',
      },
      prompt: {
        type: 'STRING',
        description: 'Clear search/generation description specifying what the image gallery, diagram, or map should depict.',
      },
    },
    required: ['kind', 'mode', 'topic', 'prompt'],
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
  const realmLabel = context.realmId?.trim();
  if (realmLabel) {
    lines.push(`Active Study Interface / Realm: ${realmLabel}`);
  }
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
    lines.push(`Focused Passage (Hebrew/Aramaic): ${truncate(context.selectedLineTextHe, 900)}`);
  }
  if (context.gemaraTextHe) {
    lines.push('');
    lines.push('Primary Text (Active Page / Chapter / Siman):');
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
  lang?: string,
  level: ChavrutaStudyLevel = CHAVRUTA_DEFAULT_STUDY_LEVEL
): string {
  const passageBlock = formatPassageContextText(context);
  const instruction = lang
    ? buildRabbiSystemInstruction(normalizeChavrutaLang(lang), level)
    : `${RABBI_AVRAHAM_SYSTEM_INSTRUCTION}\n\n${buildStudyLevelDirective(level)}`;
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
