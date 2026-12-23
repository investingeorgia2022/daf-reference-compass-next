-- Interactive Torah AI Rabbi: verified pgvector source corpus, persistent user sessions,
-- messages, and saved references with strict Row Level Security (RLS).

create extension if not exists vector;

-- 1. Verified Torah source corpus (public read for verified=true; writes restricted to service role).
create table if not exists public.torah_source_chunks (
  id uuid primary key default gen_random_uuid(),
  corpus text not null check (
    corpus in ('torah', 'talmud', 'halacha', 'rishonim', 'acharonim', 'kabbalah', 'sefaria')
  ),
  canonical_ref text not null unique,
  he_ref text,
  book text not null,
  chapter text,
  daf text,
  siman text,
  seif text,
  author text,
  tradition text not null default 'general' check (
    tradition in ('sephardic', 'ashkenazi', 'general')
  ),
  ruling_kind text not null default 'commentary' check (
    ruling_kind in ('din', 'minhag', 'segulah', 'practice', 'aggadah', 'commentary')
  ),
  he_text text,
  en_text text,
  ka_text text,
  source_url text,
  embedding vector(768),
  tsv tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(canonical_ref, '') || ' ' ||
      coalesce(he_ref, '') || ' ' ||
      coalesce(book, '') || ' ' ||
      coalesce(author, '') || ' ' ||
      coalesce(he_text, '') || ' ' ||
      coalesce(en_text, '') || ' ' ||
      coalesce(ka_text, '')
    )
  ) stored,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists torah_source_chunks_corpus_verified_idx
  on public.torah_source_chunks (corpus, verified);

create index if not exists torah_source_chunks_tsv_idx
  on public.torah_source_chunks using gin (tsv);

create index if not exists torah_source_chunks_embedding_idx
  on public.torah_source_chunks using hnsw (embedding vector_cosine_ops)
  where embedding is not null and verified = true;

alter table public.torah_source_chunks enable row level security;

drop policy if exists "Public can read verified torah sources" on public.torah_source_chunks;
create policy "Public can read verified torah sources"
  on public.torah_source_chunks
  for select
  to anon, authenticated
  using (verified = true);

-- Hybrid vector + lexical retrieval function (runs as invoker so RLS applies).
create or replace function public.match_torah_sources(
  query_text text default '',
  query_embedding vector(768) default null,
  corpus_filter text default null,
  match_count integer default 8
)
returns table (
  id uuid,
  corpus text,
  canonical_ref text,
  he_ref text,
  book text,
  chapter text,
  daf text,
  siman text,
  seif text,
  author text,
  tradition text,
  ruling_kind text,
  he_text text,
  en_text text,
  ka_text text,
  source_url text,
  score double precision
)
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select
      nullif(btrim(coalesce(query_text, '')), '') as q_text,
      nullif(lower(btrim(coalesce(corpus_filter, ''))), 'all') as c_filter,
      least(greatest(coalesce(match_count, 8), 1), 20) as lim
  ),
  scored as (
    select
      c.id,
      c.corpus,
      c.canonical_ref,
      c.he_ref,
      c.book,
      c.chapter,
      c.daf,
      c.siman,
      c.seif,
      c.author,
      c.tradition,
      c.ruling_kind,
      c.he_text,
      c.en_text,
      c.ka_text,
      c.source_url,
      (
        case
          when query_embedding is not null and c.embedding is not null
            then (1.0 - (c.embedding <=> query_embedding)) * 0.72
          else 0.0
        end
        +
        case
          when p.q_text is not null and c.tsv @@ plainto_tsquery('simple', p.q_text)
            then least(ts_rank_cd(c.tsv, plainto_tsquery('simple', p.q_text)) * 0.45, 0.45)
          when p.q_text is not null and (
            c.canonical_ref ilike '%' || p.q_text || '%'
            or coalesce(c.he_ref, '') ilike '%' || p.q_text || '%'
            or coalesce(c.book, '') ilike '%' || p.q_text || '%'
          )
            then 0.35
          else 0.0
        end
      )::double precision as score
    from public.torah_source_chunks c
    cross join params p
    where c.verified = true
      and (p.c_filter is null or p.c_filter = '' or c.corpus = p.c_filter)
      and (
        (query_embedding is not null and c.embedding is not null)
        or (
          p.q_text is not null and (
            c.tsv @@ plainto_tsquery('simple', p.q_text)
            or c.canonical_ref ilike '%' || p.q_text || '%'
            or coalesce(c.he_ref, '') ilike '%' || p.q_text || '%'
            or coalesce(c.book, '') ilike '%' || p.q_text || '%'
            or coalesce(c.he_text, '') ilike '%' || p.q_text || '%'
            or coalesce(c.en_text, '') ilike '%' || p.q_text || '%'
            or coalesce(c.ka_text, '') ilike '%' || p.q_text || '%'
          )
        )
      )
  )
  select
    s.id,
    s.corpus,
    s.canonical_ref,
    s.he_ref,
    s.book,
    s.chapter,
    s.daf,
    s.siman,
    s.seif,
    s.author,
    s.tradition,
    s.ruling_kind,
    s.he_text,
    s.en_text,
    s.ka_text,
    s.source_url,
    s.score
  from scored s
  where s.score > 0.05
  order by s.score desc
  limit (select lim from params);
