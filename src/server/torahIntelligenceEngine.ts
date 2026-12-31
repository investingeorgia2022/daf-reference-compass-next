import type {
  RetrievedTorahSource,
  TorahAiLang,
  TorahHistoryTurn,
  TorahPracticalOutcome,
  TorahStructuredAnswer,
  TorahStudyLevel,
  TorahStudyMode,
  TorahTopicScope,
  VerifiedTorahCitation,
} from '../features/torahAi/torahAiTypes';
import type {
  ChavrutaAiRole,
  ChavrutaArgumentCriteria,
  ChavrutaArgumentStatus,
  ChavrutaParticipantArgument,
  ChavrutaPracticalDistinctions,
  ChavrutaResearchReport,
  ChavrutaResearchSession,
  ChavrutaResearchSource,
  ChavrutaResearchStatus,
} from '../features/chavruta/chavrutaResearchTypes';
import {
  buildTorahRabbiSystemPrompt,
  streamTorahAiResponse,
  translateTorahSearchQuery,
  type ResolvedTorahProvider,
} from './torahAiStream';
import { validateAndBuildTorahAnswer } from './torahCitationValidator';
import {
  classifyHalachicCase,
  resolveEvidenceStatus,
  sanitizeGeorgianText,
  stripRefDebugTags,
  UNRESOLVED_CONCLUSIONS,
} from './torahEvidenceEngine';
import {
  planTorahResearchStrategy,
  selectRelevantPriorUserTurns,
  type TorahResearchPlan,
} from './torahQueryPlanner';
import {
  extractCandidateRefs,
  hasGeorgianScript,
  retrieveVerifiedTorahSources,
  type RetrievalDeps,
  type RetrievalOutput,
} from './torahRetrieval';
import { sanitizeHebrewSearchText } from './torahHebrewSearchPipeline';

/**
 * Shared Torah Intelligence Engine
 * --------------------------------
 * Single authoritative research, verification, halachic reasoning, and citation
 * validation engine consumed identically by BOTH:
 *   - Torah AI Rabbi (`/api/torah/ask`)
 *   - Chavruta Live (`ChavrutaRoomDurableObject` & `ChavrutaRoomHub`)
 *
 * Strictly reuses existing Torah AI services — zero duplicated algorithms.
 */

// ---------------------------------------------------------------------------
// 1. Query Understanding
// ---------------------------------------------------------------------------
export function understandQuery(params: {
  question: string;
  history?: TorahHistoryTurn[] | undefined;
  lang: TorahAiLang;
}) {
  return {
    caseClassification: classifyHalachicCase({
      question: params.question,
      history: params.history,
      lang: params.lang,
    }),
    hasGeorgian: hasGeorgianScript(params.question),
    explicitRefs: extractCandidateRefs(params.question),
  };
}

// ---------------------------------------------------------------------------
// 2. Adaptive Query Planning (all 6 archetypes + depth)
// ---------------------------------------------------------------------------
export function planResearch(params: {
  question: string;
  mode?: TorahStudyMode | undefined;
  scope?: TorahTopicScope | undefined;
  history?: TorahHistoryTurn[] | undefined;
}): TorahResearchPlan {
  return planTorahResearchStrategy(params);
}

// ---------------------------------------------------------------------------
// 3. Multi-Turn Context Management
// ---------------------------------------------------------------------------
export function buildEngineRetrievalQuery(
  question: string,
  _mode: string,
  history: TorahHistoryTurn[],
): string {
  const clean = question.trim();
  if (!clean || history.length === 0) return clean;
  const priorTurns = selectRelevantPriorUserTurns(clean, history, 4);
  if (priorTurns.length === 0) return clean;
  return [...priorTurns, clean].join(' ').slice(0, 500);
}

// ---------------------------------------------------------------------------
// 4. Torah Source Retrieval (strict Hebrew/Aramaic-only semantic search)
// ---------------------------------------------------------------------------
export interface EngineRetrievalFallbackDeps {
  retrieve?: typeof retrieveVerifiedTorahSources;
  translate?: typeof translateTorahSearchQuery;
}

function hasRelevantVerifiedTextSource(_result: RetrievalOutput): boolean {
  // No retrieval adapter currently emits an independently auditable fact-to-source
  // applicability proof. A model/database boolean must not suppress the alternate pass.
  return false;
}

