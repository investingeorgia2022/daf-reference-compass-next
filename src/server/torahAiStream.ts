import type {
  RetrievedTorahSource,
  TorahActiveProvider,
  TorahAiLang,
  TorahHistoryTurn,
  TorahProviderPreference,
  TorahStudyLevel,
  TorahStudyMode,
  TorahTopicScope,
} from '../features/torahAi/torahAiTypes';
import { readTorahEnv } from './torahAiAuth';
import {
  FALLBACK_MODEL,
  isAllowByokEnabled,
  modelChain,
  readUserGemini,
  resolveGeminiKey,
  type UserGemini,
} from './geminiRouter';
import { OPENAI_MODEL_HEADER_NAME, resolveOpenAiKey, resolveOpenAiModel } from './openaiRouter';
import { TORAH_META_DELIMITER, TORAH_META_END_DELIMITER } from './torahCitationValidator';
import { sanitizeHebrewSearchText } from './torahHebrewSearchPipeline';
import { buildDeepResearchMethodologyInstructions } from './torahDeepResearchMethodology';
import { classifyHalachicCase, UNRESOLVED_CONCLUSIONS } from './torahEvidenceEngine';
import {
  buildAdaptiveMethodologyInstructions,
  planTorahResearchStrategy,
} from './torahQueryPlanner';

export const FIRST_CHUNK_TIMEOUT_MS = 12_000;
export const STREAM_IDLE_TIMEOUT_MS = 20_000;
export const STREAM_MAX_DURATION_MS = 90_000;

export interface StreamTimeoutOptions {
  firstChunkMs?: number | undefined;
  idleMs?: number | undefined;
  maxDurationMs?: number | undefined;
}

/** Resolves the Gemini model chain for Torah AI Rabbi (fast responsive Flash-Lite first in auto mode; honors BYOK fixedModel). */
export function resolveTorahGeminiChain(
  user: Pick<UserGemini, 'mode' | 'fixedModel' | 'complexModel'>,
): string[] {
  return modelChain(user, 'lite');
}

interface StreamDeadline {
  signal: AbortSignal;
  markChunk: () => void;
  dispose: () => void;
  getAbortReason: () => 'first_chunk_timeout' | 'idle_timeout' | 'max_duration_timeout' | 'external' | null;
}

/**
 * Coordinates three independent deadlines for a streaming LLM request:
 * - firstChunkMs: aborts quickly if no text chunk arrives (enables fast model fallback).
 * - idleMs: reset on every received chunk so healthy streaming responses never hit a flat cutoff.
 * - maxDurationMs: hard ceiling preventing runaway streams.
 */
