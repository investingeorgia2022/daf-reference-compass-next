import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KacunaVoiceRecoverySheet } from "../talmud/components/KacunaVoiceRecoverySheet";
import {
  buildBrowserVoiceCandidates,
  classifyTtsFailureResponse,
  pickPreferredBrowserVoice,
  speakWithBrowserFallbackChain,
  splitBrowserSpeechChunks,
  type KacunaVoiceRecoveryState,
  type SpeechSynthLike,
} from "../talmud/utils/kacunaVoiceRecovery";

const baseState: KacunaVoiceRecoveryState = {
  reason: "rate-limit",
  retryAfterSec: 12,
  text: "შალომ და გამარჯობა! გისმენთ.",
  lang: "ka",
};

interface FakeUtterance {
  text: string;
  voice: SpeechSynthesisVoice | null;
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

function makeFakeSynth(
  voices: Array<Partial<SpeechSynthesisVoice>>,
  opts?: { speaking?: boolean },
) {
  const spoken: FakeUtterance[] = [];
  const cancel = vi.fn();
  const resume = vi.fn();
  const synth: SpeechSynthLike = {
    speaking: opts?.speaking ?? false,
    pending: false,
    cancel,
    resume,
    getVoices: () => voices as SpeechSynthesisVoice[],
    speak: (u) => {
      spoken.push(u as unknown as FakeUtterance);
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const createUtterance = (text: string) =>
    ({
      text,
      voice: null,
      lang: "",
      rate: 1,
      pitch: 1,
      volume: 1,
      onstart: null,
      onend: null,
      onerror: null,
    }) as unknown as SpeechSynthesisUtterance;
  return { synth, spoken, cancel, resume, createUtterance };
}

describe("kacunaVoiceRecovery", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("classifies 429 rate-limit responses and clamps Retry-After safely", () => {
    expect(classifyTtsFailureResponse(429, "20", "tts_rate_limit")).toEqual({
      reason: "rate-limit",
      retryAfterSec: 20,
    });
    expect(classifyTtsFailureResponse(429, null, "tts_rate_limit")).toEqual({
      reason: "rate-limit",
      retryAfterSec: 15,
    });
    expect(classifyTtsFailureResponse(429, "999", "tts_rate_limit")).toEqual({
      reason: "rate-limit",
      retryAfterSec: 120,
    });
    expect(classifyTtsFailureResponse(429, "1", "tts_rate_limit")).toEqual({
      reason: "rate-limit",
      retryAfterSec: 3,
    });
    expect(classifyTtsFailureResponse(503, null, "no_key")).toEqual({
      reason: "no-key",
      retryAfterSec: 0,
    });
    expect(classifyTtsFailureResponse(502, null, "tts_unavailable")).toEqual({
      reason: "unavailable",
      retryAfterSec: 0,
    });
  });

  it("ranks browser voices with male matching language first, then Google/natural, then default", () => {
    const maleKa = { name: "Giorgi Male", lang: "ka-GE", default: false };
    const googleKa = { name: "Google ქართული", lang: "ka-GE", default: false };
    const femaleKa = { name: "Nino Georgian", lang: "ka-GE", default: false };
    const defaultEn = { name: "Samantha Female", lang: "en-US", default: true };
    const googleEn = { name: "Google US English", lang: "en-US", default: false };

    expect(pickPreferredBrowserVoice([defaultEn, femaleKa, maleKa], "ka")).toBe(maleKa);
    expect(pickPreferredBrowserVoice([defaultEn, femaleKa], "ka")).toBe(femaleKa);
    expect(pickPreferredBrowserVoice([defaultEn], "ka")).toBe(defaultEn);
    expect(pickPreferredBrowserVoice([], "ka")).toBeNull();

    const chain = buildBrowserVoiceCandidates(
      [googleEn, defaultEn, femaleKa, googleKa, maleKa, googleKa],
      "ka",
      4,
    );
    expect(chain).toEqual([maleKa, googleKa, femaleKa, defaultEn]);
  });

  it("splits long text cleanly into sentence chunks under maxLen", () => {
    expect(splitBrowserSpeechChunks("   ")).toEqual([]);
    expect(splitBrowserSpeechChunks("მოკლე პასუხი.")).toEqual(["მოკლე პასუხი."]);
    const longText =
      "პირველი წინადადება საკმაოდ გრძელია და შეიცავს მნიშვნელოვან აზრს. მეორე წინადადებაც არანაკლებ ვრცელია და აგრძელებს საუბარს. მესამე წინადადება ასრულებს ახსნას!";
    const chunks = splitBrowserSpeechChunks(longText, 85);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    chunks.forEach((c) => expect(c.length).toBeLessThanOrEqual(85));
  });

  it("skips cancel when idle, rotates voices on error, and finishes all chunks on working voice", async () => {
    vi.useFakeTimers();
    const voiceA = { name: "Google US English", lang: "en-US", default: true };
    const voiceB = { name: "Google Deutsch", lang: "de-DE", default: false };
    const { synth, spoken, cancel, createUtterance } = makeFakeSynth([voiceA, voiceB], {
      speaking: false,
    });
    const onStart = vi.fn();
    const onComplete = vi.fn();
    const onAllFailed = vi.fn();

    speakWithBrowserFallbackChain({
      text: "პირველი. მეორე.",
      lang: "ka",
      synth,
      createUtterance,
      isActive: () => true,
      onStart,
      onComplete,
      onAllFailed,
      cancelDelayMs: 40,
      startWatchdogMs: 500,
    });

    expect(cancel).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(30);
    });
    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.voice).toBeNull(); // default ka-GE attempt first when no ka voice exists
    expect(spoken[0]?.lang).toBe("ka-GE");

    // Simulate first attempt error -> rotates automatically to voiceA
    await act(async () => {
      spoken[0]?.onerror?.();
      vi.advanceTimersByTime(50);
    });
    expect(spoken).toHaveLength(2);
    expect(spoken[1]?.voice).toBe(voiceA);

    // Working voice emits onstart and onend
    await act(async () => {
      spoken[1]?.onstart?.();
      spoken[1]?.onend?.();
    });
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onAllFailed).not.toHaveBeenCalled();
  });

  it("rotates on onstart watchdog timeout and reports onAllFailed if every voice stays silent", async () => {
    vi.useFakeTimers();
    const voiceA = { name: "Google US English", lang: "en-US", default: true };
    const { synth, spoken, createUtterance } = makeFakeSynth([voiceA], { speaking: true });
    const onAllFailed = vi.fn();

    speakWithBrowserFallbackChain({
      text: "გამარჯობა",
      lang: "ka",
      synth,
      createUtterance,
      isActive: () => true,
      onAllFailed,
      cancelDelayMs: 30,
      startWatchdogMs: 200,
      maxAttempts: 2,
    });

    await act(async () => {
      vi.advanceTimersByTime(40);
    });
    expect(spoken).toHaveLength(1);

    // First attempt never emits onstart -> watchdog rotates to attempt 2
    await act(async () => {
      vi.advanceTimersByTime(250);
    });
    expect(spoken).toHaveLength(2);

    // Second attempt also never emits onstart -> onAllFailed triggers
    await act(async () => {
      vi.advanceTimersByTime(250);
    });
    expect(onAllFailed).toHaveBeenCalledTimes(1);
  });

  it("renders all four recovery options and triggers each callback cleanly", () => {
    const onDismiss = vi.fn();
    const onRetryNow = vi.fn();
    const onPlayLocalClip = vi.fn();
    const onOpenSettings = vi.fn();
    const onUseAnyBrowserVoice = vi.fn();

    render(
      <KacunaVoiceRecoverySheet
        state={baseState}
        onDismiss={onDismiss}
        onRetryNow={onRetryNow}
        onPlayLocalClip={onPlayLocalClip}
        onOpenSettings={onOpenSettings}
        onUseAnyBrowserVoice={onUseAnyBrowserVoice}
      />,
    );

    expect(screen.getByText("სერვერის მამაკაცის ხმა დროებით გადატვირთულია")).toBeTruthy();

    fireEvent.click(screen.getByText("პასუხის დატოვება და ხელახლა ცდა"));
    expect(onRetryNow).toHaveBeenCalledWith(baseState);

    fireEvent.click(screen.getByText("მოკლე ჩაწერილი ხმით პასუხი"));
    expect(onPlayLocalClip).toHaveBeenCalledWith(baseState);

    fireEvent.click(screen.getByText("საკუთარი Gemini გასაღების ჩასმა"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByLabelText("დაიმახსოვრე ამ სესიაში"));
    fireEvent.click(screen.getByText("ბრაუზერის ნებისმიერი ხმით წაკითხვა"));
    expect(onUseAnyBrowserVoice).toHaveBeenCalledWith(baseState, true);
  });

  it("counts down Retry-After and triggers automatic retry once, and supports Escape dismiss", () => {
    vi.useFakeTimers();
    const onRetryNow = vi.fn();
    const onDismiss = vi.fn();

    render(
      <KacunaVoiceRecoverySheet
        state={{ ...baseState, retryAfterSec: 3 }}
        onDismiss={onDismiss}
        onRetryNow={onRetryNow}
        onPlayLocalClip={vi.fn()}
        onOpenSettings={vi.fn()}
        onUseAnyBrowserVoice={vi.fn()}
      />,
    );

    expect(screen.getByText("3 წმ")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText("2 წმ")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText("1 წმ")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onRetryNow).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