$$;

grant execute on function public.match_torah_sources(text, vector(768), text, integer) to anon, authenticated;

-- 2. Authenticated conversation sessions (strict per-user ownership).
create table if not exists public.torah_ai_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  language text not null default 'ka' check (language in ('ka', 'he', 'en')),
  topic_scope text not null default 'all' check (
    topic_scope in ('all', 'torah', 'talmud', 'halacha', 'rishonim', 'acharonim', 'kabbalah')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists torah_ai_sessions_user_updated_idx
  on public.torah_ai_sessions (user_id, updated_at desc);

alter table public.torah_ai_sessions enable row level security;

drop policy if exists "Users select own torah sessions" on public.torah_ai_sessions;
create policy "Users select own torah sessions"
  on public.torah_ai_sessions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own torah sessions" on public.torah_ai_sessions;
create policy "Users insert own torah sessions"
  on public.torah_ai_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own torah sessions" on public.torah_ai_sessions;
create policy "Users update own torah sessions"
  on public.torah_ai_sessions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own torah sessions" on public.torah_ai_sessions;
create policy "Users delete own torah sessions"
  on public.torah_ai_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. Authenticated conversation messages (strict per-user + session ownership).
create table if not exists public.torah_ai_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.torah_ai_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  verification_status text check (verification_status in ('verified', 'partial', 'insufficient')),
  uncertainty_note text,
  citations jsonb not null default '[]'::jsonb,
  opinions jsonb not null default '{}'::jsonb,
  ruling_breakdown jsonb not null default '{}'::jsonb,
  follow_ups jsonb not null default '[]'::jsonb,
  provider text,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists torah_ai_messages_session_created_idx
  on public.torah_ai_messages (session_id, created_at asc);

create index if not exists torah_ai_messages_user_idx
  on public.torah_ai_messages (user_id);

alter table public.torah_ai_messages enable row level security;

drop policy if exists "Users select own torah messages" on public.torah_ai_messages;
create policy "Users select own torah messages"
  on public.torah_ai_messages for select
  to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.torah_ai_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "Users insert own torah messages" on public.torah_ai_messages;
create policy "Users insert own torah messages"
  on public.torah_ai_messages for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.torah_ai_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

drop policy if exists "Users update own torah messages" on public.torah_ai_messages;
create policy "Users update own torah messages"
  on public.torah_ai_messages for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own torah messages" on public.torah_ai_messages;
create policy "Users delete own torah messages"
  on public.torah_ai_messages for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. Saved source references / bookmarks (strict per-user ownership).
create table if not exists public.torah_saved_references (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid references public.torah_ai_sessions(id) on delete set null,
  canonical_ref text not null,
  label text not null,
  he_text text,
  excerpt text,
  quote_type text not null default 'paraphrase' check (quote_type in ('direct', 'paraphrase')),
  ruling_kind text check (
    ruling_kind in ('din', 'minhag', 'segulah', 'practice', 'aggadah', 'commentary')
  ),
  source_url text,
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, canonical_ref)
);

create index if not exists torah_saved_references_user_created_idx
  on public.torah_saved_references (user_id, created_at desc);

alter table public.torah_saved_references enable row level security;

drop policy if exists "Users select own saved torah refs" on public.torah_saved_references;
create policy "Users select own saved torah refs"
  on public.torah_saved_references for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own saved torah refs" on public.torah_saved_references;
create policy "Users insert own saved torah refs"
  on public.torah_saved_references for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own saved torah refs" on public.torah_saved_references;
create policy "Users update own saved torah refs"
  on public.torah_saved_references for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own saved torah refs" on public.torah_saved_references;
create policy "Users delete own saved torah refs"
  on public.torah_saved_references for delete
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.touch_torah_session_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists torah_ai_sessions_touch_updated_at on public.torah_ai_sessions;
create trigger torah_ai_sessions_touch_updated_at
  before update on public.torah_ai_sessions
  for each row
  execute function public.touch_torah_session_updated_at();