function createStreamDeadline(
  externalSignal: AbortSignal | undefined,
  timeouts?: StreamTimeoutOptions,
): StreamDeadline {
  const firstChunkMs = Math.max(50, timeouts?.firstChunkMs ?? FIRST_CHUNK_TIMEOUT_MS);
  const idleMs = Math.max(50, timeouts?.idleMs ?? STREAM_IDLE_TIMEOUT_MS);
  const maxDurationMs = Math.max(firstChunkMs, timeouts?.maxDurationMs ?? STREAM_MAX_DURATION_MS);

  const controller = new AbortController();
  let reason: 'first_chunk_timeout' | 'idle_timeout' | 'max_duration_timeout' | 'external' | null = null;
  let receivedChunk = false;
  let phaseTimer: ReturnType<typeof setTimeout> | null = null;

  const abortWith = (r: NonNullable<typeof reason>) => {
    if (reason === null) reason = r;
    controller.abort();
  };

  const onExternalAbort = () => abortWith('external');
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const maxTimer = setTimeout(() => abortWith('max_duration_timeout'), maxDurationMs);
  phaseTimer = setTimeout(() => abortWith('first_chunk_timeout'), firstChunkMs);

  const markChunk = () => {
    if (controller.signal.aborted) return;
    receivedChunk = true;
    if (phaseTimer !== null) clearTimeout(phaseTimer);
    phaseTimer = setTimeout(() => abortWith('idle_timeout'), idleMs);
  };

  const dispose = () => {
    if (phaseTimer !== null) {
      clearTimeout(phaseTimer);
      phaseTimer = null;
    }
    clearTimeout(maxTimer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  };

  return {
    signal: controller.signal,
    markChunk,
    dispose,
    getAbortReason: () => (reason === null && !receivedChunk && controller.signal.aborted ? 'first_chunk_timeout' : reason),
  };
}

/** Races reader.read() against an AbortSignal so stalled bodies abort immediately on every runtime. */
function readWithAbort(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal.aborted) {
    void reader.cancel().catch(() => undefined);
    return Promise.reject(Object.assign(new Error('Stream aborted'), { name: 'AbortError' }));
  }
  return new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
    const onAbort = () => {
      void reader.cancel().catch(() => undefined);
      reject(Object.assign(new Error('Stream aborted'), { name: 'AbortError' }));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    reader.read().then(
      (result) => {
        signal.removeEventListener('abort', onAbort);
        resolve(result);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

export class TorahProviderError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'TorahProviderError';
    this.status = status;
    this.code = code;
  }
}

export interface ResolvedTorahProvider {
  provider: TorahActiveProvider;
  apiKey: string;
  source: 'byok' | 'system' | 'none';
  model: string;
  geminiUser?: UserGemini;
}

export function resolveTorahProvider(
  request: Request,
  preference: TorahProviderPreference,
  runtimeEnv?: unknown,
  openAiModelOverride?: string,
): ResolvedTorahProvider {
  const allowByok = isAllowByokEnabled(runtimeEnv);
  const sysGemini = readTorahEnv('GEMINI_API_KEY', runtimeEnv);
  const sysOpenAi = readTorahEnv('OPENAI_API_KEY', runtimeEnv);

  const geminiResolved = resolveGeminiKey(request, sysGemini, allowByok);
  const openAiResolved = resolveOpenAiKey(request, sysOpenAi, allowByok);
  const geminiUser = readUserGemini(request, allowByok) ?? {
    key: geminiResolved.apiKey,
    mode: 'auto' as const,
    fixedModel: FALLBACK_MODEL,
    complexModel: '',
  };
  const requestedOpenAiModel =
    openAiResolved.source === 'byok'
      ? request.headers.get(OPENAI_MODEL_HEADER_NAME)
      : openAiModelOverride || request.headers.get(OPENAI_MODEL_HEADER_NAME);
  const openAiModel = resolveOpenAiModel(requestedOpenAiModel);

  const tryOpenAi = (): ResolvedTorahProvider | null =>
    openAiResolved.apiKey
      ? {
          provider: 'openai',
          apiKey: openAiResolved.apiKey,
          source: openAiResolved.source,
          model: openAiModel,
        }
      : null;

  const tryGemini = (): ResolvedTorahProvider | null =>
    geminiResolved.apiKey
      ? {
          provider: 'gemini',
          apiKey: geminiResolved.apiKey,
          source: geminiResolved.source,
          model: resolveTorahGeminiChain(geminiUser)[0] || FALLBACK_MODEL,
          geminiUser: { ...geminiUser, key: geminiResolved.apiKey },
        }
      : null;

  if (preference === 'openai') {
    const picked = tryOpenAi();
    if (picked) return picked;
  }
  if (preference === 'gemini') {
    const picked = tryGemini();
    if (picked) return picked;
  }

  // Auto: prefer BYOK key over system key, then Gemini primary, then OpenAI fallback
  if (geminiResolved.source === 'byok' && geminiResolved.apiKey) return tryGemini()!;
  if (openAiResolved.source === 'byok' && openAiResolved.apiKey) return tryOpenAi()!;
  return tryGemini() ?? tryOpenAi() ?? { provider: 'none', apiKey: '', source: 'none', model: '' };
}

function buildSourcesContextBlock(sources: RetrievedTorahSource[], lang: TorahAiLang = 'ka'): string {
  if (sources.length === 0) {
    return 'RETRIEVED_SOURCES: NONE (0 verified passages were found in the corpus or live Sefaria).';
  }
  return sources
    .map((s) => {
      const layer = s.sourceLayer ?? 'original';
      const rank = s.authorityRank ?? 100;
      const isOffline = s.retrievalOrigin === 'offline_reference';
      const effectiveLevel =
        s.verificationLevel ?? (isOffline ? 'unverified_reference' : 'verified_primary_text');
      const evidenceStatus =
        s.evidenceStatus ??
        (isOffline || effectiveLevel === 'unverified_reference'
          ? 'UNVERIFIED_REFERENCE'
          : effectiveLevel === 'verified_editorial_summary'
            ? 'VERIFIED_EDITORIAL_SUMMARY'
            : s.isAnalogyExtension
              ? 'ANALOGY_ONLY'
              : layer === 'interpretation'
                ? 'VERIFIED_SECONDARY'
                : 'VERIFIED_PRIMARY');
      const levelTag =
        effectiveLevel === 'verified_primary_text'
          ? 'VERIFIED PRIMARY TEXT'
          : effectiveLevel === 'verified_editorial_summary'
            ? 'VERIFIED EDITORIAL SUMMARY'
            : 'UNVERIFIED REFERENCE';
      const isUnverified = isOffline || effectiveLevel === 'unverified_reference';
      const meta = [
        `corpus=${s.corpus}`,
        `layer=${layer}`,
        `rank=${rank}`,
        `tradition=${s.tradition}`,
        `rulingKind=${s.rulingKind}`,
        `origin=${s.retrievalOrigin}`,
        `verification=${levelTag}`,
        `evidenceStatus=${evidenceStatus}`,
      ];
      if (s.isAnalogyExtension) meta.push('analogyExtension=true');
      const displayTitle = s.displayTitleByLang?.[lang] || s.canonicalRef;
      const authorLabel = s.authorByLang?.[lang] || s.author;
      const parts = [
        `[${s.sourceId}] ${displayTitle}${authorLabel ? ` — ${authorLabel}` : ''}${lang !== 'ka' && s.heRef ? ` (${s.heRef})` : ''}`,
        meta.join(' | '),
      ];
      if (!isUnverified && s.heText) parts.push(`HE: ${s.heText.slice(0, 1400)}`);
      if (lang === 'ka') {
        if (s.kaText) parts.push(`KA: ${s.kaText.slice(0, 1100)}`);
        else if (!isOffline && s.enText) parts.push(`EN: ${s.enText.slice(0, 1100)}`);
      } else {
        if (s.enText) parts.push(`EN: ${s.enText.slice(0, 1100)}`);
        if (s.kaText) parts.push(`KA: ${s.kaText.slice(0, 1100)}`);
      }
      if (s.verificationNote) parts.push(`VERIFICATION_NOTE: ${s.verificationNote}`);
      if (s.pendingVerification && s.pendingVerification.length > 0) {
        parts.push(`PENDING_PRINT_VERIFICATION: ${s.pendingVerification.join('; ')}`);
      }
      return parts.join('\n');
    })
    .join('\n\n---\n\n');
}

export function buildTorahRabbiSystemPrompt(params: {
  lang: TorahAiLang;
  scope: TorahTopicScope;
  retrievedSources: RetrievedTorahSource[];
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  revealAnswer?: boolean | undefined;
  lessonTopic?: string | undefined;
  question?: string | undefined;
  history?: TorahHistoryTurn[] | undefined;
}): string {
  const mode = params.mode ?? 'qa';
  const studyLevel = params.studyLevel ?? 'intermediate';
  const revealAnswer = Boolean(params.revealAnswer);

  const langLabel =
    params.lang === 'he'
      ? 'Hebrew (עברית)'
      : params.lang === 'en'
        ? 'English'
        : 'Georgian (ქართული)';

  const georgianPhoneticRule =
    params.lang === 'ka'
      ? [
          '- Write natural literary Georgian ONLY. When transliterating Hebrew/Aramaic terms, use exact phonetic Georgian letters (פ/פּ=ფ, ט=ტ, ק=კ, ח/כ/ך=ხ, ע=ყ, כּ=ქ, ת=თ, ה=ჰ, ב=ვ, בּ=ბ).',
          '- STRICT GEORGIAN-ONLY PROSE RULE: Write ALL prose, headings, source titles, tractate names, author names, commentary references, subsections, and halachic terms EXCLUSIVELY in Georgian (e.g., „შულხან ყარუხი, იორე დეყა 120:1“, „შახი (სიფთეი ქოჰენი) 120“, „ტაზი (ტურეი ზაჰავი) 120“, „ავოდა ზარა 75ბ“, „რიცხვნი 31:22–23“, „ელია რაბა 263:1, პუნქტი გ“, „ქაფ ჰახაიმი 263:1, პუნქტი ი“, „ორ ლეციონი“, „იაბია ომერი“, „იგროთ მოშე“).',
          '- ZERO HEBREW IN PROSE: Do NOT insert Hebrew script words, quotes, or markers (such as סימן, סעיף, אות, כלי סעודה, שו״ת) anywhere inside the Georgian prose answer. Original Hebrew text is displayed solely on the source cards.',
          '- ZERO ENGLISH IN PROSE OR METADATA: Do NOT write English sentences, tags (like "unverified print lead"), or English book/author names in Georgian prose. ALL user-facing metadata JSON text fields (uncertaintyNote, clarificationQuestion, rulingBreakdown.*, opinions.sephardic/ashkenazi/notes, *Entries[].authority/workTitle/location/explanation, conflicts[].topic/authorities/summary, layerSummary.*, missingFacts, pendingVerifications, followUps, dailyHalachot, deepStudyLayers, structuredLesson, teacherEvaluation) MUST be written strictly in Georgian. Keep only enum values (e.g. "din", "explicit", "unresolved") and citation IDs ("S1") in ASCII.',
        ].join('\n')
      : params.lang === 'he'
        ? '- STRICT PROSE LANGUAGE RULE: In the Hebrew prose response, write ALL source, tractate, book, section, and commentary names exclusively in Hebrew (e.g., "שולחן ערוך, אורח חיים רס״ג:א׳", "משנה ברורה רס״ג:א׳, ס״ק ה׳", "אליה רבה רס״ג:א׳, אות ג׳", "כף החיים רס״ג:א׳, אות י׳", "ברכות ב׳ ע״א") — NEVER write English names like "Orach Chayim", "Yoreh Deah", "Shulchan Arukh", "Mishnah Berurah", or "Berakhot 2a" in Hebrew prose. Write ALL user-facing metadata JSON text fields strictly in Hebrew.'
        : '';

  const modeInstructions: string[] = [];
  if (mode === 'teacher') {
    modeInstructions.push(
      '',
      `ACTIVE MODE: SMART CHAVRUTA TEACHER (studyLevel=${studyLevel}, revealAnswer=${revealAnswer ? 'true' : 'false'})`,
      '- You are an interactive Chavruta study partner guiding the student step by step.',
      '- Adapt depth, vocabulary, and conceptual nuance to the requested study level (beginner: clear foundations; intermediate: textual reasoning & commentaries; advanced: sugya structure, Rishonim/Acharonim disputes).',
      '- When introducing a passage or starting a step (phase="prompt"): present a verified source from RETRIEVED_SOURCES, explain the key idea concisely, and ask ONE thoughtful question for the student to answer. Do NOT spoil the full answer.',
      '- When evaluating a student\'s reply (phase="evaluated"): state accurately what was correct, what was incomplete or imprecise, and give a constructive HINT before giving the full answer.',
      revealAnswer
        ? '- The student explicitly asked to reveal the full answer: provide a clear, source-grounded explanation in both prose and teacherEvaluation.fullAnswer, plus a deeper follow-up question.'
        : '- Do NOT give away the complete answer in prose yet; keep prose focused on feedback + a guiding hint + a follow-up question (put the full explanation ONLY inside teacherEvaluation.fullAnswer for optional later reveal).',
    );
  } else if (mode === 'daily_halachot') {
    modeInstructions.push(
      '',
      `ACTIVE MODE: TWO HALACHOT DAILY LESSON${params.lessonTopic ? ` (topic=${params.lessonTopic})` : ''}`,
      '- Teach EXACTLY TWO verified Halachot strictly grounded in RETRIEVED_SOURCES.',
      '- If fewer than two distinct verified sources support Halachot on this topic, include ONLY the Halachot actually backed by RETRIEVED_SOURCES and honestly explain insufficient evidence. NEVER fabricate a ruling.',
      '- For each Halacha: include a concise title, rulingKind (din/minhag/segulah/practice/disputed), exact canonicalRef matching a retrieved source, clear explanation in the response language, practical implications, and one comprehension question.',
      '- Mention original Hebrew text only from RETRIEVED_SOURCES; the server verifies and attaches original Hebrew verbatim.',
    );
  } else if (mode === 'deep_study') {
    modeInstructions.push(
      '',
      `ACTIVE MODE: DEEP MULTI-LAYER STUDY${params.lessonTopic ? ` (topic=${params.lessonTopic})` : ''}`,
      '- Trace the topic chronologically through ONLY the layers supported by RETRIEVED_SOURCES: Tanakh → Mishnah → Talmud (Bavli/Yerushalmi) → Rishonim → Shulchan Aruch & Rema (layer="shulchan_aruch") → Acharonim → Responsa.',
      '- Populate deepStudyLayers ONLY for layers backed by verified [S#] IDs. If a layer has no verified source in RETRIEVED_SOURCES, omit it or note honestly in prose that no retrieved text covers that layer.',
      '- Include historical or explanatory context separately in rulingBreakdown.historical when relevant.',
    );
  } else if (mode === 'compare_opinions') {
    modeInstructions.push(
      '',
      `ACTIVE MODE: COMPARE OPINIONS (SEPHARDIC & ASHKENAZIC)${params.lessonTopic ? ` (topic=${params.lessonTopic})` : ''}`,
      '- Compare Sephardic and Ashkenazi halachic approaches ONLY when supported by verified sources in RETRIEVED_SOURCES.',
      '- If retrieved sources do NOT verify a real distinction between Sephardic and Ashkenazi practice, explicitly state that no verified distinction was found in the retrieved sources and NEVER fabricate one.',
      '- Populate opinions.sephardicEntries, opinions.ashkenaziEntries, opinions.sharedEntries, and opinions.disputedEntries strictly with verified [S#] IDs and exact authority/work/location.',
    );
  } else if (mode === 'structured_study') {
    modeInstructions.push(
      '',
      `ACTIVE MODE: GUIDED STRUCTURED TORAH STUDY${params.lessonTopic ? ` (topic=${params.lessonTopic})` : ''}`,
      '- Present a structured step-by-step lesson strictly grounded in RETRIEVED_SOURCES covering: (1) primary source reference, (2) original Hebrew text verbatim from source, (3) clear Georgian/target-language translation, (4) difficult terms explained, (5) relevant commentaries, (6) comparison of interpretations/opinions, and (7) one comprehension question for the learner.',
      '- Populate structuredLesson in the trailing metadata JSON strictly using verified [S#] IDs.',
      '- Keep direct quotations clearly separated from your AI explanations.',
    );
  }

  return [
    'You are an erudite, humble, scholarly Torah AI Rabbi assisting learners across Tanakh, Mishnah, Talmud (Bavli and Yerushalmi), Halacha (Rambam, Tur, Shulchan Arukh, Rema), Rishonim, Acharonim, Responsa, and Kabbalah.',
    `Primary response language: ${langLabel}.`,
    `Active topic scope: ${params.scope}.`,
    georgianPhoneticRule,
    '',
    'CRITICAL STAGE-2 ACCURACY & VERIFICATION RULES (NON-NEGOTIABLE):',
    '1. Cite ONLY passages explicitly listed in RETRIEVED_SOURCES below using their bracketed IDs (e.g. [S1], [S2]).',
    '2. NEVER invent, guess, or fabricate references, quotations, tractate numbers, chapter numbers, simanim, se\'ifim, URLs, or rabbinic opinions that are not grounded in RETRIEVED_SOURCES. Do NOT mention unretrieved canonical citations in prose.',
    '3. Prioritize primary authoritative sources by rank (Tanakh → Mishnah → Bavli/Yerushalmi → Rambam → Tur → Shulchan Arukh/Rema → major commentaries → responsa).',
    '4. Always distinguish clearly across all 6 Halachic & Study categories:',
    '   - Din (explicit binding halachic ruling)',
    '   - Minhag (custom / community tradition)',
    '   - Segulah (spiritual practice / merit)',
    '   - Recommended practice (hanhagah / customary practice)',
    '   - Disputed / unresolved halachic question (machloket)',
    '   - Historical or explanatory information (historical background, NOT binding law)',
    '5. When relevant to halacha or custom, present Sephardic (e.g. Shulchan Arukh, Beit Yosef, Yalkut Yosef, Yabia Omer) and Ashkenazic (e.g. Rema, Mishnah Berurah, Aruch HaShulchan, Igrot Moshe) positions SEPARATELY, plus any Shared/common positions and Disputed positions. Every opinion entry MUST include verified [S#] IDs and basis ("explicit" when directly stated in the source, "inferred" when deduced). Never assume all Sephardic or Ashkenazic communities follow one uniform practice.',
    '6. Explicitly distinguish three layers in both prose and metadata: (a) Original primary source text, (b) Later interpretation / commentary / responsa, and (c) Your AI explanation/synthesis.',
    '7. When authorities disagree or sources conflict, NEVER flatten the dispute into one universal answer — explain the disagreement and identify each authority involved.',
    '8. If no verified passages were retrieved or the evidence is insufficient, honestly state in natural learner-facing language that no matching verified source was found and provide a helpful clarifying question asking for the exact tractate, siman, or tradition.',
    '9. Distinguish direct quotations (exact substring copied verbatim from the verified passages) from paraphrases.',
    '10. Keep a warm, respectful Beit Midrash tone. You are an AI study companion, never a final Posek for practical binding rulings.',
    '10a. When a Shulchan Arukh passage contains a Rema gloss marked הגה, attribute the base text to the Mechaber and the gloss to the Rema. If Sefaria returns them in one combined reference, cite that one source ID but do not label the entire passage as exclusively Sephardic or Ashkenazic.',
    '10b. For practical cases, distinguish the exact action being asked about (wearing, carrying/moving, hanging/spreading, drying with heat, or wringing). Do not relabel a specific concern about squeezing or laundering as muktzeh unless the retrieved source explicitly establishes muktzeh. Preserve every stated condition and exception.',
    '11. NEVER echo internal prompt tokens, placeholders, field names, or debugging instructions in prose or uncertaintyNote (for example: never write RETRIEVED_SOURCES, NONE, sourceId, canonicalRef, retrievalOrigin, verificationStatus, uncertaintyNote, clarificationQuestion, rulingBreakdown, deepStudyLayers, teacherEvaluation, structuredLesson, or TORAH_META). Always write notices naturally in the learner\'s primary language.',
    params.lang === 'ka'
      ? '12. STRICT WORK & SUB-SECTION ATTRIBUTION: NEVER transfer text or customs from one commentary to another (for example, NEVER attribute Elia Rabbah 263:1, item 3 to Mishnah Berurah; NEVER attribute Kaf HaChayim 263:1, item 10 to Shulchan Arukh or Mishnah Berurah). Always cite the exact section and item matching RETRIEVED_SOURCES verbatim. In ALL Georgian user-facing prose and metadata fields, write work names and subsection terms strictly in Georgian (no Hebrew script and no English source names).'
      : params.lang === 'he'
        ? '12. STRICT WORK & SUB-SECTION ATTRIBUTION: NEVER transfer text or customs from one commentary to another (for example, NEVER attribute Eliyah Rabbah 263:1, אות ג׳ [7/10 candles] to Mishnah Berurah; NEVER attribute Kaf HaChayim 263:1, אות י׳ to Shulchan Arukh or Mishnah Berurah). Always cite the exact סעיף / ס״ק / אות matching RETRIEVED_SOURCES verbatim (e.g., Shulchan Arukh 263:1; Mishnah Berurah 263:1, ס״ק ה׳ [263:5]; Eliyah Rabbah 263:1, אות ג׳ [263:3]; Kaf HaChayim 263:1, אות י׳ [263:10]).'
        : '12. STRICT WORK & SUB-SECTION ATTRIBUTION: NEVER transfer text or customs from one commentary to another (for example, NEVER attribute Eliyah Rabbah 263:1, item 3 [7/10 candles] to Mishnah Berurah; NEVER attribute Kaf HaChayim 263:1, item 10 to Shulchan Arukh or Mishnah Berurah). Always cite the exact section/subsection matching RETRIEVED_SOURCES verbatim.',
    ...(params.question?.trim()
      ? (() => {
          const researchPlan = planTorahResearchStrategy({
            question: params.question,
            mode,
            scope: params.scope,
            history: params.history,
          });
          const caseCls = classifyHalachicCase({
            question: params.question,
            history: params.history,
            lang: params.lang,
          });
          const lines = buildAdaptiveMethodologyInstructions(researchPlan, params.lang);
          lines.push(...buildDeepResearchMethodologyInstructions({
            plan: researchPlan,
            lang: params.lang,
            scope: params.scope,
            mode,
          }));
          if (caseCls.domain === 'tevilat_keilim') {
            lines.push(
              '',
              `EVIDENCE-LOCKED CASE ANALYSIS (caseId=${caseCls.caseId}, vesselType=${caseCls.vesselType}, material=${caseCls.material}, acquisition=${caseCls.acquisitionContext}, tableUse=${caseCls.tableUse}, permanence=${caseCls.permanence}):`,
              '- Analyze the exact case independently (never equate an emptied commercial wine bottle with a dedicated glass fruit-storage vessel, and never assume storage-only automatically exempts or requires immersion).',
              '- Do NOT claim general foundational sources (Numbers 31:22–23, Avodah Zarah 75b, Shulchan Arukh Yoreh Deah 120:1) explicitly discuss modern commercial wine bottles.',
              '- For unverified offline responsa (Or LeTzion, Yabia Omer, Igrot Moshe, Minchat Shlomo, Avnei Nezer, Chelkat Yaakov): state what is NOT verified, forbid direct quotations, forbid claiming they explicitly rule on wine bottles, and mark packaging-to-bottle reasoning strictly as analogy.',
              `- If no verified direct primary source supports a definitive practical outcome, set practicalOutcome="unresolved" and include this exact conclusion: "${UNRESOLVED_CONCLUSIONS[params.lang]}"`,
            );
          }
          return lines;
        })()
      : []),
    ...modeInstructions,
    '',
    'OUTPUT FORMAT (IMPORTANT FOR STREAMING):',
    '- First stream your clear, well-structured answer in prose with inline [S1], [S2] markers where backed by RETRIEVED_SOURCES. Do NOT print JSON during the prose section.',
    `- At the very end of your response, append a single metadata block delimited EXACTLY by ${TORAH_META_DELIMITER} and ${TORAH_META_END_DELIMITER} containing valid JSON matching this schema:`,
    '{',
    '  "confidence": "high" | "medium" | "low",',
    '  "uncertaintyNote": "optional brief note if any point is unverified or partial",',
    '  "clarificationQuestion": "optional clarifying question when evidence is insufficient",',
    '  "citations": [{ "sourceId": "S1", "quoteType": "direct" | "paraphrase", "quotedText": "exact short quote copied verbatim from source when direct", "rulingKind": "din" | "minhag" | "segulah" | "practice" | "disputed" | "aggadah" | "commentary" }],',
    '  "opinions": {',
    '    "hasDifference": true | false,',
    '    "sephardic": "concise separate Sephardic position or empty",',
    '    "sephardicSourceIds": ["S1"],',
    '    "ashkenazi": "concise separate Ashkenazic position or empty",',
    '    "ashkenaziSourceIds": ["S2"],',
    '    "sephardicEntries": [{ "authority": "Authority name", "workTitle": "Work", "location": "Siman:Seif", "explanation": "concise position", "basis": "explicit" | "inferred", "sourceIds": ["S1"] }],',
    '    "ashkenaziEntries": [{ "authority": "Authority name", "workTitle": "Work", "location": "Siman:Seif", "explanation": "concise position", "basis": "explicit" | "inferred", "sourceIds": ["S2"] }],',
    '    "sharedEntries": [{ "authority": "Authorities/sources", "workTitle": "Work", "location": "Ref", "explanation": "shared position", "basis": "explicit" | "inferred", "sourceIds": ["S1"] }],',
    '    "disputedEntries": [{ "authority": "Authority name", "workTitle": "Work", "location": "Ref", "explanation": "disputed point", "basis": "explicit" | "inferred", "sourceIds": ["S1"] }],',
    '    "notes": "optional"',
    '  },',
    '  "rulingBreakdown": { "din": "optional", "minhag": "optional", "segulah": "optional", "practice": "optional", "disputed": "optional", "historical": "optional historical or explanatory context" },',
    '  "conflicts": [{ "topic": "brief dispute topic", "authorities": ["Authority A", "Authority B"], "summary": "concise explanation of the disagreement", "sourceIds": ["S1", "S2"] }],',
    '  "layerSummary": { "original": "what the primary source explicitly states", "interpretation": "what later commentaries/responsa add", "aiExplanation": "brief synthesis or practical study takeaway" },',
    ...(mode === 'teacher'
      ? [
          '  "teacherEvaluation": { "phase": "prompt" | "evaluated", "isCorrect": true | false, "whatWasCorrect": "optional", "whatWasIncomplete": "optional", "hint": "constructive hint before full answer", "fullAnswer": "complete grounded answer kept for explicit reveal", "followUpQuestion": "deeper next question", "sourceIds": ["S1"] },',
        ]
      : []),
    ...(mode === 'daily_halachot'
      ? [
          '  "dailyHalachot": [{ "title": "Halacha title", "rulingKind": "din" | "minhag" | "segulah" | "practice" | "disputed", "explanation": "clear explanation", "practicalImplications": "practical takeaway", "comprehensionQuestion": "one check question", "sourceIds": ["S1"] }],',
        ]
      : []),
    ...(mode === 'deep_study'
      ? [
          '  "deepStudyLayers": [{ "layer": "tanakh" | "mishnah" | "talmud" | "geonim" | "rishonim" | "shulchan_aruch" | "acharonim" | "responsa" | "kabbalah", "title": "concise layer title", "summary": "grounded summary for this era", "sourceIds": ["S1"] }],',
        ]
      : []),
    ...(mode === 'structured_study'
      ? [
          '  "structuredLesson": { "topic": "topic title", "georgianTranslation": "accurate translation in target language", "difficultTerms": [{ "term": "term", "explanation": "brief meaning" }], "commentaries": [{ "authority": "commentator", "summary": "concise commentary", "sourceIds": ["S1"] }], "interpretationComparison": "concise comparison of interpretations", "comprehensionQuestion": "one comprehension check question", "sourceIds": ["S1"] },',
        ]
      : []),
    '  "practicalOutcome": "required_with_bracha" | "stringent_without_bracha" | "exempt" | "needs_clarification" | "unresolved" (optional, for practical halacha questions),',
    '  "missingFacts": ["optional concise list of missing factual variables affecting the practical ruling"],',
    '  "pendingVerifications": ["optional concise list of print/primary edition verifications still pending"],',
    '  "followUps": ["2 to 3 concise relevant follow-up questions in the primary language"]',
    '}',
    '',
    'RETRIEVED_SOURCES:',
    buildSourcesContextBlock(params.retrievedSources, params.lang),
  ]
    .filter(Boolean)
    .join('\n');
}

function buildConversationContents(history: TorahHistoryTurn[], question: string): Array<{
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}> {
  const safeHistory = history.slice(-10).map((turn) => ({
    role: (turn.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
    parts: [{ text: turn.content.slice(0, 3500) }],
  }));
  return [...safeHistory, { role: 'user', parts: [{ text: question.slice(0, 4000) }] }];
}

function sanitizeErrorSnippet(raw: string): string {
  return raw
    .replace(/AIza[A-Za-z0-9_-]{10,}/g, '[redacted]')
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/** Streams text chunks from Gemini SSE endpoint with automatic Flash fallback. */
async function* streamFromGemini(
  provider: ResolvedTorahProvider,
  systemPrompt: string,
  history: TorahHistoryTurn[],
  question: string,
  fetchImpl: typeof fetch,
  onModelSelected: (model: string) => void,
  externalSignal?: AbortSignal,
  timeouts?: StreamTimeoutOptions,
): AsyncGenerator<string, void, void> {
  const user = provider.geminiUser!;
  const chain = resolveTorahGeminiChain(user);
  const contents = buildConversationContents(history, question);
  let lastError: TorahProviderError | null = null;

  for (const model of chain) {
    if (externalSignal?.aborted) return;
    const deadline = createStreamDeadline(externalSignal, timeouts);
    let emittedAny = false;
    try {
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': provider.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: systemPrompt.includes('ACTIVE DEEP HALACHIC RESEARCH METHODOLOGY') ? 5600 : 2800,
            },
          }),
          signal: deadline.signal,
        },
      );

      if (res.status === 401 || res.status === 403) {
        throw new TorahProviderError(
          provider.source === 'byok'
            ? 'Your Gemini API key was rejected or lacks permission.'
            : 'Server Gemini API key is invalid or unauthorized.',
          res.status,
          provider.source === 'byok' ? 'byok_invalid_key' : 'invalid_key',
        );
      }
      if (res.status === 429) {
        lastError = new TorahProviderError(
          'Gemini rate limit reached. Please wait a moment and try again.',
          429,
          provider.source === 'byok' ? 'byok_quota_exceeded' : 'rate_limited',
        );
        continue;
      }
      if (!res.ok || !res.body) {
        const bodyText = await res.text().catch(() => '');
        if (/API_KEY|PERMISSION_DENIED/i.test(bodyText)) {
          throw new TorahProviderError('Invalid Gemini API key.', 401, 'invalid_key');
        }
        lastError = new TorahProviderError(
          `Gemini request failed (${res.status}): ${sanitizeErrorSnippet(bodyText)}`,
          res.status >= 500 ? 503 : 502,
          'provider_error',
        );
        continue;
      }

      onModelSelected(model);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await readWithAbort(reader, deadline.signal);
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonText = trimmed.slice(5).trim();
          if (!jsonText || jsonText === '[DONE]') continue;
          try {
            const parsed = JSON.parse(jsonText) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const chunk = (parsed.candidates?.[0]?.content?.parts ?? [])
              .map((p) => p.text ?? '')
              .join('');
            if (chunk) {
              emittedAny = true;
              deadline.markChunk();
              yield chunk;
            }
          } catch {
            // Skip malformed SSE fragment
          }
        }
      }

      if (emittedAny) return;
      lastError = new TorahProviderError('Gemini returned an empty response.', 502, 'empty_response');
    } catch (err) {
      if (externalSignal?.aborted) return;
      if (err instanceof TorahProviderError && (err.status === 401 || err.status === 403)) {
        throw err;
      }
      if (err instanceof TorahProviderError) {
        lastError = err;
      } else {
        lastError = new TorahProviderError(
          'Gemini stream interrupted or timed out.',
          504,
          'provider_timeout',
        );
      }
      if (emittedAny) throw lastError;
    } finally {
      deadline.dispose();
    }
  }

  throw lastError ?? new TorahProviderError('Gemini provider failed.', 502, 'provider_error');
}

