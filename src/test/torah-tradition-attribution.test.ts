import { describe, expect, it } from 'vitest';
import { normalizeTradition } from '../server/torahRetrieval';

describe('halachic source tradition attribution', () => {
  it('keeps Shulchan Arukh as general rather than Sephardic-only', () => {
    expect(normalizeTradition('', 'Shulchan Arukh, Orach Chayim 263:10')).toBe('general');
  });

  it('recognizes Rema and Mishnah Berurah as Ashkenazic authorities', () => {
    expect(normalizeTradition('', 'Rema, Orach Chayim 263:10')).toBe('ashkenazi');
    expect(normalizeTradition('', 'Mishnah Berurah 263:43')).toBe('ashkenazi');
  });

  it('recognizes distinct Sephardic authorities', () => {
    expect(normalizeTradition('', 'Yabia Omer, Orach Chayim 6:22')).toBe('sephardic');
    expect(normalizeTradition('', 'Kaf HaChaim 263:1')).toBe('sephardic');
  });
});
