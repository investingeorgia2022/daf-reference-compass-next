import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  DafSefariaSlideUpDrawer,
  filterSefariaCommentaryByAuthor,
  SEFARIA_SHEET_DEFAULT_RATIO,
  cycleSefariaSheetSnap,
  resolveSefariaSheetSnap,
  stepSefariaSheetSnap,
} from '../talmud/components/DafSefariaSlideUpDrawer';

vi.mock('../talmud/utils/sefariaGeorgianApi', () => ({
  fetchSefariaText: vi.fn(async (ref: string) => ({
    sectionRef: ref,
    heRef: 'ברכות ב׳ א',
    bookTitleKa: 'ბერახოთი',
    segments: [
      {
        ref: `${ref}:1`,
        heRef: 'ברכות ב׳ א:א',
        segmentNumber: 1,
        displayLabel: '1',
        hebrewText: 'מאימתי קורין את שמע בערבית',
        englishText: 'From when do we recite Shema in the evening',
      },
    ],
  })),
  fetchSefariaLinks: vi.fn(async () => [
    {
      id: 'Rashi-Berakhot-2a-1',
      ref: 'Rashi on Berakhot 2a:1',
      anchorRef: 'Berakhot 2a:1',
      sourceRef: 'Rashi on Berakhot 2a:1',
      category: 'Commentary',
      categoryKa: 'კომენტარი',
      commentatorEn: 'Rashi',
      commentatorHe: 'רש״י',
      commentatorKa: 'რაში',
      heRef: 'רש״י על ברכות ב׳ א׳',
      hebrewText: 'מאימתי קורין את שמע',
      englishText: 'From when does one recite the Shema?',
    },
    {
      id: 'Tosafot-Berakhot-2a-1',
      ref: 'Tosafot on Berakhot 2a:1',
      anchorRef: 'Berakhot 2a:1',
      sourceRef: 'Tosafot on Berakhot 2a:1',
      category: 'Commentary',
      categoryKa: 'კომენტარი',
      commentatorEn: 'Tosafot',
      commentatorHe: 'תוספות',
      commentatorKa: 'თოსაფოთი',
      heRef: 'תוספות על ברכות ב׳ א׳',
      hebrewText: '',
      englishText: '',
    },
  ]),
  translateSefariaSegmentKa: vi.fn(async () => 'როდიდან კითხულობენ შმას საღამოს'),
}));

vi.mock('../talmud/utils/sefariaGeorgianStorage', () => ({
  getCachedGeorgianTranslation: vi.fn(() => null),
}));

vi.mock('../talmud/utils/sefariaTtsEngine', () => ({
  sefariaTtsEngine: {
    getSnapshot: () => ({ status: 'idle', currentPassage: null }),
    subscribe: () => () => {},
    togglePlayPause: vi.fn(async () => {}),
    setGeorgianTranslationResolver: vi.fn(),
    startSession: vi.fn(async () => {}),
  },
}));

describe('Sefaria commentator source filtering', () => {
  const linkedSources = [
    { commentatorEn: 'Rashi' },
    { commentatorEn: 'Rashi on Berakhot' },
    { commentatorEn: 'Tosafot' },
    { commentatorEn: 'Tosafot Yeshanim' },
    { commentatorEn: 'Rashbam' },
  ];

  it('returns only Rashi-linked sources without matching similarly named commentators', () => {
    expect(filterSefariaCommentaryByAuthor(linkedSources, 'Rashi')).toEqual([
      linkedSources[0],
      linkedSources[1],
    ]);
  });

  it('returns only Tosafot-linked sources', () => {
    expect(filterSefariaCommentaryByAuthor(linkedSources, 'Tosafot')).toEqual([
      linkedSources[2],
      linkedSources[3],
    ]);
  });

  it('keeps all linked sources when no commentator filter is requested', () => {
    expect(filterSefariaCommentaryByAuthor(linkedSources)).toEqual(linkedSources);
  });
});

