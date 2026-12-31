import { describe, expect, it, vi } from 'vitest';
import {
  retrieveEngineSourcesWithFallback,
  verifyEngineSources,
} from '../server/torahIntelligenceEngine';
import type { ResolvedTorahProvider } from '../server/torahAiStream';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';
import { retrieveVerifiedTorahSources, type RetrievalOutput } from '../server/torahRetrieval';
import type { translateTorahSearchQuery } from '../server/torahAiStream';

const PROVIDER: ResolvedTorahProvider = {
  provider: 'gemini',
  apiKey: 'test-key',
  source: 'system',
  model: 'gemini-flash-lite-latest',
};

function source(
  canonicalRef: string,
  directCaseMatch?: boolean,
  sourceId = 'S1',
): RetrievedTorahSource {
  return {
    sourceId,
    canonicalRef,
    corpus: 'halacha',
    heText: 'הלכה למעשה',
    enText: 'Relevant source text',
    sourceUrl: 'https://www.sefaria.org/',
    retrievalOrigin: 'sefaria',
    verificationLevel: 'verified_primary_text',
    directCaseMatch,
  } as RetrievedTorahSource;
}

function output(sources: RetrievedTorahSource[], counts: Partial<RetrievalOutput> = {}): RetrievalOutput {
  return {
    sources,
    pgvectorCount: counts.pgvectorCount ?? 0,
    sefariaCount: counts.sefariaCount ?? sources.length,
    offlineReferenceCount: counts.offlineReferenceCount,
    usedFallback: counts.usedFallback ?? false,
  };
}

function dependencies(
  retrieve: ReturnType<typeof vi.fn>,
  translate: ReturnType<typeof vi.fn>,
) {
  return {
    retrieve: retrieve as unknown as typeof retrieveVerifiedTorahSources,
    translate: translate as unknown as typeof translateTorahSearchQuery,
  };
}

