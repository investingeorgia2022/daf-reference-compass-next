import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../talmud/components/GalacticGlobeAndAiGreeter', () => ({
  GalacticGlobeAndAiGreeter: ({
    isGlobeOpen,
    onCloseGlobe,
    onSelectRealm,
  }: {
    isGlobeOpen: boolean;
    onCloseGlobe: () => void;
    onSelectRealm: (realm: string) => void;
  }) =>
    isGlobeOpen ? (
      <div data-testid="mock-globe">
        <button
          type="button"
          onClick={() => {
            onSelectRealm('talmud');
            onCloseGlobe();
          }}
        >
          enter-talmud
        </button>
      </div>
    ) : null,
  LifelikeGlassOrbKacunaAvatar: () => <span data-testid="mock-kacuna-avatar" />,
}));

vi.mock('../talmud/components/CrystalGlobeHelpers', () => ({
  SpinningCrystalCrownMagenDavidEmblem: () => <span />,
  AnimatedMiniGlobeIcon: () => <span />,
  AnimatedGlobeIconWrapper: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AxialRotatingSphereCanvas: () => <span data-testid="mock-sphere-canvas" />,
}));

vi.mock('../talmud/components/ClassicTalmudDaf', () => ({
  ClassicTalmudDaf: ({
    dafData,
  }: {
    dafData?: { tractateId?: string; dafId?: string };
  }) => (
    <div
      data-testid="mock-classic-daf"
      data-tractate={dafData?.tractateId}
      data-daf={dafData?.dafId}
    />
  ),
}));
vi.mock('../talmud/components/SmartStudyPanels', () => ({
  SmartStudyPanels: () => null,
}));
vi.mock('../talmud/components/VoiceAndAiNavModal', () => ({
  VoiceAndAiNavModal: () => null,
}));
vi.mock('../talmud/components/ShasSearchModal', () => ({
  ShasSearchModal: () => null,
}));
vi.mock('../talmud/components/SettingsModal', () => ({
  SettingsModal: () => null,
  LANGUAGE_OPTIONS: [{ code: 'ka', short: 'KA', label: 'ქართული' }],
}));
vi.mock('../talmud/components/ExportProjectModal', () => ({
  ExportProjectModal: () => null,
}));
vi.mock('../talmud/components/CascadingTalmudMishnahSelectorModal', () => ({
  CascadingTalmudMishnahSelectorModal: () => null,
}));
vi.mock('../talmud/components/MishnahGuide', () => ({
  MishnahMapModal: () => null,
  MishnahGuideModal: () => null,
  useMishnahChapter: () => ({ data: null }),
}));
vi.mock('../talmud/components/OfflineLibraryPanel', () => ({
  OfflineLibraryPanel: () => null,
}));
vi.mock('../talmud/components/CrystalMouseJoystick', () => ({
  CrystalMouseJoystick: () => null,
}));
vi.mock('../talmud/components/DafCompletionConfetti', () => ({
  DafCompletionConfetti: () => null,
  emitDafCompletedCelebration: () => {},
}));
vi.mock('../talmud/components/CommunityHubModals', () => ({
  TopLeftLogoInterfacesMenu: () => null,
  DailyStudyDedicationRibbon: () => null,
  CommunityModalsManager: () => null,
  useLiveOnlinePresence: () => ({ onlineCount: 1, activeScholars: [] }),
}));
vi.mock('../talmud/components/FloatingSourceDafNoteWindow', () => ({
  FloatingSourceDafNoteWindow: () => null,
}));
vi.mock('../talmud/components/WordSentencePopover', () => ({
  WordSentencePopover: () => null,
}));
vi.mock('../talmud/components/PageFlip3DWrapper', () => ({
  PageFlip3DWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  playBookPageTurnSound: () => {},
}));
vi.mock('../talmud/components/SefariaGeorgiaView', () => ({
  SefariaGeorgiaView: () => null,
}));
vi.mock('../talmud/components/ClassicSacredDafView', () => ({
  ClassicSacredDafView: () => null,
}));
vi.mock('../talmud/components/TurDafInterface', () => ({
  TurDafInterface: () => null,
}));
vi.mock('../talmud/components/DailyBlessingsView', () => ({
  DailyBlessingsView: () => null,
}));
vi.mock('../talmud/components/SiddurInteractiveView', () => ({
  SiddurInteractiveView: () => null,
}));
vi.mock('../talmud/components/DailyTwoHalakhotView', () => ({
  DailyTwoHalakhotView: () => null,
}));
vi.mock('../talmud/components/HebrewHalakhicCalendarView', () => ({
  HebrewHalakhicCalendarView: () => null,
}));