describe('Sefaria half-sheet snap helpers', () => {
  it('snaps to closest fixed point (30%, 50%, 96%) and closes below threshold', () => {
    expect(resolveSefariaSheetSnap(0.12, 0)).toBe('close');
    expect(resolveSefariaSheetSnap(0.28, 0)).toBe(0.3);
    expect(resolveSefariaSheetSnap(0.49, 0)).toBe(0.5);
    expect(resolveSefariaSheetSnap(0.76, 0)).toBe(0.96);
  });

  it('respects fast upward and downward flick velocity', () => {
    expect(resolveSefariaSheetSnap(0.5, -1.0)).toBe(0.96);
    expect(resolveSefariaSheetSnap(0.96, 1.0)).toBe(0.5);
    expect(resolveSefariaSheetSnap(0.32, 1.0)).toBe('close');
  });

  it('cycles and steps cleanly between snap levels', () => {
    expect(cycleSefariaSheetSnap(0.5)).toBe(0.96);
    expect(cycleSefariaSheetSnap(0.96)).toBe(0.3);
    expect(cycleSefariaSheetSnap(0.3)).toBe(0.5);
    expect(stepSefariaSheetSnap(0.5, 'up')).toBe(0.96);
    expect(stepSefariaSheetSnap(0.5, 'down')).toBe(0.3);
    expect(stepSefariaSheetSnap(0.3, 'down')).toBe(0.3);
    expect(stepSefariaSheetSnap(0.96, 'up')).toBe(0.96);
  });
});