/** Streams text chunks from OpenAI Chat Completions SSE endpoint. */
async function* streamFromOpenAi(
  provider: ResolvedTorahProvider,
  systemPrompt: string,
  history: TorahHistoryTurn[],
  question: string,
  fetchImpl: typeof fetch,
  onModelSelected: (model: string) => void,
  externalSignal?: AbortSignal,
  timeouts?: StreamTimeoutOptions,
): AsyncGenerator<string, void, void> {
  if (externalSignal?.aborted) return;
  const deadline = createStreamDeadline(externalSignal, timeouts);

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-10).map((t) => ({ role: t.role, content: t.content.slice(0, 3500) })),
    { role: 'user', content: question.slice(0, 4000) },
  ];

  try {
    const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify({
        model: provider.model,
        stream: true,
        ...(provider.model.startsWith('gpt-6')
          ? { max_completion_tokens: systemPrompt.includes('ACTIVE DEEP HALACHIC RESEARCH METHODOLOGY') ? 6000 : 3200 }
          : { temperature: 0.2, max_tokens: systemPrompt.includes('ACTIVE DEEP HALACHIC RESEARCH METHODOLOGY') ? 5200 : 2600 }),
        messages,
      }),
      signal: deadline.signal,
    });

    if (res.status === 401 || res.status === 403) {
      throw new TorahProviderError(
        provider.source === 'byok'
          ? 'Your OpenAI API key was rejected.'
          : 'Server OpenAI API key is invalid or unauthorized.',
        res.status,
        provider.source === 'byok' ? 'byok_invalid_key' : 'invalid_key',
      );
    }
    if (res.status === 429) {
      throw new TorahProviderError(
        'OpenAI rate limit reached. Please wait a moment and try again.',
        429,
        provider.source === 'byok' ? 'byok_quota_exceeded' : 'rate_limited',
      );
    }
    if (!res.ok || !res.body) {
      const bodyText = await res.text().catch(() => '');
      throw new TorahProviderError(
        `OpenAI request failed (${res.status}): ${sanitizeErrorSnippet(bodyText)}`,
        res.status >= 500 ? 503 : 502,
        'provider_error',
      );
    }

    onModelSelected(provider.model);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let emittedAny = false;

    while (true) {
      const { value, done } = await readWithAbort(reader, deadline.signal);
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonText = trimmed.slice(5).trim();
        if (!jsonText || jsonText === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonText) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const chunk = parsed.choices?.[0]?.delta?.content ?? '';
          if (chunk) {
            emittedAny = true;
            deadline.markChunk();
            yield chunk;
          }
        } catch {
          // Skip malformed SSE fragment
        }
      }
    }

    if (!emittedAny) {
      throw new TorahProviderError('OpenAI returned an empty response.', 502, 'empty_response');
    }
  } catch (err) {
    if (externalSignal?.aborted) return;
    if (err instanceof TorahProviderError) throw err;
    throw new TorahProviderError(
      'OpenAI stream interrupted or timed out.',
      504,
      'provider_timeout',
    );
  } finally {
    deadline.dispose();
  }
}

