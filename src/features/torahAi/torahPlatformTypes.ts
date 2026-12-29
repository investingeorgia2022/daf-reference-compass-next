import type { TorahAiLang, TorahStudyLevel, TorahStudyMode, TorahTopicScope } from './torahAiTypes';

export type TorahPlatformRole = 'user' | 'moderator' | 'admin';
export type TorahPlanTier = 'guest' | 'free' | 'premium' | 'scholar';
export type TorahSubscriptionPlan = 'free' | 'premium' | 'scholar';
export type TorahSubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'inactive';
export type TorahBillingProvider = 'none' | 'stripe' | 'paddle' | 'manual';
export type TorahQuotaExhaustionAction = 'block' | 'fallback_lite' | 'notice';
export type TorahContentKind = 'daily_halacha' | 'topic' | 'featured' | 'translation';
export type TorahContentVerificationStatus = 'unverified' | 'pending_review' | 'verified';

export interface TorahTierQuotaLimits {
  dailyQuestions: number;
  monthlyQuestions: number;
  dailyTeacherLessons: number;
  dailyHalachot: number;
  dailyDeepStudy: number;
}

export interface TorahPlatformSettings {
  defaultProvider: 'gemini' | 'openai';
  fallbackProvider: 'none' | 'gemini' | 'openai';
  geminiEnabled: boolean;
  openaiEnabled: boolean;
  geminiModel: string;
  openaiModel: string;
  requestTimeoutMs: number;
  maxRetries: number;
  exhaustionAction: TorahQuotaExhaustionAction;
  quotas: Record<TorahPlanTier, TorahTierQuotaLimits>;
  updatedAt?: string | undefined;
}

export interface TorahEntitlements {
  plan: TorahSubscriptionPlan;
  maxHistoryDays: number;
  allowDeepStudy: boolean;
  allowCompareOpinions: boolean;
  allowAdvancedModels: boolean;
  allowExport: boolean;
  quotas: TorahTierQuotaLimits;
}

export interface TorahSubscriptionRecord {
  plan: TorahSubscriptionPlan;
  status: TorahSubscriptionStatus;
  billingProvider: TorahBillingProvider;
  currentPeriodEnd?: string | null | undefined;
  paymentsConfigured: boolean;
  entitlements: TorahEntitlements;
}

export interface TorahUserPreferences {
  uiLang: TorahAiLang;
  studyLevel: TorahStudyLevel;
  defaultScope: TorahTopicScope;
  updatedAt?: string | undefined;
}

export interface TorahUsageCounterSummary {
  plan: TorahPlanTier;
  enforcementScope: 'supabase_shared' | 'isolate_memory';
  dailyQuestions: number;
  monthlyQuestions: number;
  dailyTeacherLessons: number;
  dailyHalachot: number;
  dailyDeepStudy: number;
  promptTokens: number | null;
  completionTokens: number | null;
  limits: TorahTierQuotaLimits;
  remainingDailyQuestions: number;
  remainingMonthlyQuestions: number;
}

export interface TorahCuratedContentItem {
  id: string;
  lessonKey: string;
  kind: TorahContentKind;
  titleKa: string;
  titleHe: string;
  titleEn: string;
  summaryKa: string;
  summaryHe: string;
  summaryEn: string;
  canonicalRefs: string[];
  verificationStatus: TorahContentVerificationStatus;
  featured: boolean;
  sortOrder: number;
  reviewNote?: string | null | undefined;
  reviewedAt?: string | null | undefined;
  updatedAt: string;
}

export interface TorahProviderHealthSnapshot {
  provider: 'gemini' | 'openai';
  configured: boolean;
  enabled: boolean;
  model: string;
  requests24h: number | null;
  errors24h: number | null;
  timeouts24h: number | null;
  avgLatencyMs: number | null;
}

export type TorahAdminQueryStatus =
  | 'ok'
  | 'empty'
  | 'missing_table'
  | 'permission_error'
  | 'not_configured'
  | 'temporary_error';

export type TorahAdminDiagnosticKey =
  | 'usageEvents'
  | 'auditLog'
  | 'studyEvents'
  | 'chavrutaDiscussions'
  | 'chavrutaRooms';

