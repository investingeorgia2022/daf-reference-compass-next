import React, { useEffect, useState } from 'react';
import { ChevronUp, Languages, Loader2, RotateCcw } from 'lucide-react';
import { translateTextToLangLive } from '../talmud/utils/georgianTranslator';
import type { UILang } from '../talmud/utils/i18n';

export type InlineTranslateTargetLang = 'ka' | 'he' | 'en' | 'ru' | 'fr' | 'es' | 'de';

const LANGUAGE_LABELS: Record<InlineTranslateTargetLang, string> = {
  ka: 'ქართული',
  he: 'עברית',
  en: 'English',
  ru: 'Русский',
  fr: 'Français',
  es: 'Español',
  de: 'Deutsch',
};

const TARGET_LANG_OPTIONS: InlineTranslateTargetLang[] = ['ka', 'he', 'en', 'ru', 'fr', 'es', 'de'];

const inlineTranslationCache = new Map<string, string>();

const UI_COPY: Record<
  'ka' | 'he' | 'en',
  {
    translate: string;
    translating: string;
    hide: string;
    show: string;
    retry: string;
    error: string;
    labelPrefix: string;
    selectLanguage: string;
  }
> = {
  ka: {
    translate: 'თარგმნა',
    translating: 'ითარგმნება…',
    hide: 'თარგმანის დამალვა',
    show: 'თარგმანის ჩვენება',
    retry: 'თავიდან ცდა',
    error: 'თარგმნა ვერ მოხერხდა.',
    labelPrefix: 'თარგმანი',
    selectLanguage: 'თარგმანის ენა',
  },
  he: {
    translate: 'תרגם',
    translating: 'מתרגם…',
    hide: 'הסתר תרגום',
    show: 'הצג תרגום',
    retry: 'נסה שוב',
    error: 'התרגום נכשל.',
    labelPrefix: 'תרגום',
    selectLanguage: 'שפת תרגום',
  },
  en: {
    translate: 'Translate',
    translating: 'Translating…',
    hide: 'Hide translation',
    show: 'Show translation',
    retry: 'Retry',
    error: 'Translation failed.',
    labelPrefix: 'Translation',
    selectLanguage: 'Translation language',
  },
};

function normalizeTargetLang(raw?: string): InlineTranslateTargetLang {
  if (raw === 'he' || raw === 'en' || raw === 'ru' || raw === 'fr' || raw === 'es' || raw === 'de') {
    return raw;
  }
  return 'ka';
}

export interface InlineHebrewTranslatorProps {
  text: string;
  uiLang?: 'ka' | 'he' | 'en' | undefined;
  defaultTargetLang?: InlineTranslateTargetLang | undefined;
  className?: string | undefined;
  compact?: boolean | undefined;
  testIdPrefix?: string | undefined;
  fallbackEnglishText?: string | undefined;
}

/**
 * Shared inline translation control placed directly on Hebrew text blocks.
 * Keeps original Hebrew untouched above and toggles the translated text below.
 */
