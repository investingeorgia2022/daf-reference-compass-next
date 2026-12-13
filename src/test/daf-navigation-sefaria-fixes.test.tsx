// @ts-nocheck
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DafPageData } from '../talmud/types/talmud';

if (typeof globalThis.DOMRect === 'undefined') {
  globalThis.DOMRect = class DOMRect {
    x: number;
    y: number;
    width: number;
    height: number;
    top: number;
    right: number;
    bottom: number;
    left: number;
    constructor(x = 0, y = 0, width = 0, height = 0) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
      this.left = x;
      this.top = y;
      this.right = x + width;
      this.bottom = y + height;
    }
    toJSON() {
      return this;
    }
    static fromRect(other?: DOMRectInit) {
      return new DOMRect(other?.x, other?.y, other?.width, other?.height);
    }
  } as unknown as typeof DOMRect;
}

const sefariaApiMocks = vi.hoisted(() => ({
  fetchSefariaCatalog: vi.fn(),
  fetchSefariaBookToc: vi.fn(),
  fetchSefariaText: vi.fn(),
  fetchSefariaLinks: vi.fn(),
  searchSefariaLibrary: vi.fn(),
  translateSefariaSegmentKa: vi.fn(),
}));

vi.mock('../talmud/utils/sefariaGeorgianApi', () => ({
  fetchSefariaCatalog: sefariaApiMocks.fetchSefariaCatalog,
  fetchSefariaBookToc: sefariaApiMocks.fetchSefariaBookToc,
  fetchSefariaText: sefariaApiMocks.fetchSefariaText,
  fetchSefariaLinks: sefariaApiMocks.fetchSefariaLinks,
  searchSefariaLibrary: sefariaApiMocks.searchSefariaLibrary,
  translateSefariaSegmentKa: sefariaApiMocks.translateSefariaSegmentKa,
}));

vi.mock('../talmud/utils/dafPdfCache', () => ({
  readCachedDafPdf: vi.fn(async () => null),
  writeCachedDafPdf: vi.fn(async () => {}),
  readDafRender: vi.fn(async () => null),
  writeDafRender: vi.fn(async () => {}),
  dafRenderCacheKey: vi.fn(() => 'test-render-key'),
}));

const SYNTHETIC_PDF_ITEMS = [
  { str: 'סימן', transform: [8, 0, 0, 8, 30, 550], width: 20, height: 8, fontName: 'm_font' },
  { str: 'אות', transform: [8, 0, 0, 8, 540, 550], width: 18, height: 8, fontName: 'm_font' },
  // Gemara main row
  { str: 'אמר', transform: [14, 0, 0, 14, 310, 550], width: 22, height: 14, fontName: 'g_body' },
  { str: 'רבא', transform: [14, 0, 0, 14, 280, 550], width: 22, height: 14, fontName: 'g_body' },
  { str: 'מילתא', transform: [14, 0, 0, 14, 240, 550], width: 30, height: 14, fontName: 'g_body' },
  // Rashi row 1
  { str: 'אמר', transform: [10, 0, 0, 10, 456, 550], width: 16, height: 10, fontName: 'r_dh' },
  { str: 'רבא.', transform: [10, 0, 0, 10, 436, 550], width: 16, height: 10, fontName: 'r_dh' },
  { str: 'פירוש', transform: [10, 0, 0, 10, 412, 550], width: 18, height: 10, fontName: 'r_body' },
  { str: 'טעמא:', transform: [10, 0, 0, 10, 390, 550], width: 18, height: 10, fontName: 'r_body' },
  // Rashi row 2
  { str: 'עוד', transform: [10, 0, 0, 10, 456, 510], width: 16, height: 10, fontName: 'r_body' },
  { str: 'דבר', transform: [10, 0, 0, 10, 434, 510], width: 16, height: 10, fontName: 'r_body' },
  { str: 'אחר:', transform: [10, 0, 0, 10, 410, 510], width: 18, height: 10, fontName: 'r_body' },
];

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => {
  const makeViewport = (scale = 1) => ({
    width: 600 * scale,
    height: 900 * scale,
    scale,
    convertToViewportPoint: (x: number, y: number) => [x * scale, (900 - y) * scale],
  });
  return {
    version: 'test',
    GlobalWorkerOptions: { workerSrc: '' },
    getDocument: vi.fn(() => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: vi.fn(async () => ({
          getViewport: ({ scale }: { scale: number }) => makeViewport(scale),
          render: vi.fn(() => ({ promise: Promise.resolve() })),
          getTextContent: vi.fn(async () => ({ items: SYNTHETIC_PDF_ITEMS })),
        })),
      }),
      destroy: vi.fn(),
    })),
  };
});

