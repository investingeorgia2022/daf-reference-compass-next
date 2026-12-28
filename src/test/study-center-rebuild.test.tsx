import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  STUDY_CENTER_TOOL_IDS,
  STUDY_CENTER_TOOLS,
  SmartStudyPanels,
} from '../talmud/components/SmartStudyPanels';
import { StudyCenterMobileSheet } from '../talmud/components/StudyCenterMobileSheet';
import { TalmudBelowDafSections } from '../talmud/components/TalmudBelowDafSections';
import { ARAMAIC_KEY_TERMS, TALMUD_SAGES, normalizeHebrewWord } from '../talmud/data/lexicon';
import type { DafPageData, ScholarNote } from '../talmud/types/talmud';

const MOCK_DAF: DafPageData = {
  tractateId: 'berakhot',
  tractateNameHe: 'ברכות',
  dafId: '2a',
  dafNumberHe: 'ב',
  amudHe: 'א',
  mishnah: [
    {
      id: 'm1',
      source: 'mishnah',
      hebrewText: 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בְּעַרְבִית',
      translationKa: 'როდიდან კითხულობენ შმას საღამოს',
      explanationKa: 'მიშნა იწყება საღამოს შმას დროის განხილვით.',
    },
  ],
  gemara: [
    {
      id: 'g1',
      source: 'gemara',
      hebrewText: 'תָּנָא הֵיכָא קָאֵי דְּקָתָנֵי מֵאֵימָתַי',
      translationKa: 'რაზე დაყრდნობით კითხულობს თანა „როდიდან“',
      explanationKa: 'გემარა ხსნის მიშნის დასაწყისს.',
    },
  ],
  rashi: [],
  tosafot: [],
  chavruta: [],
  allCommentaries: [],
};

const MOCK_NOTES: ScholarNote[] = [
  {
    id: 'n1',
    tractateId: 'berakhot',
    dafId: '2a',
    word: 'מאימתי',
    noteText: 'საინტერესო შენიშვნა საღამოს შმაზე',
    createdAt: '2026-12-28',
  },
];

