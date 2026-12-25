import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Highlighter,
  MessageSquare,
  Save,
  Scale,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { hasBrowserSupabaseConfig } from '@/features/torahAi/supabaseAuthSafe';
import {
  askTorahStream,
  deleteChavrutaDiscussion,
  fetchChavrutaDiscussions,
  fetchTorahSources,
  saveChavrutaDiscussion,
} from '@/features/torahAi/torahAiClient';
import { getTorahAiStrings } from '@/features/torahAi/torahAiI18n';
import type {
  RetrievedTorahSource,
  TorahAiLang,
  TorahChavrutaHighlight,
  TorahChavrutaSavedDiscussionRecord,
} from '@/features/torahAi/torahAiTypes';

export interface ChavrutaStudyTabProps {
  lang: TorahAiLang;
  roomId: string;
  roomTitle: string;
  inviteCode?: string | undefined;
  folioLabel?: string | undefined;
  topicContext?: string | undefined;
  participantName: string;
  roomChat: Array<{ id: string; senderName: string; kind: string; text: string; createdAt?: string | undefined }>;
  onAskRabbiText: (question: string) => boolean;
  onShareToRoomChat: (message: string) => boolean;
}

const HIGHLIGHT_PREFIX = '[STUDY_HL] ';
const NOTE_PREFIX = '[STUDY_NOTE] ';

