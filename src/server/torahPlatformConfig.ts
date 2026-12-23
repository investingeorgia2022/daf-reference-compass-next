import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  TorahAdminAuditEntry,
  TorahAdminDashboardStats,
  TorahContentKind,
  TorahContentVerificationStatus,
  TorahCuratedContentItem,
  TorahEntitlements,
  TorahPlanTier,
  TorahPlatformRole,
  TorahPlatformSettings,
  TorahQuotaExhaustionAction,
  TorahSubscriptionPlan,
  TorahSubscriptionRecord,
  TorahSubscriptionStatus,
  TorahTierQuotaLimits,
  TorahUsageCounterSummary,
} from '../features/torahAi/torahPlatformTypes';
import type { TorahStudyMode } from '../features/torahAi/torahAiTypes';
import { readTorahEnv, verifyTorahBearerUser } from './torahAiAuth';

const MODEL_RE = /^[a-zA-Z0-9._-]{3,80}$/;

const DEFAULT_QUOTAS: Record<TorahPlanTier, TorahTierQuotaLimits> = {
  guest: {
    dailyQuestions: 10,
    monthlyQuestions: 60,
    dailyTeacherLessons: 3,
    dailyHalachot: 5,
    dailyDeepStudy: 2,
  },
  free: {
    dailyQuestions: 25,
    monthlyQuestions: 300,
    dailyTeacherLessons: 8,
    dailyHalachot: 10,
    dailyDeepStudy: 5,
  },
  premium: {
    dailyQuestions: 150,
    monthlyQuestions: 2500,
    dailyTeacherLessons: 50,
    dailyHalachot: 50,
    dailyDeepStudy: 40,
  },
  scholar: {
    dailyQuestions: 500,
    monthlyQuestions: 10000,
    dailyTeacherLessons: 200,
    dailyHalachot: 200,
    dailyDeepStudy: 150,
  },
};

export function getDefaultPlatformSettings(): TorahPlatformSettings {
  return {
    defaultProvider: 'gemini',
    fallbackProvider: 'openai',
    geminiEnabled: true,
    openaiEnabled: true,
    geminiModel: 'gemini-flash-latest',
    openaiModel: 'gpt-4o-mini',
    requestTimeoutMs: 45_000,
    maxRetries: 1,
    exhaustionAction: 'block',
    quotas: {
      guest: { ...DEFAULT_QUOTAS.guest },
      free: { ...DEFAULT_QUOTAS.free },
      premium: { ...DEFAULT_QUOTAS.premium },
      scholar: { ...DEFAULT_QUOTAS.scholar },
    },
  };
}

/**
 * Resolves effective server-side entitlements for a subscription record.
 * Inactive, canceled, or past-due subscriptions strictly fall back to `free`.
 */
export function resolveUserEntitlements(
  plan: TorahSubscriptionPlan,
  status: TorahSubscriptionStatus,
  quotas: Record<TorahPlanTier, TorahTierQuotaLimits> = DEFAULT_QUOTAS,
): TorahEntitlements {
  const effectivePlan: TorahSubscriptionPlan =
    status === 'active' || status === 'trialing' ? plan : 'free';
  return {
    plan: effectivePlan,
    maxHistoryDays: effectivePlan === 'scholar' ? 3650 : effectivePlan === 'premium' ? 365 : 30,
    allowDeepStudy: true,
    allowCompareOpinions: true,
    allowAdvancedModels: effectivePlan !== 'free',
    allowExport: true,
    quotas: { ...(quotas[effectivePlan] ?? DEFAULT_QUOTAS.free) },
  };
}

