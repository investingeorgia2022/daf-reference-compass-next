import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockSefariaView = vi.fn();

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
        <button
          type="button"
          onClick={() => {
            onSelectRealm('siddur');
            onCloseGlobe();
          }}
        >
          enter-siddur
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
  ClassicTalmudDaf: () => <div data-testid="mock-classic-daf" />,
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
vi.mock('../talmud/components/PopularTractatesD3Chart', () => ({
  PopularTractatesD3Chart: () => null,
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
  SefariaGeorgiaView: (props: {
    initialRef?: string | null;
    returnToDafLabel?: string;
    onReturnToDaf?: () => void;
  }) => {
    mockSefariaView(props);
    return (
      <div data-testid="mock-sefaria-full-view">
        <span data-testid="sefaria-initial-ref">{props.initialRef ?? ''}</span>
        <span data-testid="sefaria-return-label">{props.returnToDafLabel ?? ''}</span>
        <button type="button" data-testid="sefaria-return-btn" onClick={props.onReturnToDaf}>
          return
        </button>
      </div>
    );
  },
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
  SiddurInteractiveView: () => <div data-testid="mock-siddur-view" />,
}));
vi.mock('../talmud/components/DailyTwoHalakhotView', () => ({
  DailyTwoHalakhotView: () => null,
}));
vi.mock('../talmud/components/HebrewHalakhicCalendarView', () => ({
  HebrewHalakhicCalendarView: () => null,
}));

vi.mock('../features/chavruta/ChavrutaPanel', async () => {
  const { dispatchOpenFullSefariaRef, buildTalmudSefariaRef } = await vi.importActual<
    typeof import('../talmud/components/DafSefariaSlideUpDrawer')
  >('../talmud/components/DafSefariaSlideUpDrawer');
  return {
    ChavrutaPanel: ({
      passageContext,
    }: {
      passageContext: { tractateId: string; dafId: string; folioLabel?: string };
    }) => (
      <div data-testid="mock-chavruta-panel">
        <button
          type="button"
          data-testid="chavruta-open-full-sefaria-btn"
          onClick={() =>
            dispatchOpenFullSefariaRef(
              buildTalmudSefariaRef(passageContext.tractateId, passageContext.dafId),
              passageContext.folioLabel
            )
          }
        >
          სეფარია
        </button>
      </div>
    ),
  };
});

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
  fetchSefariaLinks: vi.fn(async () => []),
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

vi.mock('../features/torahAi/TorahAiWorkspace', () => ({
  TorahAiWorkspace: ({ onClose }: { onClose?: () => void }) => (
    <div data-testid="mock-torah-ai-workspace">
      <button type="button" data-testid="mock-torah-ai-close" onClick={onClose}>
        close
      </button>
    </div>
  ),
}));

import App from '../talmud/App';

const DEFAULT_INNER_WIDTH = window.innerWidth;