export interface TorahAdminQueryDiagnostic {
  key: TorahAdminDiagnosticKey;
  status: TorahAdminQueryStatus;
  rowCount: number | null;
}

export type TorahAdminDiagnosticsMap = Record<TorahAdminDiagnosticKey, TorahAdminQueryDiagnostic>;

export interface TorahAdminDashboardStats {
  dataSource: 'supabase' | 'runtime_only';
  migrationRequired: boolean;
  diagnostics: TorahAdminDiagnosticsMap;
  registeredUsers: number | null;
  activeUsers24h: number | null;
  guestRequests24h: number | null;
  aiRequests24h: number | null;
  teacherLessons24h: number | null;
  dailyHalachot24h: number | null;
  deepStudy24h: number | null;
  quotaBlocked24h: number | null;
  learningEvents24h: number | null;
  chavrutaRoomsActive: number | null;
  chavrutaDiscussionsSaved: number | null;
  promptTokens24h: number | null;
  completionTokens24h: number | null;
  costEstimateAvailable: false;
  providers: TorahProviderHealthSnapshot[];
  supabaseConfigured: boolean;
  serviceRoleConfigured: boolean;
  livekitConfigured: boolean;
  paymentsConfigured: boolean;
  rateLimitScope: 'supabase_shared' | 'isolate_memory';
  generatedAt: string;
}

export interface TorahUsageEventSummary {
  id: string;
  requestId: string;
  mode: TorahStudyMode | string;
  provider: 'gemini' | 'openai' | 'cloudflare' | 'none';
  model: string | null;
  status: 'ok' | 'error' | 'timeout' | 'quota_blocked';
  latencyMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  errorCode: string | null;
  createdAt: string;
}

export interface TorahAdminAuditEntry {
  id: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string | null;
  createdAt: string;
}

export type TorahDiagnosticHealth = 'healthy' | 'warning' | 'blocked' | 'unavailable';

export interface TorahEnvPresenceItem {
  name: string;
  scope: 'server' | 'client' | 'public';
  present: boolean;
  required: boolean;
}

export interface TorahTableDiagnosticItem {
  name: string;
  visibility: 'public' | 'private';
  status: TorahAdminQueryStatus;
  rlsEnabled: boolean | null;
  rowCount: number | null;
  health: TorahDiagnosticHealth;
}

export interface TorahProviderDiagnosticItem {
  provider: 'gemini' | 'openai';
  configured: boolean;
  enabled: boolean;
  model: string;
  status: TorahDiagnosticHealth;
  errorCategory: 'none' | 'missing_key' | 'disabled';
}

export interface TorahAdminDiagnosticsReport {
  generatedAt: string;
  overallStatus: TorahDiagnosticHealth;
  environment: {
    supabaseUrl: string | null;
    supabaseProjectRef: string | null;
    classification: 'production' | 'preview' | 'unknown';
    hostingRuntime: string;
    envPresence: TorahEnvPresenceItem[];
    status: TorahDiagnosticHealth;
  };
  database: {
    tables: TorahTableDiagnosticItem[];
    matchTorahSourcesRpc: {
      available: boolean;
      status: TorahAdminQueryStatus;
      health: TorahDiagnosticHealth;
    };
    rlsSummary: {
      verifiedBlockedCount: number;
      privateTableCount: number;
      status: TorahDiagnosticHealth;
    };
    status: TorahDiagnosticHealth;
  };
  aiProviders: {
    defaultProvider: 'gemini' | 'openai';
    fallbackProvider: 'none' | 'gemini' | 'openai';
    providers: TorahProviderDiagnosticItem[];
    status: TorahDiagnosticHealth;
  };
  realtime: {
    livekitConfigured: boolean;
    livekitStatus: TorahDiagnosticHealth;
    ttsConfigured: boolean;
    ttsStatus: TorahDiagnosticHealth;
    chavrutaRoomsStatus: TorahDiagnosticHealth;
    chavrutaRoomsActive: number | null;
    status: TorahDiagnosticHealth;
  };
  auth: {
    adminAuthorized: boolean;
    authMode: 'env_allowlist' | 'supabase_role' | 'admin_key';
    adminEndpointStatus: TorahDiagnosticHealth;
    sessionEndpointStatus: TorahDiagnosticHealth;
    status: TorahDiagnosticHealth;
  };
}

