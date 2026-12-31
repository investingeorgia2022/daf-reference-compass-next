import { afterEach, describe, expect, it, vi } from "vitest";
import { geminiSpeak, modelChain } from "@/server/geminiRouter";

const auto = { mode: "auto" as const, fixedModel: "gemini-flash-latest", complexModel: "" };

describe("gemini model router", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("routes quick word lookups to Flash-Lite, then falls back to Flash", () => {
    expect(modelChain(auto, "lite")).toEqual(["gemini-flash-lite-latest", "gemini-flash-latest"]);
  });
  it("routes deep commentary analysis to Pro with Flash fallback", () => {
    expect(modelChain(auto, "deep")).toEqual([
      "gemini-pro-latest",
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
    ]);
  });
  it("uses the user's complex model (e.g. Argon) for complex tasks", () => {
    expect(modelChain({ ...auto, complexModel: "argon-x" }, "complex")).toEqual([
      "argon-x",
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
    ]);
  });
  it("fixed mode uses the chosen model for every task", () => {
    expect(modelChain({ ...auto, mode: "fixed", fixedModel: "gemini-pro-latest" }, "lite")[0]).toBe(
      "gemini-pro-latest",
    );
  });

  it("falls back to next TTS model on 429 and caches repeated phrases", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        data: btoa("hello-pcm"),
                        mimeType: "audio/pcm;rate=24000",
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    const first = await geminiSpeak("test-key", "გისმენთ", "Iapetus", { useCache: true });
    expect(first.slice(0, 4)).toEqual(new Uint8Array([0x52, 0x49, 0x46, 0x46])); // RIFF
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("gemini-3.1-flash-tts-preview");
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("gemini-2.5-flash-preview-tts");

    const second = await geminiSpeak("test-key", "გისმენთ", "Iapetus", { useCache: true });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
