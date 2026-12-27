// @ts-nocheck
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractChavrutaAnchorSegmentsHe,
  extractChavrutaAnchorSnippetHe,
  fetchLiveChavrutaForDaf,
  findMatchingChavrutaPassageId,
  findMatchingDafSentenceForChavruta,
  hasBuiltinChavrutaDataset,
  loadChavrutaForDaf,
  parseChavrutaParagraphRichTokens,
  parseChavrutaParagraphTokens,
  splitChavrutaAnchorSegments,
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

  it('splits ellipsis source phrases, aligns abbreviations bidirectionally, and matches plene/defective Hebrew spelling', () => {
    const loaded = loadChavrutaForDaf('Taanit', '6a', MOCK_TAANIT_6A_DAF.gemara);
    const passage1 = loaded.items.find((i) => i.id === 'chav-taanit-6a-1')!;
    const passage4 = loaded.items.find((i) => i.id === 'chav-taanit-6a-4')!;

    const segments1 = splitChavrutaAnchorSegments(passage1.chavrutaSourcePhraseHe || '');
    expect(segments1.length).toBeGreaterThanOrEqual(2);
    expect(segments1[0]).toContain('יורה שמורה את הבריות');
    expect(segments1[1]).toContain('שמרוה את הארץ');

    const extracted1 = extractChavrutaAnchorSegmentsHe(passage1);
    expect(extracted1.some((s) => s.includes('תלמיה רוה'))).toBe(true);

    // Bidirectional abbreviations: ת״ר <-> תנו רבנן, ד״א <-> דבר אחר, ר״מ <-> רבי מאיר
    expect(
      findMatchingChavrutaPassageId(loaded.items, 'תנו רבנן יורה שמורה את הבריות להטיח גגותיהן'),
    ).toBe('chav-taanit-6a-1');
    expect(
      findMatchingChavrutaPassageId(loaded.items, 'דבר אחר שמרוה את הארץ ומשקה עד תהום'),
    ).toBe('chav-taanit-6a-1');
    expect(
      findMatchingChavrutaPassageId(loaded.items, 'דברי רבי מאיר רבי יהודה אומר בשבעה'),
    ).toBe('chav-taanit-6a-4');

    // Plene/defective spelling: תלמיה רווה <-> תלמיה רוה
    expect(
      findMatchingChavrutaPassageId(loaded.items, 'שנאמר תלמיה רווה נחת גדודה ברביבים'),
    ).toBe('chav-taanit-6a-1');

    // Real Gemara/Mishnah sentence resolution (never returns chav-* IDs)
    const dafSentences = [
      {
        id: 'g-taanit-6a-1',
        source: 'gemara',
        hebrewText:
          'תנו רבנן יורה שמורה את הבריות להטיח גגותיהן ולהכניס את פירותיהן דבר אחר שמרוה את הארץ תלמיה רווה נחת גדודה.',
        translationKa: '',
        explanationKa: '',
      },
      {
        id: 'g-taanit-6a-4',
        source: 'gemara',
        hebrewText:
          'רביעה הבכירה בשלשה במרחשון בינונית בשבעה עשר בו אפילה בעשרים ושלשה בו דברי רבי מאיר.',
        translationKa: '',
        explanationKa: '',
      },
    ];
    const match1 = findMatchingDafSentenceForChavruta(passage1, dafSentences);
    expect(match1?.sentence.id).toBe('g-taanit-6a-1');
    expect(match1?.sentence.id.startsWith('chav-')).toBe(false);

    const match4 = findMatchingDafSentenceForChavruta(passage4, dafSentences);
    expect(match4?.sentence.id).toBe('g-taanit-6a-4');

    // Unrelated text returns null instead of wrong jump
    expect(
      findMatchingDafSentenceForChavruta(
        {
          id: 'chav-unrelated',
          source: 'chavruta',
          dibburHamatchil: 'הלכות שבת פרק ראשון',
          chavrutaSourcePhraseHe: 'יציאות השבת שתים שהן ארבע בפנים',
          hebrewText: 'יציאות השבת שתים שהן ארבע בפנים',
          translationKa: '',
          explanationKa: '',
        },
        dafSentences,
      ),
    ).toBeNull();
  });

  it('triggers Daf sync from clicking the quote box even when already active, and scrolls only inside the Chavruta panel', () => {
    const sampleItems = [
      {
        id: 'chav-taanit-6a-1',
        source: 'chavruta',
        dibburHamatchil: 'תנו רבנן יורה',
        chavrutaSourcePhraseHe: 'ת״ר יורה שמורה את הבריות',
        hebrewText: 'ביאור יורה בתחילת החורף.',
        translationKa: 'განმარტება 1',
        explanationKa: '',
      },
      {
        id: 'chav-taanit-6a-2',
        source: 'chavruta',
        dibburHamatchil: 'ד״א שמרוה',
        chavrutaSourcePhraseHe: 'ד״א שמרוה את הארץ',
        hebrewText: 'ביאור שמרווה את הארץ.',
        translationKa: 'განმარტება 2',
        explanationKa: '',
      },
    ];
    const onHighlight = vi.fn();
    const scrollIntoViewSpy = vi.fn();
    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewSpy;

    try {
      const { container, rerender } = render(
        <PerushChavrutaPanel
          tractateId="Taanit"
          dafId="6a"
          tractateNameHe="תענית"
          tractateNameKa="თაანითი"
          gemaraSentences={MOCK_TAANIT_6A_DAF.gemara}
          chavrutaItems={sampleItems}
          hasAuthenticDataset={true}
          variant="side-by-side"
          isDark={false}
          activePassageId="chav-taanit-6a-2"
          anchorSyncSeq={1}
          onHighlightSentence={onHighlight}
        />,
      );

      // Auto-sync scrolls within container, never via Element.scrollIntoView
      rerender(
        <PerushChavrutaPanel
          tractateId="Taanit"
          dafId="6a"
          tractateNameHe="תענית"
          tractateNameKa="თაანითი"
          gemaraSentences={MOCK_TAANIT_6A_DAF.gemara}
          chavrutaItems={sampleItems}
          hasAuthenticDataset={true}
          variant="side-by-side"
          isDark={false}
          activePassageId="chav-taanit-6a-1"
          anchorSyncSeq={2}
          onHighlightSentence={onHighlight}
        />,
      );
      expect(scrollIntoViewSpy).not.toHaveBeenCalled();

      // Clicking the quote box for already-active passage 1 still triggers Daf sync
      const quoteBox = container.querySelector(
        '[data-chavruta-quote-sync="chav-taanit-6a-1"]',
      ) as HTMLElement;
      expect(quoteBox).toBeTruthy();
      fireEvent.click(quoteBox);
      expect(onHighlight).toHaveBeenCalledWith('chav-taanit-6a-1');
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
  });

  it('wires #daf-section-chavruta in TalmudBelowDafSections to onHighlightChavrutaPassage', () => {
    const onHighlightChavrutaPassage = vi.fn();
    const onSetDeepLinkedSentenceId = vi.fn();
    render(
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
        onSetDeepLinkedSentenceId={onSetDeepLinkedSentenceId}
        onHighlightChavrutaPassage={onHighlightChavrutaPassage}
        liveCrossHighlightEnabled={true}
        crossLinkedIds={new Set()}
        onHoverSentence={() => {}}
      />,
    );

    const quoteSyncBtn = document.querySelector(
      '#daf-section-chavruta [data-chavruta-quote-sync="chav-taanit-6a-1"]',
    ) as HTMLElement;
    expect(quoteSyncBtn).toBeTruthy();
    fireEvent.click(quoteSyncBtn);
    expect(onHighlightChavrutaPassage).toHaveBeenCalledWith('chav-taanit-6a-1');
    expect(onSetDeepLinkedSentenceId).not.toHaveBeenCalled();
  });

  it('handles ClassicTalmudDaf Text Daf chav-* highlight without crashing or jumping to raw chav-* ID', () => {
    const { container } = render(
      <ClassicTalmudDaf
        dafData={MOCK_TAANIT_6A_DAF}
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        theme="parchment-day"
        isDark={false}
        notes={[]}
        onDeleteNote={() => {}}
        onSelectWordOrSentence={() => {}}
        highlightedSentenceId="chav-taanit-6a-1"
        selectedTarget={null}
        showAboveDaf={false}
        showBelowDaf={false}
      />,
    );

    // ClassicTalmudDaf renders cleanly and opens Chavruta via dock event without TDZ/runtime errors
    fireEvent(window, new CustomEvent('talmud-toggle-chavruta-drawer'));
    const splitPane = container.ownerDocument.querySelector('[data-perush-chavruta-split-pane="true"]');
    expect(splitPane).toBeTruthy();
    expect(splitPane?.textContent).toContain('תלמיה רווה נחת גדודה');
  });

  it('extracts Torat Emet bold Gemara quotes without single-letter prefixes or footnote badges', () => {
    const sampleHtml = `
      <a href="#HtmpReportNum0001_L2">ו.</a>
      <a name="HtmpReportNum0001_L2"></a>
      <span style='color:RGB(47,109,187);'><u>דף ו - א</u></span>
      <P><span style='color:#000000; font-size:17px'><b style='font-size:20px'>אמר רב חסדא: הלכה כרבן גמליאל</b><br><b>ש</b>פסק ההלכה הזה נאמר לענין שאלת הגשמים <nobr><b style='background-color:RGB(216,216,216);'>&nbsp;14&nbsp;</b></nobr> וכן אמרו <b>כמאן אזלא הא דתניא</b> [לפי איזו שיטה].</span>
      <BR><P>
      <span style='color:RGB(51,119,204);'><nobr><b>14.</b></nobr> כפי שפירש <b>ב</b>רש״י.</span>
    `;
    const index = buildAmudIndex(sampleHtml);
    const slice = index.get('6a')!;
    const passages = parseToratEmetSliceToPassages(
      'Taanit',
      '6a',
      sampleHtml.slice(slice.start, slice.end),
    );
    expect(passages.length).toBe(1);
    const quotes = passages[0]?.gemaraQuotesHe || [];
    expect(quotes).toContain('אמר רב חסדא: הלכה כרבן גמליאל');
    expect(quotes).toContain('כמאן אזלא הא דתניא');
    expect(quotes.some((q) => q === 'ש' || q === '14')).toBe(false);
    // Plain-text paragraphs remain completely free of HTML tags
    expect(passages[0]?.paragraphsHe[0]).not.toMatch(/<\/?b\b/i);
  });

  it('highlights all five screenshot Gemara quotes via monotonic alignment while excluding brackets and deheinu explanations', () => {
    const sourcePhraseHe =
      'אמר רב חסדא: הלכה כרבן גמליאל כמאן אזלא הא דתניא רבי שמעון בן גמליאל אומר: גשמים שירדו שבעה ימים זה אחר זה, אתה מונה בהן, רביעה ראשונה, ושנייה, ושלישית? כמאן';
    const p1 = 'אמר רב חסדא: הלכה כרבן גמליאל.';
    const p2 = 'ולפי האופן בו שנה אמימר את דברי רב חסדא, אין פסק ההלכה שלו קשור לענין תענית גשמים, אלא לענין זמן שאלת הגשמים.';
    const p3 =
      'אומרת הגמרא: כמאן אזלא הא דתניא [לפי איזו שיטה הולכת הברייתא דלהלן]: רבי שמעון בן גמליאל אומר: גשמים שירדו שבעה ימים זה אחר זה, דהיינו, שירדו גשמים, ופסקו שבעה ימים, ואחר כך ירדו שבעה ימים רצופים זה אחר זה, אתה מונה בהן, באותם פרקים של ירידת גשמים, רביעה ראשונה, ושנייה, ושלישית? כמאן [כשיטתו של מי] מתבארת ברייתא זו -';

    const cursor = { sourcePhraseCursor: 0 };
    const t1 = parseChavrutaParagraphRichTokens(p1, { sourcePhraseHe }, undefined, cursor);
    const t2 = parseChavrutaParagraphRichTokens(p2, { sourcePhraseHe }, undefined, cursor);
    const t3 = parseChavrutaParagraphRichTokens(p3, { sourcePhraseHe }, undefined, cursor);

    const quotes = [...t1, ...t2, ...t3]
      .filter((tok) => tok.type === 'gemara-quote')
      .map((tok) => tok.value);

    expect(quotes).toEqual([
      'אמר רב חסדא: הלכה כרבן גמליאל.',
      'כמאן אזלא הא דתניא',
      'רבי שמעון בן גמליאל אומר: גשמים שירדו שבעה ימים זה אחר זה,',
      'אתה מונה בהן,',
      'רביעה ראשונה, ושנייה, ושלישית? כמאן',
    ]);
    // Repeated explanatory text inside brackets and after "דהיינו" is never mis-highlighted
    expect(quotes.some((q) => q.includes('לפי איזו') || q.includes('דהיינו') || q.includes('רצופים'))).toBe(false);
    // Original prose text reconstructs byte-for-byte with zero dropped or duplicated characters
    expect(t3.map((tok) => tok.value).join('')).toBe(p3);
  });

  it('aligns abbreviations and plene/defective spelling and preserves footnote buttons', () => {
    const tokens = parseChavrutaParagraphRichTokens(
      'מביאה הברייתא: תנו רבנן יורה שמורה את הבריות [1] שנאמר תלמיה רווה נחת גדודה.',
      {
        sourcePhraseHe: 'ת״ר יורה שמורה את הבריות תלמיה רוה נחת גדודה',
      },
    );
    const quotes = tokens.filter((t) => t.type === 'gemara-quote').map((t) => t.value);
    const footnotes = tokens.filter((t) => t.type === 'footnote').map((t) => t.value);
    expect(quotes.some((q) => q.includes('תנו רבנן יורה שמורה את הבריות'))).toBe(true);
    expect(quotes.some((q) => q.includes('תלמיה רווה נחת גדודה'))).toBe(true);
    expect(footnotes).toEqual(['1']);
  });

  it('renders inline Gemara quotes at 1.12em bold in amber (dark) and bronze (light) in PerushChavrutaPanel', () => {
    const items = [
      {
        id: 'chav-quote-style-1',
        source: 'chavruta',
        dibburHamatchil: 'אמר רב חסדא: הלכה כרבן גמליאל',
        chavrutaSourcePhraseHe: 'אמר רב חסדא: הלכה כרבן גמליאל',
        chavrutaGemaraQuotesHe: ['אמר רב חסדא: הלכה כרבן גמליאל'],
        chavrutaParagraphsHe: ['אומרת הגמרא: אמר רב חסדא: הלכה כרבן גמליאל. ולפי האופן בו שנה אמימר.'],
        hebrewText: 'אומרת הגמרא: אמר רב חסדא: הלכה כרבן גמליאל. ולפי האופן בו שנה אמימר.',
        translationKa: 'ტესტი',
        explanationKa: '',
      },
    ];

    const { container, rerender } = render(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        chavrutaItems={items}
        hasAuthenticDataset={true}
        variant="side-by-side"
        isDark={true}
      />,
    );

    const darkQuote = container.querySelector('[data-chavruta-gemara-quote="true"]') as HTMLElement;
    expect(darkQuote).toBeTruthy();
    expect(darkQuote.textContent).toContain('אמר רב חסדא: הלכה כרבן גמליאל');
    expect(darkQuote.className).toContain('text-[1.12em]');
    expect(darkQuote.className).toContain('font-bold');
    expect(darkQuote.className).toContain('text-[#F5B951]');

    rerender(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        chavrutaItems={items}
        hasAuthenticDataset={true}
        variant="side-by-side"
        isDark={false}
      />,
    );

    const lightQuote = container.querySelector('[data-chavruta-gemara-quote="true"]') as HTMLElement;
    expect(lightQuote).toBeTruthy();
    expect(lightQuote.className).toContain('text-[1.12em]');
    expect(lightQuote.className).toContain('font-bold');
    expect(lightQuote.className).toContain('text-[#8B4D18]');
  });

  it('decouples Chavruta text scale completely from Daf fontScaleRatio and persists its own scale', () => {
    window.localStorage.setItem('talmud_chavruta_text_scale_v1', '1.25');
    const items = [
      {
        id: 'chav-zoom-1',
        source: 'chavruta',
        dibburHamatchil: 'חברותא • רבי יהודה אומר בשבעה',
        chavrutaParagraphsHe: ['הסבר מפורט של המשנה.'],
        hebrewText: 'הסבר מפורט של המשנה.',
        translationKa: 'მიშნის დეტალური განმარტება.',
        explanationKa: '',
      },
    ];

    const { container, rerender } = render(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        chavrutaItems={items}
        hasAuthenticDataset={true}
        variant="cards"
        fontScaleRatio={1}
        isDark={true}
      />,
    );

    const panel = container.querySelector('[data-perush-chavruta-panel="true"]') as HTMLElement;
    const titleEl = container.querySelector('[data-chavruta-card-header="true"] [dir="rtl"]') as HTMLElement;
    const initialTitleFontSize = titleEl.style.fontSize;
    expect(panel.getAttribute('data-chavruta-text-scale')).toBe('1.25');

    // Increasing Daf zoom (fontScaleRatio) MUST NOT change Chavruta text size or scale
    rerender(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        chavrutaItems={items}
        hasAuthenticDataset={true}
        variant="cards"
        fontScaleRatio={2.4}
        isDark={true}
      />,
    );

    expect(panel.getAttribute('data-chavruta-text-scale')).toBe('1.25');
    expect(titleEl.style.fontSize).toBe(initialTitleFontSize);
    window.localStorage.removeItem('talmud_chavruta_text_scale_v1');
  });

  it('stacks the Chavruta passage title horizontally on a full-width top row above the compact recessed control bar', () => {
    const items = [
      {
        id: 'chav-layout-1',
        source: 'chavruta',
        dibburHamatchil: 'חברותא • הבכירה בשלשה במרחשון בינונית',
        chavrutaParagraphsHe: ['טקסט הדוגמה.'],
        hebrewText: 'טקסט הדוגמה.',
        translationKa: 'მაგალითის ტექსტი.',
        explanationKa: '',
        chavrutaFootnotes: [{ marker: '1', textHe: 'הערת שוליים' }],
      },
    ];

    const { container } = render(
      <PerushChavrutaPanel
        tractateId="Taanit"
        dafId="6a"
        tractateNameHe="תענית"
        tractateNameKa="თაანითი"
        chavrutaItems={items}
        hasAuthenticDataset={true}
        variant="cards"
        compact
        isDark={true}
        onHighlightSentence={vi.fn()}
        onOpenFullscreen={vi.fn()}
      />,
    );

    const header = container.querySelector('[data-chavruta-card-header="true"]') as HTMLElement;
    const actionBar = container.querySelector('[data-chavruta-action-bar="true"]') as HTMLElement;
    const titleButton = header.querySelector('button[aria-expanded]') as HTMLElement;

    expect(header.className).toContain('flex-col');
    expect(titleButton.className).toContain('w-full');
    expect(actionBar).toBeTruthy();
    expect(actionBar.className).toContain('w-full');
    expect(actionBar.textContent).toContain('ებრ.');
    expect(actionBar.textContent).toContain('ქარ.');
    expect(actionBar.textContent).toContain('הערות (1)');
    // Title row precedes the compact control bar in DOM order
    expect(
      titleButton.compareDocumentPosition(actionBar) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
