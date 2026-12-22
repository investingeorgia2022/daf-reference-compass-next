import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockSendContextUpdate = vi.fn();
const mockSendClientContent = vi.fn();
const mockClose = vi.fn();
const mockConnect = vi.fn();

vi.mock("@google/genai/web", async () => {
  const actual = await vi.importActual<typeof import("@google/genai/web")>("@google/genai/web");
  return {
    ...actual,
    GoogleGenAI: class MockGoogleGenAI {
      live = {
        connect: (...args: unknown[]) => mockConnect(...args),
      };
    },
  };
});

import {
  buildCompanionModeBundle,
  buildLevelSwitchPrompt,
  buildRabbiSystemInstruction,
  buildStudyLevelDirective,
} from "../features/chavruta/chavrutaPrompt";
import {
  CHAVRUTA_DEFAULT_STUDY_LEVEL,
  CHAVRUTA_STUDY_LEVELS,
  CHAVRUTA_STUDY_LEVEL_STORAGE_KEY,
  getChavrutaLevelVerificationNote,
  getChavrutaStudyLevelMeta,
  loadChavrutaStudyLevel,
  normalizeChavrutaStudyLevel,
  saveChavrutaStudyLevel,
} from "../features/chavruta/chavrutaTypes";
import { buildChavrutaLiveWsUrl } from "../features/chavruta/useGeminiLiveChavruta";
import {
  attachChavrutaLiveBridge,
  type LiveBridgeClientSocket,
} from "../server/chavrutaLiveBridge";
import { ChavrutaPanel } from "../features/chavruta/ChavrutaPanel";

function createMockClientSocket() {
  const sent: Array<Record<string, unknown>> = [];
  let messageHandler: ((raw: string) => void) | null = null;
  let closeHandler: (() => void) | null = null;
  const socket: LiveBridgeClientSocket = {
    send: (data: string) => {
      sent.push(JSON.parse(data) as Record<string, unknown>);
    },
    close: vi.fn(),
    onMessage: (handler) => {
      messageHandler = handler;
    },
    onClose: (handler) => {
      closeHandler = handler;
    },
  };
  return {
    socket,
    sent,
    emitClientMessage: (payload: Record<string, unknown>) => {
      messageHandler?.(JSON.stringify(payload));
    },
    emitClose: () => {
      closeHandler?.();
    },
  };
}

