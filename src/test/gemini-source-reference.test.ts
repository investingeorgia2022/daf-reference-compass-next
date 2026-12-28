import { describe, expect, it } from 'vitest';
import { normalizeGeminiSourceReference } from '../talmud/utils/geminiSourceReference';

describe('Gemini source reference normalization', () => {
  it('does not invent a tractate, daf, book, or chapter when the API omits them', () => {
    const source = normalizeGeminiSourceReference(
      { titleKa: 'ზოგადი წყარო', quoteHe: 'טקסט' },
      0
    );

    expect(source).toMatchObject({
      titleKa: 'ზოგადი წყარო',
      titleHe: 'טקסט',
      quotedSnippetHe: 'טקסט',
      navigable: false,
    });
    expect(source).not.toHaveProperty('tractateId');
    expect(source).not.toHaveProperty('dafId');
    expect(source).not.toHaveProperty('bookId');
    expect(source).not.toHaveProperty('chapter');
  });

  it('allows navigation to an exact Talmud tractate and daf only', () => {
    const source = normalizeGeminiSourceReference(
      { realmId: 'talmud', tractateId: 'Berakhot', dafId: '2a', section: 'daf-section-mishnah' },
      1
    );

    expect(source).toMatchObject({
      realmId: 'talmud',
      tractateId: 'Berakhot',
      dafId: '2a',
      section: 'daf-section-mishnah',
      navigable: true,
    });
  });

  it('allows navigation to a non-Talmud source only with realm, book, and chapter', () => {
    const source = normalizeGeminiSourceReference(
      { realmId: 'shulchan_aruch', bookId: 'Orach_Chayim', chapter: '235' },
      2
    );

    expect(source).toMatchObject({
      realmId: 'shulchan-aruch',
      bookId: 'Orach_Chayim',
      chapter: 235,
      navigable: true,
    });
  });

  it('rejects malformed daf identifiers instead of enabling a guessed destination', () => {
    const source = normalizeGeminiSourceReference(
      { realmId: 'talmud', tractateId: 'Berakhot', dafId: '2c' },
      3
    );

    expect(source.dafId).toBeUndefined();
    expect(source.navigable).toBe(false);
  });

  it('rejects unknown realm names instead of routing to an unsupported library', () => {
    const source = normalizeGeminiSourceReference(
      { realmId: 'invented-library', bookId: 'Book', chapter: 1 },
      4
    );

    expect(source.realmId).toBeUndefined();
    expect(source.navigable).toBe(false);
  });

  it('uses deterministic source IDs for a stable list render', () => {
    const input = { tractateId: 'Berakhot', dafId: '2a' };
    expect(normalizeGeminiSourceReference(input, 4).id).toBe('api-gem-src-4');
  });
});
