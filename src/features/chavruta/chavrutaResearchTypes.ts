import type {
  TorahAiLang,
  TorahEvidenceStatus,
  TorahHistoryTurn,
  TorahPracticalOutcome,
  TorahTraditionComparison,
  TorahSourceVerificationLevel,
  TorahVerificationStatus,
} from '../torahAi/torahAiTypes';

export type ChavrutaAiRole = 'teacher' | 'moderator' | 'researcher';

export type ChavrutaResearchStatus =
  | 'idle'
  | 'planning'
  | 'retrieving'
  | 'analyzing'
  | 'validating'
  | 'ready'
  | 'error';

export type ChavrutaArgumentStatus =
  | 'supported'
  | 'partially_supported'
  | 'unsupported'
  | 'contradicted'
  | 'requires_verification';

export type ChavrutaQueryArchetype =
  | 'simple_fact'
  | 'source_verification'
  | 'practical_halacha'
  | 'comparative'
  | 'deep_sugya'
  | 'textual_study';

export type ChavrutaResearchDepth = 'concise' | 'layered' | 'full_research';

export interface ChavrutaArgumentCriteria {
  sourceExists: boolean | 'uncertain';
  sourceAccurate: boolean | 'uncertain';
  relevantToCase: boolean | 'uncertain';
  authorPositionAccurate: boolean | 'uncertain';
  conclusionFollowsFromSource: boolean | 'uncertain';
  usesUnverifiedAssumption: boolean;
  hasContradictingSource: boolean;
}

export interface ChavrutaParticipantArgument {
  id: string;
  participantId: string;
  participantName: string;
  text: string;
  citedRefs: string[];
  createdAt: number;
  status?: ChavrutaArgumentStatus | undefined;
  criteria?: ChavrutaArgumentCriteria | undefined;
  evaluationNote?: string | undefined;
  supportingSourceIds?: string[] | undefined;
  contradictingSourceIds?: string[] | undefined;
  evaluatedAt?: number | undefined;
  evaluatedByRole?: ChavrutaAiRole | undefined;
}

export interface ChavrutaResearchSource {
  sourceId: string;
  index: number;
  canonicalRef: string;
  displayTitle: string;
  displayTitleByLang?: Partial<Record<TorahAiLang, string>> | undefined;
  author?: string | undefined;
  authorByLang?: Partial<Record<TorahAiLang, string>> | undefined;
  heRef?: string | undefined;
  heAuthor?: string | undefined;
  corpus: string;
  tradition: 'sephardic' | 'ashkenazi' | 'general';
  rulingKind: string;
  sourceLayer?: 'original' | 'interpretation' | 'ai_explanation' | undefined;
  quoteType: 'direct' | 'paraphrase';
  heText?: string | undefined;
  kaText?: string | undefined;
  enText?: string | undefined;
  sourceUrl: string;
  verified: boolean;
  retrievalOrigin: 'pgvector' | 'sefaria' | 'offline_reference';
  verificationLevel: TorahSourceVerificationLevel;
  evidenceStatus: TorahEvidenceStatus;
  verificationNote?: string | undefined;
  pendingVerification?: string[] | undefined;
  isAnalogyExtension?: boolean | undefined;
  directCaseMatch?: boolean | undefined;
  attributionVerified?: boolean | undefined;
  conclusionVerified?: boolean | undefined;
}

export interface ChavrutaAiComment {
  id: string;
  role: ChavrutaAiRole;
  question: string;
  text: string;
  archetype?: ChavrutaQueryArchetype | undefined;
  depth?: ChavrutaResearchDepth | undefined;
  verificationStatus?: TorahVerificationStatus | undefined;
  practicalOutcome?: TorahPracticalOutcome | undefined;
  unresolvedReason?: string | undefined;
  sourceIds: string[];
  timestamp: number;
}

export interface ChavrutaPracticalDistinctions {
  establishedObligation: boolean;
  requiredWithBracha: boolean;
  requiredWithoutBracha: boolean;
  stringencyMeasure: boolean;
  exempt: boolean;
  unresolved: boolean;
}

