import { describe, expect, it } from 'vitest';
import { validateAndBuildTorahAnswer } from '../server/torahCitationValidator';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';

function source(ref: string): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    corpus: 'halacha',
    canonicalRef: ref,
    heRef: 'מקור הלכתי',
    book: 'Mishnah Berurah',
    siman: '263',
    seif: '1',
    tradition: 'general',
    rulingKind: 'din',
    heText: 'טקסט מקור שאינו עוסק בסעיף אחר',
    enText: 'A retrieved passage unrelated to another subsection.',
    sourceUrl: 'https://www.sefaria.org/',
    retrievalOrigin: 'sefaria',
    score: 0.9,
  };
}

describe('precise halachic citation grounding', () => {
  it('does not treat a different Mishnah Berurah seif as proof for the requested seif', () => {
    const result = validateAndBuildTorahAnswer({
      rawOutput: 'Mishnah Berurah 263:43 explains the rule [S1].',
      retrievedSources: [source('Mishnah Berurah 263:1')],
      lang: 'en',
      provider: 'gemini',
      model: 'test-model',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(result.answer).not.toContain('Mishnah Berurah 263:43');
    expect(result.retrievalMeta.droppedUnverifiedRefs).toContain('Mishnah Berurah 263:43');
  });

  it('does not accept a neighboring Shulchan Arukh seif as an exact citation', () => {
    const result = validateAndBuildTorahAnswer({
      rawOutput: 'Shulchan Arukh, Orach Chayim 263:10 states this rule [S1].',
      retrievedSources: [source('Shulchan Arukh, Orach Chayim 263:1')],
      lang: 'en',
      provider: 'gemini',
      model: 'test-model',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(result.answer).not.toContain('Orach Chayim 263:10');
    expect(result.retrievalMeta.droppedUnverifiedRefs).toContain('Shulchan Arukh, Orach Chayim 263:10');
  });
});