export const ChavrutaStudyTab: React.FC<ChavrutaStudyTabProps> = ({
  lang,
  roomId,
  roomTitle,
  inviteCode,
  folioLabel,
  topicContext,
  participantName,
  roomChat,
  onAskRabbiText,
  onShareToRoomChat,
}) => {
  const s = useMemo(() => getTorahAiStrings(lang), [lang]);
  const [lookupQuery, setLookupQuery] = useState(folioLabel || '');
  const [activeSource, setActiveSource] = useState<RetrievedTorahSource | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [highlightDraft, setHighlightDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [localHighlights, setLocalHighlights] = useState<TorahChavrutaHighlight[]>([]);

  const [compareLoading, setCompareLoading] = useState(false);
  const [compareText, setCompareText] = useState<string | null>(null);

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [savedDiscussions, setSavedDiscussions] = useState<TorahChavrutaSavedDiscussionRecord[]>(
    [],
  );
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const flash = useCallback((msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  useEffect(() => {
    if (!hasBrowserSupabaseConfig()) return;
    let active = true;
    const init = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        const token = data?.session?.access_token ?? null;
        setAccessToken(token);
        if (token) {
          const res = await fetchChavrutaDiscussions(token);
          if (!active) return;
          setSavedDiscussions(res.discussions);
          setMigrationRequired(res.migrationRequired);
        }
      } catch {
        // Optional auth in guest/test environments
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  // Merge local highlights with live highlights shared across the room via existing WS chat
  const roomHighlights = useMemo<TorahChavrutaHighlight[]>(() => {
    const shared: TorahChavrutaHighlight[] = [];
    for (const msg of roomChat) {
      if (msg.text.startsWith(HIGHLIGHT_PREFIX)) {
        const quote = msg.text.slice(HIGHLIGHT_PREFIX.length).trim();
        if (quote) {
          shared.push({
            id: msg.id,
            quote,
            authorName: msg.senderName,
            sourceRef: activeSource?.canonicalRef || folioLabel,
            createdAt: msg.createdAt || new Date().toISOString(),
          });
        }
      }
    }
    const seen = new Set(shared.map((h) => h.quote));
    return [...shared, ...localHighlights.filter((h) => !seen.has(h.quote))];
  }, [roomChat, localHighlights, activeSource, folioLabel]);

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = lookupQuery.trim();
    if (!q || lookupLoading) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      const res = await fetchTorahSources({ query: q, scope: 'all', limit: 3 });
      if (res.sources.length === 0) {
        setLookupError(s.knowledgeNoResults);
        setActiveSource(null);
      } else {
        setActiveSource(res.sources[0]!);
      }
    } catch {
      setLookupError(s.knowledgeLoadError);
    } finally {
      setLookupLoading(false);
    }
  };

  const handleAddHighlight = () => {
    const clean = highlightDraft.trim();
    if (!clean) return;
    const item: TorahChavrutaHighlight = {
      id: `hl-${Date.now()}`,
      quote: clean.slice(0, 400),
      authorName: participantName,
      sourceRef: activeSource?.canonicalRef || folioLabel,
      createdAt: new Date().toISOString(),
    };
    setLocalHighlights((prev) => [item, ...prev].slice(0, 30));
    onShareToRoomChat(`${HIGHLIGHT_PREFIX}${item.quote}`);
    setHighlightDraft('');
  };

  const handleShareNote = () => {
    const clean = noteDraft.trim();
    if (!clean) return;
    onShareToRoomChat(`${NOTE_PREFIX}${clean}`);
    setNoteDraft('');
  };

  const handleAskRabbi = (focus?: string) => {
    const ref = activeSource?.canonicalRef || folioLabel || roomTitle;
    const prompt = focus
      ? `${ref} — "${focus}". ${topicContext ? topicContext.slice(0, 120) : ''}`
      : `${ref}: ${activeSource?.heText?.slice(0, 260) || topicContext?.slice(0, 200) || roomTitle}`;
    onAskRabbiText(prompt.trim());
  };

  const handleCompareOpinions = async () => {
    const ref = activeSource?.canonicalRef || folioLabel || lookupQuery.trim() || roomTitle;
    if (!ref || compareLoading) return;
    setCompareLoading(true);
    setCompareText('');
    try {
      await askTorahStream({
        question: ref,
        lang,
        scope: 'halacha',
        provider: 'auto',
        history: [],
        mode: 'compare_opinions',
        accessToken,
        onEvent: (ev) => {
          if (ev.type === 'delta') {
            setCompareText((prev) => `${prev ?? ''}${ev.text}`);
          } else if (ev.type === 'sources') {
            setCompareText(ev.payload.answer);
          } else if (ev.type === 'error') {
            setCompareText(ev.message);
          }
        },
      });
    } catch {
      setCompareText(s.knowledgeLoadError);
    } finally {
      setCompareLoading(false);
    }
  };

  const handleSaveDiscussion = async () => {
    if (!accessToken) {
      flash(s.chavrutaSignInNote);
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const saved = await saveChavrutaDiscussion(accessToken, {
        roomId,
        roomTitle,
        inviteCode: inviteCode ?? null,
        folioLabel: folioLabel ?? null,
        sourceRef: activeSource?.canonicalRef || folioLabel || null,
        sourceText: activeSource?.heText?.slice(0, 2500) || null,
        highlights: roomHighlights,
        messages: roomChat.slice(-40).map((m) => ({
          senderName: m.senderName,
          kind: m.kind,
          text: m.text,
          ...(m.createdAt ? { createdAt: m.createdAt } : {}),
        })),
        summaryNote: compareText ? compareText.slice(0, 800) : null,
      });
      setSavedDiscussions((prev) => [saved, ...prev]);
      flash(s.chavrutaDiscussionSaved);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      flash(code === 'migration_required' ? s.chavrutaMigrationNote : s.knowledgeLoadError);
    } finally {
      setSaving(false);
    }
  };

  const handleResumeDiscussion = (disc: TorahChavrutaSavedDiscussionRecord) => {
    setLocalHighlights(disc.highlights || []);
    if (disc.sourceRef) {
      setLookupQuery(disc.sourceRef);
      setActiveSource({
        sourceId: 'RESUMED',
        corpus: 'sefaria',
        canonicalRef: disc.sourceRef,
        book: disc.sourceRef,
        tradition: 'general',
        rulingKind: 'commentary',
        heText: disc.sourceText || undefined,
        sourceUrl: `https://www.sefaria.org/${encodeURIComponent(disc.sourceRef.replace(/\s+/g, '_'))}`,
        retrievalOrigin: 'sefaria',
        score: 1,
      });
    }
    if (disc.summaryNote) {
      setCompareText(disc.summaryNote);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    if (!accessToken) return;
    try {
      await deleteChavrutaDiscussion(accessToken, id);
      setSavedDiscussions((prev) => prev.filter((d) => d.id !== id));
    } catch {
      flash(s.knowledgeLoadError);
    }
  };

  return (
    <div
      data-testid="chavruta-study-tab"
      className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-3 text-[11px] text-[#F6EFE0]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 flex-1 font-semibold leading-snug text-[#E4CFA3]">
          {s.chavrutaStudyTitle}
        </span>
        <button
          type="button"
          data-testid="chavruta-save-discussion-btn"
          disabled={saving}
          onClick={() => void handleSaveDiscussion()}
          className="inline-flex min-h-[26px] shrink-0 items-center justify-center gap-1 rounded-md border border-[#C69E4B]/45 bg-[#C69E4B]/18 px-2 py-1 text-[10px] font-semibold leading-none whitespace-nowrap text-[#FFF6DC] hover:bg-[#C69E4B]/30 disabled:opacity-50 cursor-pointer"
        >
          <Save className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{s.chavrutaSaveDiscussion}</span>
        </button>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-lg border border-[#C69E4B]/40 bg-[#C69E4B]/15 px-2.5 py-1.5 text-[10.5px] text-[#FFF6DC]"
        >
          {statusMsg}
        </div>
      )}

      {/* Source lookup */}
      <form onSubmit={(e) => void handleLookup(e)} className="flex items-center gap-1">
        <input
          type="text"
          value={lookupQuery}
          onChange={(e) => setLookupQuery(e.target.value)}
          placeholder={s.chavrutaLookupPlaceholder}
          data-testid="chavruta-study-lookup-input"
          className="h-8 min-w-0 flex-1 rounded-lg border border-[#C69E4B]/30 bg-[#0B0D12] px-2 text-[11px] text-[#F6EFE0] focus:border-[#E4CFA3] focus:outline-none"
        />
        <button
          type="submit"
          disabled={lookupLoading}
          data-testid="chavruta-study-lookup-btn"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#C69E4B]/28 px-2.5 text-[10.5px] font-semibold text-[#FFF6DC] cursor-pointer"
        >
          <Search className="h-3 w-3" aria-hidden="true" />
          <span>{s.chavrutaLookupBtn}</span>
        </button>
      </form>

      {lookupError && <p className="text-[10.5px] text-rose-300">{lookupError}</p>}

      {/* Active Hebrew passage */}
      {(activeSource || folioLabel) && (
        <div className="rounded-xl border border-[#C69E4B]/28 bg-[#0B0D12] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <span className="font-semibold text-[#E4CFA3]">
              {activeSource?.canonicalRef || folioLabel}
            </span>
          </div>
          {activeSource?.heText && (
            <p
              dir="rtl"
              className="max-h-36 overflow-y-auto font-serif text-[13px] leading-relaxed text-[#F6EFE0]"
            >
              {activeSource.heText}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 pt-1">
            <button
              type="button"
              data-testid="chavruta-ask-rabbi-passage"
              onClick={() => handleAskRabbi()}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#C69E4B]/45 bg-[#C69E4B]/18 px-2 text-[10px] font-semibold text-[#FFF6DC] cursor-pointer"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>{s.chavrutaAskAboutPassage}</span>
            </button>
            <button
              type="button"
              data-testid="chavruta-compare-opinions-btn"
              disabled={compareLoading}
              onClick={() => void handleCompareOpinions()}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#C69E4B]/30 bg-[#171A22] px-2 text-[10px] font-semibold text-[#E4CFA3] cursor-pointer"
            >
              <Scale className="h-3 w-3" aria-hidden="true" />
              <span>{s.chavrutaCompareOpinions}</span>
            </button>
          </div>
        </div>
      )}

      {compareText && (
        <div
          data-testid="chavruta-compare-output"
          className="rounded-xl border border-[#C69E4B]/30 bg-[#161922] p-2.5 text-[10.5px] leading-relaxed whitespace-pre-wrap text-[#F6EFE0]/90"
        >
          {compareText}
        </div>
      )}

      {/* Highlight a word or sentence & sync with room */}
      <div className="space-y-1.5">
        <label className="flex items-center gap-1 text-[10.5px] font-semibold text-[#E4CFA3]">
          <Highlighter className="h-3 w-3 text-[#C69E4B]" aria-hidden="true" />
          <span>{s.chavrutaHighlightsTitle}</span>
        </label>
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={highlightDraft}
            onChange={(e) => setHighlightDraft(e.target.value)}
            placeholder={s.chavrutaHighlightPlaceholder}
            data-testid="chavruta-highlight-input"
            className="h-7 min-w-0 flex-1 rounded-lg border border-[#C69E4B]/25 bg-[#0B0D12] px-2 text-[10.5px] text-[#F6EFE0] focus:border-[#E4CFA3] focus:outline-none"
          />
          <button
            type="button"
            data-testid="chavruta-highlight-btn"
            onClick={handleAddHighlight}
            className="h-7 shrink-0 rounded-lg border border-[#C69E4B]/40 bg-[#C69E4B]/18 px-2 text-[10px] font-semibold text-[#FFF6DC] cursor-pointer"
          >
            {s.chavrutaHighlightBtn}
          </button>
        </div>
        {roomHighlights.length === 0 ? (
          <p className="text-[10px] text-[#B7B0A1]/70">{s.chavrutaNoHighlights}</p>
        ) : (
          <ul className="space-y-1">
            {roomHighlights.map((hl) => (
              <li
                key={hl.id}
                className="flex items-start justify-between gap-1.5 rounded-lg border border-[#C69E4B]/25 bg-[#C69E4B]/10 px-2 py-1.5"
              >
                <div className="min-w-0">
                  <p dir="auto" className="text-[10.5px] font-medium text-[#FFF6DC]">
                    {hl.quote}
                  </p>
                  <p className="text-[9.5px] text-[#B7B0A1]">
                    {[hl.authorName, hl.sourceRef].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAskRabbi(hl.quote)}
                  title={s.chavrutaAskAboutPassage}
                  className="shrink-0 text-[#E4CFA3] hover:text-white cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Share question / interpretation */}
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder={s.chavrutaShareNotePlaceholder}
            className="h-7 min-w-0 flex-1 rounded-lg border border-[#C69E4B]/25 bg-[#0B0D12] px-2 text-[10.5px] text-[#F6EFE0] focus:border-[#E4CFA3] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleShareNote}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[#C69E4B]/30 bg-[#1B1E26] px-2 text-[10px] font-semibold text-[#E4CFA3] cursor-pointer"
          >
            <MessageSquare className="h-3 w-3" aria-hidden="true" />
            <span>{s.chavrutaShareNoteBtn}</span>
          </button>
        </div>
      </div>

      {/* Resume previous saved discussions */}
      <div className="border-t border-[#C69E4B]/20 pt-2.5 space-y-1.5">
        <p className="flex items-center gap-1 text-[10.5px] font-semibold text-[#E4CFA3]">
          <BookmarkPlus className="h-3 w-3 text-[#C69E4B]" aria-hidden="true" />
          <span>{s.chavrutaResumeTitle}</span>
        </p>
        {!accessToken ? (
          <p className="text-[10px] text-[#B7B0A1]/80">{s.chavrutaSignInNote}</p>
        ) : migrationRequired ? (
          <p className="text-[10px] text-[#E4CFA3]/80">{s.chavrutaMigrationNote}</p>
        ) : savedDiscussions.length === 0 ? (
          <p className="text-[10px] text-[#B7B0A1]/70">{s.chavrutaNoSavedDiscussions}</p>
        ) : (
          <ul className="space-y-1">
            {savedDiscussions.map((disc) => (
              <li
                key={disc.id}
                className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-[#151820] px-2 py-1.5"
              >
                <button
                  type="button"
                  onClick={() => handleResumeDiscussion(disc)}
                  className="min-w-0 flex-1 text-start cursor-pointer"
                >
                  <p className="truncate font-semibold text-[#F6EFE0]">{disc.roomTitle}</p>
                  <p className="truncate text-[9.5px] text-[#B7B0A1]">
                    {disc.sourceRef || disc.folioLabel} · {disc.highlights.length}{' '}
                    {s.chavrutaHighlightsTitle.toLowerCase()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSaved(disc.id)}
                  aria-label={s.chavrutaDeleteDiscussion}
                  className="shrink-0 text-rose-300/80 hover:text-rose-200 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
