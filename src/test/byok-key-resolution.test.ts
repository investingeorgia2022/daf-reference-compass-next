import { beforeEach, describe, expect, it } from "vitest";
import {
  BYOK_HEADER_NAME,
  GeminiBusyError,
  GeminiKeyError,
  isAllowByokEnabled,
  isAllowedRequestOrigin,
  resolveGeminiKey,
} from "@/server/geminiRouter";
import { errorResponse } from "@/server/talmudAi";
import {
  clearByokKey,
  DEFAULT_GEMINI,
  geminiHeaders,
  hasActiveByokKey,
  loadGeminiSettings,
  saveGeminiSettings,
  shouldAttachGeminiHeaders,
} from "@/talmud/utils/geminiSettings";

describe("isAllowByokEnabled", () => {
  const prev = process.env["ALLOW_BYOK"];
  const restore = () => {
    if (prev === undefined) delete process.env["ALLOW_BYOK"];
    else process.env["ALLOW_BYOK"] = prev;
  };

  it("enables BYOK by default when ALLOW_BYOK is unset or true, and disables only on explicit false/0/off", () => {
    try {
      delete process.env["ALLOW_BYOK"];
      expect(isAllowByokEnabled()).toBe(true);
      process.env["ALLOW_BYOK"] = "";
      expect(isAllowByokEnabled()).toBe(true);
      process.env["ALLOW_BYOK"] = "true";
      expect(isAllowByokEnabled()).toBe(true);
      process.env["ALLOW_BYOK"] = "false";
      expect(isAllowByokEnabled()).toBe(false);
      process.env["ALLOW_BYOK"] = "0";
      expect(isAllowByokEnabled()).toBe(false);
      process.env["ALLOW_BYOK"] = "off";
      expect(isAllowByokEnabled()).toBe(false);
    } finally {
      restore();
    }
  });
});

describe("resolveGeminiKey", () => {
  it("ignores X-User-Gemini-Key when allowByok is false", () => {
    const req = new Request("https://daf.linguavision.net/api/talmud/translate-professional", {
      headers: { [BYOK_HEADER_NAME]: "user-secret-key" },
    });
    expect(resolveGeminiKey(req, "system-secret-key", false)).toEqual({
      apiKey: "system-secret-key",
      source: "system",
    });
    expect(resolveGeminiKey(req, "", false)).toEqual({
      apiKey: "",
      source: "none",
    });
  });

  it("uses X-User-Gemini-Key when allowByok is true", () => {
    const req = new Request("https://daf.linguavision.net/api/talmud/translate-professional", {
      headers: { [BYOK_HEADER_NAME]: "  user-secret-key  " },
    });
    expect(resolveGeminiKey(req, "system-secret-key", true)).toEqual({
      apiKey: "user-secret-key",
      source: "byok",
    });
  });

  it("never reads API keys from URL query parameters or legacy x-gemini-key header", () => {
    const req = new Request(
      "https://daf.linguavision.net/api/talmud/translate-professional?key=query-key&apiKey=query-key-2",
      {
        headers: { "x-gemini-key": "legacy-header-key" },
      },
    );
    expect(resolveGeminiKey(req, "system-secret-key", true)).toEqual({
      apiKey: "system-secret-key",
      source: "system",
    });
    expect(resolveGeminiKey(req, undefined, true)).toEqual({
      apiKey: "",
      source: "none",
    });
  });

  it("falls back to systemKey only when no user header is provided", () => {
    const req = new Request("https://daf.linguavision.net/api/talmud/translate-professional");
    expect(resolveGeminiKey(req, "sys-key", true)).toEqual({
      apiKey: "sys-key",
      source: "system",
    });
  });
});

describe("isAllowedRequestOrigin", () => {
  it("allows daf.linguavision.net, localhost dev hosts, matching host, and missing origin", () => {
    expect(
      isAllowedRequestOrigin(
        new Request("https://daf.linguavision.net/api/x", {
          headers: { origin: "https://daf.linguavision.net" },
        }),
      ),
    ).toBe(true);
    expect(
      isAllowedRequestOrigin(
        new Request("http://localhost:3000/api/x", {
          headers: { origin: "http://localhost:3000" },
        }),
      ),
    ).toBe(true);
    expect(
      isAllowedRequestOrigin(
        new Request("http://127.0.0.1:5173/api/x", {
          headers: { origin: "http://127.0.0.1:5173" },
        }),
      ),
    ).toBe(true);
    expect(
      isAllowedRequestOrigin(
        new Request("https://preview.example.org/api/x", {
          headers: { origin: "https://preview.example.org", host: "preview.example.org" },
        }),
      ),
    ).toBe(true);
    expect(isAllowedRequestOrigin(new Request("https://daf.linguavision.net/api/x"))).toBe(true);
  });

  it("rejects untrusted cross-site origins", () => {
    expect(
      isAllowedRequestOrigin(
        new Request("https://daf.linguavision.net/api/x", {
          headers: { origin: "https://evil.example.com", host: "daf.linguavision.net" },
        }),
      ),
    ).toBe(false);
  });
});