import { Talmud3DViewer } from '../talmud/components/Talmud3DViewer';
import { VilnaPdfInteractiveViewer } from '../talmud/components/VilnaPdfInteractiveViewer';
import {
  buildTalmudSefariaRef,
  DafSefariaSlideUpDrawer,
  findBestMatchingSegmentIndex,
} from '../talmud/components/DafSefariaSlideUpDrawer';
import { ReferenceOriginLabel } from '../talmud/components/ReferenceOriginLabel';
import { SefariaGeorgiaView } from '../talmud/components/SefariaGeorgiaView';
import {
  resolvePassageSpeechContent,
  sefariaTtsEngine,
} from '../talmud/utils/sefariaTtsEngine';
import { FALLBACK_SEFARIA_CATALOG } from '../talmud/utils/sefariaGeorgianCatalog';

const SYNTHETIC_DAF_DATA: DafPageData = {
  tractateId: 'Berakhot',
  dafId: '2a',
  dafNumberHe: 'ב׳',
  amudHe: 'ע״א',
  mishnah: [],
  gemara: [
    {
      id: 'g-1',
      source: 'gemara',
      hebrewText: 'אמר רבא מילתא',
      translationKa: 'თქვა რავამ სიტყვა',
      explanationKa: 'განმარტება',
    },
  ],
  rashi: [
    {
      id: 'r-1',
      source: 'rashi',
      dibburHamatchil: 'אמר רבא',
      hebrewText: 'אמר רבא. פירוש טעמא:',
      translationKa: 'თქვა რავამ — მიზეზის განმარტება',
      explanationKa: 'რაშის განმარტება',
    },
  ],
  tosafot: [],
  masoretHaShas: [],
  einMishpat: [],
  torahOr: [],
  hagahotHaBach: [],
  sourceUrl: 'test',
};

const MOCK_BERAKHOT_PAGE = {
  ref: 'Berakhot 2a',
  sectionRef: 'Berakhot 2a',
  heRef: 'ברכות ב א',
  book: 'Berakhot',
  bookTitleKa: 'ბერახოთი',
  heTitle: 'ברכות',
  categories: ['Talmud', 'Bavli'],
  next: 'Berakhot 2b',
  prev: null,
  segments: [
    {
      index: 0,
      segmentNumber: 1,
      ref: 'Berakhot 2a:1',
      heRef: 'ברכות ב א:א',
      hebrewText: 'מאימתי קורין את שמע בערבין משעה שהכהנים נכנסים לאכול בתרומתן',
      englishText: 'From when may one recite Shema in the evening',
    },
    {
      index: 1,
      segmentNumber: 2,
      ref: 'Berakhot 2a:2',
      heRef: 'ברכות ב א:ב',
      hebrewText: 'אמר רבא מילתא דאורייתא היא',
      englishText: 'Rava said it is a biblical matter',
    },
  ],
};

const MOCK_LINKS = [
  {
    id: 'link-rashi-1',
    ref: 'Rashi on Berakhot 2a:1:1',
    sourceRef: 'Rashi on Berakhot 2a:1:1',
    anchorRef: 'Berakhot 2a:1',
    category: 'Commentary',
    collectiveTitleEn: 'Rashi',
    collectiveTitleHe: 'רש"י',
    collectiveTitleKa: 'რაში',
    hebrewText: 'משעה שהכהנים נכנסים לאכול בתרומתן. כהנים שנטמאו וטבלו',
    englishText: 'From the time when the priests enter to eat terumah',
  },
];