describe('Sefaria commentary source text disclosure', () => {
  it('labels the Georgian reader rendering as an auxiliary translation, not Sefaria original text', async () => {
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a' }}
        isDark={true}
        onClose={vi.fn()}
        onOpenFullSefaria={vi.fn()}
      />
    );

    expect(
      await screen.findByText(/ავტომატური დამხმარე თარგმანი — არა Sefaria-ს ორიგინალი/)
    ).toBeInTheDocument();
  });

  beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-chavruta-active');
    document.documentElement.removeAttribute('data-chavruta-floating');
  });

  it('shows metadata-only links without pretending source text was retrieved', async () => {
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a' }}
        isDark={true}
        onClose={vi.fn()}
        onOpenFullSefaria={vi.fn()}
        onAnalyzeCommentary={vi.fn()}
      />
    );

    await screen.findByText('מאימתי קורין את שמע בערבית');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Sefaria-მ წყაროს ბმული დააბრუნა, მაგრამ ტექსტი ამ მოთხოვნაში არ მოაწოდა.'
    );
    const analyzeButtons = await screen.findAllByRole('button', { name: 'AI ანალიზი' });
    expect(analyzeButtons).toHaveLength(2);
    expect(analyzeButtons[0]).toBeEnabled();
    expect(analyzeButtons[1]).toBeDisabled();
  });

  it('compares the active Gemara segment with selected linked commentary and excludes metadata-only links', async () => {
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a' }}
        isDark={true}
        onClose={vi.fn()}
        onOpenFullSefaria={vi.fn()}
      />
    );

    const compareButtons = await screen.findAllByRole('button', { name: 'შედარება +' });
    expect(compareButtons).toHaveLength(2);
    expect(compareButtons[0]).toBeEnabled();
    expect(compareButtons[1]).toBeDisabled();
    fireEvent.click(compareButtons[0]);

    const comparison = await screen.findByTestId('sefaria-source-comparison');
    expect(comparison).toHaveTextContent('Berakhot 2a:1');
    expect(comparison).toHaveTextContent('מאימתי קורין את שמע בערבית');
    expect(comparison).toHaveTextContent('Rashi on Berakhot 2a:1');
    expect(comparison).toHaveTextContent('Sefaria-ს ორიგინალი · ებრაული');
    expect(comparison).toHaveTextContent('ქართული თარგმანი · ავტომატური დამხმარე ტექსტი');
    expect(comparison).toHaveTextContent('AI განმარტება · ცალკე ანალიზი');
    expect(comparison).toHaveTextContent('מאימתי קורין את שמע');
    expect(comparison).not.toHaveTextContent('Tosafot on Berakhot 2a:1');
  });

  it('translates a linked commentary into Georgian only after the learner requests it', async () => {
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a' }}
        isDark={true}
        onClose={vi.fn()}
        onOpenFullSefaria={vi.fn()}
      />
    );

    await screen.findByText('מאימתי קורין את שמע בערבית');
    const rashiCard = screen.getByText('რაში').closest('article');
    expect(rashiCard).not.toBeNull();
    expect(within(rashiCard!).queryByText('როდიდან კითხულობენ შმას საღამოს')).not.toBeInTheDocument();
    const translateButtons = await within(rashiCard!).findAllByRole('button', { name: 'ქართულად თარგმნა' });
    fireEvent.click(translateButtons[translateButtons.length - 1]);
    expect(await within(rashiCard!).findByText('როდიდან კითხულობენ შმას საღამოს')).toBeInTheDocument();
  });

  it('shows the requested Georgian commentary translation inside the source comparison, separate from source text', async () => {
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a' }}
        isDark={true}
        onClose={vi.fn()}
        onOpenFullSefaria={vi.fn()}
      />
    );

    fireEvent.click((await screen.findAllByRole('button', { name: 'შედარება +' }))[0]);
    const comparison = await screen.findByTestId('sefaria-source-comparison');
    fireEvent.click(await within(comparison).findByRole('button', { name: 'ამ კომენტარის ქართულად თარგმნა' }));
    expect(await within(comparison).findByText('როდიდან კითხულობენ შმას საღამოს')).toBeInTheDocument();
    expect(comparison).toHaveTextContent('ქართული თარგმანი');
    expect(comparison).toHaveTextContent('Sefaria · Rashi on Berakhot 2a:1');
  });

  it('keeps the linked English source collapsed until explicitly requested', async () => {
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a' }}
        isDark={true}
        onClose={vi.fn()}
        onOpenFullSefaria={vi.fn()}
      />
    );

    const toggle = await screen.findByRole('button', {
      name: 'Sefaria-ს ინგლისური ტექსტის ჩვენება',
    });
    expect(screen.queryByText('From when does one recite the Shema?')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(await screen.findByText('From when does one recite the Shema?')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('DafSefariaSlideUpDrawer Chavruta Live resizable half-sheet mode', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-chavruta-active');
    document.documentElement.removeAttribute('data-chavruta-floating');
  });

  it('opens at 50% height with non-blocking overlay and interactive drag handle when origin is chavruta-live', async () => {
    const onClose = vi.fn();
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a', origin: 'chavruta-live' }}
        isDark={true}
        isChavrutaOpen={false}
        onClose={onClose}
        onOpenFullSefaria={vi.fn()}
      />
    );

    const overlay = document.querySelector('[data-daf-sefaria-drawer-overlay="true"]');
    const drawer = document.querySelector('[data-daf-sefaria-drawer="true"]');
    const handle = screen.getByRole('slider', { name: 'სეფარიის ფანჯრის სიმაღლის შეცვლა' });

    expect(overlay).toHaveAttribute('data-sefaria-sheet-mode', 'true');
    expect(overlay?.className).toContain('pointer-events-none');
    expect(overlay?.className).not.toContain('bg-black/45');

    expect(drawer).toHaveAttribute('aria-modal', 'false');
    expect(drawer).toHaveAttribute('data-sefaria-layout-mode', 'resizable-half-sheet');
    expect(drawer).toHaveAttribute(
      'data-sefaria-sheet-height',
      String(Math.round(SEFARIA_SHEET_DEFAULT_RATIO * 100))
    );

    // Keyboard stepping adjusts height between snap levels
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(drawer).toHaveAttribute('data-sefaria-sheet-height', '96');

    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(drawer).toHaveAttribute('data-sefaria-sheet-height', '50');

    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(drawer).toHaveAttribute('data-sefaria-sheet-height', '30');

    // Escape closes the drawer
    fireEvent.keyDown(handle, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('also opens at 50% resizable half-sheet mode with drag handle when opened directly from the daf', () => {
    const onClose = vi.fn();
    render(
      <DafSefariaSlideUpDrawer
        request={{ ref: 'Berakhot 2a' }}
        isDark={false}
        isChavrutaOpen={false}
        onClose={onClose}
        onOpenFullSefaria={vi.fn()}
      />
    );

    const overlay = document.querySelector('[data-daf-sefaria-drawer-overlay="true"]');
    const drawer = document.querySelector('[data-daf-sefaria-drawer="true"]');
    const handle = document.querySelector('[data-sefaria-drag-handle="true"]');

    expect(overlay).toHaveAttribute('data-sefaria-sheet-mode', 'true');
    expect(overlay?.className).toContain('pointer-events-none');
    expect(overlay?.className).not.toContain('bg-black/45');
    expect(drawer).toHaveAttribute('aria-modal', 'false');
    expect(drawer).toHaveAttribute('data-sefaria-sheet-height', '50');
    expect(handle).not.toBeNull();

    // Stepping down from lowest snap (30%) closes the drawer revealing the full-screen daf
    fireEvent.keyDown(handle!, { key: 'ArrowDown' });
    expect(drawer).toHaveAttribute('data-sefaria-sheet-height', '30');
    fireEvent.keyDown(handle!, { key: 'ArrowDown' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
