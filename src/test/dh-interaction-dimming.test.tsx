import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsModal } from "../talmud/components/SettingsModal";
import { loadAppSettings } from "../talmud/utils/appPreferences";
import type { DafPageData } from "../talmud/types/talmud";

// Mock asset JSONs and heavy sub-modules so SettingsModal + VilnaPdfInteractiveViewer mount cleanly in jsdom
vi.mock("@/assets/talmud-source.zip.asset.json", () => ({ default: { url: "", size: 0 } }));
vi.mock("@/assets/talmud-project.zip.asset.json", () => ({ default: { url: "", size: 0 } }));

vi.mock("../talmud/utils/dafPdfCache", () => ({
  readCachedDafPdf: vi.fn(async () => null),
  writeCachedDafPdf: vi.fn(async () => {}),
  readDafRender: vi.fn(async () => null),
  writeDafRender: vi.fn(async () => {}),
  dafRenderCacheKey: vi.fn(() => "test-render-key"),
}));

if (typeof globalThis.DOMRect === "undefined") {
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

/**
 * Synthetic PDF.js page items in a symmetric 600pt Vilna folio:
 * - Outer margins at 5% (left) and 90% (right) -> margin gutters cleanly bound Rashi/Tosafot vs margin
 * - Gemara main column at 40%..55% (x: 240..330, body size 12)
 * - Rashi right column at 67%..78% (x: 400..470) with DH + ":" + body words
 */
const SYNTHETIC_PDF_ITEMS = [
  // Left & Right margin markers so findMarginGutters detects exact outer gutters (~18% and ~83%)
  { str: "סימן", transform: [8, 0, 0, 8, 30, 550], width: 20, height: 8, fontName: "m_font" },
  { str: "אות", transform: [8, 0, 0, 8, 540, 550], width: 18, height: 8, fontName: "m_font" },
  // Gemara main row at y=550 (topPct ~38.8% >= 31.2%, pdfH = 14 inside MAIN_MIN_H..MAIN_MAX_H [12.6..15.8])
  { str: "(א)", transform: [9, 0, 0, 9, 340, 550], width: 12, height: 9, fontName: "g_body" },
  { str: "אמר", transform: [14, 0, 0, 14, 310, 550], width: 22, height: 14, fontName: "g_body" },
  { str: "רבא", transform: [14, 0, 0, 14, 280, 550], width: 22, height: 14, fontName: "g_body" },
  { str: "מילתא", transform: [14, 0, 0, 14, 240, 550], width: 30, height: 14, fontName: "g_body" },
  // Rashi row 1 at y=550 (x: 390..472 => 65%..78.6%, pdfH = 10 commentary script)
  { str: "אמר", transform: [10, 0, 0, 10, 456, 550], width: 16, height: 10, fontName: "r_dh" },
  { str: "רבא.", transform: [10, 0, 0, 10, 436, 550], width: 16, height: 10, fontName: "r_dh" },
  { str: "פירוש", transform: [10, 0, 0, 10, 412, 550], width: 18, height: 10, fontName: "r_body" },
  { str: "טעמא:", transform: [10, 0, 0, 10, 390, 550], width: 18, height: 10, fontName: "r_body" },
  // Rashi row 2 at y=510 (non-DH continuation entry ending with ":")
  { str: "עוד", transform: [10, 0, 0, 10, 456, 510], width: 16, height: 10, fontName: "r_body" },
  { str: "דבר", transform: [10, 0, 0, 10, 434, 510], width: 16, height: 10, fontName: "r_body" },
  { str: "אחר:", transform: [10, 0, 0, 10, 410, 510], width: 18, height: 10, fontName: "r_body" },
];

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => {
  const makeViewport = (scale = 1) => ({
    width: 600 * scale,
    height: 900 * scale,
    scale,
    convertToViewportPoint: (x: number, y: number) => [x * scale, (900 - y) * scale],
  });
  return {
    version: "test",
    GlobalWorkerOptions: { workerSrc: "" },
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

import { VilnaPdfInteractiveViewer } from "../talmud/components/VilnaPdfInteractiveViewer";

const SYNTHETIC_DAF_DATA: DafPageData = {
  tractateId: "Berakhot",
  dafId: "2a",
  dafNumberHe: "ב׳",
  amudHe: "ע״א",
  mishnah: [],
  gemara: [
    {
      id: "g-1",
      source: "gemara",
      hebrewText: "אמר רבא מילתא",
      translationKa: "თქვა რავამ სიტყვა",
      explanationKa: "განმარტება",
    },
  ],
  rashi: [
    {
      id: "r-1",
      source: "rashi",
      dibburHamatchil: "אמר רבא",
      hebrewText: "אמר רבא. פירוש טעמא:",
      translationKa: "თქვა რავამ — მიზეზის განმარტება",
      explanationKa: "რაშის კომენტარი",
    },
  ],
  tosafot: [],
  masoretHaShas: [
    {
      id: "masoret-1",
      marker: "א",
      refHe: "ברכות דף ב ע״ב",
      refKa: "ბერახოთი 2ბ",
    },
  ],
  einMishpat: [],
};

describe("Rashi & Tosafot Dibbur HaMatchil interaction dimming switch", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("exposes enableDhInteractionDimming switch in SettingsModal and toggles setting cleanly", () => {
    const onUpdateSettings = vi.fn();
    const initial = loadAppSettings();
    expect(initial.enableDhInteractionDimming).toBe(false);

    render(
      <SettingsModal
        isOpen={true}
        onClose={vi.fn()}
        settings={initial}
        onUpdateSettings={onUpdateSettings}
        showAboveDaf={false}
        onToggleAboveDaf={vi.fn()}
        showBelowDaf={false}
        onToggleBelowDaf={vi.fn()}
        theme="parchment-day"
        onToggleTheme={vi.fn()}
        isDark={false}
      />,
    );

    const titleEl = screen.getByText("რაშისა და თოსაფოთის დიბურ ჰამათხილის ინტერაქცია");
    expect(titleEl).toBeInTheDocument();

    const switches = screen.getAllByRole("switch");
    const dhSwitch = switches[switches.length - 1]!;
    expect(dhSwitch).toHaveAttribute("aria-checked", "false");

    fireEvent.click(dhSwitch);
    expect(onUpdateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ enableDhInteractionDimming: true }),
    );
  });

  it("dims the rest of the daf ONLY when enableDhInteractionDimming is true and user taps/jumps via DH (never for non-DH body words or when OFF)", async () => {
    // Mock canvas 2D context for jsdom
    const fakeCtx = {
      fillStyle: "#fff",
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({
        data: new Uint8ClampedArray(64).fill(0),
      })),
      putImageData: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fakeCtx);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => cb(null));

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(pdfBytes, { status: 200, headers: { "Content-Type": "application/pdf" } }),
    );

    const baseProps = {
      dafData: SYNTHETIC_DAF_DATA,
      effectiveMishnah: [],
      effectiveGemara: SYNTHETIC_DAF_DATA.gemara,
      effectiveRashi: SYNTHETIC_DAF_DATA.rashi,
      effectiveTosafot: [],
      tractateNameHe: "ברכות",
      tractateNameKa: "ბერახოთი",
      dafMarkHe: "ב׳",
      zoomScale: 1,
      fontScaleRatio: 1,
      showOriginalTextLayer: true,
      isDark: false,
      selectedTarget: null,
      onSelectWordOrSentence: vi.fn(),
      enableRashiFocusMode: false,
      enableCommentaryJumpSpotlight: false,
      enableDhInteractionDimming: false,
    };

    const { rerender } = render(<VilnaPdfInteractiveViewer {...baseProps} />);

    await waitFor(() => {
      expect(document.querySelectorAll('[id^="pdf-hotspot-"]').length).toBeGreaterThanOrEqual(6);
    });

    const dhButtons = Array.from(
      document.querySelectorAll('[id^="pdf-hotspot-"][data-dibbur-link="true"]'),
    ) as HTMLElement[];
    expect(dhButtons.length).toBeGreaterThan(0);

    // 1. When switch is OFF: tapping linked DH words does NOT dim rest of the daf
    for (const btn of dhButtons) {
      fireEvent.click(btn);
      expect(document.querySelector('[data-rashi-focus-backdrop="true"]')).toBeNull();
    }

    // 2. Enable switch: first verify clicking a non-DH Rashi body word does NOT dim
    rerender(<VilnaPdfInteractiveViewer {...baseProps} enableDhInteractionDimming={true} />);

    const allButtons = Array.from(document.querySelectorAll('[id^="pdf-hotspot-"]')) as HTMLElement[];
    const nonDhRashiBody = allButtons.find(
      (el) => el.dataset["section"] === "rashi" && !el.hasAttribute("data-dibbur-link"),
    );
    expect(nonDhRashiBody).toBeDefined();
    fireEvent.click(nonDhRashiBody!);
    expect(document.querySelector('[data-rashi-focus-backdrop="true"]')).toBeNull();

    // Tapping a Rashi linked DH button dims the rest of the daf around the Gemara quote
    const rashiDhBtn = dhButtons.find((el) => el.dataset["section"] === "rashi");
    expect(rashiDhBtn).toBeDefined();
    fireEvent.click(rashiDhBtn!);
    await waitFor(() => {
      expect(document.querySelector('[data-rashi-focus-backdrop="true"]')).not.toBeNull();
    });

    // Clicking outside the spotlighted phrase (non-DH Rashi body word) clears dimming and does not re-dim
    fireEvent.click(nonDhRashiBody!);
    await waitFor(() => {
      expect(document.querySelector('[data-rashi-focus-backdrop="true"]')).toBeNull();
    });

    // Jumping from Gemara DH link also dims the rest of the daf around Rashi commentary
    const gemaraDhBtn = dhButtons.find((el) => el.dataset["section"] === "gemara");
    expect(gemaraDhBtn).toBeDefined();
    fireEvent.click(gemaraDhBtn!);
    await waitFor(() => {
      expect(document.querySelector('[data-rashi-focus-backdrop="true"]')).not.toBeNull();
    });

    // Switching the toggle back OFF clears active dimming
    rerender(<VilnaPdfInteractiveViewer {...baseProps} enableDhInteractionDimming={false} />);
    await waitFor(() => {
      expect(document.querySelector('[data-rashi-focus-backdrop="true"]')).toBeNull();
    });
  });

  it("shows hover tooltips on Gemara DH words and marginal/small markers ONLY when enableHoverTooltips is enabled", async () => {
    const fakeCtx = {
      fillStyle: "#fff",
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({
        data: new Uint8ClampedArray(64).fill(0),
      })),
      putImageData: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fakeCtx);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => cb(null));

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(pdfBytes, { status: 200, headers: { "Content-Type": "application/pdf" } }),
    );

    // SettingsModal exposes enableHoverTooltips switch right before enableDhInteractionDimming
    const onUpdateSettings = vi.fn();
    const initial = loadAppSettings();
    expect(initial.enableHoverTooltips).toBe(true);
    const settingsRender = render(
      <SettingsModal
        isOpen={true}
        onClose={vi.fn()}
        settings={initial}
        onUpdateSettings={onUpdateSettings}
        showAboveDaf={false}
        onToggleAboveDaf={vi.fn()}
        showBelowDaf={false}
        onToggleBelowDaf={vi.fn()}
        theme="parchment-day"
        onToggleTheme={vi.fn()}
        isDark={false}
      />,
    );
    const switches = screen.getAllByRole("switch");
    const hoverSwitch = switches[switches.length - 2]!;
    expect(hoverSwitch).toHaveAttribute("aria-checked", "true");
    fireEvent.click(hoverSwitch);
    expect(onUpdateSettings).toHaveBeenCalledWith(
      expect.objectContaining({ enableHoverTooltips: false }),
    );
    settingsRender.unmount();

    const baseProps = {
      dafData: SYNTHETIC_DAF_DATA,
      effectiveMishnah: [],
      effectiveGemara: SYNTHETIC_DAF_DATA.gemara,
      effectiveRashi: SYNTHETIC_DAF_DATA.rashi,
      effectiveTosafot: [],
      tractateNameHe: "ברכות",
      tractateNameKa: "ბერახოთი",
      dafMarkHe: "ב׳",
      zoomScale: 1,
      fontScaleRatio: 1,
      showOriginalTextLayer: true,
      isDark: false,
      selectedTarget: null,
      onSelectWordOrSentence: vi.fn(),
      enableRashiFocusMode: false,
      enableCommentaryJumpSpotlight: false,
      enableDhInteractionDimming: false,
      enableHoverTooltips: true,
    };

    const { rerender } = render(<VilnaPdfInteractiveViewer {...baseProps} />);
    await waitFor(() => {
      expect(document.querySelectorAll('[id^="pdf-hotspot-"]').length).toBeGreaterThanOrEqual(7);
    });

    // Hovering a Gemara Dibbur Hamatchil hotspot uses a comfortable dwell delay before showing tooltip
    const gemaraDhBtn = document.querySelector(
      '[id^="pdf-hotspot-"][data-dibbur-link="true"][data-section="gemara"]',
    ) as HTMLElement;
    expect(gemaraDhBtn).toBeTruthy();
    fireEvent.mouseEnter(gemaraDhBtn);

    await new Promise((r) => setTimeout(r, 120));
    expect(document.querySelector('[data-vilna-hover-tooltip="true"]')).toBeNull();

    await waitFor(() => {
      const tip = document.querySelector('[data-vilna-hover-tooltip="true"]');
      expect(tip).not.toBeNull();
      expect(tip?.getAttribute("data-tooltip-kind")).toBe("rashi");
      expect(tip?.textContent).toContain("פירוש");
    });

    // Hovering a marginal / small reference marker shows marker tooltip with Georgian label
    const smallMarkerBtn = document.querySelector(
      '[id^="pdf-hotspot-"][data-small-marker="true"]',
    ) as HTMLElement;
    expect(smallMarkerBtn).toBeTruthy();
    fireEvent.mouseLeave(gemaraDhBtn);
    fireEvent.mouseEnter(smallMarkerBtn);

    await waitFor(() => {
      const tip = document.querySelector('[data-vilna-hover-tooltip="true"]');
      expect(tip).not.toBeNull();
      expect(tip?.getAttribute("data-tooltip-kind")).toBe("margin");
      expect(tip?.textContent).toContain("ברכות דף ב ע״ב");
      expect(tip?.textContent).toContain("ბერახოთი 2ბ");
    });

    // Disabling enableHoverTooltips removes tooltip and blocks hover popup
    rerender(<VilnaPdfInteractiveViewer {...baseProps} enableHoverTooltips={false} />);
    await waitFor(() => {
      expect(document.querySelector('[data-vilna-hover-tooltip="true"]')).toBeNull();
    });
    fireEvent.mouseEnter(gemaraDhBtn);
    await new Promise((r) => setTimeout(r, 520));
    expect(document.querySelector('[data-vilna-hover-tooltip="true"]')).toBeNull();
  });
});
