// @ts-nocheck
import React, { useEffect, useMemo, useRef } from 'react';
import { SefariaAudioLanguage } from '../utils/sefariaAudioStorage';
import { prepareTextForSpeech } from '../utils/sefariaTtsEngine';

interface SefariaAudioHighlightTextProps {
  text: string;
  lang: SefariaAudioLanguage;
  active: boolean;
  isPlaying: boolean;
  activeWordIndex: number;
  activeSentenceIndex: number;
  highlightWord: boolean;
  highlightSentence: boolean;
  autoScroll: boolean;
  spokenText?: string;
  isDarkTheme?: boolean;
}

interface DisplaySegment {
  text: string;
  isWord: boolean;
  wordIndex: number;
  sentenceIndex: number;
}

function buildDisplaySegments(
  displayText: string,
  lang: SefariaAudioLanguage,
  spokenText?: string,
): DisplaySegment[] {
  if (!displayText) return [];
  const rawParts =
    lang === 'he'
      ? displayText.match(/(\s+|\u05BE|[^\s\u05BE]+)/g) || []
      : displayText.match(/(\s+|[^\s]+)/g) || [];

  const segments: DisplaySegment[] = [];
  let wordIdx = 0;
  let sentenceIdx = 0;

  for (const part of rawParts) {
    const isSpace = /^\s+$/.test(part) || part === '\u05BE';
    const hasLetters = /[\u10A0-\u10FF\u0590-\u05FFA-Za-z0-9]/.test(part);
    const isWord = !isSpace && hasLetters;

    segments.push({
      text: part,
      isWord,
      wordIndex: isWord ? wordIdx++ : -1,
      sentenceIndex: sentenceIdx,
    });

    if (!isSpace && /[.!?׃;\u05C3]$/.test(part)) {
      sentenceIdx += 1;
    }
  }

  // If only a selected excerpt is being read inside a longer paragraph, align offset to first matching words
  if (spokenText && spokenText.trim()) {
    const spokenWords = spokenText.trim().split(/\s+/).filter(Boolean);
    const dispWords = segments.filter((s) => s.isWord);
    if (spokenWords.length > 0 && spokenWords.length + 1 < dispWords.length) {
      const targetNorm = prepareTextForSpeech(spokenWords[0], lang).replace(/[\u0591-\u05C7]/g, '');
      const targetSecond = spokenWords[1]
        ? prepareTextForSpeech(spokenWords[1], lang).replace(/[\u0591-\u05C7]/g, '')
        : '';

      let matchStartWordPos = -1;
      for (let i = 0; i < dispWords.length; i += 1) {
        const wNorm = prepareTextForSpeech(dispWords[i].text, lang).replace(/[\u0591-\u05C7]/g, '');
        if (wNorm === targetNorm) {
          if (!targetSecond) {
            matchStartWordPos = i;
            break;
          }
          const nextNorm = dispWords[i + 1]
            ? prepareTextForSpeech(dispWords[i + 1].text, lang).replace(/[\u0591-\u05C7]/g, '')
            : '';
          if (nextNorm === targetSecond) {
            matchStartWordPos = i;
            break;
          }
        }
      }

      if (matchStartWordPos > 0) {
        const startSentence = dispWords[matchStartWordPos].sentenceIndex;
        const endExclusive = matchStartWordPos + spokenWords.length;
        return segments.map((seg) => {
          if (!seg.isWord) {
            return { ...seg, sentenceIndex: -1 };
          }
          if (seg.wordIndex >= matchStartWordPos && seg.wordIndex < endExclusive) {
            return {
              ...seg,
              wordIndex: seg.wordIndex - matchStartWordPos,
              sentenceIndex: Math.max(0, seg.sentenceIndex - startSentence),
            };
          }
          return { ...seg, wordIndex: -1, sentenceIndex: -1 };
        });
      }
    }
  }

  return segments;
}

export const SefariaAudioHighlightText: React.FC<SefariaAudioHighlightTextProps> = ({
  text,
  lang,
  active,
  isPlaying,
  activeWordIndex,
  activeSentenceIndex,
  highlightWord,
  highlightSentence,
  autoScroll,
  spokenText,
  isDarkTheme = false,
}) => {
  const activeWordRef = useRef<HTMLSpanElement | null>(null);

  const segments = useMemo(() => {
    if (!active) return null;
    return buildDisplaySegments(text, lang, spokenText);
  }, [active, text, lang, spokenText]);

  useEffect(() => {
    if (!active || !autoScroll || !isPlaying || activeWordIndex < 0) return;
    const el = activeWordRef.current;
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    const rect = el.getBoundingClientRect();
    const vh = typeof window !== 'undefined' ? window.innerHeight || 800 : 800;
    // Scroll gently only if active word moves outside safe reading band above the floating player
    if (rect.top < 84 || rect.bottom > vh - 190) {
      const reduced =
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({
          behavior: reduced ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      }
    }
  }, [active, autoScroll, isPlaying, activeWordIndex]);

  if (!active || !segments) {
    return <>{text}</>;
  }

  return (
    <>
      {segments.map((seg, i) => {
        const isCurrentWord = highlightWord && seg.isWord && seg.wordIndex === activeWordIndex;
        const isCurrentSentence =
          highlightSentence &&
          seg.sentenceIndex >= 0 &&
          seg.sentenceIndex === activeSentenceIndex;

        if (isCurrentWord) {
          return (
            <span
              key={i}
              ref={activeWordRef}
              data-sefaria-tts-active-word="true"
              className={`inline rounded-md px-1 py-[1px] border transition-colors duration-150 ${
                isDarkTheme
                  ? 'border-amber-400 bg-amber-600/25 text-white shadow-[0_0_12px_rgba(232,190,90,0.65)]'
                  : 'border-amber-500 bg-amber-600/20 text-[#072646] shadow-[0_0_10px_rgba(212,164,74,0.45)]'
              }`}
            >
              {seg.text}
            </span>
          );
        }

        if (isCurrentSentence) {
          return (
            <span
              key={i}
              data-sefaria-tts-active-sentence="true"
              className={
                isDarkTheme
                  ? 'bg-amber-400/12 rounded-[3px] transition-colors duration-200'
                  : 'bg-amber-600/10 rounded-[3px] transition-colors duration-200'
              }
            >
              {seg.text}
            </span>
          );
        }

        return <React.Fragment key={i}>{seg.text}</React.Fragment>;
      })}
    </>
  );
};
