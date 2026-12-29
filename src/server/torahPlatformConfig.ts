import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  TorahAdminAuditEntry,
  TorahAdminDashboardStats,
  TorahAdminDiagnosticKey,
  TorahAdminDiagnosticsMap,
  TorahAdminDiagnosticsReport,
  TorahAdminQueryStatus,
  TorahContentKind,
  TorahContentVerificationStatus,
  TorahCuratedContentItem,
  TorahDiagnosticHealth,
  TorahEntitlements,
  TorahEnvPresenceItem,
  TorahPlanTier,
  TorahPlatformRole,
  TorahPlatformSettings,
  TorahProviderDiagnosticItem,
  TorahQuotaExhaustionAction,
  TorahSubscriptionPlan,
  TorahSubscriptionRecord,
  TorahSubscriptionStatus,
  TorahTableDiagnosticItem,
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
    fallbackProvider: 'none',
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

function normalizeSupabaseEnvValue(raw: string, isUrl: boolean): string {
  let value = raw.trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  value = value.replace(/[\u200B-\u200D\uFEFF\r\n]+/g, '');
  if (isUrl) {
    return value
      .replace(/\/+$/, '')
      .replace(/\/rest\/v1$/i, '')
      .replace(/\/+$/, '');
  }
  return value.replace(/^Bearer\s+/i, '').trim();
}

function isOpaqueSupabaseApiKey(key: string): boolean {
  return key.startsWith('sb_secret_') || key.startsWith('sb_publishable_');
}

export function createServiceRoleClient(runtimeEnv?: unknown): SupabaseClient | null {
  const rawUrl =
    readTorahEnv('SUPABASE_URL', runtimeEnv) || readTorahEnv('VITE_SUPABASE_URL', runtimeEnv);
  const rawServiceKey = readTorahEnv('SUPABASE_SERVICE_ROLE_KEY', runtimeEnv);
  const url = normalizeSupabaseEnvValue(rawUrl, true);
  const serviceKey = normalizeSupabaseEnvValue(rawServiceKey, false);
  if (!url || !serviceKey) return null;

  const opaqueKey = isOpaqueSupabaseApiKey(serviceKey);
  const supabaseFetch: typeof fetch = (input, init) => {
    if (!opaqueKey) {
      return globalThis.fetch(input, init);
    }
    const headers = new Headers(init?.headers);
    const auth = headers.get('Authorization') || headers.get('authorization');
    if (auth && auth.trim().toLowerCase() === `bearer ${serviceKey}`.toLowerCase()) {
      headers.delete('Authorization');
    }
    headers.set('apikey', serviceKey);
    return globalThis.fetch(input, { ...init, headers });
  };

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: supabaseFetch },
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

  let verifiedEmail =
    typeof verified.user.email === 'string'
      ? verified.user.email.trim().toLowerCase()
      : verified.user.email === null
        ? ''
        : null;
  let emailConfirmed = verified.user.emailConfirmed === true;
  if (verifiedEmail === null) {
    try {
      const { data: userData } = await supabase.auth.getUser(token);
      verifiedEmail = (userData?.user?.email || '').trim().toLowerCase();
      emailConfirmed =
        typeof userData?.user?.email_confirmed_at === 'string' &&
        userData.user.email_confirmed_at.trim().length > 0;
    } catch {
      verifiedEmail = '';
      emailConfirmed = false;
    }
  }
  if (emailConfirmed && verifiedEmail && adminEmails.has(verifiedEmail)) {
    return {
      ok: true,
      admin: {
        actorUserId: userId,
        actorLabel: verifiedEmail,
        role: 'admin',
        authMode: 'env_allowlist',
      },
    };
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
  provider: 'gemini' | 'openai' | 'cloudflare' | 'none';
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
  provider: 'gemini' | 'openai' | 'cloudflare' | 'none';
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
 * Classifies a database error into a safe, non-sensitive diagnostic category.
 * Never returns raw error messages, SQL, hints, or credentials.
 */
export function classifyAdminDbError(err: unknown): TorahAdminQueryStatus {
  if (!err || typeof err !== 'object') return 'temporary_error';
  const rec = err as { code?: unknown; message?: unknown; status?: unknown; statusCode?: unknown };
  const code = typeof rec.code === 'string' ? rec.code.trim().toUpperCase() : '';
  const msg = typeof rec.message === 'string' ? rec.message : '';
  const status =
    typeof rec.status === 'number'
      ? rec.status
      : typeof rec.statusCode === 'number'
        ? rec.statusCode
        : 0;

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === 'PGRST202' ||
    /relation .* does not exist|could not find the table .* in the schema cache|could not find the function .* in the schema cache/i.test(
      msg,
    )
  ) {
    return 'missing_table';
  }

  if (
    code === '42501' ||
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    code === 'PGRST303' ||
    code === '401' ||
    code === '403' ||
    status === 401 ||
    status === 403 ||
    /permission denied|row-level security|invalid api key|unauthorized|forbidden|jwt|authentication/i.test(
      msg,
    )
  ) {
    return 'permission_error';
  }

  return 'temporary_error';
}

