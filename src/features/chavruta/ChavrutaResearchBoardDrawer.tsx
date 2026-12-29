import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  HelpCircle,
  Loader2,
  RotateCcw,
  Scale,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { TorahAiLang, TorahEvidenceStatus } from '../torahAi/torahAiTypes';
import type {
  ChavrutaAiRole,
  ChavrutaArgumentStatus,
  ChavrutaParticipantArgument,
  ChavrutaResearchSession,
  ChavrutaResearchSource,
  ChavrutaResearchStatus,
} from './chavrutaResearchTypes';
import { getChavrutaResearchStrings } from './chavrutaResearchI18n';

export interface ChavrutaResearchBoardDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: TorahAiLang;
  session: ChavrutaResearchSession | null;
  status: ChavrutaResearchStatus;
  isModerator: boolean;
  canAskRabbi: boolean;
  onSetRole: (role: ChavrutaAiRole) => void;
  onSubmitQuestion: (text: string) => void;
  onAddArgument: (text: string, citedRefs: string[]) => void;
  onEvaluateArgument: (argumentId: string) => void;
  onGenerateReport: () => void;
  onReset: () => void;
}

const EVIDENCE_BADGE_CLASSES: Record<TorahEvidenceStatus, string> = {
  VERIFIED_PRIMARY: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  VERIFIED_SECONDARY: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
  VERIFIED_EDITORIAL_SUMMARY: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200',
  UNVERIFIED_REFERENCE: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
  ANALOGY_ONLY: 'border-violet-400/40 bg-violet-500/15 text-violet-200',
  UNSUPPORTED: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
};

const ARG_STATUS_CLASSES: Record<ChavrutaArgumentStatus, string> = {
  supported: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200',
  partially_supported: 'border-sky-400/45 bg-sky-500/15 text-sky-200',
  unsupported: 'border-rose-400/45 bg-rose-500/15 text-rose-200',
  contradicted: 'border-red-400/55 bg-red-600/20 text-red-200',
  requires_verification: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
};

const AI_ROLES: readonly ChavrutaAiRole[] = ['teacher', 'moderator', 'researcher'];

