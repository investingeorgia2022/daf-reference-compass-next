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
    seif: ref.endsWith(':1') ? '1' : '43',
    tradition: 'general',
    rulingKind: 'din',
    heText: 'טקסט מקור שאינו עוסק בסעיף אחר',
    enText: 'A retrieved passage unrelated to another subsection.',
    sourceUrl: 'https://www.sefaria.org/',
    retrievalOrigin: 'sefaria',
    score: 0.9,
  };
}

describe('exact halachic citation grounding', () => {
  it('does not let Mishnah Berurah 263:1 substantiate 263:43', () => {
    const result = validateAndBuildTorahAnswer({
      rawOutput: 'Mishnah Berurah 263:43 explains this rule [S1].',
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

  it('does not let Shulchan Arukh 263:1 substantiate 263:10', () => {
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
    expect(result.retrievalMeta.droppedUnverifiedRefs).toContain(
      'Shulchan Arukh, Orach Chayim 263:10',
    );
  });

  it('accepts the exact retrieved subsection', () => {
    const result = validateAndBuildTorahAnswer({
      rawOutput: 'Mishnah Berurah 263:43 explains this rule [S1].',
      retrievedSources: [source('Mishnah Berurah 263:43')],
      lang: 'en',
      provider: 'gemini',
      model: 'test-model',
      pgvectorCount: 0,
      sefariaCount: 1,
    });

    expect(result.answer).toContain('Mishnah Berurah 263:43');
    expect(result.retrievalMeta.droppedUnverifiedRefs).not.toContain('Mishnah Berurah 263:43');
  });
});
