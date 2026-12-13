import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DafPageData } from '../talmud/types/talmud';
import { assignPrintedSections, type StreamRun } from '../talmud/utils/vilnaCommentaryStreams';
import {
  buildDibburHamatchilLinks,
  extractDibburim,
  wordsMatch,
  type DhHotspotLike,
} from '../talmud/utils/dibburHamatchilMatcher';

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

vi.mock('../talmud/utils/dafPdfCache', () => ({
  readCachedDafPdf: vi.fn(async () => null),
  writeCachedDafPdf: vi.fn(async () => {}),
  readDafRender: vi.fn(async () => null),
  writeDafRender: vi.fn(async () => {}),
  dafRenderCacheKey: vi.fn(() => 'test-render-key-blue-menu'),
}));

const BLUE_CITATION_PDF_ITEMS = [
  // Left & right margin anchors so gutters match a Vilna scan
  { str: 'סימן', transform: [8, 0, 0, 8, 30, 550], width: 20, height: 8, fontName: 'm_font' },
  { str: 'אות', transform: [8, 0, 0, 8, 540, 550], width: 18, height: 8, fontName: 'm_font' },
  // Gemara main row
  { str: 'דאמר', transform: [14, 0, 0, 14, 310, 550], width: 28, height: 14, fontName: 'g_body' },
  { str: 'מר', transform: [14, 0, 0, 14, 282, 550], width: 18, height: 14, fontName: 'g_body' },
  { str: 'מת', transform: [14, 0, 0, 14, 258, 550], width: 18, height: 14, fontName: 'g_body' },
  // Rashi row with cross-daf blue citation: במועד קטן (דף כח.)
  { str: 'והאמר', transform: [10, 0, 0, 10, 456, 550], width: 24, height: 10, fontName: 'r_dh' },
  { str: 'מר.', transform: [10, 0, 0, 10, 434, 550], width: 16, height: 10, fontName: 'r_dh' },
  { str: 'במועד', transform: [10, 0, 0, 10, 456, 520], width: 24, height: 10, fontName: 'r_body' },
  { str: 'קטן', transform: [10, 0, 0, 10, 430, 520], width: 18, height: 10, fontName: 'r_body' },
  { str: '(דף כח.)', transform: [9, 0, 0, 9, 390, 520], width: 32, height: 9, fontName: 'r_body' },
  { str: 'זו:', transform: [10, 0, 0, 10, 368, 520], width: 14, height: 10, fontName: 'r_body' },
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
          getTextContent: vi.fn(async () => ({ items: BLUE_CITATION_PDF_ITEMS })),
        })),
      }),
      destroy: vi.fn(),
    })),
  };
});

import { VilnaPdfInteractiveViewer } from '../talmud/components/VilnaPdfInteractiveViewer';
import { FloatingSourceDafNoteWindow } from '../talmud/components/FloatingSourceDafNoteWindow';

const RASHI_BODY = 'F_RASHI_BODY';
const RASHI_DH = 'F_RASHI_DH';
const TOS_DH = 'F_TOS_DH';
const MAIN_FONT = 'F_MAIN';

function makeWord(
  id: string,
  word: string,
  section: string,
  row: number,
  col: number,
  opts: Partial<DhHotspotLike> = {}
): DhHotspotLike {
  const colRight = section === 'rashi' ? 92 : section === 'tosafot' ? 36 : 68;
  return {
    id,
    word,
    section,
    rowId: `${section}-r${row}`,
    leftPct: colRight - col * 4,
    topPct: 10 + row * 3,
    widthPct: 3.4,
    heightPct: 2,
    glyphH: section === 'mishnah' || section === 'gemara' ? 13.7 : 11.2,
    font:
      section === 'mishnah' || section === 'gemara'
        ? MAIN_FONT
        : section === 'rashi'
          ? RASHI_BODY
          : RASHI_BODY,
    ...opts,
  };
}

