import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SefariaInAppLink } from '../components/SefariaInAppLink';
import { InlineHebrewTranslator } from '../components/InlineHebrewTranslator';
import { TorahKnowledgeNav } from '../features/torahAi/TorahKnowledgeNav';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import { localizeRefDisplay } from '../talmud/utils/sefariaGeorgianCatalog';
import { DAF_SEFARIA_DRAWER_EVENT } from '../talmud/components/DafSefariaSlideUpDrawer';

const mockTranslate = vi.fn(async (text: string, targetLang: string) => {
  if (text.includes('FAIL_NOW')) throw new Error('boom');
  if (targetLang === 'ka') return 'ქართული თარგმანი საცდელი';
  if (targetLang === 'en') return 'English test translation';
  if (targetLang === 'he') return 'ביאור עברי מודרני';
  return `[${targetLang}] ${text}`;
});

vi.mock('../talmud/utils/georgianTranslator', () => ({
  translateTextToLangLive: (...args: unknown[]) =>
    mockTranslate(args[0] as string, args[1] as string),
}));

const mockFetchTorahSources = vi.fn(async () => ({
  sources: [
    {
      sourceId: 'S1',
      canonicalRef: 'Mishnah Berurah 235:1',
      heRef: 'משנה ברורה רל״ה א׳',
      heText: 'בלילה משעת צאת הכוכבים',
      enText: 'At night from the emergence of the stars',
      corpus: 'halacha' as const,
      retrievalOrigin: 'sefaria' as const,
      sourceUrl: 'https://www.sefaria.org/Mishnah_Berurah.235.1',
    },
  ],
  pgvectorCount: 0,
  sefariaCount: 1,
}));

vi.mock('../features/torahAi/torahAiClient', () => ({
  fetchTorahSources: (...args: unknown[]) => mockFetchTorahSources(...(args as [])),
}));

afterEach(() => {
  cleanup();
  mockTranslate.mockClear();
  mockFetchTorahSources.mockClear();
});

