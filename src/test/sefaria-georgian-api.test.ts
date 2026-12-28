import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSefariaLinks } from '../talmud/utils/sefariaGeorgianApi';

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