describe('Always-visible Georgian სეფარია quick buttons', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockSefariaView.mockClear();
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: DEFAULT_INNER_WIDTH,
    });
  });

  function renderAndEnter(realmButton: 'enter-talmud' | 'enter-siddur') {
    render(<App />);
    fireEvent.click(screen.getByText(realmButton));
  }

  it('shows სეფარია in top bar right next to Chavruta and opens full Georgian Sefaria synced to active daf', () => {
    renderAndEnter('enter-talmud');

    const topBtn = screen.getByTestId('top-bar-sefaria-btn');
    expect(topBtn).toBeEnabled();
    expect(topBtn).toHaveTextContent('სეფარია');
    expect(topBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(topBtn);

    expect(screen.getByTestId('mock-sefaria-full-view')).toBeInTheDocument();
    expect(screen.getByTestId('sefaria-initial-ref').textContent).toMatch(/2a$/i);
    expect(screen.getByTestId('sefaria-return-label').textContent).toBeTruthy();

    fireEvent.click(screen.getByTestId('sefaria-return-btn'));
    expect(screen.getByTestId('mock-classic-daf')).toBeInTheDocument();
  });

  it('shows სეფარია permanently inside the balanced 3-button bottom dock groove and opens full Sefaria', () => {
    renderAndEnter('enter-talmud');

    const groove = document.querySelector('[data-talmud-groove-scroll="true"]') as HTMLElement;
    expect(groove).not.toBeNull();

    const mishnahBtn = within(groove).getByRole('button', { name: 'მიშნა' });
    const dockSefariaBtn = within(groove).getByTestId('bottom-dock-sefaria-btn');
    expect(dockSefariaBtn).toBeEnabled();
    expect(dockSefariaBtn).toHaveTextContent('სეფარია');
    expect(mishnahBtn.className).toContain('w-[calc((100%-12px)/3)]');
    expect(dockSefariaBtn.className).toContain('w-[calc((100%-12px)/3)]');

    fireEvent.click(dockSefariaBtn);

    expect(screen.getByTestId('mock-sefaria-full-view')).toBeInTheDocument();
    expect(screen.getByTestId('sefaria-initial-ref').textContent).toMatch(/2a$/i);
  });

  it('opens full Georgian Sefaria from non-Talmud realms without dropping return navigation', () => {
    renderAndEnter('enter-siddur');

    const dockSefariaBtn = screen.getByTestId('bottom-dock-sefaria-btn');
    fireEvent.click(dockSefariaBtn);

    expect(screen.getByTestId('mock-sefaria-full-view')).toBeInTheDocument();
    expect(screen.getByTestId('sefaria-initial-ref').textContent).toBe('');

    fireEvent.click(screen.getByTestId('sefaria-return-btn'));
    expect(screen.getByTestId('mock-siddur-view')).toBeInTheDocument();
  });

  it('bridges Chavruta panel სეფარია button directly to full Georgian Sefaria with return target', () => {
    renderAndEnter('enter-talmud');

    fireEvent.click(screen.getByTestId('chavruta-ai-header-toggle'));
    const chavrutaSefariaBtn = screen.getByTestId('chavruta-open-full-sefaria-btn');
    expect(chavrutaSefariaBtn).toHaveTextContent('სეფარია');

    fireEvent.click(chavrutaSefariaBtn);

    expect(screen.getByTestId('mock-sefaria-full-view')).toBeInTheDocument();
    expect(screen.getByTestId('sefaria-initial-ref').textContent).toMatch(/2a$/i);
    expect(screen.getByTestId('sefaria-return-label').textContent).toBeTruthy();
  });

  it('opens resizable 50% Sefaria sheet over the daf on mobile viewports from top bar and bottom dock buttons', async () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });

    renderAndEnter('enter-talmud');

    // Top bar button -> half-screen drawer over the daf
    fireEvent.click(screen.getByTestId('top-bar-sefaria-btn'));
    let drawer = document.querySelector('[data-daf-sefaria-drawer="true"]');
    expect(drawer).not.toBeNull();
    expect(drawer).toHaveAttribute('data-sefaria-sheet-height', '50');
    expect(drawer).toHaveAttribute('data-sefaria-layout-mode', 'resizable-half-sheet');
    expect(screen.queryByTestId('mock-sefaria-full-view')).toBeNull();

    // Close drawer using handle Escape, wait for smooth 0.42s exit animation, then test bottom dock button
    const handle = screen.getByRole('slider', { name: 'სეფარიის ფანჯრის სიმაღლის შეცვლა' });
    fireEvent.keyDown(handle, { key: 'Escape' });
    await waitFor(() => {
      expect(document.querySelector('[data-daf-sefaria-drawer="true"]')).toBeNull();
    });

    fireEvent.click(screen.getByTestId('bottom-dock-sefaria-btn'));
    drawer = document.querySelector('[data-daf-sefaria-drawer="true"]');
    expect(drawer).not.toBeNull();
    expect(drawer).toHaveAttribute('data-sefaria-sheet-height', '50');
    expect(screen.queryByTestId('mock-sefaria-full-view')).toBeNull();
  });

  it('hides the Talmud collapsed top-header handle when Torah AI workspace is open', () => {
    renderAndEnter('enter-talmud');

    // Collapse the top header on the daf so top-header-collapsed-handle appears
    fireEvent.click(screen.getByTestId('top-header-swipe-handle'));
    expect(screen.getByTestId('top-header-collapsed-handle')).toBeInTheDocument();

    // Open Torah AI -> the Talmud collapsed handle must be hidden
    fireEvent.click(screen.getByTestId('torah-ai-header-tab'));
    expect(screen.getByTestId('mock-torah-ai-workspace')).toBeInTheDocument();
    expect(screen.queryByTestId('top-header-collapsed-handle')).toBeNull();

    // Closing Torah AI restores the collapsed handle
    fireEvent.click(screen.getByTestId('mock-torah-ai-close'));
    expect(screen.getByTestId('top-header-collapsed-handle')).toBeInTheDocument();
  });
});
