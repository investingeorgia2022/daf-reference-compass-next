import { describe, expect, it, vi } from 'vitest';
import {
  runTorahRetrievalWithTranslationFallback,
} from '../routes/api/torah/ask';
import type { RetrievalOutput } from '../server/torahRetrieval';

describe('Torah retrieval translation fallback quota guard', () => {
  it('does not spend an extra AI request when the fallback flag is disabled', async () => {
    const emptyRetrieval: RetrievalOutput = {
      sources: [],
      pgvectorCount: 0,
      sefariaCount: 0,
      usedFallback: true,
    };
    const retrieve = vi.fn(async () => emptyRetrieval);
    const translate = vi.fn(async () => 'Shabbat candles');

    const result = await runTorahRetrievalWithTranslationFallback({
      query: 'შაბათის სანთლების ჰალახა',
      scope: 'halacha',
      provider: {
        provider: 'gemini',
        apiKey: 'test-key',
        source: 'system',
        model: 'gemini-flash-latest',
      },
      translationFallbackEnabled: false,
      deps: {
        retrieve: retrieve as never,
        translate: translate as never,
      },
    });

    expect(result).toEqual(emptyRetrieval);
    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(translate).not.toHaveBeenCalled();
  });
});