function bestRetrievalPass(first: RetrievalOutput, alternate: RetrievalOutput): RetrievalOutput {
  // If neither pass has an explicit case-match assessment, retain leads from both
  // formulations rather than pretending a higher search score proves applicability.
  const firstHasDirectMatch = hasRelevantVerifiedTextSource(first);
  const alternateHasDirectMatch = hasRelevantVerifiedTextSource(alternate);
  if (alternateHasDirectMatch && !firstHasDirectMatch) return alternate;
  if (firstHasDirectMatch && !alternateHasDirectMatch) return first;

  const seen = new Set<string>();
  const sources = [...first.sources, ...alternate.sources]
    .filter((source) => {
      const key = source.canonicalRef.trim().toLowerCase().replace(/'/g, '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 10)
    .map((source, index) => ({ ...source, sourceId: `S${index + 1}` }));

  return {
    sources,
    pgvectorCount: first.pgvectorCount + alternate.pgvectorCount,
    sefariaCount: first.sefariaCount + alternate.sefariaCount,
    offlineReferenceCount: (first.offlineReferenceCount ?? 0) + (alternate.offlineReferenceCount ?? 0),
    usedFallback: first.usedFallback || alternate.usedFallback,
  };
}

export async function retrieveEngineSourcesWithFallback(params: {
  query: string;
  scope: TorahTopicScope;
  lang?: TorahAiLang | undefined;
  maxSources?: number | undefined;
  provider: ResolvedTorahProvider;
  geminiApiKey?: string | undefined;
  runtimeEnv?: unknown;
  signal?: AbortSignal | undefined;
  retrievalDeps?: RetrievalDeps | undefined;
  deps?: EngineRetrievalFallbackDeps | undefined;
}): Promise<RetrievalOutput> {
  const retrieveFn = params.deps?.retrieve ?? retrieveVerifiedTorahSources;
  const translateFn = params.deps?.translate ?? translateTorahSearchQuery;
  const canTranslate =
    !params.signal?.aborted &&
    params.provider.provider !== 'none' &&
    Boolean(params.provider.apiKey);

  // Preserve explicit canonical references in the original question. For free text,
  // use the model's validated Hebrew/Aramaic concept translation as the primary path.
  let searchTermsOverride = sanitizeHebrewSearchText(params.query);
  if (!searchTermsOverride && canTranslate) {
    try {
      const translated = await translateFn({
        provider: params.provider,
        query: params.query,
        scope: params.scope,
        signal: params.signal,
        timeoutMs: 3_500,
        searchPass: 'primary',
      });
      searchTermsOverride = sanitizeHebrewSearchText(translated);
    } catch {
      searchTermsOverride = null;
    }
  }

  const retrievalArgs = {
    query: params.query,
    scope: params.scope,
    lang: params.lang,
    maxSources: Math.min(params.maxSources ?? 10, 10),
    allowTopicFallbackMappings: !canTranslate,
    geminiApiKey: params.geminiApiKey,
    runtimeEnv: params.runtimeEnv,
    deps: params.retrievalDeps,
  };

  if (params.signal?.aborted) {
    return {
      sources: [],
      pgvectorCount: 0,
      sefariaCount: 0,
      offlineReferenceCount: 0,
      usedFallback: false,
    };
  }

  const retrievedFirstPass = await retrieveFn({
    ...retrievalArgs,
    searchTermsOverride: searchTermsOverride ?? undefined,
  });
  // Retrieval-supplied applicability/conclusion flags are not auditable proof.
  const firstPass: RetrievalOutput = {
    ...retrievedFirstPass,
    sources: retrievedFirstPass.sources.map((source) => ({
      ...source,
      directCaseMatch: false,
      conclusionVerified: false,
    })),
  };
  // A fetched text is not automatically evidence for this case. Require either
  // an explicit direct-case match or a strong retrieval relevance score before
  // suppressing the bounded alternate formulation.
  if (hasRelevantVerifiedTextSource(firstPass) || !canTranslate || params.signal?.aborted) {
    return firstPass;
  }

  // A failed first wording is not proof that no source exists. Make one bounded,
  // semantically equivalent alternate formulation, then repeat verified retrieval.
  try {
    const alternateRaw = await translateFn({
      provider: params.provider,
      query: params.query,
      scope: params.scope,
      signal: params.signal,
      timeoutMs: 3_500,
      searchPass: 'alternate',
      avoidSearchPhrase: searchTermsOverride ?? undefined,
    });
    const alternate = sanitizeHebrewSearchText(alternateRaw);
    if (alternate && alternate !== searchTermsOverride && !params.signal?.aborted) {
      const retrievedAlternatePass = await retrieveFn({
        ...retrievalArgs,
        searchTermsOverride: alternate,
      });
      const alternatePass: RetrievalOutput = {
        ...retrievedAlternatePass,
        sources: retrievedAlternatePass.sources.map((source) => ({
          ...source,
          directCaseMatch: false,
          conclusionVerified: false,
        })),
      };
      return bestRetrievalPass(firstPass, alternatePass);
    }
  } catch {
    // Keep the honest first-pass empty result if alternate translation is unavailable.
  }
  return firstPass;
}

// ---------------------------------------------------------------------------
// 5. Source Verification (strict 6-state evidence model)
// ---------------------------------------------------------------------------
export function verifyEngineSources(sources: RetrievedTorahSource[]): RetrievedTorahSource[] {
  return sources.map((s) => {
    const isOffline = s.retrievalOrigin === 'offline_reference';
    const isUnverified = isOffline || s.verificationLevel === 'unverified_reference';
    const evidenceStatus = resolveEvidenceStatus({
      retrievalOrigin: s.retrievalOrigin,
      verificationLevel: s.verificationLevel,
      isAnalogyExtension: s.isAnalogyExtension,
      directCaseMatch: s.directCaseMatch,
      sourceLayer: s.sourceLayer,
    });
    return {
      ...s,
      verificationLevel: isUnverified ? 'unverified_reference' : (s.verificationLevel ?? 'verified_primary_text'),
      evidenceStatus,
      heText: isUnverified ? undefined : s.heText,
      sourceUrl: isUnverified ? '' : s.sourceUrl,
      // Retrieval/model metadata cannot certify case applicability or practical outcome support.
      // Keep both false until a deterministic, auditable source-text verifier exists.
      directCaseMatch: false,
      attributionVerified: !isUnverified && s.attributionVerified === true,
      conclusionVerified: false,
    };
  });
}

// ---------------------------------------------------------------------------
// 6. Chavruta Live Functional AI Role Directives
// ---------------------------------------------------------------------------
export function buildChavrutaRoleDirective(
  role: ChavrutaAiRole,
  lang: TorahAiLang,
  participantArguments: ChavrutaParticipantArgument[] = [],
  activeFolioLabel?: string,
): string {
  const argsSummary =
    participantArguments.length > 0
      ? participantArguments
          .slice(-6)
          .map((a, idx) => `  - [Arg ${idx + 1} | ${a.participantName}]: ${a.text.slice(0, 260)}`)
          .join('\n')
      : '';

  const roleRules: Record<ChavrutaAiRole, string[]> = {
    teacher: [
      'ACTIVE CHAVRUTA AI ROLE: TEACHER MODE',
      '- Explain difficult texts, terms, and concepts clearly step by step.',
      '- Unpack Gemara, Rishonim, and Acharonim strictly from RETRIEVED_SOURCES.',
      '- Ask targeted comprehension / clarifying questions to help the learners grasp the text.',
      '- NEVER fabricate sources, quotes, pages, simanim, or seifim.',
    ],
    moderator: [
      'ACTIVE CHAVRUTA AI ROLE: MODERATOR MODE',
      '- Guide the collaborative discussion neutrally between all participants.',
      '- Gently notice if the discussion drifts off topic and refocus on the active question/folio.',
      '- Suggest the next productive study question and invite both sides to respond.',
      '- NEVER automatically take one participant\'s side; apply identical evidence criteria to everyone.',
    ],
    researcher: [
      'ACTIVE CHAVRUTA AI ROLE: RESEARCHER MODE',
      '- Retrieve and examine primary sources in authoritative order (Tanakh → Talmud → Rambam → Tur → Shulchan Arukh/Rema → commentaries → responsa).',
      '- Verify source origin and explicitly state verification status (VERIFIED_PRIMARY, VERIFIED_SECONDARY, VERIFIED_EDITORIAL_SUMMARY, UNVERIFIED_REFERENCE, ANALOGY_ONLY, UNSUPPORTED).',
      '- Distinguish verbatim direct quotes, paraphrases, and analogy extensions clearly.',
      '- Highlight unresolved questions and refuse to issue a conclusion based on unverified references.',
    ],
  };

  const lines = [
    '',
    ...roleRules[role],
    activeFolioLabel ? `- Active shared Chavruta folio/topic: ${activeFolioLabel}` : '',
    lang === 'ka'
      ? '- Output strictly in clean Georgian prose (Hebrew script solely on source cards, never mixed into prose).'
      : lang === 'he'
        ? '- Output strictly in clear Hebrew prose.'
        : '- Output strictly in clear English prose.',
  ].filter(Boolean);

  if (argsSummary) {
    lines.push('PARTICIPANT ARGUMENTS IN THIS SESSION (evaluate impartially against verified sources):', argsSummary);
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// 7. Prompt Building (single source of truth for BOTH modules)
// ---------------------------------------------------------------------------
export function buildEngineSystemPrompt(params: {
  lang: TorahAiLang;
  scope: TorahTopicScope;
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  revealAnswer?: boolean | undefined;
  lessonTopic?: string | undefined;
  question?: string | undefined;
  history?: TorahHistoryTurn[] | undefined;
  retrievedSources: RetrievedTorahSource[];
  chavrutaRole?: ChavrutaAiRole | undefined;
  participantArguments?: ChavrutaParticipantArgument[] | undefined;
  activeFolioLabel?: string | undefined;
}): string {
  const basePrompt = buildTorahRabbiSystemPrompt({
    lang: params.lang,
    scope: params.scope,
    mode: params.mode,
    studyLevel: params.studyLevel,
    revealAnswer: params.revealAnswer,
    lessonTopic: params.lessonTopic,
    question: params.question,
    history: params.history,
    retrievedSources: params.retrievedSources,
  });

  if (!params.chavrutaRole) return basePrompt;
  return `${basePrompt}\n${buildChavrutaRoleDirective(
    params.chavrutaRole,
    params.lang,
    params.participantArguments,
    params.activeFolioLabel,
  )}`;
}

// ---------------------------------------------------------------------------
// 8 & 9. Citation Validation & Uncertainty Detection
// ---------------------------------------------------------------------------
export function validateEngineAnswer(
  params: Parameters<typeof validateAndBuildTorahAnswer>[0],
): TorahStructuredAnswer {
  return validateAndBuildTorahAnswer(params);
}

// ---------------------------------------------------------------------------
// Map verified citations / retrieved sources to Chavruta Shared Research Board format
// ---------------------------------------------------------------------------
export function toChavrutaResearchSources(params: {
  citations: VerifiedTorahCitation[];
  retrievedSources: RetrievedTorahSource[];
  lang: TorahAiLang;
}): ChavrutaResearchSource[] {
  const byId = new Map<string, VerifiedTorahCitation>();
  for (const c of params.citations) {
    byId.set(c.sourceId.toUpperCase(), c);
  }

  const out: ChavrutaResearchSource[] = [];
  const seen = new Set<string>();

  const pushCitation = (cit: VerifiedTorahCitation) => {
    const key = cit.canonicalRef.toLowerCase().replace(/'/g, '');
    if (seen.has(key)) return;
    seen.add(key);
    const isOffline = cit.retrievalOrigin === 'offline_reference';
    const isUnverified = isOffline || cit.verificationLevel === 'unverified_reference';
    const evidenceStatus =
      cit.evidenceStatus ??
      resolveEvidenceStatus({
        retrievalOrigin: cit.retrievalOrigin,
        verificationLevel: cit.verificationLevel,
        isAnalogyExtension: cit.isAnalogyExtension,
        directCaseMatch: cit.directCaseMatch,
        sourceLayer: cit.sourceLayer,
      });
    const rawTitle =
      cit.displayTitleByLang?.[params.lang] || stripRefDebugTags(cit.canonicalRef);
    const displayTitle =
      params.lang === 'ka'
        ? sanitizeGeorgianText(rawTitle, { allowEmpty: true }) || rawTitle
        : rawTitle;
    const verificationNote =
      params.lang === 'ka' && cit.verificationNote
        ? sanitizeGeorgianText(cit.verificationNote, { allowEmpty: true }) || undefined
        : cit.verificationNote;

    out.push({
      sourceId: cit.sourceId,
      index: cit.index,
      canonicalRef: cit.canonicalRef,
      displayTitle,
      displayTitleByLang: cit.displayTitleByLang,
      author: cit.authorByLang?.[params.lang] || cit.author,
      authorByLang: cit.authorByLang,
      heRef: cit.heRef,
      heAuthor: cit.heAuthor,
      corpus: cit.corpus,
      tradition: cit.tradition,
      rulingKind: cit.rulingKind,
      sourceLayer: cit.sourceLayer,
      quoteType: cit.quoteType,
      heText: isUnverified ? undefined : cit.heText,
      kaText: cit.kaText,
      enText: cit.enText,
      sourceUrl: isUnverified ? '' : cit.sourceUrl,
      verified: !isUnverified && cit.verified,
      retrievalOrigin: cit.retrievalOrigin,
      verificationLevel: isUnverified
        ? 'unverified_reference'
        : (cit.verificationLevel ?? 'verified_primary_text'),
      evidenceStatus,
      verificationNote,
      pendingVerification: cit.pendingVerification,
      isAnalogyExtension: Boolean(cit.isAnalogyExtension),
      directCaseMatch: false,
      attributionVerified: !isUnverified && cit.attributionVerified === true,
      conclusionVerified: false,
    });
  };

  for (const cit of params.citations) {
    pushCitation(cit);
  }

  // Also include retrieved-but-not-explicitly-cited verified/offline leads so both learners see full evidence status.
  for (const src of params.retrievedSources) {
    if (byId.has(src.sourceId.toUpperCase())) continue;
    const isOffline = src.retrievalOrigin === 'offline_reference';
    const isUnverified = isOffline || src.verificationLevel === 'unverified_reference';
    const key = src.canonicalRef.toLowerCase().replace(/'/g, '');
    if (seen.has(key)) continue;
    seen.add(key);

    const evidenceStatus =
      src.evidenceStatus ??
      resolveEvidenceStatus({
        retrievalOrigin: src.retrievalOrigin,
        verificationLevel: src.verificationLevel,
        isAnalogyExtension: src.isAnalogyExtension,
        directCaseMatch: src.directCaseMatch,
        sourceLayer: src.sourceLayer,
      });
    const rawTitle =
      src.displayTitleByLang?.[params.lang] || stripRefDebugTags(src.canonicalRef);
    const displayTitle =
      params.lang === 'ka'
        ? sanitizeGeorgianText(rawTitle, { allowEmpty: true }) || rawTitle
        : rawTitle;
    const verificationNote =
      params.lang === 'ka' && src.verificationNote
        ? sanitizeGeorgianText(src.verificationNote, { allowEmpty: true }) || undefined
        : src.verificationNote;

    out.push({
      sourceId: src.sourceId,
      index: out.length + 1,
      canonicalRef: src.canonicalRef,
      displayTitle,
      displayTitleByLang: src.displayTitleByLang,
      author: src.authorByLang?.[params.lang] || src.author,
      authorByLang: src.authorByLang,
      heRef: src.heRef,
      heAuthor: src.heAuthor,
      corpus: src.corpus,
      tradition: src.tradition,
      rulingKind: src.rulingKind,
      sourceLayer: src.sourceLayer,
      quoteType: 'paraphrase',
      heText: isUnverified ? undefined : src.heText,
      kaText: src.kaText,
      enText: src.enText,
      sourceUrl: isUnverified ? '' : src.sourceUrl,
      verified: !isUnverified,
      retrievalOrigin: src.retrievalOrigin,
      verificationLevel: isUnverified
        ? 'unverified_reference'
        : (src.verificationLevel ?? 'verified_primary_text'),
      evidenceStatus,
      verificationNote,
      pendingVerification: src.pendingVerification,
      isAnalogyExtension: Boolean(src.isAnalogyExtension),
      directCaseMatch: false,
      attributionVerified: !isUnverified && src.attributionVerified === true,
      conclusionVerified: false,
    });
  }

  return out;
}

// ---------------------------------------------------------------------------
// 10. Full Non-Streaming Engine Execution (used by Chavruta Live server controllers)
// ---------------------------------------------------------------------------
export interface EngineExecutionDeps {
  retrievalDeps?: RetrievalDeps | undefined;
  fallbackDeps?: EngineRetrievalFallbackDeps | undefined;
  generateText?: (params: {
    systemPrompt: string;
    question: string;
    history: TorahHistoryTurn[];
    provider: ResolvedTorahProvider;
    signal?: AbortSignal | undefined;
  }) => Promise<string>;
}

export async function executeTorahIntelligenceResearch(params: {
  question: string;
  lang: TorahAiLang;
  scope?: TorahTopicScope | undefined;
  mode?: TorahStudyMode | undefined;
  studyLevel?: TorahStudyLevel | undefined;
  history?: TorahHistoryTurn[] | undefined;
  provider: ResolvedTorahProvider;
  chavrutaRole?: ChavrutaAiRole | undefined;
  participantArguments?: ChavrutaParticipantArgument[] | undefined;
  activeFolioLabel?: string | undefined;
  runtimeEnv?: unknown;
  signal?: AbortSignal | undefined;
  onStatus?: (status: ChavrutaResearchStatus) => void;
  deps?: EngineExecutionDeps | undefined;
}): Promise<{
  plan: TorahResearchPlan;
  retrieval: RetrievalOutput;
  verifiedSources: RetrievedTorahSource[];
  answer: TorahStructuredAnswer;
  boardSources: ChavrutaResearchSource[];
}> {
  const scope = params.scope ?? 'halacha';
  const mode: TorahStudyMode =
    params.mode ??
    (params.chavrutaRole === 'teacher'
      ? 'teacher'
      : params.chavrutaRole === 'moderator'
        ? 'compare_opinions'
        : 'deep_study');
  const history = params.history ?? [];

  params.onStatus?.('planning');
  const plan = planResearch({
    question: params.question,
    mode,
    scope,
    history,
  });
  const retrievalQuery = buildEngineRetrievalQuery(params.question, mode, history);

  params.onStatus?.('retrieving');
  const retrieval = await retrieveEngineSourcesWithFallback({
    query: retrievalQuery,
    scope,
    lang: params.lang,
    maxSources: 10,
    provider: params.provider,
    geminiApiKey: params.provider.provider === 'gemini' ? params.provider.apiKey : undefined,
    runtimeEnv: params.runtimeEnv,
    signal: params.signal,
    retrievalDeps: params.deps?.retrievalDeps,
    deps: params.deps?.fallbackDeps,
  });

  const verifiedSources = verifyEngineSources(retrieval.sources);

  params.onStatus?.('analyzing');
  const systemPrompt = buildEngineSystemPrompt({
    lang: params.lang,
    scope,
    mode,
    studyLevel: params.studyLevel ?? 'intermediate',
    question: params.question,
    history,
    retrievedSources: verifiedSources,
    chavrutaRole: params.chavrutaRole,
    participantArguments: params.participantArguments,
    activeFolioLabel: params.activeFolioLabel,
  });

  let rawOutput = '';
  if (params.deps?.generateText) {
    rawOutput = await params.deps.generateText({
      systemPrompt,
      question: params.question,
      history,
      provider: params.provider,
      signal: params.signal,
    });
  } else {
    for await (const chunk of streamTorahAiResponse({
      provider: params.provider,
      systemPrompt,
      history,
      question: params.question,
      signal: params.signal,
    })) {
      rawOutput += chunk;
    }
  }

  params.onStatus?.('validating');
  const answer = validateEngineAnswer({
    rawOutput,
    retrievedSources: verifiedSources,
    lang: params.lang,
    mode,
    studyLevel: params.studyLevel ?? 'intermediate',
    question: params.question,
    history,
    provider: params.provider.provider,
    model: params.provider.model,
    pgvectorCount: retrieval.pgvectorCount,
    sefariaCount: retrieval.sefariaCount,
  });

  const boardSources = toChavrutaResearchSources({
    citations: answer.citations,
    retrievedSources: verifiedSources,
    lang: params.lang,
  });

  return {
    plan,
    retrieval,
    verifiedSources,
    answer,
    boardSources,
  };
}

// ---------------------------------------------------------------------------
// Independent 7-Criteria Participant Argument Evaluator (Zero Participant Bias)
// ---------------------------------------------------------------------------
const UNVERIFIED_AUTHORITY_MENTION_RE =
  /ორ\s+ლეციონ|იაბია\s+ომერ|იგროთ\s+მოშე|მინხათ\s+შლომო|ავნე\s+ნეზერ|ხელკათ\s+იაკოვ|or\s*le?tzion|ohr\s*le?tzion|yabia\s*omer|igrot\s*moshe|minchat\s*shlomo|avnei\s*nezer|chelkat\s*yaakov|אור\s+לציון|יביע\s+אומר|אגרות\s+משה|מנחת\s+שלמה|אבני\s+נזר|חלקת\s+יעקב/i;

const UNSUPPORTED_SWEEP_CLAIM_RE =
  /ყველა\s+(?:სეფარდ|აშკენაზ|პოსეკ)|ერთსულოვნად|უეჭველად\s+(?:თავისუფალია|ვალდებულია)|all\s+(?:sephardic|ashkenazic|authorities|poskim)|unanimous|definitely\s+(?:exempt|required)|כל\s+(?:הספרדים|האשכנזים|הפוסקים)|בוודאות\s+(?:פטור|חייב)/i;

const CONTRADICTION_NEGATION_RE =
  /არასოდეს|არ\s+სჭირდება|თავისუფალია|exempt|never\s+requires|פטור/i;

const OBLIGATION_KEYWORD_RE =
  /ტვილა|ტებილ|ვალდებულ|אסור|חייב|טבילה|must\s+immerse|obligated|required\s+to\s+immerse/i;

function normalizeMatch(raw: string): string {
  return raw.toLowerCase().replace(/['״׳".,;:!?()[\]{}–—-]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Independently evaluates a single participant's argument using the EXACT same
 * 7-criteria rubric and verified session sources — never trusting speaker identity,
 * never issuing opaque numeric scores.
 */
export function evaluateParticipantArgument(params: {
  argument: ChavrutaParticipantArgument;
  sources: ChavrutaResearchSource[];
  activeQuestion: string;
  lang: TorahAiLang;
  role: ChavrutaAiRole;
}): {
  status: ChavrutaArgumentStatus;
  criteria: ChavrutaArgumentCriteria;
  evaluationNote: string;
  supportingSourceIds: string[];
  contradictingSourceIds: string[];
  evaluatedByRole: ChavrutaAiRole;
  evaluatedAt: number;
} {
  const argText = params.argument.text;
  const normArg = normalizeMatch(argText);
  const citedRefs = params.argument.citedRefs.map((r) => normalizeMatch(r)).filter(Boolean);

  const verifiedPrimaryOrSecondary = params.sources.filter(
    (s) =>
      s.verified &&
      s.retrievalOrigin !== 'offline_reference' &&
      (s.evidenceStatus === 'VERIFIED_PRIMARY' || s.evidenceStatus === 'VERIFIED_SECONDARY'),
  );
  const unverifiedRefs = params.sources.filter(
    (s) =>
      s.retrievalOrigin === 'offline_reference' || s.evidenceStatus === 'UNVERIFIED_REFERENCE',
  );

  // Match argument against session sources by cited ref or explicit work title / ref overlap
  const matchedVerified: ChavrutaResearchSource[] = [];
  const matchedUnverified: ChavrutaResearchSource[] = [];

  const matchesSource = (s: ChavrutaResearchSource): boolean => {
    const hay = normalizeMatch(
      [s.canonicalRef, s.displayTitle, s.author ?? '', s.heRef ?? ''].join(' '),
    );
    const shortCanon = normalizeMatch(s.canonicalRef).split(' ').slice(0, 3).join(' ');
    if (citedRefs.some((cr) => cr.length >= 3 && (hay.includes(cr) || cr.includes(shortCanon)))) {
      return true;
    }
    const simanMatch = s.canonicalRef.match(/\b(\d{1,3}:\d{1,3}|\d{1,3}[ab])\b/);
    if (simanMatch && normArg.includes(simanMatch[1]!.toLowerCase())) return true;
    if (shortCanon.length >= 6 && normArg.includes(shortCanon)) return true;
    const titleWords = normalizeMatch(s.displayTitle)
      .split(' ')
      .filter((w) => w.length >= 4);
    const overlap = titleWords.filter((w) => normArg.includes(w)).length;
    return overlap >= 2;
  };

  for (const s of verifiedPrimaryOrSecondary) {
    if (matchesSource(s)) matchedVerified.push(s);
  }
  for (const s of unverifiedRefs) {
    if (matchesSource(s)) matchedUnverified.push(s);
  }

  const mentionsOfflineAuthority = UNVERIFIED_AUTHORITY_MENTION_RE.test(argText);
  const mentionsSweepingClaim = UNSUPPORTED_SWEEP_CLAIM_RE.test(argText);
  const hasAnyVerified = matchedVerified.length > 0;
  const hasOnlyUnverified = !hasAnyVerified && (matchedUnverified.length > 0 || mentionsOfflineAuthority);
  const hasExplicitCitationButNotInSession =
    citedRefs.length > 0 && !hasAnyVerified && matchedUnverified.length === 0;

  // Check for direct contradiction with a verified primary source in simple textual polarity cases
  const contradictingSourceIds: string[] = [];
  if (CONTRADICTION_NEGATION_RE.test(argText)) {
    for (const s of verifiedPrimaryOrSecondary) {
      const sourceBody = `${s.enText ?? ''} ${s.kaText ?? ''} ${s.heText ?? ''}`;
      if (
        s.evidenceStatus === 'VERIFIED_PRIMARY' &&
        s.directCaseMatch &&
        OBLIGATION_KEYWORD_RE.test(sourceBody)
      ) {
        contradictingSourceIds.push(s.sourceId);
      }
    }
  }

  const hasContradictingSource = contradictingSourceIds.length > 0;
  const hasDirectCaseVerified = matchedVerified.some((s) => s.directCaseMatch && !s.isAnalogyExtension);
  const usesUnverifiedAssumption =
    hasOnlyUnverified ||
    mentionsSweepingClaim ||
    hasExplicitCitationButNotInSession ||
    (!hasDirectCaseVerified && /თავისუფალია|ვალდებულია|exempt|definitely|בוודאות/i.test(argText));

  const sourceExists: boolean | 'uncertain' = hasAnyVerified
    ? true
    : hasOnlyUnverified || hasExplicitCitationButNotInSession
      ? 'uncertain'
      : false;

  const sourceAccurate: boolean | 'uncertain' = hasAnyVerified
    ? !mentionsSweepingClaim
    : hasOnlyUnverified
      ? 'uncertain'
      : false;

  const relevantToCase: boolean | 'uncertain' = hasDirectCaseVerified
    ? true
    : hasAnyVerified
      ? 'uncertain'
      : hasOnlyUnverified
        ? 'uncertain'
        : false;

  const authorPositionAccurate: boolean | 'uncertain' =
    hasAnyVerified && !hasContradictingSource && !mentionsSweepingClaim
      ? true
      : hasOnlyUnverified
        ? 'uncertain'
        : hasContradictingSource
          ? false
          : 'uncertain';

  const conclusionFollowsFromSource: boolean | 'uncertain' =
    hasDirectCaseVerified && !usesUnverifiedAssumption && !hasContradictingSource
      ? true
      : hasAnyVerified && !hasContradictingSource
        ? 'uncertain'
        : hasContradictingSource
          ? false
          : false;

  let status: ChavrutaArgumentStatus;
  if (hasContradictingSource) {
    status = 'contradicted';
  } else if (hasOnlyUnverified || hasExplicitCitationButNotInSession) {
    status = 'requires_verification';
  } else if (hasDirectCaseVerified && !usesUnverifiedAssumption) {
    status = 'supported';
  } else if (hasAnyVerified) {
    status = 'partially_supported';
  } else {
    status = 'unsupported';
  }

  const noteByLang: Record<ChavrutaArgumentStatus, Record<TorahAiLang, string>> = {
    supported: {
      ka: 'არგუმენტი ეყრდნობა დადასტურებულ პირდაპირ წყაროს და არ შეიცავს დაუდასტურებელ დასკვნას.',
      he: 'הטיעון נתמך במקור מאומת וישיר ללא הנחות בלתי מאומתות.',
      en: 'The argument is backed by a verified direct source without unverified leaps.',
    },
    partially_supported: {
      ka: 'მითითებული წყარო დადასტურებულია, თუმცა ის ზოგადია/ანალოგიაა ან აკლია პირდაპირი დასტური კონკრეტულ შემთხვევაზე.',
      he: 'המקור מאומת, אך הוא כללי/אנלוגי או שחסרה התאמה ישירה למקרה הספציפי.',
      en: 'The cited source is verified, but it is general/analogical or lacks direct confirmation for this exact case.',
    },
    requires_verification: {
      ka: 'არგუმენტი ეყრდნობა დაუდასტურებელ ან სესიაში გადაუმოწმებელ მითითებას; ბეჭდურ/პირველწყაროში გადამოწმების გარეშე დასკვნის საფუძველი ვერ გახდება.',
      he: 'הטיעון מסתמך על הפניה שלא אומתה מול מקור ראשוני; לא ניתן לבסס עליה מסקנה ללא בדיקת מקור.',
      en: 'The argument relies on an unverified reference or citation not confirmed in primary text; it cannot establish a ruling until verified.',
    },
    contradicted: {
      ka: 'არგუმენტში მოცემული მტკიცება ეწინააღმდეგება სესიაში დადასტურებულ პირდაპირ პირველწყაროს.',
      he: 'הטענה שבטיעון סותרת מקור ראשוני ישיר ומאומת בסשן.',
      en: 'The claim conflicts with a verified direct primary source in the session.',
    },
    unsupported: {
      ka: 'ამ არგუმენტს სესიაში არ მოეძებნება დადასტურებული წყარო; საჭიროა კონკრეტული გადამოწმებული მითითება.',
      he: 'לטיעון זה לא נמצא מקור מאומת בסשן; נדרשת הפניה מאומתת.',
      en: 'No verified source in the session supports this argument; a confirmed primary reference is required.',
    },
  };

  return {
    status,
    criteria: {
      sourceExists,
      sourceAccurate,
      relevantToCase,
      authorPositionAccurate,
      conclusionFollowsFromSource,
      usesUnverifiedAssumption,
      hasContradictingSource,
    },
    evaluationNote: noteByLang[status][params.lang],
    supportingSourceIds: matchedVerified.map((s) => s.sourceId),
    contradictingSourceIds,
    evaluatedByRole: params.role,
    evaluatedAt: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// 10-Point Structured Chavruta Final Report Builder
// ---------------------------------------------------------------------------
export function buildChavrutaFinalReport(params: {
  session: ChavrutaResearchSession;
  lang: TorahAiLang;
  generatedByName: string;
  now?: number;
}): ChavrutaResearchReport {
  const { session, lang } = params;
  const now = params.now ?? Date.now();

  // Group positions by participantId so every participant's voice appears separately
  const grouped = new Map<string, { participantId: string; participantName: string; arguments: string[] }>();
  for (const arg of session.participantArguments) {
    const existing = grouped.get(arg.participantId);
    if (existing) {
      existing.arguments.push(arg.text);
    } else {
      grouped.set(arg.participantId, {
        participantId: arg.participantId,
        participantName: arg.participantName,
        arguments: [arg.text],
      });
    }
  }

  const confirmedFacts = session.sources
    .filter((s) => s.verified && s.evidenceStatus === 'VERIFIED_PRIMARY')
    .map((s) =>
      lang === 'ka'
        ? `დადასტურებული პირველწყარო: ${s.displayTitle}`
        : lang === 'he'
          ? `מקור ראשוני מאומת: ${s.displayTitle}`
          : `Verified primary source: ${s.displayTitle}`,
    );

  const disputedOpinions: string[] = [];
  if (session.opinions?.sephardic) disputedOpinions.push(session.opinions.sephardic);
  if (session.opinions?.ashkenazi) disputedOpinions.push(session.opinions.ashkenazi);
  for (const e of session.opinions?.disputedEntries ?? []) {
    disputedOpinions.push(`${e.authority}: ${e.explanation}`);
  }

  const argumentEvaluations = session.participantArguments.map((arg) => {
    const fallbackEval =
      arg.status && arg.evaluationNote
        ? { status: arg.status, evaluationNote: arg.evaluationNote, criteria: arg.criteria }
        : evaluateParticipantArgument({
            argument: arg,
            sources: session.sources,
            activeQuestion: session.activeQuestion,
            lang,
            role: session.aiRole,
          });
    return {
      argumentId: arg.id,
      participantName: arg.participantName,
      text: arg.text,
      status: fallbackEval.status,
      evaluationNote: fallbackEval.evaluationNote,
      criteria: fallbackEval.criteria,
    };
  });

  const unresolvedIssues: string[] = [
    ...session.missingFacts,
    ...session.pendingVerifications,
    ...(session.unresolvedReason ? [session.unresolvedReason] : []),
  ];

  const isPractical =
    session.archetype === 'practical_halacha' || Boolean(session.practicalOutcome);
  const outcome = session.practicalOutcome;

  const practicalOutcomeDistinctions: ChavrutaPracticalDistinctions | undefined = isPractical
    ? {
        establishedObligation: outcome === 'required_with_bracha',
        requiredWithBracha: outcome === 'required_with_bracha',
        requiredWithoutBracha: outcome === 'stringent_without_bracha',
        stringencyMeasure: outcome === 'stringent_without_bracha',
        exempt: outcome === 'exempt',
        unresolved:
          !outcome || outcome === 'unresolved' || outcome === 'needs_clarification',
      }
    : undefined;

  const hasDirectPrimary = session.sources.some(
    (s) => s.verified && s.evidenceStatus === 'VERIFIED_PRIMARY' && s.directCaseMatch && !s.isAnalogyExtension,
  );

  const researchOutcome =
    outcome === 'unresolved' || (!hasDirectPrimary && isPractical)
      ? UNRESOLVED_CONCLUSIONS[lang]
      : session.aiComments[session.aiComments.length - 1]?.text.slice(0, 600) ||
        UNRESOLVED_CONCLUSIONS[lang];

  const nextSteps: string[] = [];
  if (session.pendingVerifications.length > 0) {
    nextSteps.push(
      lang === 'ka'
        ? 'გადაამოწმეთ დაუდასტურებელი მითითებები ბეჭდურ გამოცემებში.'
        : lang === 'he'
          ? 'בדוק את ההפניות הלא מאומתות במהדורה מודפסת.'
          : 'Verify pending references against printed editions.',
    );
  }
  if (session.missingFacts.length > 0) {
    nextSteps.push(
      lang === 'ka'
        ? 'დააზუსტეთ გამოტოვებული ფაქტობრივი დეტალები საბოლოო დასკვნისთვის.'
        : lang === 'he'
          ? 'ברר את הפרטים העובדתיים החסרים לפני מסקנה מעשית.'
          : 'Clarify missing factual variables before drawing a practical conclusion.',
    );
  }
  if (nextSteps.length === 0) {
    nextSteps.push(
      lang === 'ka'
        ? 'საჭიროების შემთხვევაში პრაქტიკული პსაკისთვის მიმართეთ კვალიფიციურ რაბინს.'
        : lang === 'he'
          ? 'לפסק מעשי סופי מומלץ להתייעץ עם רב מוסמך.'
          : 'Consult a qualified local rabbi/posek for a final practical ruling if needed.',
    );
  }

  return {
    id: `rpt_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    issue: session.activeQuestion || (lang === 'ka' ? 'არ არის მითითებული' : lang === 'he' ? 'לא צוין' : 'Unspecified'),
    participantPositions: Array.from(grouped.values()),
    sourcesUsed: session.sources.map((s) => ({
      sourceId: s.sourceId,
      displayTitle: s.displayTitle,
      canonicalRef: s.canonicalRef,
    })),
    sourceVerificationStatuses: session.sources.map((s) => ({
      sourceId: s.sourceId,
      displayTitle: s.displayTitle,
      evidenceStatus: s.evidenceStatus,
      verificationLevel: s.verificationLevel,
      verificationNote: s.verificationNote,
    })),
    confirmedFacts,
    disputedOpinions,
    argumentEvaluations,
    unresolvedIssues: Array.from(new Set(unresolvedIssues)),
    researchOutcome,
    practicalOutcome: isPractical ? (outcome ?? 'unresolved') : undefined,
    practicalOutcomeDistinctions,
    nextSteps,
    generatedAt: now,
    generatedByName: params.generatedByName,
  };
}
