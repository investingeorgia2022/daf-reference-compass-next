import React, { useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Loader2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { InlineHebrewTranslator } from '../../components/InlineHebrewTranslator';
import { SefariaInAppLink, safeHttpsSefariaUrl } from '../../components/SefariaInAppLink';
import { localizeRefDisplay } from '../../talmud/utils/sefariaGeorgianCatalog';
import type { TorahAiStrings } from './torahAiI18n';
import type { TorahAiLang, VerifiedTorahCitation } from './torahAiTypes';

interface TorahSourceCardProps {
  citation: VerifiedTorahCitation;
  strings: TorahAiStrings;
  lang?: TorahAiLang | undefined;
  isSaved: boolean;
  onSave: (citation: VerifiedTorahCitation) => void;
  onOpenLocalTalmud?: ((tractateId: string, dafId: string) => void) | undefined;
  onSpeakHebrew?: ((sourceKey: string, heText: string) => void) | undefined;
  speakingSourceKey?: string | null | undefined;
  loadingSourceKey?: string | null | undefined;
}

export const TorahSourceCard: React.FC<TorahSourceCardProps> = ({
  citation,
  strings,
  lang = 'ka',
  isSaved,
  onSave,
  onOpenLocalTalmud,
  onSpeakHebrew,
  speakingSourceKey,
  loadingSourceKey,
}) => {
  const isOfflineRef = citation.retrievalOrigin === 'offline_reference';
  const effectiveVerificationLevel =
    citation.verificationLevel ??
    (isOfflineRef ? 'unverified_reference' : 'verified_primary_text');
  const hasOriginalHe = Boolean(!isOfflineRef && citation.heText && citation.heText.trim().length > 0);
  const summaryText =
    isOfflineRef
      ? lang === 'en'
        ? citation.enText || citation.kaText
        : citation.kaText || citation.enText
      : undefined;
  const hasExpandableBody = hasOriginalHe || Boolean(summaryText) || Boolean(citation.enText);
  const [expanded, setExpanded] = useState(hasOriginalHe);
  const audioKey = `source-he-${citation.sourceId}-${citation.canonicalRef}`;
  const isSpeaking = speakingSourceKey === audioKey;
  const isAudioLoading = loadingSourceKey === audioKey;

  const cleanedCanonicalRef = citation.canonicalRef
    .replace(
      /\s*\([^)]*(?:unverified\s+print\s+lead|siman\s+unverified|needs\s+print\s+verification|pending\s+print\s+verification|טרם\s+אומת\s+מול\s+דפוס|סימן\s+טרם\s+אומת)[^)]*\)/gi,
      '',
    )
    .replace(/\s*—\s*Tevilat Keilim.*$/i, '')
    .trim();
  const localizedBook =
    citation.displayTitleByLang?.[lang] ||
    (citation.book ? localizeRefDisplay(citation.book, lang, citation.heRef) : '');
  const localizedRef =
    citation.displayTitleByLang?.[lang] ||
    localizeRefDisplay(cleanedCanonicalRef, lang, citation.heRef, {
      isTalmud: Boolean(citation.localTalmud),
    });
  const localizedAuthor = citation.authorByLang?.[lang] || citation.author;

  const locationParts: string[] = [];
  if (localizedBook) locationParts.push(localizedBook);
  if (citation.chapter) locationParts.push(`${strings.chapterShort} ${citation.chapter}`);
  if (citation.daf) locationParts.push(citation.daf);
  if (citation.siman) {
    locationParts.push(
      citation.seif ? `${citation.siman}:${citation.seif}` : `${strings.simanPrefix} ${citation.siman}`,
    );
  }
  if (citation.seifKatan) {
    locationParts.push(citation.seifKatan);
  }

  const traditionLabel =
    citation.tradition === 'sephardic'
      ? strings.sephardic
      : citation.tradition === 'ashkenazi'
        ? strings.ashkenazi
        : null;

  const originLabel =
    citation.retrievalOrigin === 'pgvector'
      ? strings.originCorpus
      : citation.retrievalOrigin === 'offline_reference'
        ? strings.originOfflineRef
        : strings.originSefaria;

  const verificationToneClass =
    effectiveVerificationLevel === 'verified_primary_text'
      ? 'text-emerald-300 [[data-torah-theme=\'light\']_&]:text-emerald-700'
      : effectiveVerificationLevel === 'verified_editorial_summary'
        ? 'text-sky-300 [[data-torah-theme=\'light\']_&]:text-sky-700'
        : 'text-amber-300 [[data-torah-theme=\'light\']_&]:text-amber-800';

  const href = isOfflineRef ? '' : safeHttpsSefariaUrl(citation.sourceUrl);

  return (
    <article
      data-testid={`torah-source-card-${citation.sourceId}`}
      className="mb-3 rounded-xl border border-[#C69E4B]/24 bg-[#101725]/92 p-3.5 transition-colors hover:border-[#E5C47A]/45 last:mb-0 [[data-torah-theme='light']_&]:bg-white [[data-torah-theme='light']_&]:border-[#C69E4B]/35"
    >
      {/* Clean unboxed metadata row — zero static pills */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#B8B2A5] tabular-nums [[data-torah-theme='light']_&]:text-stone-600">
        <span className="font-semibold text-[#DFC27C] [[data-torah-theme='light']_&]:text-amber-800">
          [{citation.index}]
        </span>
        <span aria-hidden="true">·</span>
        <span>{strings.rulingLabels[citation.rulingKind]}</span>
        {citation.sourceLayer && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {citation.sourceLayer === 'original'
                ? strings.sourceLayerOriginal
                : strings.sourceLayerInterpretation}
            </span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span>
          {citation.quoteType === 'direct' ? strings.directQuote : strings.paraphrase}
        </span>
        {traditionLabel && (
          <>
            <span aria-hidden="true">·</span>
            <span>{traditionLabel}</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span>{originLabel}</span>
        <span aria-hidden="true">·</span>
        <span
          data-testid={`torah-source-verification-${citation.sourceId}`}
          className={`font-medium ${verificationToneClass}`}
        >
          {strings.verificationLevelLabels[effectiveVerificationLevel]}
        </span>
        {citation.isAnalogyExtension && (
          <>
            <span aria-hidden="true">·</span>
            <span
              data-testid={`torah-source-analogy-${citation.sourceId}`}
              className="text-amber-200/90 [[data-torah-theme='light']_&]:text-amber-700"
            >
              {strings.analogyExtensionLabel}
            </span>
          </>
        )}
      </div>

      {/* Primary canonical citation title */}
      <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[13.5px] font-semibold text-[#F6EFE0] leading-snug [[data-torah-theme='light']_&]:text-stone-900">
          {localizedRef}
        </h4>
        {citation.heRef && (
          <span
            dir="rtl"
            className="text-sm font-serif text-[#E5C47A]/90 leading-snug [[data-torah-theme='light']_&]:text-amber-900"
          >
            {citation.heRef}
          </span>
        )}
      </div>

      {locationParts.length > 0 && (
        <p
          data-testid={`torah-source-section-${citation.sourceId}`}
          className="mt-0.5 text-[11px] text-[#777D89] tabular-nums [[data-torah-theme='light']_&]:text-stone-500"
        >
          {locationParts.join(' · ')}
          {localizedAuthor ? ` · ${localizedAuthor}` : ''}
          {citation.heAuthor && lang !== 'he' ? (
            <span dir="rtl" className="ml-1.5 font-serif opacity-80">
              ({citation.heAuthor})
            </span>
          ) : null}
        </p>
      )}

      {/* Direct verified quotation excerpt */}
      {citation.quoteType === 'direct' && citation.quotedText && (
        <blockquote
          dir={/[\u0590-\u05FF]/.test(citation.quotedText) ? 'rtl' : 'ltr'}
          className="mt-2.5 rounded-lg border border-[#C69E4B]/18 bg-[#0A0E17]/75 px-3 py-2 text-[13.5px] font-serif leading-relaxed text-[#F6EFE0]/92 [[data-torah-theme='light']_&]:bg-amber-50/70 [[data-torah-theme='light']_&]:text-stone-800"
        >
          “{citation.quotedText}”
        </blockquote>
      )}

      {/* Expandable Hebrew original text + inline translator */}
      {hasOriginalHe && expanded && (
        <div className="mt-2.5 space-y-2">
          <div
            dir="rtl"
            lang="he"
            data-testid={`torah-source-he-text-${citation.sourceId}`}
            className="rounded-lg border border-[#C69E4B]/22 bg-[#07090D]/80 p-3 text-[15px] font-serif leading-[1.85] text-[#F6EFE0] whitespace-pre-wrap [[data-torah-theme='light']_&]:bg-stone-50 [[data-torah-theme='light']_&]:text-stone-900"
          >
            {citation.heText}
          </div>
          <InlineHebrewTranslator
            text={citation.heText!}
            fallbackEnglishText={citation.enText}
            uiLang={lang}
            compact
            testIdPrefix={`torah-source-translate-${citation.sourceId}`}
          />
        </div>
      )}

      {/* Verification caveat / pending print checks for non-primary or offline references */}
      {(citation.verificationNote || (citation.pendingVerification && citation.pendingVerification.length > 0)) && (
        <div
          data-testid={`torah-source-verification-note-${citation.sourceId}`}
          className="mt-2 rounded-lg border border-amber-400/25 bg-amber-950/25 px-3 py-2 text-[11.5px] leading-relaxed text-amber-100/90 [[data-torah-theme='light']_&]:border-amber-300/70 [[data-torah-theme='light']_&]:bg-amber-50 [[data-torah-theme='light']_&]:text-amber-900"
        >
          {citation.verificationNote && <p>{citation.verificationNote}</p>}
          {citation.pendingVerification && citation.pendingVerification.length > 0 && (
            <p className="mt-1 text-[11px] opacity-90">
              {strings.pendingVerificationLabel}: {citation.pendingVerification.join(' · ')}
            </p>
          )}
        </div>
      )}

      {/* Editorial summary block for offline references (never labeled as verbatim Hebrew quote) */}
      {isOfflineRef && expanded && summaryText && (
        <div
          dir={lang === 'he' ? 'rtl' : 'ltr'}
          data-testid={`torah-source-summary-${citation.sourceId}`}
          className="mt-2.5 rounded-lg border border-[#C69E4B]/22 bg-[#07090D]/80 p-3 text-[13px] leading-relaxed text-[#F6EFE0]/92 whitespace-pre-wrap [[data-torah-theme='light']_&]:bg-stone-50 [[data-torah-theme='light']_&]:text-stone-900"
        >
          <p className="mb-1 text-[11px] font-medium text-[#DFC27C] [[data-torah-theme='light']_&]:text-amber-800">
            {strings.editorialSummaryLabel}
          </p>
          <p>{summaryText}</p>
        </div>
      )}

      {/* English excerpt fallback when expanded and Hebrew absent (online sources only) */}
      {!isOfflineRef && !hasOriginalHe && expanded && citation.enText && (
        <div
          dir="ltr"
          className="mt-2.5 rounded-lg border border-[#C69E4B]/22 bg-[#07090D]/80 p-3 text-[13.5px] leading-relaxed text-[#F6EFE0] whitespace-pre-wrap [[data-torah-theme='light']_&]:bg-stone-50 [[data-torah-theme='light']_&]:text-stone-900"
        >
          {citation.enText}
        </div>
      )}

      {/* Action bar (single-line accessible controls) */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        {hasExpandableBody && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="inline-flex min-h-[36px] items-center gap-1 font-medium text-foreground/85 hover:text-[var(--study-accent)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>
              {isOfflineRef
                ? expanded
                  ? strings.hideSummary
                  : strings.showSummary
                : expanded
                  ? strings.hideHebrew
                  : strings.showHebrew}
            </span>
          </button>
        )}

        {hasOriginalHe && onSpeakHebrew && (
          <button
            type="button"
            onClick={() => onSpeakHebrew(audioKey, citation.heText!)}
            data-testid={`torah-source-tts-he-${citation.sourceId}`}
            aria-label={
              isSpeaking
                ? strings.voiceStopReading
                : isAudioLoading
                  ? strings.voiceAudioLoading
                  : strings.voiceReadHe
            }
            className={`inline-flex min-h-[36px] items-center gap-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isSpeaking || isAudioLoading
                ? 'text-[var(--study-accent)]'
                : 'text-foreground/80 hover:text-[var(--study-accent)]'
            }`}
          >
            {isAudioLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isSpeaking ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            <span>
              {isAudioLoading
                ? strings.voiceAudioLoading
                : isSpeaking
                  ? strings.voiceStopReading
                  : strings.voiceReadHe}
            </span>
          </button>
        )}

        {citation.localTalmud && onOpenLocalTalmud && (
          <button
            type="button"
            onClick={() =>
              onOpenLocalTalmud(citation.localTalmud!.tractateId, citation.localTalmud!.dafId)
            }
            data-testid={`torah-source-open-reader-${citation.sourceId}`}
            className="inline-flex min-h-[36px] items-center gap-1 font-medium text-[var(--study-accent)] hover:underline transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{strings.openInReader}</span>
          </button>
        )}

        {isOfflineRef || !href ? (
          <span
            data-testid={`torah-source-print-verify-${citation.sourceId}`}
            className="inline-flex min-h-[36px] items-center text-[11px] font-medium text-amber-300/90 [[data-torah-theme='light']_&]:text-amber-800"
          >
            {strings.printVerificationRequired}
          </span>
        ) : (
          <SefariaInAppLink
            sefariaRef={citation.canonicalRef}
            sourceUrl={href}
            label={strings.openSefaria}
            titleKa={localizedRef}
            titleHe={citation.heRef}
            contextSnippetHe={citation.heText}
            externalAriaLabel={strings.openExternalSefaria}
            externalTitle={strings.openExternalSefaria}
            dataTestId={`torah-source-sefaria-inapp-${citation.sourceId}`}
            externalDataTestId={`torah-source-sefaria-link-${citation.sourceId}`}
            showPrimaryIcon={false}
            buttonClassName="min-h-[36px] text-xs font-medium text-muted-foreground hover:text-foreground"
          />
        )}

        <button
          type="button"
          onClick={() => onSave(citation)}
          data-testid={`torah-source-save-${citation.sourceId}`}
          className={`inline-flex min-h-[36px] items-center gap-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isSaved
              ? 'text-[var(--study-accent)]'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
          <span>{isSaved ? strings.saved : strings.saveRef}</span>
        </button>
      </div>
    </article>
  );
};