function createPointerLikeEvent(type: string, clientY: number) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientY, button: 0 });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  return ev;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Streamlined "სასწავლო" panel (4 unique personal study tools)', () => {
  it('ships 150+ unique Aramaic lexicon terms covering all 8 categories', () => {
    expect(ARAMAIC_KEY_TERMS.length).toBeGreaterThanOrEqual(150);

    const keys = ARAMAIC_KEY_TERMS.map((t) =>
      normalizeHebrewWord(t.termHe.replace(/\([^)]*\)/g, ''))
    );
    expect(new Set(keys).size).toBe(ARAMAIC_KEY_TERMS.length);

    const categories = new Set(ARAMAIC_KEY_TERMS.map((t) => t.category));
    expect(categories).toEqual(
      new Set([
        'question',
        'proof',
        'source',
        'structure',
        'resolution',
        'halacha',
        'abbreviation',
        'measure',
      ])
    );
  });

  it('ships 100+ unique Talmudic and Jewish sages spanning all 6 historical eras', () => {
    expect(TALMUD_SAGES.length).toBeGreaterThanOrEqual(100);

    const keys = TALMUD_SAGES.map((s) =>
      normalizeHebrewWord(s.nameHe.replace(/\([^)]*\)/g, ''))
    );
    expect(new Set(keys).size).toBe(TALMUD_SAGES.length);

    const eras = new Set(TALMUD_SAGES.map((s) => s.eraGroup));
    expect(eras).toEqual(
      new Set(['zugot', 'tannaim', 'amoraim', 'geonim', 'rishonim', 'acharonim'])
    );
  });

  it('exposes exactly 4 tools under "სასწავლო" with Crystal Glass shell and no duplicated Sefaria/Chavruta tools', () => {
    expect(STUDY_CENTER_TOOL_IDS).toEqual(['notes', 'lexicon', 'sages', 'flashcards-srs']);
    expect(Object.keys(STUDY_CENTER_TOOLS)).toHaveLength(4);

    const { container } = render(
      <SmartStudyPanels
        dafData={MOCK_DAF}
        tractateNameHe="ברכות"
        tractateNameKa="ბერახოთი"
        isDark={false}
        uiLang="ka"
        notes={MOCK_NOTES}
        onDeleteNote={vi.fn()}
        onHighlightSentence={vi.fn()}
        completedDapim={[]}
        onToggleDafComplete={vi.fn()}
      />
    );

    const root = container.querySelector('[data-study-center="true"]');
    expect(root).toHaveClass('crystal-window-shell');
    expect(root).toHaveAttribute('data-study-center-glass', 'true');
    expect(root).toHaveAttribute('data-crystal-dark', 'false');

    expect(screen.getByRole('heading', { name: 'სასწავლო' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'პირადი შენიშვნები (1)' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByText('საინტერესო შენიშვნა საღამოს შმაზე')).toBeInTheDocument();

    const text = container.textContent || '';
    expect(text).not.toMatch(/მთელ შასში ძიება|ჰალახის ხიდი|სუგიის რუკა|დაფის კომენტარი/);
    expect(text).not.toMatch(/Synoptic Sugyot|Spaced-Repetition|Workbox/i);
    expect(container.querySelectorAll('[data-study-category]').length).toBe(0);
    expect(container.querySelectorAll('[data-study-tool]').length).toBe(4);
    expect(container.querySelectorAll('.icon-orb').length).toBeGreaterThanOrEqual(5);
    expect(container.querySelectorAll('[role="tab"] .icon-orb[data-active="true"]').length).toBe(1);
    expect(container.querySelectorAll('.crystal-orb').length).toBeGreaterThanOrEqual(2);
  });

  it('switches cleanly across lexicon (with category filtering), sages, flashcards, and notes tabs', async () => {
    render(
      <SmartStudyPanels
        dafData={MOCK_DAF}
        tractateNameHe="ברכות"
        tractateNameKa="ბერახოთი"
        isDark={false}
        uiLang="ka"
        notes={MOCK_NOTES}
        onDeleteNote={vi.fn()}
        onHighlightSentence={vi.fn()}
        completedDapim={[]}
        onToggleDafComplete={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('tab', { name: 'არამეული ლექსიკონი' }));
    expect(
      await screen.findByPlaceholderText('მოძებნეთ არამეული ან ქართული ტერმინი...')
    ).toBeInTheDocument();

    const allCountText = screen.getByText(/\d+ ტერმინი/).textContent || '';
    const allCount = Number(allCountText.match(/\d+/)?.[0] || 0);
    expect(allCount).toBeGreaterThanOrEqual(150);

    fireEvent.click(screen.getByRole('button', { name: 'აბრევიატურა' }));
    const abbrCountText = screen.getByText(/\d+ ტერმინი/).textContent || '';
    const abbrCount = Number(abbrCountText.match(/\d+/)?.[0] || 0);
    expect(abbrCount).toBeGreaterThan(10);
    expect(abbrCount).toBeLessThan(allCount);

    fireEvent.click(screen.getByRole('tab', { name: 'ბრძენნი' }));
    const sageInput = await screen.findByPlaceholderText(
      'მოძებნეთ ბრძენი სახელით, აკადემიით ან ეპოქით...'
    );
    expect(sageInput).toBeInTheDocument();

    const allSagesCount = Number(
      (screen.getByText(/\d+ ბრძენი/).textContent || '').match(/\d+/)?.[0] || 0
    );
    expect(allSagesCount).toBeGreaterThanOrEqual(100);

    fireEvent.click(screen.getByRole('button', { name: 'ზუგოთი' }));
    const zugotCount = Number(
      (screen.getByText(/\d+ ბრძენი/).textContent || '').match(/\d+/)?.[0] || 0
    );
    expect(zugotCount).toBeGreaterThanOrEqual(8);
    expect(zugotCount).toBeLessThan(allSagesCount);

    fireEvent.change(sageInput, { target: { value: 'ჰილელ' } });
    expect(screen.getByText('ჰილელ ჰაზაკენი (ჰილელ უხუცესი)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'ფლეშ-ბარათები' }));
    expect(screen.getByRole('tab', { name: 'ფლეშ-ბარათები' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    fireEvent.click(screen.getByRole('tab', { name: 'პირადი შენიშვნები (1)' }));
    expect(await screen.findByText('საინტერესო შენიშვნა საღამოს შმაზე')).toBeInTheDocument();
  });

  it('supports live Sefaria/Jastrow dictionary search with real error handling and retry', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            query: 'שמע',
            entries: [
              {
                headword: 'שְׁמַע',
                parentLexicon: 'Jastrow Dictionary',
                languageCode: 'arc',
                definitions: ['to hear, accept, understand'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    render(
      <SmartStudyPanels
        dafData={MOCK_DAF}
        tractateNameHe="ברכות"
        tractateNameKa="ბერახოთი"
        isDark
        uiLang="ka"
        notes={MOCK_NOTES}
        onDeleteNote={vi.fn()}
        onHighlightSentence={vi.fn()}
        completedDapim={[]}
        onToggleDafComplete={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('tab', { name: 'არამეული ლექსიკონი' }));
    const input = await screen.findByPlaceholderText('მოძებნეთ არამეული ან ქართული ტერმინი...');
    fireEvent.change(input, { target: { value: 'שמע' } });
    fireEvent.click(screen.getByRole('button', { name: 'სეფარია / Jastrow-ში ძიება' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('სეფარიას ლექსიკონთან დაკავშირება ვერ მოხერხდა.');

    fireEvent.click(screen.getByRole('button', { name: 'ხელახლა ცდა' }));
    expect(await screen.findByText('to hear, accept, understand')).toBeInTheDocument();
    expect(screen.getByText('Jastrow Dictionary')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('opens StudyCenterMobileSheet with Crystal Glass, opens fullscreen reader modal, and closes modal first on Escape', async () => {
    const onClose = vi.fn();
    render(
      <StudyCenterMobileSheet
        isOpen
        onClose={onClose}
        dafData={MOCK_DAF}
        tractateNameHe="ברכות"
        tractateNameKa="ბერახოთი"
        isDark
        uiLang="ka"
        notes={MOCK_NOTES}
        onDeleteNote={vi.fn()}
        onHighlightSentence={vi.fn()}
        completedDapim={[]}
        onToggleDafComplete={vi.fn()}
      />
    );

    const sheet = await screen.findByRole('dialog', { name: 'სასწავლო' });
    expect(sheet).toHaveAttribute('data-study-center-sheet-height', '50');
    expect(sheet).toHaveClass('crystal-window-shell');
    expect(sheet).toHaveAttribute('data-crystal-dark', 'true');

    // Open fullscreen modal for the personal note and verify it portals with Crystal Glass
    const expandBtn = screen.getByRole('button', { name: 'მთელ ეკრანზე გახსნა' });
    fireEvent.click(expandBtn);
    const fullscreenModal = await screen.findByRole('dialog', {
      name: /პირადი კომენტარი/,
    });
    expect(fullscreenModal).toHaveClass('crystal-window-shell');
    expect(fullscreenModal).toHaveAttribute('data-crystal-dark', 'true');
    expect(fullscreenModal.closest('[data-study-center-mobile-sheet="true"]')).toBeNull();

    // First Escape closes only the fullscreen reader modal
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /პირადი კომენტარი/ })).toBeNull();
    });
    expect(onClose).not.toHaveBeenCalled();

    // Drag sheet handle upward
    const handle = screen.getByRole('slider', { name: 'სასწავლო პანელის სიმაღლის შეცვლა' });
    fireEvent(handle, createPointerLikeEvent('pointerdown', 400));
    fireEvent(handle, createPointerLikeEvent('pointermove', 200));
    fireEvent(handle, createPointerLikeEvent('pointerup', 200));

    await waitFor(() => {
      const nextHeight = Number(sheet.getAttribute('data-study-center-sheet-height'));
      expect(nextHeight).toBeGreaterThan(50);
    });

    // Second Escape closes the sheet itself
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps personal comments and poskim grid below the daf while removing sefaria-all and chavruta sections', () => {
    const { container } = render(
      <TalmudBelowDafSections
        dafData={MOCK_DAF}
        tractateNameHe="ברכות"
        tractateNameKa="ბერახოთი"
        isDark
        notes={MOCK_NOTES}
        onDeleteNote={vi.fn()}
        onOpenAddNoteModal={vi.fn()}
        onOpenSectionFullscreen={vi.fn()}
        makeInteractiveSentence={(id, source, hebrewText, translationKa, explanationKa) => ({
          id,
          source,
          hebrewText,
          translationKa,
          explanationKa,
        })}
        renderInlineInteractiveWords={(s) => <span>{s.hebrewText}</span>}
        extractTosafotCitations={() => []}
        onTriggerTosafotDeepLink={vi.fn()}
        onShowTosafotCitationTooltip={vi.fn()}
        onHideTosafotCitationTooltip={vi.fn()}
        deepLinkedSentenceId={null}
        onSetDeepLinkedSentenceId={vi.fn()}
        liveCrossHighlightEnabled={false}
        crossLinkedIds={new Set()}
        onHoverSentence={vi.fn()}
      />
    );

    expect(container.querySelector('#daf-section-personal-comments')).toBeTruthy();
    expect(container.querySelector('#daf-section-poskim-grid')).toBeTruthy();
    expect(container.querySelector('#daf-section-sefaria-all')).toBeNull();
    expect(container.querySelector('#daf-section-chavruta')).toBeNull();
  });
});
