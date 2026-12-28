import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { TorahAiWorkspace } from '../features/torahAi/TorahAiWorkspace';
import { TorahSourceCard } from '../features/torahAi/TorahSourceCard';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import type { VerifiedTorahCitation } from '../features/torahAi/torahAiTypes';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: null } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(async () => ({ error: null })),
      signInWithPassword: vi.fn(async () => ({ error: null })),
      signUp: vi.fn(async () => ({ error: null })),
      signInWithOtp: vi.fn(async () => ({ error: null })),
    },
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_CITATION: VerifiedTorahCitation = {
  sourceId: 'S1',
  index: 1,
  canonicalRef: 'Berakhot 2a',
  heRef: 'ברכות ב׳ א׳',
  book: 'Berakhot',
  daf: '2a',
  corpus: 'talmud',
  tradition: 'sephardic',
  rulingKind: 'din',
  quoteType: 'direct',
  quotedText: 'מאימתי קורין את שמע בערבית',
  heText: 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בְּעַרְבִית מִשָּׁעָה שֶׁהַכֹּהֲנִים נִכְנָסִים',
  verified: true,
  retrievalOrigin: 'sefaria',
  sourceUrl: 'https://www.sefaria.org/Berakhot_2a',
  localTalmud: { tractateId: 'Berakhot', dafId: '2a' },
};

