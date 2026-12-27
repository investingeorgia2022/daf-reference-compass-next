import { describe, expect, it } from 'vitest';
import { findMissingExplicitTorahRefs } from '@/server/torahRetrieval';

describe('explicit halachic source coverage', () => {
  const query =
    'שולחן ערוך, אורח חיים סימן רס״ג סעיף י׳; משנה ברורה סימן רס״ג סעיפים קטנים מ״ג–מ״ד';

  it('requires the exact candle-acceptance passages even when the user names the topic but not the simanim', () => {
    expect(
      findMissingExplicitTorahRefs('ქალმა შაბათის სანთლები აანთო და შემდეგ გაახსენდა აკრძალული სამუშაო', [
        { canonicalRef: 'Shulchan Arukh, Orach Chayim 263:10' },
      ]),
    ).toEqual(['Mishnah Berurah 263:43', 'Mishnah Berurah 263:44']);
    expect(
      findMissingExplicitTorahRefs('ქალმა შაბათის სანთლები აანთო და შემდეგ გაახსენდა აკრძალული სამუშაო', [
        { canonicalRef: 'Shulchan Arukh, Orach Chayim 263:10' },
        { canonicalRef: 'Mishnah Berurah 263:43' },
        { canonicalRef: 'Mishnah Berurah 263:44' },
      ]),
    ).toEqual([]);
  });

  it('requires every explicitly requested subsection, not just the parent siman', () => {
    expect(
      findMissingExplicitTorahRefs(query, [
        { canonicalRef: 'Shulchan Arukh, Orach Chayim 263:10' },
        { canonicalRef: 'Mishnah Berurah 263:43' },
      ]),
    ).toEqual(['Mishnah Berurah 263:44']);
  });

  it('passes only when all exact requested references are retrieved', () => {
    expect(
      findMissingExplicitTorahRefs(query, [
        { canonicalRef: 'Shulchan Arukh, Orach Chayim 263:10' },
        { canonicalRef: 'Mishnah Berurah 263:43' },
        { canonicalRef: 'Mishnah Berurah 263:44' },
      ]),
    ).toEqual([]);
  });

  it('does not treat a parent siman as proof of a requested subsection', () => {
    expect(
      findMissingExplicitTorahRefs(query, [
        { canonicalRef: 'Shulchan Arukh, Orach Chayim 263:10' },
        { canonicalRef: 'Mishnah Berurah 263' },
      ]),
    ).toEqual(['Mishnah Berurah 263:43', 'Mishnah Berurah 263:44']);
  });
});