export function createTorahRequestTraceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tr-${crypto.randomUUID()}`;
  }
  return `tr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Timing-safe string comparison preventing secret timing leaks. */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function createServiceRoleClient(runtimeEnv?: unknown): SupabaseClient | null {
  const url =
    readTorahEnv('SUPABASE_URL', runtimeEnv) || readTorahEnv('VITE_SUPABASE_URL', runtimeEnv);
  const serviceKey = readTorahEnv('SUPABASE_SERVICE_ROLE_KEY', runtimeEnv);
  if (!url || !serviceKey) return null;
  return createClient(url.replace(/\/+$/, ''), serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function parseCsvEnv(raw: string): Set<string> {
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export interface VerifiedTorahAdmin {
  actorUserId: string | null;
  actorLabel: string;
  role: TorahPlatformRole;
  authMode: 'supabase_role' | 'env_allowlist' | 'admin_key';
}

/**
 * Strictly enforces server-side admin authorization via one of:
 * 1. Dedicated `x-torah-admin-key` matching `TORAH_ADMIN_KEY` (or `CHAVRUTA_ADMIN_KEY`) using constant-time equality.
 * 2. Verified Supabase Bearer JWT whose user_id is in `TORAH_ADMIN_USER_IDS`,
 *    whose verified email is in `TORAH_ADMIN_EMAILS`, or whose `torah_user_roles` row is `'admin'`.
 * Never trusts client-provided role headers or flags.
 */
export async function verifyTorahAdmin(
  request: Request,
  runtimeEnv?: unknown,
): Promise<
  | { ok: true; admin: VerifiedTorahAdmin }
  | { ok: false; status: 401 | 403 | 503; code: string; message: string }
> {
  const configuredKey =
    readTorahEnv('TORAH_ADMIN_KEY', runtimeEnv) || readTorahEnv('CHAVRUTA_ADMIN_KEY', runtimeEnv);
  const providedKey = (request.headers.get('x-torah-admin-key') || '').trim();
  if (providedKey) {
    if (configuredKey && constantTimeEqual(providedKey, configuredKey)) {
      return {
        ok: true,
        admin: {
          actorUserId: null,
          actorLabel: 'admin-key',
          role: 'admin',
          authMode: 'admin_key',
        },
      };
    }
    return {
      ok: false,
      status: 403,
      code: 'admin_forbidden',
      message: 'Invalid administrator credentials.',
    };
  }

  const adminUserIds = parseCsvEnv(readTorahEnv('TORAH_ADMIN_USER_IDS', runtimeEnv));
  const adminEmails = parseCsvEnv(readTorahEnv('TORAH_ADMIN_EMAILS', runtimeEnv));

  const authHeader = (request.headers.get('authorization') || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    if (!configuredKey && adminUserIds.size === 0 && adminEmails.size === 0) {
      return {
        ok: false,
        status: 503,
        code: 'admin_not_configured',
        message:
          'Admin authorization is not configured. Set TORAH_ADMIN_EMAILS, TORAH_ADMIN_USER_IDS, or TORAH_ADMIN_KEY.',
      };
    }
    return {
      ok: false,
      status: 401,
      code: 'unauthorized',
      message: 'Administrator sign-in required.',
    };
  }

  const verified = await verifyTorahBearerUser(request, runtimeEnv);
  if (!verified.ok) {
    return { ok: false, status: verified.status, code: verified.code, message: verified.message };
  }

  const { userId, supabase, token } = verified.user;

  if (adminUserIds.has(userId.toLowerCase())) {
    return {
      ok: true,
      admin: {
        actorUserId: userId,
        actorLabel: userId.slice(0, 8),
        role: 'admin',
        authMode: 'env_allowlist',
      },
    };
  }

  try {
    const { data: userData } = await supabase.auth.getUser(token);
    const email = (userData?.user?.email || '').trim().toLowerCase();
    if (email && adminEmails.has(email)) {
      return {
        ok: true,
        admin: {
          actorUserId: userId,
          actorLabel: email,
          role: 'admin',
          authMode: 'env_allowlist',
        },
      };
    }
  } catch {
    // Continue to role table check
  }

  try {
    const { data: roleRow } = await supabase
      .from('torah_user_roles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();
    if (roleRow?.role === 'admin') {
      return {
        ok: true,
        admin: {
          actorUserId: userId,
          actorLabel: userId.slice(0, 8),
          role: 'admin',
          authMode: 'supabase_role',
        },
      };
    }
  } catch {
    // Role table may not be migrated yet
  }

  return {
    ok: false,
    status: 403,
    code: 'admin_forbidden',
    message: 'Your account does not have administrator permissions.',
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

function sanitizeQuotaTier(raw: unknown, fallback: TorahTierQuotaLimits): TorahTierQuotaLimits {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...fallback };
  const rec = raw as Record<string, unknown>;
  return {
    dailyQuestions: clampInt(rec['dailyQuestions'], 0, 50_000, fallback.dailyQuestions),
    monthlyQuestions: clampInt(rec['monthlyQuestions'], 0, 500_000, fallback.monthlyQuestions),
    dailyTeacherLessons: clampInt(rec['dailyTeacherLessons'], 0, 50_000, fallback.dailyTeacherLessons),
    dailyHalachot: clampInt(rec['dailyHalachot'], 0, 50_000, fallback.dailyHalachot),
    dailyDeepStudy: clampInt(rec['dailyDeepStudy'], 0, 50_000, fallback.dailyDeepStudy),
  };
}

/** Strictly sanitizes admin settings patches. Never accepts API keys or secrets. */
export function sanitizePlatformSettingsPatch(
  raw: Record<string, unknown>,
  base: TorahPlatformSettings = getDefaultPlatformSettings(),
): TorahPlatformSettings {
  const defaultProvider =
    raw['defaultProvider'] === 'openai'
      ? 'openai'
      : raw['defaultProvider'] === 'gemini'
        ? 'gemini'
        : base.defaultProvider;
  const fallbackRaw = raw['fallbackProvider'];
  const fallbackProvider =
    fallbackRaw === 'none' || fallbackRaw === 'gemini' || fallbackRaw === 'openai'
      ? fallbackRaw
      : base.fallbackProvider;
  const geminiModelRaw = typeof raw['geminiModel'] === 'string' ? raw['geminiModel'].trim() : '';
  const openaiModelRaw = typeof raw['openaiModel'] === 'string' ? raw['openaiModel'].trim() : '';
  const exhaustionRaw = raw['exhaustionAction'];
  const exhaustionAction: TorahQuotaExhaustionAction =
    exhaustionRaw === 'block' || exhaustionRaw === 'fallback_lite' || exhaustionRaw === 'notice'
      ? exhaustionRaw
      : base.exhaustionAction;

  const quotasRaw =
    raw['quotas'] && typeof raw['quotas'] === 'object' && !Array.isArray(raw['quotas'])
      ? (raw['quotas'] as Record<string, unknown>)
      : {};

  return {
    defaultProvider,
    fallbackProvider,
    geminiEnabled:
      typeof raw['geminiEnabled'] === 'boolean' ? raw['geminiEnabled'] : base.geminiEnabled,
    openaiEnabled:
      typeof raw['openaiEnabled'] === 'boolean' ? raw['openaiEnabled'] : base.openaiEnabled,
    geminiModel: MODEL_RE.test(geminiModelRaw) ? geminiModelRaw : base.geminiModel,
    openaiModel: MODEL_RE.test(openaiModelRaw) ? openaiModelRaw : base.openaiModel,
    requestTimeoutMs: clampInt(raw['requestTimeoutMs'], 5_000, 120_000, base.requestTimeoutMs),
    maxRetries: clampInt(raw['maxRetries'], 0, 3, base.maxRetries),
    exhaustionAction,
    quotas: {
      guest: sanitizeQuotaTier(quotasRaw['guest'], base.quotas.guest),
      free: sanitizeQuotaTier(quotasRaw['free'], base.quotas.free),
      premium: sanitizeQuotaTier(quotasRaw['premium'], base.quotas.premium),
      scholar: sanitizeQuotaTier(quotasRaw['scholar'], base.quotas.scholar),
    },
  };
}

/** Isolate-local fallback settings cache (used when DB table is not migrated). */
let isolateSettingsCache: TorahPlatformSettings = getDefaultPlatformSettings();

export async function loadPlatformSettings(runtimeEnv?: unknown): Promise<TorahPlatformSettings> {
  const adminClient = createServiceRoleClient(runtimeEnv);
  if (!adminClient) return isolateSettingsCache;
  try {
    const { data, error } = await adminClient
      .from('torah_platform_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();
    if (error || !data) return isolateSettingsCache;
    const mapped = sanitizePlatformSettingsPatch(
      {
        defaultProvider: data.default_provider,
        fallbackProvider: data.fallback_provider,
        geminiEnabled: data.gemini_enabled,
        openaiEnabled: data.openai_enabled,
        geminiModel: data.gemini_model,
        openaiModel: data.openai_model,
        requestTimeoutMs: data.request_timeout_ms,
        maxRetries: data.max_retries,
        exhaustionAction: data.exhaustion_action,
        quotas: data.quotas,
      },
      getDefaultPlatformSettings(),
    );
    mapped.updatedAt = data.updated_at;
    isolateSettingsCache = mapped;
    return mapped;
  } catch {
    return isolateSettingsCache;
  }
}

export async function savePlatformSettings(
  patch: Record<string, unknown>,
  admin: VerifiedTorahAdmin,
  runtimeEnv?: unknown,
): Promise<{ settings: TorahPlatformSettings; persisted: boolean; migrationRequired: boolean }> {
  const current = await loadPlatformSettings(runtimeEnv);
  const next = sanitizePlatformSettingsPatch(patch, current);
  isolateSettingsCache = next;

  const adminClient = createServiceRoleClient(runtimeEnv);
  if (!adminClient) {
    return { settings: next, persisted: false, migrationRequired: true };
  }

  try {
    const { data, error } = await adminClient
      .from('torah_platform_settings')
      .upsert(
        {
          id: 'default',
          default_provider: next.defaultProvider,
          fallback_provider: next.fallbackProvider,
          gemini_enabled: next.geminiEnabled,
          openai_enabled: next.openaiEnabled,
          gemini_model: next.geminiModel,
          openai_model: next.openaiModel,
          request_timeout_ms: next.requestTimeoutMs,
          max_retries: next.maxRetries,
          exhaustion_action: next.exhaustionAction,
          quotas: next.quotas,
          updated_by: admin.actorUserId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' },
      )
      .select('updated_at')
      .single();

    if (error) {
      return { settings: next, persisted: false, migrationRequired: true };
    }

    await writeAdminAuditLog(
      admin,
      'update_platform_settings',
      'platform_settings',
      'default',
      {
        defaultProvider: next.defaultProvider,
        fallbackProvider: next.fallbackProvider,
        geminiEnabled: next.geminiEnabled,
        openaiEnabled: next.openaiEnabled,
        requestTimeoutMs: next.requestTimeoutMs,
        maxRetries: next.maxRetries,
        exhaustionAction: next.exhaustionAction,
      },
      runtimeEnv,
    );

    next.updatedAt = data?.updated_at;
    return { settings: next, persisted: true, migrationRequired: false };
  } catch {
    return { settings: next, persisted: false, migrationRequired: true };
  }
}

export async function writeAdminAuditLog(
  admin: VerifiedTorahAdmin,
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown>,
  runtimeEnv?: unknown,
): Promise<void> {
  const adminClient = createServiceRoleClient(runtimeEnv);
  if (!adminClient) return;
  try {
    await adminClient.from('torah_admin_audit_log').insert({
      actor_user_id: admin.actorUserId,
      actor_label: admin.actorLabel.slice(0, 120),
      action: action.slice(0, 80),
      target_type: targetType.slice(0, 80),
      target_id: targetId ? targetId.slice(0, 120) : null,
      details,
    });
  } catch {
    // Non-fatal audit insert
  }
}

// --- Isolate-local fallback usage tracking (clearly labeled when Supabase isn't configured) ---
interface IsolateUsageRecord {
  subjectKey: string;
  plan: TorahPlanTier;
  mode: string;
  provider: 'gemini' | 'openai' | 'none';
  model: string | null;
  status: 'ok' | 'error' | 'timeout' | 'quota_blocked';
  latencyMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  errorCode: string | null;
  createdAtMs: number;
}

const isolateUsageLog: IsolateUsageRecord[] = [];
const MAX_ISOLATE_LOG = 1500;

function pruneIsolateUsage(now: number): void {
  const monthAgo = now - 31 * 24 * 60 * 60 * 1000;
  while (isolateUsageLog.length > 0 && isolateUsageLog[0]!.createdAtMs < monthAgo) {
    isolateUsageLog.shift();
  }
  while (isolateUsageLog.length > MAX_ISOLATE_LOG) {
    isolateUsageLog.shift();
  }
}

export async function loadUserSubscription(
  userId: string,
  userSupabase: SupabaseClient,
  runtimeEnv?: unknown,
): Promise<TorahSubscriptionRecord> {
  const settings = await loadPlatformSettings(runtimeEnv);
  const paymentsConfigured = Boolean(
    readTorahEnv('STRIPE_SECRET_KEY', runtimeEnv) || readTorahEnv('PADDLE_API_KEY', runtimeEnv),
  );
  try {
    const { data, error } = await userSupabase
      .from('torah_subscriptions')
      .select('plan, status, billing_provider, current_period_end')
      .eq('user_id', userId)
      .maybeSingle();
    if (!error && data) {
      const plan = (data.plan === 'premium' || data.plan === 'scholar'
        ? data.plan
        : 'free') as TorahSubscriptionPlan;
      const status = (data.status || 'active') as TorahSubscriptionStatus;
      return {
        plan,
        status,
        billingProvider: (data.billing_provider || 'none') as TorahSubscriptionRecord['billingProvider'],
        currentPeriodEnd: data.current_period_end ?? null,
        paymentsConfigured,
        entitlements: resolveUserEntitlements(plan, status, settings.quotas),
      };
    }
  } catch {
    // Table may not be migrated yet — strictly default to free tier
  }
  return {
    plan: 'free',
    status: 'active',
    billingProvider: 'none',
    currentPeriodEnd: null,
    paymentsConfigured,
    entitlements: resolveUserEntitlements('free', 'active', settings.quotas),
  };
}

export async function getUsageSummary(params: {
  subjectKey: string;
  plan: TorahPlanTier;
  runtimeEnv?: unknown;
}): Promise<TorahUsageCounterSummary> {
  const settings = await loadPlatformSettings(params.runtimeEnv);
  const limits = settings.quotas[params.plan] ?? DEFAULT_QUOTAS.guest;
  const now = Date.now();
  const dayStartIso = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const monthStartIso = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

  const adminClient = createServiceRoleClient(params.runtimeEnv);
  if (adminClient) {
    try {
      const { data, error } = await adminClient
        .from('torah_usage_events')
        .select('mode, status, prompt_tokens, completion_tokens, created_at')
        .eq('subject_key', params.subjectKey)
        .gte('created_at', monthStartIso)
        .neq('status', 'quota_blocked')
        .limit(2000);
      if (!error && Array.isArray(data)) {
        let dailyQuestions = 0;
        let monthlyQuestions = 0;
        let dailyTeacherLessons = 0;
        let dailyHalachot = 0;
        let dailyDeepStudy = 0;
        let promptTokens = 0;
        let completionTokens = 0;
        let sawTokens = false;

        for (const row of data) {
          monthlyQuestions += 1;
          if (typeof row.prompt_tokens === 'number') {
            promptTokens += row.prompt_tokens;
            sawTokens = true;
          }
          if (typeof row.completion_tokens === 'number') {
            completionTokens += row.completion_tokens;
            sawTokens = true;
          }
          if (row.created_at >= dayStartIso) {
            dailyQuestions += 1;
            if (row.mode === 'teacher') dailyTeacherLessons += 1;
            if (row.mode === 'daily_halachot') dailyHalachot += 1;
            if (row.mode === 'deep_study') dailyDeepStudy += 1;
          }
        }
        return {
          plan: params.plan,
          enforcementScope: 'supabase_shared',
          dailyQuestions,
          monthlyQuestions,
          dailyTeacherLessons,
          dailyHalachot,
          dailyDeepStudy,
          promptTokens: sawTokens ? promptTokens : null,
          completionTokens: sawTokens ? completionTokens : null,
          limits,
          remainingDailyQuestions: Math.max(0, limits.dailyQuestions - dailyQuestions),
          remainingMonthlyQuestions: Math.max(0, limits.monthlyQuestions - monthlyQuestions),
        };
      }
    } catch {
      // Fall back honestly to isolate memory below
    }
  }

  pruneIsolateUsage(now);
  const dayCutoff = now - 24 * 60 * 60 * 1000;
  let dailyQuestions = 0;
  let monthlyQuestions = 0;
  let dailyTeacherLessons = 0;
  let dailyHalachot = 0;
  let dailyDeepStudy = 0;
  for (const row of isolateUsageLog) {
    if (row.subjectKey !== params.subjectKey || row.status === 'quota_blocked') continue;
    monthlyQuestions += 1;
    if (row.createdAtMs >= dayCutoff) {
      dailyQuestions += 1;
      if (row.mode === 'teacher') dailyTeacherLessons += 1;
      if (row.mode === 'daily_halachot') dailyHalachot += 1;
      if (row.mode === 'deep_study') dailyDeepStudy += 1;
    }
  }
  return {
    plan: params.plan,
    enforcementScope: 'isolate_memory',
    dailyQuestions,
    monthlyQuestions,
    dailyTeacherLessons,
    dailyHalachot,
    dailyDeepStudy,
    promptTokens: null,
    completionTokens: null,
    limits,
    remainingDailyQuestions: Math.max(0, limits.dailyQuestions - dailyQuestions),
    remainingMonthlyQuestions: Math.max(0, limits.monthlyQuestions - monthlyQuestions),
  };
}

export async function checkQuotaAllowance(params: {
  subjectKey: string;
  plan: TorahPlanTier;
  mode: TorahStudyMode;
  runtimeEnv?: unknown;
}): Promise<{
  allowed: boolean;
  reason?: 'daily_questions' | 'monthly_questions' | 'daily_teacher' | 'daily_halachot' | 'daily_deep_study';
  action: TorahQuotaExhaustionAction;
  summary: TorahUsageCounterSummary;
}> {
  const settings = await loadPlatformSettings(params.runtimeEnv);
  const summary = await getUsageSummary(params);
  const { limits } = summary;

  let reason: 'daily_questions' | 'monthly_questions' | 'daily_teacher' | 'daily_halachot' | 'daily_deep_study' | undefined;
  if (summary.dailyQuestions >= limits.dailyQuestions) reason = 'daily_questions';
  else if (summary.monthlyQuestions >= limits.monthlyQuestions) reason = 'monthly_questions';
  else if (params.mode === 'teacher' && summary.dailyTeacherLessons >= limits.dailyTeacherLessons) {
    reason = 'daily_teacher';
  } else if (params.mode === 'daily_halachot' && summary.dailyHalachot >= limits.dailyHalachot) {
    reason = 'daily_halachot';
  } else if (params.mode === 'deep_study' && summary.dailyDeepStudy >= limits.dailyDeepStudy) {
    reason = 'daily_deep_study';
  }

  return {
    allowed: !reason,
    ...(reason ? { reason } : {}),
    action: settings.exhaustionAction,
    summary,
  };
}

export async function recordPlatformUsageEvent(params: {
  requestId: string;
  userId: string | null;
  subjectKey: string;
  plan: TorahPlanTier;
  mode: TorahStudyMode;
  provider: 'gemini' | 'openai' | 'none';
  model?: string | null;
  status: 'ok' | 'error' | 'timeout' | 'quota_blocked';
  latencyMs?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  errorCode?: string | null;
  runtimeEnv?: unknown;
}): Promise<void> {
  const now = Date.now();
  pruneIsolateUsage(now);
  isolateUsageLog.push({
    subjectKey: params.subjectKey,
    plan: params.plan,
    mode: params.mode,
    provider: params.provider,
    model: params.model ?? null,
    status: params.status,
    latencyMs: params.latencyMs ?? null,
    promptTokens: params.promptTokens ?? null,
    completionTokens: params.completionTokens ?? null,
    errorCode: params.errorCode ? params.errorCode.slice(0, 64) : null,
    createdAtMs: now,
  });

  const adminClient = createServiceRoleClient(params.runtimeEnv);
  if (!adminClient) return;
  try {
    await adminClient.from('torah_usage_events').insert({
      request_id: params.requestId.slice(0, 80),
      user_id: params.userId,
      subject_key: params.subjectKey.slice(0, 120),
      plan: params.plan,
      mode: params.mode,
      provider: params.provider,
      model: params.model ? params.model.slice(0, 80) : null,
      status: params.status,
      latency_ms: params.latencyMs ?? null,
      prompt_tokens: params.promptTokens ?? null,
      completion_tokens: params.completionTokens ?? null,
      error_code: params.errorCode ? params.errorCode.slice(0, 64) : null,
    });
  } catch {
    // Table may not be migrated yet; never break user responses
  }
}

/**
 * Returns real administrative statistics only.
 * Missing Supabase credentials or unapplied tables yield `null` (never fabricated numbers).
 */
export async function getPlatformAdminStats(runtimeEnv?: unknown): Promise<{
  stats: TorahAdminDashboardStats;
  settings: TorahPlatformSettings;
  auditLog: TorahAdminAuditEntry[];
}> {
  const settings = await loadPlatformSettings(runtimeEnv);
  const geminiConfigured = Boolean(readTorahEnv('GEMINI_API_KEY', runtimeEnv));
  const openaiConfigured = Boolean(readTorahEnv('OPENAI_API_KEY', runtimeEnv));
  const supabaseConfigured = Boolean(
    (readTorahEnv('SUPABASE_URL', runtimeEnv) || readTorahEnv('VITE_SUPABASE_URL', runtimeEnv)) &&
      (readTorahEnv('SUPABASE_PUBLISHABLE_KEY', runtimeEnv) ||
        readTorahEnv('VITE_SUPABASE_PUBLISHABLE_KEY', runtimeEnv)),
  );
  const serviceRoleConfigured = Boolean(readTorahEnv('SUPABASE_SERVICE_ROLE_KEY', runtimeEnv));
  const livekitConfigured = Boolean(
    readTorahEnv('LIVEKIT_URL', runtimeEnv) && readTorahEnv('LIVEKIT_API_KEY', runtimeEnv),
  );
  const paymentsConfigured = Boolean(
    readTorahEnv('STRIPE_SECRET_KEY', runtimeEnv) || readTorahEnv('PADDLE_API_KEY', runtimeEnv),
  );

  const dayStartIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const adminClient = createServiceRoleClient(runtimeEnv);

  const stats: TorahAdminDashboardStats = {
    dataSource: 'runtime_only',
    migrationRequired: !adminClient,
    registeredUsers: null,
    activeUsers24h: null,
    guestRequests24h: null,
    aiRequests24h: null,
    teacherLessons24h: null,
    dailyHalachot24h: null,
    deepStudy24h: null,
    quotaBlocked24h: null,
    learningEvents24h: null,
    chavrutaRoomsActive: null,
    chavrutaDiscussionsSaved: null,
    promptTokens24h: null,
    completionTokens24h: null,
    costEstimateAvailable: false,
    providers: [
      {
        provider: 'gemini',
        configured: geminiConfigured,
        enabled: settings.geminiEnabled,
        model: settings.geminiModel,
        requests24h: null,
        errors24h: null,
        timeouts24h: null,
        avgLatencyMs: null,
      },
      {
        provider: 'openai',
        configured: openaiConfigured,
        enabled: settings.openaiEnabled,
        model: settings.openaiModel,
        requests24h: null,
        errors24h: null,
        timeouts24h: null,
        avgLatencyMs: null,
      },
    ],
    supabaseConfigured,
    serviceRoleConfigured,
    livekitConfigured,
    paymentsConfigured,
    rateLimitScope: 'isolate_memory',
    generatedAt: new Date().toISOString(),
  };

  let auditLog: TorahAdminAuditEntry[] = [];

  if (adminClient) {
    stats.dataSource = 'supabase';
    let anyMissing = false;

    try {
      const { data: usersPage, error } = await adminClient.auth.admin.listUsers({
        page: 1,
        perPage: 1,
      });
      if (!error && usersPage && typeof (usersPage as { total?: unknown }).total === 'number') {
        stats.registeredUsers = (usersPage as { total: number }).total;
      }
    } catch {
      // Non-fatal
    }

    try {
      const { data: usageRows, error } = await adminClient
        .from('torah_usage_events')
        .select('user_id, plan, mode, provider, status, latency_ms, prompt_tokens, completion_tokens')
        .gte('created_at', dayStartIso)
        .limit(5000);
      if (error) {
        anyMissing = true;
      } else if (Array.isArray(usageRows)) {
        stats.rateLimitScope = 'supabase_shared';
        const activeUserSet = new Set<string>();
        let guestReqs = 0;
        let aiReqs = 0;
        let teacherReqs = 0;
        let dailyReqs = 0;
        let deepReqs = 0;
        let quotaBlocked = 0;
        let pTokens = 0;
        let cTokens = 0;
        let sawTokens = false;

        const provMap = {
          gemini: { req: 0, err: 0, timeout: 0, latSum: 0, latCount: 0 },
          openai: { req: 0, err: 0, timeout: 0, latSum: 0, latCount: 0 },
        };

        for (const r of usageRows) {
          aiReqs += 1;
          if (r.user_id) activeUserSet.add(String(r.user_id));
          if (r.plan === 'guest') guestReqs += 1;
          if (r.mode === 'teacher') teacherReqs += 1;
          if (r.mode === 'daily_halachot') dailyReqs += 1;
          if (r.mode === 'deep_study') deepReqs += 1;
          if (r.status === 'quota_blocked') quotaBlocked += 1;
          if (typeof r.prompt_tokens === 'number') {
            pTokens += r.prompt_tokens;
            sawTokens = true;
          }
          if (typeof r.completion_tokens === 'number') {
            cTokens += r.completion_tokens;
            sawTokens = true;
          }
          if (r.provider === 'gemini' || r.provider === 'openai') {
            const providerKey: 'gemini' | 'openai' = r.provider;
            const p = provMap[providerKey];
            p.req += 1;
            if (r.status === 'error') p.err += 1;
            if (r.status === 'timeout') p.timeout += 1;
            if (typeof r.latency_ms === 'number') {
              p.latSum += r.latency_ms;
              p.latCount += 1;
            }
          }
        }

        stats.activeUsers24h = activeUserSet.size;
        stats.guestRequests24h = guestReqs;
        stats.aiRequests24h = aiReqs;
        stats.teacherLessons24h = teacherReqs;
        stats.dailyHalachot24h = dailyReqs;
        stats.deepStudy24h = deepReqs;
        stats.quotaBlocked24h = quotaBlocked;
        stats.promptTokens24h = sawTokens ? pTokens : null;
        stats.completionTokens24h = sawTokens ? cTokens : null;

        for (const prov of stats.providers) {
          const p = provMap[prov.provider];
          prov.requests24h = p.req;
          prov.errors24h = p.err;
          prov.timeouts24h = p.timeout;
          prov.avgLatencyMs = p.latCount > 0 ? Math.round(p.latSum / p.latCount) : null;
        }
      }
    } catch {
      anyMissing = true;
    }

    try {
      const { count, error } = await adminClient
        .from('torah_study_events')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', dayStartIso);
      if (!error && typeof count === 'number') stats.learningEvents24h = count;
    } catch {
      // Optional table
    }

    try {
      const { count, error } = await adminClient
        .from('chavruta_rooms')
        .select('id', { count: 'exact', head: true });
      if (!error && typeof count === 'number') stats.chavrutaRoomsActive = count;
    } catch {
      // Optional table
    }

    try {
      const { count, error } = await adminClient
        .from('torah_chavruta_saved_discussions')
        .select('id', { count: 'exact', head: true });
      if (!error && typeof count === 'number') stats.chavrutaDiscussionsSaved = count;
    } catch {
      // Optional table
    }

    try {
      const { data: logs, error } = await adminClient
        .from('torah_admin_audit_log')
        .select('id, actor_label, action, target_type, target_id, created_at')
        .order('created_at', { ascending: false })
        .limit(20);
      if (!error && Array.isArray(logs)) {
        auditLog = logs.map((l) => ({
          id: l.id,
          actorLabel: l.actor_label,
          action: l.action,
          targetType: l.target_type,
          targetId: l.target_id ?? null,
          createdAt: l.created_at,
        }));
      }
    } catch {
      anyMissing = true;
    }

    stats.migrationRequired = anyMissing;
  }

  return { stats, settings, auditLog };
}

/**
 * Validates curated content edits.
 * Critical integrity rule: unverified content can NEVER silently become `'verified'`
 * unless at least one canonical source reference is provided AND explicit review is requested.
 */
export function sanitizeCuratedContentInput(
  raw: Record<string, unknown>,
  options?: { allowVerify?: boolean },
):
  | {
      ok: true;
      item: Omit<TorahCuratedContentItem, 'id' | 'updatedAt' | 'reviewedAt'>;
    }
  | { ok: false; message: string } {
  const lessonKey = typeof raw['lessonKey'] === 'string' ? raw['lessonKey'].trim().slice(0, 80) : '';
  if (!lessonKey || !/^[a-z0-9][a-z0-9_-]*$/i.test(lessonKey)) {
    return { ok: false, message: 'lessonKey must contain only letters, numbers, dashes, or underscores.' };
  }

  const kindRaw = typeof raw['kind'] === 'string' ? raw['kind'].trim() : 'daily_halacha';
  const kind: TorahContentKind =
    kindRaw === 'daily_halacha' ||
    kindRaw === 'topic' ||
    kindRaw === 'featured' ||
    kindRaw === 'translation'
      ? kindRaw
      : 'daily_halacha';

  const refs = Array.isArray(raw['canonicalRefs'])
    ? raw['canonicalRefs']
        .map((r) => (typeof r === 'string' ? r.trim().slice(0, 140) : ''))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const requestedStatus: TorahContentVerificationStatus =
    raw['verificationStatus'] === 'verified' ||
    raw['verificationStatus'] === 'unverified' ||
    raw['verificationStatus'] === 'pending_review'
      ? raw['verificationStatus']
      : 'pending_review';

  let finalStatus: TorahContentVerificationStatus = requestedStatus;
  if (requestedStatus === 'verified') {
    if (!options?.allowVerify || refs.length === 0) {
      return {
        ok: false,
        message: 'Verified status requires at least one canonical source reference and explicit admin review.',
      };
    }
    finalStatus = 'verified';
  }

  const clean = (key: string, max: number) =>
    typeof raw[key] === 'string' ? (raw[key] as string).trim().slice(0, max) : '';

  return {
    ok: true,
    item: {
      lessonKey,
      kind,
      titleKa: clean('titleKa', 180),
      titleHe: clean('titleHe', 180),
      titleEn: clean('titleEn', 180),
      summaryKa: clean('summaryKa', 1200),
      summaryHe: clean('summaryHe', 1200),
      summaryEn: clean('summaryEn', 1200),
      canonicalRefs: refs,
      verificationStatus: finalStatus,
      featured: raw['featured'] === true,
      sortOrder: clampInt(raw['sortOrder'], 0, 10_000, 100),
      reviewNote: clean('reviewNote', 400) || null,
    },
  };
}

export function resetIsolatePlatformStateForTest(): void {
  isolateSettingsCache = getDefaultPlatformSettings();
  isolateUsageLog.length = 0;
}
