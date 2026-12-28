import { describe, expect, it } from 'vitest';
import { validateAndBuildTorahAnswer } from '../server/torahCitationValidator';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';

function source(ref: string): RetrievedTorahSource {
  const isShulchanArukh = /^Shulchan Arukh,/i.test(ref);
  const section = ref.match(/\b(\d{1,4}):(\d{1,3})$/);

  return {
    sourceId: 'S1',
    corpus: 'halacha',
    canonicalRef: ref,
    heRef: 'מקור הלכתי',
    book: isShulchanArukh ? 'Shulchan Arukh' : 'Mishnah Berurah',
    siman: section?.[1] ?? '263',
    seif: section?.[2] ?? '1',
    tradition: 'general',
    rulingKind: 'din',
    heText: 'טקסט מקור שאינו עוסק בסעיף אחר',
    enText: 'A retrieved passage unrelated to another subsection.',
    sourceUrl: 'https://www.sefaria.org/',
    retrievalOrigin: 'sefaria',
    score: 0.9,
  };
}

function validate(rawOutput: string, ref: string) {
  return validateAndBuildTorahAnswer({
    rawOutput,
    retrievedSources: [source(ref)],
    lang: 'en',
    provider: 'gemini',
    model: 'test-model',
    pgvectorCount: 0,
    sefariaCount: 1,
  });
}

describe('precise halachic citation grounding', () => {
  it('does not treat a different Mishnah Berurah seif as proof for the requested seif', () => {
    const result = validate(
      'Mishnah Berurah 263:43 explains the rule [S1].',
      'Mishnah Berurah 263:1',
    );

    expect(result.answer).not.toContain('Mishnah Berurah 263:43');
    expect(result.retrievalMeta.droppedUnverifiedRefs).toContain('Mishnah Berurah 263:43');
  });

  it('does not accept a neighboring Shulchan Arukh seif as an exact citation', () => {
    const result = validate(
      'Shulchan Arukh, Orach Chayim 263:10 states this rule [S1].',
      'Shulchan Arukh, Orach Chayim 263:1',
    );

    expect(result.answer).not.toContain('Orach Chayim 263:10');
    expect(result.retrievalMeta.droppedUnverifiedRefs).toContain('Shulchan Arukh, Orach Chayim 263:10');
  });

  it('preserves an exact Mishnah Berurah subsection citation', () => {
    const result = validate(
      'Mishnah Berurah 263:1 explains the rule [S1].',
      'Mishnah Berurah 263:1',
    );

    expect(result.answer).toContain('Mishnah Berurah 263:1');
    expect(result.retrievalMeta.droppedUnverifiedRefs).not.toContain('Mishnah Berurah 263:1');
  });

  it('preserves an exact Shulchan Arukh subsection citation with correct source metadata', () => {
    const result = validate(
      'Shulchan Arukh, Orach Chayim 263:1 states this rule [S1].',
      'Shulchan Arukh, Orach Chayim 263:1',
    );

    expect(result.answer).toContain('Orach Chayim 263:1');
    expect(result.retrievalMeta.droppedUnverifiedRefs).not.toContain('Shulchan Arukh, Orach Chayim 263:1');
  });
});