function createInitialAdminDiagnostics(status: TorahAdminQueryStatus): TorahAdminDiagnosticsMap {
  const make = (key: TorahAdminDiagnosticKey) => ({ key, status, rowCount: null });
  return {
    usageEvents: make('usageEvents'),
    auditLog: make('auditLog'),
    studyEvents: make('studyEvents'),
    chavrutaDiscussions: make('chavrutaDiscussions'),
    chavrutaRooms: make('chavrutaRooms'),
  };
}

/**
 * Returns real administrative statistics and safe per-query diagnostics only.
 * Missing Supabase credentials or failed queries yield `null` (never fabricated numbers).
 * Empty tables yield valid zero counts with status `'empty'` (not `migrationRequired`).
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

  const nowMs = Date.now();
  const dayStartIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const adminClient = createServiceRoleClient(runtimeEnv);
  const diagnostics = createInitialAdminDiagnostics(adminClient ? 'temporary_error' : 'not_configured');

  const stats: TorahAdminDashboardStats = {
    dataSource: 'runtime_only',
    migrationRequired: false,
    diagnostics,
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
    generatedAt: new Date(nowMs).toISOString(),
  };

  let auditLog: TorahAdminAuditEntry[] = [];

  if (adminClient) {
    stats.dataSource = 'supabase';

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
        diagnostics.usageEvents = {
          key: 'usageEvents',
          status: classifyAdminDbError(error),
          rowCount: null,
        };
      } else if (Array.isArray(usageRows)) {
        diagnostics.usageEvents = {
          key: 'usageEvents',
          status: usageRows.length === 0 ? 'empty' : 'ok',
          rowCount: usageRows.length,
        };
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
    } catch (err) {
      diagnostics.usageEvents = {
        key: 'usageEvents',
        status: classifyAdminDbError(err),
        rowCount: null,
      };
    }

    try {
      const { count, error } = await adminClient
        .from('torah_study_events')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', dayStartIso);
      if (error) {
        diagnostics.studyEvents = {
          key: 'studyEvents',
          status: classifyAdminDbError(error),
          rowCount: null,
        };
      } else if (typeof count === 'number') {
        stats.learningEvents24h = count;
        diagnostics.studyEvents = {
          key: 'studyEvents',
          status: count === 0 ? 'empty' : 'ok',
          rowCount: count,
        };
      }
    } catch (err) {
      diagnostics.studyEvents = {
        key: 'studyEvents',
        status: classifyAdminDbError(err),
        rowCount: null,
      };
    }

    try {
      const { count, error } = await adminClient
        .from('chavruta_rooms')
        .select('id', { count: 'exact', head: true })
        .is('closed_at', null)
        .gt('expires_at', nowMs);
      if (error) {
        diagnostics.chavrutaRooms = {
          key: 'chavrutaRooms',
          status: classifyAdminDbError(error),
          rowCount: null,
        };
      } else if (typeof count === 'number') {
        stats.chavrutaRoomsActive = count;
        diagnostics.chavrutaRooms = {
          key: 'chavrutaRooms',
          status: count === 0 ? 'empty' : 'ok',
          rowCount: count,
        };
      }
    } catch (err) {
      diagnostics.chavrutaRooms = {
        key: 'chavrutaRooms',
        status: classifyAdminDbError(err),
        rowCount: null,
      };
    }

    try {
      const { count, error } = await adminClient
        .from('torah_chavruta_saved_discussions')
        .select('id', { count: 'exact', head: true });
      if (error) {
        diagnostics.chavrutaDiscussions = {
          key: 'chavrutaDiscussions',
          status: classifyAdminDbError(error),
          rowCount: null,
        };
      } else if (typeof count === 'number') {
        stats.chavrutaDiscussionsSaved = count;
        diagnostics.chavrutaDiscussions = {
          key: 'chavrutaDiscussions',
          status: count === 0 ? 'empty' : 'ok',
          rowCount: count,
        };
      }
    } catch (err) {
      diagnostics.chavrutaDiscussions = {
        key: 'chavrutaDiscussions',
        status: classifyAdminDbError(err),
        rowCount: null,
      };
    }

    try {
      const { data: logs, error } = await adminClient
        .from('torah_admin_audit_log')
        .select('id, actor_label, action, target_type, target_id, created_at')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) {
        diagnostics.auditLog = {
          key: 'auditLog',
          status: classifyAdminDbError(error),
          rowCount: null,
        };
      } else if (Array.isArray(logs)) {
        auditLog = logs.map((l) => ({
          id: l.id,
          actorLabel: l.actor_label,
          action: l.action,
          targetType: l.target_type,
          targetId: l.target_id ?? null,
          createdAt: l.created_at,
        }));
        diagnostics.auditLog = {
          key: 'auditLog',
          status: logs.length === 0 ? 'empty' : 'ok',
          rowCount: logs.length,
        };
      }
    } catch (err) {
      diagnostics.auditLog = {
        key: 'auditLog',
        status: classifyAdminDbError(err),
        rowCount: null,
      };
    }

    stats.migrationRequired = Object.values(diagnostics).some((d) => d.status === 'missing_table');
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

const EXPECTED_PUBLIC_TABLES: ReadonlyArray<{ name: string; visibility: 'public' | 'private' }> = [
  { name: 'torah_source_chunks', visibility: 'public' },
  { name: 'torah_curated_content', visibility: 'public' },
  { name: 'chavruta_rooms', visibility: 'private' },
  { name: 'chavruta_room_participants', visibility: 'private' },
  { name: 'torah_ai_sessions', visibility: 'private' },
  { name: 'torah_ai_messages', visibility: 'private' },
  { name: 'torah_saved_references', visibility: 'private' },
  { name: 'torah_learning_progress', visibility: 'private' },
  { name: 'torah_bookmarked_questions', visibility: 'private' },
  { name: 'torah_study_events', visibility: 'private' },
  { name: 'torah_chavruta_saved_discussions', visibility: 'private' },
  { name: 'torah_user_roles', visibility: 'private' },
  { name: 'torah_platform_settings', visibility: 'private' },
  { name: 'torah_subscriptions', visibility: 'private' },
  { name: 'torah_usage_events', visibility: 'private' },
  { name: 'torah_user_preferences', visibility: 'private' },
  { name: 'torah_admin_audit_log', visibility: 'private' },
];

const KNOWN_PRODUCTION_PROJECT_REF = 'sefkyueigdnjgiirshll';

function sanitizeSupabaseOrigin(rawUrl: string): { origin: string | null; projectRef: string | null } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { origin: null, projectRef: null };
  try {
    const parsed = new URL(trimmed);
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return {
      origin: parsed.origin,
      projectRef: match?.[1] ? match[1].toLowerCase() : null,
    };
  } catch {
    return { origin: null, projectRef: null };
  }
}

function detectHostingRuntime(runtimeEnv?: unknown): string {
  if (runtimeEnv && typeof runtimeEnv === 'object' && 'CHAVRUTA_ROOMS' in (runtimeEnv as Record<string, unknown>)) {
    return 'cloudflare_workers';
  }
  if (typeof globalThis !== 'undefined' && 'WebSocketPair' in globalThis) {
    return 'cloudflare_workers';
  }
  const appUrl = readTorahEnv('APP_URL', runtimeEnv);
  if (appUrl && /ais-dev-|ais-pre-/i.test(appUrl)) {
    return 'ai_studio_preview';
  }
  if (typeof process !== 'undefined' && process.env?.['NODE_ENV'] === 'production') {
    return 'node_production';
  }
  return 'node_runtime';
}

function combineHealth(statuses: TorahDiagnosticHealth[]): TorahDiagnosticHealth {
  if (statuses.length === 0) return 'unavailable';
  if (statuses.includes('blocked')) return 'blocked';
  if (statuses.includes('unavailable')) return 'unavailable';
  if (statuses.includes('warning')) return 'warning';
  return 'healthy';
}

function statusToHealth(status: TorahAdminQueryStatus, allowEmpty = true): TorahDiagnosticHealth {
  switch (status) {
    case 'ok':
      return 'healthy';
    case 'empty':
      return allowEmpty ? 'healthy' : 'warning';
    case 'permission_error':
      return 'blocked';
    case 'missing_table':
    case 'not_configured':
      return 'unavailable';
    case 'temporary_error':
      return 'warning';
  }
}

/**
 * Builds a strictly read-only, non-sensitive diagnostic report for authorized Torah admins.
 * Never returns API keys, tokens, passwords, service-role keys, raw DB error messages,
 * SQL text, or private user/conversation records.
 */
