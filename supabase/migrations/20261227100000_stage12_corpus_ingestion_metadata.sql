-- Stage 12.1: additive audit metadata for staged Torah corpus ingestion.
alter table public.torah_source_chunks
  add column if not exists source_meta jsonb not null default '{}'::jsonb,
  add column if not exists batch_id text,
  add column if not exists content_sha256 text,
  add column if not exists embedding_model text,
  add column if not exists embedding_dim integer,
  add column if not exists pipeline_version text,
  add column if not exists verified_at timestamptz;

alter table public.torah_source_chunks
  drop constraint if exists torah_source_chunks_embedding_dim_check;
alter table public.torah_source_chunks
  add constraint torah_source_chunks_embedding_dim_check
  check (embedding_dim is null or embedding_dim = 768);

create index if not exists torah_source_chunks_batch_id_idx
  on public.torah_source_chunks (batch_id) where batch_id is not null;
create index if not exists torah_source_chunks_verified_at_idx
  on public.torah_source_chunks (verified_at desc) where verified = true;

comment on column public.torah_source_chunks.source_meta is 'Sefaria edition/version provenance, license, source URL, and ingestion audit metadata.';
comment on column public.torah_source_chunks.batch_id is 'Immutable ingestion batch identifier for audit and rollback.';
comment on column public.torah_source_chunks.content_sha256 is 'SHA-256 of normalized source text and attribution fields.';
comment on column public.torah_source_chunks.embedding_model is 'Exact model identifier used to create the stored vector.';
comment on column public.torah_source_chunks.embedding_dim is 'Embedding dimensionality, constrained to 768.';
comment on column public.torah_source_chunks.pipeline_version is 'Version identifier for the ingestion pipeline.';
comment on column public.torah_source_chunks.verified_at is 'Timestamp when a source passed the verification gate.';