describe('shared Torah intelligence retrieval fallback', () => {
  it('requires explicit independent attribution evidence instead of inheriting generic verification', () => {
    const retrieved = source('Shabbat 123a');
    const verifiedWithoutAttribution = verifyEngineSources([retrieved]);
    expect(verifiedWithoutAttribution[0]?.attributionVerified).toBe(false);

    const explicitlyAttributed = verifyEngineSources([{
      ...retrieved,
      attributionVerified: true,
    }]);
    expect(explicitlyAttributed[0]?.attributionVerified).toBe(true);
    expect(explicitlyAttributed[0]?.directCaseMatch).toBe(false);
    expect(explicitlyAttributed[0]?.conclusionVerified).toBe(false);
  });

  it('does not confuse an exact reference or high retrieval score with a direct case match', async () => {
    const result = await retrieveVerifiedTorahSources({
      query: 'Shabbat 123a',
      scope: 'talmud',
      deps: {
        embedQuery: async () => null,
        pgvectorQuery: async () => [],
        sefariaLookup: async (args) => ({
          found: true,
          ref: args.ref ?? 'Shabbat 123a',
          textHe: 'משנה שבת',
          textEn: 'Mishnah Shabbat',
        }),
      },
    });

    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]?.score).toBeGreaterThan(0.9);
    expect(result.sources[0]?.directCaseMatch).toBe(false);
    expect(result.sources[0]?.conclusionVerified).toBe(false);
  });

  it('runs one alternate search when the first pass has text but no explicit case match', async () => {
    const first = output([source('Shabbat 123a', false)]);
    const alternate = output([source('Shulchan Arukh, Orach Chayim 301:45', true)]);
    const retrieve = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(alternate);
    const translate = vi.fn()
      .mockResolvedValueOnce('בגד רטוב טלטול שבת')
      .mockResolvedValueOnce('בגדים השרויים במים הלכה שבת');

    const result = await retrieveEngineSourcesWithFallback({
      query: 'შაბათს დასველებული ტანსაცმლის გადატანა შეიძლება?',
      scope: 'halacha',
      provider: PROVIDER,
      deps: dependencies(retrieve, translate),
    });

    expect(retrieve).toHaveBeenCalledTimes(2);
    expect(translate).toHaveBeenCalledTimes(2);
    expect(translate).toHaveBeenNthCalledWith(2, expect.objectContaining({
      searchPass: 'alternate',
      avoidSearchPhrase: 'בגד רטוב טלטול שבת',
    }));
    expect(result.sources.map((item) => item.canonicalRef)).toEqual([
      'Shulchan Arukh, Orach Chayim 301:45',
    ]);
  });

  it('does not trust a retrieval-supplied direct-case flag without an auditable applicability verifier', async () => {
    const direct = output([source('Shulchan Arukh, Orach Chayim 301:45', true)]);
    const retrieve = vi.fn().mockResolvedValue(direct);
    const translate = vi.fn()
      .mockResolvedValueOnce('בגדים רטובים הלכה שבת');

    const result = await retrieveEngineSourcesWithFallback({
      query: 'შაბათს დასველებული ტანსაცმლის გადატანა შეიძლება?',
      scope: 'halacha',
      provider: PROVIDER,
      deps: dependencies(retrieve, translate),
    });

    expect(retrieve).toHaveBeenCalledTimes(2);
    expect(translate).toHaveBeenCalledTimes(2);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]?.directCaseMatch).toBe(false);
  });

  it('merges and deduplicates both passes when neither has an explicit direct case match', async () => {
    const first = output([
      source('Shabbat 123a', false, 'old-1'),
      source('Berakhot 2a', undefined, 'old-2'),
    ], { pgvectorCount: 2, sefariaCount: 2, offlineReferenceCount: 1 });
    const alternate = output([
      source('Berakhot 2a', false, 'alt-1'),
      source('Orach Chayim 301:45', false, 'alt-2'),
    ], { pgvectorCount: 3, sefariaCount: 2, offlineReferenceCount: 2 });
    const retrieve = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(alternate);
    const translate = vi.fn()
      .mockResolvedValueOnce('בגד רטוב טלטול שבת')
      .mockResolvedValueOnce('בגדים השרויים במים הלכה שבת');

    const result = await retrieveEngineSourcesWithFallback({
      query: 'შაბათს დასველებული ტანსაცმლის გადატანა შეიძლება?',
      scope: 'halacha',
      provider: PROVIDER,
      deps: dependencies(retrieve, translate),
    });

    expect(result.sources.map((item) => item.canonicalRef)).toEqual([
      'Shabbat 123a',
      'Berakhot 2a',
      'Orach Chayim 301:45',
    ]);
    expect(result.sources.map((item) => item.sourceId)).toEqual(['S1', 'S2', 'S3']);
    expect(result.pgvectorCount).toBe(5);
    expect(result.sefariaCount).toBe(4);
    expect(result.offlineReferenceCount).toBe(3);
  });

  it('does not repeat an identical alternate query and respects an already-aborted request', async () => {
    const retrieve = vi.fn().mockResolvedValue(output([]));
    const sameTranslation = vi.fn().mockResolvedValue('בגד רטוב טלטול שבת');
    await retrieveEngineSourcesWithFallback({
      query: 'შაბათს დასველებული ტანსაცმლის გადატანა შეიძლება?',
      scope: 'halacha',
      provider: PROVIDER,
      deps: dependencies(retrieve, sameTranslation),
    });
    expect(sameTranslation).toHaveBeenCalledTimes(2);
    expect(retrieve).toHaveBeenCalledTimes(1);

    const controller = new AbortController();
    controller.abort();
    const abortedRetrieve = vi.fn();
    const abortedTranslate = vi.fn();
    const aborted = await retrieveEngineSourcesWithFallback({
      query: 'any topic',
      scope: 'all',
      provider: PROVIDER,
      signal: controller.signal,
      deps: dependencies(abortedRetrieve, abortedTranslate),
    });
    expect(abortedRetrieve).not.toHaveBeenCalled();
    expect(abortedTranslate).not.toHaveBeenCalled();
    expect(aborted.sources).toEqual([]);
  });
});
