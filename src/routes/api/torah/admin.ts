import { createFileRoute } from '@tanstack/react-router';
import { ensureChavrutaRuntimeEnv } from '@/server/chavrutaRoomStore';
import { isAllowedRequestOrigin } from '@/server/geminiRouter';
import { isValidUuid } from '@/server/torahAiAuth';
import {
  buildAdminDiagnosticsReport,
  createServiceRoleClient,
  getPlatformAdminStats,
  sanitizeCuratedContentInput,
  savePlatformSettings,
  verifyTorahAdmin,
  writeAdminAuditLog,
} from '@/server/torahPlatformConfig';
import type {
  TorahCuratedContentItem,
  TorahSubscriptionPlan,
  TorahSubscriptionStatus,
} from '@/features/torahAi/torahPlatformTypes';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function mapContentRow(row: Record<string, unknown>): TorahCuratedContentItem {
  return {
    id: String(row['id'] ?? ''),
    lessonKey: String(row['lesson_key'] ?? ''),
    kind: (row['kind'] || 'daily_halacha') as TorahCuratedContentItem['kind'],
    titleKa: String(row['title_ka'] ?? ''),
    titleHe: String(row['title_he'] ?? ''),
    titleEn: String(row['title_en'] ?? ''),
    summaryKa: String(row['summary_ka'] ?? ''),
    summaryHe: String(row['summary_he'] ?? ''),
    summaryEn: String(row['summary_en'] ?? ''),
    canonicalRefs: Array.isArray(row['canonical_refs'])
      ? (row['canonical_refs'] as unknown[]).map(String)
      : [],
    verificationStatus: (row['verification_status'] ||
      'pending_review') as TorahCuratedContentItem['verificationStatus'],
    featured: Boolean(row['featured']),
    sortOrder: Number(row['sort_order'] ?? 100),
    reviewNote: typeof row['review_note'] === 'string' ? row['review_note'] : null,
    reviewedAt: typeof row['reviewed_at'] === 'string' ? row['reviewed_at'] : null,
    updatedAt: String(row['updated_at'] ?? new Date().toISOString()),
  };
}

export async function handleTorahAdminGet(request: Request): Promise<Response> {
  const runtimeEnv = await ensureChavrutaRuntimeEnv(request);
  const auth = await verifyTorahAdmin(request, runtimeEnv);
  if (!auth.ok) {
    return json({ error: auth.code, message: auth.message }, auth.status);
  }

  const url = new URL(request.url);
  if (url.searchParams.get('include') === 'diagnostics') {
    const diagnostics = await buildAdminDiagnosticsReport(auth.admin, runtimeEnv);
    return json({ ok: true, diagnostics });
  }

  const { stats, settings, auditLog } = await getPlatformAdminStats(runtimeEnv);

  let curatedContent: TorahCuratedContentItem[] = [];
  let contentMigrationRequired = false;
  const adminClient = createServiceRoleClient(runtimeEnv);
  if (adminClient) {
    try {
      const { data, error } = await adminClient
        .from('torah_curated_content')
        .select('*')
        .order('sort_order', { ascending: true })
        .limit(100);
      if (error) contentMigrationRequired = true;
      else if (Array.isArray(data)) {
        curatedContent = data.map((r) => mapContentRow(r as Record<string, unknown>));
      }
    } catch {
      contentMigrationRequired = true;
    }
  } else {
    contentMigrationRequired = true;
  }

  return json({
    ok: true,
    admin: {
      actorLabel: auth.admin.actorLabel,
      role: auth.admin.role,
      authMode: auth.admin.authMode,
    },
    stats,
    settings,
    curatedContent,
    contentMigrationRequired,
    auditLog,
  });
}

