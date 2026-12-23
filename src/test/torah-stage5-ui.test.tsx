// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ChavrutaStudyTab } from '@/features/chavruta/ChavrutaStudyTab';
import { TorahKnowledgeNav } from '@/features/torahAi/TorahKnowledgeNav';
import { TorahProgressDashboard } from '@/features/torahAi/TorahProgressDashboard';
import { TorahStructuredStudyPanel } from '@/features/torahAi/TorahStructuredStudyPanel';
import { getTorahAiStrings } from '@/features/torahAi/torahAiI18n';
import type { TorahLearningProfileSummary } from '@/features/torahAi/torahAiTypes';

afterEach(() => {
  cleanup();
});

describe('Stage 5 UI — Structured Study, Progress, Knowledge Nav & Smart Chavruta', () => {
  it('navigates all 9 steps of TorahStructuredStudyPanel and triggers start/evaluate/save', () => {
    const onStartLesson = vi.fn();
    const onSubmitAnswer = vi.fn();
    const onSaveComplete = vi.fn();

    render(
      <TorahStructuredStudyPanel
        lang="en"
        strings={getTorahAiStrings('en')}
        activeTopicKey="evening-shema"
        lesson={{
          topic: 'Evening Shema',
          sourceRef: 'Berakhot 2a',
          hebrewOriginal: 'מאימתי קורין את שמע בערבין',
          georgianTranslation: 'From when do we recite evening Shema?',
          difficultTerms: [{ term: 'ערבין', explanation: 'Evening time' }],
          commentaries: [{ authority: 'Shulchan Arukh', summary: 'Three stars', sourceIds: ['S2'] }],
          interpretationComparison: 'Different signs mark nightfall.',
          comprehensionQuestion: 'When does evening Shema start?',
          sourceIds: ['S1'],
        }}
        citations={[
          {
            sourceId: 'S1',
            index: 1,
            canonicalRef: 'Berakhot 2a',
            book: 'Berakhot',
            corpus: 'talmud',
            tradition: 'general',
            rulingKind: 'din',
            quoteType: 'paraphrase',
            heText: 'מאימתי קורין את שמע בערבין',
            verified: true,
            retrievalOrigin: 'sefaria',
            sourceUrl: 'https://www.sefaria.org/Berakhot.2a',
          },
        ]}
        isStreaming={false}
        canSaveProgress
        isCompleted={false}
        onSelectTopic={() => {}}
        onStartLesson={onStartLesson}
        onSubmitAnswer={onSubmitAnswer}
        onSaveComplete={onSaveComplete}
      />,
    );

    fireEvent.click(screen.getByTestId('structured-start-lesson-btn'));
    expect(onStartLesson).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('structured-step-btn-3'));
    expect(screen.getByText('מאימתי קורין את שמע בערבין')).toBeTruthy();
    expect(screen.getByText('From when do we recite evening Shema?')).toBeTruthy();

    fireEvent.click(screen.getByTestId('structured-step-btn-7'));
    fireEvent.change(screen.getByTestId('structured-learner-answer'), {
      target: { value: 'At nightfall when three stars appear.' },
    });
    fireEvent.click(screen.getByTestId('structured-evaluate-btn'));
    expect(onSubmitAnswer).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('structured-step-btn-9'));
    fireEvent.click(screen.getByTestId('structured-complete-btn'));
    expect(onSaveComplete).toHaveBeenCalledTimes(1);
  });

  it('renders honest guest prompt and populated metrics in TorahProgressDashboard', () => {
    const profile: TorahLearningProfileSummary = {
      completedLessonsCount: 2,
      inProgressLessonsCount: 1,
      streakDays: 4,
      topicsStudied: ['Shabbat'],
      correctAnswers: 3,
      incorrectAnswers: 1,
      accuracyPercent: 75,
      savedDiscussionsCount: 1,
      recommendedLevel: 'intermediate',
      recommendedLessons: [],
    };

    const { rerender } = render(
      <TorahProgressDashboard
        lang="en"
        strings={getTorahAiStrings('en')}
        isAuthenticated={false}
        profile={profile}
        savedRefs={[]}
        bookmarkedQuestions={[]}
        chavrutaDiscussions={[]}
        sessions={[]}
        onSignIn={() => {}}
        onStartRecommended={() => {}}
        onLoadSession={() => {}}
        onDeleteBookmark={() => {}}
        onDeleteDiscussion={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.getByText(getTorahAiStrings('en').profileGuestNote)).toBeTruthy();

    rerender(
      <TorahProgressDashboard
        lang="en"
        strings={getTorahAiStrings('en')}
        isAuthenticated
        profile={profile}
        savedRefs={[]}
        bookmarkedQuestions={[]}
        chavrutaDiscussions={[]}
        sessions={[]}
        onSignIn={() => {}}
        onStartRecommended={() => {}}
        onLoadSession={() => {}}
        onDeleteBookmark={() => {}}
        onDeleteDiscussion={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.getByTestId('profile-streak-value').textContent).toBe('4');
    expect(screen.getByTestId('profile-completed-value').textContent).toBe('2');
    expect(screen.getByText('75%')).toBeTruthy();
  });

  it('filters TorahKnowledgeNav by category/search and launches study mode', () => {
    const onLaunchStudy = vi.fn();
    render(
      <TorahKnowledgeNav
        lang="en"
        strings={getTorahAiStrings('en')}
        onLaunchStudy={onLaunchStudy}
        onClose={() => {}}
      />,
    );

    fireEvent.click(screen.getByTestId('knowledge-cat-tractates'));
    fireEvent.change(screen.getByTestId('knowledge-search-input'), {
      target: { value: 'Berakhot' },
    });
    expect(screen.getByTestId('knowledge-node-tractate-berakhot-2a')).toBeTruthy();

    fireEvent.click(screen.getByTestId('knowledge-ask-btn'));
    expect(onLaunchStudy).toHaveBeenCalledTimes(1);
  });

  it('shares highlights and asks AI Rabbi about passages inside ChavrutaStudyTab', () => {
    const onAskRabbiText = vi.fn(() => true);
    const onShareToRoomChat = vi.fn(() => true);

    render(
      <ChavrutaStudyTab
        lang="en"
        roomId="room-1"
        roomTitle="Berakhot Study"
        folioLabel="Berakhot 2a"
        participantName="Iakob"
        roomChat={[
          {
            id: 'c1',
            senderName: 'Partner',
            kind: 'chat',
            text: '[STUDY_HL] מאימתי קורין את שמע',
          },
        ]}
        onAskRabbiText={onAskRabbiText}
        onShareToRoomChat={onShareToRoomChat}
      />,
    );

    expect(screen.getByText('מאימתי קורין את שמע')).toBeTruthy();

    fireEvent.change(screen.getByTestId('chavruta-highlight-input'), {
      target: { value: 'משעה שהכהנים' },
    });
    fireEvent.click(screen.getByTestId('chavruta-highlight-btn'));
    expect(onShareToRoomChat).toHaveBeenCalledWith('[STUDY_HL] משעה שהכהנים');

    fireEvent.click(screen.getByTestId('chavruta-ask-rabbi-passage'));
    expect(onAskRabbiText).toHaveBeenCalledTimes(1);
  });
});
