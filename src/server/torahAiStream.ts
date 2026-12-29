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
import type { AiTier } from './geminiRouter';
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
import {
  CLOUDFLARE_TORAH_MODEL,
  resolveCloudflareAiBinding,
  runCloudflareAiCompletion,
  type CloudflareAiBinding,
} from './cloudflareAiRouter';

export const FIRST_CHUNK_TIMEOUT_MS = 12_000;
export const STREAM_IDLE_TIMEOUT_MS = 20_000;
export const STREAM_MAX_DURATION_MS = 90_000;

export interface StreamTimeoutOptions {
  firstChunkMs?: number | undefined;
  idleMs?: number | undefined;
  maxDurationMs?: number | undefined;
}

/** Resolves a tier-aware Gemini chain; deep Torah analysis tries Pro before free Flash fallbacks. */
export function resolveTorahGeminiChain(
  user: Pick<UserGemini, 'mode' | 'fixedModel' | 'complexModel'>,
  tier: AiTier = 'lite',
): string[] {
  return modelChain(user, tier);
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
  cloudflareAi?: CloudflareAiBinding;
  qualityTier?: AiTier;
}

export function resolveCloudflareTorahProvider(
  runtimeEnv?: unknown,
  qualityTier: AiTier = 'lite',
): ResolvedTorahProvider | null {
  const cloudflareAi = resolveCloudflareAiBinding(runtimeEnv);
  return cloudflareAi
    ? {
        provider: 'cloudflare',
        apiKey: '',
        source: 'system',
        model: CLOUDFLARE_TORAH_MODEL,
        cloudflareAi,
        qualityTier,
      }
    : null;
}

export function resolveTorahProvider(
  request: Request,
  preference: TorahProviderPreference,
  runtimeEnv?: unknown,
  openAiModelOverride?: string,
  qualityTier: AiTier = 'lite',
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
          model: resolveTorahGeminiChain(geminiUser, qualityTier)[0] || FALLBACK_MODEL,
          geminiUser: { ...geminiUser, key: geminiResolved.apiKey },
          qualityTier,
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

  // Optional BYOK remains supported for legacy callers, but system OpenAI keys are never selected automatically.
  if (geminiResolved.source === 'byok' && geminiResolved.apiKey) return tryGemini()!;
  if (openAiResolved.source === 'byok' && openAiResolved.apiKey) return tryOpenAi()!;
  return tryGemini() ?? resolveCloudflareTorahProvider(runtimeEnv, qualityTier) ?? {
    provider: 'none', apiKey: '', source: 'none', model: ''
  };
}