describe("BYOK non-fallback error responses", () => {
  it("returns explicit 401/403/429 responses when source is byok", async () => {
    const r401 = errorResponse(new GeminiKeyError("invalid_key", 401), "byok");
    expect(r401.status).toBe(401);
    expect(await r401.json()).toMatchObject({ code: "byok_invalid_key", source: "byok" });

    const r403 = errorResponse(new GeminiKeyError("forbidden_key", 403), "byok");
    expect(r403.status).toBe(403);
    expect(await r403.json()).toMatchObject({ code: "byok_forbidden", source: "byok" });

    const r429 = errorResponse(new GeminiBusyError(429), "byok");
    expect(r429.status).toBe(429);
    expect(r429.headers.get("Retry-After")).toBe("30");
    expect(await r429.json()).toMatchObject({ code: "byok_quota_exceeded", source: "byok" });
  });
});

describe("client geminiSettings BYOK storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearByokKey();
  });

  it("stores key only in sessionStorage and never in localStorage", () => {
    saveGeminiSettings({
      ...DEFAULT_GEMINI,
      apiKey: "AIzaTestKey123",
      byokEnabled: true,
      mode: "fixed",
      fixedModel: "gemini-pro-latest",
    });

    const localRaw = window.localStorage.getItem("talmud-gemini-settings-v1") || "";
    const sessionRaw = window.sessionStorage.getItem("talmud-gemini-byok-session-v1") || "";

    expect(localRaw).not.toContain("AIzaTestKey123");
    expect(localRaw).not.toContain("byokEnabled");
    expect(sessionRaw).toContain("AIzaTestKey123");
    expect(hasActiveByokKey()).toBe(true);
    expect(geminiHeaders()[BYOK_HEADER_NAME]).toBe("AIzaTestKey123");
  });

  it("scrubs legacy apiKey from localStorage on load", () => {
    window.localStorage.setItem(
      "talmud-gemini-settings-v1",
      JSON.stringify({ apiKey: "legacy-local-key", mode: "auto" }),
    );
    const loaded = loadGeminiSettings();
    expect(loaded.apiKey).toBe("");
    expect(loaded.byokEnabled).toBe(false);
    expect(window.localStorage.getItem("talmud-gemini-settings-v1")).not.toContain(
      "legacy-local-key",
    );
  });

  it("sends X-User-Gemini-Key only when byokEnabled is true and clears cleanly", () => {
    saveGeminiSettings({
      ...DEFAULT_GEMINI,
      apiKey: "AIzaTestKey456",
      byokEnabled: false,
    });
    expect(hasActiveByokKey()).toBe(false);
    expect(geminiHeaders()).toEqual({});

    saveGeminiSettings({
      ...DEFAULT_GEMINI,
      apiKey: "AIzaTestKey456",
      byokEnabled: true,
    });
    expect(hasActiveByokKey()).toBe(true);
    expect(geminiHeaders()[BYOK_HEADER_NAME]).toBe("AIzaTestKey456");

    clearByokKey();
    expect(hasActiveByokKey()).toBe(false);
    expect(geminiHeaders()).toEqual({});
    expect(window.sessionStorage.getItem("talmud-gemini-byok-session-v1")).toBeNull();
  });

  it("attaches BYOK headers to same-origin /api/talmud/*, /api/chavruta/*, and /api/torah/* requests only", () => {
    expect(
      shouldAttachGeminiHeaders("/api/chavruta/analyze-context", "https://daf.linguavision.net"),
    ).toBe(true);
    expect(
      shouldAttachGeminiHeaders(
        "https://daf.linguavision.net/api/chavruta/generate-visual",
        "https://daf.linguavision.net",
      ),
    ).toBe(true);
    expect(
      shouldAttachGeminiHeaders("/api/talmud/sefaria", "https://daf.linguavision.net"),
    ).toBe(true);
    expect(
      shouldAttachGeminiHeaders("/api/torah/ask", "https://daf.linguavision.net"),
    ).toBe(true);
    expect(
      shouldAttachGeminiHeaders(
        "https://evil.example.com/api/torah/ask",
        "https://daf.linguavision.net",
      ),
    ).toBe(false);
    expect(
      shouldAttachGeminiHeaders(
        "https://evil.example.com/api/chavruta/analyze-context",
        "https://daf.linguavision.net",
      ),
    ).toBe(false);
    expect(
      shouldAttachGeminiHeaders("/api/other/route", "https://daf.linguavision.net"),
    ).toBe(false);
  });
});