export interface ChavrutaResearchReport {
  id: string;
  issue: string;
  participantPositions: Array<{
    participantId: string;
    participantName: string;
    arguments: string[];
  }>;
  sourcesUsed: Array<{
    sourceId: string;
    displayTitle: string;
    canonicalRef: string;
  }>;
  sourceVerificationStatuses: Array<{
    sourceId: string;
    displayTitle: string;
    evidenceStatus: TorahEvidenceStatus;
    verificationLevel: TorahSourceVerificationLevel;
    verificationNote?: string | undefined;
  }>;
  confirmedFacts: string[];
  disputedOpinions: string[];
  argumentEvaluations: Array<{
    argumentId: string;
    participantName: string;
    text: string;
    status: ChavrutaArgumentStatus;
    evaluationNote: string;
    criteria?: ChavrutaArgumentCriteria | undefined;
  }>;
  unresolvedIssues: string[];
  researchOutcome: string;
  practicalOutcome?: TorahPracticalOutcome | undefined;
  practicalOutcomeDistinctions?: ChavrutaPracticalDistinctions | undefined;
  nextSteps: string[];
  generatedAt: number;
  generatedByName: string;
}

export interface ChavrutaResearchSession {
  sessionId: string;
  aiRole: ChavrutaAiRole;
  status: ChavrutaResearchStatus;
  activeQuestion: string;
  archetype?: ChavrutaQueryArchetype | undefined;
  depth?: ChavrutaResearchDepth | undefined;
  sources: ChavrutaResearchSource[];
  opinions?: TorahTraditionComparison | undefined;
  participantArguments: ChavrutaParticipantArgument[];
  aiComments: ChavrutaAiComment[];
  history: TorahHistoryTurn[];
  missingFacts: string[];
  pendingVerifications: string[];
  unresolvedReason?: string | undefined;
  practicalOutcome?: TorahPracticalOutcome | undefined;
  nextStep?: string | undefined;
  errorMessage?: string | undefined;
  report?: ChavrutaResearchReport | null | undefined;
  updatedAt: number;
  version: number;
}

export const MAX_RESEARCH_SOURCES = 12;
export const MAX_RESEARCH_ARGUMENTS = 30;
export const MAX_RESEARCH_AI_COMMENTS = 20;
export const MAX_RESEARCH_HISTORY = 16;

const ALLOWED_AI_ROLES = new Set<ChavrutaAiRole>(['teacher', 'moderator', 'researcher']);
const ALLOWED_STATUSES = new Set<ChavrutaResearchStatus>([
  'idle',
  'planning',
  'retrieving',
  'analyzing',
  'validating',
  'ready',
  'error',
]);
const ALLOWED_ARG_STATUSES = new Set<ChavrutaArgumentStatus>([
  'supported',
  'partially_supported',
  'unsupported',
  'contradicted',
  'requires_verification',
]);
const ALLOWED_EVIDENCE_STATUSES = new Set<TorahEvidenceStatus>([
  'VERIFIED_PRIMARY',
  'VERIFIED_SECONDARY',
  'VERIFIED_EDITORIAL_SUMMARY',
  'UNVERIFIED_REFERENCE',
  'ANALOGY_ONLY',
  'UNSUPPORTED',
]);

function stripCtrl(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    out += code <= 0x1f && code !== 0x0a ? ' ' : code === 0x7f ? ' ' : raw[i]!;
  }
  return out;
}

export function sanitizeAiRole(raw: unknown): ChavrutaAiRole | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase() as ChavrutaAiRole;
  return ALLOWED_AI_ROLES.has(clean) ? clean : null;
}

export function sanitizeResearchQuestion(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return stripCtrl(raw).replace(/\s+/g, ' ').trim().slice(0, 2000);
}

export function sanitizeArgumentText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return stripCtrl(raw).replace(/\s+/g, ' ').trim().slice(0, 1400);
}

export function sanitizeCitedRefs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw.slice(0, 8)) {
    if (typeof item !== 'string') continue;
    const clean = stripCtrl(item).replace(/\s+/g, ' ').trim().slice(0, 160);
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

export function makeResearchSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `crs_${Date.now().toString(36)}_${rand}`;
}

export function createEmptyResearchSession(
  sessionId = makeResearchSessionId(),
  now = Date.now(),
): ChavrutaResearchSession {
  return {
    sessionId,
    aiRole: 'researcher',
    status: 'idle',
    activeQuestion: '',
    sources: [],
    participantArguments: [],
    aiComments: [],
    history: [],
    missingFacts: [],
    pendingVerifications: [],
    report: null,
    updatedAt: now,
    version: 1,
  };
}

