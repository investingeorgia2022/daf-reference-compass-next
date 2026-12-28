import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTorahAiStrings } from '@/features/torahAi/torahAiI18n';
import { TorahAiWorkspace } from '@/features/torahAi/TorahAiWorkspace';
import { TorahOpinionCards } from '@/features/torahAi/TorahOpinionCards';
import { TorahTeacherPanel } from '@/features/torahAi/TorahTeacherPanel';
import { TwoHalachotCards } from '@/features/torahAi/TwoHalachotPanel';
import type { VerifiedTorahCitation } from '@/features/torahAi/torahAiTypes';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: unknown) => mockOnAuthStateChange(cb),
      signOut: vi.fn().mockResolvedValue({}),
    },
  },
}));

const SAMPLE_CITATIONS: VerifiedTorahCitation[] = [
  {
    index: 1,
    sourceId: 'S1',
    canonicalRef: 'Shulchan Arukh, Orach Chayim 253:1',
    heRef: 'שו״ע או״ח רנ״ג א׳',
    corpus: 'halacha',
    book: 'Shulchan Arukh, Orach Chayim',
    heText: 'כירה שהסיקוה בקש וגבבא נותנין עליה תבשיל מבושל כל צרכו.',
    quoteType: 'direct',
    rulingKind: 'din',
    tradition: 'sephardic',
    verified: true,
    sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.253.1',
    retrievalOrigin: 'sefaria',
  },
  {
    index: 2,
    sourceId: 'S2',
    canonicalRef: 'Rema, Orach Chayim 253:1',
    heRef: 'רמ״א או״ח רנ״ג א׳',
    corpus: 'halacha',
    book: 'Shulchan Arukh, Orach Chayim',
    heText: 'הגה: ומותר להניחו אפילו מצטמק ויפה לו.',
    quoteType: 'paraphrase',
    rulingKind: 'din',
    tradition: 'ashkenazi',
    verified: true,
    sourceUrl: 'https://www.sefaria.org/Shulchan_Arukh%2C_Orach_Chayim.253.1',
    retrievalOrigin: 'sefaria',
  },
];

