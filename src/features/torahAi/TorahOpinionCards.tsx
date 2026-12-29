import React from 'react';
import { InlineHebrewTranslator } from '../../components/InlineHebrewTranslator';
import { localizeRefDisplay } from '../../talmud/utils/sefariaGeorgianCatalog';
import type { TorahAiStrings } from './torahAiI18n';
import {
  classifyAndSegmentSourcePassage,
  type TorahPassageComposition,
} from './torahOpinionAttribution';
import type {
  TorahOpinionEntry,
  TorahTraditionComparison,
  VerifiedTorahCitation,
} from './torahAiTypes';

export interface TorahOpinionCardsProps {
  opinions: TorahTraditionComparison;
  citations: VerifiedTorahCitation[];
  strings: TorahAiStrings;
  onInspectSources: () => void;
}

function getCompositionLabel(
  composition: TorahPassageComposition | undefined,
  strings: TorahAiStrings,
): string | null {
  if (composition === 'mechaber_only') return strings.passageMechaberLabel;
  if (composition === 'rema_only') return strings.passageRemaLabel;
  if (composition === 'mixed_mechaber_rema') return strings.passageMixedLabel;
  return null;
}

function inferLegacyComposition(
  explicit: TorahPassageComposition | undefined,
  sources: VerifiedTorahCitation[],
): TorahPassageComposition | undefined {
  if (explicit) return explicit;
  let hasMixed = false;
  let hasMech = false;
  let hasRema = false;
  for (const src of sources) {
    if (
      src.retrievalOrigin === 'offline_reference' ||
      src.verificationLevel === 'unverified_reference'
    ) {
      continue;
    }
    const seg = classifyAndSegmentSourcePassage({
      canonicalRef: src.canonicalRef,
      author: src.author,
      book: src.book,
      heText: src.heText,
      enText: src.enText,
      retrievalOrigin: src.retrievalOrigin,
      verificationLevel: src.verificationLevel,
    });
    if (seg.composition === 'mixed_mechaber_rema') hasMixed = true;
    else if (seg.composition === 'mechaber_only') hasMech = true;
    else if (seg.composition === 'rema_only') hasRema = true;
  }
  if (hasMixed || (hasMech && hasRema)) return 'mixed_mechaber_rema';
  if (hasMech) return 'mechaber_only';
  if (hasRema) return 'rema_only';
  return undefined;
}

