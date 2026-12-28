import { describe, expect, it } from 'vitest';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';
import {
  buildTorahEvidenceMatrix,
  buildTorahResearchPlan,
  classifySourceLayer,
  computeAuthorityRank,
  extractTorahResearchQuestions,
  mergeTorahRetrievalOutputs,
  normalizeTradition,
  type RetrievalOutput,
} from '../server/torahRetrieval';

function source(canonicalRef: string, tradition: RetrievedTorahSource['tradition']): RetrievedTorahSource {
  return {
    sourceId: 'temporary',
    canonicalRef,
    heRef: '',
    corpus: 'halacha',
    book: canonicalRef.split(',')[0] ?? canonicalRef,
    tradition,
    rulingKind: 'din',
    sourceLayer: classifySourceLayer(canonicalRef),
    authorityRank: computeAuthorityRank(canonicalRef),
    heText: 'טקסט מקור מאומת',
    enText: 'Verified source text.',
    sourceUrl: 'https://www.sefaria.org/',
    retrievalOrigin: 'sefaria',
    score: 0.9,
  };
}

function output(sources: RetrievedTorahSource[]): RetrievalOutput {
  return {
    sources,
    pgvectorCount: 0,
    sefariaCount: sources.length,
    usedFallback: true,
  };
}

describe('Stage 12.2 — Torah AI golden-query and evidence integrity', () => {
  it('preserves each numbered subquestion and shared Sephardi/Ashkenazi comparison context', () => {
    const query = [
      'Compare Sephardic and Ashkenazic practice and distinguish the base ruling from later authorities.',
      '1. What is the base ruling in Shulchan Arukh Orach Chayim 263:10?',
      '2. How does Mishnah Berurah 263:43 explain this ruling?',
      '3. What does Yalkut Yosef, Orach Chayim 263:1 say?',
    ].join('\n');

    const questions = extractTorahResearchQuestions(query);
    expect(questions).toHaveLength(3);
    expect(questions[0]).toContain('Compare Sephardic and Ashkenazic traditions');
    expect(questions[1]).toContain('Compare Sephardic and Ashkenazic traditions');
    expect(questions[2]).toContain('Compare Sephardic and Ashkenazic traditions');
    expect(questions[0]).toContain('Shulchan Arukh Orach Chayim 263:10');
    expect(questions[1]).toContain('Mishnah Berurah 263:43');
    expect(questions[2]).toContain('Yalkut Yosef');
  });

  it('keeps primary text, Sephardic authority, and Ashkenazi commentary distinct', () => {
    expect(normalizeTradition(undefined, 'Shulchan Arukh, Orach Chayim 263:10')).toBe('general');
    expect(normalizeTradition(undefined, 'Yalkut Yosef, Orach Chayim 263:1')).toBe('sephardic');
    expect(normalizeTradition(undefined, 'Mishnah Berurah 263:43')).toBe('ashkenazi');
    expect(normalizeTradition(undefined, 'Rema, Orach Chayim 263:2')).toBe('ashkenazi');
    // Regression: a substring such as the letters "rema" inside an unrelated title must not assign Ashkenazi provenance.
    expect(normalizeTradition(undefined, 'Jeremiah 1:1')).toBe('general');
    expect(normalizeTradition(undefined, 'Orach Chayim 263:10')).toBe('general');

    expect(computeAuthorityRank('Shulchan Arukh, Orach Chayim 263:10')).toBe(60);
    expect(computeAuthorityRank('Mishnah Berurah 263:43')).toBe(70);
    expect(computeAuthorityRank('Yalkut Yosef, Orach Chayim 263:1')).toBe(80);
    expect(classifySourceLayer('Shulchan Arukh, Orach Chayim 263:10')).toBe('original');
    expect(classifySourceLayer('Mishnah Berurah 263:43')).toBe('interpretation');
    expect(classifySourceLayer('Yalkut Yosef, Orach Chayim 263:1')).toBe('interpretation');
  });

  it('merges evidence round-robin, deduplicates canonical refs, and reassigns collision-free source IDs', () => {
    const mechaber = source('Shulchan Arukh, Orach Chayim 263:10', 'general');
    const mb = source('Mishnah Berurah 263:43', 'ashkenazi');
    const yalkut = source('Yalkut Yosef, Orach Chayim 263:1', 'sephardic');
    const duplicateMechaber = source('shulchan arukh, orach chayim 263:10', 'general');

    const merged = mergeTorahRetrievalOutputs([
      output([mechaber, mb]),
      output([yalkut, duplicateMechaber]),
    ], 5);

    expect(merged.sources.map((item) => item.canonicalRef)).toEqual([
      'Shulchan Arukh, Orach Chayim 263:10',
      'Yalkut Yosef, Orach Chayim 263:1',
      'Mishnah Berurah 263:43',
    ]);
    expect(merged.sources.map((item) => item.sourceId)).toEqual(['S1', 'S2', 'S3']);
    expect(merged.sefariaCount).toBe(3);
    expect(merged.pgvectorCount).toBe(0);
  });

  it('marks a subquestion with no retrieved evidence as NONE instead of borrowing another question citation', () => {
    const mechaber = source('Shulchan Arukh, Orach Chayim 263:10', 'general');
    const mb = source('Mishnah Berurah 263:43', 'ashkenazi');
    const merged = mergeTorahRetrievalOutputs([
      output([mechaber]),
      output([mb]),
      output([]),
    ]);
    const questions = ['What is the base ruling?', 'What does the Ashkenazi commentary add?', 'What does the requested Sephardic authority say?'];
    const matrix = buildTorahEvidenceMatrix(questions, [
      output([mechaber]),
      output([mb]),
      output([]),
    ], merged);

    expect(matrix[0]).toContain('Retrieved source IDs: S1');
    expect(matrix[1]).toContain('Retrieved source IDs: S2');
    expect(matrix[2]).toContain('Retrieved source IDs: NONE');
    expect(matrix[2]).toContain('do not infer or fabricate an answer');
  });
  it('keeps conflicting halachic positions attributable and forbids flattening them into one ruling', () => {
    const ashkenazi = source('Mishnah Berurah 263:43', 'ashkenazi');
    const sephardic = source('Yalkut Yosef, Orach Chayim 263:1', 'sephardic');
    const merged = mergeTorahRetrievalOutputs([
      output([ashkenazi]),
      output([sephardic]),
    ]);

    expect(merged.sources).toHaveLength(2);
    expect(merged.sources.map((item) => item.tradition)).toEqual(['ashkenazi', 'sephardic']);
    expect(merged.sources.map((item) => item.canonicalRef)).toEqual([
      'Mishnah Berurah 263:43',
      'Yalkut Yosef, Orach Chayim 263:1',
    ]);

    const plan = buildTorahResearchPlan(
      'Compare Sephardic and Ashkenazic opinions; identify the dispute and explain the differences.',
    );
    expect(plan.some((item) => item.includes('Map each dispute by named authority and exact source'))).toBe(true);
    expect(plan.some((item) => item.includes('do not flatten conflicting views into a single ruling'))).toBe(true);
    expect(plan.some((item) => item.includes('avoid a practical ruling beyond the sources'))).toBe(true);
  });

  it('requires missing or incomplete evidence to remain explicitly unresolved', () => {
    const plan = buildTorahResearchPlan(
      'What is the disputed halacha? Compare Sephardic and Ashkenazic authorities.',
    );
    expect(plan.some((item) => item.includes('exact passages present in the retrieved evidence'))).toBe(true);
    expect(plan.some((item) => item.includes('exact retrieved text is available'))).toBe(true);
    expect(plan.some((item) => item.includes('what remains unresolved or missing'))).toBe(true);
  });

});