function sanitizeSourceRecord(raw: unknown): ChavrutaResearchSource | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const sourceId = typeof r['sourceId'] === 'string' ? r['sourceId'].trim().slice(0, 24) : '';
  const canonicalRef = typeof r['canonicalRef'] === 'string' ? r['canonicalRef'].trim().slice(0, 220) : '';
  if (!sourceId || !canonicalRef) return null;

  const evRaw = typeof r['evidenceStatus'] === 'string' ? (r['evidenceStatus'] as TorahEvidenceStatus) : 'UNVERIFIED_REFERENCE';
  const evidenceStatus = ALLOWED_EVIDENCE_STATUSES.has(evRaw) ? evRaw : 'UNVERIFIED_REFERENCE';
  const retrievalOrigin =
    r['retrievalOrigin'] === 'pgvector' || r['retrievalOrigin'] === 'sefaria'
      ? r['retrievalOrigin']
      : 'offline_reference';
  const verificationLevel: TorahSourceVerificationLevel =
    retrievalOrigin === 'offline_reference' || r['verificationLevel'] === 'unverified_reference'
      ? 'unverified_reference'
      : r['verificationLevel'] === 'verified_editorial_summary'
        ? 'verified_editorial_summary'
        : 'verified_primary_text';
  const isUnverified = retrievalOrigin === 'offline_reference' || verificationLevel === 'unverified_reference';

  const sourceUrlRaw = typeof r['sourceUrl'] === 'string' ? r['sourceUrl'].trim() : '';
  const safeUrl =
    !isUnverified && /^https:\/\/(?:www\.)?sefaria\.org\//i.test(sourceUrlRaw)
      ? sourceUrlRaw
      : '';

  return {
    sourceId,
    index: typeof r['index'] === 'number' && Number.isFinite(r['index']) ? r['index'] : 1,
    canonicalRef,
    displayTitle:
      typeof r['displayTitle'] === 'string' && r['displayTitle'].trim()
        ? r['displayTitle'].trim().slice(0, 240)
        : canonicalRef,
    displayTitleByLang:
      r['displayTitleByLang'] && typeof r['displayTitleByLang'] === 'object'
        ? (r['displayTitleByLang'] as Partial<Record<TorahAiLang, string>>)
        : undefined,
    author: typeof r['author'] === 'string' ? r['author'].trim().slice(0, 140) : undefined,
    authorByLang:
      r['authorByLang'] && typeof r['authorByLang'] === 'object'
        ? (r['authorByLang'] as Partial<Record<TorahAiLang, string>>)
        : undefined,
    heRef: typeof r['heRef'] === 'string' ? r['heRef'].trim().slice(0, 220) : undefined,
    heAuthor: typeof r['heAuthor'] === 'string' ? r['heAuthor'].trim().slice(0, 140) : undefined,
    corpus: typeof r['corpus'] === 'string' ? r['corpus'].trim().slice(0, 40) : 'halacha',
    tradition:
      r['tradition'] === 'sephardic' || r['tradition'] === 'ashkenazi'
        ? r['tradition']
        : 'general',
    rulingKind: typeof r['rulingKind'] === 'string' ? r['rulingKind'].trim().slice(0, 40) : 'commentary',
    sourceLayer:
      r['sourceLayer'] === 'original' ||
      r['sourceLayer'] === 'interpretation' ||
      r['sourceLayer'] === 'ai_explanation'
        ? r['sourceLayer']
        : undefined,
    quoteType: r['quoteType'] === 'direct' ? 'direct' : 'paraphrase',
    heText: !isUnverified && typeof r['heText'] === 'string' ? r['heText'].slice(0, 1600) : undefined,
    kaText: typeof r['kaText'] === 'string' ? r['kaText'].slice(0, 1200) : undefined,
    enText: typeof r['enText'] === 'string' ? r['enText'].slice(0, 1200) : undefined,
    sourceUrl: safeUrl,
    verified: !isUnverified && Boolean(r['verified']),
    retrievalOrigin,
    verificationLevel,
    evidenceStatus: isUnverified ? 'UNVERIFIED_REFERENCE' : evidenceStatus,
    verificationNote:
      typeof r['verificationNote'] === 'string' ? r['verificationNote'].slice(0, 420) : undefined,
    pendingVerification: Array.isArray(r['pendingVerification'])
      ? (r['pendingVerification'] as unknown[])
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 6)
      : undefined,
    isAnalogyExtension: Boolean(r['isAnalogyExtension']),
    directCaseMatch: isUnverified ? false : Boolean(r['directCaseMatch']),
    attributionVerified: isUnverified ? false : Boolean(r['attributionVerified']),
    conclusionVerified: isUnverified ? false : Boolean(r['conclusionVerified']),
  };
}

