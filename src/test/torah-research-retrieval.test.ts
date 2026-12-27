import { describe, expect, it } from 'vitest';
import {
  extractTorahResearchQuestions,
  mergeTorahRetrievalOutputs,
  type RetrievalOutput,
} from '@/server/torahRetrieval';

describe('per-question Torah evidence retrieval helpers', () => {
  it('creates separate queries for numbered parts and retains shared context', () => {
    const queries = extractTorahResearchQuestions(
      'שאלת שבת: בדוק את המקורות המבוקשים.\n1. מתי מתקבלת שבת לאחר הדלקת נרות?\n2. מה ההבדל בין מנהג ספרדי לאשכנזי?\n3. האם מותר להמשיך במלאכה?',
    );
    expect(queries).toHaveLength(3);
    expect(queries[0]).toContain('שאלת שבת');
    expect(queries[0]).toContain('מתי מתקבלת שבת');
    expect(queries[1]).toContain('מנהג ספרדי');
    expect(queries[2]).toContain('להמשיך במלאכה');
  });

  it('keeps an unnumbered question as one retrieval query', () => {
    expect(extractTorahResearchQuestions('מה הדין בהדלקת נרות שבת?')).toEqual([
      'מה הדין בהדלקת נרות שבת?',
    ]);
  });

  it('deduplicates merged evidence and assigns globally unique source IDs', () => {
    const source = (canonicalRef: string, sourceId: string) => ({
      sourceId,
      corpus: 'halacha' as const,
      canonicalRef,
      book: 'Orach Chayim',
      tradition: 'general' as const,
      rulingKind: 'din' as const,
      sourceUrl: 'https://www.sefaria.org/',
      retrievalOrigin: 'sefaria' as const,
      score: 0.9,
    });
    const outputs: RetrievalOutput[] = [
      { sources: [source('Shulchan Arukh, Orach Chayim 263:10', 'S1')], pgvectorCount: 0, sefariaCount: 1, usedFallback: true },
      { sources: [source('Shulchan Arukh, Orach Chayim 263:10', 'S1'), source('Mishnah Berurah 263:43', 'S2')], pgvectorCount: 1, sefariaCount: 1, usedFallback: false },
    ];
    const merged = mergeTorahRetrievalOutputs(outputs);
    expect(merged.sources.map((item) => item.canonicalRef)).toEqual([
      'Shulchan Arukh, Orach Chayim 263:10',
      'Mishnah Berurah 263:43',
    ]);
    expect(merged.sources.map((item) => item.sourceId)).toEqual(['S1', 'S2']);
    expect(merged.pgvectorCount).toBe(1);
    expect(merged.sefariaCount).toBe(2);
    expect(merged.usedFallback).toBe(false);
  });
});