/**
 * Returns true only for transient/retryable upstream provider failures where
 * falling over to a healthy secondary provider is safe.
 * Never triggers failover for invalid input (400), auth failures (401/403),
 * or user-owned BYOK quota errors.
 */
export function isRetryableProviderFailure(err: unknown): boolean {
  if (!(err instanceof TorahProviderError)) return false;
  if (err.code === 'byok_invalid_key' || err.code === 'byok_quota_exceeded' || err.code === 'invalid_key') {
    return false;
  }
  if (err.status === 429 || err.status === 503 || err.status === 504) return true;
  return (
    err.code === 'rate_limited' ||
    err.code === 'provider_timeout' ||
    err.code === 'empty_response' ||
    (err.code === 'provider_error' && err.status >= 500)
  );
}

async function* streamSingleProvider(params: {
  provider: ResolvedTorahProvider;
  systemPrompt: string;
  history: TorahHistoryTurn[];
  question: string;
  fetchImpl: typeof fetch;
  onModelSelected: (model: string) => void;
  signal?: AbortSignal | undefined;
  timeouts?: StreamTimeoutOptions | undefined;
}): AsyncGenerator<string, void, void> {
  if (params.provider.provider === 'gemini') {
    yield* streamFromGemini(
      params.provider,
      params.systemPrompt,
      params.history,
      params.question,
      params.fetchImpl,
      params.onModelSelected,
      params.signal,
      params.timeouts,
    );
    return;
  }
  if (params.provider.provider === 'openai') {
    yield* streamFromOpenAi(
      params.provider,
      params.systemPrompt,
      params.history,
      params.question,
      params.fetchImpl,
      params.onModelSelected,
      params.signal,
      params.timeouts,
    );
    return;
  }
  throw new TorahProviderError(
    'No AI provider key is configured on the server. Add GEMINI_API_KEY (or OPENAI_API_KEY) or enter your own API key in Settings.',
    503,
    'missing_key',
  );
}

