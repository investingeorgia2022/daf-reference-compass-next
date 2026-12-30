import { describe, expect, it } from 'vitest';
import {
  buildKnownHebrewConceptSearchQuery,
  isHebrewOnlySearchText,
  sanitizeHebrewSearchText,
} from '../server/torahHebrewSearchPipeline';

describe('Hebrew-only Torah search boundary', () => {
  it('accepts Hebrew and Aramaic phrases only', () => {
    expect(sanitizeHebrewSearchText('טבילת כלים בבקבוק יין')).toBe('טבילת כלים בבקבוק יין');
    expect(isHebrewOnlySearchText('מוקצה מחמת גופו שבת')).toBe(true);
    expect(sanitizeHebrewSearchText('מה הדין של הדלקת נרות שבת?')).toBe('מה הדין של הדלקת נרות שבת');
  });

  it('rejects Georgian, English, transliteration, mixed scripts, and non-Hebrew scripts', () => {
    expect(sanitizeHebrewSearchText('ღვინის ბოთლის ტבילה')).toBeNull();
    expect(sanitizeHebrewSearchText('tevilat keilim wine bottle')).toBeNull();
    expect(sanitizeHebrewSearchText('טבילת כלים tevilat keilim')).toBeNull();
    expect(sanitizeHebrewSearchText('טבילת כלים кириллица')).toBeNull();
    expect(sanitizeHebrewSearchText('RETRIEVED_SOURCES=NONE')).toBeNull();
    expect(isHebrewOnlySearchText('Georgian question')).toBe(false);
  });

  it('maps only known concept anchors to Hebrew search text', () => {
    expect(buildKnownHebrewConceptSearchQuery('Yoreh Deah 120 tevilat keilim')).toBe(
      'טבילת כלים כלי זכוכית בקבוק יין אריזה',
    );
    expect(buildKnownHebrewConceptSearchQuery('Yoreh Deah 291 mezuzah')).toBe(
      'מזוזה קביעת מזוזה',
    );
    expect(buildKnownHebrewConceptSearchQuery('Shulchan Arukh Yoreh Deah 285 mezuzah')).toBe(
      'מזוזה קביעת מזוזה',
    );
    expect(buildKnownHebrewConceptSearchQuery('Orach Chayim 301:45 wet clothes')).toBe(
      'בגדים שנשרו במים בגדים השרויים במים טלטול בגדים רטובים סחיטה',
    );
    expect(buildKnownHebrewConceptSearchQuery('Unknown topic')).toBeNull();
  });
});