describe('Stage 3 — UI components & interactive flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://mock.supabase.test');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'mock-anon-key');
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it('switches modes, shows teacher level selector, and toggles RTL for Hebrew', async () => {
    render(<TorahAiWorkspace initialLang="ka" />);
    const root = screen.getByTestId('torah-ai-workspace');
    expect(root).toHaveAttribute('dir', 'ltr');

    // Mode tabs present
    expect(screen.getByTestId('torah-mode-qa')).toBeInTheDocument();
    expect(screen.getByTestId('torah-mode-teacher')).toBeInTheDocument();
    expect(screen.getByTestId('torah-mode-daily_halachot')).toBeInTheDocument();

    // Switch to Teacher mode -> level selector appears
    fireEvent.click(screen.getByTestId('torah-mode-teacher'));
    expect(screen.getByTestId('torah-level-selector')).toBeInTheDocument();
    expect(screen.getByTestId('torah-level-beginner')).toBeInTheDocument();
    expect(screen.getByTestId('torah-level-intermediate')).toBeInTheDocument();
    expect(screen.getByTestId('torah-level-advanced')).toBeInTheDocument();

    // Switch to Daily Halachot -> lesson header appears
    fireEvent.click(screen.getByTestId('torah-mode-daily_halachot'));
    expect(screen.getByTestId('torah-daily-header')).toBeInTheDocument();
    expect(screen.getByTestId('torah-daily-topic-select')).toBeInTheDocument();

    // Switch language to Hebrew -> RTL enabled
    fireEvent.click(screen.getByTestId('torah-lang-dropdown'));
    fireEvent.click(screen.getByTestId('torah-lang-he'));
    expect(root).toHaveAttribute('dir', 'rtl');

    // Offline indicator responds to browser events
    fireEvent(window, new Event('offline'));
    await waitFor(() => expect(screen.getByTestId('torah-offline-banner')).toBeInTheDocument());
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(screen.queryByTestId('torah-offline-banner')).not.toBeInTheDocument());
  });

  it('keeps Smart Chavruta Teacher full answer hidden until explicit click', () => {
    const onAskFollowUp = vi.fn();
    render(
      <TorahTeacherPanel
        strings={getTorahAiStrings('en')}
        onAskFollowUp={onAskFollowUp}
        evaluation={{
          phase: 'evaluated',
          studyLevel: 'intermediate',
          whatWasCorrect: 'Identified the stove requirement.',
          whatWasIncomplete: 'Missed whether food is fully cooked.',
          hint: 'Look at the first clause of S1.',
          fullAnswer: 'Only fully cooked food may be placed there.',
          answerRevealed: false,
          followUpQuestion: 'What about liquid dishes?',
          sourceIds: ['S1'],
        }}
      />,
    );

    expect(screen.getByTestId('torah-teacher-hint')).toBeInTheDocument();
    expect(screen.queryByTestId('torah-teacher-full-answer')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('torah-teacher-reveal-btn'));
    expect(screen.getByTestId('torah-teacher-full-answer')).toHaveTextContent(
      'Only fully cooked food may be placed there.',
    );

    fireEvent.click(screen.getByText(/What about liquid dishes/i));
    expect(onAskFollowUp).toHaveBeenCalledWith('What about liquid dishes?');
  });

  it('renders Sephardic, Ashkenazic, Shared, and Disputed opinion cards with explicit/inferred labels', () => {
    const onInspectSources = vi.fn();
    render(
      <TorahOpinionCards
        citations={SAMPLE_CITATIONS}
        strings={getTorahAiStrings('en')}
        onInspectSources={onInspectSources}
        opinions={{
          hasDifference: true,
          sephardicEntries: [
            {
              authority: 'Shulchan Arukh',
              workTitle: 'Orach Chayim',
              location: '253:1',
              originalText: 'כירה שהסיקוה בקש וגבבא',
              explanation: 'Sephardic position.',
              basis: 'explicit',
              sourceIds: ['S1'],
            },
          ],
          ashkenaziEntries: [
            {
              authority: 'Rema',
              workTitle: 'Orach Chayim',
              location: '253:1',
              explanation: 'Ashkenazic position.',
              basis: 'inferred',
              sourceIds: ['S2'],
            },
          ],
          sharedEntries: [
            {
              authority: 'Shared Foundation',
              workTitle: 'Orach Chayim',
              location: '253:1',
              explanation: 'Common agreement.',
              basis: 'explicit',
              sourceIds: ['S1', 'S2'],
            },
          ],
          disputedEntries: [
            {
              authority: 'Disputed Nuance',
              workTitle: 'Orach Chayim',
              location: '253:1',
              explanation: 'Different stringencies.',
              basis: 'inferred',
              sourceIds: ['S2'],
            },
          ],
        }}
      />,
    );

    expect(screen.getByTestId('torah-opinion-sephardic')).toBeInTheDocument();
    expect(screen.getByTestId('torah-opinion-ashkenazi')).toBeInTheDocument();
    expect(screen.getByTestId('torah-opinion-shared')).toBeInTheDocument();
    expect(screen.getByTestId('torah-opinion-disputed')).toBeInTheDocument();
    expect(screen.getAllByTestId('torah-opinion-basis-explicit').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByTestId('torah-opinion-basis-inferred').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getAllByText(/\[1\] Shulchan Arukh/i)[0]!);
    expect(onInspectSources).toHaveBeenCalled();
  });

  it('renders Two Halachot cards and honest insufficient-source notice when empty', () => {
    const onSave = vi.fn();
    const onAsk = vi.fn();
    const { rerender } = render(
      <TwoHalachotCards
        lessonKey="shabbat-reheating"
        topicLabel="Shabbat Warming"
        strings={getTorahAiStrings('en')}
        canSaveProgress
        onSaveProgress={onSave}
        onAskFollowUp={onAsk}
        items={[
          {
            index: 1,
            title: 'Stove Heating',
            canonicalRef: 'Shulchan Arukh, Orach Chayim 253:1',
            originalHebrew: 'כירה שהסיקוה בקש וגבבא',
            rulingKind: 'din',
            explanation: 'Requires fully cooked food.',
            practicalImplications: 'Cook before Shabbat.',
            comprehensionQuestion: 'When must food be cooked?',
            sourceIds: ['S1'],
          },
          {
            index: 2,
            title: 'Gloss on Returning',
            canonicalRef: 'Rema, Orach Chayim 253:1',
            rulingKind: 'disputed',
            explanation: 'Conditions apply.',
            sourceIds: ['S2'],
          },
        ]}
      />,
    );

    expect(screen.getAllByTestId('torah-daily-halacha-card')).toHaveLength(2);
    fireEvent.click(screen.getByTestId('torah-daily-save-progress-btn'));
    expect(onSave).toHaveBeenCalledWith('shabbat-reheating', 'Shabbat Warming', 2);

    rerender(
      <TwoHalachotCards
        lessonKey="shabbat-reheating"
        topicLabel="Shabbat Warming"
        strings={getTorahAiStrings('en')}
        canSaveProgress={false}
        onSaveProgress={onSave}
        onAskFollowUp={onAsk}
        items={[]}
      />,
    );
    expect(screen.getByTestId('torah-daily-insufficient')).toBeInTheDocument();
  });

  it('prompts signed-in user to explicitly import guest conversation instead of auto-importing', async () => {
    const authRef: { current: ((event: string, sess: unknown) => void) | null } = { current: null };
    mockOnAuthStateChange.mockImplementation((cb: (event: string, sess: unknown) => void) => {
      authRef.current = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/torah/ask')) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: 'sources',
                  payload: {
                    answer: 'Guest answer verified.',
                    mode: 'qa',
                    studyLevel: 'intermediate',
                    verificationStatus: 'verified',
                    confidenceLabel: 'high',
                    citations: [SAMPLE_CITATIONS[0]],
                    opinions: {},
                    rulingBreakdown: {},
                    followUps: [],
                    provider: 'gemini',
                    model: 'gemini-2.5-flash',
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
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'done' })}\n\n`));
            controller.close();
          },
        });
        return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
      }
      if (url.includes('/api/torah/sessions')) {
        return new Response(
          JSON.stringify({
            sessions: [],
            savedReferences: [],
            progress: [],
            session: {
              id: 'sess-imported',
              title: 'Imported',
              language: 'en',
              topicScope: 'all',
              mode: 'qa',
              studyLevel: 'intermediate',
              updatedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            },
            importedCount: 2,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TorahAiWorkspace initialLang="en" />);
    const textarea = screen.getByTestId('torah-question-input');
    fireEvent.change(textarea, { target: { value: 'What is Shabbat warming?' } });
    fireEvent.click(screen.getByTestId('torah-send-btn'));

    await waitFor(() =>
      expect(screen.getByTestId('torah-assistant-message')).toHaveTextContent(
        'Guest answer verified.',
      ),
    );

    // Sign in after guest conversation exists
    authRef.current?.('SIGNED_IN', {
      access_token: 'tok-user-1',
      user: { email: 'user@example.com' },
    });

    // Must show explicit banner, NOT auto-call import_guest_session
    await waitFor(() => expect(screen.getByTestId('torah-guest-import-banner')).toBeInTheDocument());
    const importCallsBefore = fetchMock.mock.calls.filter(([, init]) =>
      String((init as RequestInit | undefined)?.body || '').includes('import_guest_session'),
    );
    expect(importCallsBefore).toHaveLength(0);

    // Clicking import button sends explicit POST import_guest_session
    fireEvent.click(screen.getByTestId('torah-guest-import-btn'));
    await waitFor(() => {
      const importCallsAfter = fetchMock.mock.calls.filter(([, init]) =>
        String((init as RequestInit | undefined)?.body || '').includes('import_guest_session'),
      );
      expect(importCallsAfter).toHaveLength(1);
    });

    vi.unstubAllGlobals();
  });

  it('exposes honest voice dependency title when speech APIs are unavailable', () => {
    render(<TorahAiWorkspace initialLang="en" />);
    const voiceBtn = screen.getByTestId('torah-voice-btn');
    expect(voiceBtn.getAttribute('title')).toMatch(/not supported in this browser/i);
  });
});