const EntryCard: React.FC<{
  entry: TorahOpinionEntry;
  citById: Map<string, VerifiedTorahCitation>;
  strings: TorahAiStrings;
  onInspectSources: () => void;
  accentClass?: string;
}> = ({
  entry,
  citById,
  strings,
  onInspectSources,
  accentClass = 'border-border/80 bg-card/60',
}) => {
  const linkedSources = entry.sourceIds
    .map((id) => citById.get(id.toUpperCase()))
    .filter((c): c is VerifiedTorahCitation => Boolean(c));
  const primaryCit = linkedSources[0];
  const composition =
    entry.passageComposition ?? inferLegacyComposition(undefined, linkedSources);
  const compositionLabel = getCompositionLabel(composition, strings);
  const isUncertain =
    entry.attributionStatus === 'uncertain' || composition === 'uncertain';
  const uiLang: 'ka' | 'he' | 'en' = /[\u0590-\u05FF]/.test(strings.openSefaria)
    ? 'he'
    : /[\u10A0-\u10FF]/.test(strings.openSefaria)
      ? 'ka'
      : 'en';
  const primaryRefLabel = primaryCit
    ? localizeRefDisplay(primaryCit.canonicalRef, uiLang, primaryCit.heRef, {
        isTalmud: Boolean(primaryCit.localTalmud),
      })
    : '';

  const isOfflinePrimary = Boolean(
    primaryCit &&
      (primaryCit.retrievalOrigin === 'offline_reference' ||
        primaryCit.verificationLevel === 'unverified_reference'),
  );
  const displayAuthority =
    (uiLang === 'ka' && primaryCit?.authorByLang?.ka) || entry.authority;
  const displayWorkTitle =
    (uiLang === 'ka' && primaryCit?.displayTitleByLang?.ka) || entry.workTitle;
  const heSubtitle =
    uiLang !== 'he'
      ? entry.heWorkTitle || primaryCit?.heRef || entry.heAuthority || primaryCit?.heAuthor
      : undefined;

  return (
    <div
      data-testid={isUncertain ? 'torah-opinion-entry-uncertain' : 'torah-opinion-entry'}
      className={`rounded-lg border p-3 text-xs leading-relaxed ${
        isUncertain ? 'border-amber-500/40 bg-muted/30' : accentClass
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-foreground">{displayAuthority}</p>
        <span
          data-testid={`torah-opinion-basis-${entry.basis}`}
          className={`text-[10.5px] font-medium ${
            entry.basis === 'explicit'
              ? 'text-[var(--study-accent)]'
              : 'text-muted-foreground'
          }`}
        >
          {strings.opinionBasisLabels[entry.basis]}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        {displayWorkTitle}
        {!isOfflinePrimary && entry.location ? ` · ${entry.location}` : ''}
      </p>
      {heSubtitle && (
        <p dir="rtl" className="mt-0.5 font-serif text-[11px] text-muted-foreground/80">
          {heSubtitle}
        </p>
      )}

      {compositionLabel && (
        <p
          data-testid={`torah-passage-composition-${composition}`}
          className="mt-1.5 text-[10.5px] font-medium text-foreground/80"
        >
          {compositionLabel}
        </p>
      )}

      {isUncertain && (
        <p
          data-testid="torah-attribution-uncertain"
          className="mt-1 text-[10.5px] font-medium text-amber-700 dark:text-amber-300"
        >
          {strings.attributionUncertainLabel}
        </p>
      )}

      {entry.mechaberExcerpt || entry.remaExcerpt ? (
        <div className="mt-2 space-y-2">
          {entry.mechaberExcerpt && (
            <div data-testid="torah-excerpt-mechaber" className="space-y-1">
              <p className="text-[10.5px] font-medium text-muted-foreground">
                {strings.excerptFromPrimarySource} · {strings.excerptMechaberLabel}
                {primaryRefLabel ? ` (${primaryRefLabel})` : ''}
              </p>
              <p
                dir="rtl"
                lang="he"
                className="rounded bg-muted/40 px-2.5 py-1.5 font-serif text-[12px] leading-relaxed text-foreground/90"
              >
                {entry.mechaberExcerpt}
              </p>
              <InlineHebrewTranslator
                text={entry.mechaberExcerpt}
                uiLang={uiLang}
                compact
                testIdPrefix="opinion-mechaber-translate"
              />
            </div>
          )}
          {entry.remaExcerpt && (
            <div data-testid="torah-excerpt-rema" className="space-y-1">
              <p className="text-[10.5px] font-medium text-muted-foreground">
                {strings.excerptFromPrimarySource} · {strings.excerptRemaLabel}
                {primaryRefLabel ? ` (${primaryRefLabel})` : ''}
              </p>
              <p
                dir="rtl"
                lang="he"
                className="rounded bg-muted/40 px-2.5 py-1.5 font-serif text-[12px] leading-relaxed text-foreground/90"
              >
                {entry.remaExcerpt}
              </p>
              <InlineHebrewTranslator
                text={entry.remaExcerpt}
                uiLang={uiLang}
                compact
                testIdPrefix="opinion-rema-translate"
              />
            </div>
          )}
        </div>
      ) : (
        entry.originalText && (
          <div className="mt-2 space-y-1" data-testid="torah-opinion-excerpt">
            <p className="text-[10.5px] font-medium text-muted-foreground">
              {strings.excerptFromPrimarySource}
              {entry.excerptAuthority === 'mechaber'
                ? ` · ${strings.excerptMechaberLabel}`
                : entry.excerptAuthority === 'rema'
                  ? ` · ${strings.excerptRemaLabel}`
                  : ''}
              {primaryRefLabel ? ` (${primaryRefLabel})` : ''}
            </p>
            <p
              dir="rtl"
              lang="he"
              className="rounded bg-muted/40 px-2.5 py-1.5 font-serif text-[12px] leading-relaxed text-foreground/90"
            >
              {entry.originalText}
            </p>
            <InlineHebrewTranslator
              text={entry.originalText}
              uiLang={uiLang}
              compact
              testIdPrefix="opinion-excerpt-translate"
            />
          </div>
        )
      )}

      <div className="mt-2" data-testid="torah-opinion-ai-explanation">
        <p className="text-[10.5px] font-medium text-muted-foreground">
          {strings.sourceLayerAiExplanation}
        </p>
        <p className="mt-0.5 text-muted-foreground">{entry.explanation}</p>
      </div>

      {linkedSources.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground/80">{strings.supportingSources}: </span>
          {linkedSources.map((src, idx) => (
            <React.Fragment key={src.sourceId}>
              {idx > 0 && ' · '}
              <button
                type="button"
                onClick={onInspectSources}
                className="text-[var(--study-accent)] hover:underline cursor-pointer"
              >
                [{src.index}]{' '}
                {src.displayTitleByLang?.[uiLang] ||
                  localizeRefDisplay(src.canonicalRef, uiLang, src.heRef, {
                    isTalmud: Boolean(src.localTalmud),
                  })}
              </button>
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
};

const LegacySummaryCard: React.FC<{
  side: 'sephardic' | 'ashkenazi';
  summary: string;
  sources: VerifiedTorahCitation[];
  explicitVerified: boolean | undefined;
  explicitAttributionStatus: TorahTraditionComparison['sephardicAttributionStatus'];
  explicitComposition: TorahPassageComposition | undefined;
  strings: TorahAiStrings;
  onInspectSources: () => void;
}> = ({
  side,
  summary,
  sources,
  explicitVerified,
  explicitAttributionStatus,
  explicitComposition,
  strings,
  onInspectSources,
}) => {
  const isVerified =
    explicitVerified !== undefined ? explicitVerified && sources.length > 0 : sources.length > 0;
  const composition = inferLegacyComposition(explicitComposition, sources);
  const compositionLabel = isVerified ? getCompositionLabel(composition, strings) : null;
  const isUncertain =
    isVerified && (explicitAttributionStatus === 'uncertain' || composition === 'uncertain');

  return (
    <div
      data-testid={
        isVerified
          ? `torah-opinion-verified-${side}`
          : `torah-opinion-unverified-${side}`
      }
      className={`rounded-lg border p-3 ${
        isVerified
          ? isUncertain
            ? 'border-amber-500/40 bg-muted/30'
            : 'border-border/80 bg-card/60'
          : 'border-dashed border-amber-500/50 bg-muted/25'
      }`}
    >
      {!isVerified && (
        <p className="mb-1 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
          {strings.unverifiedOpinionLabel}
        </p>
      )}
      {compositionLabel && (
        <p className="mb-1 text-[10.5px] font-medium text-foreground/80">
          {compositionLabel}
        </p>
      )}
      {isUncertain && (
        <p className="mb-1 text-[10.5px] font-medium text-amber-700 dark:text-amber-300">
          {strings.attributionUncertainLabel}
        </p>
      )}
      <p className="text-[10.5px] font-medium text-muted-foreground">
        {strings.sourceLayerAiExplanation}
      </p>
      <p className="mt-0.5 text-muted-foreground">{summary}</p>
      {isVerified && sources.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground/80">{strings.supportingSources}: </span>
          {sources.map((src, idx) => (
            <React.Fragment key={src.sourceId}>
              {idx > 0 && ' · '}
              <button
                type="button"
                onClick={onInspectSources}
                className="text-[var(--study-accent)] hover:underline cursor-pointer"
              >
                [{src.index}]{' '}
                {(() => {
                  const lang: 'ka' | 'he' | 'en' = /[\u0590-\u05FF]/.test(strings.openSefaria)
                    ? 'he'
                    : /[\u10A0-\u10FF]/.test(strings.openSefaria)
                      ? 'ka'
                      : 'en';
                  return (
                    src.displayTitleByLang?.[lang] ||
                    localizeRefDisplay(src.canonicalRef, lang, src.heRef, {
                      isTalmud: Boolean(src.localTalmud),
                    })
                  );
                })()}
              </button>
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
};

export const TorahOpinionCards: React.FC<TorahOpinionCardsProps> = ({
  opinions,
  citations,
  strings,
  onInspectSources,
}) => {
  const citById = new Map(citations.map((c) => [c.sourceId.toUpperCase(), c]));
  const sephSources = (opinions.sephardicSourceIds ?? [])
    .map((id) => citById.get(id.toUpperCase()))
    .filter((c): c is VerifiedTorahCitation => Boolean(c));
  const ashkSources = (opinions.ashkenaziSourceIds ?? [])
    .map((id) => citById.get(id.toUpperCase()))
    .filter((c): c is VerifiedTorahCitation => Boolean(c));

  const hasSephEntries = Boolean(opinions.sephardicEntries?.length);
  const hasAshkEntries = Boolean(opinions.ashkenaziEntries?.length);
  const hasSharedEntries = Boolean(opinions.sharedEntries?.length);
  const hasDisputedEntries = Boolean(opinions.disputedEntries?.length);
  const hasLegacySummary = Boolean(opinions.sephardic || opinions.ashkenazi || opinions.notes);

  if (
    !hasSephEntries &&
    !hasAshkEntries &&
    !hasSharedEntries &&
    !hasDisputedEntries &&
    !hasLegacySummary
  ) {
    return null;
  }

  return (
    <div className="mt-5 border-t border-border/70 pt-4">
      <h3 className="text-xs font-semibold text-muted-foreground">{strings.opinionComparison}</h3>

      {(opinions.sephardic || opinions.ashkenazi || hasSephEntries || hasAshkEntries) && (
        <div className="mt-2.5 grid gap-3 sm:grid-cols-2 text-xs leading-relaxed">
          {(opinions.sephardic || hasSephEntries) && (
            <div data-testid="torah-opinion-sephardic" className="space-y-2">
              <p className="font-semibold text-foreground">{strings.sephardic}</p>
              {opinions.sephardic && (
                <LegacySummaryCard
                  side="sephardic"
                  summary={opinions.sephardic}
                  sources={sephSources}
                  explicitVerified={opinions.sephardicVerified}
                  explicitAttributionStatus={opinions.sephardicAttributionStatus}
                  explicitComposition={opinions.sephardicPassageComposition}
                  strings={strings}
                  onInspectSources={onInspectSources}
                />
              )}
              {opinions.sephardicEntries?.map((entry, idx) => (
                <EntryCard
                  key={`seph-${entry.authority}-${idx}`}
                  entry={entry}
                  citById={citById}
                  strings={strings}
                  onInspectSources={onInspectSources}
                />
              ))}
            </div>
          )}

          {(opinions.ashkenazi || hasAshkEntries) && (
            <div data-testid="torah-opinion-ashkenazi" className="space-y-2">
              <p className="font-semibold text-foreground">{strings.ashkenazi}</p>
              {opinions.ashkenazi && (
                <LegacySummaryCard
                  side="ashkenazi"
                  summary={opinions.ashkenazi}
                  sources={ashkSources}
                  explicitVerified={opinions.ashkenaziVerified}
                  explicitAttributionStatus={opinions.ashkenaziAttributionStatus}
                  explicitComposition={opinions.ashkenaziPassageComposition}
                  strings={strings}
                  onInspectSources={onInspectSources}
                />
              )}
              {opinions.ashkenaziEntries?.map((entry, idx) => (
                <EntryCard
                  key={`ashk-${entry.authority}-${idx}`}
                  entry={entry}
                  citById={citById}
                  strings={strings}
                  onInspectSources={onInspectSources}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {hasSharedEntries && (
        <div data-testid="torah-opinion-shared" className="mt-3 space-y-2">
          <p className="text-xs font-semibold text-foreground">{strings.sharedPositions}</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {opinions.sharedEntries!.map((entry, idx) => (
              <EntryCard
                key={`shared-${entry.authority}-${idx}`}
                entry={entry}
                citById={citById}
                strings={strings}
                onInspectSources={onInspectSources}
                accentClass="border-border/70 bg-muted/30"
              />
            ))}
          </div>
        </div>
      )}

      {hasDisputedEntries && (
        <div data-testid="torah-opinion-disputed" className="mt-3 space-y-2">
          <p className="text-xs font-semibold text-[var(--study-accent)]">
            {strings.disputedPositions}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {opinions.disputedEntries!.map((entry, idx) => (
              <EntryCard
                key={`disputed-${entry.authority}-${idx}`}
                entry={entry}
                citById={citById}
                strings={strings}
                onInspectSources={onInspectSources}
                accentClass="border-[var(--study-accent)]/40 bg-card/70"
              />
            ))}
          </div>
        </div>
      )}

      {opinions.notes && <p className="mt-2.5 text-xs text-muted-foreground">{opinions.notes}</p>}
    </div>
  );
};
