import { useCallback, useEffect, useRef, useState } from 'react';
import type { TorahAiLang } from './torahAiTypes';

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev?: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

export interface TorahVoiceState {
  sttSupported: boolean;
  ttsSupported: boolean;
  isListening: boolean;
  speakingMessageId: string | null;
  speakingLang: TorahAiLang | null;
  loadingMessageId: string | null;
  voiceError: string | null;
  toggleListening: (onTranscript: (text: string) => void) => void;
  stopListening: () => void;
  speakMessage: (messageId: string, text: string, langOverride?: TorahAiLang) => void;
  stopSpeaking: () => void;
}

function langToBcp47(lang: TorahAiLang): string {
  if (lang === 'he') return 'he-IL';
  if (lang === 'en') return 'en-US';
  return 'ka-GE';
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function hasSpeechSynthesis(): boolean {
  return typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
}

function selectBestVoice(targetLang: TorahAiLang): SpeechSynthesisVoice | null {
  if (!hasSpeechSynthesis() || typeof window.speechSynthesis.getVoices !== 'function') {
    return null;
  }
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;
  const full = langToBcp47(targetLang).toLowerCase();
  const prefix = targetLang.toLowerCase();
  const exact = voices.find((v) => (v.lang || '').toLowerCase() === full);
  if (exact) return exact;
  const partial = voices.find(
    (v) =>
      (v.lang || '').toLowerCase().startsWith(`${prefix}-`) ||
      (v.lang || '').toLowerCase() === prefix,
  );
  return partial ?? null;
}

function stripForSpeech(raw: string): string {
  return raw
    .replace(/\[\d+\]/g, '')
    .replace(/\[S\d+\]/gi, '')
    .replace(/[*_`#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1900);
}

/**
 * Provides voice input (STT) and multi-language audio read-aloud (Georgian, Hebrew, English).
 * For read-aloud, attempts the existing `/api/talmud/tts` Gemini TTS route first for reliable
 * Georgian & Hebrew pronunciation, then gracefully falls back to browser Web Speech API.
 */
export function useTorahVoice(
  lang: TorahAiLang,
  messages: { sttUnsupported: string; ttsUnsupported: string },
  onNotify: (msg: string) => void,
): TorahVoiceState {
  const [sttSupported, setSttSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [speakingLang, setSpeakingLang] = useState<TorahAiLang | null>(null);
  const [loadingMessageId, setLoadingMessageId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  const cleanupAudio = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.src = '';
      } catch {
        // Ignore teardown errors
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      try {
        URL.revokeObjectURL(audioUrlRef.current);
      } catch {
        // Ignore revoke errors
      }
      audioUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    setSttSupported(Boolean(getSpeechRecognitionCtor()));
    setTtsSupported(hasSpeechSynthesis() || typeof Audio !== 'undefined');
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore teardown errors
      }
      cleanupAudio();
      if (hasSpeechSynthesis()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, [cleanupAudio]);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop error
    }
    recognitionRef.current = null;
    setIsListening(false);
  }, []);

  const toggleListening = useCallback(
    (onTranscript: (text: string) => void) => {
      if (isListening) {
        stopListening();
        return;
      }
      const SpeechCtor = getSpeechRecognitionCtor();
      if (!SpeechCtor) {
        setVoiceError(messages.sttUnsupported);
        onNotify(messages.sttUnsupported);
        return;
      }
      try {
        setVoiceError(null);
        const rec = new SpeechCtor();
        rec.lang = langToBcp47(lang);
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (ev) => {
          const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
          if (transcript) onTranscript(transcript);
        };
        rec.onerror = (ev) => {
          setIsListening(false);
          const errCode = ev?.error || 'recognition_error';
          setVoiceError(errCode);
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            onNotify(messages.sttUnsupported);
          }
        };
        rec.onend = () => {
          setIsListening(false);
          recognitionRef.current = null;
        };
        recognitionRef.current = rec;
        setIsListening(true);
        rec.start();
      } catch {
        setIsListening(false);
        setVoiceError(messages.sttUnsupported);
        onNotify(messages.sttUnsupported);
      }
    },
    [isListening, lang, messages.sttUnsupported, onNotify, stopListening],
  );

  const stopSpeaking = useCallback(() => {
    cleanupAudio();
    if (hasSpeechSynthesis()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    setLoadingMessageId(null);
    setSpeakingMessageId(null);
    setSpeakingLang(null);
  }, [cleanupAudio]);

  const speakWithBrowserFallback = useCallback(
    (messageId: string, cleanText: string, targetLang: TorahAiLang): boolean => {
      if (!hasSpeechSynthesis() || typeof SpeechSynthesisUtterance === 'undefined') {
        return false;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = langToBcp47(targetLang);
        const matchedVoice = selectBestVoice(targetLang);
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
        utterance.onend = () => {
          setSpeakingMessageId((cur) => {
            if (cur === messageId) {
              setSpeakingLang(null);
              return null;
            }
            return cur;
          });
        };
        utterance.onerror = () => {
          setSpeakingMessageId((cur) => {
            if (cur === messageId) {
              setSpeakingLang(null);
              return null;
            }
            return cur;
          });
        };
        setLoadingMessageId(null);
        setSpeakingMessageId(messageId);
        setSpeakingLang(targetLang);
        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  const speakMessage = useCallback(
    (messageId: string, text: string, langOverride?: TorahAiLang) => {
      const targetLang = langOverride ?? lang;
      if (
        (speakingMessageId === messageId || loadingMessageId === messageId) &&
        speakingLang === targetLang
      ) {
        stopSpeaking();
        return;
      }
      const clean = stripForSpeech(text);
      if (!clean) return;

      stopSpeaking();
      setVoiceError(null);

      // In test/SSR environments without global Audio or fetch, fall back directly to Web Speech API
      const canUseCloudTts =
        typeof window !== 'undefined' &&
        typeof fetch === 'function' &&
        typeof Audio !== 'undefined' &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function';

      if (!canUseCloudTts) {
        const ok = speakWithBrowserFallback(messageId, clean, targetLang);
        if (!ok) {
          setVoiceError(messages.ttsUnsupported);
          onNotify(messages.ttsUnsupported);
        }
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setLoadingMessageId(messageId);
      setSpeakingLang(targetLang);

      void (async () => {
        try {
          const res = await fetch('/api/talmud/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'sefaria',
              lang: targetLang,
              text: clean,
              voice: targetLang === 'he' ? 'Charon' : 'Kore',
              quality: 'standard',
            }),
            signal: controller.signal,
          });
          if (!res.ok) {
            throw new Error(`tts_http_${res.status}`);
          }
          const blob = await res.blob();
          if (controller.signal.aborted || blob.size === 0) return;

          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audioRef.current = audio;

          audio.onended = () => {
            cleanupAudio();
            setSpeakingMessageId((cur) => {
              if (cur === messageId) {
                setSpeakingLang(null);
                return null;
              }
              return cur;
            });
          };
          audio.onerror = () => {
            cleanupAudio();
            const fellBack = speakWithBrowserFallback(messageId, clean, targetLang);
            if (!fellBack) {
              setSpeakingMessageId(null);
              setSpeakingLang(null);
              setVoiceError(messages.ttsUnsupported);
              onNotify(messages.ttsUnsupported);
            }
          };

          setLoadingMessageId(null);
          setSpeakingMessageId(messageId);
          setSpeakingLang(targetLang);
          await audio.play();
        } catch {
          if (controller.signal.aborted) return;
          cleanupAudio();
          setLoadingMessageId(null);
          const fellBack = speakWithBrowserFallback(messageId, clean, targetLang);
          if (!fellBack) {
            setSpeakingMessageId(null);
            setSpeakingLang(null);
            setVoiceError(messages.ttsUnsupported);
            onNotify(messages.ttsUnsupported);
          }
        }
      })();
    },
    [
      cleanupAudio,
      lang,
      loadingMessageId,
      messages.ttsUnsupported,
      onNotify,
      speakWithBrowserFallback,
      speakingLang,
      speakingMessageId,
      stopSpeaking,
    ],
  );

  return {
    sttSupported,
    ttsSupported,
    isListening,
    speakingMessageId,
    speakingLang,
    loadingMessageId,
    voiceError,
    toggleListening,
    stopListening,
    speakMessage,
    stopSpeaking,
  };
}
