import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DafPageData } from "../talmud/types/talmud";

vi.mock("../talmud/utils/dafPdfCache", () => ({
  readCachedDafPdf: vi.fn(async () => null),
  writeCachedDafPdf: vi.fn(async () => {}),
  readDafRender: vi.fn(async () => null),
  writeDafRender: vi.fn(async () => {}),
  dafRenderCacheKey: vi.fn(() => "test-render-key"),
}));

const mockWorkerHandler = { setup: vi.fn() };
vi.mock("pdfjs-dist/legacy/build/pdf.worker.mjs", () => ({
  WorkerMessageHandler: mockWorkerHandler,
}));

const mockedState = vi.hoisted(() => {
  const rejected = Promise.reject(
    new Error(
      'Setting up fake worker failed: "Failed to fetch dynamically imported module: /pdf.worker.min.mjs?import".',
    ),
  );
  rejected.catch(() => {});

  class FakePDFWorker {}

  const makeViewport = (scale = 1) => ({
    width: 600 * scale,
    height: 900 * scale,
    scale,
    convertToViewportPoint: (x: number, y: number) => [x * scale, (900 - y) * scale],
  });

  const getDocument = vi.fn(() => {
    const desc = Object.getOwnPropertyDescriptor(FakePDFWorker, "_setupFakeWorkerGlobal");
    if (!desc) {
      // Simulate PDF.js util_shadow caching a rejected fake-worker loader on first failure
      Object.defineProperty(FakePDFWorker, "_setupFakeWorkerGlobal", {
        value: rejected,
        configurable: true,
        writable: false,
      });
      return {
        promise: rejected,
        destroy: vi.fn(async () => {}),
      };
    }
    return {
      promise: (desc.value as Promise<unknown>).then(() => ({
        numPages: 1,
        getPage: vi.fn(async () => ({
          getViewport: ({ scale }: { scale: number }) => makeViewport(scale),
          render: vi.fn(() => ({ promise: Promise.resolve() })),
          getTextContent: vi.fn(async () => ({ items: [] })),
        })),
      })),
      destroy: vi.fn(async () => {}),
    };
  });

  return { FakePDFWorker, getDocument };
});

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  version: "6.5.438",
  GlobalWorkerOptions: { workerSrc: "" },
  PDFWorker: mockedState.FakePDFWorker,
  getDocument: mockedState.getDocument,
}));

import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { VilnaPdfInteractiveViewer } from "../talmud/components/VilnaPdfInteractiveViewer";

const TEST_DAF_DATA: DafPageData = {
  tractateId: "Berakhot",
  dafId: "2a",
  dafNumberHe: "ב׳",
  amudHe: "ע״א",
  mishnah: [],
  gemara: [],
  rashi: [],
  tosafot: [],
  masoretHaShas: [],
  einMishpat: [],
};

describe("VilnaPdfInteractiveViewer PDF.js worker configuration & fallback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker;
    delete (mockedState.FakePDFWorker as { _setupFakeWorkerGlobal?: unknown })
      ._setupFakeWorkerGlobal;
    mockedState.getDocument.mockClear();
  });

  it("configures GlobalWorkerOptions.workerSrc to the static /pdf.worker.min.mjs public URL (never imported via Vite)", () => {
    expect(pdfjsLib.GlobalWorkerOptions.workerSrc).toBe("/pdf.worker.min.mjs");
  });

  it("un-poisons shadowed PDFWorker._setupFakeWorkerGlobal on main-thread retry after worker open failure", async () => {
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
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(pdfBytes, { status: 200, headers: { "Content-Type": "application/pdf" } }),
    );

    const paintedSpy = vi.fn();
    window.addEventListener("talmud-base-canvas-painted", paintedSpy);

    render(
      <VilnaPdfInteractiveViewer
        dafData={TEST_DAF_DATA}
        effectiveMishnah={[]}
        effectiveGemara={[]}
        effectiveRashi={[]}
        effectiveTosafot={[]}
        tractateNameHe="ברכות"
        tractateNameKa="ბერახოთი"
        dafMarkHe="ב׳"
        fontScaleRatio={1}
        isDark={false}
        selectedTarget={null}
        onSelectWordOrSentence={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockedState.getDocument).toHaveBeenCalledTimes(2);
      expect(paintedSpy).toHaveBeenCalledTimes(1);
    });

    window.removeEventListener("talmud-base-canvas-painted", paintedSpy);
    const desc = Object.getOwnPropertyDescriptor(
      mockedState.FakePDFWorker,
      "_setupFakeWorkerGlobal",
    );
    await expect(desc?.value).resolves.toBe(mockWorkerHandler);
    expect(
      (globalThis as { pdfjsWorker?: { WorkerMessageHandler?: unknown } }).pdfjsWorker
        ?.WorkerMessageHandler,
    ).toBe(mockWorkerHandler);
  });
});
