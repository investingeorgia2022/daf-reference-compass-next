import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SettingsModal } from '@/talmud/components/SettingsModal';
import { loadAppSettings } from '@/talmud/utils/appPreferences';
import {
  TRANSLATION_ENGINE_STORAGE_KEY,
  getTranslationEngine,
  setTranslationEngine,
  translateToGeorgianLive,
  translateWithTorahTalmudSpecServer,
} from '@/talmud/utils/georgianTranslator';
import { translateSefariaSegmentKa } from '@/talmud/utils/sefariaGeorgianApi';
import type { AppSettings } from '@/talmud/types/talmud';

const baseSettings: AppSettings = {
  defaultShowAboveDaf: true,
  defaultShowBelowDaf: false,
  uiLang: 'ka',
  translationEngine: 'ai',
  defaultCurrency: 'GEL',
  dafFontSizeScale: 100,
  showNikudByDefault: true,
};

describe('Google Translate global toggle and routing', () => {
  beforeEach(() => {
    localStorage.clear();
    setTranslationEngine('ai');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('hydrates translationEngine in loadAppSettings with ai default and google persistence', () => {
    expect(loadAppSettings().translationEngine).toBe('ai');
    localStorage.setItem(TRANSLATION_ENGINE_STORAGE_KEY, 'google');
    expect(loadAppSettings().translationEngine).toBe('google');
  });

  it('renders Google Translate switch in SettingsModal and persists toggled state', () => {
    const onUpdateSettings = vi.fn();
    render(
      <SettingsModal
        isOpen={true}
        onClose={() => {}}
        settings={baseSettings}
        onUpdateSettings={onUpdateSettings}
        showAboveDaf={true}
        onToggleAboveDaf={() => {}}
        showBelowDaf={false}
        onToggleBelowDaf={() => {}}
        theme="royal-sapphire"
        onToggleTheme={() => {}}
        isDark={true}
      />
    );

    const toggle = screen.getByRole('switch', {
      name: 'Google Translate თარგმანის გადამრთველი',
    });
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(toggle);

    expect(getTranslationEngine()).toBe('google');
    expect(localStorage.getItem(TRANSLATION_ENGINE_STORAGE_KEY)).toBe('google');
    expect(onUpdateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ translationEngine: 'google' })
    );
  });

  it('routes translateToGeorgianLive and translateWithTorahTalmudSpecServer through Google Translate when enabled', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('translate.googleapis.com/translate_a/single')) {
        return new Response(
          JSON.stringify([[['გუგლის თარგმანი ტესტი', 'src', null, null, 1]]]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (body.provider === 'google') {
        return new Response(
          JSON.stringify({ translation: 'გუგლის თარგმანი ტესტი', provider: 'google' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ translation: 'ხელოვნური ინტელექტის თარგმანი' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const uniqueHebrew = 'אמר רבי יוחנן משום רבי שמעון בן יוחאי בדיקת מתג תרגום ייחודית';

    setTranslationEngine('ai');
    const aiOut = await translateToGeorgianLive(uniqueHebrew, 'iw');
    expect(aiOut).toContain('ხელოვნური ინტელექტის თარგმანი');

    setTranslationEngine('google');
    const gtOut = await translateToGeorgianLive(uniqueHebrew, 'iw');
    expect(gtOut).toContain('გუგლის თარგმანი ტესტი');

    const specOut = await translateWithTorahTalmudSpecServer('Testing unique Torah passage', {
      hebrewOriginal: 'בדיקה נוספת לתרגום גוגל במסכת ברכות',
      targetLang: 'ka',
    });
    expect(specOut).toContain('გუგლის თარგმანი ტესტი');

    const googleCalls = fetchSpy.mock.calls.filter(([input]) =>
      String(input).includes('translate.googleapis.com/translate_a/single')
    );
    expect(googleCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('isolates Sefaria Georgian translation cache when Google Translate is enabled', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('translate.googleapis.com/translate_a/single')) {
        return new Response(
          JSON.stringify([[['სეფარიას გუგლ თარგმანი', 'src', null, null, 1]]]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ translation: 'სეფარიას აი თარგმანი' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    setTranslationEngine('ai');
    const aiResult = await translateSefariaSegmentKa(
      'Berakhot 2a:999',
      'מתניתין בדיקת ספריא ייחודית לתרגום',
      ''
    );
    expect(aiResult).toContain('სეფარიას აი თარგმანი');

    setTranslationEngine('google');
    const gtResult = await translateSefariaSegmentKa(
      'Berakhot 2a:999',
      'מתניתין בדיקת ספריא ייחודית לתרגום',
      ''
    );
    expect(gtResult).toContain('სეფარიას გუგლ თარგმანი');
  });
});
