import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import {
  AVATAR_MODE_STORAGE_KEY,
  readStoredAvatarMode,
  writeStoredAvatarMode,
} from "../features/chavruta/avatarTypes";
import { AvatarController } from "../features/chavruta/AvatarController";
import { useAvatarSync } from "../features/chavruta/useAvatarSync";
import { ChavrutaPanel } from "../features/chavruta/ChavrutaPanel";

describe("Chavruta avatarMode (2D/3D) & shared driver", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("defaults to 2d and persists avatarMode strictly in sessionStorage", () => {
    expect(readStoredAvatarMode()).toBe("2d");
    writeStoredAvatarMode("3d");
    expect(window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBe("3d");
    expect(window.localStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBeNull();
    expect(readStoredAvatarMode()).toBe("3d");

    window.sessionStorage.setItem(AVATAR_MODE_STORAGE_KEY, "invalid-mode");
    expect(readStoredAvatarMode()).toBe("2d");
  });

  it("shares a single continuous driver across subscribers and isolates listener errors", () => {
    let audioListener: ((lvl: number) => void) | null = null;
    let bargeInListener: (() => void) | null = null;
    const subscribeAudioLevel = (cb: (lvl: number) => void) => {
      audioListener = cb;
      cb(0);
      return () => {
        audioListener = null;
      };
    };
    const subscribeBargeIn = (cb: () => void) => {
      bargeInListener = cb;
      return () => {
        bargeInListener = null;
      };
    };

    const { result } = renderHook(() =>
      useAvatarSync({
        state: "speaking",
        isLive: true,
        active: true,
        subscribeAudioLevel,
        subscribeBargeIn,
      }),
    );

    const initialFrameIdentity = result.current.frameRef.current;
    const seenExpressions: string[] = [];
    const unsubBad = result.current.subscribe(() => {
      throw new Error("broken renderer");
    });
    const unsubGood = result.current.subscribe((snap) => {
      seenExpressions.push(snap.expression);
    });

    expect(seenExpressions.length).toBeGreaterThanOrEqual(1);
    act(() => {
      audioListener?.(0.8);
      bargeInListener?.();
    });
    expect(result.current.frameRef.current).toBe(initialFrameIdentity);
    expect(result.current.frameRef.current.expression).toBe("listening");
    expect(result.current.frameRef.current.audioLevel).toBe(0);
    expect(result.current.getAudioLevel()).toBe(0);

    unsubBad();
    unsubGood();
  });

  it("extracts AnalyserNode viseme weights in place with zero allocations and closes immediately on barge-in", () => {
    const controller = new AvatarController("2d");
    const frameIdentity = controller.frameRef.current;
    const visemesIdentity = controller.frameRef.current.visemes;

    const fakeAnalyser = {
      fftSize: 256,
      frequencyBinCount: 128,
      context: { sampleRate: 24000 },
      getByteTimeDomainData: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i += 1) {
          arr[i] = i % 2 === 0 ? 186 : 70;
        }
      },
      getByteFrequencyData: (arr: Uint8Array) => {
        arr.fill(200);
      },
    } as unknown as AnalyserNode;

    controller.setBaseState("speaking", { isLive: true, isSpeaking: true });
    controller.attachAnalyser(fakeAnalyser);
    controller.step(100);
    controller.step(116);

    expect(controller.frameRef.current).toBe(frameIdentity);
    expect(controller.frameRef.current.visemes).toBe(visemesIdentity);
    expect(controller.getVisemes().closed).toBe(false);
    expect(controller.getVisemes().jaw).toBeGreaterThan(0.2);
    expect(controller.getVisemes().openA).toBeGreaterThan(0.2);
    expect(controller.getVisemes().roundO).toBeGreaterThan(0.2);

    controller.triggerBargeIn(132);
    expect(controller.getVisemes().closed).toBe(true);
    expect(controller.getVisemes().jaw).toBe(0);
    expect(controller.getAudioLevel()).toBe(0);
    controller.dispose();
  });

  it("renders 2D/3D settings toggle and falls back cleanly to 2D with notice when WebGL is unavailable", async () => {
    render(
      <ChavrutaPanel
        open={true}
        onClose={() => undefined}
        passageContext={{
          folioLabel: "Berakhot 2a",
          tractateId: "berakhot",
          dafId: "2a",
          marginalia: [],
        }}
        getPdfCanvas={() => null}
        isWide={false}
        onToggleWide={() => undefined}
        uiLang="en"
      />,
    );

    // Open settings drawer
    const settingsBtn = screen.getByTitle(/Voice & offline video settings/i);
    fireEvent.click(settingsBtn);

    const btn2d = screen.getByTestId("chavruta-avatar-mode-2d");
    const btn3d = screen.getByTestId("chavruta-avatar-mode-3d");
    expect(btn2d).toHaveAttribute("aria-pressed", "true");
    expect(btn3d).toHaveAttribute("aria-pressed", "false");

    // Switch to 3D — in jsdom without WebGL it must gracefully fall back to 2D with a non-intrusive notice
    fireEvent.click(btn3d);

    await waitFor(() => {
      expect(screen.getByTestId("chavruta-avatar-fallback-notice")).toBeInTheDocument();
    });
    expect(screen.getByTestId("chavruta-avatar-mode-2d")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("rabbi-avatar-stage")).toHaveAttribute("data-avatar-mode", "2d");
    expect(window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBe("2d");
  });

  it("resizes floating Chavruta window via SE/SW corner drag and two-finger pinch with clamping", () => {
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: 1200, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

    try {
      render(
        <ChavrutaPanel
          open={true}
          onClose={() => undefined}
          passageContext={{
            folioLabel: "Berakhot 2a",
            tractateId: "berakhot",
            dafId: "2a",
            marginalia: [],
          }}
          getPdfCanvas={() => null}
          isWide={false}
          onToggleWide={() => undefined}
          uiLang="en"
        />,
      );

      fireEvent.click(screen.getByLabelText("Pop out floating window"));
      const floatingWin = screen.getByTestId("chavruta-floating-window");
      const initialWidth = parseFloat(floatingWin.style.width);
      const initialHeight = parseFloat(floatingWin.style.height);
      expect(initialWidth).toBeGreaterThanOrEqual(176);
      expect(initialHeight).toBeGreaterThanOrEqual(216);

      const pointerEvent = (type: string, clientX: number, clientY: number, pointerId: number) => {
        const evt = new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
        });
        Object.defineProperty(evt, "pointerId", { value: pointerId });
        return evt;
      };

      // Drag bottom-right corner outward to enlarge
      const seHandle = screen.getByTestId("chavruta-floating-resize-se");
      act(() => {
        seHandle.dispatchEvent(pointerEvent("pointerdown", 500, 500, 1));
      });
      act(() => {
        seHandle.dispatchEvent(pointerEvent("pointermove", 580, 560, 1));
      });
      act(() => {
        seHandle.dispatchEvent(pointerEvent("pointerup", 580, 560, 1));
      });

      const afterSeW = parseFloat(floatingWin.style.width);
      const afterSeH = parseFloat(floatingWin.style.height);
      expect(afterSeW).toBe(initialWidth + 80);
      expect(afterSeH).toBe(initialHeight + 60);

      // Drag bottom-left corner strongly right to shrink down to minimum clamp
      const swHandle = screen.getByTestId("chavruta-floating-resize-sw");
      act(() => {
        swHandle.dispatchEvent(pointerEvent("pointerdown", 300, 500, 2));
      });
      act(() => {
        swHandle.dispatchEvent(pointerEvent("pointermove", 900, 100, 2));
      });
      act(() => {
        swHandle.dispatchEvent(pointerEvent("pointerup", 900, 100, 2));
      });

      expect(parseFloat(floatingWin.style.width)).toBe(176);
      expect(parseFloat(floatingWin.style.height)).toBe(216);

      // Two-finger pinch outward to double the size proportionally
      const touchEvent = (type: string, pts: Array<[number, number]>) => {
        const evt = new Event(type, { bubbles: true, cancelable: true }) as Event & {
          touches: Array<{ clientX: number; clientY: number }>;
        };
        Object.defineProperty(evt, "touches", {
          value: pts.map(([clientX, clientY]) => ({ clientX, clientY })),
        });
        return evt;
      };

      act(() => {
        floatingWin.dispatchEvent(
          touchEvent("touchstart", [
            [200, 300],
            [300, 300],
          ]),
        );
      });
      const moveEvt = touchEvent("touchmove", [
        [150, 300],
        [350, 300],
      ]);
      act(() => {
        floatingWin.dispatchEvent(moveEvt);
      });
      expect(moveEvt.defaultPrevented).toBe(true);
      expect(parseFloat(floatingWin.style.width)).toBe(352);
      expect(parseFloat(floatingWin.style.height)).toBe(432);

      act(() => {
        floatingWin.dispatchEvent(touchEvent("touchend", [[150, 300]]));
      });
      expect(floatingWin).toHaveAttribute("data-resizing", "false");
    } finally {
      Object.defineProperty(window, "innerWidth", { value: origWidth, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: origHeight, configurable: true });
    }
  });

  it("switches Chavruta Live to Smart Kacuna embedded takeover mode and back to 2D", () => {
    writeStoredAvatarMode("kacuna");
    expect(readStoredAvatarMode()).toBe("kacuna");
    writeStoredAvatarMode("2d");

    render(
      <ChavrutaPanel
        open={true}
        onClose={() => undefined}
        passageContext={{
          folioLabel: "Berakhot 2a",
          tractateId: "berakhot",
          dafId: "2a",
          marginalia: [],
        }}
        getPdfCanvas={() => null}
        isWide={false}
        onToggleWide={() => undefined}
        uiLang="ka"
      />,
    );

    const railKacuna = screen.getByTestId("chavruta-rail-kacuna-btn");
    const railContext = screen.getByTestId("chavruta-context-btn");
    expect(railKacuna.nextElementSibling).toBe(railContext);
    expect(railKacuna).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(railKacuna);

    expect(railKacuna).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("chavruta-kacuna-embedded-stage")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBe("kacuna");

    // Toggle back to Rabbi Avraham 2D avatar
    fireEvent.click(railKacuna);
    expect(screen.getByTestId("rabbi-avatar-stage")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(AVATAR_MODE_STORAGE_KEY)).toBe("2d");
  });
});
