import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { detectSmallMarkerToken } from '../talmud/utils/referenceMarkerDetector';
import { getExactMarginEntry } from '../talmud/utils/pdfMarkerNavigation';
import { buildMusafRashiLinks } from '../talmud/utils/musafRashiMatcher';
import { ReferenceOriginLabel } from '../talmud/components/ReferenceOriginLabel';
import { DafSearchPanel } from '../talmud/components/DafSearchPanel';
import { SefariaAudioPlayer } from '../talmud/components/SefariaAudioPlayer';

describe('Screenshot 3 Ein-Mishpat markers & compound keys', () => {
  it('excludes prose trailing colons (א:) from Ein-Mishpat bare-letter detection while keeping bare א', () => {
    expect(
      detectSmallMarkerToken('א:', 6.5, 'margin', {
        isolated: true,
        isEntryStart: true,
      }).isSmallMarker
    ).toBe(false);

    const res = detectSmallMarkerToken('א', 6.5, 'margin', {
      isolated: true,
      isEntryStart: true,
    });
    expect(res.isSmallMarker).toBe(true);
    expect(res.key).toBe('א');
    expect(res.targetType).toBe('ein-mishpat');
  });

  it('resolves compound marginEntryKeys (e.g. "ו ז") for both keys', () => {
    const spots = [
      {
        word: 'ו ז',
        section: 'margin',
        marginCommType: 'ein-mishpat',
        marginEntryKey: 'ו',
        marginEntryKeys: ['ו', 'ז'],
        leftPct: 92,
        topPct: 30,
      },
      {
        word: 'טור',
        section: 'margin',
        marginCommType: 'ein-mishpat',
        marginEntryKey: 'ו',
        marginEntryKeys: ['ו', 'ז'],
        leftPct: 90,
        topPct: 30,
      },
    ];
    expect(getExactMarginEntry(spots, 'ein-mishpat', 'ו', 'right').map((s) => s.word)).toEqual(['ו ז', 'טור']);
    expect(getExactMarginEntry(spots, 'ein-mishpat', 'ז', 'right').map((s) => s.word)).toEqual(['ו ז', 'טור']);
  });
});

