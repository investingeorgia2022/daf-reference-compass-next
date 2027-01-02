import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { detectRtlFromText } from "../features/voiceAssistant/types";
import { RabbiCharacterStage } from "../features/voiceAssistant/RabbiCharacterStage";
import { VoiceAssistantWorkspace } from "../features/voiceAssistant/VoiceAssistantWorkspace";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    ...rest
  }: {
    to: string;
    children: React.ReactNode;
    [k: string]: unknown;
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

const HEALTH_PAYLOAD = {
  ok: true,
  checkedAt: "2027-01-01T00:00:00.000Z",
  configuredCount: 8,
  totalChatProviders: 8,
  cohereConfigured: true,
  providers: [
    {
      providerId: "gemini",
      providerName: "Gemini",
      role: "primary",
      priority: 1,
      model: "gemini-3.5-flash-lite",
      configured: true,
    },
    {
      providerId: "groq",
      providerName: "Groq",
      role: "fallback",
      priority: 2,
      model: "gpt-oss-120b",
      configured: true,
    },
    {
      providerId: "cerebras",
      providerName: "Cerebras",
      role: "fallback",
      priority: 3,
      model: "gpt-oss-120b",
      configured: true,
    },
    {
      providerId: "openrouter",
      providerName: "OpenRouter",
      role: "fallback",
      priority: 4,
      model: "google/gemma-4-31b-it:free",
      configured: true,
    },
    {
      providerId: "mistral",
      providerName: "Mistral",
      role: "fallback",
      priority: 5,
      model: "mistral-small-latest",
      configured: true,
    },
    {
      providerId: "requesty",
      providerName: "Requesty",
      role: "fallback",
      priority: 6,
      model: "openai/gpt-4o-mini",
      configured: true,
    },
    {
      providerId: "edenai",
      providerName: "Eden AI",
      role: "fallback",
      priority: 7,
      model: "openai/gpt-4o-mini",
      configured: true,
    },
    {
      providerId: "cloudflare",
      providerName: "Cloudflare Workers AI",
      role: "fallback",
      priority: 8,
      model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      configured: true,
    },
    {
      providerId: "cohere",
      providerName: "Cohere Reranker",
      role: "reranker",
      priority: 9,
      model: "rerank-v3.5",
      configured: true,
    },
  ],
};

class MockSpeechSynthesisUtterance {
  text: string;
  lang = "";
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onpause: (() => void) | null = null;
  onresume: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

describe("detectRtlFromText", () => {
  it("returns true for Hebrew-dominant text and false for Georgian/English", () => {
    expect(detectRtlFromText("ברכת המוציא לחם מן הארץ")).toBe(true);
    expect(detectRtlFromText("რა არის პურზე საკურთხებელი?")).toBe(false);
    expect(detectRtlFromText("What is the blessing over bread?")).toBe(false);
  });
});

describe("RabbiCharacterStage", () => {
  afterEach(() => cleanup());

  it("supports custom GIF asset overrides and renders all 6 visual states", async () => {
    const customAssets = {
      idle: "/custom/idle.gif",
      emerging: "/custom/emerging.gif",
      listening: "/custom/listening.gif",
      thinking: "/custom/thinking.gif",
      speaking: "/custom/speaking.gif",
      returning: "/custom/returning.gif",
    };

    const { rerender } = render(<RabbiCharacterStage state="idle" assets={customAssets} />);
    expect(screen.getByTestId("rabbi-character-stage").getAttribute("data-character-state")).toBe(
      "idle",
    );
    expect(screen.getByRole("img").getAttribute("src")).toBe("/custom/idle.gif");
    expect(screen.queryByTestId("voice-waveform")).toBeNull();

    rerender(<RabbiCharacterStage state="emerging" assets={customAssets} />);
    expect(screen.getByTestId("character-state-label").textContent).toContain("Emerging");
    await waitFor(
      () => {
        expect(screen.getByRole("img").getAttribute("src")).toBe("/custom/emerging.gif");
      },
      { timeout: 1500 },
    );

    rerender(<RabbiCharacterStage state="listening" assets={customAssets} />);
    expect(screen.getByTestId("voice-waveform")).toBeTruthy();
    await waitFor(
      () => {
        expect(screen.getByRole("img").getAttribute("src")).toBe("/custom/listening.gif");
      },
      { timeout: 1500 },
    );

    rerender(
      <RabbiCharacterStage state="thinking" assets={customAssets} thinkingProviderHint="Gemini" />,
    );
    expect(screen.getByTestId("character-state-label").textContent).toContain("Thinking… Gemini");
    expect(screen.queryByTestId("voice-waveform")).toBeNull();

    rerender(<RabbiCharacterStage state="speaking" assets={customAssets} />);
    expect(screen.getByTestId("voice-waveform")).toBeTruthy();
    await waitFor(
      () => {
        expect(screen.getByRole("img").getAttribute("src")).toBe("/custom/speaking.gif");
      },
      { timeout: 1500 },
    );

    rerender(<RabbiCharacterStage state="returning" assets={customAssets} />);
    expect(screen.getByTestId("character-state-label").textContent).toContain("Returning");
    await waitFor(
      () => {
        expect(screen.getByRole("img").getAttribute("src")).toBe("/custom/returning.gif");
      },
      { timeout: 1500 },
    );
  });
});

describe("VoiceAssistantWorkspace", () => {
  const speakSpy = vi.fn();
  const cancelSpy = vi.fn();
  const pauseSpy = vi.fn();
  const resumeSpy = vi.fn();

  beforeEach(() => {
    speakSpy.mockReset();
    cancelSpy.mockReset();
    pauseSpy.mockReset();
    resumeSpy.mockReset();

    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      writable: true,
      value: MockSpeechSynthesisUtterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      value: {
        speaking: false,
        pending: false,
        getVoices: () => [{ lang: "he-IL", name: "Mock Hebrew" }],
        speak: speakSpy,
        cancel: cancelSpy,
        pause: pauseSpy,
        resume: resumeSpy,
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("submits a Hebrew question, renders RTL answer with router metadata, triggers TTS, and handles Reset & Health Check", async () => {
    let sentMode: string | undefined;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/ai/fallback-ask")) {
        const body = JSON.parse(String(init?.body || "{}")) as { mode?: string };
        sentMode = body.mode;
        return new Response(
          JSON.stringify({
            ok: true,
            answer: 'על לחם מברכים "המוציא לחם מן הארץ" (ברכות לה ע"א) [1].',
            providerName: "Groq",
            modelUsed: "gpt-oss-120b",
            fallbackCount: 1,
            latencyMs: 412,
            tier: "practical_psak",
            tierLabel: "Psak",
            needsRag: true,
            reranked: true,
            sources: [
              {
                index: 1,
                ref: "Berakhot 35a",
                title: "Berakhot 35a — Blessing Over Bread",
                excerpt: "על הפת מברך המוציא לחם מן הארץ.",
                score: 0.94,
                url: "https://www.sefaria.org/Berakhot.35a",
              },
              {
                index: 2,
                ref: "Unsafe Source",
                title: "Unsafe Source",
                excerpt: "<b>plain</b> text",
                url: "javascript:alert(1)",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith("/api/health")) {
        return new Response(JSON.stringify(HEALTH_PAYLOAD), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<VoiceAssistantWorkspace />);

    // Compact 5-tier mode selector pill above the mic/input
    expect(screen.getByTestId("mode-btn-auto")).toBeTruthy();
    expect(screen.getByTestId("mode-btn-simple")).toBeTruthy();
    expect(screen.getByTestId("mode-btn-practical_psak")).toBeTruthy();
    expect(screen.getByTestId("mode-btn-source_lookup")).toBeTruthy();
    expect(screen.getByTestId("mode-btn-deep")).toBeTruthy();
    fireEvent.click(screen.getByTestId("mode-btn-practical_psak"));

    const input = screen.getByTestId("voice-text-input");
    fireEvent.change(input, { target: { value: "מה מברכים על לחם?" } });
    fireEvent.click(screen.getByTestId("voice-send-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("assistant-response-card")).toBeTruthy();
    });
    expect(sentMode).toBe("practical_psak");

    const answerEl = screen.getByTestId("assistant-response-text");
    expect(answerEl.getAttribute("dir")).toBe("rtl");
    expect(answerEl.textContent).toContain("המוציא לחם מן הארץ");

    const tierBadge = screen.getByTestId("response-tier-badge");
    expect(tierBadge.textContent).toContain("Psak");
    expect(tierBadge.textContent).toContain("RAG (2)");

    const metaEl = screen.getByTestId("response-provider-meta");
    expect(metaEl.textContent).toContain("Groq");
    expect(metaEl.textContent).toContain("gpt-oss-120b");
    expect(metaEl.textContent).toContain("1 fallback");

    // Collapsible Sources / წყაროები section
    expect(screen.getByTestId("sources-section")).toBeTruthy();
    expect(screen.queryByTestId("sources-list")).toBeNull();
    fireEvent.click(screen.getByTestId("sources-toggle-btn"));
    expect(screen.getByTestId("sources-list")).toBeTruthy();
    expect(screen.getByTestId("sources-toggle-btn").textContent).toContain("Sources / წყაროები");
    expect(screen.getByTestId("sources-toggle-btn").textContent).toContain("Cohere reranked");
    const safeLink = screen.getByRole("link", { name: "Berakhot 35a" });
    expect(safeLink.getAttribute("href")).toBe("https://www.sefaria.org/Berakhot.35a");
    expect(safeLink.getAttribute("rel")).toContain("noopener");
    expect(screen.getByTestId("source-item-1").querySelector("p")?.getAttribute("dir")).toBe("rtl");
    // Unsafe javascript: URL is not rendered as a link, and HTML tags render as literal plain text
    expect(screen.queryByRole("link", { name: "Unsafe Source" })).toBeNull();
    expect(screen.getByTestId("source-item-2").textContent).toContain("<b>plain</b> text");

    expect(speakSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("tts-play-btn")).toBeTruthy();
    expect(screen.getByTestId("tts-pause-btn")).toBeTruthy();
    expect(screen.getByTestId("tts-stop-btn")).toBeTruthy();

    // Pause control calls speechSynthesis.pause
    fireEvent.click(screen.getByTestId("tts-pause-btn"));
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    // Open Health Check modal and verify all 9 providers appear
    fireEvent.click(screen.getByTestId("open-health-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("health-check-modal")).toBeTruthy();
      expect(screen.getByTestId("health-row-gemini")).toBeTruthy();
      expect(screen.getByTestId("health-row-cohere")).toBeTruthy();
    });
    for (const p of HEALTH_PAYLOAD.providers) {
      expect(screen.getByTestId(`health-row-${p.providerId}`)).toBeTruthy();
    }

    // Reset button triggers returning state
    fireEvent.click(screen.getByRole("button", { name: "Close health check" }));
    fireEvent.click(screen.getByTestId("voice-reset-btn"));
    expect(screen.getByTestId("rabbi-character-stage").getAttribute("data-character-state")).toBe(
      "returning",
    );
  });

  it("falls back to POST /api/tts MP3 audio when no native Georgian voice exists and revokes object URL on reset", async () => {
    const createObjectURLSpy = vi.fn(() => "blob:mock-ka-audio");
    const revokeObjectURLSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectURLSpy,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectURLSpy,
    });

    const audioPlaySpy = vi.fn(async () => {});
    const audioPauseSpy = vi.fn();
    const audioState = { currentTime: 0 };

    class MockAudio {
      src: string;
      preload = "";
      duration = 4;
      ended = false;
      onplay: (() => void) | null = null;
      onpause: (() => void) | null = null;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(src: string) {
        this.src = src;
        audioState.currentTime = 2;
      }
      get currentTime() {
        return audioState.currentTime;
      }
      set currentTime(val: number) {
        audioState.currentTime = val;
      }
      play = audioPlaySpy;
      pause = audioPauseSpy;
    }

    vi.stubGlobal("Audio", MockAudio);

    const ttsCalls: Array<{ text: string; lang: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/ai/fallback-ask")) {
        return new Response(
          JSON.stringify({
            ok: true,
            answer: "პურზე ვკითხულობთ კურთხევას: ჰამოცი ლეხემ მინ ჰაარეც.",
            providerName: "Gemini",
            modelUsed: "gemini-3.5-flash-lite",
            fallbackCount: 0,
            latencyMs: 280,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith("/api/tts")) {
        ttsCalls.push(JSON.parse(String(init?.body || "{}")) as { text: string; lang: string });
        return new Response(new Uint8Array([0xff, 0xf3, 0x64, 0xc4]), {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "X-TTS-Voice": "ka-GE-GiorgiNeural",
          },
        });
      }
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<VoiceAssistantWorkspace />);

    // Select Georgian language
    fireEvent.click(screen.getByTestId("lang-btn-ka-GE"));
    fireEvent.change(screen.getByTestId("voice-text-input"), {
      target: { value: "რა კურთხევა იკითხება პურზე?" },
    });
    fireEvent.click(screen.getByTestId("voice-send-btn"));

    await waitFor(() => {
      expect(ttsCalls.length).toBe(1);
      expect(audioPlaySpy).toHaveBeenCalledTimes(1);
    });

    expect(ttsCalls[0]?.lang).toBe("ka-GE");
    expect(speakSpy).not.toHaveBeenCalled();
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("tts-source-label").textContent).toContain("ka-GE-GiorgiNeural");
    expect(screen.getByTestId("rabbi-character-stage").getAttribute("data-character-state")).toBe(
      "speaking",
    );

    // Pause pauses the <audio> element and moves mascot to idle
    fireEvent.click(screen.getByTestId("tts-pause-btn"));
    expect(audioPauseSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("rabbi-character-stage").getAttribute("data-character-state")).toBe(
      "idle",
    );

    // Resume replays the <audio> element and moves mascot back to speaking
    fireEvent.click(screen.getByTestId("tts-play-btn"));
    expect(audioPlaySpy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("rabbi-character-stage").getAttribute("data-character-state")).toBe(
      "speaking",
    );

    // Stop pauses & resets time and moves mascot to idle
    fireEvent.click(screen.getByTestId("tts-stop-btn"));
    expect(audioState.currentTime).toBe(0);
    expect(screen.getByTestId("rabbi-character-stage").getAttribute("data-character-state")).toBe(
      "idle",
    );

    // Reset revokes object URL
    fireEvent.click(screen.getByTestId("voice-reset-btn"));
    expect(revokeObjectURLSpy).toHaveBeenCalledWith("blob:mock-ka-audio");
  });
});