export async function buildAdminDiagnosticsReport(
  admin: VerifiedTorahAdmin,
  runtimeEnv?: unknown,
): Promise<TorahAdminDiagnosticsReport> {
  const nowMs = Date.now();
  const rawSupabaseUrl =
    readTorahEnv('SUPABASE_URL', runtimeEnv) || readTorahEnv('VITE_SUPABASE_URL', runtimeEnv);
  const { origin: supabaseUrl, projectRef: supabaseProjectRef } = sanitizeSupabaseOrigin(rawSupabaseUrl);
  const publishableKey =
    readTorahEnv('SUPABASE_PUBLISHABLE_KEY', runtimeEnv) ||
    readTorahEnv('VITE_SUPABASE_PUBLISHABLE_KEY', runtimeEnv);
  const serviceRoleKey = readTorahEnv('SUPABASE_SERVICE_ROLE_KEY', runtimeEnv);
  const geminiConfigured = Boolean(readTorahEnv('GEMINI_API_KEY', runtimeEnv));
  const openaiConfigured = Boolean(readTorahEnv('OPENAI_API_KEY', runtimeEnv));
  const livekitConfigured = Boolean(
    readTorahEnv('LIVEKIT_URL', runtimeEnv) && readTorahEnv('LIVEKIT_API_KEY', runtimeEnv),
  );
  const livekitSecretConfigured = Boolean(readTorahEnv('LIVEKIT_API_SECRET', runtimeEnv));
  const adminAllowlistConfigured = Boolean(
    readTorahEnv('TORAH_ADMIN_EMAILS', runtimeEnv) ||
      readTorahEnv('TORAH_ADMIN_USER_IDS', runtimeEnv) ||
      readTorahEnv('TORAH_ADMIN_KEY', runtimeEnv) ||
      readTorahEnv('CHAVRUTA_ADMIN_KEY', runtimeEnv),
  );

  const envPresence: TorahEnvPresenceItem[] = [
    { name: 'SUPABASE_URL', scope: 'public', present: Boolean(rawSupabaseUrl), required: true },
    { name: 'SUPABASE_PUBLISHABLE_KEY', scope: 'client', present: Boolean(publishableKey), required: true },
    { name: 'SUPABASE_SERVICE_ROLE_KEY', scope: 'server', present: Boolean(serviceRoleKey), required: true },
    { name: 'GEMINI_API_KEY', scope: 'server', present: geminiConfigured, required: true },
    { name: 'OPENAI_API_KEY', scope: 'server', present: openaiConfigured, required: false },
    { name: 'LIVEKIT_URL', scope: 'public', present: Boolean(readTorahEnv('LIVEKIT_URL', runtimeEnv)), required: false },
    { name: 'LIVEKIT_API_KEY', scope: 'server', present: Boolean(readTorahEnv('LIVEKIT_API_KEY', runtimeEnv)), required: false },
    { name: 'LIVEKIT_API_SECRET', scope: 'server', present: livekitSecretConfigured, required: false },
    { name: 'TORAH_ADMIN_EMAILS', scope: 'server', present: Boolean(readTorahEnv('TORAH_ADMIN_EMAILS', runtimeEnv)), required: false },
    { name: 'TORAH_ADMIN_USER_IDS', scope: 'server', present: Boolean(readTorahEnv('TORAH_ADMIN_USER_IDS', runtimeEnv)), required: false },
    { name: 'TORAH_ADMIN_KEY', scope: 'server', present: Boolean(readTorahEnv('TORAH_ADMIN_KEY', runtimeEnv)), required: false },
    { name: 'CHAVRUTA_ADMIN_KEY', scope: 'server', present: Boolean(readTorahEnv('CHAVRUTA_ADMIN_KEY', runtimeEnv)), required: false },
    {
      name: 'PAYMENTS_SECRET',
      scope: 'server',
      present: Boolean(readTorahEnv('STRIPE_SECRET_KEY', runtimeEnv) || readTorahEnv('PADDLE_API_KEY', runtimeEnv)),
      required: false,
    },
  ];

  const appUrl = readTorahEnv('APP_URL', runtimeEnv);
  const classification: 'production' | 'preview' | 'unknown' =
    supabaseProjectRef === KNOWN_PRODUCTION_PROJECT_REF
      ? 'production'
      : appUrl && /ais-dev-|ais-pre-/i.test(appUrl)
        ? 'preview'
        : 'unknown';

  const requiredEnvOk = Boolean(rawSupabaseUrl && publishableKey && serviceRoleKey && geminiConfigured);
  const envStatus: TorahDiagnosticHealth = !rawSupabaseUrl || !publishableKey
    ? 'unavailable'
    : !serviceRoleKey || !adminAllowlistConfigured || !requiredEnvOk
      ? 'warning'
      : 'healthy';

  const settings = await loadPlatformSettings(runtimeEnv);
  const adminClient = createServiceRoleClient(runtimeEnv);
  const anonClient =
    supabaseUrl && publishableKey
      ? createClient(supabaseUrl, publishableKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: {
            fetch: (input, init) => {
              const headers = new Headers(init?.headers);
              if (publishableKey.startsWith('sb_publishable_')) {
                const auth = headers.get('Authorization') || headers.get('authorization');
                if (auth && auth.trim().toLowerCase() === `bearer ${publishableKey}`.toLowerCase()) {
                  headers.delete('Authorization');
                }
              }
              headers.set('apikey', publishableKey);
              return globalThis.fetch(input, { ...init, headers });
            },
          },
        })
      : null;

  // Read-only table existence checks (head: true) + safe row counts ONLY for public catalog tables
  const tables: TorahTableDiagnosticItem[] = await Promise.all(
    EXPECTED_PUBLIC_TABLES.map(async (meta): Promise<TorahTableDiagnosticItem> => {
      let status: TorahAdminQueryStatus = adminClient ? 'temporary_error' : 'not_configured';
      let rowCount: number | null = null;
      let rlsEnabled: boolean | null = null;

      if (adminClient) {
        try {
          if (meta.visibility === 'public') {
            const { count, error } = await adminClient
              .from(meta.name)
              .select('id', { count: 'exact', head: true });
            if (error) {
              status = classifyAdminDbError(error);
            } else {
              rowCount = typeof count === 'number' ? count : 0;
              status = rowCount === 0 ? 'empty' : 'ok';
            }
          } else {
            const { error } = await adminClient
              .from(meta.name)
              .select('*', { head: true, count: 'exact' })
              .limit(0);
            status = error ? classifyAdminDbError(error) : 'ok';
          }
        } catch (err) {
          status = classifyAdminDbError(err);
        }
      }

      if (anonClient && meta.visibility === 'private') {
        try {
          const { error } = await anonClient
            .from(meta.name)
            .select('*', { head: true })
            .limit(0);
          if (error) {
            const anonClass = classifyAdminDbError(error);
            if (anonClass === 'permission_error') rlsEnabled = true;
            else if (anonClass === 'missing_table') rlsEnabled = null;
            else rlsEnabled = null;
          } else {
            // Anon query succeeded without error — flag as unverified/not blocked
            rlsEnabled = false;
          }
        } catch {
          rlsEnabled = null;
        }
      } else if (anonClient && meta.visibility === 'public' && (status === 'ok' || status === 'empty')) {
        rlsEnabled = true;
      }

      const health: TorahDiagnosticHealth =
        meta.visibility === 'private' && rlsEnabled === false
          ? 'warning'
          : statusToHealth(status, true);

      return {
        name: meta.name,
        visibility: meta.visibility,
        status,
        rlsEnabled,
        rowCount,
        health,
      };
    }),
  );

  let rpcStatus: TorahAdminQueryStatus = adminClient || anonClient ? 'temporary_error' : 'not_configured';
  let rpcAvailable = false;
  const rpcClient = adminClient || anonClient;
  if (rpcClient) {
    try {
      const { error } = await rpcClient.rpc('match_torah_sources', {
        query_text: '',
        query_embedding: null,
        corpus_filter: null,
        match_count: 1,
      });
      if (error) {
        rpcStatus = classifyAdminDbError(error);
        rpcAvailable = false;
      } else {
        rpcStatus = 'ok';
        rpcAvailable = true;
      }
    } catch (err) {
      rpcStatus = classifyAdminDbError(err);
      rpcAvailable = false;
    }
  }
  const rpcHealth = statusToHealth(rpcStatus, true);

  const privateTables = tables.filter((t) => t.visibility === 'private');
  const verifiedBlockedCount = privateTables.filter((t) => t.rlsEnabled === true).length;
  const anyExposedPrivate = privateTables.some((t) => t.rlsEnabled === false);
  const rlsStatus: TorahDiagnosticHealth = anyExposedPrivate
    ? 'warning'
    : verifiedBlockedCount === privateTables.length
      ? 'healthy'
      : anonClient
        ? 'warning'
        : 'unavailable';

  const dbStatus = combineHealth([
    ...tables.map((t) => t.health),
    rpcHealth,
    rlsStatus,
  ]);

  const providers: TorahProviderDiagnosticItem[] = [
    {
      provider: 'gemini',
      configured: geminiConfigured,
      enabled: settings.geminiEnabled,
      model: settings.geminiModel,
      status: !geminiConfigured ? 'unavailable' : !settings.geminiEnabled ? 'warning' : 'healthy',
      errorCategory: !geminiConfigured ? 'missing_key' : !settings.geminiEnabled ? 'disabled' : 'none',
    },
    {
      provider: 'openai',
      configured: openaiConfigured,
      enabled: settings.openaiEnabled,
      model: settings.openaiModel,
      status: !openaiConfigured ? 'unavailable' : !settings.openaiEnabled ? 'warning' : 'healthy',
      errorCategory: !openaiConfigured ? 'missing_key' : !settings.openaiEnabled ? 'disabled' : 'none',
    },
  ];
  const activeProviderEntry = providers.find((p) => p.provider === settings.defaultProvider);
  const aiStatus: TorahDiagnosticHealth =
    activeProviderEntry?.status === 'healthy'
      ? 'healthy'
      : providers.some((p) => p.status === 'healthy')
        ? 'warning'
        : 'unavailable';

  let chavrutaRoomsActive: number | null = null;
  let chavrutaRoomsHealth: TorahDiagnosticHealth = 'unavailable';
  if (adminClient) {
    try {
      const { count, error } = await adminClient
        .from('chavruta_rooms')
        .select('id', { count: 'exact', head: true })
        .is('closed_at', null)
        .gt('expires_at', nowMs);
      if (error) {
        chavrutaRoomsHealth = statusToHealth(classifyAdminDbError(error), true);
      } else {
        chavrutaRoomsActive = typeof count === 'number' ? count : 0;
        chavrutaRoomsHealth = 'healthy';
      }
    } catch (err) {
      chavrutaRoomsHealth = statusToHealth(classifyAdminDbError(err), true);
    }
  }

  const livekitStatus: TorahDiagnosticHealth =
    livekitConfigured && livekitSecretConfigured
      ? 'healthy'
      : livekitConfigured
        ? 'warning'
        : 'unavailable';
  const ttsStatus: TorahDiagnosticHealth = geminiConfigured ? 'healthy' : 'unavailable';
  const realtimeStatus = combineHealth([livekitStatus, ttsStatus, chavrutaRoomsHealth]);

  const sessionsTable = tables.find((t) => t.name === 'torah_ai_sessions');
  const sessionEndpointStatus: TorahDiagnosticHealth = !supabaseUrl || !publishableKey
    ? 'unavailable'
    : sessionsTable?.rlsEnabled === false
      ? 'warning'
      : sessionsTable?.status === 'ok'
        ? 'healthy'
        : sessionsTable?.health ?? 'unavailable';

  const authStatus = combineHealth(['healthy', sessionEndpointStatus]);

  return {
    generatedAt: new Date(nowMs).toISOString(),
    overallStatus: combineHealth([envStatus, dbStatus, aiStatus, realtimeStatus, authStatus]),
    environment: {
      supabaseUrl,
      supabaseProjectRef,
      classification,
      hostingRuntime: detectHostingRuntime(runtimeEnv),
      envPresence,
      status: envStatus,
    },
    database: {
      tables,
      matchTorahSourcesRpc: {
        available: rpcAvailable,
        status: rpcStatus,
        health: rpcHealth,
      },
      rlsSummary: {
        verifiedBlockedCount,
        privateTableCount: privateTables.length,
        status: rlsStatus,
      },
      status: dbStatus,
    },
    aiProviders: {
      defaultProvider: settings.defaultProvider,
      fallbackProvider: settings.fallbackProvider,
      providers,
      status: aiStatus,
    },
    realtime: {
      livekitConfigured: livekitConfigured && livekitSecretConfigured,
      livekitStatus,
      ttsConfigured: geminiConfigured,
      ttsStatus,
      chavrutaRoomsStatus: chavrutaRoomsHealth,
      chavrutaRoomsActive,
      status: realtimeStatus,
    },
    auth: {
      adminAuthorized: true,
      authMode: admin.authMode,
      adminEndpointStatus: 'healthy',
      sessionEndpointStatus,
      status: authStatus,
    },
  };
}

export function resetIsolatePlatformStateForTest(): void {
  isolateSettingsCache = getDefaultPlatformSettings();
  isolateUsageLog.length = 0;
}
