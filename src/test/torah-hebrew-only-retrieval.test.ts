import { describe, expect, it, vi } from 'vitest';
import { retrieveEngineSourcesWithFallback } from '../server/torahIntelligenceEngine';
import { retrieveVerifiedTorahSources } from '../server/torahRetrieval';
import { lookupSefariaSourceServer } from '../server/chavrutaLiveBridge';
import type { ResolvedTorahProvider } from '../server/torahAiStream';

const PROVIDER: ResolvedTorahProvider = {
  provider: 'gemini',
  apiKey: 'test-key-not-used',
  source: 'system',
  model: 'gemini-flash-lite-latest',
};

describe('Hebrew-only retrieval enforcement', () => {
  it('fails closed for non-Hebrew free-text when no translation or known concept is available', async () => {
    const embedQuery = vi.fn(async () => null);
    const pgvectorQuery = vi.fn(async () => []);
    const sefariaLookup = vi.fn(async () => ({ found: false }));

    await retrieveVerifiedTorahSources({
      query: 'What is the law of an unusual custom?',
      scope: 'halacha',
      deps: { embedQuery, pgvectorQuery, sefariaLookup },
    });

    expect(embedQuery).not.toHaveBeenCalled();
    expect(pgvectorQuery).not.toHaveBeenCalled();
    expect(sefariaLookup).not.toHaveBeenCalled();
  });

  it('uses only the validated Hebrew override for embeddings, pgvector, and Sefaria free-text', async () => {
    const seen: string[] = [];
    const embedQuery = vi.fn(async (query: string) => {
      seen.push(query);
      return null;
    });
    const pgvectorQuery = vi.fn(async (args: { query: string }) => {
      seen.push(args.query);
      return [];
    });
    const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) => {
      if (args.query) seen.push(args.query);
      return { found: false };
    });

    await retrieveVerifiedTorahSources({
      query: 'რა არის დამწვარი ასანთის სტატუსი შაბათზე?',
      scope: 'halacha',
      searchTermsOverride: 'מוקצה שבת גפרור שרוף',
      deps: { embedQuery, pgvectorQuery, sefariaLookup },
    });

    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(seen.every((value) => /[\u05D0-\u05EA]/.test(value))).toBe(true);
    expect(seen.every((value) => !/[A-Za-z\u10A0-\u10FF\u1C90-\u1CBF\u0400-\u04FF\u0370-\u03FF\u0600-\u06FF]/.test(value))).toBe(true);
  });

  it('keeps canonical reference lookup separate from free-text search', async () => {
    const embedQuery = vi.fn(async () => null);
    const pgvectorQuery = vi.fn(async () => []);
    const sefariaLookup = vi.fn(async (args: { ref?: string; query?: string }) =>
      args.ref
        ? { found: true, ref: args.ref, textHe: 'מאימתי קורין את שמע בערבית' }
        : { found: false },
    );

    const result = await retrieveVerifiedTorahSources({
      query: 'What does Berakhot 2a say?',
      scope: 'talmud',
      deps: { embedQuery, pgvectorQuery, sefariaLookup },
    });

    expect(result.sources).toHaveLength(1);
    expect(sefariaLookup).toHaveBeenCalledWith(expect.objectContaining({ ref: 'Berakhot 2a' }));
    expect(sefariaLookup.mock.calls.some(([args]) => Boolean(args.query))).toBe(false);
    expect(embedQuery).not.toHaveBeenCalled();
    expect(pgvectorQuery).not.toHaveBeenCalled();
  });

  it('translates before retrieval and rejects a non-Hebrew translation result', async () => {
    const retrieve = vi.fn(async (args: { searchTermsOverride?: string }) => {
      expect(args.searchTermsOverride).toBe('מוקצה שבת');
      return {
        sources: [],
        pgvectorCount: 0,
        sefariaCount: 0,
        offlineReferenceCount: 0,
        usedFallback: false,
      };
    });
    const translate = vi.fn(async () => 'מוקצה שבת');

    await retrieveEngineSourcesWithFallback({
      query: 'What is muktzeh on Shabbat?',
      scope: 'halacha',
      provider: PROVIDER,
      deps: { retrieve: retrieve as never, translate: translate as never },
    });

    expect(translate).toHaveBeenCalledTimes(1);
    expect(retrieve).toHaveBeenCalledTimes(1);
  });

  it('does not pass an invalid English translation to the retrieval layer', async () => {
    const retrieve = vi.fn(async (args: { searchTermsOverride?: string }) => {
      expect(args.searchTermsOverride).toBeUndefined();
      return {
        sources: [],
        pgvectorCount: 0,
        sefariaCount: 0,
        offlineReferenceCount: 0,
        usedFallback: false,
      };
    });

    await retrieveEngineSourcesWithFallback({
      query: 'What is an unusual custom?',
      scope: 'halacha',
      provider: PROVIDER,
      deps: {
        retrieve: retrieve as never,
        translate: vi.fn(async () => 'unusual custom') as never,
      },
    });

    expect(retrieve).toHaveBeenCalledTimes(1);
  });
});


describe('Chavruta Live Hebrew-only Sefaria tool boundary', () => {
  it('translates non-Hebrew tool queries before Sefaria free-text search', async () => {
    const requests: Array<{ url: string; body: string }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        body: typeof init?.body === 'string' ? init.body : '',
      });
      return new Response(JSON.stringify({ hits: { hits: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await lookupSefariaSourceServer(
      { query: 'What is the law of muktzeh on Shabbat?' },
      fetchImpl,
      async () => 'מוקצה שבת',
    );

    expect(requests).toHaveLength(1);
    const requestBody = JSON.parse(requests[0]?.body ?? '{}') as { query?: string };
    expect(requestBody.query).toBe('מוקצה שבת');
    expect(/[A-Za-z\u10A0-\u10FF]/.test(requestBody.query ?? '')).toBe(false);
  });

  it('blocks non-Hebrew tool queries when translation is unavailable or invalid', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 })) as unknown as typeof fetch;

    const result = await lookupSefariaSourceServer(
      { query: 'English-only source search' },
      fetchImpl,
      async () => 'English-only source search',
    );

    expect(result.reason).toBe('non_hebrew_query_blocked');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
