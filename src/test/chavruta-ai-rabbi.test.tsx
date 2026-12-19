import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  CHAVRUTA_DISCLAIMER_BADGE,
  RABBI_AVRAHAM_SYSTEM_INSTRUCTION,
  SET_RABBI_STATE_TOOL_DECLARATION,
  buildCompanionModeBundle,
  formatPassageContextText,
} from '../features/chavruta/chavrutaPrompt';
import {
  attachChavrutaLiveBridge,
  isAllowedWsOrigin,
  type LiveBridgeClientSocket,
} from '../server/chavrutaLiveBridge';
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
    expect(isAllowedWsOrigin('https://evil.example.com', 'app.example.com')).toBe(false);
    expect(isAllowedWsOrigin(null, 'app.example.com')).toBe(true);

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
});

describe('RabbiAvatarStage preload policy', () => {
  it('uses preload="none" for all videos when closed, and prioritizes listening/speaking when open', () => {
    const { rerender, container } = render(
      <RabbiAvatarStage state="thinking" audioLevel={0} isLive={false} panelOpen={false} />
    );
    const closedVideos = Array.from(container.querySelectorAll('video'));
    expect(closedVideos.every((v) => v.getAttribute('preload') === 'none')).toBe(true);

    rerender(
      <RabbiAvatarStage state="agreeing" audioLevel={0} isLive={true} panelOpen={true} />
    );
    const byState = new Map(
      Array.from(container.querySelectorAll('video')).map((v) => [
        v.getAttribute('data-video-state'),
        v.getAttribute('preload'),
      ])
    );
    expect(byState.get('listening')).toBe('metadata');
    expect(byState.get('speaking')).toBe('metadata');
    expect(byState.get('agreeing')).toBe('metadata');
    expect(byState.get('thinking')).toBe('none');
    expect(byState.get('challenging')).toBe('none');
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
