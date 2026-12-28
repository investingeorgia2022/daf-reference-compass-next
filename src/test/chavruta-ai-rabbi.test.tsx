import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  CHAVRUTA_DISCLAIMER_BADGE,
  NAVIGATE_TO_SOURCE_TOOL_DECLARATION,
  NAVIGATE_TO_SOURCE_TOOL_NAME,
  RABBI_AVRAHAM_SYSTEM_INSTRUCTION,
  SET_RABBI_STATE_TOOL_DECLARATION,
  buildCompanionModeBundle,
  buildOpeningGreetingPrompt,
  buildRabbiSystemInstruction,
  buildResumeAfterInterruptPrompt,
  formatPassageContextText,
  normalizeChavrutaLang,
} from '../features/chavruta/chavrutaPrompt';
import {
  isSameActiveSource,
  validateAndParseSourceRef,
  validateNavigateSourceArgs,
} from '../features/chavruta/sourceNavigation';
import {
  NAVIGATE_TO_SOURCE_DECLARATION,
  attachChavrutaLiveBridge,
  classifyWsCloseCode,
  isAllowedWsOrigin,
  logWsOriginRejection,
  processLiveToolCalls,
  sanitizeWsDiagnosticReason,
  type LiveBridgeClientSocket,
} from '../server/chavrutaLiveBridge';
import {
  DEFAULT_CHAVRUTA_LIVE_WS_RELAY_URL,
  buildChavrutaLiveWsUrl,
} from '../features/chavruta/useGeminiLiveChavruta';
import {
  base64ToUint8,
  computeRmsLevel,
  downsampleFloat32,
  float32ToPcm16Bytes,
  pcm16BytesToFloat32,
  uint8ToBase64,
} from '../features/chavruta/audioPcm';
import { RabbiAvatarStage } from '../features/chavruta/RabbiAvatarStage';
import { ChavrutaPanel } from '../features/chavruta/ChavrutaPanel';
import {
  RABBI_CACHE_NAME,
  RABBI_MEDIA_URLS,
  clearRabbiCache,
  downloadRabbiAssetsOffline,
  getRabbiCacheStatus,
  hasStorageHeadroom,
} from '../features/chavruta/rabbiCache';
import {
  CHAVRUTA_MOBILE_SPLIT_DEFAULT_RATIO,
  CHAVRUTA_MOBILE_SPLIT_STORAGE_KEY,
  CHAVRUTA_SPLIT_DEFAULT_RATIO,
  CHAVRUTA_SPLIT_STORAGE_KEY,
  clampChavrutaMobileSplitRatio,
  clampChavrutaSplitRatio,
  loadChavrutaMobileSplitRatio,
  loadChavrutaSplitRatio,
  saveChavrutaMobileSplitRatio,
  saveChavrutaSplitRatio,
} from '../features/chavruta/splitLayout';
import type { ChavrutaPassageContext } from '../features/chavruta/chavrutaTypes';

const sampleContext: ChavrutaPassageContext = {
  folioLabel: 'Berakhot 2a',
  tractateId: 'berakhot',
  dafId: '2a',
  tractateNameHe: 'ברכות',
  tractateNameKa: 'ბერახოთი',
  dafMarkHe: 'דף ב׳ ע״א',
  activeSection: 'gemara',
  selectedHotspotWord: 'מאימתי',
  selectedLineTextHe: 'מאימתי קורין את שמע בערבין משעה שהכהנים נכנסים',
  gemaraTextHe: 'תנא היכא קאי דקתני מאימתי תנא אקרא קאי',
  marginalia: [
    {
      category: 'Rashi',
      label: 'מאימתי קורין',
      textHe: 'רש״י: זמן קריאת שמע של ערבית',
      translation: 'საღამოს შემაყის კითხვის დრო',
    },
    {
      category: 'Masoret HaShas',
      label: 'א',
      textHe: 'פסחים קח:',
    },
  ],
};

describe('chavrutaPrompt', () => {
  it('defines Rabbi Avraham persona, disclaimer, and set_rabbi_state tool declaration', () => {
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toContain('Rabbi Avraham');
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toContain('set_rabbi_state');
    expect(SET_RABBI_STATE_TOOL_DECLARATION.name).toBe('set_rabbi_state');
    expect(SET_RABBI_STATE_TOOL_DECLARATION.behavior).toBe('NON_BLOCKING');
    expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toContain(NAVIGATE_TO_SOURCE_TOOL_NAME);
    expect(NAVIGATE_TO_SOURCE_TOOL_DECLARATION.name).toBe('navigate_to_source');
    expect(NAVIGATE_TO_SOURCE_TOOL_DECLARATION.behavior).toBe('NON_BLOCKING');
    expect(NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.properties.kind.enum).toEqual([
      'talmud',
      'sefaria',
      'tanakh',
      'halakha',
    ]);
    expect(NAVIGATE_TO_SOURCE_TOOL_DECLARATION.parameters.properties.mode.enum).toEqual([
      'in_app',
      'open_sefaria',
    ]);
    expect(CHAVRUTA_DISCLAIMER_BADGE).toContain('Not a Halachic Authority');
  });

  it('formats active folio, focused word, gemara text, and marginalia cleanly', () => {
    const formatted = formatPassageContextText(sampleContext);
    expect(formatted).toContain('Active Folio: Berakhot 2a (דף ב׳ ע״א)');
    expect(formatted).toContain('Focused Word/Hotspot: מאימתי');
    expect(formatted).toContain('מאימתי קורין את שמע');
    expect(formatted).toContain('Rashi [מאימתי קורין]');
    expect(formatted).toContain('Masoret HaShas [א]');
  });

  it('builds a zero-API Companion Mode bundle with disclaimer and instructions', () => {
    const bundle = buildCompanionModeBundle(sampleContext);
    expect(bundle).toContain(CHAVRUTA_DISCLAIMER_BADGE);
    expect(bundle).toContain('SYSTEM INSTRUCTIONS (RABBI AVRAHAM)');
    expect(bundle).toContain('CURRENT VILNA DAF CONTEXT');
    expect(bundle).toContain('Berakhot 2a');
  });
});

describe('audioPcm helpers', () => {
  it('round-trips Float32 <-> 16-bit LE PCM <-> base64 accurately', () => {
    const input = new Float32Array([0, 0.5, -0.5, 0.99, -0.99]);
    const pcmBytes = float32ToPcm16Bytes(input);
    const b64 = uint8ToBase64(pcmBytes);
    const decodedBytes = base64ToUint8(b64);
    const restored = pcm16BytesToFloat32(decodedBytes);

    expect(restored.length).toBe(input.length);
    for (let i = 0; i < input.length; i += 1) {
      expect(Math.abs((restored[i] ?? 0) - (input[i] ?? 0))).toBeLessThan(0.001);
    }
  });

  it('downsamples 48kHz audio to 16kHz and computes normalized RMS level', () => {
    const input = new Float32Array(480).fill(0.25);
    const resampled = downsampleFloat32(input, 48000, 16000);
    expect(resampled.length).toBe(160);
    expect(Math.abs((resampled[0] ?? 0) - 0.25)).toBeLessThan(0.0001);
    expect(computeRmsLevel(resampled)).toBeGreaterThan(0.8);
    expect(computeRmsLevel(new Float32Array(16))).toBe(0);
  });
});

describe('RabbiAvatarStage', () => {
  it('falls back cleanly from missing portrait.webp -> portrait.png -> silhouette SVG', () => {
    render(<RabbiAvatarStage state="challenging" audioLevel={0.4} isLive={true} />);

    expect(screen.getByTestId('rabbi-avatar-stage')).toHaveAttribute(
      'data-rabbi-state',
      'challenging'
    );
    expect(screen.getByText('Challenging')).toBeInTheDocument();

    const firstImg = screen.getByRole('img', { name: /Rabbi Avraham portrait/i });
    fireEvent.error(firstImg);
    const secondImg = screen.getByRole('img', { name: /Rabbi Avraham portrait/i });
    fireEvent.error(secondImg);

    expect(screen.getByTestId('rabbi-silhouette-fallback')).toBeInTheDocument();
  });
});