function buildSourcesContextBlock(sources: RetrievedTorahSource[]): string {
  if (sources.length === 0) {
    return 'RETRIEVED_SOURCES: NONE (0 verified passages were found in the corpus or live Sefaria).';
  }
  return sources
    .map((s) => {
      const layer = s.sourceLayer ?? 'original';
      const rank = s.authorityRank ?? 100;
      const parts = [
        `[${s.sourceId}] ${s.canonicalRef}${s.heRef ? ` (${s.heRef})` : ''}`,
        `author=${s.author || 'not confirmed'} | corpus=${s.corpus} | layer=${layer} | rank=${rank} | tradition=${s.tradition} | rulingKind=${s.rulingKind} | origin=${s.retrievalOrigin}`,
      ];
      if (s.heText) parts.push(`HE: ${s.heText.slice(0, 1400)}`);
      if (s.enText) parts.push(`EN: ${s.enText.slice(0, 1100)}`);
      if (s.kaText) parts.push(`KA: ${s.kaText.slice(0, 1100)}`);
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
  qualityTier?: AiTier | undefined;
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
      ? '- Write natural literary Georgian. When transliterating Hebrew/Aramaic terms, use exact phonetic Georgian letters (פ/פּ=ფ, ט=ტ, ק=კ, ח/כ/ך=ხ, ע=ყ, כּ=ქ, ת=თ, ה=ჰ, ב=ვ, בּ=ბ) and keep key original Hebrew quotes inside Hebrew script.'
      : '';

  const deepAnalysisInstructions: string[] =
    params.qualityTier === 'deep'
      ? [
          '',
          'DEEP, SOURCE-EXHAUSTIVE HALACHIC ANALYSIS MODE:',
          '- Treat the question as a serious research request. Give a thorough, carefully reasoned answer in the primary response language, not a short summary.',
          '- When supported by retrieved texts, organize the answer with clear numbered sections: (1) precise framing of the question, (2) foundational halachic principles, (3) the key conceptual distinction, (4) primary sources, (5) Rishonim/Acharonim and responsa, (6) comparison of named authorities and traditions, (7) case-by-case practical outcomes, (8) blessings and other secondary questions when relevant, and (9) a concise practical conclusion.',
          '- Explain the reasoning connecting each source to the conclusion. Do not merely list citations.',
          '- Attribute every named position to the exact retrieved work and author; cite the supporting [S#] in the same paragraph. Never add an authority or citation from model memory.',
          '- Use a comparison table only when at least two genuinely different, source-supported positions exist. Do not manufacture a disagreement.',
          '- State exactly which parts are established, disputed, inferred, or unresolved. Never call the research exhaustive when retrieval did not cover the relevant source layers.',
          '- Keep direct quotations separate from translations, paraphrases, and your own synthesis.',
          '- If important source texts are missing, clearly disclose the gap, explain what can and cannot be established from the sources actually retrieved, and continue with a cautious partial analysis. Ask one focused question only if a missing FACT about the user's case is essential to distinguish the practical outcomes; do not ask the user to supply source names or citations.',
        ]
      : [];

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
    '   - SOURCE-GENRE VS RULING-STATUS: A work label such as commentary, responsum, code, or aggadah identifies the source genre/layer; it does NOT by itself settle whether the passage states a binding din, minhag, recommendation, dispute, or non-legal explanation.',
    '   - Never upgrade a commentary, custom, segulah, or recommended practice into a binding universal din merely because an authoritative rabbi discusses it. Conversely, do not dismiss a commentator\'s explicit halachic conclusion as mere background: attribute the conclusion to that named authority and distinguish it from the primary code and from universally accepted practice.',
    '   - Determine the status from the exact retrieved passage and its context. If the passage does not establish the status clearly, say that the status is not determined by the retrieved text; do not guess. Preserve explicit curated source metadata, but do not let a source-work default override a clearly different passage-level statement.',
    '   - SOURCE-LINKED BREAKDOWN: Every non-empty rulingBreakdown category MUST include its own matching *SourceIds array (e.g. dinSourceIds for din). Each ID must directly support that category. Do not reuse an unrelated citation merely because it appears elsewhere in the answer. If no exact supporting source exists, omit that category.',
    '   - PRACTICAL TAKEAWAY EVIDENCE: In dailyHalachot, practicalImplications is optional and MUST include practicalImplicationsSourceIds that are both verified and included in that item sourceIds. Also set practicalImplicationsBasis to source_based only when the retrieved passage itself explicitly states the practical direction; use educational_inference when it is a cautious learning inference rather than a direct source statement. Never present an inference as a direct ruling. If evidence or basis is unclear, omit practicalImplications entirely.',
    '   - LAYER-SUMMARY EVIDENCE: Each non-empty layerSummary field (original, interpretation, aiExplanation) MUST have its own matching source-ID array (originalSourceIds, interpretationSourceIds, aiExplanationSourceIds). IDs must be verified and directly support that field. The original field must summarize primary text, interpretation must summarize later commentary/responsa, and aiExplanation is your synthesis—not a source quotation. If a field has no matching verified IDs, omit that field.',
    '5. When relevant to halacha or custom, present Sephardic (e.g. Shulchan Arukh, Beit Yosef, Yalkut Yosef, Yabia Omer) and Ashkenazic (e.g. Rema, Mishnah Berurah, Aruch HaShulchan, Igrot Moshe) positions SEPARATELY, plus any Shared/common positions and Disputed positions. Every opinion entry MUST include verified [S#] IDs and basis ("explicit" when directly stated in the source, "inferred" when deduced). Never assume all Sephardic or Ashkenazic communities follow one uniform practice.',
    '6. Explicitly distinguish three layers in both prose and metadata: (a) Original primary source text, (b) Later interpretation / commentary / responsa, and (c) Your AI explanation/synthesis.',
    '7. When authorities disagree or sources conflict, NEVER flatten the dispute into one universal answer — explain the disagreement and identify each authority involved.',
    '8. If no verified passages were retrieved or the evidence is insufficient, honestly state that no matching verified source was found. NEVER invent citations or present model memory as verified research. Do NOT ask the learner to choose a tractate, siman, code, commentator, rabbi, or tradition; YOU must select and search the relevant source layers. For a substantive halachic question, provide a useful provisional framework and clearly label what remains unverified. Ask at most ONE concise clarification only when a concrete fact about the case (for example, the object's material, original purpose, ownership, or intended use) is necessary to determine which halachic rule applies. If the fact is not essential to explain the general principles, answer first and mention the conditional branches.',
    '9. Distinguish direct quotations (exact substring copied verbatim from the verified passages) from paraphrases.',
    '10. Keep a warm, respectful Beit Midrash tone. You are an AI study companion, never a final Posek for practical binding rulings.',
    '10a. RESEARCH BEFORE CLARIFICATION: A substantive Torah/Halacha question is not a greeting and must not receive a generic welcome message or a source-selection questionnaire. The server has already run source retrieval before this prompt is built. Use the retrieved texts immediately. Do not ask the learner which authorities or books to consult: independently identify the relevant primary sources, later commentaries, and responsa from the available retrieval corpus. If retrieval returned no sources, say that plainly and still explain the relevant conceptual distinctions cautiously without fabricated citations.',
    '10b. CLARIFICATION DISCIPLINE: Do not block all analysis because one case detail is unknown. Explain the general rule and the conditional outcomes first whenever possible. Ask only one narrowly scoped question when its answer changes the halachic analysis; never ask a list of generic intake questions or ask the user to provide exact source references.'',
    '11. NEVER echo internal prompt tokens, placeholders, field names, or debugging instructions in prose or uncertaintyNote (for example: never write RETRIEVED_SOURCES, NONE, sourceId, canonicalRef, retrievalOrigin, verificationStatus, uncertaintyNote, clarificationQuestion, rulingBreakdown, deepStudyLayers, teacherEvaluation, structuredLesson, or TORAH_META). Always write notices naturally in the learner\'s primary language.',
    '12. STRICT WORK & SUB-SECTION ATTRIBUTION: NEVER transfer text or customs from one commentary to another (for example, NEVER attribute Eliyah Rabbah 263:1, אות ג׳ [7/10 candles] to Mishnah Berurah; NEVER attribute Kaf HaChayim 263:1, אות י׳ to Shulchan Arukh or Mishnah Berurah). Always cite the exact סעיף / ס״ק / אות matching RETRIEVED_SOURCES verbatim (e.g., Shulchan Arukh OC 263:1; Mishnah Berurah 263:1, ס״ק ה׳ [Mishnah Berurah 263:5]; Eliyah Rabbah 263:1, אות ג׳ [263:3]; Kaf HaChayim 263:1, אות י׳ [263:10]). IMPORTANT: Mishnah Berurah 263:5 (ס״ק ה׳ on Shulchan Arukh OC 263:1) really does describe two braided wax candles as מנהג הגון and warns against attaching them close together during lighting because of heat and dripping wax. Attribute that precise custom and warning to Mishnah Berurah only when that exact retrieved passage is present; do not confuse its numbered commentary 263:5 with Shulchan Arukh OC 263:5. Kaf HaChayim OC 263:1, אות ה׳ separately discusses the bundled-candle / מדורה concern and its synagogue-versus-home distinction. These are related but distinct source passages; cite each only for the claims its own text supports.',
    '13. AUTHOR IDENTITY & WORK CATALOG: Use the author field supplied with each retrieved source as the authority for author attribution. For recognized canonical works, Kaf HaChayim is Rabbi Yaakov Chaim Sofer (רבי יעקב חיים סופר), Mishnah Berurah is Rabbi Yisrael Meir Kagan (רבי ישראל מאיר הכהן), Eliyah Rabbah is Rabbi Eliyahu Shapiro (רבי אליהו שפירא), Rema is Rabbi Moses Isserles (רבי משה איסרליש), and the base Shulchan Arukh is Rabbi Joseph Karo (רבי יוסף קארו). Never identify Kaf HaChayim as Rabbi Chaim Palagi; never infer an author from a different work or a cited authority mentioned inside the commentary. If the retrieved source does not provide a verified author, say the author is not confirmed rather than guessing.',
    '14. KAF HACHAYIM OC 263:11-13 NUANCE: When these notes are retrieved, keep them distinct and cite their exact note numbers: אות י״א [263:11] explains how the added amount scales when the usual number was 2, 3, or more, and warns that the extra candle needs sufficient additional oil rather than dividing the same oil so all candles burn out sooner; אות י״ב records an interpretation that increasing the size of a candle or adding oil may suffice without another candle, and notes a leniency for a poor woman; אות י״ג cites providing a poor woman enough oil as preferable where possible, while also recording the prevailing custom to add a candle according to Mahari״l and noting that Mahari״l did not explicitly require another candle. Present these as Kaf HaChayim\'s commentary and cited views, not as an uncontested universal ruling. Do not collapse אות י׳-י״ג into one citation or attribute these details to Shulchan Arukh, Rema, or Mishnah Berurah.',
    '15. FORGOTTEN-CANDLE STATUS: Keep the basic obligation to have Shabbat lights (Shulchan Arukh OC 263:2) separate from the Rema\'s added practice after forgetting (OC 263:1, citing Maharil). Describe the latter as the Rema\'s recorded minhag/practice with normative halachic weight, not as the universal baseline din of Shabbat lighting. Do not say that every woman is universally obligated in three candles without qualification: preserve the passage\'s scope, the person\'s prior custom, and Kaf HaChayim\'s stated exceptions for circumstances beyond control or poverty. When a retrieved source combines Mechaber text and Rema gloss, do not let the source-work label "din" erase the Rema gloss\'s minhag character; explain the two layers separately and cite the same verified source for the precise clause.',
    '15. AUTHOR VS QUOTED AUTHORITY: Distinguish the author of each retrieved work (the source author) from any rabbi whose opinion that work quotes, cites, disputes, or transmits. A cited name inside a passage is not automatically the author of the retrieved work and is not automatically the commentator\'s own conclusion.',
    '16. TRANSMITTED OPINIONS & COMMUNITY SCOPE: When a passage uses formulations such as בשם (in the name of), בשם פלוני, כתב פלוני, דעת פלוני, יש אומרים, or otherwise reports another authority\'s view, attribute the reported position only to the named authority when the passage explicitly identifies that authority; describe the retrieved author as reporting, quoting, or discussing that view. Do not turn a transmitted view into the retrieved author\'s independent ruling. If the named authority or relationship is unclear, state that the passage reports a view but its attribution is uncertain. Do not infer a Sephardic/Ashkenazic community-wide practice from one individual authority or one isolated passage; state only the scope the source actually supports.',    ...deepAnalysisInstructions,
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
    '    "sephardicEntries": [{ "authority": "position attribution label", "sourceAuthor": "retrieved work author (server-filled; do not invent)", "reportedAuthority": "another authority explicitly named in this passage, only if present", "workTitle": "Work", "location": "Siman:Seif", "explanation": "concise position", "basis": "explicit" | "inferred", "sourceIds": ["S1"] }],',
    '    "ashkenaziEntries": [{ "authority": "position attribution label", "sourceAuthor": "retrieved work author (server-filled)", "reportedAuthority": "named quoted authority only if explicitly present", "workTitle": "Work", "location": "Siman:Seif", "explanation": "concise position", "basis": "explicit" | "inferred", "sourceIds": ["S2"] }],',
    '    "sharedEntries": [{ "authority": "Authorities/sources", "sourceAuthor": "retrieved work author (server-filled)", "reportedAuthority": "named quoted authority only if explicitly present", "workTitle": "Work", "location": "Ref", "explanation": "shared position", "basis": "explicit" | "inferred", "sourceIds": ["S1"] }],',
    '    "disputedEntries": [{ "authority": "position attribution label", "sourceAuthor": "retrieved work author (server-filled)", "reportedAuthority": "named quoted authority only if explicitly present", "workTitle": "Work", "location": "Ref", "explanation": "disputed point", "basis": "explicit" | "inferred", "sourceIds": ["S1"] }],',
    '    "notes": "optional"',
    '  },',
    '  "rulingBreakdown": { "din": "claim only if supported by its own source IDs", "dinSourceIds": ["S1"], "minhag": "claim only if supported by its own source IDs", "minhagSourceIds": ["S2"], "segulah": "optional", "segulahSourceIds": ["S3"], "practice": "optional", "practiceSourceIds": ["S4"], "disputed": "optional", "disputedSourceIds": ["S5"], "historical": "optional historical or explanatory context", "historicalSourceIds": ["S1"] },',
    '  "conflicts": [{ "topic": "brief dispute topic", "authorities": ["Authority A", "Authority B"], "summary": "concise explanation of the disagreement", "sourceIds": ["S1", "S2"] }],',
    '  "layerSummary": { "original": "optional summary of primary source", "originalSourceIds": ["S1"], "interpretation": "optional summary of later commentary", "interpretationSourceIds": ["S2"], "aiExplanation": "optional AI synthesis", "aiExplanationSourceIds": ["S1", "S2"] },',
    ...(mode === 'teacher'
      ? [
          '  "teacherEvaluation": { "phase": "prompt" | "evaluated", "isCorrect": true | false, "whatWasCorrect": "optional", "whatWasIncomplete": "optional", "hint": "constructive hint before full answer", "fullAnswer": "complete grounded answer kept for explicit reveal", "followUpQuestion": "deeper next question", "sourceIds": ["S1"] },',
        ]
      : []),
    ...(mode === 'daily_halachot'
      ? [
          '  "dailyHalachot": [{ "title": "Halacha title", "rulingKind": "din" | "minhag" | "segulah" | "practice" | "disputed", "explanation": "clear explanation", "practicalImplications": "optional takeaway", "practicalImplicationsBasis": "source_based" | "educational_inference", "practicalImplicationsSourceIds": ["S1"], "comprehensionQuestion": "one check question", "sourceIds": ["S1"] }],',
        ]
      : []),
    ...(mode === 'deep_study'
      ? [
          '  "deepStudyLayers": [{ "layer": "tanakh" | "mishnah" | "talmud" | "rishonim" | "acharonim" | "responsa", "title": "concise layer title", "summary": "grounded summary for this era", "sourceIds": ["S1"] }],',
        ]
      : []),
    ...(mode === 'structured_study'
      ? [
          '  "structuredLesson": { "topic": "topic title", "georgianTranslation": "accurate translation in target language", "difficultTerms": [{ "term": "term", "explanation": "brief meaning" }], "commentaries": [{ "authority": "commentator", "summary": "concise commentary", "sourceIds": ["S1"] }], "interpretationComparison": "concise comparison of interpretations", "comprehensionQuestion": "one comprehension check question", "sourceIds": ["S1"] },',
        ]
      : []),
    '  "followUps": ["2 to 3 concise relevant follow-up questions in the primary language"]',
    '}',
    '',
    'RETRIEVED_SOURCES:',
    buildSourcesContextBlock(params.retrievedSources),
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
  const chain = resolveTorahGeminiChain(user, provider.qualityTier ?? 'lite');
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
              maxOutputTokens: provider.qualityTier === 'deep' ? 4200 : 2800,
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
          provider.source === 'byok' ? 'byok_invalid_key' : 'server_invalid_key',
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
          ? { max_completion_tokens: 3200 }
          : { temperature: 0.2, max_tokens: 2600 }),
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

/** Uses the bound Cloudflare Workers AI model as a no-secret, quota-bounded fallback. */
async function* streamFromCloudflare(
  provider: ResolvedTorahProvider,
  systemPrompt: string,
  history: TorahHistoryTurn[],
  question: string,
  onModelSelected: (model: string) => void,
  externalSignal?: AbortSignal,
  timeouts?: StreamTimeoutOptions,
): AsyncGenerator<string, void, void> {
  if (!provider.cloudflareAi) {
    throw new TorahProviderError('Cloudflare Workers AI binding is unavailable.', 503, 'provider_unavailable');
  }
  if (externalSignal?.aborted) return;
  const deadline = createStreamDeadline(externalSignal, {
    firstChunkMs: timeouts?.firstChunkMs ?? 45_000,
    idleMs: timeouts?.idleMs ?? 45_000,
    maxDurationMs: timeouts?.maxDurationMs ?? 60_000,
  });
  try {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-10).map((turn) => ({
        role: turn.role === 'assistant' ? 'assistant' : 'user',
        content: turn.content.slice(0, 3500),
      })),
      { role: 'user', content: question.slice(0, 4000) },
    ];
    const abortPromise = new Promise<never>((_resolve, reject) => {
      deadline.signal.addEventListener('abort', () => reject(new Error('Cloudflare AI deadline exceeded.')), {
        once: true,
      });
    });
    const result = await Promise.race([
      runCloudflareAiCompletion({
        binding: provider.cloudflareAi,
        model: provider.model || CLOUDFLARE_TORAH_MODEL,
        messages,
        maxTokens: provider.qualityTier === 'deep' ? 4200 : 2800,
      }),
      abortPromise,
    ]);
    if (externalSignal?.aborted) return;
    onModelSelected(result.model);
    yield result.text;
  } catch {
    if (externalSignal?.aborted) return;
    throw new TorahProviderError(
      'Cloudflare Workers AI is temporarily unavailable or its free daily allocation is exhausted. Please retry later.',
      503,
      'provider_error',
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
  if (err.code === 'byok_invalid_key' || err.code === 'byok_quota_exceeded' || err.code === 'invalid_key') return false;
  // A rejected server-owned Gemini key may safely fail over to the free Workers AI binding.
  if (err.code === 'server_invalid_key') return true;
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
  if (params.provider.provider === 'cloudflare') {
    yield* streamFromCloudflare(
      params.provider,
      params.systemPrompt,
      params.history,
      params.question,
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
    'No free AI provider is currently configured. Configure the Gemini server key or the Cloudflare Workers AI binding.',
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
      (fallback.apiKey || fallback.cloudflareAi) &&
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
    const serverAuthFailure =
      err instanceof TorahProviderError && err.code === 'server_invalid_key';
    if (
      !canFailover ||
      emittedAnyChunk ||
      !isRetryableProviderFailure(err) ||
      !fallback ||
      (serverAuthFailure && fallback.provider !== 'cloudflare')
    ) {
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
const INTERNAL_QUERY_TOKEN_RE =
  /\b(?:RETRIEVED_SOURCES|NONE|N\/A|NULL|UNDEFINED|UNKNOWN|ERROR|TORAH_META|JSON|QUERY)\b/i;

/**
 * Strictly validates a model-produced Sefaria search query so only concise
 * Hebrew/English search keywords are allowed (never prose, JSON, Georgian-only
 * text, or internal tokens). Returns null if invalid.
 */
export function sanitizeTranslatedSearchQuery(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const firstLine = (raw.split(/\r?\n/)[0] ?? '').trim();
  if (/[{}[\]]/.test(firstLine)) return null;
  const cleaned = firstLine
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^(?:query|search|terms|result|output)\s*[:=-]\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/[<>|_*#`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2 || cleaned.length > 120) return null;
  if (INTERNAL_QUERY_TOKEN_RE.test(cleaned)) return null;
  // Must not remain in Georgian script (Sefaria does not index Georgian)
  if (/[\u10A0-\u10FF]/.test(cleaned)) return null;
  // Must contain at least two Hebrew or Latin letters
  if (!/(?:[\u0590-\u05FF]{2,}|[A-Za-z]{2,})/.test(cleaned)) return null;
  // Reject multi-sentence prose or excessively long phrases
  if (/[.?!;]/.test(cleaned)) return null;
  const tokens = cleaned.split(' ').filter(Boolean);
  if (tokens.length === 0 || tokens.length > 10) return null;

  return tokens.join(' ').slice(0, 120);
}

/**
 * Lightweight, non-streaming translation helper that converts a Georgian Torah/
 * Halacha question into ONE concise Hebrew or English Sefaria search phrase.
 * The result is used strictly as search keywords — never as a source or citation.
 * Fails closed to null on timeout, error, unavailable provider, or invalid output.
 */
export async function translateTorahSearchQuery(params: {
  provider: ResolvedTorahProvider;
  query: string;
  scope: TorahTopicScope;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  fetchImpl?: typeof fetch;
}): Promise<string | null> {
  if (params.provider.provider === 'none' || (!params.provider.apiKey && !params.provider.cloudflareAi)) return null;
  const safeQuery = params.query.trim().slice(0, 260);
  if (safeQuery.length < 2) return null;

  const fetchImpl = params.fetchImpl ?? fetch;
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? TRANSLATE_QUERY_TIMEOUT_MS, 250), 6_000);
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const systemText =
    'Convert the user Torah or Halacha question into ONE concise Hebrew or English search query (2 to 6 keywords) for Sefaria text search. Output ONLY the search keywords on a single line with no punctuation, no quotes, no explanation, and no JSON. If unsure, output nothing.';
  const userText = `Scope: ${params.scope}\nQuestion: ${safeQuery}`;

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
              maxOutputTokens: 48,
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

    if (params.provider.provider === 'cloudflare' && params.provider.cloudflareAi) {
      let rejectOnAbort: (() => void) | undefined;
      const aborted = new Promise<never>((_resolve, reject) => {
        rejectOnAbort = () => reject(new Error('Cloudflare translation timed out.'));
        if (controller.signal.aborted) rejectOnAbort();
        else controller.signal.addEventListener('abort', rejectOnAbort, { once: true });
      });
      try {
        const completion = await Promise.race([
          runCloudflareAiCompletion({
            binding: params.provider.cloudflareAi,
            model: params.provider.model || CLOUDFLARE_TORAH_MODEL,
            messages: [
              { role: 'system', content: systemText },
              { role: 'user', content: userText },
            ],
            maxTokens: 64,
          }),
          aborted,
        ]);
        return sanitizeTranslatedSearchQuery(completion.text);
      } finally {
        if (rejectOnAbort) controller.signal.removeEventListener('abort', rejectOnAbort);
      }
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
            ? { max_completion_tokens: 96 }
            : { temperature: 0, max_tokens: 48 }),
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
