import { describe, expect, it, vi } from 'vitest';
import { retrieveVerifiedTorahSources } from '../server/torahRetrieval';

describe('Torah embedding quota guard', () => {
  it('skips the Gemini embedding request by default while retaining pgvector/Sefaria retrieval', async () => {
    const embedQuery = vi.fn(async () => [0.25, 0.5]);
    const pgvectorQuery = vi.fn(async ({ embedding }: { embedding: number[] | null }) => {
      expect(embedding).toBeNull();
      return [];
    });

    await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      geminiApiKey: 'test-key',
      deps: {
        embedQuery,
        pgvectorQuery,
        sefariaLookup: async () => ({ found: false }),
      },
    });

    expect(embedQuery).not.toHaveBeenCalled();
    expect(pgvectorQuery).toHaveBeenCalledTimes(1);
  });

  it('uses embeddings only when TORAH_EMBEDDINGS_ENABLED is explicitly true', async () => {
    const embedding = [0.25, 0.5];
    const embedQuery = vi.fn(async () => embedding);
    const pgvectorQuery = vi.fn(async () => []);

    await retrieveVerifiedTorahSources({
      query: 'Berakhot 2a',
      scope: 'talmud',
      geminiApiKey: 'test-key',
      runtimeEnv: { TORAH_EMBEDDINGS_ENABLED: 'true' },
      deps: {
        embedQuery,
        pgvectorQuery,
        sefariaLookup: async () => ({ found: false }),
      },
    });

    expect(embedQuery).toHaveBeenCalledTimes(1);
    expect(pgvectorQuery).toHaveBeenCalledWith(
      expect.objectContaining({ embedding }),
    );
  });
});