import App from '../talmud/App';

describe('Global Bottom Sheet: unified crystal design, unblocked scroll architecture & interactive controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  function openBottomSheet() {
    render(<App />);
    fireEvent.click(screen.getByText('enter-talmud'));
    const groove = document.querySelector<HTMLElement>('[data-talmud-groove-scroll="true"]');
    expect(groove).not.toBeNull();
    fireEvent.click(within(groove!).getByRole('button', { name: 'სრული პანელი' }));
    const sheet = document.querySelector<HTMLElement>('[data-global-bottom-sheet="true"]');
    expect(sheet).not.toBeNull();
    return { sheet: sheet! };
  }

  it('uses unified crystal shell with dedicated flex-1 min-h-0 scroll body and does not trap the D3 chart in a sticky wrapper', async () => {
    const { sheet } = openBottomSheet();
    expect(sheet.className).toContain('crystal-window-shell');
    expect(sheet.className).toContain('flex-col');
    expect(sheet.className).toContain('overflow-hidden');

    const scrollBody = sheet.querySelector<HTMLElement>('[data-global-bottom-sheet-scroll="true"]');
    expect(scrollBody).not.toBeNull();
    expect(scrollBody!.className).toContain('flex-1');
    expect(scrollBody!.className).toContain('min-h-0');
    expect(scrollBody!.className).toContain('overflow-y-auto');
    expect(scrollBody!.className).toContain('overscroll-contain');

    // Search input uses data-crystal-input so global dark input background cannot obscure marquee text
    const searchInput = within(sheet).getByRole('textbox', {
      name: 'ძიება ტექსტში, ტრაქტატში ან დაფზე',
    });
    expect(searchInput).toHaveAttribute('data-crystal-input', 'true');

    // D3 chart lives inside the scrollable body (not sticky)
    const chart = scrollBody!.querySelector<HTMLElement>('[data-d3-tractates-chart="true"]');
    expect(chart).not.toBeNull();
    expect(chart!.closest('.sticky')).toBeNull();

    // Quick Daf Tools strip was removed from the sheet (controls stay on the bottom dock groove)
    expect(within(sheet).queryByRole('button', { name: 'სანიშნე' })).toBeNull();
    expect(within(sheet).queryByRole('button', { name: '100% ზომა' })).toBeNull();
    expect(within(sheet).queryByRole('button', { name: 'მონიშნე შესწავლილად' })).toBeNull();

    // Selectors use unified crystal trough styling instead of brown modern variant
    const sederBtn = within(sheet).getByRole('button', { name: 'სედერი (סדר)' });
    expect(sederBtn.className).toContain('crystal-window-trough');

    // Close button dismisses the sheet
    fireEvent.click(within(sheet).getByRole('button', { name: 'პანელის დახურვა' }));
    await waitFor(
      () => {
        expect(document.querySelector('[data-global-bottom-sheet="true"]')).toBeNull();
      },
      { timeout: 2200 }
    );
  });

  it('navigates directly on "tractate + daf" search queries and forwards unknown text queries to Shas search', async () => {
    const { sheet } = openBottomSheet();
    const searchInput = within(sheet).getByRole('textbox', {
      name: 'ძიება ტექსტში, ტრაქტატში ან დაფზე',
    });

    // Direct jump: "შაბათი 21b"
    fireEvent.change(searchInput, { target: { value: 'შაბათი 21b' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'ძიება' }));

    await waitFor(
      () => {
        expect(document.querySelector('[data-global-bottom-sheet="true"]')).toBeNull();
      },
      { timeout: 2200 }
    );
    const dafView = screen.getByTestId('mock-classic-daf');
    expect(dafView).toHaveAttribute('data-tractate', 'Shabbat');
    expect(dafView).toHaveAttribute('data-daf', '21b');

    // Re-open sheet and search an unmatched phrase -> dispatches talmud-open-shas-search with query
    const groove = document.querySelector<HTMLElement>('[data-talmud-groove-scroll="true"]');
    fireEvent.click(within(groove!).getByRole('button', { name: 'სრული პანელი' }));
    const sheet2 = document.querySelector<HTMLElement>('[data-global-bottom-sheet="true"]');
    expect(sheet2).not.toBeNull();
    const searchInput2 = within(sheet2!).getByRole('textbox', {
      name: 'ძიება ტექსტში, ტრაქტატში ან დაფზე',
    });

    const shasEvents: Array<string | undefined> = [];
    const onShas = (e: Event) => {
      shasEvents.push((e as CustomEvent<{ query?: string }>).detail?.query);
    };
    window.addEventListener('talmud-open-shas-search', onShas);

    fireEvent.change(searchInput2, { target: { value: 'ზუსტი უნიკალური ფრაზა 999' } });
    fireEvent.keyDown(searchInput2, { key: 'Enter' });

    window.removeEventListener('talmud-open-shas-search', onShas);
    expect(shasEvents).toEqual(['ზუსტი უნიკალური ფრაზა 999']);
    await waitFor(
      () => {
        expect(document.querySelector('[data-global-bottom-sheet="true"]')).toBeNull();
      },
      { timeout: 2200 }
    );
  });

  it('opens filter selectors as inline dropdowns inside the sheet instead of floating portals and closes on swipe-down gesture', async () => {
    const { sheet } = openBottomSheet();

    // Realm buttons show visible concise Georgian labels for touch usability
    const sefariaBtn = within(sheet).getByRole('button', { name: 'სეფარია (ქართული)' });
    expect(sefariaBtn).toHaveTextContent('სეფარია');

    // Clicking Seder selector expands an inline dropdown inside the sheet (no fixed portal window)
    const sederBtn = within(sheet).getByRole('button', { name: 'სედერი (סדר)' });
    fireEvent.click(sederBtn);

    const inlineListbox = sheet.querySelector<HTMLElement>(
      '[role="listbox"][data-inline-dropdown="true"]'
    );
    expect(inlineListbox).not.toBeNull();
    expect(document.querySelector('[data-searchable-select-portal="true"]')).toBeNull();

    // Selecting an option inside the inline dropdown updates the selection and closes the dropdown
    const nashimOption = within(inlineListbox!).getByRole('option', { name: /ნაშიმი/i });
    fireEvent.click(nashimOption);
    await waitFor(() => {
      expect(sheet.querySelector('[role="listbox"][data-inline-dropdown="true"]')).toBeNull();
    });
    expect(sederBtn).toHaveTextContent(/ნაშიმი/i);

    // Swiping down on the sheet handle dismisses the sheet smoothly
    const handle = sheet.querySelector<HTMLElement>('[data-global-bottom-sheet-handle="true"]');
    expect(handle).not.toBeNull();
    fireEvent.touchStart(handle!, { touches: [{ clientX: 160, clientY: 120 }] });
    fireEvent.touchMove(handle!, { touches: [{ clientX: 160, clientY: 220 }] });
    fireEvent.touchEnd(handle!, { changedTouches: [{ clientX: 160, clientY: 220 }] });

    await waitFor(
      () => {
        expect(document.querySelector('[data-global-bottom-sheet="true"]')).toBeNull();
      },
      { timeout: 2200 }
    );
  });
});