function sanitizeArgumentRecord(raw: unknown): ChavrutaParticipantArgument | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r['id'] === 'string' ? r['id'].trim().slice(0, 80) : '';
  const participantId = typeof r['participantId'] === 'string' ? r['participantId'].trim().slice(0, 80) : '';
  const participantName = typeof r['participantName'] === 'string' ? r['participantName'].trim().slice(0, 60) : '';
  const text = sanitizeArgumentText(r['text']);
  if (!id || !participantId || !text) return null;

  const rawStatus = typeof r['status'] === 'string' ? (r['status'] as ChavrutaArgumentStatus) : undefined;
  const status = rawStatus && ALLOWED_ARG_STATUSES.has(rawStatus) ? rawStatus : undefined;
  const evaluatedByRole = sanitizeAiRole(r['evaluatedByRole']) ?? undefined;

  return {
    id,
    participantId,
    participantName: participantName || 'Participant',
    text,
    citedRefs: sanitizeCitedRefs(r['citedRefs']),
    createdAt: typeof r['createdAt'] === 'number' && Number.isFinite(r['createdAt']) ? r['createdAt'] : Date.now(),
    status,
    criteria:
      r['criteria'] && typeof r['criteria'] === 'object' && !Array.isArray(r['criteria'])
        ? (r['criteria'] as ChavrutaArgumentCriteria)
        : undefined,
    evaluationNote:
      typeof r['evaluationNote'] === 'string' ? r['evaluationNote'].slice(0, 1000) : undefined,
    supportingSourceIds: Array.isArray(r['supportingSourceIds'])
      ? (r['supportingSourceIds'] as unknown[])
          .filter((x): x is string => typeof x === 'string')
          .slice(0, 8)
      : undefined,
    contradictingSourceIds: Array.isArray(r['contradictingSourceIds'])
      ? (r['contradictingSourceIds'] as unknown[])
          .filter((x): x is string => typeof x === 'string')
          .slice(0, 8)
      : undefined,
    evaluatedAt:
      typeof r['evaluatedAt'] === 'number' && Number.isFinite(r['evaluatedAt']) ? r['evaluatedAt'] : undefined,
    evaluatedByRole,
  };
}

/**
 * Safely hydrates & clamps a persisted ChavrutaResearchSession from Durable Object storage
 * or Supabase `rabbi_state._researchSession` JSONB. Never throws on malformed input.
 */
