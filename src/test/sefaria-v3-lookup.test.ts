import { describe, expect, it, vi } from "vitest";
import { lookupSefariaSourceServer } from "@/server/chavrutaLiveBridge";

describe("Sefaria texts API v3 lookup", () => {
  it("reads Hebrew and English text with the exact edition metadata from v3", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({
        ref: "Shulchan Arukh, Orach Chayim 263:1",
        heRef: "שולחן ערוך אורח חיים רס״ג:א׳",
        versions: [
          {
            language: "he",
            actualLanguage: "he",
            versionTitle: "Shulchan Arukh, Vilna edition",
            text: ["יהא זהיר לעשות נר יפה."],
          },
          {
            language: "en",
            actualLanguage: "en",
            versionTitle: "Sefaria Community Translation",
            text: ["One should be careful to make a fine lamp."],
          },
        ],
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );

    const result = await lookupSefariaSourceServer(
      { ref: "Shulchan Arukh, Orach Chayim 263:1" },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.found).toBe(true);
    expect(result.textHe).toContain("יהא זהיר לעשות נר יפה");
    expect(result.textEn).toContain("One should be careful");
    expect(result.heVersionTitle).toBe("Shulchan Arukh, Vilna edition");
    expect(result.versionTitle).toBe("Sefaria Community Translation");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("/api/v3/texts/");
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("version=hebrew");
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("version=english");
  });

  it("falls back to V1 when the V3 request has a transient network failure", async () => {
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new Error("temporary network failure"))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ref: "Mishnah Shabbat 2:1",
        he: ["במה מדליקין ובמה אין מדליקין."],
        text: ["With what may one light?"],
        versionTitle: "Legacy English edition",
        heVersionTitle: "Legacy Hebrew edition",
      }), { status: 200, headers: { "Content-Type": "application/json" } }));

    const result = await lookupSefariaSourceServer(
      { ref: "Mishnah Shabbat 2:1" },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.found).toBe(true);
    expect(result.textHe).toContain("במה מדליקין");
    expect(result.textEn).toContain("With what may one light");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("/api/v3/texts/");
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain("/api/texts/");
  });

  it("falls back to V1 when V3 responds with a retryable HTTP error", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response("temporarily unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ref: "Mishnah Shabbat 2:1",
        he: ["במה מדליקין ובמה אין מדליקין."],
        text: ["With what may one light?"],
      }), { status: 200, headers: { "Content-Type": "application/json" } }));

    const result = await lookupSefariaSourceServer(
      { ref: "Mishnah Shabbat 2:1" },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.found).toBe(true);
    expect(result.textHe).toContain("במה מדליקין");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain("/api/texts/");
  });

  it("falls back to the legacy endpoint only when v3 has no usable text", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ref: "Mishnah Shabbat 2:1",
        versions: [],
      }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ref: "Mishnah Shabbat 2:1",
        he: ["במה מדליקין ובמה אין מדליקין."],
        text: ["With what may one light?"],
        versionTitle: "Legacy English edition",
        heVersionTitle: "Legacy Hebrew edition",
      }), { status: 200, headers: { "Content-Type": "application/json" } }));

    const result = await lookupSefariaSourceServer(
      { ref: "Mishnah Shabbat 2:1" },
      fetchImpl as unknown as typeof fetch,
    );

    expect(result.found).toBe(true);
    expect(result.textHe).toContain("במה מדליקין");
    expect(result.textEn).toContain("With what may one light");
    expect(result.versionTitle).toBe("Legacy English edition");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("/api/v3/texts/");
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain("/api/texts/");
  });
});
