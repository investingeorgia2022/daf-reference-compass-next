import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkQuotaAllowance,
  getDefaultPlatformSettings,
  recordPlatformUsageEvent,
  resetIsolatePlatformStateForTest,
  resolveUserEntitlements,
  sanitizeCuratedContentInput,
  sanitizePlatformSettingsPatch,
  savePlatformSettings,
  verifyTorahAdmin,
} from '@/server/torahPlatformConfig';
import { handleTorahAdminGet } from '@/routes/api/torah/admin';

describe('Stage 6 — Admin Auth, Entitlements, Quotas & Curated Content', () => {
  const prevAdminKey = process.env['TORAH_ADMIN_KEY'];

  beforeEach(() => {
    resetIsolatePlatformStateForTest();
    delete process.env['TORAH_ADMIN_KEY'];
  });

  afterEach(() => {
    if (prevAdminKey === undefined) delete process.env['TORAH_ADMIN_KEY'];
    else process.env['TORAH_ADMIN_KEY'] = prevAdminKey;
    resetIsolatePlatformStateForTest();
  });

  it('verifyTorahAdmin rejects unconfigured, missing, and invalid keys, and accepts valid timing-safe key', async () => {
    const reqNone = new Request('https://example.test/api/torah/admin');
    const resUnconfigured = await verifyTorahAdmin(reqNone, {});
    expect(resUnconfigured.ok).toBe(false);

    const envWithKey = { TORAH_ADMIN_KEY: 'stage6-secret-key-test-123456' };
    const resMissing = await verifyTorahAdmin(reqNone, envWithKey);
    expect(resMissing.ok).toBe(false);

    const reqWrong = new Request('https://example.test/api/torah/admin', {
      headers: { 'x-torah-admin-key': 'wrong-key' },
    });
    const resWrong = await verifyTorahAdmin(reqWrong, envWithKey);
    expect(resWrong.ok).toBe(false);

    const reqValid = new Request('https://example.test/api/torah/admin', {
      headers: { 'x-torah-admin-key': 'stage6-secret-key-test-123456' },
    });
    const resValid = await verifyTorahAdmin(reqValid, envWithKey);
    expect(resValid.ok).toBe(true);
    if (resValid.ok) {
      expect(resValid.admin.role).toBe('admin');
      expect(resValid.admin.authMode).toBe('admin_key');
    }
  });

  it('resolveUserEntitlements falls back to free for canceled/past_due/inactive subscriptions', () => {
    const activePremium = resolveUserEntitlements('premium', 'active');
    expect(activePremium.plan).toBe('premium');
    expect(activePremium.allowAdvancedModels).toBe(true);

    const trialingScholar = resolveUserEntitlements('scholar', 'trialing');
    expect(trialingScholar.plan).toBe('scholar');
    expect(trialingScholar.maxHistoryDays).toBe(3650);

    const canceledPremium = resolveUserEntitlements('premium', 'canceled');
    expect(canceledPremium.plan).toBe('free');
    expect(canceledPremium.allowAdvancedModels).toBe(false);

    const pastDueScholar = resolveUserEntitlements('scholar', 'past_due');
    expect(pastDueScholar.plan).toBe('free');
    expect(pastDueScholar.allowAdvancedModels).toBe(false);
  });

  it('sanitizePlatformSettingsPatch clamps bounds and never retains injected API keys', () => {
    const sanitized = sanitizePlatformSettingsPatch({
      defaultProvider: 'openai',
      fallbackProvider: 'gemini',
      requestTimeoutMs: 999_999,
      maxRetries: 99,
      exhaustionAction: 'block',
      apiKey: 'should-be-dropped',
      geminiApiKey: 'should-be-dropped',
      openaiApiKey: 'should-be-dropped',
    });

    expect(sanitized.defaultProvider).toBe('openai');
    expect(sanitized.fallbackProvider).toBe('gemini');
    expect(sanitized.requestTimeoutMs).toBe(120_000);
    expect(sanitized.maxRetries).toBe(3);
    expect(sanitized.exhaustionAction).toBe('block');
    expect('apiKey' in sanitized).toBe(false);
    expect('geminiApiKey' in sanitized).toBe(false);
    expect('openaiApiKey' in sanitized).toBe(false);
  });

  it('checkQuotaAllowance enforces isolate_memory limits and blocks once exhausted', async () => {
    const base = getDefaultPlatformSettings();
    await savePlatformSettings(
      {
        ...base,
        exhaustionAction: 'block',
        quotas: {
          ...base.quotas,
          guest: {
            ...base.quotas.guest,
            dailyQuestions: 2,
          },
        },
      },
      {
        actorUserId: null,
        role: 'admin',
        actorLabel: 'test-admin',
        authMode: 'admin_key',
      },
    );

    const first = await checkQuotaAllowance({
      subjectKey: 'guest:test-1',
      plan: 'guest',
      mode: 'qa',
    });
    expect(first.allowed).toBe(true);
    expect(first.summary.enforcementScope).toBe('isolate_memory');

    await recordPlatformUsageEvent({
      requestId: 'tr-1',
      userId: null,
      subjectKey: 'guest:test-1',
      plan: 'guest',
      mode: 'qa',
      provider: 'gemini',
      status: 'ok',
    });
    await recordPlatformUsageEvent({
      requestId: 'tr-2',
      userId: null,
      subjectKey: 'guest:test-1',
      plan: 'guest',
      mode: 'qa',
      provider: 'gemini',
      status: 'ok',
    });

    const third = await checkQuotaAllowance({
      subjectKey: 'guest:test-1',
      plan: 'guest',
      mode: 'qa',
    });
    expect(third.allowed).toBe(false);
    expect(third.reason).toBe('daily_questions');
    expect(third.action).toBe('block');
  });

  it('sanitizeCuratedContentInput prevents silent promotion to verified without refs and explicit review', () => {
    const noRefs = sanitizeCuratedContentInput(
      {
        lessonKey: 'shabbat-test',
        kind: 'daily_halacha',
        titleEn: 'Test',
        canonicalRefs: [],
        verificationStatus: 'verified',
      },
      { allowVerify: true },
    );
    expect(noRefs.ok).toBe(false);

    const noAllow = sanitizeCuratedContentInput(
      {
        lessonKey: 'shabbat-test',
        kind: 'daily_halacha',
        titleEn: 'Test',
        canonicalRefs: ['Shulchan Aruch, Orach Chayim 318:1'],
        verificationStatus: 'verified',
      },
      { allowVerify: false },
    );
    expect(noAllow.ok).toBe(false);

    const validVerified = sanitizeCuratedContentInput(
      {
        lessonKey: 'shabbat-test',
        kind: 'daily_halacha',
        titleEn: 'Test',
        canonicalRefs: ['Shulchan Aruch, Orach Chayim 318:1'],
        verificationStatus: 'verified',
      },
      { allowVerify: true },
    );
    expect(validVerified.ok).toBe(true);
    if (validVerified.ok) {
      expect(validVerified.item.verificationStatus).toBe('verified');
    }
  });

  it('handleTorahAdminGet fails closed when unauthorized and returns null DB stats (no fabricated metrics) when authorized', async () => {
    const unauthRes = await handleTorahAdminGet(new Request('https://example.test/api/torah/admin'));
    expect([401, 403, 503]).toContain(unauthRes.status);

    process.env['TORAH_ADMIN_KEY'] = 'admin-get-test-secret-789';
    const authRes = await handleTorahAdminGet(
      new Request('https://example.test/api/torah/admin', {
        headers: { 'x-torah-admin-key': 'admin-get-test-secret-789' },
      }),
    );
    expect(authRes.status).toBe(200);
    const payload = (await authRes.json()) as {
      ok: boolean;
      stats: {
        registeredUsers: number | null;
        activeUsers24h: number | null;
        costEstimateAvailable: boolean;
        rateLimitScope: string;
      };
    };
    expect(payload.ok).toBe(true);
    expect(payload.stats.registeredUsers).toBeNull();
    expect(payload.stats.activeUsers24h).toBeNull();
    expect(payload.stats.costEstimateAvailable).toBe(false);
    expect(payload.stats.rateLimitScope).toBe('isolate_memory');
  });
});
