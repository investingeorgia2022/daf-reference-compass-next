import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SmartKacunaGeniePrototype } from "../talmud/components/SmartKacunaGeniePrototype";
import { splitIntoSpeechChunks } from "../talmud/utils/kacunaSpeechChunks";

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event?: { error?: string }) => void) | null = null;
  onresult:
    | ((event: {
        resultIndex?: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void)
    | null = null;
  aborted = false;

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  start() {
    this.onstart?.();
  }

  stop() {
    this.onend?.();
  }

  abort() {
    this.aborted = true;
    this.onend?.();
  }
}

describe("SmartKacunaGeniePrototype v2", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockSpeechRecognition.instances = [];
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      writable: true,
      value: MockSpeechRecognition,
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    });
    if (!HTMLElement.prototype.setPointerCapture) {
      HTMLElement.prototype.setPointerCapture = vi.fn();
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("cycles cleanly through open -> listen -> speak -> listen -> close -> hidden", () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    window.addEventListener("talmud-kacuna-genie-open", onOpen);
    window.addEventListener("talmud-kacuna-genie-close", onClose);

    const { unmount } = render(<SmartKacunaGeniePrototype />);
    expect(screen.queryByRole("dialog")).toBeNull();

    act(() => {
      window.dispatchEvent(new CustomEvent("talmud-toggle-kacuna-genie"));
    });

    // "გისმენთ" starts immediately in parallel with the opening animation
    expect(onOpen).toHaveBeenCalledTimes(1);
    // Mic must NOT start before "გისმენთ" finishes + cooldown
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    const openImg = screen.getByRole("img");
    expect(openImg.getAttribute("src")).toContain("/kacuna-v2-open.webp");
    fireEvent.load(openImg);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("img").getAttribute("src")).toBe("/kacuna-v2-listen.webp");

    // Assistant speaks -> switches to speaking WebP and disarms mic
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
    });
    expect(screen.getByRole("img").getAttribute("src")).toBe("/kacuna-v2-speak.webp");
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    // Speech finishes -> back to listen WebP, mic arms strictly after 700ms echo cooldown
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: false } }),
      );
    });
    expect(screen.getByRole("img").getAttribute("src")).toBe("/kacuna-v2-listen.webp");
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(MockSpeechRecognition.instances).toHaveLength(1);

    // Close on second toggle -> plays close WebP (3.4s) then hides
    act(() => {
      window.dispatchEvent(new CustomEvent("talmud-toggle-kacuna-genie"));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(MockSpeechRecognition.instances[0]?.aborted).toBe(true);

    const closeImg = screen.getByRole("img");
    expect(closeImg.getAttribute("src")).toContain("/kacuna-v2-close.webp");
    // Before close finishes loading, close stays transparent so the underlay prevents any blank blink
    expect(closeImg.style.opacity).toBe("0");
    fireEvent.load(closeImg);
    expect(closeImg.style.opacity).toBe("1");
    // After 3060ms (empty bottle holds on final frame), close gently fades out before unmounting
    act(() => {
      vi.advanceTimersByTime(3060);
    });
    expect(closeImg.style.opacity).toBe("0");
    act(() => {
      vi.advanceTimersByTime(340);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    window.removeEventListener("talmud-kacuna-genie-open", onOpen);
    window.removeEventListener("talmud-kacuna-genie-close", onClose);
    unmount();
  });

  it("filters out single-word noise hallucinations, forwards real questions, and hides on hide words", () => {
    const onVoiceCommand = vi.fn();
    window.addEventListener("talmud-kacuna-voice-command", onVoiceCommand);

    render(<SmartKacunaGeniePrototype />);
    act(() => {
      window.dispatchEvent(new CustomEvent("talmud-toggle-kacuna-genie"));
    });
    fireEvent.load(screen.getByRole("img"));
    act(() => {
      vi.advanceTimersByTime(3000);
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: false } }),
      );
      vi.advanceTimersByTime(750);
    });

    const rec = MockSpeechRecognition.instances[0];
    expect(rec).toBeDefined();
    if (!rec) throw new Error("Expected active SpeechRecognition instance");

    // Ambient noise / filler / single-word hallucination must NEVER trigger Gemini
    act(() => {
      rec.onresult?.({ resultIndex: 0, results: [[{ transcript: "ჰო" }]] });
      rec.onresult?.({ resultIndex: 0, results: [[{ transcript: "თალმუდი" }]] });
      rec.onresult?.({ resultIndex: 0, results: [[{ transcript: "მმ აჰა" }]] });
    });
    expect(onVoiceCommand).not.toHaveBeenCalled();

    // Real multi-word question forwards cleanly
    act(() => {
      rec.onresult?.({ resultIndex: 0, results: [[{ transcript: "რა არის კრიათ შმა" }]] });
    });
    expect(onVoiceCommand).toHaveBeenCalledTimes(1);
    const firstCall = onVoiceCommand.mock.calls[0]?.[0] as
      CustomEvent<{ text: string }> | undefined;
    expect(firstCall?.detail.text).toBe("რა არის კრიათ შმა");

    // Single-word hide command still works immediately
    act(() => {
      rec.onresult?.({
        resultIndex: 1,
        results: [[{ transcript: "ignored" }], [{ transcript: "გაქრი" }]],
      });
    });
    expect(screen.getByRole("img").getAttribute("src")).toContain("/kacuna-v2-close.webp");

    window.removeEventListener("talmud-kacuna-voice-command", onVoiceCommand);
  });

  it("closes on fast downward swipe gesture without touching the bottom edge", () => {
    let nowMs = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);

    render(<SmartKacunaGeniePrototype />);
    act(() => {
      window.dispatchEvent(new CustomEvent("talmud-toggle-kacuna-genie"));
    });

    const dialog = screen.getByRole("dialog");
    const makePointer = (type: string, clientX: number, clientY: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(ev, {
        pointerId: { value: 1 },
        clientX: { value: clientX },
        clientY: { value: clientY },
      });
      return ev;
    };
    act(() => {
      dialog.dispatchEvent(makePointer("pointerdown", 200, 300));
    });
    nowMs += 60;
    act(() => {
      dialog.dispatchEvent(makePointer("pointermove", 202, 390));
    });
    nowMs += 10;
    act(() => {
      dialog.dispatchEvent(makePointer("pointerup", 202, 390));
    });

    expect(screen.getByRole("img").getAttribute("src")).toContain("/kacuna-v2-close.webp");
  });

  it("uses static transparent fallback when prefers-reduced-motion is enabled", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    });

    render(<SmartKacunaGeniePrototype />);
    act(() => {
      window.dispatchEvent(new CustomEvent("talmud-toggle-kacuna-genie"));
    });
    expect(screen.getByRole("img").getAttribute("src")).toBe("/kacuna-v2-idle.png");
  });

  it("opens immediately on first tap via openOnMount and auto-restarts mic for follow-up questions", () => {
    const onOpen = vi.fn();
    const onVoiceCommand = vi.fn();
    window.addEventListener("talmud-kacuna-genie-open", onOpen);
    window.addEventListener("talmud-kacuna-voice-command", onVoiceCommand);

    render(<SmartKacunaGeniePrototype openOnMount />);
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(onOpen).toHaveBeenCalledTimes(1);

    fireEvent.load(screen.getByRole("img"));
    act(() => {
      vi.advanceTimersByTime(3000);
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: false } }),
      );
      vi.advanceTimersByTime(750);
    });

    const firstRec = MockSpeechRecognition.instances[0];
    expect(firstRec).toBeDefined();
    act(() => {
      firstRec?.onresult?.({ resultIndex: 0, results: [[{ transcript: "რა არის შაბათი" }]] });
      // Browser ends recognition after silence/query -> genie must self-heal for question #2
      firstRec?.onend?.();
      vi.advanceTimersByTime(400);
    });

    const secondRec = MockSpeechRecognition.instances[1];
    expect(secondRec).toBeDefined();
    act(() => {
      secondRec?.onresult?.({
        resultIndex: 0,
        results: [[{ transcript: "როგორ ვლოცულობთ დილით" }]],
      });
    });

    expect(onVoiceCommand).toHaveBeenCalledTimes(2);
    window.removeEventListener("talmud-kacuna-genie-open", onOpen);
    window.removeEventListener("talmud-kacuna-voice-command", onVoiceCommand);
  });

  it("splits long answers into sentence chunks without dropping text", () => {
    const s1 = "პირველი სრული წინადადება თალმუდის შესახებ, რომელიც არ უნდა გაწყდეს.";
    const s2 = "მეორე სრული წინადადება რაშის განმარტებით და პრაქტიკული ჰალახური დასკვნით.";
    const s3 = "მესამე სრული წინადადება ბოლომდე წასაკითხად.";
    const full = `${s1} ${s2} ${s3}`;
    const chunks = splitIntoSpeechChunks(full, 95);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.every((c) => c.length <= 95)).toBe(true);
    expect(chunks.join(" ")).toBe(full);
  });

  it("emits live interim transcripts, accepts short Georgian follow-ups, and reports mic permission denial", () => {
    const onLive = vi.fn();
    const onVoiceCommand = vi.fn();
    const onMicStatus = vi.fn();
    window.addEventListener("talmud-kacuna-live-transcript", onLive);
    window.addEventListener("talmud-kacuna-voice-command", onVoiceCommand);
    window.addEventListener("talmud-kacuna-mic-status", onMicStatus);

    render(<SmartKacunaGeniePrototype openOnMount />);
    fireEvent.load(screen.getByRole("img"));
    act(() => {
      vi.advanceTimersByTime(3000);
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: false } }),
      );
      vi.advanceTimersByTime(750);
    });

    const rec = MockSpeechRecognition.instances[0];
    expect(rec?.interimResults).toBe(true);

    // Interim transcript shows immediately while speaking
    const interimList = Object.assign([{ transcript: "რას ამბობს" }], { isFinal: false });
    act(() => {
      rec?.onresult?.({ resultIndex: 0, results: [interimList] });
    });
    expect(onLive).toHaveBeenCalled();
    const liveDetail = (
      onLive.mock.calls[0]?.[0] as CustomEvent<{ text: string; isFinal: boolean }>
    )?.detail;
    expect(liveDetail?.text).toBe("რას ამბობს");
    expect(liveDetail?.isFinal).toBe(false);

    // Short Georgian follow-up cue passes through
    act(() => {
      rec?.onresult?.({ resultIndex: 0, results: [[{ transcript: "რატომ?" }]] });
    });
    expect(onVoiceCommand).toHaveBeenCalledTimes(1);

    // Permission error dispatches clear Georgian status
    act(() => {
      rec?.onerror?.({ error: "not-allowed" });
    });
    expect(
      onMicStatus.mock.calls.some(
        (call) =>
          (call[0] as CustomEvent<{ status: string }>)?.detail?.status === "permission-denied",
      ),
    ).toBe(true);

    window.removeEventListener("talmud-kacuna-live-transcript", onLive);
    window.removeEventListener("talmud-kacuna-voice-command", onVoiceCommand);
    window.removeEventListener("talmud-kacuna-mic-status", onMicStatus);
  });

  it("enforces strict half-duplex during speaking and aborts recognition instead of mid-speech voice barge-in", () => {
    const onBargeIn = vi.fn();
    const onVoiceCommand = vi.fn();
    window.addEventListener("talmud-kacuna-barge-in", onBargeIn);
    window.addEventListener("talmud-kacuna-voice-command", onVoiceCommand);

    render(<SmartKacunaGeniePrototype openOnMount />);
    fireEvent.load(screen.getByRole("img"));
    act(() => {
      vi.advanceTimersByTime(3000);
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: {
            text: "საღამოს კრიათ შმას კითხვა იწყება ვარსკვლავების გამოჩენისთანავე და გრძელდება შუაღამემდე.",
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
    });

    // Strict half-duplex: mic must NOT be armed while speaking.
    expect(MockSpeechRecognition.instances).toHaveLength(0);
    expect(onBargeIn).not.toHaveBeenCalled();

    // Wait for TTS to finish + 700ms post-speech cooldown before mic arms.
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: false } }),
      );
      vi.advanceTimersByTime(650);
    });
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    const rec = MockSpeechRecognition.instances[0];
    expect(rec).toBeDefined();

    // Trailing speaker echo within 2s of TTS end is suppressed.
    act(() => {
      rec?.onresult?.({
        resultIndex: 0,
        results: [[{ transcript: "კრიათ შმას კითხვა იწყება ვარსკვლავების" }]],
      });
    });
    expect(onVoiceCommand).not.toHaveBeenCalled();

    // When a new answer starts speaking, the active recognizer is immediately aborted.
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
    });
    expect(rec?.aborted).toBe(true);
    expect(onBargeIn).not.toHaveBeenCalled();

    // Even if a stale onresult fires after speaking started, it is ignored.
    act(() => {
      rec?.onresult?.({
        resultIndex: 0,
        results: [[{ transcript: "მოიცა რაში სხვაგვარად ამბობს" }]],
      });
    });
    expect(onBargeIn).not.toHaveBeenCalled();
    expect(onVoiceCommand).not.toHaveBeenCalled();

    window.removeEventListener("talmud-kacuna-barge-in", onBargeIn);
    window.removeEventListener("talmud-kacuna-voice-command", onVoiceCommand);
  });

  it("allows manual mic tap to stop active TTS and wait 150ms before listening", () => {
    const onStopAudio = vi.fn();
    window.addEventListener("talmud-kacuna-stop-audio", onStopAudio);

    render(<SmartKacunaGeniePrototype openOnMount />);
    fireEvent.load(screen.getByRole("img"));
    act(() => {
      vi.advanceTimersByTime(3000);
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: { text: "რაში განმარტავს ამ სუგიას კლასიკურად." },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
    });

    const micBtn = screen.getByRole("button", { name: "მიკროფონის ჩართვა" });
    act(() => {
      fireEvent.click(micBtn);
    });
    expect(onStopAudio).toHaveBeenCalledTimes(1);
    // Must wait 150ms settle window before starting recognition
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(20);
    });
    expect(MockSpeechRecognition.instances).toHaveLength(1);

    window.removeEventListener("talmud-kacuna-stop-audio", onStopAudio);
  });

  it("stays centered for opening prompts and unrelated topics, glides to top-right ONLY for active screen topics with center transformOrigin, clamps drags, and hides in embedded mode", () => {
    let nowMs = 2000;
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    const onVoiceCommand = vi.fn();
    window.addEventListener("talmud-kacuna-voice-command", onVoiceCommand);

    render(<SmartKacunaGeniePrototype openOnMount />);
    const dialog = screen.getByRole("dialog");

    // 1. Opening "გისმენთ" prompt -> MUST stay centered and keep mic disarmed (no loop!)
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: {
            text: "",
            spokenText: "გისმენთ",
            kind: "prompt",
            relatesToScreenTopic: false,
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
    });
    expect(dialog.getAttribute("data-kacuna-compact")).toBe("false");
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    // Prompt finishes -> mic arms after cooldown, but any residual "გისმენთ" echo is strictly ignored
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: false } }),
      );
      vi.advanceTimersByTime(750);
    });
    const recAfterPrompt = MockSpeechRecognition.instances[0];
    expect(recAfterPrompt).toBeDefined();
    act(() => {
      recAfterPrompt?.onresult?.({ resultIndex: 0, results: [[{ transcript: "გისმენთ" }]] });
      recAfterPrompt?.onresult?.({ resultIndex: 0, results: [[{ transcript: "გისმენ" }]] });
    });
    expect(onVoiceCommand).not.toHaveBeenCalled();

    // 2. Speaking about an UNRELATED topic (relatesToScreenTopic: false) -> MUST stay centered
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: {
            text: "დღეს თბილისში მზის ჩასვლა არის 17:42 საათზე.",
            kind: "answer",
            relatesToScreenTopic: false,
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
    });
    expect(dialog.getAttribute("data-kacuna-compact")).toBe("false");

    // 3. Speaking about the open Gemara daf (relatesToScreenTopic: true) -> glides to top-right
    //    with transformOrigin: "center center" so it is never clipped off-screen
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: {
            text: "რაში განმარტავს ამ სუგიას დეტალურად და საფუძვლიანად.",
            kind: "answer",
            relatesToScreenTopic: true,
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
    });
    expect(dialog.getAttribute("data-kacuna-compact")).toBe("true");
    expect(dialog.style.transformOrigin).toBe("center center");

    // Slow drag to the screen edge -> MUST clamp and stay open (never close!)
    const makePointer = (type: string, clientX: number, clientY: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(ev, {
        pointerId: { value: 7 },
        clientX: { value: clientX },
        clientY: { value: clientY },
      });
      return ev;
    };
    act(() => {
      dialog.dispatchEvent(makePointer("pointerdown", 600, 140));
    });
    nowMs += 400;
    act(() => {
      dialog.dispatchEvent(makePointer("pointermove", 720, 160));
    });
    nowMs += 400;
    act(() => {
      dialog.dispatchEvent(makePointer("pointerup", 720, 160));
    });
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getByRole("img").getAttribute("src")).not.toContain("/kacuna-v2-close.webp");

    // Quick tap on compact Kacuna expands back to full size
    act(() => {
      dialog.dispatchEvent(makePointer("pointerdown", 600, 140));
    });
    nowMs += 50;
    act(() => {
      dialog.dispatchEvent(makePointer("pointerup", 600, 140));
    });
    expect(screen.getByRole("dialog").getAttribute("data-kacuna-compact")).toBe("false");

    // When Chavruta Live claims embedded ownership, global floating Kacuna hides immediately
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-embedded-mode", {
          detail: { active: true, owner: "chavruta" },
        }),
      );
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    window.removeEventListener("talmud-kacuna-voice-command", onVoiceCommand);
  });

  it("commits meaningful interim speech on recognition onend for Android Chrome compatibility", () => {
    const onVoiceCommand = vi.fn();
    window.addEventListener("talmud-kacuna-voice-command", onVoiceCommand);

    render(<SmartKacunaGeniePrototype openOnMount />);
    fireEvent.load(screen.getByRole("img"));
    act(() => {
      vi.advanceTimersByTime(3000);
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: false } }),
      );
      vi.advanceTimersByTime(750);
    });

    const rec = MockSpeechRecognition.instances[0];
    expect(rec).toBeDefined();
    const interimOnly = Object.assign([{ transcript: "ამიხსენი ეს გემარა" }], { isFinal: false });
    act(() => {
      rec?.onresult?.({ resultIndex: 0, results: [interimOnly] });
      rec?.onend?.();
    });
    expect(onVoiceCommand).toHaveBeenCalledTimes(1);
    const detail = (onVoiceCommand.mock.calls[0]?.[0] as CustomEvent<{ text: string }>)?.detail;
    expect(detail?.text).toBe("ამიხსენი ეს გემარა");

    window.removeEventListener("talmud-kacuna-voice-command", onVoiceCommand);
  });

  it("renders above the orbs overlay in the top-left corner in orbsMode without covering central orbs", () => {
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });

    try {
      const { unmount } = render(<SmartKacunaGeniePrototype openOnMount orbsMode />);
      const dialog = screen.getByRole("dialog");
      const portal = dialog.parentElement;
      expect(portal?.className).toContain("z-[560]");
      expect(dialog.getAttribute("data-kacuna-orbs-mode")).toBe("true");
      expect(dialog.className).toContain("w-[122px]");
      expect(dialog.className).toContain("h-[138px]");
      // Anchored top-left (left=12 -> centerX=73 -> offset=-122; top=60 -> centerY=129 -> offset=-271)
      expect(dialog.style.transform).toContain(
        "translate3d(calc(-50% + -122px), calc(-50% + -271px), 0)",
      );
      expect(dialog.style.transform).toContain("scale(1)");

      // Moving to compact top-right corner in orbsMode (when relatesToScreenTopic=true) uses 0.86
      act(() => {
        window.dispatchEvent(
          new CustomEvent("talmud-kacuna-current-speech", {
            detail: {
              text: "საღამოს კრიათ შმას განმარტება.",
              kind: "answer",
              relatesToScreenTopic: true,
            },
          }),
        );
        window.dispatchEvent(
          new CustomEvent("talmud-kacuna-speaking-state", { detail: { speaking: true } }),
        );
      });
      expect(dialog.getAttribute("data-kacuna-compact")).toBe("true");
      expect(dialog.style.transform).toContain("scale(0.86)");

      unmount();
    } finally {
      Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
    }
  });

  it("stays full-size and keeps mic disarmed during opening greeting, then compacts cleanly with center transform-origin on real on-screen answers", () => {
    render(<SmartKacunaGeniePrototype openOnMount />);
    const dialog = screen.getByRole("dialog");

    // Opening greeting ("გისმენთ") must NEVER jump to the top-right corner or arm the mic early
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: { text: "გისმენთ", isAnswer: false, compactOnSpeak: false },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", {
          detail: { speaking: true, isAnswer: false, compactOnSpeak: false },
        }),
      );
    });
    expect(dialog.getAttribute("data-kacuna-compact")).toBe("false");
    expect(dialog.style.transformOrigin).toBe("center center");
    expect(MockSpeechRecognition.instances).toHaveLength(0);

    // Greeting finishes -> mic arms only after cooldown
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", {
          detail: { speaking: false, isAnswer: false, compactOnSpeak: false },
        }),
      );
      vi.advanceTimersByTime(750);
    });
    expect(MockSpeechRecognition.instances).toHaveLength(1);

    // Real answer discussing the open daf -> compacts cleanly with center center transform-origin
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: {
            text: "გემარა ბერახოთის მეორე დაფზე განმარტავს კრიათ შმას დროს.",
            isAnswer: true,
            compactOnSpeak: true,
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", {
          detail: { speaking: true, isAnswer: true, compactOnSpeak: true },
        }),
      );
    });
    expect(dialog.getAttribute("data-kacuna-compact")).toBe("true");
    expect(dialog.style.transformOrigin).toBe("center center");

    // Subsequent off-screen answer -> expands back to full-size center
    act(() => {
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-current-speech", {
          detail: {
            text: "კვანტური ფიზიკა სწავლობს ატომურ და სუბატომურ ნაწილაკებს.",
            isAnswer: true,
            compactOnSpeak: false,
          },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("talmud-kacuna-speaking-state", {
          detail: { speaking: true, isAnswer: true, compactOnSpeak: false },
        }),
      );
    });
    expect(dialog.getAttribute("data-kacuna-compact")).toBe("false");
    expect(dialog.style.transformOrigin).toBe("center center");
  });
});
