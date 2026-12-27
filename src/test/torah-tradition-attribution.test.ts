import { describe, expect, it } from 'vitest';
import { computeAuthorityRank, normalizeTradition } from '../server/torahRetrieval';
import { findMissingRequestedTraditionEvidence } from '../routes/api/torah/ask';

describe('halachic source tradition attribution', () => {
  it('keeps Shulchan Arukh as general rather than Sephardic-only', () => {
    expect(normalizeTradition('', 'Shulchan Arukh, Orach Chayim 263:10')).toBe('general');
  });

  it('recognizes Rema and Mishnah Berurah as Ashkenazic authorities', () => {
    expect(normalizeTradition('', 'Rema, Orach Chayim 263:10')).toBe('ashkenazi');
    expect(normalizeTradition('', 'Mishnah Berurah 263:43')).toBe('ashkenazi');
  });

  it('classifies Ben Ish Chai as a Sephardic halachic authority, not as Kabbalah', () => {
    expect(normalizeTradition('', 'Ben Ish Chai, Parashat Vayakhel')).toBe('sephardic');
    expect(normalizeTradition('', 'בן איש חי, פרשת ויקהל')).toBe('sephardic');
    expect(computeAuthorityRank('Ben Ish Chai, Parashat Vayakhel')).toBe(70);
    expect(computeAuthorityRank('בן איש חי, פרשת ויקהל')).toBe(70);
  });

  it('recognizes distinct Sephardic authorities', () => {
    expect(normalizeTradition('', 'Yabia Omer, Orach Chayim 6:22')).toBe('sephardic');
    expect(normalizeTradition('', 'Kaf HaChaim 263:1')).toBe('sephardic');
  });
});

describe('requested tradition evidence gate', () => {
  const sources = [
    { sourceId: 'S1', canonicalRef: 'Yalkut Yosef, Shabbat, vol. 1' },
    { sourceId: 'S2', canonicalRef: 'Mishnah Berurah 263:43' },
  ];

  it('requires a specifically requested authority to be cited, not merely retrieved', () => {
    expect(
      findMissingRequestedTraditionEvidence(
        'Compare Sephardic and Ashkenazi practice, including Yalkut Yosef and Mishnah Berurah.',
        sources,
        ['S2'],
      ),
    ).toEqual(['Yalkut Yosef']);
  });

  it('passes when both specifically requested traditions are supported by cited retrieved sources', () => {
    expect(
      findMissingRequestedTraditionEvidence(
        'Compare Sephardic and Ashkenazi practice, including Yalkut Yosef and Mishnah Berurah.',
        sources,
        ['S1', 'S2'],
      ),
    ).toEqual([]);
  });

  it('does not treat an uncited Sephardic source as evidence for a comparison', () => {
    expect(
      findMissingRequestedTraditionEvidence(
        'Compare Sephardic and Ashkenazi practice.',
        sources,
        ['S2'],
      ),
    ).toEqual(['a cited contemporary Sephardic authority']);
  });

  it('does not treat Kaf HaChaim alone as a contemporary Sephardic authority for a general comparison', () => {
    const olderSephardicSource = [
      { sourceId: 'S1', canonicalRef: 'Kaf HaChaim 263:1' },
      { sourceId: 'S2', canonicalRef: 'Mishnah Berurah 263:43' },
    ];
    expect(
      findMissingRequestedTraditionEvidence(
        'Compare Sephardic and Ashkenazi practice.',
        olderSephardicSource,
        ['S1', 'S2'],
      ),
    ).toEqual(['a cited contemporary Sephardic authority']);
  });

  it('requires the exact requested Ashkenazic authority even when another Ashkenazic source is cited', () => {
    expect(
      findMissingRequestedTraditionEvidence(
        'Compare Sephardic and Ashkenazi practice, including Yalkut Yosef and Rema.',
        sources,
        ['S1', 'S2'],
      ),
    ).toEqual(['Rema']);
  });

  it('requires an Ashkenazic citation when the comparison names no specific Ashkenazic authority', () => {
    const onlySephardic = [
      { sourceId: 'S1', canonicalRef: 'Yalkut Yosef, Shabbat, vol. 1' },
    ];
    expect(
      findMissingRequestedTraditionEvidence(
        'Compare Sephardic and Ashkenazi practice.',
        onlySephardic,
        ['S1'],
      ),
    ).toEqual(['a cited Ashkenazic authority']);
  });
});
