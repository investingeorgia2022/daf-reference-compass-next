import { describe, expect, it } from 'vitest';
import {
  MAX_RABBI_AUTO_RETRIES,
  RABBI_AUTO_RETRY_DELAYS_MS,
  buildGroupRabbiStartPrompt,
  isRetryableRabbiError,
  resolveEffectiveFolioLabel,
  resolveRoomDafSourceLookup,
} from '../server/chavrutaRabbiRoomContext';
import { RABBI_AVRAHAM_SYSTEM_INSTRUCTION } from '../features/chavruta/chavrutaPrompt';

describe('chavrutaRabbiRoomContext', () => {
  it('resolves lookup_daf_source immediately for Rashi, Tosafot, and Hebrew query', () => {
    const passageText = [
      'Active Source: Shabbat 21b',
      'Gemara:',
      'מאי חנוכה דתנו רבנן בכ״ה בכסליו יומי דחנוכה תמניא אינון',
      'Rashi:',
      'מאי חנוכה על איזה נס קבעוה והכתיב במאי מדליקין',
      'Tosafot:',
      'מאי חנוכה וכו׳ איתא במגילת תענית',
    ].join('\n');

    const rashi = resolveRoomDafSourceLookup({
      passageText,
      folioLabel: 'Shabbat 21b',
      category: 'rashi',
      query: 'מאי חנוכה',
    });
    expect(rashi.found).toBe(true);
    expect(rashi.folioLabel).toBe('Shabbat 21b');
    expect(rashi.text).toContain('על איזה נס קבעוה');

    const tosafot = resolveRoomDafSourceLookup({
      passageText,
      folioLabel: 'Shabbat 21b',
      category: 'tosafot',
    });
    expect(tosafot.found).toBe(true);
    expect(tosafot.text).toContain('במגילת תענית');

    const missing = resolveRoomDafSourceLookup({
      passageText: '',
      folioLabel: 'Shabbat 21b',
      category: 'gemara',
    });
    expect(missing.found).toBe(false);
    expect(missing.reason).toBe('no_active_page_text_loaded');
  });

  it('prefers live folioLabel over stale Berakhot 2a room default', () => {
    expect(
      resolveEffectiveFolioLabel({
        syncedFolioLabel: 'Berakhot 2a',
        explicitFolioLabel: 'Shabbat 21b',
        passageText: 'Active Source: Bava Metzia 2a\nSome text',
      })
    ).toBe('Shabbat 21b');

    expect(
      resolveEffectiveFolioLabel({
        syncedFolioLabel: 'Berakhot 2a',
        explicitFolioLabel: null,
        passageText: 'Active Source: Taanit 6a\nSome Gemara text',
      })
    ).toBe('Taanit 6a');

    expect(
      resolveEffectiveFolioLabel({
        syncedFolioLabel: 'Berakhot 2a',
        explicitFolioLabel: null,
        passageText: '',
      })
    ).toBe('Berakhot 2a');
  });

  it('builds always-deep group Rabbi prompt anchored to active page with no concise cap', () => {
    const prompt = buildGroupRabbiStartPrompt({
      roomTitle: 'Evening Iyun',
      folioLabel: 'Shabbat 21b',
      passageText: 'מאי חנוכה דתנו רבנן',
    });

    expect(prompt).toContain('Shabbat 21b');
    expect(prompt).not.toMatch(/\bconcise\b/i);
    expect(prompt).toContain('ALWAYS DEEP IYUN');
    expect(prompt).toContain('Shalshelet HaKabbalah');
    expect(prompt).toContain('do NOT default to Berakhot 2a');
    expect(prompt).toContain('מאי חנוכה דתנו רבנן');
    expect(prompt).toMatch(/never complain about internal tool delays/i);
  });

  it('classifies transient Rabbi errors as retryable and auth/quota errors as non-retryable', () => {
    expect(MAX_RABBI_AUTO_RETRIES).toBeGreaterThanOrEqual(2);
    expect(RABBI_AUTO_RETRY_DELAYS_MS.length).toBeGreaterThanOrEqual(2);

    expect(isRetryableRabbiError('rabbi_error', 'Live connection closed unexpectedly (1006)')).toBe(true);
    expect(isRetryableRabbiError(null, 'Internal error encountered')).toBe(true);
    expect(isRetryableRabbiError('timeout', 'Upstream socket timed out')).toBe(true);

    expect(isRetryableRabbiError('missing_gemini_api_key', 'Missing key')).toBe(false);
    expect(isRetryableRabbiError('missing_api_key', 'Add key in settings')).toBe(false);
    expect(isRetryableRabbiError('user_key_failed', 'Invalid API key')).toBe(false);
    expect(isRetryableRabbiError(null, '429 RESOURCE_EXHAUSTED quota exceeded')).toBe(false);
    expect(isRetryableRabbiError(null, '403 Permission denied')).toBe(false);
  });

  it('enforces Deep Iyun default in the base Rabbi system instruction', () => {
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toContain('ALWAYS DEEP IYUN DEFAULT');
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).not.toContain('Quick Clarification');
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toContain('never call a verification pause a "system error"');
  });
});
