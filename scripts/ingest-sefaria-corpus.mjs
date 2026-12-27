#!/usr/bin/env node
/**
 * Stage 12.1 corpus ingestion. Dry-run is the default.
 * Writes require --commit --batch-id <id>; staged rows remain verified=false.
 * Promotion is separate and requires --promote-batch <id> --confirm-golden-queries.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MODEL = 'models/gemini-embedding-001';
const DIM = 768;
const VERSION = '12.1.0';

export function normalizeLicense(input) {
  const value = String(input ?? '').trim().toUpperCase().replaceAll('_', '-');
  if (value === 'CC0' || value === 'CC-0') return 'CC0';
  if (/^CC-BY(?:\s+[0-9.]+)?$/.test(value)) return 'CC-BY';
  if (value === 'PD' || value === 'PUBLIC DOMAIN' || value === 'PUBLIC-DOMAIN') return 'Public Domain';
  return null;
}
export function flattenText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(flattenText).filter(Boolean).join('\n');
  return '';
}
export function cleanText(value) {
  return flattenText(value).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"')
    .replace(/[\t\r ]+/g, ' ').replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n').trim().slice(0, 2400);
}
export function validEmbedding(values) {
  let parsed = values;
  if (typeof values === 'string') {
    try { parsed = JSON.parse(values); } catch { return false; }
  }
  return Array.isArray(parsed) && parsed.length === DIM &&
    parsed.every(Number.isFinite) && parsed.some((value) => value !== 0);
}

const ALLOWED_CORPORA = ['torah', 'talmud', 'halacha', 'rishonim', 'acharonim', 'kabbalah', 'sefaria'];
const ALLOWED_TRADITIONS = ['sephardic', 'ashkenazi', 'general'];
const ALLOWED_RULING_KINDS = ['din', 'minhag', 'segulah', 'practice', 'disputed', 'aggadah', 'commentary'];

export function expectedSeedTradition(seed) {
  const identity = [seed?.canonical_ref, seed?.index_title, seed?.author].filter(Boolean).join(' ');
  if (/beit yosef|yalkut yosef|yabia omer|kaf hachaim|ben ish chai|ovadia|sephard/i.test(identity)) return 'sephardic';
  if (/rema|ramah|mishnah berurah|biur halacha|arukh hashulchan|shulchan arukh harav|chazon ish|igrot moshe|magen avraham|\btaz\b|\bshach\b/i.test(identity)) return 'ashkenazi';
  if (/^Shulchan Arukh(?:,|\s)/i.test(String(seed?.canonical_ref ?? ''))) return 'general';
  return null;
}

export function validSeed(seed) {
  if (!seed || typeof seed !== 'object') return false;
  if (![seed.canonical_ref, seed.he_ref, seed.book, seed.index_title].every((v) => typeof v === 'string' && v.trim())) return false;
  if (!ALLOWED_CORPORA.includes(seed.corpus) || !ALLOWED_TRADITIONS.includes(seed.tradition) || !ALLOWED_RULING_KINDS.includes(seed.ruling_kind)) return false;
  const expected = expectedSeedTradition(seed);
  return expected === null || seed.tradition === expected;
}

export function validProvenance(row) {
  try {
    const sourceUrl = new URL(String(row?.source_url ?? ''));
    const metaUrl = new URL(String(row?.source_meta?.source_url ?? ''));
    return sourceUrl.protocol === 'https:' &&
      sourceUrl.hostname === 'www.sefaria.org' &&
      metaUrl.href === sourceUrl.href &&
      row?.source_meta?.provider === 'Sefaria' &&
      typeof row?.source_meta?.sefaria_version_title === 'string' &&
      row.source_meta.sefaria_version_title.trim().length > 0 &&
      Boolean(normalizeLicense(row?.source_meta?.sefaria_license));
  } catch {
    return false;
  }
}
export function sourceHash(row) {
  return createHash('sha256').update([
    row.canonical_ref, row.book ?? '', row.corpus ?? '', row.author ?? '', row.source_url ?? '',
    row.he_text, row.en_text ?? '', row.ka_text ?? '',
    row.tradition, row.ruling_kind, row.source_meta?.provider ?? '', row.source_meta?.source_url ?? '', row.source_meta?.sefaria_version_title ?? '',
    row.source_meta?.sefaria_license ?? '',
  ].join('\u001f')).digest('hex');
}

export function validPromotionRow(row) {
  const corpora = ['torah', 'talmud', 'halacha', 'rishonim', 'acharonim', 'kabbalah', 'sefaria'];
  const traditions = ['sephardic', 'ashkenazi', 'general'];
  const rulingKinds = ALLOWED_RULING_KINDS;
  return Boolean(
    row?.canonical_ref?.trim() && row?.book?.trim() && row?.he_text?.trim() &&
    corpora.includes(row.corpus) && traditions.includes(row.tradition) &&
    rulingKinds.includes(row.ruling_kind) && validProvenance(row) &&
    /^[a-f0-9]{64}$/i.test(row.content_sha256 ?? '') &&
    sourceHash(row) === row.content_sha256 &&
    validEmbedding(row.embedding) && row.embedding_dim === DIM &&
    row.embedding_model === MODEL
  );
}
async function getJson(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { accept: 'application/json', ...(options.headers ?? {}) } });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' from ' + url + ': ' + (await response.text()).slice(0, 240));
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}
function env(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error('Missing required environment variable: ' + name);
  return value;
}
async function fetchSource(seed) {
  const versionsUrl = 'https://www.sefaria.org/api/texts/versions/' + encodeURIComponent(seed.index_title);
  const allVersions = await getJson(versionsUrl);
  const chosen = (Array.isArray(allVersions) ? allVersions : [])
    .filter((v) => v.language === 'he' && normalizeLicense(v.license))
    .sort((a, b) => Number(b.priority ?? 0) - Number(a.priority ?? 0))[0];
  if (!chosen) throw new Error('No explicitly licensed Hebrew version for ' + seed.canonical_ref);
  const query = new URLSearchParams({ version: 'hebrew|' + chosen.versionTitle, return_format: 'text_only' });
  const tref = seed.canonical_ref.replaceAll(':', '.');
  const data = await getJson('https://www.sefaria.org/api/v3/texts/' + encodeURIComponent(tref) + '?' + query);
  const versions = Array.isArray(data.versions) ? data.versions : Object.values(data.versions ?? {});
  const selected = versions.find((v) => v.language === 'he' || v.languageFamilyName === 'hebrew') ?? versions[0];
  const heText = cleanText(selected?.text ?? data.text);
  const license = normalizeLicense(selected?.license ?? chosen.license);
  if (!heText || !license) throw new Error('Missing Hebrew text or permitted edition license for ' + seed.canonical_ref);
  const sourceUrl = 'https://www.sefaria.org/' + encodeURIComponent(seed.canonical_ref.replaceAll(' ', '_'));
  return {
    ...seed, he_text: heText, en_text: null, ka_text: null, source_url: sourceUrl,
    source_meta: {
      provider: 'Sefaria', source_url: sourceUrl, sefaria_version_title: selected?.versionTitle ?? chosen.versionTitle,
      sefaria_license: license, original_license: selected?.license ?? chosen.license,
      version_source: selected?.source ?? chosen.versionSource ?? null,
      retrieved_at: new Date().toISOString(), language: 'he',
    },
  };
}
async function embedding(text, key) {
  const result = await getJson('https://generativelanguage.googleapis.com/v1beta/' + MODEL + ':embedContent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ model: MODEL, content: { parts: [{ text: text.slice(0, 1500) }] }, outputDimensionality: DIM }),
  });
  if (!validEmbedding(result?.embedding?.values)) throw new Error('Gemini returned an invalid 768-dimensional embedding.');
  return result.embedding.values;
}
async function supabase(pathname, options = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return getJson(env('SUPABASE_URL').replace(/\/$/, '') + '/rest/v1/' + pathname, {
    ...options, headers: {
      apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json',
      ...(options.headers ?? {}),
    },
  });
}
async function main() {
  const args = process.argv.slice(2);
  const promoteAt = args.indexOf('--promote-batch');
  if (promoteAt >= 0) {
    const batch = args[promoteAt + 1];
    if (!batch || !args.includes('--confirm-golden-queries')) {
      throw new Error('Promotion requires --promote-batch <id> --confirm-golden-queries.');
    }
    const filter = encodeURIComponent(batch);
    const rows = await supabase('torah_source_chunks?batch_id=eq.' + filter + '&verified=eq.false&select=id,canonical_ref,book,corpus,author,tradition,ruling_kind,he_text,en_text,ka_text,embedding,embedding_model,embedding_dim,source_url,source_meta,content_sha256');
    if (!rows.length) throw new Error('No unverified rows for batch ' + batch);
    for (const row of rows) {
      if (!validPromotionRow(row)) {
        throw new Error('Promotion validation failed for ' + row.canonical_ref + ': source text, attribution, provenance, content hash, or embedding metadata is invalid.');
      }
    }
    await supabase('torah_source_chunks?batch_id=eq.' + filter + '&verified=eq.false', {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ verified: true, verified_at: new Date().toISOString() }),
    });
    console.log(JSON.stringify({ promoted: rows.length, batch_id: batch }, null, 2));
    return;
  }

  const commit = args.includes('--commit');
  const batchAt = args.indexOf('--batch-id');
  const batchId = batchAt >= 0 ? args[batchAt + 1] : null;
  if (commit && !batchId) throw new Error('--commit requires --batch-id <unique-id>.');
  const seeds = JSON.parse(await readFile(path.join(ROOT, 'torah-corpus-seed.json'), 'utf8'));
  if (!Array.isArray(seeds) || !seeds.every(validSeed)) throw new Error('Corpus seed validation failed: invalid reference, corpus, tradition attribution, or ruling kind.');
  const prepared = [];
  for (const seed of seeds) {
    const source = await fetchSource(seed);
    prepared.push({ ...source, content_sha256: sourceHash(source) });
  }
  if (!commit) {
    console.log(JSON.stringify({
      mode: 'DRY_RUN', writes: false, count: prepared.length,
      refs: prepared.map((r) => ({ ref: r.canonical_ref, chars: r.he_text.length, license: r.source_meta.sefaria_license, version: r.source_meta.sefaria_version_title })),
      next_step: 'Review output, then use --commit --batch-id <unique-id> to stage unverified rows.',
    }, null, 2));
    return;
  }

  const apiKey = env('GEMINI_API_KEY');
  const refFilter = encodeURIComponent('(' + prepared.map((r) => '"' + r.canonical_ref.replaceAll('"', '') + '"').join(',') + ')');
  const existing = await supabase('torah_source_chunks?canonical_ref=in.' + refFilter + '&select=canonical_ref,verified,content_sha256,embedding_model');
  const known = new Map((existing ?? []).map((r) => [r.canonical_ref, r]));
  const staged = [];
  for (const source of prepared) {
    const old = known.get(source.canonical_ref);
    if (old?.verified) { console.log('SKIP verified: ' + source.canonical_ref); continue; }
    if (old?.content_sha256 === source.content_sha256 && old?.embedding_model === MODEL) {
      console.log('SKIP unchanged: ' + source.canonical_ref); continue;
    }
    const vector = await embedding(source.he_text, apiKey);
    staged.push({
      corpus: source.corpus, canonical_ref: source.canonical_ref, he_ref: source.he_ref,
      book: source.book, chapter: source.chapter ?? null, daf: null, siman: source.siman ?? null,
      seif: source.seif ?? null, author: source.author ?? null, tradition: source.tradition,
      ruling_kind: source.ruling_kind, he_text: source.he_text, en_text: null, ka_text: null,
      source_url: source.source_url, embedding: JSON.stringify(vector), verified: false,
      source_meta: source.source_meta, batch_id: batchId, content_sha256: source.content_sha256,
      embedding_model: MODEL, embedding_dim: DIM, pipeline_version: VERSION, verified_at: null,
      updated_at: new Date().toISOString(),
    });
  }
  if (staged.length) await supabase('torah_source_chunks?on_conflict=canonical_ref', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(staged),
  });
  console.log(JSON.stringify({
    mode: 'STAGED_NOT_VERIFIED', batch_id: batchId, staged: staged.length,
    skipped: prepared.length - staged.length,
    note: 'Rows remain verified=false until multilingual golden-query review and explicit promotion.',
  }, null, 2));
}
// Keep this module safe to import from tests and other tooling. Execute only as a CLI entry point.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
}

  try {
    const sourceUrl = new URL(String(row?.source_url ?? ''));
    const metaUrl = new URL(String(row?.source_meta?.source_url ?? ''));
    return sourceUrl.protocol === 'https:' &&
      sourceUrl.hostname === 'www.sefaria.org' &&
      metaUrl.href === sourceUrl.href &&
      row?.source_meta?.provider === 'Sefaria' &&
      typeof row?.source_meta?.sefaria_version_title === 'string' &&
      row.source_meta.sefaria_version_title.trim().length > 0 &&
      Boolean(normalizeLicense(row?.source_meta?.sefaria_license));
  } catch {
    return false;
  }
}
export function sourceHash(row) {
  return createHash('sha256').update([
    row.canonical_ref, row.he_text, row.en_text ?? '', row.ka_text ?? '',
    row.tradition, row.ruling_kind, row.source_meta?.sefaria_version_title ?? '',
    row.source_meta?.sefaria_license ?? '',
  ].join('\u001f')).digest('hex');
}

export function validPromotionRow(row) {
  const corpora = ['torah', 'talmud', 'halacha', 'rishonim', 'acharonim', 'kabbalah', 'sefaria'];
  const traditions = ['sephardic', 'ashkenazi', 'general'];
  const rulingKinds = ['din', 'minhag', 'segulah', 'practice', 'aggadah', 'commentary'];
  return Boolean(
    row?.canonical_ref?.trim() && row?.book?.trim() && row?.he_text?.trim() &&
    corpora.includes(row.corpus) && traditions.includes(row.tradition) &&
    rulingKinds.includes(row.ruling_kind) && validProvenance(row) &&
    /^[a-f0-9]{64}$/i.test(row.content_sha256 ?? '') &&
    sourceHash(row) === row.content_sha256 &&
    validEmbedding(row.embedding) && row.embedding_dim === DIM &&
    row.embedding_model === MODEL
  );
}
async function getJson(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { accept: 'application/json', ...(options.headers ?? {}) } });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' from ' + url + ': ' + (await response.text()).slice(0, 240));
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}
function env(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error('Missing required environment variable: ' + name);
  return value;
}
async function fetchSource(seed) {
  const versionsUrl = 'https://www.sefaria.org/api/texts/versions/' + encodeURIComponent(seed.index_title);
  const allVersions = await getJson(versionsUrl);
  const chosen = (Array.isArray(allVersions) ? allVersions : [])
    .filter((v) => v.language === 'he' && normalizeLicense(v.license))
    .sort((a, b) => Number(b.priority ?? 0) - Number(a.priority ?? 0))[0];
  if (!chosen) throw new Error('No explicitly licensed Hebrew version for ' + seed.canonical_ref);
  const query = new URLSearchParams({ version: 'hebrew|' + chosen.versionTitle, return_format: 'text_only' });
  const tref = seed.canonical_ref.replaceAll(':', '.');
  const data = await getJson('https://www.sefaria.org/api/v3/texts/' + encodeURIComponent(tref) + '?' + query);
  const versions = Array.isArray(data.versions) ? data.versions : Object.values(data.versions ?? {});
  const selected = versions.find((v) => v.language === 'he' || v.languageFamilyName === 'hebrew') ?? versions[0];
  const heText = cleanText(selected?.text ?? data.text);
  const license = normalizeLicense(selected?.license ?? chosen.license);
  if (!heText || !license) throw new Error('Missing Hebrew text or permitted edition license for ' + seed.canonical_ref);
  const sourceUrl = 'https://www.sefaria.org/' + encodeURIComponent(seed.canonical_ref.replaceAll(' ', '_'));
  return {
    ...seed, he_text: heText, en_text: null, ka_text: null, source_url: sourceUrl,
    source_meta: {
      provider: 'Sefaria', source_url: sourceUrl, sefaria_version_title: selected?.versionTitle ?? chosen.versionTitle,
      sefaria_license: license, original_license: selected?.license ?? chosen.license,
      version_source: selected?.source ?? chosen.versionSource ?? null,
      retrieved_at: new Date().toISOString(), language: 'he',
    },
  };
}
async function embedding(text, key) {
  const result = await getJson('https://generativelanguage.googleapis.com/v1beta/' + MODEL + ':embedContent', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ model: MODEL, content: { parts: [{ text: text.slice(0, 1500) }] }, outputDimensionality: DIM }),
  });
  if (!validEmbedding(result?.embedding?.values)) throw new Error('Gemini returned an invalid 768-dimensional embedding.');
  return result.embedding.values;
}
async function supabase(pathname, options = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return getJson(env('SUPABASE_URL').replace(/\/$/, '') + '/rest/v1/' + pathname, {
    ...options, headers: {
      apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json',
      ...(options.headers ?? {}),
    },
  });
}
async function main() {
  const args = process.argv.slice(2);
  const promoteAt = args.indexOf('--promote-batch');
  if (promoteAt >= 0) {
    const batch = args[promoteAt + 1];
    if (!batch || !args.includes('--confirm-golden-queries')) {
      throw new Error('Promotion requires --promote-batch <id> --confirm-golden-queries.');
    }
    const filter = encodeURIComponent(batch);
    const rows = await supabase('torah_source_chunks?batch_id=eq.' + filter + '&verified=eq.false&select=id,canonical_ref,book,corpus,tradition,ruling_kind,he_text,en_text,ka_text,embedding,embedding_model,embedding_dim,source_url,source_meta,content_sha256');
    if (!rows.length) throw new Error('No unverified rows for batch ' + batch);
    for (const row of rows) {
      if (!validPromotionRow(row)) {
        throw new Error('Promotion validation failed for ' + row.canonical_ref + ': source text, attribution, provenance, content hash, or embedding metadata is invalid.');
      }
    }
    await supabase('torah_source_chunks?batch_id=eq.' + filter + '&verified=eq.false', {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ verified: true, verified_at: new Date().toISOString() }),
    });
    console.log(JSON.stringify({ promoted: rows.length, batch_id: batch }, null, 2));
    return;
  }

  const commit = args.includes('--commit');
  const batchAt = args.indexOf('--batch-id');
  const batchId = batchAt >= 0 ? args[batchAt + 1] : null;
  if (commit && !batchId) throw new Error('--commit requires --batch-id <unique-id>.');
  const seeds = JSON.parse(await readFile(path.join(ROOT, 'torah-corpus-seed.json'), 'utf8'));
  const prepared = [];
  for (const seed of seeds) {
    const source = await fetchSource(seed);
    prepared.push({ ...source, content_sha256: sourceHash(source) });
  }
  if (!commit) {
    console.log(JSON.stringify({
      mode: 'DRY_RUN', writes: false, count: prepared.length,
      refs: prepared.map((r) => ({ ref: r.canonical_ref, chars: r.he_text.length, license: r.source_meta.sefaria_license, version: r.source_meta.sefaria_version_title })),
      next_step: 'Review output, then use --commit --batch-id <unique-id> to stage unverified rows.',
    }, null, 2));
    return;
  }

  const apiKey = env('GEMINI_API_KEY');
  const refFilter = encodeURIComponent('(' + prepared.map((r) => '"' + r.canonical_ref.replaceAll('"', '') + '"').join(',') + ')');
  const existing = await supabase('torah_source_chunks?canonical_ref=in.' + refFilter + '&select=canonical_ref,verified,content_sha256,embedding_model');
  const known = new Map((existing ?? []).map((r) => [r.canonical_ref, r]));
  const staged = [];
  for (const source of prepared) {
    const old = known.get(source.canonical_ref);
    if (old?.verified) { console.log('SKIP verified: ' + source.canonical_ref); continue; }
    if (old?.content_sha256 === source.content_sha256 && old?.embedding_model === MODEL) {
      console.log('SKIP unchanged: ' + source.canonical_ref); continue;
    }
    const vector = await embedding(source.he_text, apiKey);
    staged.push({
      corpus: source.corpus, canonical_ref: source.canonical_ref, he_ref: source.he_ref,
      book: source.book, chapter: source.chapter ?? null, daf: null, siman: source.siman ?? null,
      seif: source.seif ?? null, author: source.author ?? null, tradition: source.tradition,
      ruling_kind: source.ruling_kind, he_text: source.he_text, en_text: null, ka_text: null,
      source_url: source.source_url, embedding: JSON.stringify(vector), verified: false,
      source_meta: source.source_meta, batch_id: batchId, content_sha256: source.content_sha256,
      embedding_model: MODEL, embedding_dim: DIM, pipeline_version: VERSION, verified_at: null,
      updated_at: new Date().toISOString(),
    });
  }
  if (staged.length) await supabase('torah_source_chunks?on_conflict=canonical_ref', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(staged),
  });
  console.log(JSON.stringify({
    mode: 'STAGED_NOT_VERIFIED', batch_id: batchId, staged: staged.length,
    skipped: prepared.length - staged.length,
    note: 'Rows remain verified=false until multilingual golden-query review and explicit promotion.',
  }, null, 2));
}
// Keep this module safe to import from tests and other tooling. Execute only as a CLI entry point.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
}
