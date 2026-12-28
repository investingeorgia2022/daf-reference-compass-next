import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSefariaTranslationCacheKey,
  fetchSefariaLinks,
} from '../talmud/utils/sefariaGeorgianApi';
import { buildTranslationContentFingerprint } from '../talmud/utils/georgianTranslator';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchSefariaLinks source metadata', () => {
  it('retains a Sefaria link when with_text returns no Hebrew or English text', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          ref: 'Tosafot on Berakhot 2a:1',
          anchorRef: 'Berakhot 2a:1',
          category: 'Commentary',
          collectiveTitle: { en: 'Tosafot', he: 'תוספות' },
          he: '',
          text: '',
        },
      ],
    }));
    vi.stubGlobal('fetch', fetchMock);

    const links = await fetchSefariaLinks('Berakhot 2a:1');

    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({
      ref: 'Tosafot on Berakhot 2a:1',
      commentatorEn: 'Tosafot',
      hebrewText: '',
      englishText: '',
    });
  });
});


describe('Sefaria Georgian translation cache identity', () => {
  it('changes when the Hebrew source changes for the same Sefaria reference', () => {
    const original = buildSefariaTranslationCacheKey(
      'Rashi on Berakhot 2a:1',
      'ai',
      'מאימתי קורין',
      'From when may one recite'
    );
    const revised = buildSefariaTranslationCacheKey(
      'Rashi on Berakhot 2a:1',
      'ai',
      'מאימתי קורין את שמע',
      'From when may one recite'
    );

    expect(revised).not.toBe(original);
  });

  it('changes when the English context changes but the Hebrew source stays the same', () => {
    const original = buildSefariaTranslationCacheKey(
      'Rashi on Berakhot 2a:1',
      'ai',
      'מאימתי קורין',
      'From when may one recite'
    );
    const revised = buildSefariaTranslationCacheKey(
      'Rashi on Berakhot 2a:1',
      'ai',
      'מאימתי קורין',
      'At what time does one recite'
    );

    expect(revised).not.toBe(original);
  });

  it('keeps AI and Google translation caches separate', () => {
    const ai = buildSefariaTranslationCacheKey('Berakhot 2a:1', 'ai', 'טקסט', 'text');
    const google = buildSefariaTranslationCacheKey('Berakhot 2a:1', 'google', 'טקסט', 'text');

    expect(google).not.toBe(ai);
  });
});


describe('Georgian AI translation content fingerprint', () => {
  it('uses complete source strings rather than a truncated prefix', () => {
    const prefix = 'א'.repeat(700);
    const first = buildTranslationContentFingerprint(prefix + ' ראשון', 'English hint');
    const second = buildTranslationContentFingerprint(prefix + ' שני', 'English hint');

    expect(second).not.toBe(first);
  });

  it('distinguishes Hebrew source and English context independently', () => {
    const original = buildTranslationContentFingerprint('מקור עברי', 'English context');
    const changedHebrew = buildTranslationContentFingerprint('מקור עברי חדש', 'English context');
    const changedEnglish = buildTranslationContentFingerprint('מקור עברי', 'Different English context');

    expect(changedHebrew).not.toBe(original);
    expect(changedEnglish).not.toBe(original);
  });
});
