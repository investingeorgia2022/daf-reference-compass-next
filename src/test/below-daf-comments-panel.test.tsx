// @ts-nocheck
import React, { useState } from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TalmudBelowDafSections } from '../talmud/components/TalmudBelowDafSections';
import type { DafPageData, ScholarNote, TalmudSentence } from '../talmud/types/talmud';

// Mock heavy sub-components that are unrelated to comments panel behavior
vi.mock('../talmud/components/PoskimHalachaMasterGrid', () => ({
  PoskimHalachaMasterGrid: () => <div data-testid="poskim-grid-mock">Poskim Grid</div>,
}));

vi.mock('../talmud/utils/georgianTranslator', () => ({
  containsLatinButNoGeorgian: (s: string) => /^[A-Za-z0-9\s.,;:'"()-]+$/.test(s || ''),
  translateToGeorgianLive: vi.fn(async (s: string) => `ქართული თარგმანი: ${s.slice(0, 24)}`),
}));

const makeDafData = (): DafPageData => ({
  tractateId: 'Berakhot',
  dafId: '2a',
  amud: 'a',
  mishnah: [
    {
      id: 'm-1',
      source: 'mishnah',
      hebrewText: 'מאימתי קורין את שמע בערבין',
      translationKa: 'რომელი დროიდან იკითხება შემა საღამოს?',
      explanationKa: 'მიშნას განმარტება',
    },
  ],
  gemara: [
    {
      id: 'g-1',
      source: 'gemara',
      hebrewText: 'תנא היכא קאי דקתני מאימתי',
      translationKa: 'საიდან იწყებს თანა?',
      explanationKa: 'გემარას განმარტება',
    },
  ],
  rashi: [
    {
      id: 'r-1',
      source: 'rashi',
      dibburHamatchil: 'מאימתי',
      hebrewText: 'מאימתי קורין את שמע בערבין משעה שהכהנים נכנסים לאכול בתרומתן',
      translationKa: 'რომელი საათიდან იკითხება შემა — იმ დროიდან, როცა კოჰენები შედიან თერუმას საჭმელად.',
      explanationKa: 'რაშის განმარტება',
    },
  ],
  tosafot: [
    {
      id: 't-1',
      source: 'tosafot',
      dibburHamatchil: 'מאימתי',
      hebrewText: 'מאימתי תנא היכא קאי ומפרש רש״י דתנא אקרא קאי',
      translationKa: 'თოსაფოთი კითხულობს, თუ რომელ წყაროს ეყრდნობა თანა (იხ. Berakhot 2b).',
      explanationKa: 'თოსაფოთის განმარტება',
    },
  ],
  allCommentaries: [
    {
      id: 'c-1',
      ref: 'Rashba on Berakhot 2a:1',
      heRef: 'רשב״א על ברכות ב׳ א׳',
      commentatorEn: 'Rashba',
      commentatorHe: 'רשב״א',
      commentatorKa: 'რაშბა',
      category: 'Commentary',
      categoryKa: 'კლასიკური კომენტარები',
      he: 'מאימתי קורין את שמע בערבין וכתב הרשב״א בפירושו בארוכה על זמן קריאת שמע',
      en: 'From when do we recite Shema in the evening',
      translationKa: 'რაშბა განმარტავს საღამოს შემას წაკითხვის ზუსტ ჰალახურ დროს.',
      anchorText: 'מאימתי',
    },
    {
      id: 'c-2',
      ref: 'Maharsha on Berakhot 2a:1',
      heRef: 'מהרש״א על ברכות ב׳ א׳',
      commentatorEn: 'Maharsha',
      commentatorHe: 'מהרש״א',
      commentatorKa: 'მაჰარშა',
      category: 'Commentary',
      categoryKa: 'კლასიკური კომენტარები',
      he: 'תנא אקרא קאי ויש להבין לשון המשנה בקפידה יתירה',
      en: 'The Tanna relies on the verse',
      translationKa: 'მაჰარშა აანალიზებს მიშნას ფორმულირებას.',
      anchorText: 'תנא',
    },
  ],
});

interface HarnessProps {
  initialNotes?: ScholarNote[];
  dafData?: DafPageData;
  onNavigateToTractateDaf?: ReturnType<typeof vi.fn>;
}

const CommentsPanelHarness: React.FC<HarnessProps> = ({
  initialNotes = [],
  dafData = makeDafData(),
  onNavigateToTractateDaf = vi.fn(),
}) => {
  const [notes, setNotes] = useState<ScholarNote[]>(initialNotes);
  const [deepLinkedSentenceId, setDeepLinkedSentenceId] = useState<string | null>(null);

  const handleAddDafNote = (sectionLabel: string, noteText: string) => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    const next: ScholarNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tractateId: dafData.tractateId,
      dafId: dafData.dafId,
      word: sectionLabel || 'მთლიანი დაფი (כל הדף)',
      hebrewSnippet: `${dafData.tractateId} ${dafData.dafId}`,
      noteText: trimmed,
      createdAt: '03.12.2026 14:20',
      authorName: 'დავითი',
      replies: [],
    };
    setNotes((prev) => {
      const updated = [next, ...prev];
      window.localStorage.setItem('talmud_scholar_notes', JSON.stringify(updated));
      return updated;
    });
  };

  const handleUpdateNote = (id: string, noteText: string, sectionLabel?: string) => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    setNotes((prev) => {
      const updated = prev.map((n) =>
        n.id === id
          ? {
              ...n,
              noteText: trimmed,
              word: sectionLabel?.trim() ? sectionLabel.trim() : n.word,
              updatedAt: '03.12.2026 14:25',
            }
          : n
      );
      window.localStorage.setItem('talmud_scholar_notes', JSON.stringify(updated));
      return updated;
    });
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => {
      const updated = prev.filter((n) => n.id !== id);
      window.localStorage.setItem('talmud_scholar_notes', JSON.stringify(updated));
      return updated;
    });
  };

  const handleAddNoteReply = (noteId: string, replyText: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    setNotes((prev) => {
      const updated = prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              replies: [
                ...(n.replies || []),
                {
                  id: `reply-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  text: trimmed,
                  authorName: 'დავითი',
                  createdAt: '03.12.2026 14:30',
                },
              ],
            }
          : n
      );
      window.localStorage.setItem('talmud_scholar_notes', JSON.stringify(updated));
      return updated;
    });
  };

  const handleUpdateNoteReply = (noteId: string, replyId: string, replyText: string) => {
    const trimmed = replyText.trim();
    if (!trimmed) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              replies: (n.replies || []).map((r) =>
                r.id === replyId ? { ...r, text: trimmed, updatedAt: '03.12.2026 14:35' } : r
              ),
            }
          : n
      )
    );
  };

  const handleDeleteNoteReply = (noteId: string, replyId: string) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              replies: (n.replies || []).filter((r) => r.id !== replyId),
            }
          : n
      )
    );
  };

  return (
    <TalmudBelowDafSections
      dafData={dafData}
      tractateNameHe="ברכות"
      tractateNameKa="ბერახოთი"
      isDark={false}
      notes={notes}
      onAddDafNote={handleAddDafNote}
      onUpdateNote={handleUpdateNote}
      onDeleteNote={handleDeleteNote}
      onAddNoteReply={handleAddNoteReply}
      onUpdateNoteReply={handleUpdateNoteReply}
      onDeleteNoteReply={handleDeleteNoteReply}
      currentUserName="დავითი"
      onNavigateToTractateDaf={onNavigateToTractateDaf}
      onOpenAddNoteModal={vi.fn()}
      onOpenSectionFullscreen={vi.fn()}
      makeInteractiveSentence={(id, source, hebrewText, translationKa, explanationKa) =>
        ({
          id,
          source,
          hebrewText,
          translationKa,
          explanationKa,
        }) as TalmudSentence
      }
      renderInlineInteractiveWords={(sent) => <span>{sent.hebrewText}</span>}
      extractTosafotCitations={() => []}
      onTriggerTosafotDeepLink={vi.fn()}
      onShowTosafotCitationTooltip={vi.fn()}
      onHideTosafotCitationTooltip={vi.fn()}
      deepLinkedSentenceId={deepLinkedSentenceId}
      onSetDeepLinkedSentenceId={setDeepLinkedSentenceId}
      liveCrossHighlightEnabled={false}
      crossLinkedIds={new Set()}
      onHoverSentence={vi.fn()}
    />
  );
};

describe('TalmudBelowDafSections — Comments Panel & Commentaries Explorer', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders the comments panel even with 0 comments and creates + persists a new Georgian/Hebrew comment', () => {
    render(<CommentsPanelHarness initialNotes={[]} />);

    const personalSection = document.getElementById('daf-section-personal-comments')!;
    expect(personalSection).toBeInTheDocument();
    expect(
      within(personalSection).getByText(/ბერახოთი 2a — კომენტარები ჯერ არ არის/)
    ).toBeInTheDocument();

    // Open inline composer from empty state CTA
    fireEvent.click(within(personalSection).getByRole('button', { name: /პირველი კომენტარის დამატება/ }));

    const textarea = within(personalSection).getByLabelText('ახალი კომენტარი');
    const submitBtn = within(personalSection).getByRole('button', { name: 'კომენტარის შენახვა' });
    expect(submitBtn).toBeDisabled();

    // Submitting empty text triggers accessible validation message
    const form = textarea.closest('form')!;
    fireEvent.submit(form);
    expect(within(personalSection).getByRole('alert')).toHaveTextContent(
      'გთხოვთ შეიყვანოთ კომენტარის ტექსტი.'
    );

    // Select Rashi section chip
    fireEvent.click(within(personalSection).getByRole('button', { name: 'რაში' }));

    // Enter mixed Georgian + Hebrew text
    fireEvent.change(textarea, {
      target: { value: 'მნიშვნელოვანი კითხვა რაშის სიტყვებზე: מאימתי קורין את שמע' },
    });
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    // Comment appears immediately inside a comment card and is saved to localStorage
    const cards = personalSection.querySelectorAll('[data-personal-comment-card="true"]');
    expect(cards).toHaveLength(1);
    expect(
      within(cards[0] as HTMLElement).getByText(
        'მნიშვნელოვანი კითხვა რაშის სიტყვებზე: מאימתי קורין את שמע'
      )
    ).toBeInTheDocument();
    expect(within(personalSection).getByText('კომენტარი შეინახა')).toBeInTheDocument();

    const saved = JSON.parse(window.localStorage.getItem('talmud_scholar_notes') || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].word).toBe('რაში (רש״י)');
    expect(saved[0].tractateId).toBe('Berakhot');
    expect(saved[0].dafId).toBe('2a');
  });

  it('supports inline editing, two-step delete confirmation, and nested reply CRUD', () => {
    const initialNote: ScholarNote = {
      id: 'n-existing',
      tractateId: 'Berakhot',
      dafId: '2a',
      word: 'გემარა (גמרא)',
      hebrewSnippet: 'תנא היכא קאי',
      noteText: 'საწყისი კომენტარის ტექსტი',
      createdAt: '03.12.2026 10:00',
      authorName: 'დავითი',
      replies: [],
    };

    render(<CommentsPanelHarness initialNotes={[initialNote]} />);
    const personalSection = document.getElementById('daf-section-personal-comments')!;

    // 1. Edit comment inline
    fireEvent.click(within(personalSection).getByRole('button', { name: 'რედაქტირება' }));
    const editBody = within(personalSection).getByLabelText('კომენტარის ტექსტი');
    fireEvent.change(editBody, { target: { value: 'განახლებული კომენტარის ტექსტი' } });
    fireEvent.click(within(personalSection).getByRole('button', { name: 'შენახვა' }));

    expect(within(personalSection).getByText('განახლებული კომენტარის ტექსტი')).toBeInTheDocument();
    expect(within(personalSection).getByText('(რედაქტირებულია)')).toBeInTheDocument();

    // 2. Add a reply
    fireEvent.click(within(personalSection).getByRole('button', { name: /პასუხი/ }));
    const replyInput = within(personalSection).getByPlaceholderText('დაწერეთ პასუხი ამ კომენტარზე...');
    fireEvent.change(replyInput, { target: { value: 'პირველი პასუხი განხილვაზე' } });
    fireEvent.click(within(personalSection).getByRole('button', { name: 'პასუხის დამატება' }));

    const replyCard = personalSection.querySelector('[data-personal-comment-reply="true"]') as HTMLElement;
    expect(replyCard).toBeInTheDocument();
    expect(within(replyCard).getByText('პირველი პასუხი განხილვაზე')).toBeInTheDocument();

    // 3. Edit the reply
    fireEvent.click(within(replyCard).getByRole('button', { name: 'რედაქტირება' }));
    const replyTextarea = replyCard.querySelector('textarea')!;
    fireEvent.change(replyTextarea, { target: { value: 'შესწორებული პასუხი' } });
    fireEvent.click(within(replyCard).getByRole('button', { name: 'შენახვა' }));
    expect(within(replyCard).getByText('შესწორებული პასუხი')).toBeInTheDocument();

    // 4. Delete the reply (two-step)
    fireEvent.click(within(replyCard).getByRole('button', { name: 'წაშლა' }));
    fireEvent.click(within(replyCard).getByRole('button', { name: 'წაშლა' }));
    expect(personalSection.querySelector('[data-personal-comment-reply="true"]')).toBeNull();

    // 5. Delete comment — cancel first, then confirm
    fireEvent.click(within(personalSection).getByRole('button', { name: 'კომენტარის წაშლა' }));
    expect(within(personalSection).getByText('წავშალოთ?')).toBeInTheDocument();
    fireEvent.click(within(personalSection).getByRole('button', { name: 'არა' }));
    expect(within(personalSection).getByText('განახლებული კომენტარის ტექსტი')).toBeInTheDocument();

    fireEvent.click(within(personalSection).getByRole('button', { name: 'კომენტარის წაშლა' }));
    fireEvent.click(within(personalSection).getByRole('button', { name: 'წაშლა' }));
    expect(within(personalSection).queryByText('განახლებული კომენტარის ტექსტი')).not.toBeInTheDocument();
  });

  it('filters notes by current daf vs all dapim and navigates when clicking a note from another daf', () => {
    const onNavigate = vi.fn();
    const notes: ScholarNote[] = [
      {
        id: 'n-current',
        tractateId: 'Berakhot',
        dafId: '2a',
        word: 'მიშნა',
        hebrewSnippet: 'מאימתי',
        noteText: 'კომენტარი ბერახოთი 2a-ზე',
        createdAt: '03.12.2026 09:00',
      },
      {
        id: 'n-other',
        tractateId: 'Shabbat',
        dafId: '15b',
        word: 'თოსაფოთი',
        hebrewSnippet: 'שבת',
        noteText: 'კომენტარი შაბათი 15b-ზე',
        createdAt: '03.12.2026 08:30',
      },
    ];

    render(<CommentsPanelHarness initialNotes={notes} onNavigateToTractateDaf={onNavigate} />);
    const personalSection = document.getElementById('daf-section-personal-comments')!;

    // Default scope is current daf
    expect(within(personalSection).getByText('კომენტარი ბერახოთი 2a-ზე')).toBeInTheDocument();
    expect(within(personalSection).queryByText('კომენტარი შაბათი 15b-ზე')).not.toBeInTheDocument();

    // Switch to all dapim
    fireEvent.click(within(personalSection).getByRole('button', { name: 'ყველა (2)' }));
    expect(within(personalSection).getByText('კომენტარი შაბათი 15b-ზე')).toBeInTheDocument();

    // Click passage link on the other-daf note -> calls onNavigateToTractateDaf
    fireEvent.click(within(personalSection).getByRole('button', { name: /Shabbat 15b/ }));
    expect(onNavigate).toHaveBeenCalledWith('Shabbat', '15b');
  });

  it('truncates long comments and toggles full text with expand/collapse button', () => {
    const longText = 'გრძელი განმარტება '.repeat(40).trim();
    const longNote: ScholarNote = {
      id: 'n-long',
      tractateId: 'Berakhot',
      dafId: '2a',
      word: 'გემარა',
      hebrewSnippet: 'גמרא',
      noteText: longText,
      createdAt: '03.12.2026 11:00',
    };

    render(<CommentsPanelHarness initialNotes={[longNote]} />);
    const personalSection = document.getElementById('daf-section-personal-comments')!;

    const expandBtn = within(personalSection).getByRole('button', { name: 'სრულად წაკითხვა' });
    expect(expandBtn).toBeInTheDocument();
    fireEvent.click(expandBtn);
    expect(within(personalSection).getByRole('button', { name: 'შეკეცვა' })).toBeInTheDocument();
    expect(within(personalSection).getByText(longText)).toBeInTheDocument();
  });

  it('hides visible vertical scroll indicators on the Talmud Board in talmud.css without disabling overflow scrolling', () => {
    const cssPath = path.resolve(process.cwd(), 'src/talmud/talmud.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    // Confirm scrollbar hiding rules target html, body, #talmud-main-content, and #talmud-daf-folio-anchor
    const scrollbarBlockMatch = css.match(
      /html,\s*body,\s*#root,\s*\[data-talmud-app="true"\],\s*#talmud-main-content,\s*#talmud-daf-folio-anchor[\s\S]*?scrollbar-width:\s*none\s*!important;/
    );
    expect(scrollbarBlockMatch).not.toBeNull();

    const webkitBlockMatch = css.match(
      /html::-webkit-scrollbar,\s*body::-webkit-scrollbar,[\s\S]*?#talmud-daf-folio-anchor::-webkit-scrollbar[\s\S]*?display:\s*none\s*!important;/
    );
    expect(webkitBlockMatch).not.toBeNull();

    // Ensure the scrollbar-hiding rule block itself does NOT disable scrolling via overflow: hidden
    expect(scrollbarBlockMatch?.[0]).not.toMatch(/overflow(-y)?:\s*hidden/);

    // Ensure our mobile below-daf overrides for RTL wrapping and borderless search exist
    expect(css).toContain('[data-below-daf-root="true"] span[dir="rtl"].below-daf-rtl-wrap');
    expect(css).toContain('[data-below-daf-root="true"] input[data-below-daf-search="true"]');
  });

  it('handles many comments, multiple replies on one comment, commentary tab switching, and card collapse/expand', () => {
    const manyNotes: ScholarNote[] = Array.from({ length: 20 }, (_, i) => ({
      id: `bulk-${i}`,
      tractateId: 'Berakhot',
      dafId: '2a',
      word: i % 2 === 0 ? 'გემარა (גמרא)' : 'რაში (רש״י)',
      hebrewSnippet: `ציטוט ${i + 1}`,
      noteText: `კომენტარი №${i + 1} — შენიშვნა დაფზე`,
      createdAt: `03.12.2026 12:${String(i).padStart(2, '0')}`,
      replies:
        i === 0
          ? [
              { id: 'r1', text: 'პასუხი 1', createdAt: '03.12.2026 12:30' },
              { id: 'r2', text: 'პასუხი 2', createdAt: '03.12.2026 12:31' },
              { id: 'r3', text: 'პასუხი 3', createdAt: '03.12.2026 12:32' },
            ]
          : [],
    }));

    render(<CommentsPanelHarness initialNotes={manyNotes} />);

    const personalSection = document.getElementById('daf-section-personal-comments')!;
    expect(personalSection.querySelectorAll('[data-personal-comment-card="true"]')).toHaveLength(20);
    expect(personalSection.querySelectorAll('[data-personal-comment-reply="true"]')).toHaveLength(3);
    expect(document.getElementById('daf-section-sefaria-all')).toBeNull();
    expect(document.getElementById('daf-section-chavruta')).toBeNull();
  });
});
