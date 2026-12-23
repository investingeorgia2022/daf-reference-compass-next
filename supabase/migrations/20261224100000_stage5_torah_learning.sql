-- =============================================================================
-- STAGE 5: Complete Torah Learning Experience (Additive Migration)
-- Do NOT execute automatically against production; apply via Supabase CLI / SQL editor.
-- Extends Stage 2 & Stage 3 schemas without breaking existing rows or queries.
-- =============================================================================

-- 1. Extend allowed learning modes on existing Stage 2/3 tables
alter table public.torah_ai_sessions
  drop constraint if exists torah_ai_sessions_mode_check;
alter table public.torah_ai_sessions
  add constraint torah_ai_sessions_mode_check
  check (mode in ('qa', 'teacher', 'daily_halachot', 'deep_study', 'compare_opinions', 'structured_study'));

alter table public.torah_ai_messages
  drop constraint if exists torah_ai_messages_learning_mode_check;
alter table public.torah_ai_messages
  add constraint torah_ai_messages_learning_mode_check
  check (learning_mode in ('qa', 'teacher', 'daily_halachot', 'deep_study', 'compare_opinions', 'structured_study'));

alter table public.torah_learning_progress
  drop constraint if exists torah_learning_progress_mode_check;
alter table public.torah_learning_progress
  add constraint torah_learning_progress_mode_check
  check (mode in ('qa', 'teacher', 'daily_halachot', 'deep_study', 'compare_opinions', 'structured_study'));

-- 2. Optional Stage 5 metadata columns on assistant messages
alter table public.torah_ai_messages
  add column if not exists structured_lesson jsonb default null,
  add column if not exists deep_study_layers jsonb default '[]'::jsonb;

-- 3. Bookmarked questions & explanations (per-user RLS)
create table if not exists public.torah_bookmarked_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid references public.torah_ai_sessions (id) on delete set null,
  message_id uuid references public.torah_ai_messages (id) on delete set null,
  question text not null,
  answer_summary text not null default '',
  topic_scope text not null default 'all',
  learning_mode text not null default 'qa',
  canonical_refs jsonb not null default '[]'::jsonb,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_torah_bookmarked_questions_user_created
  on public.torah_bookmarked_questions (user_id, created_at desc);

alter table public.torah_bookmarked_questions enable row level security;

drop policy if exists torah_bookmarked_questions_select_own on public.torah_bookmarked_questions;
create policy torah_bookmarked_questions_select_own
  on public.torah_bookmarked_questions for select
  using (auth.uid() = user_id);

drop policy if exists torah_bookmarked_questions_insert_own on public.torah_bookmarked_questions;
create policy torah_bookmarked_questions_insert_own
  on public.torah_bookmarked_questions for insert
  with check (auth.uid() = user_id);

drop policy if exists torah_bookmarked_questions_update_own on public.torah_bookmarked_questions;
create policy torah_bookmarked_questions_update_own
  on public.torah_bookmarked_questions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists torah_bookmarked_questions_delete_own on public.torah_bookmarked_questions;
create policy torah_bookmarked_questions_delete_own
  on public.torah_bookmarked_questions for delete
  using (auth.uid() = user_id);

-- 4. Real study events powering streaks, accuracy, studied topics, and history
create table if not exists public.torah_study_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event_type text not null check (
    event_type in (
      'lesson_completed',
      'answer_correct',
      'answer_incorrect',
      'topic_studied',
      'chavruta_discussion_saved'
    )
  ),
  lesson_key text,
  topic text not null,
  topic_scope text not null default 'all',
  mode text not null default 'qa' check (
    mode in ('qa', 'teacher', 'daily_halachot', 'deep_study', 'compare_opinions', 'structured_study')
  ),
  study_level text not null default 'intermediate' check (
    study_level in ('beginner', 'intermediate', 'advanced')
  ),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_torah_study_events_user_created
  on public.torah_study_events (user_id, created_at desc);

create index if not exists idx_torah_study_events_user_type
  on public.torah_study_events (user_id, event_type);

alter table public.torah_study_events enable row level security;

drop policy if exists torah_study_events_select_own on public.torah_study_events;
create policy torah_study_events_select_own
  on public.torah_study_events for select
  using (auth.uid() = user_id);

drop policy if exists torah_study_events_insert_own on public.torah_study_events;
create policy torah_study_events_insert_own
  on public.torah_study_events for insert
  with check (auth.uid() = user_id);

drop policy if exists torah_study_events_delete_own on public.torah_study_events;
create policy torah_study_events_delete_own
  on public.torah_study_events for delete
  using (auth.uid() = user_id);

-- 5. Saved Smart Chavruta discussions (highlights, pinned sources, transcript snapshot)
create table if not exists public.torah_chavruta_saved_discussions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  room_id text,
  room_title text not null,
  invite_code text,
  folio_label text,
  source_ref text,
  source_text text,
  highlights jsonb not null default '[]'::jsonb,
  messages jsonb not null default '[]'::jsonb,
  summary_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_torah_chavruta_saved_user_updated
  on public.torah_chavruta_saved_discussions (user_id, updated_at desc);

alter table public.torah_chavruta_saved_discussions enable row level security;

drop policy if exists torah_chavruta_saved_select_own on public.torah_chavruta_saved_discussions;
create policy torah_chavruta_saved_select_own
  on public.torah_chavruta_saved_discussions for select
  using (auth.uid() = user_id);

drop policy if exists torah_chavruta_saved_insert_own on public.torah_chavruta_saved_discussions;
create policy torah_chavruta_saved_insert_own
  on public.torah_chavruta_saved_discussions for insert
  with check (auth.uid() = user_id);

drop policy if exists torah_chavruta_saved_update_own on public.torah_chavruta_saved_discussions;
create policy torah_chavruta_saved_update_own
  on public.torah_chavruta_saved_discussions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists torah_chavruta_saved_delete_own on public.torah_chavruta_saved_discussions;
create policy torah_chavruta_saved_delete_own
  on public.torah_chavruta_saved_discussions for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_torah_chavruta_saved_updated on public.torah_chavruta_saved_discussions;
create trigger trg_torah_chavruta_saved_updated
  before update on public.torah_chavruta_saved_discussions
  for each row execute function public.touch_torah_session_updated_at();
