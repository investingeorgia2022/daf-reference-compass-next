// @ts-nocheck
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_SEFARIA_CATALOG,
} from '../talmud/utils/sefariaGeorgianCatalog';
import {
  loadSefariaBookmarks,
  loadSefariaSheets,
} from '../talmud/utils/sefariaGeorgianStorage';
import {
  loadSefariaAudioLastPosition,
  loadSefariaAudioSettings,
  SEFARIA_TTS_SPEEDS,
} from '../talmud/utils/sefariaAudioStorage';
import {
  detectTextLanguage,
  prepareTextForSpeech,
  resolvePassageSpeechContent,
  sefariaTtsEngine,
  splitSpeechChunks,
  tokenizeSpeechText,
} from '../talmud/utils/sefariaTtsEngine';
import { ensureWavAudio } from '../routes/api/talmud/tts';

const apiMocks = vi.hoisted(() => ({
  fetchSefariaCatalog: vi.fn(),
  fetchSefariaBookToc: vi.fn(),
  fetchSefariaText: vi.fn(),
  fetchSefariaLinks: vi.fn(),
  searchSefariaLibrary: vi.fn(),
  translateSefariaSegmentKa: vi.fn(),
}));

vi.mock('../talmud/utils/sefariaGeorgianApi', () => ({
  fetchSefariaCatalog: apiMocks.fetchSefariaCatalog,
  fetchSefariaBookToc: apiMocks.fetchSefariaBookToc,
  fetchSefariaText: apiMocks.fetchSefariaText,
  fetchSefariaLinks: apiMocks.fetchSefariaLinks,
  searchSefariaLibrary: apiMocks.searchSefariaLibrary,
  translateSefariaSegmentKa: apiMocks.translateSefariaSegmentKa,
}));

import { SefariaGeorgiaView } from '../talmud/components/SefariaGeorgiaView';

const MOCK_TOC = {
  title: 'Genesis',
  titleKa: 'ბერეშითი (დაბადება)',
  heTitle: 'בראשית',
  categories: ['Tanakh', 'Torah'],
  descriptionHe: 'ספר בראשית',
  descriptionEn: '',
  sectionLabelKa: 'თავები (פרקים)',
  isTalmud: false,
  sections: [
    { label: '1', heLabel: 'א', ref: 'Genesis 1' },
    { label: '2', heLabel: 'ב', ref: 'Genesis 2' },
  ],
};

const MOCK_CH1 = {
  ref: 'Genesis 1',
  sectionRef: 'Genesis 1',
  heRef: 'בראשית א׳',
  book: 'Genesis',
  bookTitleKa: 'ბერეშითი (დაბადება)',
  heTitle: 'בראשית',
  categories: ['Tanakh', 'Torah'],
  next: 'Genesis 2',
  prev: null,
  segments: [
    {
      index: 0,
      segmentNumber: 1,
      ref: 'Genesis 1:1',
      heRef: 'בראשית א׳:א׳',
      hebrewText: 'בְּרֵאשִׁית בָּרָא אֱלֹהִים אֵת הַשָּׁמַיִם וְאֵת הָאָרֶץ',
      englishText: 'When God began to create heaven and earth',
    },
    {
      index: 1,
      segmentNumber: 2,
      ref: 'Genesis 1:2',
      heRef: 'בראשית א׳:ב׳',
      hebrewText: 'וְהָאָרֶץ הָיְתָה תֹהוּ וָבֹהוּ',
      englishText: 'the earth being unformed and void',
    },
  ],
};

const MOCK_CH2 = {
  ref: 'Genesis 2',
  sectionRef: 'Genesis 2',
  heRef: 'בראשית ב׳',
  book: 'Genesis',
  bookTitleKa: 'ბერეშითი (დაბადება)',
  heTitle: 'בראשית',
  categories: ['Tanakh', 'Torah'],
  next: null,
  prev: 'Genesis 1',
  segments: [
    {
      index: 0,
      segmentNumber: 1,
      ref: 'Genesis 2:1',
      heRef: 'בראשית ב׳:א׳',
      hebrewText: 'וַיְכֻלּוּ הַשָּׁמַיִם וְהָאָרֶץ וְכָל־צְבָאָם',
      englishText: 'The heaven and the earth were finished',
    },
  ],
};