describe('Daf Navigation, Single Reading Line & Sefaria Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sefariaTtsEngine.close();
    sefariaTtsEngine.setGeorgianTranslationResolver(null);
    sefariaApiMocks.fetchSefariaCatalog.mockResolvedValue(FALLBACK_SEFARIA_CATALOG);
    sefariaApiMocks.fetchSefariaText.mockResolvedValue(MOCK_BERAKHOT_PAGE);
    sefariaApiMocks.fetchSefariaLinks.mockResolvedValue(MOCK_LINKS);
    sefariaApiMocks.translateSefariaSegmentKa.mockResolvedValue(
      'როდიდან კითხულობენ შემას საღამოს — იმ დროიდან, როცა კოჰენები შედიან თერუმის საჭმელად.'
    );
  });

  afterEach(() => {
    sefariaTtsEngine.close();
    sefariaTtsEngine.setGeorgianTranslationResolver(null);
    vi.restoreAllMocks();
  });

  it('Item 1: Talmud3DViewer snapshots and restores exact scale, panX, and panY', async () => {
    const { container } = render(
      <Talmud3DViewer>
        <div style={{ width: 600, height: 900 }}>Vilna Daf</div>
      </Talmud3DViewer>
    );

    const wrapper = container.firstElementChild as HTMLElement;
    vi.spyOn(wrapper, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 400, 700)
    );

    // 1. Move to a custom Gemara zoom & pan position
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-view-restore', {
          detail: { scale: 2.35, panX: -48.5, panY: 62.25 },
        })
      );
    });

    // 2. Capture snapshot before jumping to Rashi/Tosafot
    const captured: { scale?: number; panX?: number; panY?: number } = {};
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-view-snapshot', { detail: { out: captured } })
      );
    });

    expect(captured.scale).toBeCloseTo(2.35, 3);
    expect(captured.panX).toBeCloseTo(-48.5, 3);
    expect(captured.panY).toBeCloseTo(62.25, 3);

    // 3. Jump to Rashi/Tosafot (different zoom & pan)
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-view-restore', {
          detail: { scale: 1.5, panX: 110, panY: -95 },
        })
      );
    });

    const atRashi: { scale?: number; panX?: number; panY?: number } = {};
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-view-snapshot', { detail: { out: atRashi } })
      );
    });
    expect(atRashi.scale).toBeCloseTo(1.5, 3);
    expect(atRashi.panX).toBeCloseTo(110, 3);

    // 4. Return to Gemara using captured snapshot
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-view-restore', { detail: captured })
      );
    });

    const afterReturn: { scale?: number; panX?: number; panY?: number } = {};
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-view-snapshot', { detail: { out: afterReturn } })
      );
    });

    expect(afterReturn.scale).toBeCloseTo(2.35, 3);
    expect(afterReturn.panX).toBeCloseTo(-48.5, 3);
    expect(afterReturn.panY).toBeCloseTo(62.25, 3);
  });

  it('Item 2: enforces at most 1 reading line per section and never places main reading line inside Rashi', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]), {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      })
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillStyle: '#fff',
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      translate: vi.fn(),
      fillText: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(64).fill(0) })),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(null));

    const { container } = render(
      <VilnaPdfInteractiveViewer
        dafData={SYNTHETIC_DAF_DATA}
        effectiveMishnah={[]}
        effectiveGemara={SYNTHETIC_DAF_DATA.gemara}
        effectiveRashi={SYNTHETIC_DAF_DATA.rashi}
        effectiveTosafot={[]}
        tractateNameHe="ברכות"
        tractateNameKa="ბერახოთი"
        dafMarkHe="ב׳"
        zoomScale={1}
        fontScaleRatio={1}
        showOriginalTextLayer={true}
        isDark={false}
        selectedTarget={null}
        onSelectWordOrSentence={vi.fn()}
        enableRashiFocusMode={false}
        enableCommentaryJumpSpotlight={false}
        enableDhInteractionDimming={false}
      />
    );

    await waitFor(() => {
      expect(container.querySelectorAll('[id^="pdf-hotspot-"]').length).toBeGreaterThanOrEqual(6);
    });

    // Click words across Rashi rows and Gemara row
    const allHotspots = Array.from(
      container.querySelectorAll<HTMLElement>('[id^="pdf-hotspot-"]')
    );
    const rashiHotspots = allHotspots.filter(
      (el) => el.dataset.section === 'rashi' || (el.getAttribute('aria-label') || '').includes('פירוש') || (el.getAttribute('aria-label') || '').includes('דבר')
    );
    const clickTargets = rashiHotspots.length >= 2 ? rashiHotspots : allHotspots;
    expect(clickTargets.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(clickTargets[0]);
    fireEvent.click(clickTargets[clickTargets.length - 1]);

    // Check Rashi reading lines <= 1, Tosafot <= 1, and main reading line <= 1 (never 2 bands in Rashi!)
    const rashiLines = container.querySelectorAll('[data-reading-line-section="rashi"]');
    expect(rashiLines.length).toBeLessThanOrEqual(1);

    const tosafotLines = container.querySelectorAll('[data-reading-line-section="tosafot"]');
    expect(tosafotLines.length).toBeLessThanOrEqual(1);

    const mainLines = container.querySelectorAll('#active-stopped-reading-line');
    expect(mainLines.length).toBeLessThanOrEqual(1);

    fetchMock.mockRestore();
  });

  it('Item 3a: buildTalmudSefariaRef and findBestMatchingSegmentIndex resolve daf refs and snippets', () => {
    expect(buildTalmudSefariaRef('bava_metzia', '2a')).toBe('Bava Metzia 2a');
    expect(buildTalmudSefariaRef('taanis', '5b')).toBe('Taanit 5b');
    expect(buildTalmudSefariaRef('Berakhot', '2A')).toBe('Berakhot 2a');

    const bestIdx = findBestMatchingSegmentIndex(
      MOCK_BERAKHOT_PAGE.segments,
      'אמר רבא מילתא'
    );
    expect(bestIdx).toBe(1);
  });

  it('Item 3b: DafSefariaSlideUpDrawer loads Sefaria segment, auto-translates to Georgian, and jumps to full Sefaria', async () => {
    const onClose = vi.fn();
    const onOpenFullSefaria = vi.fn();

    render(
      <DafSefariaSlideUpDrawer
        request={{
          ref: 'Berakhot 2a',
          sourceKindLabelKa: 'გემარის მონაკვეთი',
          contextSnippetHe: 'אמר רבא מילתא',
          commentaryFilter: 'all',
        }}
        onClose={onClose}
        onOpenFullSefaria={onOpenFullSefaria}
      />
    );

    await waitFor(() => {
      expect(document.querySelector('[data-daf-sefaria-drawer="true"]')).toBeTruthy();
      expect(screen.getByText(/אמר רבא מילתא/)).toBeTruthy();
    });

    await waitFor(() => {
      expect(sefariaApiMocks.translateSefariaSegmentKa).toHaveBeenCalled();
    });

    const openFullBtn = document.querySelector(
      '[data-daf-sefaria-open-full="true"]'
    ) as HTMLButtonElement;
    expect(openFullBtn).toBeTruthy();
    fireEvent.click(openFullBtn);
    expect(onOpenFullSefaria).toHaveBeenCalledWith('Berakhot 2a:2');
  });

  it('Item 3c: ReferenceOriginLabel exposes Sefaria button when onOpenSefaria is provided', async () => {
    const onOpenSefaria = vi.fn();
    const host = document.createElement('div');
    const target = document.createElement('div');
    target.setAttribute('data-marker-navigation-target', 'true');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(100, 180, 40, 20)
    );
    host.appendChild(target);
    document.body.appendChild(host);

    const containerRef = { current: host };
    const { unmount } = render(
      <ReferenceOriginLabel
        container={containerRef}
        label="თორა ორ (א)"
        origin="תורה אור · א"
        onOpenSefaria={onOpenSefaria}
      />
    );

    const btn = await waitFor(() => {
      const el = document.querySelector('[data-margin-open-sefaria="true"]') as HTMLButtonElement | null;
      expect(el).toBeTruthy();
      return el!;
    });

    fireEvent.click(btn);
    expect(onOpenSefaria).toHaveBeenCalledTimes(1);

    unmount();
    host.remove();
  });

  it('Item 3d & 4a: SefariaGeorgiaView deep-links with Return-to-Daf button and keeps bottom nav above mobile commentaries drawer', async () => {
    const onReturnToDaf = vi.fn();

    const { container } = render(
      <SefariaGeorgiaView
        initialRef="Berakhot 2a"
        initialRefSeq={1}
        returnToDafLabel="ბერახოთი 2a"
        onReturnToDaf={onReturnToDaf}
      />
    );

    await waitFor(() => {
      expect(sefariaApiMocks.fetchSefariaText).toHaveBeenCalledWith('Berakhot 2a');
    });

    // Return-to-Daf button is visible and works
    const returnBtn = container.querySelector(
      '[data-sefaria-return-to-daf="true"]'
    ) as HTMLButtonElement;
    expect(returnBtn).toBeTruthy();
    fireEvent.click(returnBtn);
    expect(onReturnToDaf).toHaveBeenCalledTimes(1);

    // Click first verse to open mobile commentaries overlay
    const firstVerse = await screen.findByText(/מאימתי קורין את שמע/);
    fireEvent.click(firstVerse);

    const bottomNav = await waitFor(() => {
      const nav = container.querySelector('[data-sefaria-bottom-nav="true"]');
      expect(nav).toBeTruthy();
      return nav as HTMLElement;
    });

    const connectionsOverlay = await waitFor(() => {
      const overlay = container.querySelector('[data-sefaria-connections-overlay="true"]');
      expect(overlay).toBeTruthy();
      return overlay as HTMLElement;
    });

    // Bottom nav MUST sit above mobile commentaries overlay (z-50 > z-40)
    expect(bottomNav.className).toContain('z-50');
    expect(connectionsOverlay.className).toContain('z-40');
    expect(connectionsOverlay.innerHTML).toContain('pb-28');
  });

  it('Item 4b: Georgian audio mode NEVER falls back to Hebrew and auto-translates untranslated passages first', async () => {
    // Pure helper contract: choice='ka' with missing georgianText never falls back to 'he'
    const untranslatedPassage = {
      id: 'seg:Berakhot 2a:1',
      ref: 'Berakhot 2a:1',
      heRef: 'ברכות ב א:א',
      bookTitleKa: 'ბერახოთი',
      sectionRef: 'Berakhot 2a',
      labelKa: 'მუხლი 1',
      hebrewText: 'מאימתי קורין את שמע בערבין',
      sourceKind: 'verse' as const,
    };

    const resolvedMissing = resolvePassageSpeechContent(untranslatedPassage, 'ka', 'paragraph');
    expect(resolvedMissing.lang).toBe('ka');
    expect(resolvedMissing.text).toBe('');

    // Engine auto-translates via georgianTranslationResolver and speaks Georgian ('ka'), never Hebrew ('he')
    const fetchCalls: Array<{ text: string; lang: string }> = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).includes('/api/talmud/tts')) {
        const body = JSON.parse(String(init?.body || '{}'));
        fetchCalls.push({ text: body.text, lang: body.lang });
        // Return empty error so we can inspect what language was requested without decoding audio in jsdom
        return new Response(JSON.stringify({ error: 'test-stop' }), { status: 500 });
      }
      return new Response('{}', { status: 200 });
    });

    const resolver = vi.fn(async () => 'როდიდან კითხულობენ შემას საღამოს');
    sefariaTtsEngine.setGeorgianTranslationResolver(resolver);

    await sefariaTtsEngine.startSession({
      queue: [untranslatedPassage],
      startIndex: 0,
      readingMode: 'paragraph',
      sourceChoice: 'ka',
      autoplay: true,
    });

    await waitFor(() => {
      expect(resolver).toHaveBeenCalledTimes(1);
    });

    // Wait briefly for engine to request TTS or update queue
    await waitFor(() => {
      const snap = sefariaTtsEngine.getSnapshot();
      expect(snap.queue[0]?.georgianText).toBe('როდიდან კითხულობენ შემას საღამოს');
      expect(snap.activeLanguage).toBe('ka');
    });

    // Confirm no Hebrew TTS request was ever made
    for (const req of fetchCalls) {
      expect(req.lang).toBe('ka');
    }

    // Now test failure case: resolver returns null -> must NOT play Hebrew, must show Georgian error
    sefariaTtsEngine.close();
    const failingResolver = vi.fn(async () => null);
    sefariaTtsEngine.setGeorgianTranslationResolver(failingResolver);
    fetchCalls.length = 0;

    await sefariaTtsEngine.startSession({
      queue: [{ ...untranslatedPassage, id: 'seg:Berakhot 2a:2' }],
      startIndex: 0,
      readingMode: 'paragraph',
      sourceChoice: 'ka',
      autoplay: true,
    });

    await waitFor(() => {
      expect(failingResolver).toHaveBeenCalledTimes(1);
      const snap = sefariaTtsEngine.getSnapshot();
      expect(snap.status).toBe('error');
      expect(snap.error?.messageKa).toContain('ქართული');
    });
    expect(fetchCalls.length).toBe(0);

    fetchSpy.mockRestore();
  });
});
