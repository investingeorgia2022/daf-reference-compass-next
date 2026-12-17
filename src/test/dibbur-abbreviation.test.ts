// @ts-nocheck
import { describe, it, expect } from 'vitest';
import { buildDibburHamatchilLinks, wordsMatch, abbreviationSpan } from '@/talmud/utils/dibburHamatchilMatcher';
import { healLostNun, decodeLegacyHebrew } from '@/talmud/utils/legacyHebrewFont';

let n = 0;
type W = [string, string, ('.' | ':')?, ('"' | "'")?];
const row = (section: string, words: W[], top: number) =>
  words.map(([word, font, stopAfter, quoteAfter], i) => ({
    id: `${section}-${n++}`,
    word,
    section,
    rowId: `${section}-${top}`,
    leftPct: 90 - i * 8,
    topPct: top,
    widthPct: 7.5,
    heightPct: 1,
    glyphH: 11,
    font,
    stopAfter,
    quoteAfter,
  }));
const body = (k: number): W[] => Array.from({ length: k }, () => ['פירושא', 'BODY'] as W);

describe('abbreviations between commentary and Gemara (Berakhot 3a)', () => {
  it("ר' matches רבי and דר' matches דרבי", () => {
    expect(wordsMatch("ר'", 'רבי')).toBe(true);
    expect(wordsMatch("דר'", 'דרבי')).toBe(true);
  });

  it('Gemara אדר"מ stands for Rashi\'s two words אדר\' מאיר', () => {
    expect(abbreviationSpan('אדר"מ', ["אדר'", 'מאיר', 'תרי'], 0)).toBe(2);
  });

  it('Rashi "קשיא דרבי מאיר אדר\' מאיר" links to Gemara "קשיא דר\' מאיר אדר"מ"', () => {
    const g = row('gemara', [['קשיא', 'G'], ['דר', 'G', undefined, "'"], ['מאיר', 'G'], ['אדר', 'G', undefined, '"'], ['מ', 'G'], ['תרי', 'G']], 10);
    const r = row('rashi', [['קשיא', 'R_DH'], ['דרבי', 'R_DH'], ['מאיר', 'R_DH'], ["אדר'", 'R_DH'], ['מאיר', 'R_DH', '.'], ...body(6)], 60);
    const { roles } = buildDibburHamatchilLinks([...g, ...r]);
    for (const i of [0, 1, 2, 3, 4]) expect(roles.get(g[i].id)?.rashi).toBe('rashi:0');
    expect(roles.get(g[5].id)).toBeUndefined();
  });

  it('the quotation must start with the opening\'s first word, never its middle', () => {
    // Gemara has only "ר' אליעזר אי קסבר" — not "לאו ר' אליעזר היא".
    const g = row('gemara', [['ר', 'G', undefined, "'"], ['אליעזר', 'G'], ['אי', 'G'], ['קסבר', 'G']], 10);
    const r = row('rashi', [['לאו', 'R_DH'], ['ר', 'R_DH', undefined, "'"], ['אליעזר', 'R_DH'], ['היא', 'R_DH', '.'], ...body(6)], 60);
    const { links } = buildDibburHamatchilLinks([...g, ...r]);
    expect(links).toHaveLength(0);
  });

  it('an opening continuing onto the next Gemara line is still found', () => {
    const g = [
      ...row('gemara', [['ואב', 'G', undefined, '"'], ['א', 'G'], ['רישא', 'G'], ['לאו', 'G'], ['ר', 'G', undefined, "'"]], 10),
      ...row('gemara', [['אליעזר', 'G'], ['היא', 'G'], ['עד', 'G']], 12),
    ];
    const r = row('rashi', [['לאו', 'R_DH'], ['ר', 'R_DH', undefined, "'"], ['אליעזר', 'R_DH'], ['היא', 'R_DH', '.'], ...body(6)], 60);
    const { links } = buildDibburHamatchilLinks([...g, ...r]);
    expect(links).toHaveLength(1);
    expect(links[0].mainIds).toEqual([g[3].id, g[4].id, g[5].id, g[6].id]);
  });

  it('a word after ":" without a closing "." is not an opening', () => {
    const g = row('gemara', [['וקורא', 'G'], ['ושונה', 'G']], 10);
    const r = row('rashi', [['פירושא', 'BODY', ':'], ['וקורא', 'R_DH'], ['ושונה', 'BODY'], ...body(6)], 60);
    const { roles } = buildDibburHamatchilLinks([...g, ...r]);
    expect(roles.size).toBe(0);
  });

  it('Taanit 6a: Rashi "תלמיה רוה." links to Gemara "תלמיה רוה" and never to "ת\\"ר"', () => {
    expect(abbreviationSpan('ת"ר', ['תלמיה', 'רוה'], 0)).toBe(0);
    expect(abbreviationSpan('ת"ר', ['תנו', 'רבנן'], 0)).toBe(2);

    const g = [
      ...row('gemara', [['ת', 'G', undefined, '"'], ['ר', 'G'], ['יורה', 'G'], ['שמורה', 'G']], 10),
      ...row('gemara', [['שנאמר', 'G'], ['1', 'G'], ['תלמיה', 'G'], ['רוה', 'G'], ['נחת', 'G']], 14),
      ...row('gemara', [['יורה', 'G'], ['שיורד', 'G'], ['בנחת', 'G'], ['ואינו', 'G']], 18),
      ...row('gemara', [['ומלקוש', 'G'], ['ת', 'G', undefined, '"'], ['ר', 'G'], ['יורה', 'G']], 22),
      ...row('gemara', [['על', 'G'], ['הקשין', 'G'], ['ת', 'G', undefined, '"'], ['ר', 'G'], ['יורה', 'G']], 26),
    ];
    const r = [
      ...row('rashi', [['שיורד', 'R_DH'], ['בנחת', 'R_DH', '.'], ['פירושא', 'BODY', ':']], 40),
      ...row('rashi', [['תלמיה', 'R_DH'], ['רוה', 'R_DH', '.'], ...body(5)], 50),
    ];
    const { links, roles } = buildDibburHamatchilLinks([...g, ...r]);
    const talmehaLink = links.find((l) => l.key === 'rashi:1');
    expect(talmehaLink).toBeDefined();
    // g[6] = תלמיה, g[7] = רוה
    expect(talmehaLink?.mainIds).toEqual([g[6].id, g[7].id]);
    expect(roles.get(g[6].id)?.rashi).toBe('rashi:1');
    expect(roles.get(g[7].id)?.rashi).toBe('rashi:1');
    // None of the ת"ר occurrences should be linked or marked duplicateGemara
    expect(roles.get(g[0].id)).toBeUndefined();
    expect(roles.get(g[14].id)).toBeUndefined();
    expect(roles.get(g[19].id)).toBeUndefined();
  });
});