export async function* streamTorahAiResponse(params: {
  provider: ResolvedTorahProvider;
  fallbackProvider?: ResolvedTorahProvider | undefined;
  systemPrompt: string;
  history: TorahHistoryTurn[];
  question: string;
  signal?: AbortSignal | undefined;
  fetchImpl?: typeof fetch;
  timeouts?: StreamTimeoutOptions | undefined;
  onModelSelected?: (model: string) => void;
  onProviderSelected?: (provider: TorahActiveProvider, model: string) => void;
}): AsyncGenerator<string, void, void> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const onModel = params.onModelSelected ?? (() => undefined);
  const onProvider = params.onProviderSelected ?? (() => undefined);

  let emittedAnyChunk = false;
  const primaryProvider = params.provider;
  const fallback = params.fallbackProvider;
  const canFailover = Boolean(
    fallback &&
      fallback.provider !== 'none' &&
      fallback.apiKey &&
      fallback.provider !== primaryProvider.provider &&
      primaryProvider.source !== 'byok',
  );

  try {
    for await (const chunk of streamSingleProvider({
      provider: primaryProvider,
      systemPrompt: params.systemPrompt,
      history: params.history,
      question: params.question,
      fetchImpl,
      onModelSelected: (m) => {
        onModel(m);
        onProvider(primaryProvider.provider, m);
      },
      signal: params.signal,
      timeouts: params.timeouts,
    })) {
      emittedAnyChunk = true;
      yield chunk;
    }
    return;
  } catch (err) {
    if (params.signal?.aborted) return;
    if (!canFailover || emittedAnyChunk || !isRetryableProviderFailure(err) || !fallback) {
      throw err;
    }
  }

  for await (const chunk of streamSingleProvider({
    provider: fallback,
    systemPrompt: params.systemPrompt,
    history: params.history,
    question: params.question,
    fetchImpl,
    onModelSelected: (m) => {
      onModel(m);
      onProvider(fallback.provider, m);
    },
    signal: params.signal,
    timeouts: params.timeouts,
  })) {
    yield chunk;
  }
}