describe('ChavrutaPanel', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  it('renders disclaimer badge, switches to Companion Mode, and copies bundle', async () => {
    render(
      <ChavrutaPanel
        open={true}
        isWide={false}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
      />
    );

    expect(screen.getByTestId('chavruta-disclaimer-badge')).toHaveTextContent(
      CHAVRUTA_DISCLAIMER_BADGE
    );

    fireEvent.click(screen.getByRole('tab', { name: /Companion Mode/i }));
    expect(screen.getByTestId('chavruta-companion-mode')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('chavruta-copy-bundle-btn'));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
    });
    const copiedArg = String(
      (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] ?? ''
    );
    expect(copiedArg).toContain('Berakhot 2a');
  });

  it('renders voice and model selectors inside settings without requiring a client API key', () => {
    render(
      <ChavrutaPanel
        open={true}
        isWide={true}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
      />
    );

    expect(screen.getByRole('tab', { name: /^Live Mode$/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Chavruta settings/i }));
    expect(screen.getByTestId('chavruta-settings-drawer')).toBeInTheDocument();
    expect(screen.queryByLabelText('Gemini API key')).not.toBeInTheDocument();

    const voiceSelect = screen.getByLabelText('Rabbi voice') as HTMLSelectElement;
    fireEvent.change(voiceSelect, { target: { value: 'Charon' } });
    expect(voiceSelect.value).toBe('Charon');

    const modelSelect = screen.getByLabelText('Gemini Live model') as HTMLSelectElement;
    fireEvent.change(modelSelect, { target: { value: 'gemini-4-live' } });
    expect(modelSelect.value).toBe('gemini-4-live');
  });

  it('validates WebSocket upgrade origin and reports missing server key cleanly', () => {
    expect(isAllowedWsOrigin('https://app.example.com', 'app.example.com')).toBe(true);
    expect(
      isAllowedWsOrigin('https://app.example.com', 'localhost:3000', 'app.example.com, proxy')
    ).toBe(true);
    expect(
      isAllowedWsOrigin(
        'https://daf.linguavision.net',
        'daf-reference-compass-next.investingeorgia2022.workers.dev'
      )
    ).toBe(true);
    expect(
      isAllowedWsOrigin(
        'http://localhost:3000',
        'daf-reference-compass-next.investingeorgia2022.workers.dev'
      )
    ).toBe(true);
    expect(
      isAllowedWsOrigin(
        'http://127.0.0.1:5173',
        'daf-reference-compass-next.investingeorgia2022.workers.dev'
      )
    ).toBe(true);
    expect(isAllowedWsOrigin('https://evil.example.com', 'app.example.com')).toBe(false);
    expect(isAllowedWsOrigin(null, 'app.example.com')).toBe(true);

    // buildChavrutaLiveWsUrl: explicit env/relay override wins and preserves query params
    expect(
      buildChavrutaLiveWsUrl({
        voice: 'Orus',
        model: 'gemini-live-2.5-flash-preview',
        lang: 'ka',
        relayUrl: 'wss://custom.example.com/ws',
        hostname: 'localhost',
        host: 'localhost:3000',
        protocol: 'http:',
      })
    ).toBe(
      'wss://custom.example.com/ws?voice=Orus&model=gemini-live-2.5-flash-preview&lang=ka'
    );

    // Vercel / daf.linguavision.net falls back directly to Cloudflare Worker relay
    expect(
      buildChavrutaLiveWsUrl({
        voice: 'Charon',
        model: 'gemini-4-live',
        lang: 'he',
        relayUrl: '',
        hostname: 'daf.linguavision.net',
        host: 'daf.linguavision.net',
        protocol: 'https:',
      })
    ).toBe(
      `${DEFAULT_CHAVRUTA_LIVE_WS_RELAY_URL}?voice=Charon&model=gemini-4-live&lang=he`
    );
    expect(
      buildChavrutaLiveWsUrl({
        voice: 'Orus',
        model: 'gemini-4-live',
        lang: 'en',
        relayUrl: '',
        hostname: 'daf-preview.vercel.app',
        host: 'daf-preview.vercel.app',
        protocol: 'https:',
      })
    ).toBe(`${DEFAULT_CHAVRUTA_LIVE_WS_RELAY_URL}?voice=Orus&model=gemini-4-live&lang=en`);

    // Local dev keeps same-origin WS endpoint
    expect(
      buildChavrutaLiveWsUrl({
        voice: 'Orus',
        model: 'gemini-4-live',
        lang: 'ka',
        relayUrl: '',
        hostname: 'localhost',
        host: 'localhost:3000',
        protocol: 'http:',
      })
    ).toBe('ws://localhost:3000/api/chavruta/live-ws?voice=Orus&model=gemini-4-live&lang=ka');

    // Structured close classification & secret redaction
    expect(classifyWsCloseCode(1008, 'idle timeout')).toBe('policy_or_idle_timeout');
    expect(classifyWsCloseCode(1011, 'internal error')).toBe('internal_or_quota_error');
    expect(classifyWsCloseCode(429, 'too many requests')).toBe('rate_limited');
    expect(classifyWsCloseCode(1011, 'RESOURCE_EXHAUSTED quota')).toBe('rate_limited');
    expect(
      sanitizeWsDiagnosticReason(
        'connect failed wss://x?key=secret123&access_token=tok456 AIzaSyFakeKey1234567890 Bearer abc.def'
      )
    ).not.toMatch(/secret123|tok456|AIzaSyFakeKey1234567890|abc\.def/);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      logWsOriginRejection('https://evil.example.com/secret?token=xyz');
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = String(warnSpy.mock.calls[0]?.[0] ?? '');
      expect(JSON.parse(logged)).toMatchObject({
        scope: 'chavruta-live-ws',
        event: 'origin_rejected',
        category: 'origin_rejected',
        code: 403,
        originHost: 'evil.example.com',
      });
      expect(logged).not.toContain('token=xyz');
    } finally {
      warnSpy.mockRestore();
    }

    const sent: string[] = [];
    const closeSpy = vi.fn();
    const socket: LiveBridgeClientSocket = {
      send: (d) => sent.push(d),
      close: closeSpy,
      onMessage: () => undefined,
      onClose: () => undefined,
    };

    const prevKey = process.env['GEMINI_API_KEY'];
    delete process.env['GEMINI_API_KEY'];
    try {
      attachChavrutaLiveBridge(socket, { apiKeyOverride: '' });
    } finally {
      if (prevKey !== undefined) process.env['GEMINI_API_KEY'] = prevKey;
    }

    expect(sent.length).toBe(1);
    expect(JSON.parse(sent[0] ?? '{}')).toMatchObject({
      type: 'error',
      code: 'missing_gemini_api_key',
    });
    expect(closeSpy).toHaveBeenCalledWith(1011, 'missing_gemini_api_key');
  });

  it('shows isolated rabbi cache status and PDF-safe note inside settings drawer', async () => {
    const deleteSpy = vi.fn().mockResolvedValue(true);
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        open: vi.fn().mockResolvedValue({
          match: vi.fn().mockResolvedValue(new Response('ok', { status: 200 })),
          put: vi.fn().mockResolvedValue(undefined),
        }),
        delete: deleteSpy,
      },
    });

    render(
      <ChavrutaPanel
        open={true}
        isWide={false}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Chavruta settings/i }));
    await waitFor(() => {
      expect(screen.getByTestId('rabbi-cache-status')).toHaveTextContent('6/6');
    });
    expect(screen.getByTestId('rabbi-cache-controls')).toHaveTextContent(
      'your offline PDFs and Perush Chavruta data stay untouched'
    );

    fireEvent.click(screen.getByTestId('rabbi-cache-clear-btn'));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(RABBI_CACHE_NAME);
    });
  });

  it('keeps teacher controls, settings drawer, and copy action outside vertical scroll containers', () => {
    const hasScrollableAncestor = (el: HTMLElement): boolean => {
      let current: HTMLElement | null = el.parentElement;
      while (current) {
        if (current.className.includes('overflow-y-auto')) return true;
        current = current.parentElement;
      }
      return false;
    };

    render(
      <ChavrutaPanel
        open={true}
        isWide={true}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
      />
    );

    const panel = screen.getByTestId('chavruta-ai-panel');
    expect(panel.className).toContain('min-w-0');
    expect(panel.className).toContain('max-w-full');
    expect(panel.className).toContain('overflow-x-clip');

    const toolbar = screen.getByTestId('chavruta-controls-toolbar');
    const leftRail = screen.getByTestId('chavruta-left-rail');
    const rightRail = screen.getByTestId('chavruta-right-rail');
    expect(leftRail.children).toHaveLength(8);
    expect(rightRail.children).toHaveLength(8);
    expect(toolbar.className).toContain('min-w-0');
    expect(toolbar.className).toContain('max-w-full');
    expect(toolbar.className).not.toContain('overflow-y-auto');
    expect(hasScrollableAncestor(toolbar)).toBe(false);

    for (const label of [
      /^Start$/i,
      /Unmute microphone/i,
      /Interrupt Rabbi Avraham/i,
      /Study This Passage/i,
      /Send Page Snapshot/i,
      /Toggle transcript/i,
      /Offline video cache controls/i,
      /Toggle active Hebrew line/i,
    ]) {
      const btn = screen.getByRole('button', { name: label });
      expect(toolbar.contains(btn)).toBe(true);
      expect(hasScrollableAncestor(btn)).toBe(false);
    }

    fireEvent.click(screen.getByRole('button', { name: /Chavruta settings/i }));
    const settingsDrawer = screen.getByTestId('chavruta-settings-drawer');
    expect(settingsDrawer.className).toContain('overflow-y-auto');
    expect(settingsDrawer.className).toContain('overscroll-contain');
    expect(settingsDrawer.contains(toolbar)).toBe(false);
    expect(screen.getByTestId('chavruta-settings-close-btn')).toBeInTheDocument();
    expect(screen.getByTestId('rabbi-cache-save-btn')).toBeInTheDocument();
    expect(screen.getByTestId('rabbi-cache-clear-btn')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('chavruta-settings-drawer')).not.toBeInTheDocument();

    // Transcript drawer is the scroll-isolated container
    fireEvent.click(screen.getByRole('button', { name: /Toggle transcript/i }));
    const transcriptDrawer = screen.getByTestId('chavruta-transcript-drawer');
    expect(transcriptDrawer.className).toContain('overflow-y-auto');
    expect(transcriptDrawer.contains(toolbar)).toBe(false);

    // Companion mode keeps Copy Bundle button above the scrollable preview
    fireEvent.click(screen.getByRole('tab', { name: /Companion Mode/i }));
    const copyBtn = screen.getByTestId('chavruta-copy-bundle-btn');
    expect(hasScrollableAncestor(copyBtn)).toBe(false);
    const preview = screen.getByTestId('chavruta-companion-mode').querySelector('pre');
    expect(preview?.className).toContain('overflow-y-auto');
  });

  it('distributes controls symmetrically left/right, glides rails away on expand with floating Start/Stop/Mic/Text dock, and reveals them on hover', async () => {
    class MockWebSocket {
      static OPEN = 1;
      static instances: MockWebSocket[] = [];
      readyState = MockWebSocket.OPEN;
      sent: Array<Record<string, unknown>> = [];
      onmessage: ((event: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: ((event: { code: number; reason: string }) => void) | null = null;
      constructor() {
        MockWebSocket.instances.push(this);
      }
      send(raw: string) {
        this.sent.push(JSON.parse(raw) as Record<string, unknown>);
      }
      close() {
        this.readyState = 3;
      }
      emit(payload: Record<string, unknown>) {
        this.onmessage?.({ data: JSON.stringify(payload) });
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);
    const onToggleWide = vi.fn();
    try {
      const { rerender } = render(
        <ChavrutaPanel
          open={true}
          isWide={false}
          onToggleWide={onToggleWide}
          onClose={vi.fn()}
          passageContext={sampleContext}
          getPdfCanvas={() => null}
          onNavigateSource={() => true}
        />
      );

      const panel = screen.getByTestId('chavruta-ai-panel');
      const toolbar = screen.getByTestId('chavruta-controls-toolbar');
      expect(toolbar.contains(screen.getByRole('tab', { name: /^Live Mode$/i }))).toBe(true);
      expect(toolbar.contains(screen.getByRole('tab', { name: /Companion Mode/i }))).toBe(true);
      expect(screen.getByTestId('chavruta-daf-badge')).toBeInTheDocument();
      expect(toolbar.contains(screen.getByTestId('chavruta-disclaimer-badge'))).toBe(true);

      // Disclaimer info icon toggles compact note
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('chavruta-disclaimer-badge'));
      expect(screen.getByRole('note')).toHaveTextContent(CHAVRUTA_DISCLAIMER_BADGE);

      // Close disclaimer first via Escape (must not trigger onToggleWide when compact)
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
      expect(onToggleWide).not.toHaveBeenCalled();

      // RTL Hebrew passage line starts collapsed to maximize video height
      expect(screen.queryByTestId('chavruta-rtl-passage-line')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('chavruta-toggle-rtl-line'));
      expect(screen.getByTestId('chavruta-rtl-passage-line')).toHaveTextContent('מאימתי');

      // Stage container gets flex-1 min-h-[340px] priority and uncropped object-contain framing
      const stage = screen.getByTestId('rabbi-avatar-stage');
      expect(stage.parentElement?.className).toContain('flex-1');
      expect(stage.parentElement?.className).toContain('min-h-[340px]');
      expect(stage.className).toContain('flex-1');
      const portraitImg = screen.getByRole('img', { name: /Rabbi Avraham portrait/i });
      expect(portraitImg.className).toContain('object-contain');

      // Sync a source so Synced to <ref> indicator stays visible in identity strip
      fireEvent.click(screen.getByRole('button', { name: /^Start$/i }));
      const ws = MockWebSocket.instances[0]!;
      act(() => {
        ws.emit({ type: 'ready' });
        ws.emit({
          type: 'navigate_to_source',
          ref: 'Shabbat 31a',
          kind: 'talmud',
          mode: 'in_app',
        });
      });
      rerender(
        <ChavrutaPanel
          open={true}
          isWide={false}
          onToggleWide={onToggleWide}
          onClose={vi.fn()}
          passageContext={{
            ...sampleContext,
            folioLabel: 'Shabbat 31a',
            tractateId: 'Shabbat',
            dafId: '31a',
          }}
          getPdfCanvas={() => null}
          onNavigateSource={() => true}
        />
      );
      await waitFor(() => {
        expect(screen.getByTestId('chavruta-synced-indicator')).toHaveTextContent(
          'Synced to Shabbat 31a'
        );
      });

      // Expand button enters immersive expand mode: rails glide away slowly and floating 4-button dock appears
      fireEvent.click(screen.getByTestId('chavruta-expand-stage-btn'));
      expect(panel).toHaveAttribute('data-stage-expanded', 'true');
      const leftRail = screen.getByTestId('chavruta-left-rail');
      const rightRail = screen.getByTestId('chavruta-right-rail');
      expect(leftRail.className).toContain('opacity-0');
      expect(leftRail.className).toContain('duration-700');
      expect(rightRail.className).toContain('opacity-0');
      expect(rightRail.className).toContain('duration-700');

      const floatingDock = screen.getByTestId('chavruta-expanded-floating-dock');
      expect(floatingDock.querySelectorAll('button')).toHaveLength(4);

      // Always-visible Exit button remains accessible on mobile/touch even while rails are hidden
      const exitExpandBtn = screen.getByTestId('chavruta-exit-expand-btn');
      expect(exitExpandBtn).toBeInTheDocument();

      // Opening Text (transcript) overlays cleanly without collapsing the avatar container
      fireEvent.click(floatingDock.querySelectorAll('button')[3]!);
      expect(screen.getByTestId('chavruta-transcript-drawer')).toBeInTheDocument();
      const stageInExpand = screen.getByTestId('rabbi-avatar-stage');
      expect(stageInExpand.parentElement?.className).toContain('flex-1');
      expect(stageInExpand.parentElement?.className).toContain('min-h-[340px]');

      // Hovering over the Chavruta panel glides hidden rails smoothly back in
      fireEvent.mouseEnter(panel);
      expect(leftRail.className).toContain('opacity-100');
      expect(rightRail.className).toContain('opacity-100');

      // Clicking the always-visible Exit button exits expanded stage mode cleanly
      fireEvent.click(exitExpandBtn);
      expect(panel).toHaveAttribute('data-stage-expanded', 'false');
      expect(onToggleWide).not.toHaveBeenCalled();

      // Re-enter expand and verify Escape also exits expanded stage mode before toggling wide split
      fireEvent.click(screen.getByTestId('chavruta-expand-stage-btn'));
      expect(panel).toHaveAttribute('data-stage-expanded', 'true');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(panel).toHaveAttribute('data-stage-expanded', 'false');
      expect(onToggleWide).not.toHaveBeenCalled();

      // Dedicated Wide button still toggles side-by-side wide split
      fireEvent.click(screen.getByTestId('chavruta-toggle-wide-btn'));
      expect(onToggleWide).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('pops out into a draggable floating window and docks back cleanly', async () => {
    const onFloatingChange = vi.fn();
    render(
      <ChavrutaPanel
        open={true}
        isWide={false}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        onFloatingChange={onFloatingChange}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
      />
    );

    fireEvent.click(screen.getByTestId('chavruta-float-window-btn'));
    expect(onFloatingChange).toHaveBeenCalledWith(true);
    expect(document.documentElement.getAttribute('data-chavruta-floating')).toBe('true');
    expect(screen.getByTestId('chavruta-floating-window')).toBeInTheDocument();
    expect(screen.getByTestId('chavruta-floating-drag-handle')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('chavruta-dock-back-btn'));
    expect(onFloatingChange).toHaveBeenCalledWith(false);
    expect(document.documentElement.getAttribute('data-chavruta-floating')).toBeNull();
    expect(screen.getByTestId('chavruta-ai-panel')).toBeInTheDocument();
  });

  it('switches rails to compact icon width when pane is dragged narrow', async () => {
    let observerCb: ResizeObserverCallback | null = null;
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        observerCb = cb;
      }
      observe() {
        observerCb?.(
          [{ contentRect: { width: 320 } } as ResizeObserverEntry],
          this as unknown as ResizeObserver
        );
      }
      unobserve() {}
      disconnect() {}
    }

    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    const onToggleWide = vi.fn();
    try {
      render(
        <ChavrutaPanel
          open={true}
          isWide={true}
          onToggleWide={onToggleWide}
          onClose={vi.fn()}
          passageContext={sampleContext}
          getPdfCanvas={() => null}
        />
      );

      const panel = screen.getByTestId('chavruta-ai-panel');
      await waitFor(() => {
        expect(panel).toHaveAttribute('data-pane-narrow', 'true');
      });

      const leftRail = screen.getByTestId('chavruta-left-rail');
      const rightRail = screen.getByTestId('chavruta-right-rail');
      expect(leftRail.className).toContain('w-[50px]');
      expect(rightRail.className).toContain('w-[50px]');
      expect(leftRail.contains(screen.getByRole('button', { name: /^Start$/i }))).toBe(true);
      expect(leftRail.contains(screen.getByRole('button', { name: /Unmute microphone/i }))).toBe(true);
      expect(leftRail.contains(screen.getByRole('button', { name: /Interrupt Rabbi Avraham/i }))).toBe(true);
      expect(rightRail.contains(screen.getByTestId('chavruta-expand-stage-btn'))).toBe(true);
      expect(rightRail.contains(screen.getByTestId('chavruta-float-window-btn'))).toBe(true);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onToggleWide).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('splitLayout helpers', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('clamps split ratios to preserve 300px Gemara and 280px Rabbi minimums', () => {
    // 1012px container - 12px divider = 1000px usable -> [0.30, 0.72]
    expect(clampChavrutaSplitRatio(0.1, 1012)).toBeCloseTo(0.3, 4);
    expect(clampChavrutaSplitRatio(0.95, 1012)).toBeCloseTo(0.72, 4);
    expect(clampChavrutaSplitRatio(0.55, 1012)).toBeCloseTo(0.55, 4);

    // Very narrow container falls back to balanced minimum ratio
    expect(clampChavrutaSplitRatio(0.8, 500)).toBeCloseTo(300 / 580, 4);
  });

  it('persists and safely restores split ratio in localStorage', () => {
    expect(loadChavrutaSplitRatio()).toBe(CHAVRUTA_SPLIT_DEFAULT_RATIO);

    saveChavrutaSplitRatio(0.42);
    expect(window.localStorage.getItem(CHAVRUTA_SPLIT_STORAGE_KEY)).toBe('0.4200');
    expect(loadChavrutaSplitRatio()).toBeCloseTo(0.42, 4);

    window.localStorage.setItem(CHAVRUTA_SPLIT_STORAGE_KEY, 'not-a-number');
    expect(loadChavrutaSplitRatio()).toBe(CHAVRUTA_SPLIT_DEFAULT_RATIO);
  });

  it('clamps, persists, and restores mobile vertical split ratio for Chavruta Live', () => {
    expect(loadChavrutaMobileSplitRatio()).toBe(CHAVRUTA_MOBILE_SPLIT_DEFAULT_RATIO);
    expect(clampChavrutaMobileSplitRatio(0.05)).toBe(0.28);
    expect(clampChavrutaMobileSplitRatio(0.95)).toBe(0.76);
    expect(clampChavrutaMobileSplitRatio(0.62)).toBeCloseTo(0.62, 4);

    saveChavrutaMobileSplitRatio(0.41);
    expect(window.localStorage.getItem(CHAVRUTA_MOBILE_SPLIT_STORAGE_KEY)).toBe('0.4100');
    expect(loadChavrutaMobileSplitRatio()).toBeCloseTo(0.41, 4);

    window.localStorage.setItem(CHAVRUTA_MOBILE_SPLIT_STORAGE_KEY, 'invalid');
    expect(loadChavrutaMobileSplitRatio()).toBe(CHAVRUTA_MOBILE_SPLIT_DEFAULT_RATIO);
  });
});

describe('RabbiAvatarStage preload policy', () => {
  it('uses preload="none" for all videos when closed, and preload="auto" when open', () => {
    const { rerender, container } = render(
      <RabbiAvatarStage state="thinking" audioLevel={0} isLive={false} panelOpen={false} />
    );
    const closedVideos = Array.from(container.querySelectorAll('video'));
    expect(closedVideos.every((v) => v.getAttribute('preload') === 'none')).toBe(true);

    rerender(
      <RabbiAvatarStage state="agreeing" audioLevel={0} isLive={true} panelOpen={true} />
    );
    const openVideos = Array.from(container.querySelectorAll('video'));
    expect(openVideos.every((v) => v.getAttribute('preload') === 'auto')).toBe(true);
  });

  it('explicitly sets muted and calls play() when state changes to another video', () => {
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const pauseSpy = vi.fn();
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: playSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: pauseSpy,
    });

    const { rerender, container } = render(
      <RabbiAvatarStage state="listening" audioLevel={0} isLive={true} panelOpen={true} />
    );
    const listeningVideo = container.querySelector(
      'video[data-video-state="listening"]'
    ) as HTMLVideoElement;
    expect(listeningVideo.muted).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(1);

    rerender(
      <RabbiAvatarStage state="speaking" audioLevel={0.6} isLive={true} panelOpen={true} />
    );
    const speakingVideo = container.querySelector(
      'video[data-video-state="speaking"]'
    ) as HTMLVideoElement;
    expect(speakingVideo.muted).toBe(true);
    expect(playSpy).toHaveBeenCalledTimes(2);
  });
});

describe('rabbiCache', () => {
  it('enforces 25 MB safety buffer above estimatedBytes and returns true when unavailable or quota=0', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: vi.fn().mockResolvedValue({ quota: 30 * 1024 * 1024, usage: 5 * 1024 * 1024 }),
      },
    });
    expect(await hasStorageHeadroom(5 * 1024 * 1024)).toBe(false);

    (navigator.storage.estimate as ReturnType<typeof vi.fn>).mockResolvedValue({
      quota: 40 * 1024 * 1024,
      usage: 5 * 1024 * 1024,
    });
    expect(await hasStorageHeadroom(5 * 1024 * 1024)).toBe(true);

    (navigator.storage.estimate as ReturnType<typeof vi.fn>).mockResolvedValue({
      quota: 0,
      usage: 0,
    });
    expect(await hasStorageHeadroom()).toBe(true);

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: undefined,
    });
    expect(await hasStorageHeadroom()).toBe(true);
  });

  it('downloads only HTTP 200 responses with cache: no-cache and clears only daf-rabbi-media-v1', async () => {
    const store = new Map<string, Response>();
    const deleteSpy = vi.fn().mockImplementation(async (name: string) => name === RABBI_CACHE_NAME);
    const persistSpy = vi.fn().mockResolvedValue(true);

    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        open: vi.fn().mockResolvedValue({
          match: vi.fn().mockImplementation(async (url: string) => store.get(url)),
          put: vi.fn().mockImplementation(async (url: string, res: Response) => {
            store.set(url, res);
          }),
        }),
        delete: deleteSpy,
      },
    });
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: vi.fn().mockResolvedValue({ quota: 200 * 1024 * 1024, usage: 0 }),
        persist: persistSpy,
      },
    });

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('challenging.mp4')) {
        return new Response(null, { status: 404 });
      }
      return new Response('media-bytes', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const progressUpdates: number[] = [];
    const res = await downloadRabbiAssetsOffline((p) => progressUpdates.push(p.completed));

    expect(persistSpy).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(RABBI_MEDIA_URLS.length);
    for (const call of fetchMock.mock.calls) {
      expect(call[1]).toEqual({ cache: 'no-cache' });
    }
    expect(progressUpdates).toEqual([1, 2, 3, 4, 5, 6]);
    expect(res.ok).toBe(false);
    expect(res.cachedCount).toBe(5);
    expect(res.failedUrls).toEqual(['/assets/rabbi/challenging.mp4']);

    const status = await getRabbiCacheStatus();
    expect(status.cachedCount).toBe(5);
    expect(status.totalCount).toBe(6);

    expect(await clearRabbiCache()).toBe(true);
    expect(deleteSpy).toHaveBeenCalledWith('daf-rabbi-media-v1');

    vi.unstubAllGlobals();
  });
});