describe('lost nun next to quote marks', () => {
  it('keeps a lone abbreviation letter beside a quote mark apart', () => {
    expect(healLostNun('ש אימת כיון', { quoteAtStart: true })).toBe('ש אימת כיון');
    expect(healLostNun('רישא לאו ר', { quoteAtEnd: true })).toBe('רישא לאו ר');
  });

  it('never glues after a final letter, and a lone letter opens the next fragment (Berakhot 4a)', () => {
    expect(healLostNun('שהיה מכלים פ י מפיבשת')).toBe('שהיה מכלים פני מפיבשת');
    expect(healLostNun('שמו אלא ד יאל שמו')).toBe('שמו אלא דניאל שמו');
    expect(healLostNun('מה שא י עושה א י')).toBe('מה שאני עושה אני');
    expect(healLostNun('העבירה ת א היכא קאי')).toBe('העבירה תנא היכא קאי');
  });

  it('still restores נ inside the run', () => {
    expect(healLostNun('שתים לפ יה ושתים', { quoteAtStart: true, quoteAtEnd: true })).toBe('שתים לפניה ושתים');
  });

  it('a font printing נ as a control code keeps its spaces as word gaps', () => {
    // "משמרה ראשונה סימנא" in a Mac-Hebrew font whose נ is U+0005.
    expect(decodeLegacyHebrew('‡\u0005ÓÈÒ ‰\u0005Â˘‡¯ ‰¯Ó˘Ó')).toBe('משמרה ראשונה סימנא');
  });

  it('Taanit 5b: restores lost נ in Aramaic -ינא words (אמינא, קאמינא) without corrupting the next word', () => {
    expect(healLostNun('חמן אנא אמי א ולא איכפת לי א', { quoteAtEnd: true })).toBe(
      'חמן אנא אמינא ולא איכפת לי א'
    );
    expect(healLostNun('ל כי קאמי א ביודעה ובמכירה', { quoteAtStart: true })).toBe(
      'ל כי קאמינא ביודעה ובמכירה'
    );
    expect(healLostNun('כל א שי כנסת')).toBe('כל אנשי כנסת');
  });
});