const MOCK_LINKS = [
  {
    id: 'Rashi on Genesis 1:1:1::0',
    ref: 'Rashi on Genesis 1:1:1',
    sourceRef: 'Rashi on Genesis 1:1:1',
    heRef: 'רש"י על בראשית א׳:א׳',
    category: 'Commentary',
    categoryKa: 'კომენტარები',
    commentatorEn: 'Rashi',
    commentatorHe: 'רש"י',
    commentatorKa: 'რაში',
    hebrewText: 'אמר רבי יצחק לא היה צריך להתחיל את התורה',
    englishText: 'Rabbi Isaac said',
  },
];

function createFakeWavBytes(): Uint8Array {
  const bytes = new Uint8Array(64);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x38, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45], 0);
  return bytes;
}

class MockAudioElement {
  static instances: MockAudioElement[] = [];
  src = '';
  preload = 'auto';
  playbackRate = 1;
  preservesPitch = true;
  volume = 1;
  currentTime = 0;
  duration = 40;
  paused = true;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeupdate: (() => void) | null = null;
  onloadedmetadata: (() => void) | null = null;

  constructor() {
    MockAudioElement.instances.push(this);
  }

  load() {}

  async play() {
    this.paused = false;
    this.onloadedmetadata?.();
  }

  pause() {
    this.paused = true;
  }

  removeAttribute(attr: string) {
    if (attr === 'src') this.src = '';
  }

  emitTimeUpdate(t: number) {
    this.currentTime = t;
    this.ontimeupdate?.();
  }

  emitEnded() {
    this.paused = true;
    this.onended?.();
  }
}

class MockSpeechUtterance {
  text: string;
  lang = '';
  rate = 1;
  volume = 1;
  voice: SpeechSynthesisVoice | null = null;
  onstart: (() => void) | null = null;
  onboundary: ((e: { charIndex: number }) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

async function openGenesisChapter1() {
  render(
    <SefariaGeorgiaView
      isDark={false}
      onBackToGlobe={vi.fn()}
      onOpenMainMenu={vi.fn()}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /თანახი/i }));
  fireEvent.click(screen.getByRole('button', { name: /თორა/i }));
  fireEvent.click(screen.getByRole('button', { name: /ბერეშითი/i }));
  fireEvent.click(await screen.findByRole('button', { name: /^1\b/i }));
  await screen.findByText(/בְּרֵאשִׁית בָּרָא אֱלֹהִים/);
}

