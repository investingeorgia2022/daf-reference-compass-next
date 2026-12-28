import React from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import {
  dispatchOpenDafSefariaDrawer,
  type DafSefariaDrawerRequest,
} from '../talmud/components/DafSefariaSlideUpDrawer';

export function safeHttpsSefariaUrl(raw?: string | null): string {
  if (!raw) return 'https://www.sefaria.org';
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.sefaria.org' || parsed.hostname === 'sefaria.org')
    ) {
      return parsed.toString();
    }
  } catch {
    // Fallback below
  }
  return 'https://www.sefaria.org';
}

export function extractSefariaRefFromUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname !== 'www.sefaria.org' && parsed.hostname !== 'sefaria.org') return '';
    const slug = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('?')[0] || '');
    if (!slug || slug.startsWith('api/') || slug.startsWith('texts/')) return '';
    return slug.replace(/_/g, ' ').trim();
  } catch {
    return '';
  }
}

export interface SefariaInAppLinkProps {
  sefariaRef?: string | null | undefined;
  sourceUrl?: string | null | undefined;
  label: string;
  titleKa?: string | undefined;
  titleHe?: string | undefined;
  sourceKindLabelKa?: string | undefined;
  contextSnippetHe?: string | undefined;
  origin?: DafSefariaDrawerRequest['origin'];
  className?: string | undefined;
  buttonClassName?: string | undefined;
  externalClassName?: string | undefined;
  externalAriaLabel?: string | undefined;
  externalTitle?: string | undefined;
  dataTestId?: string | undefined;
  externalDataTestId?: string | undefined;
  showPrimaryIcon?: boolean | undefined;
  onBeforeOpen?: (() => void) | undefined;
}

/**
 * Primary action opens the in-app Sefaria slide-up drawer (DafSefariaSlideUpDrawer).
 * A compact secondary external link icon preserves direct HTTPS access to sefaria.org.
 */
export const SefariaInAppLink: React.FC<SefariaInAppLinkProps> = ({
  sefariaRef,
  sourceUrl,
  label,
  titleKa,
  titleHe,
  sourceKindLabelKa,
  contextSnippetHe,
  origin = 'daf',
  className = '',
  buttonClassName = '',
  externalClassName = '',
  externalAriaLabel,
  externalTitle,
  dataTestId,
  externalDataTestId,
  showPrimaryIcon = true,
  onBeforeOpen,
}) => {
  const safeHref = safeHttpsSefariaUrl(sourceUrl);
  const resolvedRef = (sefariaRef || '').trim() || extractSefariaRefFromUrl(safeHref);
  const hasSpecificHref = safeHref !== 'https://www.sefaria.org';
  const fallbackExternalLabel =
    externalAriaLabel || `${label} (sefaria.org)`;

  const handleOpenInApp = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!resolvedRef) return;
    onBeforeOpen?.();
    dispatchOpenDafSefariaDrawer({
      ref: resolvedRef,
      origin,
      ...(titleKa ? { titleKa } : {}),
      ...(titleHe ? { titleHe } : {}),
      ...(sourceKindLabelKa ? { sourceKindLabelKa } : {}),
      ...(contextSnippetHe ? { contextSnippetHe } : {}),
    });
  };

  return (
    <span className={`inline-flex items-center gap-1 shrink-0 ${className}`}>
      <button
        type="button"
        onClick={handleOpenInApp}
        disabled={!resolvedRef}
        data-testid={dataTestId}
        data-sefaria-inapp-trigger="true"
        data-sefaria-ref={resolvedRef || undefined}
        className={`inline-flex min-h-[34px] items-center gap-1 font-medium text-[var(--study-accent)] hover:underline transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${buttonClassName}`}
      >
        {showPrimaryIcon && <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <span>{label}</span>
      </button>

      {hasSpecificHref && (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={fallbackExternalLabel}
          title={externalTitle || fallbackExternalLabel}
          data-testid={externalDataTestId}
          data-sefaria-external-link="true"
          onClick={(e) => e.stopPropagation()}
          className={`inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-md text-muted-foreground/80 hover:text-foreground hover:bg-muted/60 transition-colors shrink-0 ${externalClassName}`}
        >
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
      )}
    </span>
  );
};
