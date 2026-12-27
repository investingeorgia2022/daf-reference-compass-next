import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
            onSelectRealm('torah');
            onCloseGlobe();
          }}
        >
          enter-torah
        </button>
        <button
          type="button"
          onClick={() => {
            onSelectRealm('shulchan-aruch');
            onCloseGlobe();
          }}
        >
          enter-sa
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
  ClassicTalmudDaf: () => <div data-testid="mock-classic-daf">Talmud folio</div>,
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
  SefariaGeorgiaView: () => null,
}));
vi.mock('../talmud/components/ClassicSacredDafView', () => ({
  ClassicSacredDafView: ({ realmId }: { realmId: string }) => (
    <div data-testid={`mock-realm-${realmId}`}>{realmId}</div>
  ),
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
vi.mock('../talmud/components/HebrewHalakhicCalendarView', () => ({
  HebrewHalakhicCalendarView: () => null,
}));
vi.mock('../talmud/components/DailyTwoHalakhotView', () => ({
  DailyTwoHalakhotView: () => null,
}));
vi.mock('../features/chavruta/RabbiAvatarStage', () => ({
  RabbiAvatarStage: () => <div data-testid="mock-rabbi-stage">Rabbi Stage</div>,
}));

import TalmudApp from '../talmud/App';
import { ChavrutaPanel } from '../features/chavruta/ChavrutaPanel';
import { LAST_DAF_STORAGE_KEY } from '../talmud/utils/lastDafPersistence';

describe('Top panel launch visibility & mobile 55%/45% vertical Chavruta split', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('keeps the top crystal panel visible on fresh launch even when stale isDafFullViewport=true is stored', () => {
    window.localStorage.setItem(
      LAST_DAF_STORAGE_KEY,
      JSON.stringify({
        tractateId: 'Berakhot',
        dafId: '2a',
        scrollY: 120,
        folioScrollTop: 40,
        folioRatio: 0.1,
        isDafFullViewport: true,
        updatedAt: Date.now(),
      })
    );

    render(<TalmudApp />);
    fireEvent.click(screen.getByText('enter-talmud'));

    const header = document.querySelector('header[data-crystal-bar="true"]');
    expect(header).toBeTruthy();
    expect(header?.className).toContain('translate-y-0');
    expect(header?.className).toContain('opacity-100');
    expect(header?.className).not.toContain('-translate-y-full');
  });

  it('activates the viewport-locked 55%/45% vertical split on mobile when Live Chavruta opens and yields the bottom dock', () => {
    render(<TalmudApp />);
    fireEvent.click(screen.getByText('enter-torah'));

    expect(document.querySelector('[data-modern-dock="true"]')).toBeTruthy();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-toggle-ai-chavruta', { detail: { open: true } })
      );
    });

    const splitContainer = document.querySelector('[data-mobile-chavruta-split="true"]');
    const realmPane = document.querySelector('[data-global-realm-pane="true"]');
    const chavrutaPane = document.querySelector('[data-ai-chavruta-split-pane="mobile-vertical"]');
    const chavrutaAside = screen.getByTestId('chavruta-ai-panel');

    expect(splitContainer).toBeTruthy();
    expect(splitContainer?.className).toContain('fixed');
    expect(splitContainer?.className).toContain('flex-col');
    expect(realmPane?.getAttribute('style')).toContain('0 0 55%');
    expect(chavrutaPane?.getAttribute('style')).toContain('1 1 0%');
    expect(document.querySelector('[data-testid="chavruta-mobile-split-resizer"]')).not.toBeNull();
    expect(chavrutaAside.getAttribute('data-mobile-split')).toBe('true');
    expect(screen.getByTestId('chavruta-mobile-split-footer')).toBeTruthy();
    expect(screen.getByTestId('chavruta-level-quick-bar')).toBeTruthy();
    expect(document.querySelector('[data-modern-dock="true"]')).toBeNull();

    // Closing Live Chavruta restores the floating bottom dock immediately
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-toggle-ai-chavruta', { detail: { open: false } })
      );
    });

    expect(document.querySelector('[data-mobile-chavruta-split="true"]')).toBeNull();
    expect(document.querySelector('[data-modern-dock="true"]')).toBeTruthy();
  });

  it('keeps ChavrutaPanel compact with min-h-0 stage when compactMobileSplit is enabled', () => {
    const { container } = render(
      <ChavrutaPanel
        open={true}
        isWide={false}
        compactMobileSplit={true}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={{
          realmId: 'talmud',
          folioLabel: 'Berakhot 2a',
          marginalia: [],
        }}
        getPdfCanvas={() => null}
        uiLang="ka"
      />
    );

    const aside = screen.getByTestId('chavruta-ai-panel');
    expect(aside.getAttribute('data-mobile-split')).toBe('true');
    expect(aside.className).toContain('max-h-full');
    expect(aside.className).not.toContain('max-h-[calc(100dvh-76px)]');
    expect(container.innerHTML).not.toContain('min-h-[340px]');
    expect(screen.getByTestId('chavruta-mobile-split-footer')).toBeTruthy();
    expect(screen.getByTestId('mock-rabbi-stage')).toBeTruthy();
  });

  it('keeps the main top header visible on scroll/wheel/touch and hides/reveals strictly via bottom-edge handle swipe or tap', () => {
    render(<TalmudApp />);
    fireEvent.click(screen.getByText('enter-talmud'));

    const header = document.querySelector('header[data-crystal-bar="true"]')!;
    expect(header.className).toContain('translate-y-0');
    expect(header.className).not.toContain('-translate-y-full');

    // Scroll, wheel, and touch moves must NEVER hide the top header
    fireEvent.scroll(window);
    fireEvent.wheel(window, { deltaY: 160 });
    fireEvent.touchStart(window, { touches: [{ clientX: 120, clientY: 320 }] });
    fireEvent.touchMove(window, { touches: [{ clientX: 120, clientY: 140 }] });
    expect(header.className).toContain('translate-y-0');
    expect(header.className).not.toContain('-translate-y-full');

    // Clicking the subtle bottom-edge handle hides the top header and renders the collapsed top-edge handle
    const visibleHandle = screen.getByTestId('top-header-swipe-handle');
    fireEvent.click(visibleHandle);
    expect(header.className).toContain('-translate-y-full');

    const collapsedHandle = screen.getByTestId('top-header-collapsed-handle');
    expect(collapsedHandle).toBeTruthy();

    // Swiping down on the collapsed handle reveals the top header again
    fireEvent.touchStart(collapsedHandle, { touches: [{ clientX: 120, clientY: 4 }] });
    fireEvent.touchMove(collapsedHandle, { touches: [{ clientX: 120, clientY: 42 }] });
    fireEvent.touchEnd(collapsedHandle, { changedTouches: [{ clientX: 120, clientY: 42 }] });
    expect(header.className).toContain('translate-y-0');
    expect(header.className).not.toContain('-translate-y-full');

    // Swiping up directly on the header hides it again
    fireEvent.touchStart(header, { touches: [{ clientX: 120, clientY: 42 }] });
    fireEvent.touchMove(header, { touches: [{ clientX: 120, clientY: 6 }] });
    fireEvent.touchEnd(header, { changedTouches: [{ clientX: 120, clientY: 6 }] });
    expect(header.className).toContain('-translate-y-full');

    // Tapping the collapsed handle brings it back
    fireEvent.click(screen.getByTestId('top-header-collapsed-handle'));
    expect(header.className).toContain('translate-y-0');
  });
});