export async function handleTorahAdminPost(request: Request): Promise<Response> {
  const runtimeEnv = await ensureChavrutaRuntimeEnv(request);
  if (!isAllowedRequestOrigin(request, runtimeEnv)) {
    return json({ error: 'origin_forbidden', message: 'Request origin is not permitted.' }, 403);
  }

  const auth = await verifyTorahAdmin(request, runtimeEnv);
  if (!auth.ok) {
    return json({ error: auth.code, message: auth.message }, auth.status);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ error: 'invalid_json', message: 'Expected a JSON object.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid_json', message: 'Invalid JSON request body.' }, 400);
  }

  const action = typeof body['action'] === 'string' ? body['action'].trim() : '';

  if (action === 'update_settings') {
    const patch =
      body['settings'] && typeof body['settings'] === 'object' && !Array.isArray(body['settings'])
        ? (body['settings'] as Record<string, unknown>)
        : body;
    const saved = await savePlatformSettings(patch, auth.admin, runtimeEnv);
    return json({
      ok: true,
      settings: saved.settings,
      persisted: saved.persisted,
      migrationRequired: saved.migrationRequired,
    });
  }

  const adminClient = createServiceRoleClient(runtimeEnv);
  if (!adminClient) {
    return json(
      {
        error: 'service_role_unconfigured',
        message: 'SUPABASE_SERVICE_ROLE_KEY is required for database admin mutations.',
      },
      503,
    );
  }

  if (action === 'upsert_content') {
    const rawContent =
      body['content'] && typeof body['content'] === 'object' && !Array.isArray(body['content'])
        ? (body['content'] as Record<string, unknown>)
        : {};
    const allowVerify = body['confirmVerified'] === true;
    const validated = sanitizeCuratedContentInput(rawContent, { allowVerify });
    if (!validated.ok) {
      return json({ error: 'invalid_content', message: validated.message }, 400);
    }
    const item = validated.item;
    const nowIso = new Date().toISOString();

    const { data, error } = await adminClient
      .from('torah_curated_content')
      .upsert(
        {
          lesson_key: item.lessonKey,
          kind: item.kind,
          title_ka: item.titleKa,
          title_he: item.titleHe,
          title_en: item.titleEn,
          summary_ka: item.summaryKa,
          summary_he: item.summaryHe,
          summary_en: item.summaryEn,
          canonical_refs: item.canonicalRefs,
          verification_status: item.verificationStatus,
          featured: item.featured,
          sort_order: item.sortOrder,
          review_note: item.reviewNote ?? null,
          reviewed_by: item.verificationStatus === 'verified' ? auth.admin.actorUserId : null,
          reviewed_at: item.verificationStatus === 'verified' ? nowIso : null,
          updated_at: nowIso,
        },
        { onConflict: 'lesson_key' },
      )
      .select('*')
      .single();

    if (error || !data) {
      return json(
        { error: 'db_error', message: 'Failed to save curated content. Verify Stage 6 migration.' },
        500,
      );
    }

    await writeAdminAuditLog(
      auth.admin,
      'upsert_content',
      'curated_content',
      item.lessonKey,
      {
        kind: item.kind,
        verificationStatus: item.verificationStatus,
        refCount: item.canonicalRefs.length,
      },
      runtimeEnv,
    );

    return json({ ok: true, content: mapContentRow(data as Record<string, unknown>) });
  }

  if (action === 'delete_content') {
    const contentId = typeof body['contentId'] === 'string' ? body['contentId'].trim() : '';
    if (!isValidUuid(contentId)) {
      return json({ error: 'invalid_content_id', message: 'Invalid contentId.' }, 400);
    }
    const { error } = await adminClient
      .from('torah_curated_content')
      .delete()
      .eq('id', contentId);
    if (error) {
      return json({ error: 'db_error', message: 'Failed to delete curated content.' }, 500);
    }
    await writeAdminAuditLog(
      auth.admin,
      'delete_content',
      'curated_content',
      contentId,
      {},
      runtimeEnv,
    );
    return json({ ok: true, deletedContentId: contentId });
  }

  if (action === 'update_subscription') {
    const targetUserId = typeof body['userId'] === 'string' ? body['userId'].trim() : '';
    if (!isValidUuid(targetUserId)) {
      return json({ error: 'invalid_user_id', message: 'Invalid userId.' }, 400);
    }
    const planRaw = body['plan'];
    const plan: TorahSubscriptionPlan =
      planRaw === 'premium' || planRaw === 'scholar' ? planRaw : 'free';
    const statusRaw = body['status'];
    const status: TorahSubscriptionStatus =
      statusRaw === 'active' ||
      statusRaw === 'trialing' ||
      statusRaw === 'past_due' ||
      statusRaw === 'canceled' ||
      statusRaw === 'inactive'
        ? statusRaw
        : 'active';

    const { error } = await adminClient.from('torah_subscriptions').upsert(
      {
        user_id: targetUserId,
        plan,
        status,
        billing_provider: 'manual',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
    if (error) {
      return json({ error: 'db_error', message: 'Failed to update subscription.' }, 500);
    }
    await writeAdminAuditLog(
      auth.admin,
      'update_subscription',
      'subscription',
      targetUserId,
      { plan, status },
      runtimeEnv,
    );
    return json({ ok: true, userId: targetUserId, plan, status });
  }

  return json({ error: 'invalid_action', message: 'Unsupported admin action.' }, 400);
}

export const Route = createFileRoute('/api/torah/admin')({
  server: {
    handlers: {
      GET: ({ request }) => handleTorahAdminGet(request),
      POST: ({ request }) => handleTorahAdminPost(request),
    },
  },
});
