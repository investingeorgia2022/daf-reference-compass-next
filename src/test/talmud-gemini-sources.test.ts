import { describe, expect, it } from 'vitest';
import type { RetrievedTorahSource } from '../features/torahAi/torahAiTypes';
import { buildLegacyTalmudSourceCards } from '../server/talmudGeminiSources';
import { normalizeGeminiSourceReference } from '../talmud/utils/geminiSourceReference';

function source(overrides: Partial<RetrievedTorahSource> = {}): RetrievedTorahSource {
  return {
    sourceId: 'S1',
    corpus: 'talmud',
    canonicalRef: 'Berakhot 2a',
    book: 'Berakhot',
    tradition: 'general',
    rulingKind: 'commentary',
    heText: 'מאימתי קורין את שמע',
    sourceUrl: 'https://www.sefaria.org/Berakhot.2a',
    retrievalOrigin: 'sefaria',
    score: 0.9,
    localTalmud: { tractateId: 'Berakhot', dafId: '2a' },
    ...overrides,
  };
}

describe('legacy AI Rabbi retrieved source cards', () => {
  it('builds an exact Talmud navigation card from a retrieved source', () => {
    expect(buildLegacyTalmudSourceCards([source()])).toEqual([
      {
        realmId: 'talmud',
        tractateId: 'Berakhot',
        dafId: '2a',
        titleKa: 'Berakhot 2a',
        titleHe: '',
        quotedSnippetHe: 'מאימתי קורין את שמע',
        explanationKa: '',
      },
    ]);
  });

  it('feeds the AI Rabbi UI normalizer with exact retrieved text and navigable daf metadata', () => {
    const [card] = buildLegacyTalmudSourceCards([source()]);
    const normalized = normalizeGeminiSourceReference(
      card as unknown as Record<string, unknown>,
      0,
    );

    expect(normalized).toMatchObject({
      titleKa: 'Berakhot 2a',
      quotedSnippetHe: 'מאימתי קורין את שמע',
      realmId: 'talmud',
      tractateId: 'Berakhot',
      dafId: '2a',
      navigable: true,
    });
  });

  it('does not invent a tractate or daf for a non-Talmud reference', () => {
    const cards = buildLegacyTalmudSourceCards([
      source({
        corpus: 'halacha',
        canonicalRef: 'Shulchan Arukh, Orach Chayim 263:1',
        book: 'Shulchan Arukh',
        localTalmud: undefined,
        heText: 'נוסח מקור',
      }),
    ]);

    expect(cards[0]).toMatchObject({
      titleKa: 'Shulchan Arukh, Orach Chayim 263:1',
      quotedSnippetHe: 'נוסח מקור',
    });
    expect(cards[0]).not.toHaveProperty('tractateId');
    expect(cards[0]).not.toHaveProperty('dafId');
    expect(cards[0]).not.toHaveProperty('realmId');
  });

  it('omits retrieval records without actual source text', () => {
    expect(
      buildLegacyTalmudSourceCards([
        source({ heText: undefined, enText: undefined, kaText: undefined }),
      ]),
    ).toEqual([]);
  });

  it('caps source cards at five', () => {
    const sources = Array.from({ length: 8 }, (_, index) =>
      source({
        sourceId: `S${index + 1}`,
        canonicalRef: `Berakhot ${index + 2}a`,
        localTalmud: { tractateId: 'Berakhot', dafId: `${index + 2}a` },
      }),
    );

    expect(buildLegacyTalmudSourceCards(sources)).toHaveLength(5);
  });
});