describe('In-app Sefaria link, inline Hebrew translator, and KA/HE localization', () => {
  it('opens Sefaria inside the app drawer while preserving compact external HTTPS link icon', () => {
    const received: Array<{ ref: string; titleKa?: string }> = [];
    const listener = (e: Event) => {
      received.push((e as CustomEvent<{ ref: string; titleKa?: string }>).detail);
    };
    window.addEventListener(DAF_SEFARIA_DRAWER_EVENT, listener);

    render(
      <SefariaInAppLink
        sefariaRef="Mishnah Berurah 235:1"
        sourceUrl="https://www.sefaria.org/Mishnah_Berurah.235.1"
        label="სეფარიაში გახსნა"
        titleKa="მიშნა ბრურა · 235:1"
        externalAriaLabel="გარე საიტზე გახსნა (sefaria.org)"
        dataTestId="test-inapp-btn"
        externalDataTestId="test-ext-link"
      />,
    );

    fireEvent.click(screen.getByTestId('test-inapp-btn'));
    expect(received).toHaveLength(1);
    expect(received[0]?.ref).toBe('Mishnah Berurah 235:1');
    expect(received[0]?.titleKa).toBe('მიშნა ბრურა · 235:1');

    const extLink = screen.getByTestId('test-ext-link') as HTMLAnchorElement;
    expect(extLink.tagName).toBe('A');
    expect(extLink.getAttribute('href')).toBe('https://www.sefaria.org/Mishnah_Berurah.235.1');
    expect(extLink.getAttribute('target')).toBe('_blank');
    expect(extLink.getAttribute('rel')).toContain('noopener');

    window.removeEventListener(DAF_SEFARIA_DRAWER_EVENT, listener);
  });

  it('translates Hebrew text inline into selected languages and handles hide/show + error retry', async () => {
    render(
      <InlineHebrewTranslator
        text="מאימתי קורין את שמע בערבית"
        uiLang="ka"
        testIdPrefix="he-tx"
      />,
    );

    fireEvent.click(screen.getByTestId('he-tx-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('he-tx-result')).toHaveTextContent('ქართული თარგმანი საცდელი');
    });

    // Switch target language to English
    fireEvent.change(screen.getByTestId('he-tx-lang-select'), { target: { value: 'en' } });
    await waitFor(() => {
      expect(screen.getByTestId('he-tx-result')).toHaveTextContent('English test translation');
    });

    // Switch target language to Hebrew -> RTL
    fireEvent.change(screen.getByTestId('he-tx-lang-select'), { target: { value: 'he' } });
    await waitFor(() => {
      const box = screen.getByTestId('he-tx-result');
      expect(box).toHaveAttribute('dir', 'rtl');
      expect(box).toHaveTextContent('ביאור עברי מודרני');
    });

    // Toggle hide
    fireEvent.click(screen.getByTestId('he-tx-btn'));
    expect(screen.queryByTestId('he-tx-result')).toBeNull();

    // Error state test
    cleanup();
    render(
      <InlineHebrewTranslator text="FAIL_NOW טקסט" uiLang="ka" testIdPrefix="he-err" />,
    );
    fireEvent.click(screen.getByTestId('he-err-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('he-err-error')).toBeInTheDocument();
    });
  });

  it('renders Georgian localized references, inline translation, and in-app Sefaria triggers in TorahKnowledgeNav', async () => {
    const received: string[] = [];
    const listener = (e: Event) => {
      received.push((e as CustomEvent<{ ref: string }>).detail.ref);
    };
    window.addEventListener(DAF_SEFARIA_DRAWER_EVENT, listener);

    const strings = getTorahAiStrings('ka');
    render(
      <TorahKnowledgeNav
        lang="ka"
        strings={strings}
        onLaunchStudy={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const nav = screen.getByTestId('torah-knowledge-nav');
    expect(nav.textContent).not.toContain('Shulchan Arukh, Orach Chayim 235:1');

    // Click halacha node to load preview source
    const firstCard = screen.getByTestId('knowledge-cat-halacha');
    fireEvent.click(firstCard);
    const matchingNodes = await screen.findAllByText(/შულხან ყარუხი — ორახ ხაიმი/);
    fireEvent.click(matchingNodes[0]!);

    await waitFor(() => {
      expect(screen.getByTestId('knowledge-source-inapp-sefaria-S1')).toBeInTheDocument();
    });
    expect(nav.textContent).toContain('მიშნა ბრურა · 235:1');
    expect(nav.textContent).not.toContain('Mishnah Berurah 235:1');
    expect(screen.getByTestId('knowledge-he-translate-S1-btn')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('knowledge-source-inapp-sefaria-S1'));
    expect(received).toContain('Mishnah Berurah 235:1');

    window.removeEventListener(DAF_SEFARIA_DRAWER_EVENT, listener);
  });

  it('localizes halakhic and commentary references cleanly without leaking English in KA/HE modes', () => {
    expect(localizeRefDisplay('Shulchan Arukh, Orach Chayim 235:1', 'ka')).toBe(
      'შულხან ყარუხი — ორახ ხაიმი · 235:1',
    );
    expect(localizeRefDisplay('Mishnah Berurah 235', 'ka')).toBe('მიშნა ბრურა · 235');
    expect(
      localizeRefDisplay('Eliyah Rabbah on Shulchan Arukh, Orach Chayim 263:3', 'ka'),
    ).not.toMatch(/[A-Za-z]/);
    expect(localizeRefDisplay('Berakhot 2a', 'ka', null, { isTalmud: true })).toBe(
      'ბერახოთი · დაფი 2ა',
    );
    expect(localizeRefDisplay('Mishnah Berurah 235:1', 'he', 'משנה ברורה רל״ה א׳')).toBe(
      'משנה ברורה רל״ה א׳',
    );

    const ka = getTorahAiStrings('ka');
    expect(ka.brandSubtitle).toBe('სწავლა · კითხვა · აღმოჩენა');
    expect(ka.navAiRabbi).toBe('AI რაბი');
    expect(ka.openSefaria).toBe('სეფარიაში გახსნა');

    const he = getTorahAiStrings('he');
    expect(he.navAiRabbi).toBe('רב AI');
    expect(he.openSefaria).toBe('פתח בספריא');
  });
});