describe('Musaf Rashi linking & musafOnly subtle underline sets', () => {
  it('marks Musaf-only Gemara quotes for dotted underline and omits quotes covered by regular Rashi', () => {
    const spots = [
      // Heading
      { id: 'm-h1', word: 'מוסף', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-mh', topPct: 10, leftPct: 92, widthPct: 4, heightPct: 1.5, glyphH: 11.9 },
      { id: 'm-h2', word: 'רש״י', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-mh', topPct: 10, leftPct: 88, widthPct: 4, heightPct: 1.5, glyphH: 11.9 },
      // Entry 1: סבי דאזלי. אתיגרא: (no regular Rashi on Gemara)
      { id: 'm-1a', word: 'סבי', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-m1', topPct: 15, leftPct: 92, widthPct: 3, heightPct: 1.1, glyphH: 7.92 },
      { id: 'm-1b', word: 'דאזלי.', stopAfter: '.', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-m1', topPct: 15, leftPct: 88, widthPct: 3, heightPct: 1.1, glyphH: 7.92 },
      { id: 'm-1c', word: 'זקנים:', stopAfter: ':', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-m1b', topPct: 17, leftPct: 90, widthPct: 4, heightPct: 1.0, glyphH: 7.68 },
      // Entry 2: וחסדכם כענן. בוקר: (HAS regular Rashi on Gemara)
      { id: 'm-2a', word: 'וחסדכם', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-m2', topPct: 22, leftPct: 92, widthPct: 4, heightPct: 1.1, glyphH: 7.92 },
      { id: 'm-2b', word: 'כענן.', stopAfter: '.', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-m2', topPct: 22, leftPct: 87, widthPct: 4, heightPct: 1.1, glyphH: 7.92 },
      { id: 'm-2c', word: 'פירוש:', stopAfter: ':', section: 'margin', marginCommType: 'musaf-rashi', rowId: 'r-m2b', topPct: 24, leftPct: 90, widthPct: 4, heightPct: 1.0, glyphH: 7.68 },
      // Gemara text
      { id: 'g-1', word: 'סבי', section: 'gemara', rowId: 'r-g1', topPct: 16, leftPct: 58, widthPct: 4, heightPct: 1.3 },
      { id: 'g-2', word: 'דאזלי', section: 'gemara', rowId: 'r-g1', topPct: 16, leftPct: 52, widthPct: 5, heightPct: 1.3 },
      { id: 'g-3', word: 'וחסדכם', section: 'gemara', rowId: 'r-g2', topPct: 23, leftPct: 58, widthPct: 5, heightPct: 1.3 },
      { id: 'g-4', word: 'כענן', section: 'gemara', rowId: 'r-g2', topPct: 23, leftPct: 52, widthPct: 5, heightPct: 1.3 },
    ];

    const dibburRoles = new Map([
      ['g-3', { rashi: 'rashi-1' }],
      ['g-4', { rashi: 'rashi-1' }],
    ]);

    const res = buildMusafRashiLinks(spots, dibburRoles);
    expect(res.links).toHaveLength(2);
    expect(res.musafOnlyMainIds.has('g-1')).toBe(true);
    expect(res.musafOnlyMainIds.has('g-2')).toBe(true);
    expect(res.musafOnlyDhIds.has('m-1a')).toBe(true);

    // Overlapping regular Rashi quote stays out of musafOnlyMainIds but remains accessible via byMainSpotId
    expect(res.musafOnlyMainIds.has('g-3')).toBe(false);
    expect(res.byMainSpotId.get('g-3')?.dhTextHe).toContain('וחסדכם');
  });
});

describe('ReferenceOriginLabel secondary Musaf Rashi button', () => {
  it('renders secondary Musaf Rashi action pill next to label when provided', async () => {
    const target = document.createElement('div');
    target.setAttribute('data-marker-navigation-target', 'true');
    target.getBoundingClientRect = () =>
      ({ left: 100, top: 200, right: 200, bottom: 230, width: 100, height: 30 }) as DOMRect;
    const containerEl = document.createElement('div');
    containerEl.appendChild(target);
    document.body.appendChild(containerEl);

    const containerRef = { current: containerEl };
    const onSecondary = vi.fn();

    render(
      <ReferenceOriginLabel
        container={containerRef}
        label="რაში"
        origin="רש״י"
        secondaryLabelKa="מוסף רש״י"
        onSecondaryAction={onSecondary}
      />
    );

    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });

    const musafBtn = document.querySelector('[data-margin-musaf-rashi="true"]') as HTMLElement | null;
    expect(musafBtn).not.toBeNull();
    if (musafBtn) {
      fireEvent.click(musafBtn);
      expect(onSecondary).toHaveBeenCalledTimes(1);
    }

    containerEl.remove();
  });
});

describe('DafSearchPanel RTL alignment & SefariaAudioPlayer z-[420] portal', () => {
  it('renders fixed 42px search trough with RTL aligned input and match counter pill', () => {
    const spots = [
      { id: 's0', word: 'אמר', section: 'gemara', topPct: 10, leftPct: 60, widthPct: 4, heightPct: 1 },
      { id: 's1', word: 'אמר', section: 'gemara', topPct: 20, leftPct: 60, widthPct: 4, heightPct: 1 },
    ];
    render(<DafSearchPanel spots={spots} onPick={vi.fn()} onHits={vi.fn()} />);

    act(() => {
      window.dispatchEvent(new CustomEvent('talmud-open-daf-search'));
    });

    const input = screen.getByPlaceholderText('חפש בדף… / მოძებნე დაფზე');
    expect(input.getAttribute('dir')).toBe('rtl');
    expect(input.className).toContain('text-right');
    expect(input.className).toContain('h-9');

    fireEvent.change(input, { target: { value: 'אמר' } });
    expect(screen.getByText('1/2')).toBeInTheDocument();
  });

  it('portals SefariaAudioPlayer at z-[420] above DafSefariaSlideUpDrawer and constrains width when anchorPaneRect is set', () => {
    render(
      <SefariaAudioPlayer
        snapshot={{
          isOpen: true,
          isMinimized: false,
          status: 'paused',
          currentTimeSec: 0,
          durationSec: 120,
          volume: 1,
          muted: false,
          speed: 1,
          readingMode: 'paragraph',
          sourceChoice: 'original',
          activeProvider: 'local',
          queue: [
            {
              id: 'p1',
              ref: 'Taanit 6b',
              hebrewText: 'תנו רבנן',
              georgianText: 'ასწავლეს რაბინებმა',
            },
          ],
          currentPassageIndex: 0,
          currentPassage: {
            id: 'p1',
            ref: 'Taanit 6b',
            hebrewText: 'תנו רבנן',
            georgianText: 'ასწავლეს რაბინებმა',
          },
          error: null,
        }}
        audioSettings={{
          engineMode: 'auto',
          quality: 'standard',
          preferredLanguage: 'he',
          voiceGender: 'male',
          cloudVoiceId: 'Orus',
          defaultSpeed: 1,
          volume: 1,
          muted: false,
        }}
        anchorPaneRect={{ left: 720, top: 64, bottom: 700, width: 460 }}
        bottomOffsetPx={12}
        isCurrentBookmarked={false}
        onToggleAudioSettings={undefined}
        onUpdateAudioSettings={vi.fn()}
        onToggleCurrentBookmark={vi.fn()}
        onTogglePlayPause={vi.fn()}
        onSeekToTime={vi.fn()}
        onSeekBy={vi.fn()}
        onPrevPassage={vi.fn()}
        onNextPassage={vi.fn()}
        onJumpToPassage={vi.fn()}
        onChangeSpeed={vi.fn()}
        onChangeVolume={vi.fn()}
        onToggleMute={vi.fn()}
        onChangeReadingMode={vi.fn()}
        onChangeSourceChoice={vi.fn()}
        onRetry={vi.fn()}
        onFallbackLocal={vi.fn()}
        onMinimize={vi.fn()}
        onExpand={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const aside = document.querySelector('[data-sefaria-audio-player="true"]') as HTMLElement;
    expect(aside).not.toBeNull();
    expect(aside.parentElement).toBe(document.body);
    expect(aside.className).toContain('z-[420]');
    expect(aside.style.left).toBe('720px');
    expect(aside.style.width).toBe('460px');
  });
});