describe('navigate_to_source validation and server bridge', () => {
  it('allowlists valid Talmud, Tanakh, Halakha, and Sefaria refs and rejects unsafe URLs', () => {
    const talmud = validateAndParseSourceRef('Berakhot 2b', 'talmud', 'in_app');
    expect(talmud.ok).toBe(true);
    if (talmud.ok) {
      expect(talmud.localTalmud).toEqual({ tractateId: 'Berakhot', dafId: '2b' });
      expect(talmud.normalizedRef).toBe('Berakhot 2b');
      expect(talmud.sefariaUrl).toBe('https://www.sefaria.org/Berakhot.2b');
      expect(talmud.requiresExternalSefaria).toBe(false);
    }

    const rashi = validateAndParseSourceRef('Rashi on Berakhot 2a:1', 'talmud', 'in_app');
    expect(rashi.ok).toBe(true);
    if (rashi.ok) {
      expect(rashi.embeddedSefariaRef).toBe('Rashi on Berakhot 2a:1');
      expect(rashi.requiresExternalSefaria).toBe(false);
      expect(rashi.localTalmud).toEqual({
        tractateId: 'Berakhot',
        dafId: '2a',
        sectionId: 'daf-section-rashi',
      });
      expect(isSameActiveSource(rashi, 'berakhot', '2a')).toBe(true);
      expect(isSameActiveSource(rashi, 'Berakhot', '2b')).toBe(false);
    }

    const tanakh = validateAndParseSourceRef('Genesis 1:1', 'tanakh', 'open_sefaria');
    expect(tanakh.ok).toBe(true);
    if (tanakh.ok) {
      expect(tanakh.localTalmud).toBeUndefined();
      expect(tanakh.embeddedSefariaRef).toBe('Genesis 1:1');
      expect(tanakh.requiresExternalSefaria).toBe(false);
      expect(tanakh.sefariaUrl.startsWith('https://www.sefaria.org/')).toBe(true);
    }

    const halakha = validateAndParseSourceRef('Shulchan Arukh, Orach Chayim 1:1', 'halakha', 'open_sefaria');
    expect(halakha.ok).toBe(true);

    const dangerousInputs = [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'https://evil.example.com/Berakhot.2a',
      'http://www.sefaria.org/Berakhot.2a',
      '//evil.example.com/foo',
      '../etc/passwd',
      'Berakhot 2a?<script>',
      '',
    ];
    for (const bad of dangerousInputs) {
      expect(validateAndParseSourceRef(bad, 'talmud', 'in_app').ok).toBe(false);
    }

    expect(
      validateNavigateSourceArgs({ ref: 'Berakhot 2b', kind: 'invalid', mode: 'in_app' }).ok
    ).toBe(false);
    expect(
      validateNavigateSourceArgs({ ref: 'Berakhot 2b', kind: 'talmud', mode: 'popup' }).ok
    ).toBe(false);
  });

  it('declares NON_BLOCKING server tool and responds with FunctionResponseScheduling.SILENT', () => {
    expect(NAVIGATE_TO_SOURCE_DECLARATION.name).toBe('navigate_to_source');
    expect(NAVIGATE_TO_SOURCE_DECLARATION.behavior).toBe('NON_BLOCKING');

    const emitted: Array<Record<string, unknown>> = [];
    const responses = processLiveToolCalls(
      [
        {
          id: 'call-1',
          name: 'navigate_to_source',
          args: { ref: 'Shabbat 31a', kind: 'talmud', mode: 'in_app' },
        },
        {
          id: 'call-2',
          name: 'navigate_to_source',
          args: { ref: 'javascript:alert(1)', kind: 'sefaria', mode: 'open_sefaria' },
        },
      ],
      (evt) => emitted.push(evt)
    );

    expect(emitted).toEqual([
      {
        type: 'navigate_to_source',
        ref: 'Shabbat 31a',
        kind: 'talmud',
        mode: 'in_app',
      },
    ]);
    expect(responses[0]).toMatchObject({
      id: 'call-1',
      name: 'navigate_to_source',
      response: { result: 'ok', ref: 'Shabbat 31a' },
      scheduling: 'SILENT',
    });
    expect(responses[1]).toMatchObject({
      id: 'call-2',
      name: 'navigate_to_source',
      response: { result: 'rejected' },
      scheduling: 'SILENT',
    });
  });

  it('deduplicates active refs, syncs confirmed daf silently without looping, and exposes safe Sefaria link', async () => {
    class MockWebSocket {
      static OPEN = 1;
      static instances: MockWebSocket[] = [];
      readyState = MockWebSocket.OPEN;
      sent: Array<Record<string, unknown>> = [];
      onmessage: ((event: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: ((event: { code: number; reason: string }) => void) | null = null;

      constructor() {
        MockWebSocket.instances.push(this);
      }

      send(raw: string) {
        this.sent.push(JSON.parse(raw) as Record<string, unknown>);
      }

      close() {
        this.readyState = 3;
      }

      emit(payload: Record<string, unknown>) {
        this.onmessage?.({ data: JSON.stringify(payload) });
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);
    window.localStorage.clear();

    const onNavigateSource = vi.fn().mockReturnValue(true);
    const { rerender } = render(
      <ChavrutaPanel
        open={true}
        isWide={false}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
        onNavigateSource={onNavigateSource}
      />
    );

    // Connect Live session via Start button
    fireEvent.click(screen.getByRole('button', { name: /Start/i }));
    const ws = MockWebSocket.instances[0]!;
    ws.emit({ type: 'ready' });

    // Unsafe ref is rejected silently
    ws.emit({
      type: 'navigate_to_source',
      ref: 'javascript:alert(1)',
      kind: 'talmud',
      mode: 'in_app',
    });
    expect(onNavigateSource).not.toHaveBeenCalled();

    // Already-active ref (Berakhot 2a) is deduplicated
    ws.emit({
      type: 'navigate_to_source',
      ref: 'berakhot.2a',
      kind: 'talmud',
      mode: 'in_app',
    });
    expect(onNavigateSource).not.toHaveBeenCalled();

    // Valid new local daf triggers navigation once (even if repeated while in flight)
    ws.emit({
      type: 'navigate_to_source',
      ref: 'Shabbat 31a',
      kind: 'talmud',
      mode: 'in_app',
    });
    ws.emit({
      type: 'navigate_to_source',
      ref: 'Shabbat 31a',
      kind: 'talmud',
      mode: 'in_app',
    });
    expect(onNavigateSource).toHaveBeenCalledTimes(1);
    expect(onNavigateSource.mock.calls[0]?.[0]).toMatchObject({
      normalizedRef: 'Shabbat 31a',
      localTalmud: { tractateId: 'Shabbat', dafId: '31a' },
    });

    // Confirm UI switched to Shabbat 31a
    const nextContext: ChavrutaPassageContext = {
      ...sampleContext,
      folioLabel: 'Shabbat 31a',
      tractateId: 'Shabbat',
      dafId: '31a',
    };
    rerender(
      <ChavrutaPanel
        open={true}
        isWide={false}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={nextContext}
        getPdfCanvas={() => null}
        onNavigateSource={onNavigateSource}
      />
    );

    await waitFor(
      () => {
        expect(screen.getByTestId('chavruta-synced-indicator')).toHaveTextContent(
          'Synced to Shabbat 31a'
        );
      },
      { timeout: 2000 }
    );

    const contextSyncMessages = ws.sent.filter(
      (m) => m['type'] === 'silent_context' && String(m['text']).includes('Shabbat 31a')
    );
    expect(contextSyncMessages).toHaveLength(1);

    // Non-Talmud citation routes into embedded Sefaria FIRST (even when mode is open_sefaria),
    // waits for drawer status, and only surfaces fallback link on error.
    onNavigateSource.mockReturnValueOnce('pending');
    ws.emit({
      type: 'navigate_to_source',
      ref: 'Genesis 1:1',
      kind: 'tanakh',
      mode: 'open_sefaria',
    });
    expect(onNavigateSource).toHaveBeenCalledTimes(2);
    expect(onNavigateSource.mock.calls[1]?.[0]).toMatchObject({
      embeddedSefariaRef: 'Genesis 1:1',
      requiresExternalSefaria: false,
    });
    expect(screen.queryByTestId('chavruta-open-sefaria-link')).not.toBeInTheDocument();

    // Duplicate in-flight call for Genesis 1:1 is ignored
    ws.emit({
      type: 'navigate_to_source',
      ref: 'genesis 1:1',
      kind: 'tanakh',
      mode: 'in_app',
    });
    expect(onNavigateSource).toHaveBeenCalledTimes(2);

    // Embedded drawer reports missing/error -> secondary fallback link appears without dropping Live
    act(() => {
      window.dispatchEvent(
        new CustomEvent('talmud-sefaria-drawer-status', {
          detail: { ref: 'Genesis 1:1', status: 'error', error: 'Not found' },
        })
      );
    });
    await waitFor(() => {
      const sefariaLink = screen.getByTestId('chavruta-open-sefaria-link') as HTMLAnchorElement;
      expect(sefariaLink.getAttribute('href')).toBe('https://www.sefaria.org/Genesis_1%3A1');
      expect(sefariaLink.getAttribute('target')).toBe('_blank');
      expect(sefariaLink.getAttribute('rel')).toContain('noopener');
    });
    expect(screen.getByRole('button', { name: /^End$/i })).toBeInTheDocument();

    // Auto-open Sefaria fallback toggle persists in localStorage
    fireEvent.click(screen.getByRole('button', { name: /Chavruta settings/i }));
    const autoOpenToggle = screen.getByTestId(
      'chavruta-auto-open-sefaria-toggle'
    ) as HTMLInputElement;
    expect(autoOpenToggle.checked).toBe(false);
    fireEvent.click(autoOpenToggle);
    expect(autoOpenToggle.checked).toBe(true);
    expect(window.localStorage.getItem('chavruta-auto-open-sefaria-v1')).toBe('true');

    vi.unstubAllGlobals();
  });
});

describe('RabbiAvatarStage desktop full-screen performance', () => {
  it('avoids blob URL churn and redundant load() calls across state transitions and adds GPU hints', () => {
    const loadSpy = vi.fn();
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const pauseSpy = vi.fn();
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL');

    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: playSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: pauseSpy,
    });

    try {
      const { rerender, container } = render(
        <RabbiAvatarStage
          state="listening"
          audioLevel={0.3}
          isLive={true}
          compact={false}
          panelOpen={true}
        />
      );

      const stage = screen.getByTestId('rabbi-avatar-stage');
      expect(stage.style.transform).toBe('translate3d(0, 0, 0)');
      expect(stage.style.willChange).toBe('transform');
      expect(stage.style.contain).toBe('layout style paint');
      expect(stage.style.isolation).toBe('isolate');

      const videoLayer = screen.getByTestId('rabbi-video-layer');
      const audioOverlay = screen.getByTestId('rabbi-audio-overlay');
      expect(videoLayer.style.contain).toBe('layout style paint');
      expect(videoLayer.style.isolation).toBe('isolate');
      expect(audioOverlay.style.contain).toBe('layout style paint');
      expect(audioOverlay.style.isolation).toBe('isolate');
      expect(videoLayer.contains(audioOverlay)).toBe(false);

      const listeningVideo = container.querySelector(
        'video[data-video-state="listening"]'
      ) as HTMLVideoElement;
      expect(listeningVideo.getAttribute('src')).toBe('/assets/rabbi/listening.mp4');
      expect(listeningVideo.getAttribute('preload')).toBe('auto');
      expect(listeningVideo.style.transform).toBe('translate3d(0, 0, 0)');
      expect(listeningVideo.style.willChange).toBe('transform');
      expect(listeningVideo.style.backfaceVisibility).toBe('hidden');
      expect(loadSpy).toHaveBeenCalledTimes(1);

      // Mark listening video ready so ambient halo pauses
      fireEvent.loadedData(listeningVideo);
      expect(stage).toHaveAttribute('data-video-playing', 'true');

      // Switch listening -> speaking -> listening: listening must NOT reload
      rerender(
        <RabbiAvatarStage
          state="speaking"
          audioLevel={0.6}
          isLive={true}
          compact={false}
          panelOpen={true}
        />
      );
      expect(loadSpy).toHaveBeenCalledTimes(2);

      rerender(
        <RabbiAvatarStage
          state="listening"
          audioLevel={0.2}
          isLive={true}
          compact={false}
          panelOpen={true}
        />
      );
      expect(loadSpy).toHaveBeenCalledTimes(2);
      expect(createObjectUrlSpy).not.toHaveBeenCalled();
    } finally {
      createObjectUrlSpy.mockRestore();
    }
  });

  it('recovers stalled/waiting/paused active video without redundant load() and falls back to portrait after rejected retries', async () => {
    vi.useFakeTimers();
    const loadSpy = vi.fn();
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const pauseSpy = vi.fn();

    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: playSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: pauseSpy,
    });

    try {
      const { container } = render(
        <RabbiAvatarStage
          state="speaking"
          audioLevel={0.5}
          isLive={true}
          compact={false}
          panelOpen={true}
        />
      );

      const video = container.querySelector(
        'video[data-video-state="speaking"]'
      ) as HTMLVideoElement;
      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(playSpy).toHaveBeenCalledTimes(1);

      act(() => {
        fireEvent.loadedData(video);
        fireEvent.playing(video);
      });
      expect(screen.getByTestId('rabbi-avatar-stage')).toHaveAttribute(
        'data-video-playing',
        'true'
      );
      playSpy.mockClear();

      // 0) Normal buffered suspend while actively playing must NOT trigger recovery or fallback
      Object.defineProperty(video, 'paused', {
        configurable: true,
        get: () => false,
      });
      act(() => {
        fireEvent.suspend(video);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(playSpy).not.toHaveBeenCalled();
      expect(loadSpy).toHaveBeenCalledTimes(1);
      Object.defineProperty(video, 'paused', {
        configurable: true,
        get: () => true,
      });

      // 1) Stalled event triggers debounced guarded play() without calling load() again
      act(() => {
        fireEvent.stalled(video);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(playSpy).toHaveBeenCalledTimes(1);
      expect(loadSpy).toHaveBeenCalledTimes(1);
      act(() => {
        fireEvent.playing(video);
      });

      // 2) Unexpected pause triggers guarded play()
      act(() => {
        fireEvent.pause(video);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(playSpy).toHaveBeenCalledTimes(2);
      expect(loadSpy).toHaveBeenCalledTimes(1);
      act(() => {
        fireEvent.playing(video);
      });

      // 3) Watchdog detects frozen currentTime for >= 1500ms, retries play() up to 2x,
      // and falls back cleanly to portrait.webp if play() rejects after retry
      playSpy.mockClear();
      playSpy.mockRejectedValue(new Error('decode stalled'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(playSpy).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(600);
      });
      expect(playSpy).toHaveBeenCalledTimes(2);
      expect(loadSpy).toHaveBeenCalledTimes(1);

      // After retry rejects, video falls back to portrait.webp
      expect(screen.getByTestId('rabbi-avatar-stage')).toHaveAttribute(
        'data-video-playing',
        'false'
      );
      expect(screen.getByRole('img', { name: /Rabbi Avraham portrait/i })).toHaveAttribute(
        'src',
        '/assets/rabbi/portrait.webp'
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('throttles ResizeObserver updates via rAF and avoids thrashing video playback on repeated resize ticks', async () => {
    const loadSpy = vi.fn();
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const pauseSpy = vi.fn();
    const rafCallbacks: FrameRequestCallback[] = [];
    let observerCb: ResizeObserverCallback | null = null;

    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: playSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: pauseSpy,
    });

    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        observerCb = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    try {
      render(
        <ChavrutaPanel
          open={true}
          isWide={true}
          onToggleWide={vi.fn()}
          onClose={vi.fn()}
          passageContext={sampleContext}
          getPdfCanvas={() => null}
        />
      );

      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(playSpy).toHaveBeenCalledTimes(1);

      // Fire multiple rapid resize events above the 430px threshold before next frame
      const beforeCount = rafCallbacks.length;
      act(() => {
        observerCb?.(
          [{ contentRect: { width: 520 } } as ResizeObserverEntry],
          {} as ResizeObserver
        );
        observerCb?.(
          [{ contentRect: { width: 500 } } as ResizeObserverEntry],
          {} as ResizeObserver
        );
        observerCb?.(
          [{ contentRect: { width: 470 } } as ResizeObserverEntry],
          {} as ResizeObserver
        );
      });
      // Coalesced into a single queued requestAnimationFrame
      expect(rafCallbacks.length - beforeCount).toBe(1);

      act(() => {
        rafCallbacks.shift()?.(16);
      });
      expect(screen.getByTestId('chavruta-ai-panel')).toHaveAttribute('data-pane-narrow', 'false');
      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(playSpy).toHaveBeenCalledTimes(1);
    } finally {
      rafSpy.mockRestore();
      cancelRafSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('toggles data-chavruta-active on documentElement and drives audio meter bars via ref/rAF without re-rendering', () => {
    let audioListener: ((level: number) => void) | null = null;
    const subscribeAudioLevel = (cb: (level: number) => void) => {
      audioListener = cb;
      cb(0);
      return () => {
        audioListener = null;
      };
    };

    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    try {
      const { unmount } = render(
        <ChavrutaPanel
          open={true}
          isWide={true}
          onToggleWide={vi.fn()}
          onClose={vi.fn()}
          passageContext={sampleContext}
          getPdfCanvas={() => null}
        />
      );
      expect(document.documentElement.getAttribute('data-chavruta-active')).toBe('true');
      unmount();
      expect(document.documentElement.getAttribute('data-chavruta-active')).toBeNull();

      let renders = 0;
      const WrappedStage = () => {
        renders += 1;
        return (
          <RabbiAvatarStage
            state="speaking"
            audioLevel={0}
            subscribeAudioLevel={subscribeAudioLevel}
            isLive={true}
            panelOpen={true}
          />
        );
      };

      const { container } = render(<WrappedStage />);
      const rendersAfterMount = renders;
      expect(audioListener).not.toBeNull();

      const stage = screen.getByTestId('rabbi-avatar-stage') as HTMLElement;
      const portraitLayer = screen.getByTestId('rabbi-portrait-layer') as HTMLElement;
      const portraitImg = screen.getByRole('img', {
        name: /Rabbi Avraham portrait/i,
      }) as HTMLImageElement;
      const videoLayer = screen.getByTestId('rabbi-video-layer') as HTMLElement;
      const videoEl = container.querySelector(
        'video[data-video-state="speaking"]'
      ) as HTMLVideoElement;
      const haloRing = screen.getByTestId('rabbi-halo-ring') as HTMLElement;

      const initialTransforms = {
        stage: stage.style.transform,
        portraitLayer: portraitLayer.style.transform,
        portraitImg: portraitImg.style.transform,
        videoLayer: videoLayer.style.transform,
        videoEl: videoEl.style.transform,
      };

      act(() => {
        audioListener?.(0.2);
        rafCallbacks.splice(0).forEach((cb) => cb(16));
      });
      act(() => {
        audioListener?.(0.95);
        rafCallbacks.splice(0).forEach((cb) => cb(32));
      });
      act(() => {
        audioListener?.(0.8);
        audioListener?.(0.9);
        rafCallbacks.splice(0).forEach((cb) => cb(48));
      });

      const bars = Array.from(
        screen.getByTestId('rabbi-audio-overlay').querySelectorAll('span[style]')
      ) as HTMLSpanElement[];
      expect(bars.length).toBe(3);
      expect(bars[1]?.style.transform).toBe('scaleY(0.990)');
      expect(haloRing.style.transform).toBe('translate(-50%, -50%) scale(1.126)');
      expect(stage.style.transform).toBe(initialTransforms.stage);
      expect(portraitLayer.style.transform).toBe(initialTransforms.portraitLayer);
      expect(portraitImg.style.transform).toBe(initialTransforms.portraitImg);
      expect(videoLayer.style.transform).toBe(initialTransforms.videoLayer);
      expect(videoEl.style.transform).toBe(initialTransforms.videoEl);
      expect(stage.style.transform).toBe('translate3d(0, 0, 0)');
      expect(portraitLayer.style.transform).toBe('translate3d(0, 0, 0)');
      expect(portraitImg.style.transform).toBe('');
      expect(videoEl.style.transform).toBe('translate3d(0, 0, 0)');
      expect(renders).toBe(rendersAfterMount);
    } finally {
      rafSpy.mockRestore();
      cancelRafSpy.mockRestore();
    }
  });

  it('does not repeatedly pause or re-play active video during layout updates, unrelated clip errors, or brief state flickers', async () => {
    vi.useFakeTimers();
    const loadSpy = vi.fn();
    const playSpy = vi.fn().mockResolvedValue(undefined);
    const pauseSpy = vi.fn();

    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: loadSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: playSpy,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: pauseSpy,
    });

    try {
      const { rerender, container } = render(
        <RabbiAvatarStage
          state="challenging"
          audioLevel={0}
          isLive={true}
          compact={true}
          fillHeight={true}
          panelOpen={true}
        />
      );

      const challengingVideo = container.querySelector(
        'video[data-video-state="challenging"]'
      ) as HTMLVideoElement;
      const thinkingVideo = container.querySelector(
        'video[data-video-state="thinking"]'
      ) as HTMLVideoElement;

      let challengingPaused = false;
      Object.defineProperty(challengingVideo, 'paused', {
        configurable: true,
        get: () => challengingPaused,
      });
      const challengingPauseSpy = vi.fn(() => {
        challengingPaused = true;
      });
      Object.defineProperty(challengingVideo, 'pause', {
        configurable: true,
        value: challengingPauseSpy,
      });

      // Inactive videos start paused -> zero pause() calls after mount timer elapses
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(pauseSpy).not.toHaveBeenCalled();
      expect(challengingPauseSpy).not.toHaveBeenCalled();

      playSpy.mockClear();

      // Layout/prop updates while challenging is actively playing cause zero pause() or play() calls
      rerender(
        <RabbiAvatarStage
          state="challenging"
          audioLevel={0}
          isLive={true}
          compact={false}
          fillHeight={true}
          panelOpen={true}
        />
      );
      expect(challengingPauseSpy).not.toHaveBeenCalled();
      expect(playSpy).not.toHaveBeenCalled();

      // An error on a different clip (thinking.mp4) must NOT disturb challenging.mp4
      act(() => {
        fireEvent.error(thinkingVideo);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(challengingPauseSpy).not.toHaveBeenCalled();
      expect(playSpy).not.toHaveBeenCalled();

      // Transient flicker challenging -> speaking -> challenging (<320ms) cancels pause cleanly
      rerender(
        <RabbiAvatarStage
          state="speaking"
          audioLevel={0}
          isLive={true}
          compact={false}
          fillHeight={true}
          panelOpen={true}
        />
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(150);
      });
      rerender(
        <RabbiAvatarStage
          state="challenging"
          audioLevel={0}
          isLive={true}
          compact={false}
          fillHeight={true}
          panelOpen={true}
        />
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(challengingPauseSpy).not.toHaveBeenCalled();

      // Real transition away from challenging pauses it exactly once after the fade
      rerender(
        <RabbiAvatarStage
          state="listening"
          audioLevel={0}
          isLive={true}
          compact={false}
          fillHeight={true}
          panelOpen={true}
        />
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(challengingPauseSpy).toHaveBeenCalledTimes(1);

      // Subsequent transitions among other states must NOT pause challenging again
      rerender(
        <RabbiAvatarStage
          state="speaking"
          audioLevel={0}
          isLive={true}
          compact={false}
          fillHeight={true}
          panelOpen={true}
        />
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(challengingPauseSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('active language sync and barge-in resume-on-silence', () => {
  it('maps switcher languages into strict systemInstruction directives and localized prompts', () => {
    expect(normalizeChavrutaLang('ka-GE')).toBe('ka');
    expect(normalizeChavrutaLang('he')).toBe('he');
    expect(normalizeChavrutaLang('xx-unknown')).toBe('en');

    const kaSys = buildRabbiSystemInstruction('ka');
    expect(kaSys).toContain('Georgian (ქართული, code: "ka")');
    expect(kaSys).toContain('ACTIVE LANGUAGE DIRECTIVE (STRICT)');

    const heGreeting = buildOpeningGreetingPrompt('he', sampleContext);
    expect(heGreeting).toContain('Hebrew (עברית)');
    expect(heGreeting).toContain('Berakhot 2a');

    const kaResume = buildResumeAfterInterruptPrompt('ka', 'Shabbat 31a');
    expect(kaResume).toContain('Shabbat 31a');
    expect(kaResume).toContain('ქართულად');
  });

  it('sends immediate opening greeting in active switcher language and reconnects cleanly on mid-session switch', async () => {
    class MockWebSocket {
      static OPEN = 1;
      static instances: MockWebSocket[] = [];
      url: string;
      readyState = MockWebSocket.OPEN;
      sent: Array<Record<string, unknown>> = [];
      onmessage: ((event: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: ((event: { code: number; reason: string }) => void) | null = null;

      constructor(url: string) {
        this.url = url;
        MockWebSocket.instances.push(this);
      }

      send(raw: string) {
        this.sent.push(JSON.parse(raw) as Record<string, unknown>);
      }

      close() {
        this.readyState = 3;
      }

      emit(payload: Record<string, unknown>) {
        this.onmessage?.({ data: JSON.stringify(payload) });
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);
    window.localStorage.clear();

    const { rerender } = render(
      <ChavrutaPanel
        open={true}
        isWide={false}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
        uiLang="ka"
      />
    );

    expect(screen.getByTestId('chavruta-active-lang')).toHaveTextContent('KA');

    fireEvent.click(screen.getByRole('button', { name: /Start/i }));
    const ws1 = MockWebSocket.instances[0]!;
    expect(ws1.url).toContain('lang=ka');

    ws1.emit({ type: 'ready' });
    const greetingMsgs = ws1.sent.filter((m) => m['type'] === 'client_text');
    expect(greetingMsgs).toHaveLength(1);
    expect(String(greetingMsgs[0]?.['text'])).toContain('Georgian');
    expect(String(greetingMsgs[0]?.['text'])).toContain('Berakhot 2a');

    // Mid-session language switch: ka -> he
    rerender(
      <ChavrutaPanel
        open={true}
        isWide={false}
        onToggleWide={vi.fn()}
        onClose={vi.fn()}
        passageContext={sampleContext}
        getPdfCanvas={() => null}
        uiLang="he"
      />
    );

    expect(screen.getByTestId('chavruta-active-lang')).toHaveTextContent('HE');

    await waitFor(() => {
      expect(MockWebSocket.instances.length).toBeGreaterThanOrEqual(2);
    });
    const ws2 = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    expect(ws2.url).toContain('lang=he');

    ws2.emit({ type: 'ready' });
    const switchMsgs = ws2.sent.filter((m) => m['type'] === 'client_text');
    expect(switchMsgs).toHaveLength(1);
    expect(String(switchMsgs[0]?.['text'])).toContain('עברית');
    expect(String(switchMsgs[0]?.['text'])).toContain('Berakhot 2a');

    vi.unstubAllGlobals();
  });

  it('waits silently after interrupt without auto-resuming and displays live synced-word indicator', async () => {
    vi.useFakeTimers();

    class MockWebSocket {
      static OPEN = 1;
      static instances: MockWebSocket[] = [];
      readyState = MockWebSocket.OPEN;
      sent: Array<Record<string, unknown>> = [];
      onmessage: ((event: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: ((event: { code: number; reason: string }) => void) | null = null;

      constructor() {
        MockWebSocket.instances.push(this);
      }

      send(raw: string) {
        this.sent.push(JSON.parse(raw) as Record<string, unknown>);
      }

      close() {
        this.readyState = 3;
      }

      emit(payload: Record<string, unknown>) {
        this.onmessage?.({ data: JSON.stringify(payload) });
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);
    window.localStorage.clear();

    try {
      render(
        <ChavrutaPanel
          open={true}
          isWide={false}
          onToggleWide={vi.fn()}
          onClose={vi.fn()}
          passageContext={sampleContext}
          getPdfCanvas={() => null}
          uiLang="ka"
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Start/i }));
      const ws = MockWebSocket.instances[0]!;
      act(() => {
        ws.emit({ type: 'ready' });
      });

      const baselineCount = ws.sent.filter((m) => m['type'] === 'client_text').length;
      expect(baselineCount).toBe(1);

      // Case 1: Interrupt -> stays silently in listening state with ZERO auto-resume prompt
      act(() => {
        ws.emit({ type: 'interrupted' });
      });
      expect(screen.getByTestId('rabbi-avatar-stage')).toHaveAttribute(
        'data-rabbi-state',
        'listening'
      );
      expect(ws.readyState).toBe(MockWebSocket.OPEN);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(ws.sent.filter((m) => m['type'] === 'client_text').length).toBe(baselineCount);

      // Case 2: Live synced-word indicator displays active spoken word and clears on end
      act(() => {
        window.dispatchEvent(
          new CustomEvent('talmud-chavruta-reading-sync', {
            detail: {
              active: true,
              word: 'מאימתי',
              sentence: 'מאימתי קורין את שמע',
              source: 'speech',
              recentWords: ['מאימתי'],
            },
          })
        );
      });
      expect(screen.getByTestId('chavruta-live-sync-word')).toHaveTextContent('מאימתי');

      act(() => {
        window.dispatchEvent(
          new CustomEvent('talmud-chavruta-reading-sync', {
            detail: { active: false, word: '', sentence: '', source: null },
          })
        );
      });
      expect(screen.queryByTestId('chavruta-live-sync-word')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});