describe('Taanit 5b Rashi & Tosafot bracketed DH linking', () => {
  it('links לא איכפת לי, ביודעה, כי הוה מיפטר, והיה צילו נאה, and Tosafot ביודעה ומכירה קאמינא', () => {
    const g = [
      ...row('gemara', [['כל', 'G'], ['האומר', 'G'], ['רחב', 'G'], ['רחב', 'G'], ['מיד', 'G'], ['קרי', 'G']], 10),
      ...row('gemara', [['אנא', 'G'], ['אמינא', 'G'], ['ולא', 'G'], ['איכפת', 'G'], ['לי', 'G'], ['כי', 'G'], ['קאמינא', 'G'], ['ביודעה', 'G'], ['ובמכירה', 'G']], 14),
      ...row('gemara', [['כי', 'G'], ['הוו', 'G'], ['מיפטרי', 'G'], ['מהדדי', 'G']], 18),
      ...row('gemara', [['לאדם', 'G'], ['והיה', 'G'], ['רעב', 'G'], ['ועיף', 'G'], ['וצמא', 'G'], ['ומצא', 'G'], ['אילן', 'G'], ['שפירותיו', 'G'], ['מתוקין', 'G'], ['וצילו', 'G'], ['אה', 'G'], ['ואמת', 'G'], ['המים', 'G']], 22),
    ];
    const r = [
      ...row('rashi', [['כל', 'R_DH'], ['האומר', 'R_DH'], ['רחב', 'R_DH'], ['רחב', 'R_DH'], ['מיד', 'R_DH'], ['נקרי', 'R_DH', '.'], ['קרי', 'BODY', ':']], 40),
      ...row('rashi', [['לא', 'R_DH'], ['איכפת', 'R_DH'], ['לי', 'R_DH', '.'], ['חושש', 'BODY', ':']], 44),
      ...row('rashi', [['ביודעה', 'R_DH', '.'], ['מכירה', 'BODY', ':']], 48),
      ...row('rashi', [['כי', 'R_DH'], ['הוה', 'R_DH'], ['מיפטר', 'R_DH', '.'], ['נחמן', 'BODY', ':']], 52),
      ...row('rashi', [['והיה', 'R_DH'], ['צילו', 'R_DH'], ['נאה', 'R_DH', '.'], ['לנוח', 'BODY', ':']], 56),
      ...row('rashi', [['ופירותיו', 'R_DH'], ['מתוקין', 'R_DH', '.'], ['לרעב', 'BODY', ':']], 60),
      ...row('rashi', [['ואמת', 'R_DH'], ['המים', 'R_DH', '.'], ['לצמא', 'BODY', ':']], 64),
    ];
    const t = [
      ...row('tosafot', [['ביודעה', 'T_DH'], ['ומכירה', 'T_DH'], ['קאמינא', 'T_DH', '.'], ['פירש', 'BODY', ':']], 72),
    ];
    const { links, roles } = buildDibburHamatchilLinks([...g, ...r, ...t]);

    // Rashi links all 7 entries including inflected כי הוה מיפטר, lost-נ נקרי/נאה, and gapped והיה צילו נאה
    const findLink = (key: string) => links.find((l) => l.key === key);
    expect(findLink('rashi:0')?.mainIds).toHaveLength(6); // includes קרי (נקרי)
    expect(findLink('rashi:1')?.mainIds).toEqual([g[8].id, g[9].id, g[10].id]); // ולא איכפת לי
    expect(findLink('rashi:2')?.mainIds).toEqual([g[13].id]); // ביודעה
    expect(findLink('rashi:3')?.mainIds).toEqual([g[15].id, g[16].id, g[17].id]); // כי הוו מיפטרי
    expect(findLink('rashi:4')?.mainIds).toEqual(g.slice(20, 30).map((x) => x.id)); // והיה ... וצילו [נ]אה full Gemara phrase
    expect(findLink('rashi:5')?.mainIds).toEqual([g[26].id, g[27].id]); // שפירותיו מתוקין
    expect(findLink('rashi:6')?.mainIds).toEqual([g[30].id, g[31].id]); // ואמת המים
    expect(roles.get(g[20].id)?.rashi).toBe('rashi:4');
    expect(roles.get(g[28].id)?.rashi).toBe('rashi:4');
    expect(roles.get(g[26].id)?.rashi).toBe('rashi:5');
    expect(roles.get(g[27].id)?.rashi).toBe('rashi:5');

    // Tosafot "ביודעה ומכירה קאמינא." links to Gemara "קאמינא ביודעה ובמכירה" with splitWord on ביודעה
    const tosLink = findLink('tosafot:0');
    expect(tosLink?.mainIds).toEqual([g[12].id, g[13].id, g[14].id]);
    expect(roles.get(g[13].id)?.splitWord).toBe(true);
  });
});

