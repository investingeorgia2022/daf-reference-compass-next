-- Stage 6: Administration, Quotas, Provider-Independent Subscriptions, User Preferences & Curated Content
-- DO NOT run automatically in production. Apply to designated staging Supabase first and verify RLS.

create extension if not exists pgcrypto;

-- 1. Server-managed user roles (never writable by end users)
create table if not exists public.torah_user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'moderator', 'admin')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id) on delete set null
);

alter table public.torah_user_roles enable row level security;

drop policy if exists "torah_user_roles_select_own" on public.torah_user_roles;
create policy "torah_user_roles_select_own"
  on public.torah_user_roles
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 2. Platform AI provider & quota settings (NO API KEYS stored here — secrets stay in Worker env)
create table if not exists public.torah_platform_settings (
  id text primary key check (id = 'default'),
  default_provider text not null default 'gemini' check (default_provider in ('gemini', 'openai')),
  fallback_provider text not null default 'openai' check (fallback_provider in ('none', 'gemini', 'openai')),
  gemini_enabled boolean not null default true,
  openai_enabled boolean not null default true,
  gemini_model text not null default 'gemini-flash-latest',
  openai_model text not null default 'gpt-4o-mini',
  request_timeout_ms integer not null default 45000 check (request_timeout_ms between 5000 and 120000),
  max_retries integer not null default 1 check (max_retries between 0 and 3),
  exhaustion_action text not null default 'block' check (exhaustion_action in ('block', 'fallback_lite', 'notice')),
  quotas jsonb not null default jsonb_build_object(
    'guest', jsonb_build_object('dailyQuestions', 10, 'monthlyQuestions', 60, 'dailyTeacherLessons', 3, 'dailyHalachot', 5, 'dailyDeepStudy', 2),
    'free', jsonb_build_object('dailyQuestions', 25, 'monthlyQuestions', 300, 'dailyTeacherLessons', 8, 'dailyHalachot', 10, 'dailyDeepStudy', 5),
    'premium', jsonb_build_object('dailyQuestions', 150, 'monthlyQuestions', 2500, 'dailyTeacherLessons', 50, 'dailyHalachot', 50, 'dailyDeepStudy', 40),
    'scholar', jsonb_build_object('dailyQuestions', 500, 'monthlyQuestions', 10000, 'dailyTeacherLessons', 200, 'dailyHalachot', 200, 'dailyDeepStudy', 150)
  ),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.torah_platform_settings enable row level security;

-- No anon/authenticated write policy; service-role or verified admin endpoint manages updates.

-- 3. Provider-independent subscription & entitlement records (read-own only; server-written)
create table if not exists public.torah_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'premium', 'scholar')),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'canceled', 'inactive')),
  billing_provider text not null default 'none' check (billing_provider in ('none', 'stripe', 'paddle', 'manual')),
  external_customer_id text,
  external_subscription_id text,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.torah_subscriptions enable row level security;

drop policy if exists "torah_subscriptions_select_own" on public.torah_subscriptions;
create policy "torah_subscriptions_select_own"
  on public.torah_subscriptions
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 4. Real usage & provider telemetry events (no secrets, no raw prompts, no unrevealed answers)
create table if not exists public.torah_usage_events (
  id uuid primary key default gen_random_uuid(),
  request_id text not null,
  user_id uuid references auth.users (id) on delete set null,
  subject_key text not null,
  plan text not null default 'guest' check (plan in ('guest', 'free', 'premium', 'scholar')),
  mode text not null,
  provider text not null check (provider in ('gemini', 'openai', 'none')),
  model text,
  status text not null check (status in ('ok', 'error', 'timeout', 'quota_blocked')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  prompt_tokens integer check (prompt_tokens is null or prompt_tokens >= 0),
  completion_tokens integer check (completion_tokens is null or completion_tokens >= 0),
  error_code text,
  created_at timestamptz not null default now()
);

create index if not exists idx_torah_usage_events_subject_created
  on public.torah_usage_events (subject_key, created_at desc);
create index if not exists idx_torah_usage_events_user_created
  on public.torah_usage_events (user_id, created_at desc);
create index if not exists idx_torah_usage_events_provider_created
  on public.torah_usage_events (provider, created_at desc);

alter table public.torah_usage_events enable row level security;

drop policy if exists "torah_usage_events_select_own" on public.torah_usage_events;
create policy "torah_usage_events_select_own"
  on public.torah_usage_events
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 5. User learning preferences (owner read/write)
create table if not exists public.torah_user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ui_lang text not null default 'ka' check (ui_lang in ('ka', 'he', 'en')),
  study_level text not null default 'intermediate' check (study_level in ('beginner', 'intermediate', 'advanced')),
  default_scope text not null default 'all',
  updated_at timestamptz not null default now()
);

alter table public.torah_user_preferences enable row level security;

drop policy if exists "torah_user_preferences_own_all" on public.torah_user_preferences;
create policy "torah_user_preferences_own_all"
  on public.torah_user_preferences
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. Admin curated educational content (preserves source refs & explicit verification state)
create table if not exists public.torah_curated_content (
  id uuid primary key default gen_random_uuid(),
  lesson_key text not null unique,
  kind text not null check (kind in ('daily_halacha', 'topic', 'featured', 'translation')),
  title_ka text not null default '',
  title_he text not null default '',
  title_en text not null default '',
  summary_ka text not null default '',
  summary_he text not null default '',
  summary_en text not null default '',
  canonical_refs text[] not null default '{}',
  verification_status text not null default 'pending_review' check (verification_status in ('unverified', 'pending_review', 'verified')),
  featured boolean not null default false,
  sort_order integer not null default 100,
  review_note text,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Guard: a curated item may only be marked 'verified' when it cites at least one canonical source ref
alter table public.torah_curated_content
  drop constraint if exists chk_curated_verified_requires_ref;
alter table public.torah_curated_content
  add constraint chk_curated_verified_requires_ref
  check (verification_status <> 'verified' or cardinality(canonical_refs) > 0);

alter table public.torah_curated_content enable row level security;

drop policy if exists "torah_curated_content_public_read" on public.torah_curated_content;
create policy "torah_curated_content_public_read"
  on public.torah_curated_content
  for select
  to anon, authenticated
  using (verification_status = 'verified');

-- 7. Admin audit log (no secrets; service-role/admin only)
create table if not exists public.torah_admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_label text not null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_torah_admin_audit_created
  on public.torah_admin_audit_log (created_at desc);

alter table public.torah_admin_audit_log enable row level security;
