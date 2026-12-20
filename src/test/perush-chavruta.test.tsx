// @ts-nocheck
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractChavrutaAnchorSnippetHe,
  fetchLiveChavrutaForDaf,
  findMatchingChavrutaPassageId,
  hasBuiltinChavrutaDataset,
  loadChavrutaForDaf,
  parseChavrutaParagraphTokens,
} from '../talmud/data/chavrutaCommentary';
import * as georgianTranslator from '../talmud/utils/georgianTranslator';
import { sefariaTtsEngine } from '../talmud/utils/sefariaTtsEngine';
import { PerushChavrutaPanel } from '../talmud/components/PerushChavrutaPanel';
import { SmartStudyPanels } from '../talmud/components/SmartStudyPanels';
import { TalmudBelowDafSections } from '../talmud/components/TalmudBelowDafSections';
import { ClassicTalmudDaf } from '../talmud/components/ClassicTalmudDaf';
import { computeWelcomeStageGeometry } from '../talmud/components/GalacticGlobeAndAiGreeter';
import { SefariaAudioPlayer } from '../talmud/components/SefariaAudioPlayer';
import { buildAmudIndex, parseToratEmetSliceToPassages } from '../server/chavrutaBookParser';
import type { DafPageData } from '../talmud/types/talmud';

vi.mock('../talmud/components/VilnaPdfInteractiveViewer', () => ({
  VilnaPdfInteractiveViewer: () => (
    <div data-testid="mock-vilna-viewer">Mock Vilna PDF Viewer</div>
  ),
}));

vi.mock('../talmud/components/DafAudioSyncPanel', () => ({
  DafAudioSyncPanel: () => null,
}));

const MOCK_TAANIT_6A_DAF: DafPageData = {
  tractateId: 'Taanit',
  tractateNameHe: 'תענית',
  tractateNameKa: 'თაანითი',
  dafId: '6a',
  dafNumberHe: 'ו',
  amudHe: 'ע״א',
  mishnah: [],
  gemara: [
    {
      id: 'g-taanit-6a-1',
      source: 'gemara',
      hebrewText:
        'ת״ר יורה שמורה את הבריות להטיח גגותיהן ולהכניס את פירותיהן ד״א שמרוה את הארץ נחת גדודה.',
      translationKa: 'ასწავლეს რაბინებმა: იორე...',
      explanationKa: 'პირველი წვიმის სახელის ახსნა',
    },
  ],
  rashi: [
    {
      id: 'r-taanit-6a-1',
      source: 'rashi',
      dibburHamatchil: 'נחת הוא לגדודיה.',
      hebrewText: 'בני אדם היינו פשט המקרא.',
      translationKa: 'რაში: ხნულებს ამშვიდებს.',
      explanationKa: 'ფსალმუნის მუხლის განმარტება',
    },
  ],
  tosafot: [],
  masoretHaShas: [],
  einMishpat: [],
  allCommentaries: [],
};