describe('TorahAiWorkspace RTL, Georgian i18n, and SSE flow', () => {
  it('renders Georgian localization by default and switches cleanly to Hebrew RTL', () => {
    const { getByTestId, container } = render(<TorahAiWorkspace initialLang="ka" />);
    const root = getByTestId('torah-ai-workspace');
    expect(root.getAttribute('dir')).toBe('ltr');
    expect(container.textContent).toContain('ინტერაქტიული თორის AI რაბი');
    expect(container.textContent).toContain('სტუმრის რეჟიმი');

    fireEvent.click(getByTestId('torah-lang-dropdown'));
    fireEvent.click(getByTestId('torah-lang-he'));
    expect(root.getAttribute('dir')).toBe('rtl');
    expect(container.textContent).toContain('רב AI אינטראקטיבי לתורה');
    expect(container.textContent).toContain('תלמוד');
  });

  it('streams SSE answer and renders verified source card + uncertainty note', async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: retrieval\ndata: ${JSON.stringify({
              type: 'retrieval',
              pgvectorCount: 0,
              sefariaCount: 1,
              totalRetrieved: 1,
              sources: [
                {
                  sourceId: 'S1',
                  canonicalRef: 'Berakhot 2a',
                  heRef: 'ברכות ב׳ א׳',
                  corpus: 'talmud',
                  retrievalOrigin: 'sefaria',
                },
              ],
            })}\n\n`,
          ),
        );
        controller.enqueue(
          encoder.encode(
            `event: delta\ndata: ${JSON.stringify({
              type: 'delta',
              text: 'საღამოს კრიათ შემა იწყება [1].',
            })}\n\n`,
          ),
        );
        controller.enqueue(
          encoder.encode(
            `event: sources\ndata: ${JSON.stringify({
              type: 'sources',
              payload: {
                answer: 'საღამოს კრიათ შემა იწყება [1].',
                verificationStatus: 'partial',
                confidenceLabel: 'medium',
                uncertaintyNote: 'გადაამოწმეთ პირველწყარო.',
                citations: [SAMPLE_CITATION],
                opinions: {
                  hasDifference: true,
                  sephardic: 'სეფარდული მიდგომა',
                  ashkenazi: 'აშკენაზური მიდგომა',
                },
                rulingBreakdown: { din: 'დინი: კრიათ შემა სავალდებულოა.' },
                followUps: ['როდის მთავრდება დრო?'],
                provider: 'gemini',
                model: 'gemini-flash-latest',
                retrievalMeta: {
                  pgvectorCount: 0,
                  sefariaCount: 1,
                  totalRetrieved: 1,
                  droppedUnverifiedRefs: [],
                },
              },
            })}\n\n`,
          ),
        );
        controller.enqueue(encoder.encode('event: done\ndata: {"type":"done"}\n\n'));
        controller.close();
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(sseBody, { status: 200 })),
    );

    const onOpenLocalTalmud = vi.fn();
    const { getByTestId, findByTestId, getAllByTestId } = render(
      <TorahAiWorkspace initialLang="ka" onOpenLocalTalmud={onOpenLocalTalmud} />,
    );

    fireEvent.change(getByTestId('torah-question-input'), {
      target: { value: 'Berakhot 2a Shema time?' },
    });
    fireEvent.click(getByTestId('torah-send-btn'));

    await findByTestId('torah-uncertainty-note');
    expect(getByTestId('torah-assistant-message').textContent).toContain('სეფარდული მიდგომა');
    expect(getByTestId('torah-assistant-message').textContent).toContain('აშკენაზური მიდგომა');
    expect(getAllByTestId('torah-source-card-S1').length).toBeGreaterThanOrEqual(1);

    // Clicking Save as a guest opens the inline Supabase sign-in modal
    fireEvent.click(getAllByTestId('torah-source-save-S1')[0]!);
    await waitFor(() => {
      expect(getByTestId('torah-auth-modal')).toBeTruthy();
    });
  });

  it('expands original Hebrew text and triggers local reader navigation on TorahSourceCard', () => {
    const onSave = vi.fn();
    const onOpen = vi.fn();
    const { getByText, queryByTestId, getByTestId } = render(
      <TorahSourceCard
        citation={SAMPLE_CITATION}
        strings={getTorahAiStrings('en')}
        isSaved={false}
        onSave={onSave}
        onOpenLocalTalmud={onOpen}
      />,
    );

    expect(getByTestId('torah-source-he-text-S1').getAttribute('dir')).toBe('rtl');
    fireEvent.click(getByText('Hide Hebrew'));
    expect(queryByTestId('torah-source-he-text-S1')).toBeNull();
    fireEvent.click(getByText('Original Hebrew'));
    expect(getByTestId('torah-source-he-text-S1').getAttribute('dir')).toBe('rtl');

    fireEvent.click(getByTestId('torah-source-open-reader-S1'));
    expect(onOpen).toHaveBeenCalledWith('Berakhot', '2a');

    fireEvent.click(getByTestId('torah-source-save-S1'));
    expect(onSave).toHaveBeenCalledWith(SAMPLE_CITATION);
  });

  it('renders Stage 2 disputed classification, separate tradition blocks, conflicts, layers, and clarifying question', async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: sources\ndata: ${JSON.stringify({
              type: 'sources',
              payload: {
                answer: 'წყაროების ანალიზი [1].',
                verificationStatus: 'partial',
                confidenceLabel: 'medium',
                uncertaintyNote: 'არასაკმარისი მტკიცებულება.',
                clarificationQuestion: 'რომელი სიმანი გაინტერესებთ?',
                citations: [
                  { ...SAMPLE_CITATION, sourceLayer: 'original', authorityRank: 60 },
                ],
                opinions: {
                  hasDifference: true,
                  sephardic: 'სეფარდული დადგენილება',
                  sephardicSourceIds: ['S1'],
                  ashkenazi: 'აშკენაზური პოზიცია',
                },
                rulingBreakdown: {
                  din: 'დინი: ძირითადი წესი.',
                  disputed: 'სადავო დეტალი ავტორიტეტებს შორის.',
                },
                conflicts: [
                  {
                    topic: 'დროის ზუსტი საზღვარი',
                    authorities: ['Shulchan Arukh', 'Rema'],
                    summary: 'განსხვავებული მიდგომა პრაქტიკაში.',
                    sourceIds: ['S1'],
                  },
                ],
                layerSummary: {
                  original: 'პირველწყაროს ტექსტი.',
                  interpretation: 'კომენტატორების განმარტება.',
                  aiExplanation: 'AI-ის სინთეზი.',
                },
                followUps: [],
                provider: 'gemini',
                model: 'gemini-flash-latest',
                retrievalMeta: {
                  pgvectorCount: 0,
                  sefariaCount: 1,
                  totalRetrieved: 1,
                  droppedUnverifiedRefs: [],
                },
              },
            })}\n\n`,
          ),
        );
        controller.enqueue(encoder.encode('event: done\ndata: {"type":"done"}\n\n'));
        controller.close();
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(sseBody, { status: 200 })),
    );

    const { getByTestId, findByTestId } = render(<TorahAiWorkspace initialLang="ka" />);
    fireEvent.change(getByTestId('torah-question-input'), { target: { value: 'test stage 2' } });
    fireEvent.click(getByTestId('torah-send-btn'));

    await findByTestId('torah-ruling-breakdown');
    expect(getByTestId('torah-ruling-breakdown').textContent).toContain('სადავო / გადაუწყვეტელი');
    expect(getByTestId('torah-opinion-sephardic').textContent).toContain('Berakhot 2a');
    expect(getByTestId('torah-opinion-ashkenazi').textContent).toContain('აშკენაზური პოზიცია');
    expect(getByTestId('torah-conflicts-section').textContent).toContain('Shulchan Arukh');
    expect(getByTestId('torah-layer-summary').textContent).toContain('პირველწყარო');
    expect(getByTestId('torah-layer-summary').textContent).toContain('გვიანდელი კომენტარი');
    expect(getByTestId('torah-layer-summary').textContent).toContain('AI-ის ახსნა');
    expect(getByTestId('torah-clarification-question').textContent).toContain('რომელი სიმანი გაინტერესებთ?');
  });

  it('preserves the Georgian Torah AI reference layout: compact top navigation, source rail, and fixed composer controls', () => {
    const { getByTestId } = render(<TorahAiWorkspace initialLang="ka" />);

    expect(getByTestId('torah-ai-workspace').getAttribute('dir')).toBe('ltr');
    expect(getByTestId('torah-top-collapsible-panel')).toBeTruthy();
    expect(getByTestId('torah-sources-rail')).toBeTruthy();
    expect(getByTestId('torah-question-input')).toBeTruthy();
    expect(getByTestId('torah-voice-btn')).toBeTruthy();
    expect(getByTestId('torah-send-btn')).toBeTruthy();
  });
});