function rowWords(
  prefix: string,
  section: string,
  row: number,
  specs: Array<string | [string, (string | undefined)?, ('.' | ':' | undefined)?, Partial<DhHotspotLike>?]>
): DhHotspotLike[] {
  return specs.map((spec, col) => {
    if (typeof spec === 'string') {
      return makeWord(`${prefix}-${row}-${col}`, spec, section, row, col);
    }
    const [word, font, stopAfter, extra] = spec;
    return makeWord(`${prefix}-${row}-${col}`, word, section, row, col, {
      ...(font ? { font } : {}),
      ...(stopAfter ? { stopAfter } : {}),
      ...(extra || {}),
    });
  });
}

describe('Vilna PDF Dibbur HaMatchil & Blue Citation Fixes (6 user items)', () => {
  // Item 1: Shabbat 2a ornate Mishnah box יציאות
  describe('Item 1: Shabbat 2a tall ornate Mishnah opening box (יציאות)', () => {
    it('keeps tall Mishnah box + trailing small marker inside mishnah instead of Tosafot', () => {
      const runs: StreamRun[] = [
        // Rashi stream
        { section: 'gemara', pdfH: 13.9, font: 'F_RDH', str: 'יציאות', topPct: 5, mainSection: 'mishnah' },
        { section: 'gemara', pdfH: 11.4, font: 'F_RDH', str: 'השבת.', topPct: 5, mainSection: 'mishnah' },
        { section: 'gemara', pdfH: 11.2, font: 'F_BODY', str: 'הוצאות מרשות לרשות האמורות לשבת ובגמרא מפרש דהכנסות נמי קא קרי יציאות', topPct: 6, mainSection: 'mishnah' },
        // Tosafot stream with enlarged initial
        { section: 'gemara', pdfH: 16.3, font: 'F_TDH', str: 'יציאות', topPct: 5, mainSection: 'mishnah' },
        { section: 'gemara', pdfH: 11.9, font: 'F_TDH', str: 'השבת שתים שהן ארבע.', topPct: 5, mainSection: 'mishnah' },
        { section: 'gemara', pdfH: 11.2, font: 'F_BODY', str: 'הקשה ריב"א דהני הוצאות שבת היה לו לשנות גבי אבות מלאכות אחר פרק כלל גדול', topPct: 6, mainSection: 'mishnah' },
        { section: 'gemara', pdfH: 10.7, font: 'F_BODY', str: 'ידיעות', topPct: 48, mainSection: 'gemara' },
        // Main text opening: 34.8pt ornate box -> 7.4pt small Masoret marker -> 13.7pt Mishnah body
        { section: 'gemara', pdfH: 34.8, font: 'F_BOX', str: 'יציאות', topPct: 12, mainSection: 'mishnah' },
        { section: 'gemara', pdfH: 7.4, font: 'F_SM', str: 'א)', topPct: 19, mainSection: 'mishnah' },
        { section: 'gemara', pdfH: 13.7, font: 'F_MAIN', str: 'השבת שתים שהן ארבע בפנים ושתים שהן ארבע בחוץ כיצד העני עומד בחוץ', topPct: 19, mainSection: 'mishnah' },
      ];

      assignPrintedSections(runs);

      const yetsiotBox = runs.find((r) => r.pdfH === 34.8);
      const smallMarker = runs.find((r) => r.str === 'א)');
      expect(yetsiotBox?.section).toBe('mishnah');
      expect(smallMarker?.section).toBe('mishnah');
    });

    it('links ornate Mishnah box יציאות to both Rashi and Tosafot with splitWord=true', () => {
      const hotspots: DhHotspotLike[] = [
        // Main Mishnah
        makeWord('m-box', 'יציאות', 'mishnah', 0, 0, { glyphH: 34.8, font: 'F_BOX' }),
        ...rowWords('m', 'mishnah', 1, ['השבת', 'שתים', 'שהן', 'ארבע', 'בפנים']),
        // Rashi: יציאות השבת. ... :
        ...rowWords('r', 'rashi', 0, [
          ['יציאות', RASHI_DH, undefined, { glyphH: 13.9 }],
          ['השבת', RASHI_DH, '.'],
          ['הוצאות', RASHI_BODY],
          ['מרשות', RASHI_BODY, ':'],
        ]),
        // Tosafot: יציאות השבת. ... :
        ...rowWords('t', 'tosafot', 0, [
          ['יציאות', TOS_DH, undefined, { glyphH: 16.3 }],
          ['השבת', TOS_DH, '.'],
          ['הקשה', RASHI_BODY],
          ['ריב"א', RASHI_BODY, ':'],
        ]),
      ];

      const { roles } = buildDibburHamatchilLinks(hotspots);
      const boxRole = roles.get('m-box');
      expect(boxRole?.rashi).toBeDefined();
      expect(boxRole?.tosafot).toBeDefined();
      expect(boxRole?.splitWord).toBe(true);
    });
  });

  // Item 2: Blue cross-daf citations open quick-choice menu (Vilna daf vs Sefaria)
  describe('Item 2: Blue cross-daf citations quick-choice menu (Vilna vs Sefaria)', () => {
    const sampleDaf: DafPageData = {
      tractateId: 'Taanit',
      dafId: '5b',
      dafNumberHe: 'ה׳',
      amudHe: 'ע״ב',
      mishnah: [],
      gemara: [
        {
          id: 'g-1',
          source: 'gemara',
          hebrewText: 'דאמר מר מת',
          translationKa: 'რადგან თქვა მასწავლებელმა',
          explanationKa: 'განმარტება',
        },
      ],
      rashi: [
        {
          id: 'r-1',
          source: 'rashi',
          dibburHamatchil: 'והאמר מר',
          hebrewText: 'והאמר מר. במועד קטן (דף כח.) זו:',
          translationKa: 'და განა თქვა მასწავლებელმა',
          explanationKa: 'რაშის განმარტება',
        },
      ],
      tosafot: [],
      masoretHaShas: [],
      einMishpat: [],
      torahOr: [],
    };

    beforeEach(() => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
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
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('directly opens the cited-daf floating window on cross-daf blue citation click without an intermediate menu', async () => {
      const onNavigateToCitation = vi.fn();
      const { container } = render(
        <VilnaPdfInteractiveViewer
          dafData={sampleDaf}
          effectiveMishnah={[]}
          effectiveGemara={sampleDaf.gemara}
          effectiveRashi={sampleDaf.rashi}
          effectiveTosafot={[]}
          tractateNameHe="תענית"
          tractateNameKa="თაანითი"
          dafMarkHe="ה׳"
          fontScaleRatio={1}
          isDark={false}
          selectedTarget={null}
          onSelectWordOrSentence={vi.fn()}
          onNavigateToCitation={onNavigateToCitation}
          enableRashiFocusMode={false}
          enableCommentaryJumpSpotlight={false}
          enableDhInteractionDimming={false}
        />
      );

      // Wait for the blue citation hotspot for (דף כח.) to render
      let citBtn: HTMLElement | null = null;
      await waitFor(() => {
        const buttons = Array.from(container.querySelectorAll('[role="button"]')) as HTMLElement[];
        citBtn =
          buttons.find((b) => (b.getAttribute('aria-label') || '').includes('כח')) || null;
        expect(citBtn).not.toBeNull();
      });

      // Clicking the blue citation directly invokes onNavigateToCitation with no intermediate popup menu
      fireEvent.click(citBtn!);
      expect(document.querySelector('[data-blue-citation-menu="true"]')).toBeNull();
      expect(onNavigateToCitation).toHaveBeenCalledTimes(1);
      expect(onNavigateToCitation).toHaveBeenCalledWith(
        expect.any(String),
        '28a',
        expect.stringContaining('כח'),
        expect.objectContaining({
          fromPdfRowId: expect.any(String),
        })
      );
    });

    it('shows authentic Berakhot 54b text (never Berakhot 2a Mishnah) in Text tab and opens Sefaria from the floating window', async () => {
      const sefariaEvents: CustomEvent[] = [];
      const handleSefariaEvent = (e: Event) => sefariaEvents.push(e as CustomEvent);
      window.addEventListener('talmud-open-sefaria-drawer', handleSefariaEvent);

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('sefaria.org/api/texts/Berakhot.54b')) {
          return new Response(
            JSON.stringify({
              he: [
                'עוג מלך הבשן עקר הר בן שלש פרסאות',
                'עשו מערות ונכנסו בהן אמרו לכשיבואו ישראל לכאן נהרגם',
              ],
              text: [
                'Og king of Bashan uprooted a mountain of three parasangs',
                'They made caves and hid inside them',
              ],
              commentary: [
                {
                  collectiveTitle: { en: 'Rashi' },
                  anchorText: 'עשו מערות',
                  he: 'האמוריים נחבאו במערות של ארנון',
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        });
      });

      try {
        render(
          <FloatingSourceDafNoteWindow
            request={{
              tractateId: 'Berakhot',
              dafId: '54b',
              citeHe: 'ברכות נ״ד:',
              snippetHe: 'עשו מערות ונכנסו בהן',
            }}
            onClose={vi.fn()}
            onSelectWordOrSentence={vi.fn()}
            isDark={false}
          />
        );

        // Switch floating cited-daf window to "ტექსტი" tab
        const textTab = await waitFor(() => {
          const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(
            (el) => el.textContent?.trim() === 'ტექსტი'
          );
          expect(tab).toBeDefined();
          return tab as HTMLElement;
        });
        fireEvent.click(textTab);

        // Must show authentic Berakhot 54b text and NEVER Berakhot 2a's "מאימתי קורין את שמע"
        await waitFor(() => {
          expect(document.body.textContent).toContain('עוג מלך הבשן');
          expect(document.body.textContent).toContain('עשו מערות ונכנסו בהן');
        });
        expect(document.body.textContent).not.toContain('קורין את שמע');
        expect(document.body.textContent).not.toContain('קוֹרִין אֶת שְׁמַע');
        expect(document.body.textContent).not.toContain(
          'ამ დაფის ორიგინალი გვერდი აპლიკაციაში არ არის'
        );

        // Clicking "სეფარია" in the floating cited-daf window opens Sefaria for Berakhot 54b
        const sefariaBtn = document.querySelector(
          '[data-cited-window-sefaria="true"]'
        ) as HTMLButtonElement | null;
        expect(sefariaBtn).not.toBeNull();
        fireEvent.click(sefariaBtn!);
        expect(sefariaEvents.length).toBe(1);
        expect(sefariaEvents[0]?.detail?.ref).toBe('Berakhot 54b');
      } finally {
        window.removeEventListener('talmud-open-sefaria-drawer', handleSefariaEvent);
      }
    });
  });

  // Item 3: Shabbat 2a sub-phrase binding + Hebrew numeral matching
  describe("Item 3: Shabbat 2a sub-phrase binding (שהן ארבע.) & numeral matching (ד' ↔ ארבע)", () => {
    it("binds Rashi's שהן ארבע. inside line 1's preceding DH, and ושתים שהן ד' בחוץ. to line 2", () => {
      const hotspots: DhHotspotLike[] = [
        // Main text: line 1 (Mishnah), line 2 (Mishnah), line 5 (Gemara bottom)
        ...rowWords('m1', 'mishnah', 1, ['השבת', 'שתים', 'שהן', 'ארבע', 'בפנים', 'ושתים']),
        ...rowWords('m2', 'mishnah', 2, ['שהן', 'ארבע', 'בחוץ', 'כיצד', 'העני']),
        ...rowWords('g5', 'gemara', 5, ['תנן', 'התם', 'שבועות', 'שתים', 'שהן', 'ארבע']),
        // Rashi DH 0: שתים שהן ארבע בפנים.
        ...rowWords('r0', 'rashi', 0, [
          ['שתים', RASHI_DH],
          ['שהן', RASHI_DH],
          ['ארבע', RASHI_DH],
          ['בפנים', RASHI_DH, '.'],
          ['לאותן', RASHI_BODY],
          ['העומדים', RASHI_BODY, ':'],
        ]),
        // Rashi DH 1: שהן ארבע. (strict sub-phrase clarifying line 1's DH)
        ...rowWords('r1', 'rashi', 1, [
          ['שהן', RASHI_DH],
          ['ארבע', RASHI_DH, '.'],
          ['מדבריהם', RASHI_BODY],
          ['הוסיפו', RASHI_BODY, ':'],
        ]),
        // Rashi DH 2: ושתים שהן ד' בחוץ. (numeral ד' ↔ ארבע on line 2)
        ...rowWords('r2', 'rashi', 2, [
          ['ושתים', RASHI_DH],
          ['שהן', RASHI_DH],
          ["ד'", RASHI_DH, undefined, { quoteAfter: "'" }],
          ['בחוץ', RASHI_DH, '.'],
          ['שתים', RASHI_BODY],
          ['מן', RASHI_BODY, ':'],
        ]),
        // Rashi DH 3 (later in Gemara): שבועות שתים.
        ...rowWords('r3', 'rashi', 4, [
          ['שבועות', RASHI_DH],
          ['שתים', RASHI_DH, '.'],
          ['שבועות', RASHI_BODY],
          ['של', RASHI_BODY, ':'],
        ]),
        // Rashi DH 4 (Gemara bottom): שהן ארבע.
        ...rowWords('r4', 'rashi', 5, [
          ['שהן', RASHI_DH],
          ['ארבע', RASHI_DH, '.'],
          ['יש', RASHI_BODY],
          ['לך', RASHI_BODY, ':'],
        ]),
      ];

      const { links, roles } = buildDibburHamatchilLinks(hotspots);
      const rashiLinks = links.filter((l) => l.commentator === 'rashi');
      expect(rashiLinks).toHaveLength(5);

      // DH 0: שתים שהן ארבע בפנים. -> line 1
      expect(rashiLinks[0]?.mainIds).toEqual(['m1-1-1', 'm1-1-2', 'm1-1-3', 'm1-1-4']);
      // DH 1: שהן ארבע. -> line 1's שהן ארבע (NOT line 2!)
      expect(rashiLinks[1]?.mainIds).toEqual(['m1-1-2', 'm1-1-3']);
      // Tap roles on line 1: שהן/ארבע jump to sub-phrase DH 1, while שתים/בפנים stay on DH 0
      expect(roles.get('m1-1-1')?.rashi).toBe(rashiLinks[0]?.key);
      expect(roles.get('m1-1-2')?.rashi).toBe(rashiLinks[1]?.key);
      expect(roles.get('m1-1-3')?.rashi).toBe(rashiLinks[1]?.key);
      expect(roles.get('m1-1-4')?.rashi).toBe(rashiLinks[0]?.key);

      // DH 2: ושתים שהן ד' בחוץ. -> line 1's ושתים + line 2's שהן ארבע בחוץ (NOT Gemara bottom!)
      expect(rashiLinks[2]?.mainIds).toEqual(['m1-1-5', 'm2-2-0', 'm2-2-1', 'm2-2-2']);

      // DH 4: Gemara bottom שהן ארבע. -> Gemara line 5
      expect(rashiLinks[4]?.mainIds).toEqual(['g5-5-4', 'g5-5-5']);
    });

    it('still binds identical consecutive DH repeats to separate occurrences (never a strict sub-span)', () => {
      const hotspots: DhHotspotLike[] = [
        ...rowWords('g', 'gemara', 1, ['אמר', 'מר', 'רישא', 'אמר', 'מר', 'סיפא']),
        ...rowWords('r0', 'rashi', 0, [
          ['אמר', RASHI_DH],
          ['מר', RASHI_DH, '.'],
          ['פירוש', RASHI_BODY, ':'],
        ]),
        ...rowWords('r1', 'rashi', 1, [
          ['אמר', RASHI_DH],
          ['מר', RASHI_DH, '.'],
          ['פירוש', RASHI_BODY, ':'],
        ]),
      ];

      const { links } = buildDibburHamatchilLinks(hotspots);
      expect(links).toHaveLength(2);
      expect(links[0]?.mainIds).toEqual(['g-1-0', 'g-1-1']);
      expect(links[1]?.mainIds).toEqual(['g-1-3', 'g-1-4']);
    });
  });

  // Item 4: Taanit 6a strict chronological bracket for ת"ל בעתו.
  describe('Item 4: Taanit 6a strict chronological bracket (ת"ל בעתו.)', () => {
    it('binds ת"ל בעתו. to the 1st in-bracket occurrence even when Rashi body mentions words from the 2nd occurrence', () => {
      const hotspots: DhHotspotLike[] = [
        // Main text with 1st ת"ל בעתו, then דבר שמל, then 2nd ת"ל בעתו surrounded by בכסליו / יורה ומלקוש
        ...rowWords('g1', 'gemara', 1, ['או', 'אינו', 'אלא', 'יורה', 'בתשרי', 'ומלקוש', 'באייר', 'ת"ל', 'בעתו']),
        ...rowWords('g2', 'gemara', 2, ['אמר', 'שמואל', 'דבר', 'שמל', 'קשיותיהן']),
        ...rowWords('g3', 'gemara', 3, ['או', 'אינו', 'אלא', 'בכסליו', 'ת"ל', 'בעתו', 'יורה', 'ומלקוש']),
        // Rashi DH 0: או אינו אלא יורה בתשרי ומלקוש באייר.
        ...rowWords('r0', 'rashi', 0, [
          ['או', RASHI_DH],
          ['אינו', RASHI_DH],
          ['אלא', RASHI_DH],
          ['יורה', RASHI_DH],
          ['בתשרי', RASHI_DH],
          ['ומלקוש', RASHI_DH],
          ['באייר', RASHI_DH, '.'],
          ['שיש', RASHI_BODY],
          ['עדין', RASHI_BODY, ':'],
        ]),
        // Rashi DH 1: ת"ל בעתו. — body mentions בכסליו, יורה, ומלקוש (distractors near 2nd occurrence!)
        ...rowWords('r1', 'rashi', 1, [
          ['ת"ל', RASHI_DH],
          ['בעתו', RASHI_DH, '.'],
          ['בכסליו', RASHI_BODY],
          ['יורה', RASHI_BODY],
          ['ומלקוש', RASHI_BODY, ':'],
        ]),
        // Rashi DH 2: דבר שמל.
        ...rowWords('r2', 'rashi', 2, [
          ['דבר', RASHI_DH],
          ['שמל', RASHI_DH, '.'],
          ['קשיותן', RASHI_BODY, ':'],
        ]),
      ];

      const { links } = buildDibburHamatchilLinks(hotspots);
      const talmudLomarLink = links.find((l) => l.dhIds.includes('r1-1-0'));
      expect(talmudLomarLink).toBeDefined();
      // Must bind to 1st ת"ל בעתו on g1 (before דבר שמל on g2), NOT 2nd on g3!
      expect(talmudLomarLink!.mainIds).toEqual(['g1-1-7', 'g1-1-8']);
    });
  });

  // Item 5: Taanit 2a Tosafot מאימתי. binds to Mishnah ornate box (green + burgundy)
  describe('Item 5: Taanit 2a Mishnah ornate box מאימתי gets both Rashi and Tosafot', () => {
    it('keeps Tosafot opening מאימתי. inside (-1, nextBound) so it binds to Mishnah box מאימתי', () => {
      const hotspots: DhHotspotLike[] = [
        // Mishnah ornate box מאימתי + body
        makeWord('m-box', 'מאימתי', 'mishnah', 0, 0, { glyphH: 34.0, font: 'F_BOX' }),
        ...rowWords('m1', 'mishnah', 1, ['מזכירין', 'גבורות', 'גשמים']),
        // Gemara: תנא היכא קאי ... וליתני מאימתי מזכירין
        ...rowWords('g2', 'gemara', 2, ['תנא', 'היכא', 'קאי', 'דקתני', 'מאימתי']),
        ...rowWords('g4', 'gemara', 4, ['וליתני', 'מאימתי', 'מזכירין', 'גשמים']),
        // Rashi DH 0: מאימתי מזכירין.
        ...rowWords('r0', 'rashi', 0, [
          ['מאימתי', RASHI_DH],
          ['מזכירין', RASHI_DH, '.'],
          ['פירוש', RASHI_BODY, ':'],
        ]),
        // Tosafot DH 0: מאימתי. (body mentions מזכירין גשמים — same words as later Gemara!)
        ...rowWords('t0', 'tosafot', 0, [
          ['מאימתי', TOS_DH, '.'],
          ['מזכירין', RASHI_BODY],
          ['גשמים', RASHI_BODY, ':'],
        ]),
        // Tosafot DH 1: תנא היכא קאי. (establishes nextBound before later Gemara מאימתי)
        ...rowWords('t1', 'tosafot', 1, [
          ['תנא', TOS_DH],
          ['היכא', TOS_DH],
          ['קאי', TOS_DH, '.'],
          ['כלומר', RASHI_BODY, ':'],
        ]),
      ];

      const { links, roles } = buildDibburHamatchilLinks(hotspots);
      const tosFirst = links.find((l) => l.commentator === 'tosafot' && l.dhIds.includes('t0-0-0'));
      expect(tosFirst?.mainIds).toEqual(['m-box']);
      const boxRole = roles.get('m-box');
      expect(boxRole?.rashi).toBeDefined();
      expect(boxRole?.tosafot).toBeDefined();
      expect(boxRole?.splitWord).toBe(true);
    });
  });

  // Item 6: Taanit 5b clause-prefix matching + strict period-only DH closing
  describe("Item 6: Taanit 5b clause-prefix matching (והאמר ↔ דאמר) & strict period-only DH termination", () => {
    it('matches Aramaic/Hebrew clause-prefix variants without allowing false noun/verb collisions', () => {
      expect(wordsMatch('והאמר', 'דאמר')).toBe(true);
      expect(wordsMatch('וכדאמר', 'דאמר')).toBe(true);
      expect(wordsMatch('דכתיב', 'וכתיב')).toBe(true);
      expect(wordsMatch('מזכיר', 'להזכיר')).toBe(false);
      expect(wordsMatch('בבית', 'לבית')).toBe(false);
      expect(wordsMatch('דבר', 'כבר')).toBe(false);
    });

    it('links Rashi והאמר מר. to Gemara דאמר מר', () => {
      const hotspots: DhHotspotLike[] = [
        ...rowWords('g', 'gemara', 1, ['שמואל', 'וזה', 'דאמר', 'מר', 'מת']),
        ...rowWords('r', 'rashi', 0, [
          ['והאמר', RASHI_DH],
          ['מר', RASHI_DH, '.'],
          ['במועד', RASHI_BODY],
          ['קטן', RASHI_BODY, ':'],
        ]),
      ];

      const { links } = buildDibburHamatchilLinks(hotspots);
      expect(links).toHaveLength(1);
      expect(links[0]?.mainIds).toEqual(['g-1-2', 'g-1-3']);
    });

    it("never treats dotless וגו' or וכו' as a DH closer, while still accepting printed periods", () => {
      const hotspots: DhHotspotLike[] = [
        // Entry 1: valid DH with period, closed by colon
        ...rowWords('r0', 'rashi', 0, [
          ['והאמר', RASHI_DH],
          ['מר', RASHI_DH, '.'],
          ['אסכרה', RASHI_BODY, ':'],
        ]),
        // Entry 2: starts after ":" and ends with dotless וגו' -> NOT a DH!
        ...rowWords('r1', 'rashi', 1, [
          ['ימיו', RASHI_BODY],
          ['של', RASHI_BODY],
          ['שמואל', RASHI_BODY],
          ['עד', RASHI_BODY],
          ['יגמל', RASHI_BODY],
          ['הנער', RASHI_BODY],
          ["וגו'", RASHI_BODY],
          ['לשיצירי"ר', RASHI_BODY],
          ['בלע"ז', RASHI_BODY, ':'],
        ]),
        // Entry 3: starts after ":" and has dotless וכו' -> NOT a DH!
        ...rowWords('r2', 'rashi', 2, [
          ['עוד', RASHI_BODY],
          ['מילתא', RASHI_BODY],
          ["וכו'", RASHI_BODY],
          ['המשך', RASHI_BODY, ':'],
        ]),
        // Entry 4: ends with וכו'. (has an explicit printed period!) -> VALID DH!
        ...rowWords('r3', 'rashi', 3, [
          ['שקלתני', RASHI_DH],
          ["וכו'", RASHI_DH, '.'],
          ['שוין', RASHI_BODY, ':'],
        ]),
      ];

      const dhs = extractDibburim(hotspots);
      const dhWords = dhs.map((d) => d.words.map((w) => w.word).join(' '));
      expect(dhWords).toEqual(['והאמר מר', "שקלתני וכו'"]);
    });
  });
});