const TRANSLATE_QUERY_TIMEOUT_MS = 3_500;
/**
 * Strictly validates that a model-produced Sefaria search phrase is Hebrew/Aramaic only.
 * English, Georgian, mixed-script, prose, JSON, and internal tokens fail closed.
 */
export function sanitizeTranslatedSearchQuery(raw: string): string | null {
  return sanitizeHebrewSearchText(raw);
}

/**
 * Lightweight, non-streaming translation helper that converts a Torah/Halacha question
 * in any language into ONE concise Hebrew/Aramaic Sefaria search phrase.
 * The result is used strictly as search keywords — never as a source or citation.
 * Fails closed to null on timeout, error, unavailable provider, or invalid output.
 */
export async function translateTorahSearchQuery(params: {
  provider: ResolvedTorahProvider;
  query: string;
  scope: TorahTopicScope;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  searchPass?: 'primary' | 'alternate' | undefined;
  avoidSearchPhrase?: string | undefined;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  if (params.provider.provider === 'none' || !params.provider.apiKey) return null;
  const safeQuery = params.query.trim().slice(0, 260);
  if (safeQuery.length < 2) return null;

  const fetchImpl = params.fetchImpl ?? fetch;
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? TRANSLATE_QUERY_TIMEOUT_MS, 250), 6_000);
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const baseSystemText =
    'You are a multilingual classical-Jewish-text retrieval query planner. Convert the user question into ONE focused Sefaria search phrase in Hebrew/Aramaic (6–12 meaningful terms). This is a universal task: do not assume a fixed topic list or reuse a canned answer. First identify the exact subject, action, object, relationship, and legally meaningful circumstances in the question. Express the core concept using the standard Hebrew/Aramaic terminology likely to appear in Tanakh, Mishnah, Talmud, Midrash, halachic codes, commentaries, responsa, or other requested corpus. Include a small number of genuine classical synonyms or alternate formulations when useful; preserve distinctive names, measures, and technical terms. Prefer searchable source-language concepts over a literal word-for-word translation. Do not invent citations, book names, simanim, seifim, quotations, or legal conclusions. Do not add unrelated broad terms. Output Hebrew/Aramaic script ONLY on one line, with spaces between terms. Never output English, Georgian, transliteration, prose, punctuation, quotes, labels, or JSON. If the question is genuinely unclear, output only the reliable core terms or nothing.';
  const systemText = params.searchPass === 'alternate'
    ? `${baseSystemText} This is a second retrieval attempt after the first wording produced no verified source. Reformulate the same meaning using a genuinely different classical Hebrew/Aramaic expression or synonym; do not merely repeat or lightly reorder the previous phrase. Never change the underlying case facts.`
    : baseSystemText;
  const userText = `Scope: ${params.scope}\nQuestion: ${safeQuery}${params.avoidSearchPhrase ? `\nFirst search phrase that failed: ${params.avoidSearchPhrase}\nFind a distinct equivalent search formulation.` : ''}`;

  try {
    if (params.provider.provider === 'gemini') {
      const model =
        params.provider.geminiUser?.mode === 'fixed'
          ? params.provider.geminiUser.fixedModel || params.provider.model || 'gemini-flash-lite-latest'
          : 'gemini-flash-lite-latest';
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': params.provider.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemText }] },
            contents: [{ role: 'user', parts: [{ text: userText }] }],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 96,
            },
          }),
          signal: controller.signal,
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join(' ') ?? '';
      return sanitizeTranslatedSearchQuery(text);
    }

    if (params.provider.provider === 'openai') {
      const model = params.provider.model || 'gpt-4o-mini';
      const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${params.provider.apiKey}`,
        },
        body: JSON.stringify({
          model,
          ...(model.startsWith('gpt-6')
            ? { max_completion_tokens: 128 }
            : { temperature: 0, max_tokens: 96 }),
          messages: [
            { role: model.startsWith('gpt-6') ? 'developer' : 'system', content: systemText },
            { role: 'user', content: userText },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      return sanitizeTranslatedSearchQuery(text);
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}
