import { describe, expect, it } from 'vitest';
import { computeAuthorityRank, normalizeTradition } from '../server/torahRetrieval';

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