describe('Taanit 6a Rashi chronological paraphrase linking', () => {
  it('links "נחת הוא לגדודיה." to Gemara "נחת גדודה" strictly inside the prev..next bracket', () => {
    const g = [
      ...row('gemara', [['שנאמר', 'G'], ['תלמיה', 'G'], ['רוה', 'G'], ['נחת', 'G'], ['גדודה', 'G'], ['ברביבים', 'G']], 10),
      ...row('gemara', [['מה', 'G'], ['מלקוש', 'G'], ['לברכה', 'G'], ['אף', 'G']], 14),
    ];
    const r = [
      ...row('rashi', [['תלמיה', 'R_DH'], ['רוה', 'R_DH', '.'], ['ארץ', 'BODY', ':']], 40),
      ...row('rashi', [['נחת', 'R_DH'], ['הוא', 'R_DH'], ['לגדודיה', 'R_DH', '.'], ['כלומר', 'BODY', ':']], 44),
      ...row('rashi', [['מה', 'R_DH'], ['מלקוש', 'R_DH'], ['לברכה', 'R_DH', '.'], ['קא', 'BODY', ':']], 48),
    ];
    const { links, roles } = buildDibburHamatchilLinks([...g, ...r]);
    const nachatLink = links.find((l) => l.key === 'rashi:1');
    expect(nachatLink).toBeDefined();
    expect(nachatLink?.mainIds).toEqual([g[3].id, g[4].id]); // נחת גדודה
    expect(roles.get(g[3].id)?.rashi).toBe('rashi:1');
    expect(roles.get(g[4].id)?.rashi).toBe('rashi:1');
  });

  it('never applies gloss+affix paraphrase when <4-letter stems or outside bracket', () => {
    // Root שיר is 3 letters, and prev/next bracket forces ordering: out-of-bracket must NOT match
    const g = [
      ...row('gemara', [['נחת', 'G'], ['גדודה', 'G'], ['תלמיה', 'G'], ['רוה', 'G'], ['אומר', 'G'], ['לשירה', 'G']], 10),
      ...row('gemara', [['מה', 'G'], ['מלקוש', 'G'], ['לברכה', 'G']], 14),
    ];
    const r = [
      ...row('rashi', [['תלמיה', 'R_DH'], ['רוה', 'R_DH', '.'], ['ארץ', 'BODY', ':']], 40),
      // Appears AFTER תלמיה רוה in Rashi, while נחת גדודה sits BEFORE תלמיה רוה -> outside bracket!
      ...row('rashi', [['נחת', 'R_DH'], ['הוא', 'R_DH'], ['לגדודיה', 'R_DH', '.'], ['כלומר', 'BODY', ':']], 44),
      // 3-letter root שיר/שירו must not false-match
      ...row('rashi', [['אומר', 'R_DH'], ['הוא', 'R_DH'], ['לשירן', 'R_DH', '.'], ['פירוש', 'BODY', ':']], 46),
      ...row('rashi', [['מה', 'R_DH'], ['מלקוש', 'R_DH'], ['לברכה', 'R_DH', '.'], ['סליק', 'BODY', ':']], 48),
    ];
    const { links } = buildDibburHamatchilLinks([...g, ...r]);
    expect(links.find((l) => l.key === 'rashi:1')).toBeUndefined();
    expect(links.find((l) => l.key === 'rashi:2')).toBeUndefined();
  });
});