describe("Chavruta Live adaptive study levels (zero-compromise verification)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockSendContextUpdate.mockReset();
    mockSendClientContent.mockReset();
    mockClose.mockReset();
    mockConnect.mockReset();
  });

  it("persists study level safely and falls back to intermediate on invalid values", () => {
    expect(loadChavrutaStudyLevel()).toBe(CHAVRUTA_DEFAULT_STUDY_LEVEL);
    expect(normalizeChavrutaStudyLevel("invalid")).toBe("intermediate");
    expect(normalizeChavrutaStudyLevel(" SCHOLAR ")).toBe("scholar");

    saveChavrutaStudyLevel("beginner");
    expect(window.localStorage.getItem(CHAVRUTA_STUDY_LEVEL_STORAGE_KEY)).toBe("beginner");
    expect(loadChavrutaStudyLevel()).toBe("beginner");

    window.localStorage.setItem(CHAVRUTA_STUDY_LEVEL_STORAGE_KEY, "nonsense");
    expect(loadChavrutaStudyLevel()).toBe("intermediate");
  });

  it("preserves 100% of anti-hallucination, Sefaria verification, calendar check, and verbatim rules at every level", () => {
    for (const level of CHAVRUTA_STUDY_LEVELS) {
      const directive = buildStudyLevelDirective(level);
      const system = buildRabbiSystemInstruction("ka", level);
      const bundle = buildCompanionModeBundle(
        {
          realmId: "talmud",
          folioLabel: "Berakhot 2a",
          tractateId: "Berakhot",
          dafId: "2a",
          marginalia: [],
        },
        "ka",
        level,
      );

      expect(directive).toContain("lookup_sefaria_source");
      expect(directive).toContain("luach ha-kavuah");
      expect(directive).toContain("verbatim");
      expect(directive).toContain("raya");
      expect(directive).toContain("svara");
      expect(directive).toContain(`\`${level}\``);

      expect(system).toMatch(/refuse to guess/i);
      expect(system).toMatch(/בעצם היום הזה/);
      expect(system).toContain("ACTIVE LANGUAGE DIRECTIVE");
      expect(system).toContain("ACTIVE STUDY LEVEL DIRECTIVE");

      expect(bundle).toContain(`SELECTED LEVEL: ${level.toUpperCase()}`);
      expect(getChavrutaStudyLevelMeta(level, "ka").label.length).toBeGreaterThan(0);
    }

    const switchPrompt = buildLevelSwitchPrompt("ka", "beginner", "Orach Chayim 550");
    expect(switchPrompt).toContain("lookup_sefaria_source");
    expect(switchPrompt).toContain("Orach Chayim 550");
    expect(getChavrutaLevelVerificationNote("ka")).toContain("Sefaria");
  });

  it("includes level in WebSocket URL only when supplied", () => {
    const withLevel = buildChavrutaLiveWsUrl({
      voice: "Orus",
      model: "gemini-4-live",
      lang: "ka",
      level: "scholar",
      relayUrl: "wss://relay.example.com/api/chavruta/live-ws",
    });
    expect(withLevel).toContain("level=scholar");

    const withoutLevel = buildChavrutaLiveWsUrl({
      voice: "Orus",
      model: "gemini-4-live",
      lang: "ka",
      relayUrl: "wss://relay.example.com/api/chavruta/live-ws",
    });
    expect(withoutLevel).not.toContain("level=");
  });

  it("updates study level mid-session via sendContextUpdate without disconnecting on gemini-4-live", async () => {
    mockConnect.mockImplementation(async (params: { callbacks?: { onopen?: () => void } }) => {
      params.callbacks?.onopen?.();
      return {
        sendContextUpdate: mockSendContextUpdate,
        sendClientContent: mockSendClientContent,
        sendRealtimeInput: vi.fn(),
        sendToolResponse: vi.fn(),
        close: mockClose,
      };
    });

    const mockClient = createMockClientSocket();
    attachChavrutaLiveBridge(mockClient.socket, {
      apiKeyOverride: "test-key-123",
      model: "gemini-4-live",
      lang: "ka",
      level: "beginner",
    });

    await waitFor(() => {
      expect(mockConnect).toHaveBeenCalledTimes(1);
    });

    const initialInstruction = mockConnect.mock.calls[0]?.[0]?.config?.systemInstruction as string;
    expect(initialInstruction).toContain("SELECTED LEVEL: BEGINNER");

    mockClient.emitClientMessage({ type: "update_level", level: "scholar" });

    expect(mockSendContextUpdate).toHaveBeenCalledTimes(1);
    const updatedInstruction = mockSendContextUpdate.mock.calls[0]?.[0]?.systemInstruction as string;
    expect(updatedInstruction).toContain("SELECTED LEVEL: SCHOLAR");
    expect(updatedInstruction).toContain("lookup_sefaria_source");
    expect(mockClose).not.toHaveBeenCalled();
    expect(mockClient.sent.some((m) => m["type"] === "level_updated" && m["level"] === "scholar" && m["method"] === "context_update")).toBe(true);
  });

  it("falls back silently to sendClientContent if sendContextUpdate throws", async () => {
    mockSendContextUpdate.mockImplementation(() => {
      throw new Error("unsupported");
    });
    mockConnect.mockImplementation(async (params: { callbacks?: { onopen?: () => void } }) => {
      params.callbacks?.onopen?.();
      return {
        sendContextUpdate: mockSendContextUpdate,
        sendClientContent: mockSendClientContent,
        sendRealtimeInput: vi.fn(),
        sendToolResponse: vi.fn(),
        close: mockClose,
      };
    });

    const mockClient = createMockClientSocket();
    attachChavrutaLiveBridge(mockClient.socket, {
      apiKeyOverride: "test-key-456",
      model: "gemini-4-live",
      lang: "en",
      level: "intermediate",
    });

    await waitFor(() => {
      expect(mockConnect).toHaveBeenCalledTimes(1);
    });

    mockClient.emitClientMessage({ type: "update_level", level: "advanced" });

    expect(mockSendClientContent).toHaveBeenCalledTimes(1);
    expect(mockSendClientContent.mock.calls[0]?.[0]?.turnComplete).toBe(false);
    expect(mockClient.sent.some((m) => m["type"] === "level_updated" && m["level"] === "advanced" && m["method"] === "client_content")).toBe(true);
  });

  it("keeps the quick bar and Settings drawer study level selectors synced inside ChavrutaPanel", () => {
    render(
      <ChavrutaPanel
        open={true}
        onClose={vi.fn()}
        passageContext={{
          folioLabel: "Berakhot 2a",
          tractateId: "Berakhot",
          dafId: "2a",
          marginalia: [],
        }}
        getPdfCanvas={() => null}
      />,
    );

    const trigger = screen.getByTestId("chavruta-level-dropdown-trigger");
    fireEvent.click(trigger);

    const quickBeginner = screen.getByTestId("chavruta-level-btn-beginner");
    expect(quickBeginner.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(quickBeginner);
    expect(window.localStorage.getItem(CHAVRUTA_STUDY_LEVEL_STORAGE_KEY)).toBe("beginner");

    fireEvent.click(trigger);
    expect(screen.getByTestId("chavruta-level-btn-beginner").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(trigger);

    const settingsBtn = screen.getByLabelText("Chavruta settings");
    fireEvent.click(settingsBtn);

    const settingsBeginner = screen.getByTestId("chavruta-settings-level-btn-beginner");
    expect(settingsBeginner.getAttribute("aria-pressed")).toBe("true");

    const settingsScholar = screen.getByTestId("chavruta-settings-level-btn-scholar");
    fireEvent.click(settingsScholar);

    expect(settingsScholar.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(trigger);
    expect(screen.getByTestId("chavruta-level-btn-scholar").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("chavruta-level-verification-note")).toBeTruthy();
    expect(window.localStorage.getItem(CHAVRUTA_STUDY_LEVEL_STORAGE_KEY)).toBe("scholar");
  });
});
