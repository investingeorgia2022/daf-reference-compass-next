-- Stage 3: Interactive Torah AI Rabbi & Smart Chavruta Learning
-- Additive, non-destructive migration. NOT executed against any remote database.
-- Extends ruling_kind constraints with 'disputed', adds Stage 3 metadata columns
-- on sessions and messages, and adds torah_learning_progress with strict per-user RLS.

do $$
declare
  c_row record;
begin
  for c_row in
    select conname
    from pg_constraint
    where conrelid = 'public.torah_source_chunks'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%ruling_kind%'
  loop
    execute format('alter table public.torah_source_chunks drop constraint %I', c_row.conname);
  end loop;
end $$;

alter table public.torah_source_chunks
  add constraint torah_source_chunks_ruling_kind_check
  check (ruling_kind in ('din', 'minhag', 'segulah', 'practice', 'disputed', 'aggadah', 'commentary'));

do $$
declare
  c_row record;
begin
  for c_row in
    select conname
    from pg_constraint
    where conrelid = 'public.torah_saved_references'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%ruling_kind%'
  loop
    execute format('alter table public.torah_saved_references drop constraint %I', c_row.conname);
  end loop;
end $$;

alter table public.torah_saved_references
  add constraint torah_saved_references_ruling_kind_check
  check (ruling_kind is null or ruling_kind in ('din', 'minhag', 'segulah', 'practice', 'disputed', 'aggadah', 'commentary'));

alter table public.torah_ai_sessions
  add column if not exists mode text not null default 'qa'
    check (mode in ('qa', 'teacher', 'daily_halachot'));

alter table public.torah_ai_sessions
  add column if not exists study_level text not null default 'intermediate'
    check (study_level in ('beginner', 'intermediate', 'advanced'));

alter table public.torah_ai_messages
  add column if not exists learning_mode text not null default 'qa'
    check (learning_mode in ('qa', 'teacher', 'daily_halachot'));

alter table public.torah_ai_messages
  add column if not exists study_level text
    check (study_level is null or study_level in ('beginner', 'intermediate', 'advanced'));

alter table public.torah_ai_messages
  add column if not exists conflicts jsonb not null default '[]'::jsonb;

alter table public.torah_ai_messages
  add column if not exists layer_summary jsonb;

alter table public.torah_ai_messages
  add column if not exists clarification_question text;

alter table public.torah_ai_messages
  add column if not exists teacher_evaluation jsonb;

alter table public.torah_ai_messages
  add column if not exists daily_halachot jsonb not null default '[]'::jsonb;

create table if not exists public.torah_learning_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_key text not null,
  topic text not null,
  mode text not null default 'daily_halachot'
    check (mode in ('qa', 'teacher', 'daily_halachot')),
  study_level text not null default 'intermediate'
    check (study_level in ('beginner', 'intermediate', 'advanced')),
  completed_halachot integer not null default 0 check (completed_halachot >= 0 and completed_halachot <= 10),
  total_halachot integer not null default 2 check (total_halachot >= 1 and total_halachot <= 10),
  last_score integer check (last_score is null or (last_score >= 0 and last_score <= 100)),
  notes text,
  updated_at timestamptz not null default now(),
  unique (user_id, lesson_key)
);

create index if not exists torah_learning_progress_user_updated_idx
  on public.torah_learning_progress (user_id, updated_at desc);

alter table public.torah_learning_progress enable row level security;

revoke all on public.torah_learning_progress from anon, public;
grant select, insert, update, delete on public.torah_learning_progress to authenticated;

drop policy if exists "Users select own torah learning progress" on public.torah_learning_progress;
create policy "Users select own torah learning progress"
  on public.torah_learning_progress for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own torah learning progress" on public.torah_learning_progress;
create policy "Users insert own torah learning progress"
  on public.torah_learning_progress for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own torah learning progress" on public.torah_learning_progress;
create policy "Users update own torah learning progress"
  on public.torah_learning_progress for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own torah learning progress" on public.torah_learning_progress;
create policy "Users delete own torah learning progress"
  on public.torah_learning_progress for delete
  to authenticated
  using (auth.uid() = user_id);

drop trigger if exists torah_learning_progress_touch_updated_at on public.torah_learning_progress;
create trigger torah_learning_progress_touch_updated_at
  before update on public.torah_learning_progress
  for each row
  execute function public.touch_torah_session_updated_at();