describe('Perush Chavruta (פירוש חברותא) Integration & UI', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('loads built-in Perush Chavruta JSON for Taanit 6a and parses 1-4 digit inline footnote tokens', () => {
    expect(hasBuiltinChavrutaDataset('Taanit', '6a')).toBe(true);
    expect(hasBuiltinChavrutaDataset('taanit', '6A')).toBe(true);
    expect(hasBuiltinChavrutaDataset('Bava_Kamma', '99b')).toBe(false);

    const loaded = loadChavrutaForDaf('Taanit', '6a', MOCK_TAANIT_6A_DAF.gemara);
    expect(loaded.hasDataset).toBe(true);
    expect(loaded.isFallback).toBe(false);
    expect(loaded.items.length).toBeGreaterThanOrEqual(5);
    expect(loaded.items[0]?.hebrewText).toContain('תלמיה רווה נחת גדודה');
    expect(loaded.items[0]?.chavrutaFootnotes?.length).toBeGreaterThanOrEqual(2);

    const tokens = parseChavrutaParagraphTokens('יורה בתחילת החורף [1] ונחת [258].');
    expect(tokens).toEqual([
      { type: 'text', value: 'יורה בתחילת החורף ' },
      { type: 'footnote', value: '1' },
      { type: 'text', value: ' ונחת ' },
      { type: 'footnote', value: '258' },
      { type: 'text', value: '.' },
    ]);
  });

  it('parses Torat Emet Perush Chavruta HTML preserving bold Hebrew prefixes and multi-digit footnotes', () => {
    const sampleHtml = `
      <a href="#HtmpReportNum0001_L2">ב.</a>
      <a name="HtmpReportNum0001_L2"></a>
      <span style='color:RGB(47,109,187);'><u>דף ב - א</u></span>
      <P><span style='color:#000000; font-size:17px'><b style='font-size:20px'>מאימתי קורין את שמע בערבית</b><br><b>ש</b>זמן השכיבה מתחיל בצאת הכוכבים <nobr><b style='background-color:RGB(216,216,216);'>&nbsp;12&nbsp;</b></nobr> כדאיתא בספרי [רש״י].</span>
      <BR><P>
      <span style='color:RGB(51,119,204);'><nobr><b>12.</b></nobr> כפי שפירש <b>ב</b>שפת אמת.</span>
    `;
    const index = buildAmudIndex(sampleHtml);
    const sliceInfo = index.get('2a');
    expect(sliceInfo).toBeTruthy();
    const passages = parseToratEmetSliceToPassages(
      'Berakhot',
      '2a',
      sampleHtml.slice(sliceInfo!.start, sliceInfo!.end),
    );
    expect(passages.length).toBe(1);
    expect(passages[0]?.dibburHamatchil).toContain('מאימתי קורין את שמע בערבית');
    expect(passages[0]?.paragraphsHe[0]).toContain('שזמן השכיבה');
    expect(passages[0]?.paragraphsHe[0]).toContain('[12]');
    expect(passages[0]?.paragraphsHe[0]).not.toContain('name="HtmpReportNum');
    expect(passages[0]?.footnotes[0]?.marker).toBe('12');
    expect(passages[0]?.footnotes[0]?.textHe).toContain('בשפת אמת');
  });

  it('expands footnotes and highlights targeted note, and preserves collapsed state without jumping on collapse', () => {
    const loaded = loadChavrutaForDaf('Taanit', '6a', MOCK_TAANIT_6A_DAF.gemara);
    const onHighlight = vi.fn();
    const { container, rerender } = render(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        gemaraSentences={MOCK_TAANIT_6A_DAF.gemara}
        chavrutaItems={loaded.items}
        hasAuthenticDataset={loaded.hasDataset}
        headerNoteHe={loaded.headerNoteHe}
        variant="cards"
        isDark={false}
        onHighlightSentence={onHighlight}
      />
    );

    const trigger = container.querySelector(
      '[data-chavruta-footnote-trigger="chav-taanit-6a-1:2"]'
    ) as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    expect(
      container.querySelector('[data-chavruta-footnote-item="chav-taanit-6a-1:2"]')
    ).toBeNull();

    fireEvent.click(trigger);

    const fnItem = container.querySelector(
      '[data-chavruta-footnote-item="chav-taanit-6a-1:2"]'
    ) as HTMLElement;
    expect(fnItem).toBeTruthy();
    expect(fnItem.getAttribute('data-highlighted')).toBe('true');
    expect(fnItem.textContent).toContain('נחת הוא לגדודיה');

    // Collapsing passage 1 should NOT invoke onHighlightSentence and should survive background rerender
    const firstPassageBtn = container.querySelector(
      '[data-chavruta-passage-id="chav-taanit-6a-1"] button[aria-expanded]'
    ) as HTMLButtonElement;
    expect(firstPassageBtn.getAttribute('aria-expanded')).toBe('true');
    onHighlight.mockClear();
    fireEvent.click(firstPassageBtn);
    expect(firstPassageBtn.getAttribute('aria-expanded')).toBe('false');
    expect(onHighlight).not.toHaveBeenCalled();

    rerender(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        gemaraSentences={MOCK_TAANIT_6A_DAF.gemara}
        chavrutaItems={[...loaded.items]}
        hasAuthenticDataset={loaded.hasDataset}
        headerNoteHe={loaded.headerNoteHe}
        variant="cards"
        isDark={false}
        onHighlightSentence={onHighlight}
      />
    );
    expect(firstPassageBtn.getAttribute('aria-expanded')).toBe('false');
  });

  it('provides a calm fallback notice when Perush Chavruta is not yet bundled for a daf', () => {
    const fallback = loadChavrutaForDaf('Bava_Kamma', '99b', []);
    expect(fallback.hasDataset).toBe(false);
    expect(fallback.isFallback).toBe(true);

    const { container } = render(
      <PerushChavrutaPanel
        tractateId="Bava_Kamma"
        dafId="99b"
        tractateNameHe="בבא קמא"
        tractateNameKa="ბავა კამა"
        gemaraSentences={[]}
        chavrutaItems={fallback.items}
        hasAuthenticDataset={fallback.hasDataset}
        headerNoteHe={fallback.headerNoteHe}
        isDark={false}
      />
    );

    expect(container.querySelector('[data-chavruta-fallback-notice="true"]')).toBeTruthy();
  });

  it('renders Perush Chavruta inside SmartStudyPanels Chavruta tab above AI Chavruta Q&A', () => {
    render(
      <SmartStudyPanels
        dafData={MOCK_TAANIT_6A_DAF}
        tractateNameKa="თაანითი"
        isDark={false}
        notes={[]}
        completedDapim={[]}
        onDeleteNote={() => {}}
        onHighlightSentence={() => {}}
        initialTab="chavruta"
      />
    );

    expect(
      document.querySelector('[data-perush-chavruta-panel="true"]')
    ).toBeTruthy();
    expect(screen.getByPlaceholderText('ჰკითხეთ ხავრუთას ამ სუგიაზე...')).toBeInTheDocument();
  });

  it('renders #daf-section-chavruta side-by-side layout inside TalmudBelowDafSections', () => {
    const { container } = render(
      <TalmudBelowDafSections
        dafData={MOCK_TAANIT_6A_DAF}
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        isDark={false}
        notes={[]}
        onDeleteNote={() => {}}
        onOpenAddNoteModal={() => {}}
        onOpenSectionFullscreen={() => {}}
        makeInteractiveSentence={(id, source, hebrewText, translationKa, explanationKa) => ({
          id,
          source,
          hebrewText,
          translationKa,
          explanationKa,
        })}
        renderInlineInteractiveWords={(s) => <span>{s.hebrewText}</span>}
        extractTosafotCitations={() => []}
        onTriggerTosafotDeepLink={() => {}}
        onShowTosafotCitationTooltip={() => {}}
        onHideTosafotCitationTooltip={() => {}}
        deepLinkedSentenceId={null}
        onSetDeepLinkedSentenceId={() => {}}
        liveCrossHighlightEnabled={true}
        crossLinkedIds={new Set()}
        onHoverSentence={() => {}}
      />
    );

    const section = container.querySelector('#daf-section-chavruta');
    expect(section).toBeTruthy();
    expect(section?.textContent).toContain('תלמיה רווה נחת גדודה');
  });

  it('removes top-of-daf Chavruta/Side-by-Side pills and supports Drawer -> Split View -> Minimize/Restore via dock event', () => {
    expect(typeof fetchLiveChavrutaForDaf).toBe('function');

    render(
      <ClassicTalmudDaf
        dafData={MOCK_TAANIT_6A_DAF}
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        theme="parchment-day"
        isDark={false}
        notes={[]}
        onDeleteNote={() => {}}
        onSelectWordOrSentence={() => {}}
        highlightedSentenceId={null}
        selectedTarget={null}
        showAboveDaf={false}
        showBelowDaf={false}
      />
    );

    // Circled top-of-daf buttons were removed in favor of the bottom dock
    expect(screen.queryByTestId('vilna-chavruta-drawer-toggle')).toBeNull();
    expect(document.querySelector('[data-perush-chavruta-drawer="true"]')).toBeNull();
    expect(document.querySelector('[data-perush-chavruta-split-pane="true"]')).toBeNull();

    // Opening via bottom dock event opens directly in side-by-side Split View (גვერდიგვერდ) by default
    fireEvent(window, new CustomEvent('talmud-toggle-chavruta-drawer'));
    const splitPane = document.querySelector('[data-perush-chavruta-split-pane="true"]');
    expect(splitPane).toBeTruthy();
    expect(splitPane?.textContent).toContain('תלמיה רווה נחת גדודה');
    expect(document.querySelector('[data-perush-chavruta-drawer="true"]')).toBeNull();
    expect(screen.getByTestId('mock-vilna-viewer')).toBeInTheDocument();

    // Toggle to floating Drawer mode and back to Split View
    const drawerToggleBtn = screen.getByTestId('chavruta-split-view-toggle');
    fireEvent.click(drawerToggleBtn);
    expect(document.querySelector('[data-perush-chavruta-split-pane="true"]')).toBeNull();
    const drawer = document.querySelector('[data-perush-chavruta-drawer="true"]');
    expect(drawer).toBeTruthy();
    expect(drawer?.textContent).toContain('תלמיה רווה נחת גדודה');

    fireEvent.click(screen.getByTestId('chavruta-split-view-toggle'));
    expect(document.querySelector('[data-perush-chavruta-drawer="true"]')).toBeNull();
    expect(document.querySelector('[data-perush-chavruta-split-pane="true"]')).toBeTruthy();

    // Minimize collapses into floating pill bar without closing; Restore brings Split View back
    fireEvent.click(screen.getByTestId('chavruta-minimize-toggle'));
    expect(document.querySelector('[data-perush-chavruta-split-pane="true"]')).toBeNull();
    expect(document.querySelector('[data-perush-chavruta-minimized="true"]')).toBeTruthy();

    fireEvent.click(screen.getByTestId('chavruta-restore-btn'));
    expect(document.querySelector('[data-perush-chavruta-minimized="true"]')).toBeNull();
    expect(document.querySelector('[data-perush-chavruta-split-pane="true"]')).toBeTruthy();

    // Close button cleanly closes window
    fireEvent.click(screen.getByTestId('chavruta-close-btn'));
    expect(document.querySelector('[data-perush-chavruta-split-pane="true"]')).toBeNull();
  });

  it('supports Daf<->Chavruta anchor matching, auto-translates empty Georgian passages, and triggers Sefaria TTS audio reading', async () => {
    const sampleItems = [
      {
        id: 'chav-taanit-6a-1',
        source: 'chavruta',
        dibburHamatchil: 'תנו רבנן יורה שמורה את הבריות',
        hebrewText: 'תנו רבנן יורה שמורה את הבריות להטיח גגותיהן [1].',
        translationKa: '',
        explanationKa: '',
      },
      {
        id: 'chav-taanit-6a-2',
        source: 'chavruta',
        dibburHamatchil: 'דבר אחר שמרוה את הארץ',
        hebrewText: 'דבר אחר שמרוה את הארץ נחת גדודה בתלמיה.',
        translationKa: '',
        explanationKa: '',
      },
    ];

    const matchedId = findMatchingChavrutaPassageId(
      sampleItems,
      'שמרוה את הארץ נחת גדודה',
    );
    expect(matchedId).toBe('chav-taanit-6a-2');
    expect(extractChavrutaAnchorSnippetHe(sampleItems[1])).toContain('שמרוה את הארץ');

    const translateSpy = vi
      .spyOn(georgianTranslator, 'translateWithTorahTalmudSpecServer')
      .mockResolvedValue('მეორე განმარტება: რწყავს მიწას');
    const startSessionSpy = vi
      .spyOn(sefariaTtsEngine, 'startSession')
      .mockResolvedValue(undefined as never);

    const onHighlight = vi.fn();
    const { container } = render(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        gemaraSentences={MOCK_TAANIT_6A_DAF.gemara}
        chavrutaItems={sampleItems}
        hasAuthenticDataset={true}
        variant="cards"
        isDark={false}
        activePassageId="chav-taanit-6a-2"
        anchorSyncSeq={1}
        onHighlightSentence={onHighlight}
      />,
    );

    // Daf -> Chavruta anchor sync automatically expands matching passage without bouncing onHighlight back
    const card2 = container.querySelector('[data-chavruta-passage-id="chav-taanit-6a-2"]');
    const card2Toggle = card2?.querySelector('button[aria-expanded]') as HTMLButtonElement;
    expect(card2?.getAttribute('data-active')).toBe('true');
    expect(card2Toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(onHighlight).not.toHaveBeenCalled();

    // Auto-translated Georgian box appears inside expanded passage 2
    await screen.findByText('მეორე განმარტება: რწყავს მიწას');
    expect(translateSpy).toHaveBeenCalled();
    expect(card2?.querySelector('[data-chavruta-georgian-box="chav-taanit-6a-2"]')).toBeTruthy();

    // Chavruta -> Daf crosshair sync calls onHighlightSentence for clicked passage
    fireEvent.click(screen.getByTestId('chavruta-sync-daf-chav-taanit-6a-1'));
    expect(onHighlight).toHaveBeenCalledWith('chav-taanit-6a-1');

    // Separate Hebrew & Georgian audio reading uses sefariaTtsEngine from whichever passage the user stands on
    fireEvent.click(screen.getByTestId('chavruta-audio-he-btn'));
    expect(startSessionSpy).toHaveBeenCalledTimes(1);
    const heSessionCall = startSessionSpy.mock.calls[0]?.[0];
    expect(heSessionCall?.readingMode).toBe('chapter');
    expect(heSessionCall?.sourceChoice).toBe('original');
    expect(heSessionCall?.startIndex).toBe(0);
    expect(heSessionCall?.queue?.[0]?.sectionRef).toBe('chavruta:Taanit:6a');

    // Moving cursor/standing onto passage 2 switches header Georgian audio to start at passage 2 (index 1)
    fireEvent.pointerDown(card2 as HTMLElement);
    fireEvent.click(screen.getByTestId('chavruta-audio-ka-btn'));
    expect(startSessionSpy).toHaveBeenCalledTimes(2);
    const kaSessionCall = startSessionSpy.mock.calls[1]?.[0];
    expect(kaSessionCall?.sourceChoice).toBe('ka');
    expect(kaSessionCall?.startIndex).toBe(1);

    // Per-card Hebrew & Georgian buttons start directly at that card index
    fireEvent.click(screen.getByTestId('chavruta-passage-audio-ka-chav-taanit-6a-1'));
    expect(startSessionSpy).toHaveBeenCalledTimes(3);
    expect(startSessionSpy.mock.calls[2]?.[0]?.sourceChoice).toBe('ka');
    expect(startSessionSpy.mock.calls[2]?.[0]?.startIndex).toBe(0);

    // Text-field scoped zoom scales only Chavruta text via buttons and Ctrl+wheel
    const chavrutaPanel = container.querySelector('[data-perush-chavruta-panel="true"]') as HTMLElement;
    expect(chavrutaPanel.getAttribute('data-chavruta-text-scale')).toBe('1.00');
    fireEvent.click(screen.getByTestId('chavruta-zoom-in'));
    expect(chavrutaPanel.getAttribute('data-chavruta-text-scale')).toBe('1.10');
    fireEvent.wheel(chavrutaPanel, { deltaY: -100, ctrlKey: true });
    expect(Number(chavrutaPanel.getAttribute('data-chavruta-text-scale'))).toBeGreaterThan(1.1);
  });

  it('fits the welcome screen crown & symmetric ring on desktop and clears the bottom dock in SefariaAudioPlayer', () => {
    const desktopMain = computeWelcomeStageGeometry(1280, 668, false, false);
    expect(desktopMain.cy - 2.08 * desktopMain.globeRadius).toBeGreaterThanOrEqual(14);
    expect(desktopMain.cy + desktopMain.globeRadius * 1.1).toBeLessThanOrEqual(668);

    const desktopSym = computeWelcomeStageGeometry(1280, 668, true, false);
    expect(
      desktopSym.cy - desktopSym.symRingRadius - desktopSym.sphereDiameter * 0.5,
    ).toBeGreaterThanOrEqual(14);

    const { container } = render(
      <SefariaAudioPlayer
        snapshot={{
          isOpen: true,
          isMinimized: false,
          status: 'paused',
          queue: [
            {
              id: 'p1',
              ref: 'Taanit 6a',
              sectionRef: 'Taanit 6a',
              bookTitleKa: 'თაანითი',
              labelKa: '6a',
              hebrewText: 'תנו רבנן',
              georgianText: 'ასწავლეს რაბინებმა',
            },
          ],
          currentIndex: 0,
          currentPassage: {
            id: 'p1',
            ref: 'Taanit 6a',
            sectionRef: 'Taanit 6a',
            bookTitleKa: 'თაანითი',
            labelKa: '6a',
            hebrewText: 'תנו רבנן',
            georgianText: 'ასწავლეს რაბინებმა',
          },
          currentTimeSec: 0,
          durationSec: 12,
          speed: 1,
          volume: 1,
          muted: false,
          readingMode: 'chapter',
          sourceChoice: 'ka',
          activeEngine: 'local',
          errorMessage: null,
        }}
        audioSettings={{
          engineMode: 'auto',
          quality: 'standard',
          voiceGender: 'neutral',
          cloudVoiceId: '',
          speed: 1,
          volume: 1,
          muted: false,
          defaultSource: 'ka',
          defaultReadingMode: 'chapter',
        }}
        onUpdateAudioSettings={() => {}}
        isCurrentBookmarked={false}
        onToggleCurrentBookmark={() => {}}
        onTranslatePassageKa={async () => ''}
        onRequestPrevSection={() => {}}
        onRequestNextSection={() => {}}
        bottomOffsetPx={112}
        onTogglePlayPause={() => {}}
        onSeekToTime={() => {}}
        onSeekBy={() => {}}
        onPrevPassage={() => {}}
        onNextPassage={() => {}}
        onJumpToPassage={() => {}}
        onChangeSpeed={() => {}}
        onChangeVolume={() => {}}
        onToggleMute={() => {}}
        onChangeReadingMode={() => {}}
        onChangeSourceChoice={() => {}}
        onRetry={() => {}}
        onFallbackLocal={() => {}}
        onMinimize={() => {}}
        onExpand={() => {}}
        onClose={() => {}}
      />,
    );

    const expandedPlayer = document.querySelector(
      '[data-sefaria-audio-player="true"]',
    ) as HTMLElement;
    expect(expandedPlayer).toBeTruthy();
    expect(expandedPlayer.style.bottom).toBe('112px');
  });

  it('wraps header toolbar buttons cleanly inside card bounds and triggers inline onClose', () => {
    const onClose = vi.fn();
    const { container } = render(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="5b"
        tractateNameHe="תענית"
        tractateNameKa="თაცანიტი"
        dafMarkHe="ה:"
        chavrutaItems={MOCK_TAANIT_6A_DAF.gemara.slice(0, 2)}
        hasAuthenticDataset={true}
        variant="side-by-side"
        isDark={true}
        onClose={onClose}
      />,
    );

    const root = container.querySelector('[data-perush-chavruta-panel="true"]') as HTMLElement;
    expect(root.className).toContain('max-w-full');
    expect(root.className).toContain('overflow-x-clip');

    const heAudioBtn = screen.getByTestId('chavruta-audio-he-btn');
    const toolbar = heAudioBtn.parentElement as HTMLElement;
    expect(toolbar.className).toContain('flex-wrap');
    expect(toolbar.className).toContain('w-full');
    expect(toolbar.className).not.toContain('shrink-0');

    const closeBtn = screen.getByTestId('chavruta-panel-close-btn');
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