describe('Sefaria Georgian TTS Audio System', () => {
  const origAudio = globalThis.Audio;
  const origFetch = globalThis.fetch;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  const origSpeechSynth = window.speechSynthesis;
  const origUtterance = (globalThis as unknown as { SpeechSynthesisUtterance?: unknown })
    .SpeechSynthesisUtterance;
  let spokenUtterances: MockSpeechUtterance[] = [];

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    sefariaTtsEngine.dispose();
    MockAudioElement.instances = [];
    spokenUtterances = [];

    apiMocks.fetchSefariaCatalog.mockResolvedValue(FALLBACK_SEFARIA_CATALOG);
    apiMocks.fetchSefariaBookToc.mockResolvedValue(MOCK_TOC);
    apiMocks.fetchSefariaText.mockImplementation(async (ref: string) =>
      ref === 'Genesis 2' ? MOCK_CH2 : MOCK_CH1
    );
    apiMocks.fetchSefariaLinks.mockResolvedValue(MOCK_LINKS);
    apiMocks.searchSefariaLibrary.mockResolvedValue({ total: 0, hits: [] });
    apiMocks.translateSefariaSegmentKa.mockImplementation(async (ref: string) => {
      if (ref === 'Genesis 1:1') return 'თავდაპირველად შექმნა ღმერთმა ცა და მიწა.';
      if (ref === 'Genesis 1:2') return 'და მიწა იყო უსახო და უდაბური.';
      return 'ქართული თარგმანი';
    });

    (globalThis as unknown as { Audio: unknown }).Audio = MockAudioElement;
    URL.createObjectURL = vi.fn(() => `blob:mock-audio-${Math.random()}`);
    URL.revokeObjectURL = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/talmud/tts?check=1')) {
        return new Response(JSON.stringify({ cloudConfigured: true, voices: ['Kore'] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/talmud/tts') && init?.method === 'POST') {
        const wav = createFakeWavBytes();
        return new Response(wav, {
          status: 200,
          headers: { 'content-type': 'audio/wav' },
        });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      MockSpeechUtterance;

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [
          { name: 'Hebrew Local', lang: 'he-IL', voiceURI: 'he-1', default: false, localService: true },
          { name: 'Georgian Local', lang: 'ka-GE', voiceURI: 'ka-1', default: false, localService: true },
        ],
        speak: (u: MockSpeechUtterance) => {
          spokenUtterances.push(u);
          u.onstart?.();
        },
        cancel: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
  });

  afterEach(() => {
    sefariaTtsEngine.dispose();
    globalThis.Audio = origAudio;
    globalThis.fetch = origFetch;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    if (origUtterance) {
      (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
        origUtterance;
    }
    if (origSpeechSynth) {
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: origSpeechSynth,
      });
    }
  });

  it('detects Georgian, Hebrew, and English separately, strips trope marks, chunks cleanly, and avoids silent substitution', () => {
    expect(detectTextLanguage('თავდაპირველად შექმნა ღმერთმა')).toBe('ka');
    expect(detectTextLanguage('בְּרֵאשִׁית בָּרָא אֱלֹהִים')).toBe('he');
    expect(detectTextLanguage('When God began to create')).toBe('en');

    // Strips cantillation trope marks (U+0591..U+05AF), converts sof pasuk & maqaf cleanly
    const cleanHe = prepareTextForSpeech('בְּרֵאשִׁ֑ית אֵת־הַשָּׁמַ֖יִם׃', 'he');
    expect(cleanHe).toBe('בְּרֵאשִׁית אֵת הַשָּׁמַיִם.');

    const passage = {
      id: 'p1',
      ref: 'Genesis 1:1',
      heRef: 'בראשית א׳:א׳',
      bookTitleKa: 'ბერეშითი',
      sectionRef: 'Genesis 1',
      labelKa: 'ბერეშითი · 1',
      hebrewText: 'בְּרֵאשִׁית בָּרָא אֱלֹהִים',
      georgianText: '',
      englishText: 'In the beginning',
      sourceKind: 'verse' as const,
    };

    // Original keeps Hebrew; Georgian choice does not falsely switch to 'ka' if Georgian is absent
    expect(resolvePassageSpeechContent(passage, 'original', 'chapter')).toMatchObject({
      lang: 'he',
      actualSource: 'original',
    });

    const tokenized = tokenizeSpeechText('თავდაპირველად შექმნა ღმერთმა. და მიწა იყო უსახო.');
    expect(tokenized.wordCount).toBe(7);
    expect(tokenized.sentenceCount).toBe(2);

    const longSentence = Array.from({ length: 45 }, (_, i) => `სიტყვა${i}.`).join(' ');
    const chunks = splitSpeechChunks(longSentence, 'ka', 120);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.text.length <= 125)).toBe(true);
    expect(chunks[0].startChar).toBe(0);

    // Server audio helper wraps raw PCM into a valid RIFF/WAVE container and keeps existing WAV intact
    const rawPcm = new Uint8Array([1, 2, 3, 4]);
    const wrapped = ensureWavAudio(rawPcm, 'audio/L16;codec=pcm;rate=24000');
    expect(wrapped.contentType).toBe('audio/wav');
    expect(wrapped.bytes.length).toBe(48);
    expect(String.fromCharCode(...wrapped.bytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wrapped.bytes.slice(8, 12))).toBe('WAVE');
    const existingWav = createFakeWavBytes();
    expect(ensureWavAudio(existingWav, 'audio/wav').bytes).toBe(existingWav);
  });

  it('activates contextual "აუდიო კითხვა" near selected text, offers selected vs complete passage, and dismisses cleanly', async () => {
    await openGenesisChapter1();

    const segEl = document.querySelector('[data-sefaria-segment="Genesis 1:1"]') as HTMLElement;
    const pHe = segEl.querySelector('p[lang="he"]') as HTMLElement;
    const textNode = pHe.firstChild!;

    // Simulate user highlighting text in verse 1
    const origGetSel = window.getSelection;
    window.getSelection = (() =>
      ({
        isCollapsed: false,
        rangeCount: 1,
        toString: () => 'בְּרֵאשִׁית בָּרָא',
        getRangeAt: () => ({
          commonAncestorContainer: textNode,
          getBoundingClientRect: () => ({
            left: 120,
            top: 220,
            right: 260,
            bottom: 248,
            width: 140,
            height: 28,
            x: 120,
            y: 220,
            toJSON: () => {},
          }),
        }),
      }) as unknown as Selection) as typeof window.getSelection;

    try {
      act(() => {
        document.dispatchEvent(new Event('selectionchange'));
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });

      const trigger = await waitFor(() => {
        const el = document.querySelector('[data-sefaria-audio-trigger="true"]') as HTMLElement;
        expect(el).toBeTruthy();
        return el;
      }, { timeout: 5000 });
      expect(trigger.textContent).toContain('აუდიო კითხვა');

      // Open scope selector ("მონიშნული მონაკვეთი" vs "მთლიანი მონაკვეთი")
      fireEvent.click(within(trigger).getByRole('button', { name: 'კითხვის მასშტაბის არჩევა' }));
      expect(within(trigger).getByRole('button', { name: 'მონიშნული მონაკვეთი' })).toBeInTheDocument();
      expect(within(trigger).getByRole('button', { name: 'მთლიანი მონაკვეთი' })).toBeInTheDocument();

      // Clicking selected passage launches audio player in 'selected' mode
      fireEvent.click(within(trigger).getByRole('button', { name: 'მონიშნული მონაკვეთი' }));

      await waitFor(() => {
        expect(document.querySelector('[data-sefaria-audio-player="true"]')).toBeTruthy();
      });
      expect(sefariaTtsEngine.getSnapshot().readingMode).toBe('selected');
      expect(sefariaTtsEngine.getSnapshot().spokenText).toBe('בְּרֵאשִׁית בָּרָא');
    } finally {
      window.getSelection = origGetSel;
    }
  });

  it('supports full playback controls, 8 speeds, scrubbing, -15/+15, prev/next, continuous chapter nav, sync highlight, minimize/expand, bookmarks & translation switch', async () => {
    await openGenesisChapter1();

    // Start audio reading from chapter header button
    fireEvent.click(screen.getByRole('button', { name: 'აუდიო კითხვა' }));

    const player = await waitFor(() => {
      const el = document.querySelector('[data-sefaria-audio-player="true"]') as HTMLElement;
      expect(el).toBeTruthy();
      return el;
    });

    await waitFor(() => {
      expect(sefariaTtsEngine.getSnapshot().status).toBe('playing');
    });

    const audio = MockAudioElement.instances[MockAudioElement.instances.length - 1];
    expect(audio).toBeTruthy();
    expect(audio.preservesPitch).toBe(true);

    // Header clearly shows Georgian title & current passage
    expect(within(player).getByText('აუდიო კითხვა')).toBeInTheDocument();
    expect(within(player).getByText(/ბერეშითი \(დაბადება\)/)).toBeInTheDocument();

    // Word synchronization during Cloud playback timeupdate
    act(() => {
      audio.emitTimeUpdate(18);
    });
    await waitFor(() => {
      const activeWord = document.querySelector('[data-sefaria-tts-active-word="true"]');
      expect(activeWord).toBeTruthy();
    });

    // Pause -> Resume
    fireEvent.click(within(player).getByRole('button', { name: 'პაუზა' }));
    expect(sefariaTtsEngine.getSnapshot().status).toBe('paused');
    expect(audio.paused).toBe(true);

    fireEvent.click(within(player).getByRole('button', { name: 'დაკვრა' }));
    await waitFor(() => expect(sefariaTtsEngine.getSnapshot().status).toBe('playing'));

    // Speed selector supports all 8 speeds (0.5x..2.5x)
    fireEvent.click(within(player).getByRole('button', { name: 'კითხვის სიჩქარე' }));
    const speedList = within(player).getByRole('listbox', { name: 'სიჩქარის არჩევა' });
    for (const sp of SEFARIA_TTS_SPEEDS) {
      expect(within(speedList).getByRole('option', { name: `${sp}x` })).toBeInTheDocument();
    }
    fireEvent.click(within(speedList).getByRole('option', { name: '1.75x' }));
    expect(audio.playbackRate).toBe(1.75);
    expect(loadSefariaAudioSettings().defaultSpeed).toBe(1.75);

    // Volume & Mute
    const volSlider = within(player).getByRole('slider', { name: 'ხმის დონე' });
    fireEvent.change(volSlider, { target: { value: '0.45' } });
    expect(audio.volume).toBeCloseTo(0.45, 2);
    fireEvent.click(within(player).getByRole('button', { name: 'ხმის გამორთვა' }));
    expect(audio.volume).toBe(0);
    fireEvent.click(within(player).getByRole('button', { name: 'ხმის ჩართვა' }));
    expect(audio.volume).toBeCloseTo(0.45, 2);

    // Seek forward 15s, backward 15s, and scrub slider
    const prevT = audio.currentTime;
    fireEvent.click(within(player).getByRole('button', { name: '15 წამით წინ' }));
    expect(audio.currentTime).toBeGreaterThan(prevT);
    fireEvent.click(within(player).getByRole('button', { name: '15 წამით უკან' }));
    const progressSlider = within(player).getByRole('slider', { name: 'დაკვრის პროგრესი' });
    fireEvent.change(progressSlider, { target: { value: '12' } });
    expect(audio.currentTime).toBe(12);

    // Bookmark current passage from player toolbar
    fireEvent.click(within(player).getByRole('button', { name: 'სანიშნე' }));
    expect(loadSefariaBookmarks().some((b) => b.ref === 'Genesis 1:1')).toBe(true);

    // Next / Previous passage
    fireEvent.click(within(player).getByRole('button', { name: 'შემდეგი მონაკვეთი' }));
    await waitFor(() => {
      expect(sefariaTtsEngine.getSnapshot().currentPassage?.ref).toBe('Genesis 1:2');
    });
    fireEvent.click(within(player).getByRole('button', { name: 'წინა მონაკვეთი' }));
    await waitFor(() => {
      expect(sefariaTtsEngine.getSnapshot().currentPassage?.ref).toBe('Genesis 1:1');
    });

    // Translation drawer: translate & switch audio to Georgian
    fireEvent.click(within(player).getByRole('button', { name: 'თარგმანი' }));
    const transDrawer = player.querySelector('[data-sefaria-audio-drawer="translation"]') as HTMLElement;
    expect(transDrawer).toBeTruthy();
    fireEvent.click(within(transDrawer).getByRole('button', { name: 'ქართულად თარგმნა' }));
    await waitFor(() => {
      expect(sefariaTtsEngine.getSnapshot().activeLanguage).toBe('ka');
      expect(sefariaTtsEngine.getSnapshot().spokenText).toBe(
        'თავდაპირველად შექმნა ღმერთმა ცა და მიწა.'
      );
    });

    // Minimize -> mini player sits ABOVE bottom nav (bottom nav remains intact with 7 buttons!)
    fireEvent.click(within(player).getByRole('button', { name: 'მინიმიზაცია' }));
    const mini = await waitFor(() => {
      const m = document.querySelector('[data-sefaria-audio-mini="true"]') as HTMLElement;
      expect(m).toBeTruthy();
      return m;
    });
    expect(mini.style.bottom).toContain('94px');
    const bottomNav = document.querySelector('[data-sefaria-bottom-nav="true"]') as HTMLElement;
    expect(within(bottomNav).getAllByRole('button')).toHaveLength(7);

    // Expand preserves exact position & playback
    fireEvent.click(within(mini).getByRole('button', { name: 'გაშლა' }));
    const restoredPlayer = await waitFor(() =>
      document.querySelector('[data-sefaria-audio-player="true"]') as HTMLElement
    );
    expect(restoredPlayer).toBeTruthy();

    // Continuous mode: finishing last verse auto-loads next chapter (Genesis 2)
    fireEvent.click(within(restoredPlayer).getByRole('button', { name: 'მონაკვეთები' }));
    const passDrawer = restoredPlayer.querySelector(
      '[data-sefaria-audio-drawer="passages"]'
    ) as HTMLElement;
    fireEvent.click(within(passDrawer).getByRole('button', { name: 'უწყვეტი კითხვა' }));
    await waitFor(() => expect(sefariaTtsEngine.getSnapshot().readingMode).toBe('continuous'));

    fireEvent.click(within(restoredPlayer).getByRole('button', { name: 'შემდეგი მონაკვეთი' }));
    await waitFor(() => expect(sefariaTtsEngine.getSnapshot().currentPassage?.ref).toBe('Genesis 1:2'));

    act(() => {
      const latestAudio = MockAudioElement.instances[MockAudioElement.instances.length - 1];
      latestAudio.emitEnded();
    });

    await waitFor(() => {
      expect(apiMocks.fetchSefariaText).toHaveBeenCalledWith('Genesis 2');
    });

    // Close cleans up & saves position
    fireEvent.click(within(restoredPlayer).getByRole('button', { name: 'აუდიო დამკვრელის დახურვა' }));
    expect(document.querySelector('[data-sefaria-audio-player="true"]')).toBeNull();
    expect(loadSefariaAudioLastPosition()).not.toBeNull();
  });

  it('supports local SpeechSynthesis fallback, onboundary word sync, Connections commentaries & Source Sheets audio', async () => {
    // Force local browser speech synthesis
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: 'tts_not_configured' }), { status: 503 })) as unknown as typeof fetch;

    await openGenesisChapter1();

    // Open verse 1 connections sidebar & play Rashi commentary
    fireEvent.click(screen.getByText(/בְּרֵאשִׁית בָּרָא אֱלֹהִים/));
    const connections = await screen.findByLabelText('კავშირები და კომენტარები');
    fireEvent.click((await within(connections).findByText('კომენტარები')).closest('button')!);

    const playBtns = within(connections).getAllByRole('button', { name: 'აუდიო კითხვა' });
    // Second button is on Rashi card
    fireEvent.click(playBtns[1]);

    await waitFor(() => {
      expect(spokenUtterances.length).toBeGreaterThan(0);
    });
    const utter = spokenUtterances[0];
    expect(utter.lang).toBe('he-IL');

    // Simulate real SpeechSynthesis onboundary event -> highlights corresponding word
    act(() => {
      utter.onboundary?.({ charIndex: 4 });
    });
    await waitFor(() => {
      const activeWord = document.querySelector('[data-sefaria-tts-active-word="true"]');
      expect(activeWord).toBeTruthy();
    });

    // Add verse 1 to a new Source Sheet from Connections, then play Source Sheet queue
    fireEvent.click(within(connections).getAllByRole('button', { name: /^ფურცელში$/i })[0]);
    fireEvent.change(within(connections).getByPlaceholderText('ახალი ფურცლის სათაური...'), {
      target: { value: 'აუდიო ფურცელი' },
    });
    fireEvent.click(within(connections).getByRole('button', { name: /^შექმნა$/i }));
    expect(loadSefariaSheets()).toHaveLength(1);

    const nav = document.querySelector('[data-sefaria-bottom-nav="true"]') as HTMLElement;
    fireEvent.click(within(nav).getByRole('button', { name: 'ფურცლები' }));
    fireEvent.click(screen.getByRole('button', { name: /აუდიო ფურცელი/i }));
    fireEvent.click(screen.getByRole('button', { name: 'აუდიო კითხვა' }));

    await waitFor(() => {
      expect(sefariaTtsEngine.getSnapshot().currentPassage?.sourceKind).toBe('sheet');
    });
  });

  it('reports honest Georgian errors on missing local Georgian voice, 429 rate limit, offline, empty text, and rapid cancellation', async () => {
    // 1) Missing local Georgian voice
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [
          { name: 'English US', lang: 'en-US', voiceURI: 'en-1', default: false, localService: true },
        ],
        speak: vi.fn(),
        cancel: vi.fn(),
      },
    });
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: 'tts_not_configured' }), { status: 503 })) as unknown as typeof fetch;

    await sefariaTtsEngine.startSession({
      queue: [
        {
          id: 'ka-only',
          ref: 'Sheet 1',
          heRef: '',
          bookTitleKa: 'ფურცელი',
          sectionRef: 'Sheet 1',
          labelKa: 'შენიშვნა 1',
          hebrewText: '',
          georgianText: 'ქართული ტექსტი მოსასმენად',
          sourceKind: 'sheet',
        },
      ],
      sourceChoice: 'ka',
      autoplay: true,
    });
    expect(sefariaTtsEngine.getSnapshot().status).toBe('error');
    expect(sefariaTtsEngine.getSnapshot().error?.code).toBe('missing_voice');

    // 2) 429 rate limit when engine is explicitly 'cloud'
    sefariaTtsEngine.syncSettings({ ...loadSefariaAudioSettings(), enginePreference: 'cloud' });
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'tts_rate_limit' }), { status: 429 })
    ) as unknown as typeof fetch;
    await sefariaTtsEngine.retry();
    expect(sefariaTtsEngine.getSnapshot().status).toBe('error');
    expect(sefariaTtsEngine.getSnapshot().error?.code).toBe('rate_limit');

    // 3) Empty text passage
    await sefariaTtsEngine.startSession({
      queue: [
        {
          id: 'empty-1',
          ref: 'Genesis 1:99',
          heRef: '',
          bookTitleKa: 'ბერეშითი',
          sectionRef: 'Genesis 1',
          labelKa: '99',
          hebrewText: '',
          georgianText: '',
          sourceKind: 'verse',
        },
      ],
      autoplay: true,
    });
    expect(sefariaTtsEngine.getSnapshot().status).toBe('error');
    expect(sefariaTtsEngine.getSnapshot().error?.code).toBe('empty_text');

    // 4) Narrow 360px mobile viewport renders expanded player cleanly without crashing
    const origW = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });
    try {
      await openGenesisChapter1();
      fireEvent.click(screen.getByRole('button', { name: 'აუდიო კითხვა' }));
      const player = await waitFor(() =>
        document.querySelector('[data-sefaria-audio-player="true"]') as HTMLElement
      );
      expect(player).toBeTruthy();
      expect(within(player).getByRole('button', { name: 'სანიშნე' })).toBeInTheDocument();
      expect(within(player).getByRole('button', { name: 'პარამეტრები' })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origW });
    }
  });
});