export function sanitizeResearchSession(raw: unknown): ChavrutaResearchSession | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const sessionId =
    typeof r['sessionId'] === 'string' && r['sessionId'].trim()
      ? r['sessionId'].trim().slice(0, 80)
      : makeResearchSessionId();
  const aiRole = sanitizeAiRole(r['aiRole']) ?? 'researcher';
  const rawStatus = typeof r['status'] === 'string' ? (r['status'] as ChavrutaResearchStatus) : 'idle';
  // If a process crashed mid-flight, recover cleanly to idle or ready instead of leaving stuck spinners.
  const status: ChavrutaResearchStatus =
    ALLOWED_STATUSES.has(rawStatus) &&
    rawStatus !== 'planning' &&
    rawStatus !== 'retrieving' &&
    rawStatus !== 'analyzing' &&
    rawStatus !== 'validating'
      ? rawStatus
      : 'idle';

  const sources = Array.isArray(r['sources'])
    ? r['sources']
        .map(sanitizeSourceRecord)
        .filter((s): s is ChavrutaResearchSource => Boolean(s))
        .slice(0, MAX_RESEARCH_SOURCES)
    : [];

  const participantArguments = Array.isArray(r['participantArguments'])
    ? r['participantArguments']
        .map(sanitizeArgumentRecord)
        .filter((a): a is ChavrutaParticipantArgument => Boolean(a))
        .slice(-MAX_RESEARCH_ARGUMENTS)
    : [];

  const aiComments: ChavrutaAiComment[] = Array.isArray(r['aiComments'])
    ? (r['aiComments'] as unknown[])
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && !Array.isArray(c)))
        .map((c): ChavrutaAiComment | null => {
          const id = typeof c['id'] === 'string' ? c['id'].trim().slice(0, 80) : '';
          const text = typeof c['text'] === 'string' ? c['text'].trim().slice(0, 4000) : '';
          if (!id || !text) return null;
          return {
            id,
            role: sanitizeAiRole(c['role']) ?? 'researcher',
            question: typeof c['question'] === 'string' ? c['question'].slice(0, 1200) : '',
            text,
            archetype:
              typeof c['archetype'] === 'string'
                ? (c['archetype'] as ChavrutaQueryArchetype)
                : undefined,
            depth:
              typeof c['depth'] === 'string'
                ? (c['depth'] as ChavrutaResearchDepth)
                : undefined,
            verificationStatus:
              c['verificationStatus'] === 'verified' ||
              c['verificationStatus'] === 'partial' ||
              c['verificationStatus'] === 'insufficient'
                ? c['verificationStatus']
                : undefined,
            practicalOutcome:
              typeof c['practicalOutcome'] === 'string'
                ? (c['practicalOutcome'] as TorahPracticalOutcome)
                : undefined,
            unresolvedReason:
              typeof c['unresolvedReason'] === 'string' ? c['unresolvedReason'].slice(0, 800) : undefined,
            sourceIds: Array.isArray(c['sourceIds'])
              ? (c['sourceIds'] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 12)
              : [],
            timestamp:
              typeof c['timestamp'] === 'number' && Number.isFinite(c['timestamp'])
                ? c['timestamp']
                : Date.now(),
          };
        })
        .filter((c): c is ChavrutaAiComment => Boolean(c))
        .slice(-MAX_RESEARCH_AI_COMMENTS)
    : [];

  const history: TorahHistoryTurn[] = Array.isArray(r['history'])
    ? (r['history'] as unknown[])
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && !Array.isArray(t)))
        .map((t): TorahHistoryTurn | null => {
          const role = t['role'] === 'assistant' ? 'assistant' : t['role'] === 'user' ? 'user' : null;
          const content = typeof t['content'] === 'string' ? t['content'].trim().slice(0, 2200) : '';
          return role && content ? { role, content } : null;
        })
        .filter((t): t is TorahHistoryTurn => Boolean(t))
        .slice(-MAX_RESEARCH_HISTORY)
    : [];

  return {
    sessionId,
    aiRole,
    status: status === 'idle' && aiComments.length > 0 ? 'ready' : status,
    activeQuestion: sanitizeResearchQuestion(r['activeQuestion']),
    archetype:
      typeof r['archetype'] === 'string' ? (r['archetype'] as ChavrutaQueryArchetype) : undefined,
    depth: typeof r['depth'] === 'string' ? (r['depth'] as ChavrutaResearchDepth) : undefined,
    sources,
    opinions:
      r['opinions'] && typeof r['opinions'] === 'object' && !Array.isArray(r['opinions'])
        ? (r['opinions'] as TorahTraditionComparison)
        : undefined,
    participantArguments,
    aiComments,
    history,
    missingFacts: Array.isArray(r['missingFacts'])
      ? (r['missingFacts'] as unknown[])
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 10)
      : [],
    pendingVerifications: Array.isArray(r['pendingVerifications'])
      ? (r['pendingVerifications'] as unknown[])
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 12)
      : [],
    unresolvedReason:
      typeof r['unresolvedReason'] === 'string' ? r['unresolvedReason'].slice(0, 800) : undefined,
    practicalOutcome:
      typeof r['practicalOutcome'] === 'string'
        ? (r['practicalOutcome'] as TorahPracticalOutcome)
        : undefined,
    nextStep: typeof r['nextStep'] === 'string' ? r['nextStep'].slice(0, 420) : undefined,
    errorMessage: typeof r['errorMessage'] === 'string' ? r['errorMessage'].slice(0, 420) : undefined,
    report:
      r['report'] && typeof r['report'] === 'object' && !Array.isArray(r['report'])
        ? (r['report'] as ChavrutaResearchReport)
        : null,
    updatedAt:
      typeof r['updatedAt'] === 'number' && Number.isFinite(r['updatedAt'])
        ? r['updatedAt']
        : Date.now(),
    version:
      typeof r['version'] === 'number' && Number.isFinite(r['version']) && r['version'] >= 1
        ? Math.floor(r['version'])
        : 1,
  };
}
