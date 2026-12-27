import { describe, expect, it } from 'vitest';
import { extractCandidateRefs } from '../server/torahRetrieval';

describe('Hebrew halachic citation extraction', () => {
  it('normalizes a full Hebrew Shulchan Arukh siman/seif citation', () => {
    expect(
      extractCandidateRefs('שולחן ערוך, אורח חיים סימן רס״ג סעיף י׳'),
    ).toContain('Shulchan Arukh, Orach Chayim 263:10');
  });

  it('expands a Hebrew Mishnah Berurah seif-katan range into exact refs', () => {
    const refs = extractCandidateRefs(
      'משנה ברורה סימן רס״ג סעיפים קטנים מ״ג–מ״ד',
    );

    expect(refs).toContain('Mishnah Berurah 263:43');
    expect(refs).toContain('Mishnah Berurah 263:44');
    expect(refs).not.toContain('Mishnah Berurah 263');
  });

  it('supports common Hebrew abbreviations for the Shulchan Arukh', () => {
    expect(extractCandidateRefs('שו״ע או״ח רס״ג סעיף י׳')).toContain(
      'Shulchan Arukh, Orach Chayim 263:10',
    );
  });

  it('normalizes Rambam Shabbat references to Sefaria’s Mishneh Torah title, not Mishnah Shabbat', () => {
    expect(extractCandidateRefs('Rambam Shabbat 5:1')).toEqual([
      'Mishneh Torah, Sabbath 5:1',
    ]);
    expect(extractCandidateRefs('Maimonides Hilchot Shabbat 5:1')).toEqual([
      'Mishneh Torah, Sabbath 5:1',
    ]);
    expect(extractCandidateRefs('Mishneh Torah, Shabbat 5:1')).toEqual([
      'Mishneh Torah, Sabbath 5:1',
    ]);
  });

  it('does not widen an explicit subsection to the whole siman', () => {
    const refs = extractCandidateRefs(
      'שולחן ערוך אורח חיים סימן רס״ג סעיף י׳',
    );
    expect(refs).toEqual(['Shulchan Arukh, Orach Chayim 263:10']);
  });
});
