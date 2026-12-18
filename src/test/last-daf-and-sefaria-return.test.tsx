// @ts-nocheck
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LAST_DAF_STORAGE_KEY,
  SEFARIA_RETURN_TARGET_KEY,
  clearLastDafState,
  loadLastDafState,
  loadLastDafStateIfMatches,
  loadLastDafTransformForPageKey,
  loadSefariaReturnTarget,
  patchLastDafState,
  saveSefariaReturnTarget,
  switchLastDafTo,
} from '../talmud/utils/lastDafPersistence';
import { Talmud3DViewer } from '../talmud/components/Talmud3DViewer';

const sefariaMocks = vi.hoisted(() => ({
  fetchSefariaCatalog: vi.fn(async () => ({ groups: [] })),
  fetchSefariaBookToc: vi.fn(async () => ({})),
  fetchSefariaText: vi.fn(async () => ({
    ref: 'Genesis 1:1',
    heRef: 'בראשית א׳:א׳',
    he: ['בְּרֵאשִׁית בָּרָא אֱלֹהִים'],
    text: ['In the beginning'],
    versions: [],
  })),
  fetchSefariaLinks: vi.fn(async () => []),
  searchSefariaLibrary: vi.fn(async () => []),
  translateSefariaSegmentKa: vi.fn(async () => 'დასაწყისში'),
}));

vi.mock('../talmud/utils/sefariaGeorgianApi', () => sefariaMocks);

describe('Last Daf Exact Persistence & Universal Sefaria Top-Bar Return', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('stores and restores exact position, transform, and focus for only the single last opened daf', () => {
    switchLastDafTo('Taanit', '6a');
    patchLastDafState('Taanit', '6a', {
      scrollY: 642,
      folioScrollTop: 180,
      isDafFullViewport: true,
      dafLayoutMode: 'chavruta-cards',
      transform: { scale: 1.85, panX: -124, panY: 48, tiltX: 0, tiltY: 0, is3DTiltActive: false, focusedAreaName: null },
      focus: {
        stoppedRowId: 'gemara-12',
        selectedRange: { startIdx: 10, endIdx: 13 },
        activeDhLinkKey: 'rashi:7',
        focusedRashiSegment: { segmentId: 'rashi-seg-7', labelHe: 'נחת הוא לגדודיה.' },
      },
    });

    const restored = loadLastDafStateIfMatches('Taanit', '6a');
    expect(restored).toBeTruthy();
    expect(restored?.scrollY).toBe(642);
    expect(restored?.folioScrollTop).toBe(180);
    expect(restored?.isDafFullViewport).toBe(true);
    expect(restored?.dafLayoutMode).toBe('chavruta-cards');
    expect(restored?.transform?.scale).toBeCloseTo(1.85);
    expect(restored?.focus?.stoppedRowId).toBe('gemara-12');
    expect(restored?.focus?.activeDhLinkKey).toBe('rashi:7');
    expect(restored?.focus?.selectedRange).toEqual({ startIdx: 10, endIdx: 13 });
    expect(loadLastDafTransformForPageKey('Taanit-6a')?.panX).toBe(-124);

    // Switching to another daf clears previous daf state so only ONE last opened daf is retained
    switchLastDafTo('Berakhot', '2a');
    expect(loadLastDafStateIfMatches('Taanit', '6a')).toBeNull();
    const current = loadLastDafState();
    expect(current?.tractateId).toBe('Berakhot');
    expect(current?.dafId).toBe('2a');
    expect(current?.scrollY).toBe(0);

    // Ignoring stale patches from previously unmounted daf
    patchLastDafState('Taanit', '6a', { scrollY: 999 });
    expect(loadLastDafState()?.tractateId).toBe('Berakhot');
    expect(loadLastDafState()?.scrollY).toBe(0);

    clearLastDafState();
    expect(localStorage.getItem(LAST_DAF_STORAGE_KEY)).toBeNull();
  });

  it('Talmud3DViewer hydrates zoom/pan state from lastDafPersistence across remounts', async () => {
    switchLastDafTo('Taanit', '6a');
    patchLastDafState('Taanit', '6a', {
      transform: { scale: 1.75, panX: 42, panY: -88, tiltX: 0, tiltY: 0 },
    });

    const zoomSpy = vi.fn();
    window.addEventListener('talmud-zoom-state-change', zoomSpy);

    const { unmount } = render(
      <Talmud3DViewer pageKey="Taanit-6a" isDark={false}>
        <div>Vilna Folio</div>
      </Talmud3DViewer>
    );

    await waitFor(() => {
      expect(zoomSpy).toHaveBeenCalled();
      const lastDetail = zoomSpy.mock.calls.at(-1)?.[0]?.detail;
      expect(lastDetail?.scale).toBeCloseTo(1.75);
      expect(lastDetail?.isTransformed).toBe(true);
    });

    window.removeEventListener('talmud-zoom-state-change', zoomSpy);
    unmount();
  });

  it('persists originating interface for Sefaria return and renders permanent top-bar back button', async () => {
    saveSefariaReturnTarget({
      returnRealm: 'taanit-6a-daf',
      returnLabelKa: 'დაფზე (Taanit 6a)',
      savedAt: Date.now(),
    });

    const stored = loadSefariaReturnTarget();
    expect(stored?.returnRealm).toBe('taanit-6a-daf');
    expect(stored?.returnLabelKa).toBe('დაფზე (Taanit 6a)');
    expect(localStorage.getItem(SEFARIA_RETURN_TARGET_KEY)).toBeTruthy();

    const { SefariaGeorgiaView } = await import('../talmud/components/SefariaGeorgiaView');
    const onReturn = vi.fn();

    render(
      <SefariaGeorgiaView
        isDark={false}
        onReturnToDaf={onReturn}
        returnToDafLabel="დაბრუნება: Taanit 6a"
      />
    );

    const backBtn = await waitFor(() => {
      const btn = document.querySelector('[data-sefaria-return-to-daf="true"]') as HTMLButtonElement;
      expect(btn).toBeTruthy();
      return btn;
    });
    expect(backBtn.className).toContain('crystal-orb');
    expect(backBtn.textContent?.trim()).toBe('');
    expect(backBtn.getAttribute('aria-label')).toContain('დაბრუნება: Taanit 6a');

    // Top-right Zone 2 container places framed აა button immediately beside the return crystal sphere
    const topBar = document.querySelector('[data-sefaria-top-panel="true"]');
    expect(topBar).toBeTruthy();
    const zone2 = backBtn.parentElement;
    expect(zone2).toBeTruthy();
    expect(zone2?.textContent).toContain('აა');
    expect(zone2?.lastElementChild).toBe(backBtn);

    fireEvent.click(backBtn);
    expect(onReturn).toHaveBeenCalledTimes(1);
  });
});