export const InlineHebrewTranslator: React.FC<InlineHebrewTranslatorProps> = ({
  text,
  uiLang = 'ka',
  defaultTargetLang,
  className = '',
  compact = false,
  testIdPrefix = 'inline-he-translate',
  fallbackEnglishText,
}) => {
  const copy = UI_COPY[uiLang] ?? UI_COPY.ka;
  const resolvedDefault = normalizeTargetLang(defaultTargetLang ?? uiLang);
  const [targetLang, setTargetLang] = useState<InlineTranslateTargetLang>(resolvedDefault);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [translatedText, setTranslatedText] = useState<string>('');
  const [visible, setVisible] = useState<boolean>(false);

  const sourceTrimmed = (text || '').trim();

  useEffect(() => {
    setTargetLang(resolvedDefault);
  }, [resolvedDefault]);

  useEffect(() => {
    setStatus('idle');
    setTranslatedText('');
    setVisible(false);
  }, [sourceTrimmed]);

  if (!sourceTrimmed) return null;

  const runTranslate = async (langToUse: InlineTranslateTargetLang) => {
    const cacheKey = `${langToUse}:${sourceTrimmed.slice(0, 600)}`;
    const cached = inlineTranslationCache.get(cacheKey);
    if (cached) {
      setTranslatedText(cached);
      setStatus('ready');
      setVisible(true);
      return;
    }

    setStatus('loading');
    setVisible(true);
    try {
      const sourceForApi =
        langToUse === 'en' && fallbackEnglishText?.trim()
          ? fallbackEnglishText.trim()
          : sourceTrimmed;
      const result = await translateTextToLangLive(
        sourceForApi,
        langToUse as UILang,
        langToUse === 'en' && fallbackEnglishText?.trim() ? 'en' : 'iw',
      );
      const cleaned = (result || '').trim();
      if (!cleaned) {
        throw new Error('empty_translation');
      }
      inlineTranslationCache.set(cacheKey, cleaned);
      setTranslatedText(cleaned);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  };

  const handlePrimaryClick = () => {
    if (status === 'ready' && visible) {
      setVisible(false);
      return;
    }
    if (status === 'ready' && !visible && translatedText) {
      setVisible(true);
      return;
    }
    void runTranslate(targetLang);
  };

  const handleLanguageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextLang = normalizeTargetLang(e.target.value);
    setTargetLang(nextLang);
    setTranslatedText('');
    if (visible || status === 'ready' || status === 'error') {
      void runTranslate(nextLang);
    } else {
      setStatus('idle');
    }
  };

  const isRtlTarget = targetLang === 'he';

  return (
    <div className={`space-y-2 ${className}`} data-testid={`${testIdPrefix}-wrap`}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handlePrimaryClick}
          disabled={status === 'loading'}
          data-testid={`${testIdPrefix}-btn`}
          className={`inline-flex ${
            compact ? 'min-h-[30px] px-2.5 text-[11px]' : 'min-h-[34px] px-3 text-xs'
          } items-center gap-1.5 rounded-md border border-border/80 bg-card/70 font-medium text-foreground/90 hover:border-[var(--study-accent)]/60 hover:text-[var(--study-accent)] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60`}
        >
          {status === 'loading' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : status === 'ready' && visible ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {status === 'loading'
              ? copy.translating
              : status === 'ready' && visible
                ? copy.hide
                : status === 'ready'
                  ? copy.show
                  : copy.translate}
          </span>
        </button>

        <select
          aria-label={copy.selectLanguage}
          value={targetLang}
          onChange={handleLanguageChange}
          data-testid={`${testIdPrefix}-lang-select`}
          className={`${
            compact ? 'min-h-[30px] px-2 text-[11px]' : 'min-h-[34px] px-2.5 text-xs'
          } rounded-md border border-border/80 bg-background text-foreground/90 focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer shrink-0`}
        >
          {TARGET_LANG_OPTIONS.map((code) => (
            <option key={code} value={code}>
              {LANGUAGE_LABELS[code]}
            </option>
          ))}
        </select>
      </div>

      {visible && status === 'ready' && translatedText && (
        <div
          dir={isRtlTarget ? 'rtl' : 'ltr'}
          lang={targetLang}
          data-testid={`${testIdPrefix}-result`}
          className="rounded-lg border border-border/70 bg-muted/35 p-2.5 space-y-1 text-xs leading-relaxed text-foreground/92"
        >
          <p className="text-[10.5px] font-medium text-muted-foreground">
            {copy.labelPrefix} · {LANGUAGE_LABELS[targetLang]}
          </p>
          <p className="whitespace-pre-wrap">{translatedText}</p>
        </div>
      )}

      {visible && status === 'error' && (
        <div
          role="alert"
          data-testid={`${testIdPrefix}-error`}
          className="flex flex-wrap items-center gap-2 text-[11px] text-destructive"
        >
          <span>{copy.error}</span>
          <button
            type="button"
            onClick={() => void runTranslate(targetLang)}
            className="inline-flex items-center gap-1 font-medium underline underline-offset-2 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{copy.retry}</span>
          </button>
        </div>
      )}
    </div>
  );
};
