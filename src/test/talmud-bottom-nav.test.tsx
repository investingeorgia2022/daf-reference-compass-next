// @ts-nocheck
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../talmud/components/GalacticGlobeAndAiGreeter', () => ({
  GalacticGlobeAndAiGreeter: ({ isGlobeOpen, onCloseGlobe, onSelectRealm }) =>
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
  AnimatedGlobeIconWrapper: ({ children }) => <>{children}</>,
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
  PageFlip3DWrapper: ({ children }) => <div>{children}</div>,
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

describe('Talmud bottom navigation panel: 3-sphere collapse & groove controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  function renderOnTalmudDaf() {
    render(<App />);
    fireEvent.click(screen.getByText('enter-talmud'));
    const dock = document.querySelector('[data-modern-dock="true"]');
    const shell = document.querySelector('[data-talmud-nav-shell="true"]');
    const groove = document.querySelector('[data-talmud-groove-scroll="true"]');
    expect(dock).not.toBeNull();
    expect(shell).not.toBeNull();
    expect(groove).not.toBeNull();
    return { dock, shell, groove };
  }

  it('renders single Kacuna + თავში + central search spheres and all preserved groove buttons enabled inside the groove', () => {
    const { shell, groove } = renderOnTalmudDaf();

    expect(shell.querySelectorAll('[data-kacuna-toggle="true"]')).toHaveLength(1);
    const topBtns = within(shell).getAllByRole('button', { name: 'თავში დაბრუნება' });
    expect(topBtns).toHaveLength(1);
    expect(topBtns[0].querySelector('.crystal-orb')).not.toBeNull();
    expect(topBtns[0].querySelector('[data-testid="mock-sphere-canvas"]')).not.toBeNull();
    expect(shell.querySelector('[data-dock-search-slot="true"]')).not.toBeNull();
    expect(shell.querySelector('[data-dock-prev-slot="true"]')?.style.position).toBe('absolute');
    expect(shell.querySelector('[data-dock-prev-slot="true"]')?.style.left).not.toBe('');
    expect(shell.querySelector('[data-dock-next-slot="true"]')?.style.position).toBe('absolute');
    expect(shell.querySelector('[data-dock-next-slot="true"]')?.style.right).not.toBe('');
    expect(within(shell).getByRole('button', { name: 'წინა დაფი' })).toBeEnabled();
    expect(within(shell).getByRole('button', { name: 'შემდეგი დაფი' })).toBeEnabled();

    expect(within(groove).getByRole('button', { name: 'მიშნა' })).toBeEnabled();

    const expectedGrooveLabels = [
      'მონიშნე შესწავლილად',
      'სანიშნე',
      'წინა სტრიქონი',
      'შემდეგი სტრიქონი',
      'ხაზის თარგმანი',
      'დაპატარავება',
      '100% ზომა',
      'გადიდება',
      'მთლიან ეკრანზე გაშლა',
      'ქართული ხმოვანი ძიება',
      'AI ანალიზი',
      'მთელ შასში ძიება',
      'აუდიო სინქი',
      'თვალით ნავიგაცია',
      'სრული პანელი',
    ];

    for (const label of expectedGrooveLabels) {
      const btn = within(groove).getByRole('button', { name: label });
      expect(btn).toBeEnabled();
      expect(btn).not.toHaveAttribute('tabindex', '-1');
    }

    for (const switchLabel of [
      'დიბურ ჰამათხილის ინტერაქცია',
      'ადგილზე ფანჯარა',
      'მაუსის მინიშნებები',
    ]) {
      const sw = within(groove).getByRole('switch', { name: switchLabel });
      expect(sw).toBeEnabled();
      expect(sw).not.toHaveAttribute('tabindex', '-1');
    }

    // Verify rotating sphere effect (.crystal-orb + AxialRotatingSphereCanvas) on groove icons
    expect(groove.querySelectorAll('.crystal-orb').length).toBeGreaterThanOrEqual(16);
    expect(groove.querySelectorAll('[data-testid="mock-sphere-canvas"]').length).toBeGreaterThanOrEqual(16);

    // Verify clicking groove buttons directly works
    const translateHandler = vi.fn();
    window.addEventListener('talmud-toggle-line-translate', translateHandler);
    fireEvent.click(within(groove).getByRole('button', { name: 'ხაზის თარგმანი' }));
    expect(translateHandler).toHaveBeenCalledTimes(1);
    window.removeEventListener('talmud-toggle-line-translate', translateHandler);

    const dhSwitch = within(groove).getByRole('switch', { name: 'დიბურ ჰამათხილის ინტერაქცია' });
    expect(dhSwitch).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(dhSwitch);
    expect(dhSwitch).toHaveAttribute('aria-checked', 'true');

    const hoverSwitch = within(groove).getByTestId('dock-hover-tooltips-toggle');
    expect(hoverSwitch).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(hoverSwitch);
    expect(hoverSwitch).toHaveAttribute('aria-checked', 'false');
    expect(JSON.parse(window.localStorage.getItem('talmud_app_settings_v2') || '{}')).toMatchObject({
      enableHoverTooltips: false,
    });

    const zoomStepDeltas = [];
    const zoomHandler = (e) => zoomStepDeltas.push(e.detail?.delta);
    window.addEventListener('talmud-zoom-step', zoomHandler);
    fireEvent.click(within(groove).getByRole('button', { name: 'გადიდება' }));
    window.removeEventListener('talmud-zoom-step', zoomHandler);
    expect(zoomStepDeltas).toEqual([0.15]);

    fireEvent(
      window,
      new CustomEvent('talmud-zoom-state-change', { detail: { scale: 1.15 } })
    );
    expect(within(groove).getByRole('button', { name: '100% ზომა' })).toHaveTextContent('115%');
  });

  it('collapses to stacked side spheres (prev under Kacuna, next under თავში) plus search sphere on downward pull and restores on upward pull without collapsing during horizontal groove scroll', async () => {
    const { dock, shell, groove } = renderOnTalmudDaf();
    const crystalBar = shell.querySelector('[data-crystal-bar="true"]');

    // Horizontal swipe inside groove does NOT collapse the dock
    fireEvent.touchStart(groove, { touches: [{ clientX: 220, clientY: 740 }] });
    fireEvent.touchMove(groove, { touches: [{ clientX: 160, clientY: 743 }] });
    fireEvent.touchEnd(groove, { changedTouches: [{ clientX: 150, clientY: 744 }] });
    expect(dock).toHaveAttribute('data-collapsed', 'false');
    expect(crystalBar).not.toHaveAttribute('aria-hidden', 'true');

    // Vertical downward pull collapses the panel leaving Kacuna, Prev below it, Search, თავში, and Next below it
    fireEvent.touchStart(shell, { touches: [{ clientX: 180, clientY: 730 }] });
    fireEvent.touchMove(shell, { touches: [{ clientX: 182, clientY: 765 }] });
    fireEvent.touchEnd(shell, { changedTouches: [{ clientX: 182, clientY: 770 }] });

    expect(dock).toHaveAttribute('data-collapsed', 'true');
    expect(crystalBar).toHaveAttribute('aria-hidden', 'true');
    const strip = shell.querySelector('[data-talmud-collapsed-swipe-strip="true"]');
    expect(strip).not.toBeNull();
    const kacunaBtn = shell.querySelector('[data-kacuna-toggle="true"]');
    const topBtn = within(shell).getByRole('button', { name: 'თავში დაბრუნება' });
    expect(kacunaBtn).toBeEnabled();
    expect(shell.querySelector('[data-dock-search-slot="true"]')).not.toBeNull();
    expect(topBtn).toBeEnabled();

    const prevSlot = shell.querySelector('[data-dock-prev-slot="true"]');
    const nextSlot = shell.querySelector('[data-dock-next-slot="true"]');
    expect(prevSlot).not.toBeNull();
    expect(nextSlot).not.toBeNull();
    expect(crystalBar.contains(prevSlot)).toBe(false);
    expect(crystalBar.contains(nextSlot)).toBe(false);

    // Verify Prev/Next are positioned directly below Kacuna / თავში (compare inline top + translateY)
    const parseTranslateY = (transform) => {
      const m = /translate\([^,]+,\s*(-?\d+(?:\.\d+)?)px\)|translateY\((-?\d+(?:\.\d+)?)px\)/.exec(transform || '');
      return Number(m?.[1] ?? m?.[2] ?? 0);
    };
    const kacunaY = parseFloat(kacunaBtn.style.top) + parseTranslateY(kacunaBtn.style.transform);
    const prevY = parseFloat(prevSlot.style.top) + parseTranslateY(prevSlot.style.transform);
    const topBtnY = parseFloat(topBtn.style.top) + parseTranslateY(topBtn.style.transform);
    const nextY = parseFloat(nextSlot.style.top) + parseTranslateY(nextSlot.style.transform);
    expect(prevY).toBeGreaterThanOrEqual(kacunaY + parseFloat(kacunaBtn.style.height));
    expect(nextY).toBeGreaterThanOrEqual(topBtnY + parseFloat(topBtn.style.height));

    const prevBtn = within(prevSlot).getByRole('button', { name: 'წინა დაფი' });
    const nextBtn = within(nextSlot).getByRole('button', { name: 'შემდეგი დაფი' });
    expect(prevBtn).toBeEnabled();
    expect(nextBtn).toBeEnabled();
    expect(prevBtn).not.toHaveAttribute('tabindex', '-1');
    expect(nextBtn).not.toHaveAttribute('tabindex', '-1');

    // Wait past post-swipe synthetic click guard (60ms) before tapping Next page sphere
    await new Promise((r) => setTimeout(r, 80));

    // Verify Next page sphere works while collapsed (stays collapsed and updates current daf)
    const beforeLabel = groove.querySelectorAll('button')[1].textContent;
    fireEvent.click(nextBtn);
    const afterLabel = groove.querySelectorAll('button')[1].textContent;
    expect(afterLabel).not.toBe(beforeLabel);
    expect(dock).toHaveAttribute('data-collapsed', 'true');

    // Collapsed buttons rest at maximally transparent ghost opacity (0.12) and progressively reveal as mouse approaches
    expect(kacunaBtn.getAttribute('data-dock-proximity-opacity')).toBe('0.12');
    expect(topBtn.getAttribute('data-dock-proximity-opacity')).toBe('0.12');
    vi.spyOn(kacunaBtn, 'getBoundingClientRect').mockReturnValue({
      left: 20,
      top: 730,
      right: 60,
      bottom: 770,
      width: 40,
      height: 40,
      x: 20,
      y: 730,
      toJSON: () => ({}),
    });
    vi.spyOn(topBtn, 'getBoundingClientRect').mockReturnValue({
      left: 680,
      top: 730,
      right: 720,
      bottom: 770,
      width: 40,
      height: 40,
      x: 680,
      y: 730,
      toJSON: () => ({}),
    });
    fireEvent(window, new MouseEvent('mousemove', { clientX: 40, clientY: 750 }));
    expect(Number(kacunaBtn.getAttribute('data-dock-proximity-opacity'))).toBeCloseTo(1, 1);
    expect(Number(topBtn.getAttribute('data-dock-proximity-opacity'))).toBe(0.12);
    fireEvent(window, new MouseEvent('mousemove', { clientX: 350, clientY: 120 }));
    expect(Number(kacunaBtn.getAttribute('data-dock-proximity-opacity'))).toBe(0.12);

    // Upward pull from bottom swipe strip restores the full panel & restores full opacity
    fireEvent.touchStart(strip, { touches: [{ clientX: 180, clientY: 785 }] });
    fireEvent.touchMove(strip, { touches: [{ clientX: 180, clientY: 750 }] });
    fireEvent.touchEnd(strip, { changedTouches: [{ clientX: 180, clientY: 745 }] });

    expect(dock).toHaveAttribute('data-collapsed', 'false');
    expect(crystalBar).not.toHaveAttribute('aria-hidden', 'true');
    expect(kacunaBtn.getAttribute('data-dock-proximity-opacity')).toBe('1.00');
  });
});