function isSafeSefariaUrl(url: string | undefined): boolean {
  return Boolean(url && /^https:\/\/(?:www\.)?sefaria\.org\//i.test(url.trim()));
}

function renderCriterionMark(
  value: boolean | 'uncertain',
  yesLabel: string,
  noLabel: string,
  uncertainLabel: string,
  invertGood = false,
): React.ReactNode {
  if (value === 'uncertain') {
    return (
      <span className="inline-flex items-center gap-1 text-amber-200">
        <HelpCircle className="h-3 w-3" aria-hidden="true" />
        <span>{uncertainLabel}</span>
      </span>
    );
  }
  const isPositive = invertGood ? !value : value;
  return (
    <span className={`inline-flex items-center gap-1 ${isPositive ? 'text-emerald-200' : 'text-rose-200'}`}>
      {value ? (
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      ) : (
        <XCircle className="h-3 w-3" aria-hidden="true" />
      )}
      <span>{value ? yesLabel : noLabel}</span>
    </span>
  );
}

/**
 * Self-contained, toggleable, mobile-responsive Shared Research Board drawer
 * for Chavruta Live. Does not alter existing room layout, chat, or video grid.
 */
export const ChavrutaResearchBoardDrawer: React.FC<ChavrutaResearchBoardDrawerProps> = ({
  open,
  onClose,
  lang,
  session,
  status,
  isModerator,
  canAskRabbi,
  onSetRole,
  onSubmitQuestion,
  onAddArgument,
  onEvaluateArgument,
  onGenerateReport,
  onReset,
}) => {
  const s = getChavrutaResearchStrings(lang);
  const isRtl = lang === 'he';

  const [questionDraft, setQuestionDraft] = useState('');
  const [argDraft, setArgDraft] = useState('');
  const [refsDraft, setRefsDraft] = useState('');
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [expandedCriteria, setExpandedCriteria] = useState<Record<string, boolean>>({});

  const activeRole: ChavrutaAiRole = session?.aiRole ?? 'researcher';
  const effectiveStatus: ChavrutaResearchStatus = status || session?.status || 'idle';
  const isBusy =
    effectiveStatus === 'planning' ||
    effectiveStatus === 'retrieving' ||
    effectiveStatus === 'analyzing' ||
    effectiveStatus === 'validating';

  const groupedArguments = useMemo(() => {
    const groups = new Map<string, { name: string; items: ChavrutaParticipantArgument[] }>();
    for (const arg of session?.participantArguments ?? []) {
      const existing = groups.get(arg.participantId);
      if (existing) {
        existing.items.push(arg);
      } else {
        groups.set(arg.participantId, { name: arg.participantName, items: [arg] });
      }
    }
    return Array.from(groups.entries());
  }, [session?.participantArguments]);

  if (!open) return null;

  const handleQuestionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = questionDraft.trim();
    if (!clean || !canAskRabbi || isBusy) return;
    onSubmitQuestion(clean);
    setQuestionDraft('');
  };

  const handleArgSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = argDraft.trim();
    if (!clean) return;
    const refs = refsDraft
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    onAddArgument(clean, refs);
    setArgDraft('');
    setRefsDraft('');
  };

  const renderSourceCard = (src: ChavrutaResearchSource) => {
    const isExpanded = Boolean(expandedSources[src.sourceId]);
    const isUnverified =
      src.retrievalOrigin === 'offline_reference' || src.evidenceStatus === 'UNVERIFIED_REFERENCE';
    const hasExpandableBody = Boolean((!isUnverified && src.heText) || src.kaText || src.enText);
    const displayTitle = src.displayTitleByLang?.[lang] || src.displayTitle;
    const authorLabel = src.authorByLang?.[lang] || src.author;

    return (
      <div
        key={src.sourceId}
        data-testid={`research-source-${src.sourceId}`}
        className="rounded-xl border border-[#C69E4B]/28 bg-[#12141A]/90 p-2.5 text-[#F6EFE0]"
      >
        <div className="flex flex-wrap items-start justify-between gap-1.5">
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold leading-snug text-[#F6EFE0]">
              {displayTitle}
            </div>
            {authorLabel && (
              <div className="text-[11px] text-[#E4CFA3]/80">{authorLabel}</div>
            )}
            {/* Hebrew script kept strictly inside source card subtitle */}
            {src.heRef && (
              <div dir="rtl" lang="he" className="mt-0.5 text-[11px] text-[#DEC078]/85">
                {src.heRef}
                {src.heAuthor ? ` — ${src.heAuthor}` : ''}
              </div>
            )}
          </div>
          <span
            className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${EVIDENCE_BADGE_CLASSES[src.evidenceStatus]}`}
          >
            {s.evidenceBadges[src.evidenceStatus]}
          </span>
        </div>

        {isUnverified && (
          <div className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-100">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            <span>{src.verificationNote || s.unverifiedWarning}</span>
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          {hasExpandableBody && (
            <button
              type="button"
              onClick={() =>
                setExpandedSources((prev) => ({ ...prev, [src.sourceId]: !prev[src.sourceId] }))
              }
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[#C69E4B]/30 bg-[#1C2029] px-2 text-[11px] font-medium text-[#E4CFA3] hover:border-[#C69E4B]/60"
            >
              {isExpanded ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{isExpanded ? s.collapseText : s.expandText}</span>
            </button>
          )}
          {!isUnverified && isSafeSefariaUrl(src.sourceUrl) && (
            <a
              href={src.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[#C69E4B]/30 bg-[#C69E4B]/12 px-2 text-[11px] font-medium text-[#DEC078] hover:bg-[#C69E4B]/20"
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span>{s.openSefaria}</span>
            </a>
          )}
        </div>

        {isExpanded && hasExpandableBody && (
          <div className="mt-2 space-y-1.5 border-t border-[#C69E4B]/18 pt-2 text-[11.5px] leading-relaxed">
            {!isUnverified && src.heText && (
              <p dir="rtl" lang="he" className="rounded-lg bg-[#0D0F14] p-2 text-[#F6EFE0]/90">
                {src.heText}
              </p>
            )}
            {lang === 'ka' && src.kaText && (
              <p className="text-[#E4CFA3]/95">{src.kaText}</p>
            )}
            {lang === 'en' && src.enText && (
              <p className="text-[#E4CFA3]/95">{src.enText}</p>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="chavruta-research-board-drawer"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-label={s.title}
      className="fixed inset-0 z-[999] flex justify-end bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-[460px] flex-col overflow-hidden border-s border-[#C69E4B]/40 bg-[#0F1218] text-[#F6EFE0] shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#C69E4B]/25 bg-[#151820] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Scale className="h-4 w-4 shrink-0 text-[#DEC078]" aria-hidden="true" />
            <h2 className="truncate text-[14px] font-semibold text-[#F6EFE0]">{s.title}</h2>
            <span
              data-testid="research-status-badge"
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                effectiveStatus === 'error'
                  ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                  : isBusy
                    ? 'border-[#C69E4B]/50 bg-[#C69E4B]/15 text-[#DEC078]'
                    : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              {isBusy && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
              <span>{s.statuses[effectiveStatus]}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {isModerator && (
              <button
                type="button"
                data-testid="research-reset-btn"
                onClick={onReset}
                title={s.reset}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#C69E4B]/25 bg-[#1C2029] text-[#E4CFA3] hover:border-[#C69E4B]/55"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              data-testid="research-close-btn"
              onClick={onClose}
              aria-label={s.close}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#C69E4B]/25 bg-[#1C2029] text-[#E4CFA3] hover:border-[#C69E4B]/55"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3.5 overflow-y-auto px-3.5 py-3">
          {/* AI Role Switcher */}
          <section className="rounded-xl border border-[#C69E4B]/22 bg-[#161922] p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#DEC078]">
                {s.roleLabel}
              </span>
              {!isModerator && (
                <span className="text-[10.5px] text-[#E4CFA3]/65">{s.roleModeratorOnly}</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {AI_ROLES.map((role) => {
                const selected = activeRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    data-testid={`research-role-${role}`}
                    disabled={!isModerator}
                    onClick={() => onSetRole(role)}
                    className={`min-h-[34px] rounded-lg border px-2 text-[11.5px] font-semibold transition-colors ${
                      selected
                        ? 'border-[#C69E4B] bg-[#C69E4B]/22 text-[#F6EFE0]'
                        : 'border-[#C69E4B]/20 bg-[#11141B] text-[#E4CFA3]/75 hover:border-[#C69E4B]/45'
                    } ${!isModerator ? 'cursor-default opacity-80' : ''}`}
                  >
                    {s.roles[role]}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-[#E4CFA3]/75">{s.roleHints[activeRole]}</p>
          </section>

          {/* Error Banner */}
          {session?.errorMessage && (
            <div
              data-testid="research-error-banner"
              className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/12 p-2.5 text-[12px] text-rose-100"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
              <span>{session.errorMessage}</span>
            </div>
          )}

          {/* Active Question & Ask Form */}
          <section className="rounded-xl border border-[#C69E4B]/22 bg-[#161922] p-2.5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#DEC078]">
                {s.askSectionTitle}
              </span>
              <div className="flex items-center gap-1">
                {session?.archetype && (
                  <span className="rounded border border-[#C69E4B]/30 bg-[#11141B] px-1.5 py-0.5 text-[10px] text-[#E4CFA3]">
                    {s.archetypes[session.archetype]}
                  </span>
                )}
                {session?.depth && (
                  <span className="rounded border border-[#C69E4B]/30 bg-[#11141B] px-1.5 py-0.5 text-[10px] text-[#E4CFA3]">
                    {s.depths[session.depth]}
                  </span>
                )}
              </div>
            </div>

            {session?.activeQuestion && (
              <div className="mb-2 rounded-lg border border-[#C69E4B]/18 bg-[#101319] p-2 text-[12px] text-[#F6EFE0]">
                <span className="me-1 font-semibold text-[#DEC078]">{s.activeQuestionLabel}:</span>
                <span>{session.activeQuestion}</span>
              </div>
            )}

            {canAskRabbi ? (
              <form onSubmit={handleQuestionSubmit} className="space-y-2">
                <textarea
                  data-testid="research-question-input"
                  rows={2}
                  value={questionDraft}
                  onChange={(e) => setQuestionDraft(e.target.value)}
                  placeholder={s.askPlaceholder}
                  className="w-full resize-none rounded-lg border border-[#C69E4B]/28 bg-[#0E1117] px-2.5 py-2 text-[12.5px] text-[#F6EFE0] placeholder:text-[#E4CFA3]/45 focus:border-[#C69E4B] focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="research-question-submit"
                  disabled={isBusy || !questionDraft.trim()}
                  className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#C69E4B]/55 bg-[#C69E4B]/22 px-3 text-[12px] font-semibold text-[#F6EFE0] hover:bg-[#C69E4B]/32 disabled:opacity-50"
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{s.askSubmit}</span>
                </button>
              </form>
            ) : (
              <p className="text-[11.5px] text-[#E4CFA3]/75">{s.askRestricted}</p>
            )}
          </section>

          {/* Verified Sources */}
          <section className="rounded-xl border border-[#C69E4B]/22 bg-[#161922] p-2.5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#DEC078]">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{s.sourcesTitle}</span>
              <span className="ms-auto text-[10.5px] text-[#E4CFA3]/75">
                {session?.sources.length ?? 0}
              </span>
            </div>
            {session && session.sources.length > 0 ? (
              <div className="space-y-2">{session.sources.map(renderSourceCard)}</div>
            ) : (
              <p className="text-[11.5px] text-[#E4CFA3]/70">{s.noSources}</p>
            )}
          </section>

          {/* Sephardic / Ashkenazi Opinion Comparison */}
          {(session?.opinions?.sephardic || session?.opinions?.ashkenazi) && (
            <section className="rounded-xl border border-[#C69E4B]/22 bg-[#161922] p-2.5">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#DEC078]">
                <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{s.opinionsTitle}</span>
              </div>
              <div className="space-y-2 text-[12px]">
                {session.opinions.sephardic && (
                  <div className="rounded-lg border border-[#C69E4B]/18 bg-[#101319] p-2">
                    <div className="mb-0.5 text-[10.5px] font-semibold text-[#DEC078]">
                      {s.sephardicLabel}
                    </div>
                    <p className="text-[#F6EFE0]/90">{session.opinions.sephardic}</p>
                  </div>
                )}
                {session.opinions.ashkenazi && (
                  <div className="rounded-lg border border-[#C69E4B]/18 bg-[#101319] p-2">
                    <div className="mb-0.5 text-[10.5px] font-semibold text-[#DEC078]">
                      {s.ashkenaziLabel}
                    </div>
                    <p className="text-[#F6EFE0]/90">{session.opinions.ashkenazi}</p>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Participant Arguments & 7-Criteria Evaluation */}
          <section className="rounded-xl border border-[#C69E4B]/22 bg-[#161922] p-2.5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#DEC078]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{s.argumentsTitle}</span>
              <span className="ms-auto text-[10.5px] text-[#E4CFA3]/75">
                {session?.participantArguments.length ?? 0}
              </span>
            </div>

            {groupedArguments.length > 0 ? (
              <div className="mb-3 space-y-2.5">
                {groupedArguments.map(([participantId, group]) => (
                  <div
                    key={participantId}
                    className="rounded-lg border border-[#C69E4B]/18 bg-[#11141B] p-2"
                  >
                    <div className="mb-1.5 text-[11.5px] font-semibold text-[#DEC078]">
                      {group.name}
                    </div>
                    <div className="space-y-2">
                      {group.items.map((arg) => {
                        const showCriteria = Boolean(expandedCriteria[arg.id]);
                        return (
                          <div
                            key={arg.id}
                            data-testid={`research-arg-${arg.id}`}
                            className="rounded-lg border border-white/10 bg-[#171B24] p-2 text-[12px]"
                          >
                            <p className="text-[#F6EFE0]">{arg.text}</p>
                            {arg.citedRefs.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {arg.citedRefs.map((ref) => (
                                  <span
                                    key={ref}
                                    className="rounded border border-[#C69E4B]/25 bg-[#101319] px-1.5 py-0.5 text-[10px] text-[#E4CFA3]"
                                  >
                                    {ref}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {arg.status && (
                                <span
                                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${ARG_STATUS_CLASSES[arg.status]}`}
                                >
                                  {s.argumentStatuses[arg.status]}
                                </span>
                              )}
                              {canAskRabbi && (
                                <button
                                  type="button"
                                  data-testid={`research-eval-${arg.id}`}
                                  onClick={() => onEvaluateArgument(arg.id)}
                                  className="min-h-[26px] rounded-md border border-[#C69E4B]/35 bg-[#C69E4B]/15 px-2 text-[10.5px] font-semibold text-[#E4CFA3] hover:bg-[#C69E4B]/25"
                                >
                                  {s.evaluateButton}
                                </button>
                              )}
                              {arg.criteria && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedCriteria((prev) => ({
                                      ...prev,
                                      [arg.id]: !prev[arg.id],
                                    }))
                                  }
                                  className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-white/15 bg-[#11141B] px-2 text-[10.5px] text-[#E4CFA3]/85"
                                >
                                  {showCriteria ? (
                                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  <span>{s.criteriaTitle}</span>
                                </button>
                              )}
                            </div>
                            {arg.evaluationNote && (
                              <p className="mt-1.5 text-[11px] leading-snug text-[#E4CFA3]/85">
                                {arg.evaluationNote}
                              </p>
                            )}
                            {arg.criteria && showCriteria && (
                              <div className="mt-2 space-y-1 border-t border-white/10 pt-2 text-[11px]">
                                <div className="flex justify-between gap-2">
                                  <span className="text-[#E4CFA3]/75">{s.criteriaLabels.sourceExists}</span>
                                  {renderCriterionMark(arg.criteria.sourceExists, s.yes, s.no, s.uncertain)}
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-[#E4CFA3]/75">{s.criteriaLabels.sourceAccurate}</span>
                                  {renderCriterionMark(arg.criteria.sourceAccurate, s.yes, s.no, s.uncertain)}
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-[#E4CFA3]/75">{s.criteriaLabels.relevantToCase}</span>
                                  {renderCriterionMark(arg.criteria.relevantToCase, s.yes, s.no, s.uncertain)}
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-[#E4CFA3]/75">{s.criteriaLabels.authorPositionAccurate}</span>
                                  {renderCriterionMark(arg.criteria.authorPositionAccurate, s.yes, s.no, s.uncertain)}
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-[#E4CFA3]/75">{s.criteriaLabels.conclusionFollowsFromSource}</span>
                                  {renderCriterionMark(arg.criteria.conclusionFollowsFromSource, s.yes, s.no, s.uncertain)}
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-[#E4CFA3]/75">{s.criteriaLabels.usesUnverifiedAssumption}</span>
                                  {renderCriterionMark(arg.criteria.usesUnverifiedAssumption, s.yes, s.no, s.uncertain, true)}
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-[#E4CFA3]/75">{s.criteriaLabels.hasContradictingSource}</span>
                                  {renderCriterionMark(arg.criteria.hasContradictingSource, s.yes, s.no, s.uncertain, true)}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mb-2.5 text-[11.5px] text-[#E4CFA3]/70">{s.noArguments}</p>
            )}

            <form onSubmit={handleArgSubmit} className="space-y-1.5">
              <textarea
                data-testid="research-arg-input"
                rows={2}
                value={argDraft}
                onChange={(e) => setArgDraft(e.target.value)}
                placeholder={s.addArgumentPlaceholder}
                className="w-full resize-none rounded-lg border border-[#C69E4B]/28 bg-[#0E1117] px-2.5 py-1.5 text-[12px] text-[#F6EFE0] placeholder:text-[#E4CFA3]/45 focus:border-[#C69E4B] focus:outline-none"
              />
              <input
                type="text"
                data-testid="research-arg-refs"
                value={refsDraft}
                onChange={(e) => setRefsDraft(e.target.value)}
                placeholder={s.citedRefsPlaceholder}
                className="w-full rounded-lg border border-[#C69E4B]/22 bg-[#0E1117] px-2.5 py-1.5 text-[11.5px] text-[#F6EFE0] placeholder:text-[#E4CFA3]/45 focus:border-[#C69E4B] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="research-arg-submit"
                disabled={!argDraft.trim()}
                className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#C69E4B]/40 bg-[#1F2430] px-3 text-[12px] font-semibold text-[#E4CFA3] hover:bg-[#272D3B] disabled:opacity-50"
              >
                <span>{s.addArgumentSubmit}</span>
              </button>
            </form>
          </section>

          {/* AI Notes + Missing / Unresolved / Next Step */}
          <section className="rounded-xl border border-[#C69E4B]/22 bg-[#161922] p-2.5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#DEC078]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{s.aiNotesTitle}</span>
            </div>
            {session && session.aiComments.length > 0 ? (
              <div className="space-y-2">
                {session.aiComments.slice(-4).map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-[#C69E4B]/18 bg-[#101319] p-2 text-[12px] leading-relaxed"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[10.5px] text-[#DEC078]">
                      <span>{s.roles[c.role]}</span>
                    </div>
                    <p className="whitespace-pre-line text-[#F6EFE0]/95">{c.text}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11.5px] text-[#E4CFA3]/70">{s.noAiNotes}</p>
            )}

            {session && session.missingFacts.length > 0 && (
              <div className="mt-2 rounded-lg border border-amber-400/25 bg-amber-500/10 p-2 text-[11.5px] text-amber-100">
                <div className="font-semibold">{s.missingFactsTitle}</div>
                <ul className="mt-1 list-disc space-y-0.5 ps-4">
                  {session.missingFacts.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}

            {session && session.pendingVerifications.length > 0 && (
              <div className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[11.5px] text-amber-100">
                <div className="font-semibold">{s.pendingVerificationTitle}</div>
                <ul className="mt-1 list-disc space-y-0.5 ps-4">
                  {session.pendingVerifications.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}

            {session?.unresolvedReason && (
              <div className="mt-2 rounded-lg border border-rose-400/30 bg-rose-500/10 p-2 text-[11.5px] text-rose-100">
                <div className="font-semibold">{s.unresolvedTitle}</div>
                <p className="mt-0.5">{session.unresolvedReason}</p>
              </div>
            )}

            {session?.nextStep && (
              <div className="mt-2 rounded-lg border border-[#C69E4B]/25 bg-[#11141B] p-2 text-[11.5px] text-[#E4CFA3]">
                <div className="font-semibold text-[#DEC078]">{s.nextStepTitle}</div>
                <p className="mt-0.5">{session.nextStep}</p>
              </div>
            )}
          </section>

          {/* 10-Point Final Report */}
          <section
            data-testid="research-report-section"
            className="rounded-xl border border-[#C69E4B]/28 bg-[#161922] p-2.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#DEC078]">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{s.reportTitle}</span>
              </div>
              {isModerator && (
                <button
                  type="button"
                  data-testid="research-generate-report-btn"
                  onClick={onGenerateReport}
                  className="min-h-[28px] rounded-md border border-[#C69E4B]/50 bg-[#C69E4B]/20 px-2 text-[10.5px] font-semibold text-[#F6EFE0] hover:bg-[#C69E4B]/30"
                >
                  {s.generateReport}
                </button>
              )}
            </div>
            {!isModerator && !session?.report && (
              <p className="text-[11px] text-[#E4CFA3]/65">{s.reportModeratorOnly}</p>
            )}
            {session?.report ? (
              <div className="space-y-2 text-[11.5px] text-[#F6EFE0]/92">
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.issue}</div>
                  <p>{session.report.issue}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.positions}</div>
                  {session.report.participantPositions.map((p) => (
                    <div key={p.participantId} className="mt-0.5">
                      <span className="font-semibold">{p.participantName}:</span>{' '}
                      <span>{p.arguments.join(' | ')}</span>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.sources}</div>
                  <p>{session.report.sourcesUsed.map((x) => x.displayTitle).join(', ') || '—'}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.statuses}</div>
                  <ul className="list-disc ps-4">
                    {session.report.sourceVerificationStatuses.map((st) => (
                      <li key={st.sourceId}>
                        {st.displayTitle}: {s.evidenceBadges[st.evidenceStatus]}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.confirmedFacts}</div>
                  <p>{session.report.confirmedFacts.join('; ') || '—'}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.disputedOpinions}</div>
                  <p>{session.report.disputedOpinions.join('; ') || '—'}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.evaluations}</div>
                  <ul className="space-y-1">
                    {session.report.argumentEvaluations.map((ev) => (
                      <li key={ev.argumentId}>
                        <span className="font-semibold">{ev.participantName}</span> —{' '}
                        <span>{s.argumentStatuses[ev.status]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.unresolved}</div>
                  <p>{session.report.unresolvedIssues.join('; ') || '—'}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.outcome}</div>
                  <p>{session.report.researchOutcome}</p>
                </div>
                {session.report.practicalOutcomeDistinctions && (
                  <div className="rounded-lg border border-[#C69E4B]/22 bg-[#101319] p-2">
                    <div className="mb-1 font-semibold text-[#DEC078]">
                      {s.practicalDistinctions.title}
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                      {(
                        [
                          'establishedObligation',
                          'requiredWithBracha',
                          'requiredWithoutBracha',
                          'stringencyMeasure',
                          'exempt',
                          'unresolved',
                        ] as const
                      ).map((k) => {
                        const active = session.report!.practicalOutcomeDistinctions![k];
                        return (
                          <span
                            key={k}
                            className={`rounded border px-1.5 py-0.5 ${
                              active
                                ? 'border-[#C69E4B]/60 bg-[#C69E4B]/20 text-[#F6EFE0]'
                                : 'border-white/10 bg-[#161922] text-[#E4CFA3]/55'
                            }`}
                          >
                            {s.practicalDistinctions[k]}: {active ? s.yes : s.no}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div>
                  <div className="font-semibold text-[#DEC078]">{s.reportSections.nextSteps}</div>
                  <ul className="list-disc ps-4">
                    {session.report.nextSteps.map((ns) => (
                      <li key={ns}>{ns}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="text-[11.5px] text-[#E4CFA3]/70">{s.noReportYet}</p>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};
