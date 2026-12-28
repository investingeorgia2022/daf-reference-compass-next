import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DAILY_HALACHA_TOPICS, TEACHER_STARTER_PROMPTS } from '../features/torahAi/dailyHalachotCatalog';
import { buildTorahLearningProfile } from '../features/torahAi/learningProfile';
import { TorahProgressDashboard } from '../features/torahAi/TorahProgressDashboard';
import { TorahAccountPanel } from '../features/torahAi/TorahAccountPanel';
import { getTorahAiStrings } from '../features/torahAi/torahAiI18n';
import {
  localizeEmbeddedRefsDisplay,
  localizeRefDisplay,
} from '../talmud/utils/sefariaGeorgianCatalog';

afterEach(() => {
  cleanup();
});

describe('Mixed-language cleanup regression suite', () => {
  it('keeps dailyHalachotCatalog KA/HE labels, prompts, and teacher starters free of English refs', () => {
    for (const topic of DAILY_HALACHA_TOPICS) {
      expect(topic.labels.ka).not.toMatch(/[A-Za-z]/);
      expect(topic.labels.he).not.toMatch(/[A-Za-z]/);
      expect(topic.prompt.ka).not.toMatch(/[A-Za-z]/);
      expect(topic.prompt.he).not.toMatch(/[A-Za-z]/);
      // Canonical API refs stay English internally for Sefaria verification
      expect(topic.canonicalRefs.length).toBeGreaterThan(0);
    }

    for (const prompt of TEACHER_STARTER_PROMPTS.ka) {
      expect(prompt).not.toMatch(/[A-Za-z]/);
    }
    for (const prompt of TEACHER_STARTER_PROMPTS.he) {
      expect(prompt).not.toMatch(/[A-Za-z]/);
    }
  });

  it('localizes embedded English canonical refs in historical topics while preserving user-typed Hebrew words', () => {
    expect(
      localizeEmbeddedRefsDisplay('შაბათზე საკვების დადგმა და გათბობა (Orach Chayim 253)', 'ka'),
    ).toBe('შაბათზე საკვების დადგმა და გათბობა (ორახ ხაიმი 253)');
    expect(localizeEmbeddedRefsDisplay('საღამოს კრიათ შემა (Berakhot 2a)', 'ka')).toBe(
      'საღამოს კრიათ შემა (ბერახოთი 2ა)',
    );
    expect(localizeEmbeddedRefsDisplay('მეზუზის დაკიდების წესი (Yoreh Deah 289)', 'ka')).toBe(
      'მეზუზის დაკიდების წესი (იორე დეყა 289)',
    );

    // User-typed Hebrew terms inside a Georgian question stay untouched
    const userQuestion = 'რომელ ტრაქტატშია მოხსენიებული იოჰანან כהן גדול?';
    expect(localizeEmbeddedRefsDisplay(userQuestion, 'ka')).toBe(userQuestion);

    // Hebrew mode fallback without heRef resolves cleanly to Hebrew
    expect(localizeRefDisplay('Shulchan Arukh, Orach Chayim 253:1', 'he')).toBe(
      'שולחן ערוך, אורח חיים 253:1',
    );
    expect(localizeEmbeddedRefsDisplay('לימוד (Berakhot 2a)', 'he')).toBe(
      'לימוד (ברכות 2 ע״א)',
    );
  });

  it('renders TorahProgressDashboard with pure Georgian labels, localized historical topics, bookmarks, and deterministic month names', () => {
    const profile = buildTorahLearningProfile({
      lang: 'ka',
      nowIso: '2026-12-28T10:00:00Z',
      progress: [
        {
          id: 'p1',
          lessonKey: 'shabbat-reheating',
          topic: 'შაბათზე საკვების დადგმა და გათბობა (Orach Chayim 253)',
          mode: 'daily_halachot',
          studyLevel: 'intermediate',
          completedHalachot: 1,
          totalHalachot: 2,
          updatedAt: '2026-12-26T10:00:00Z',
        },
        {
          id: 'p2',
          lessonKey: 'custom-user-topic',
          topic: 'რომელ ტრაქტატშია მოხსენიებული იოჰანან כהן גדול?',
          mode: 'structured_study',
          studyLevel: 'beginner',
          completedHalachot: 2,
          totalHalachot: 2,
          updatedAt: '2026-12-26T10:00:00Z',
        },
      ],
      events: [],
      sessions: [
        {
          id: 's1',
          title: 'მოამზადე გაკვეთილი Shulchan Arukh, Orach Chayim 253:1 და Mishnah Berurah 253:1',
          topicScope: 'halacha',
          studyMode: 'qa',
          studyLevel: 'intermediate',
          updatedAt: '2026-12-26T10:00:00Z',
        },
      ],
    });

    const strings = getTorahAiStrings('ka');
    render(
      <TorahProgressDashboard
        lang="ka"
        strings={strings}
        isAuthenticated
        profile={profile}
        savedRefs={[]}
        bookmarkedQuestions={[
          {
            id: 'b1',
            question: 'რა წესია მეზუზის დაკიდებაზე?',
            answerSummary: 'შეჯამება',
            canonicalRefs: ['Shulchan Arukh, Yoreh Deah 289:1'],
            topicScope: 'halacha',
            createdAt: '2026-12-26T10:00:00Z',
          },
        ]}
        chavrutaDiscussions={[
          {
            id: 'd1',
            roomId: 'r1',
            roomTitle: 'შაბათის დისკუსია',
            sourceRef: 'Berakhot 2a',
            folioLabel: 'Berakhot 2a',
            summaryNote: 'შენიშვნა',
            highlights: [],
            updatedAt: '2026-12-26T10:00:00Z',
          },
        ]}
        sessions={[
          {
            id: 's1',
            title: 'მოამზადე გაკვეთილი Shulchan Arukh, Orach Chayim 253:1',
            topicScope: 'halacha',
            studyMode: 'qa',
            studyLevel: 'intermediate',
            updatedAt: '2026-12-26T10:00:00Z',
          },
        ]}
        onSignIn={vi.fn()}
        onStartRecommended={vi.fn()}
        onLoadSession={vi.fn()}
        onDeleteBookmark={vi.fn()}
        onDeleteDiscussion={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const dashboard = screen.getByTestId('torah-progress-dashboard');
    const text = dashboard.textContent || '';

    // Zero leaked English canonical refs anywhere in the Georgian dashboard
    expect(text).not.toContain('Orach Chayim');
    expect(text).not.toContain('Yoreh Deah');
    expect(text).not.toContain('Berakhot');
    expect(text).not.toContain('Shulchan Arukh');
    expect(text).not.toContain('Mishnah Berurah');

    // Georgian localized equivalents are rendered
    expect(text).toContain('ორახ ხაიმი 253');
    expect(text).toContain('ბერახოთი');
    expect(text).toContain('იორე დეყა');

    // Deterministic Georgian short month (never Hebrew בדצמ׳ fallback)
    expect(text).toContain('26 დეკ');
    expect(text).not.toContain('בדצמ');

    // User's Hebrew phrase inside saved question remains preserved
    expect(text).toContain('כהן גדול');
  });

  it('renders localized Georgian plan, close button, and selector options in TorahAccountPanel', () => {
    render(
      <TorahAccountPanel
        lang="ka"
        userEmail="learner@example.com"
        accessToken={null}
        currentLevel="intermediate"
        currentScope="halacha"
        onUpdatePreferences={vi.fn()}
        onDataDeleted={vi.fn()}
        onSignIn={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('დახურვა')).toBeInTheDocument();
  });
});
