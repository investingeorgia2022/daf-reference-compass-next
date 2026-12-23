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
  voiceError: string | null;
  toggleListening: (onTranscript: (text: string) => void) => void;
  stopListening: () => void;
  speakMessage: (messageId: string, text: string) => void;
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

export function useTorahVoice(
  lang: TorahAiLang,
  messages: { sttUnsupported: string; ttsUnsupported: string },
  onNotify: (msg: string) => void,
): TorahVoiceState {
  const [sttSupported, setSttSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    setSttSupported(Boolean(getSpeechRecognitionCtor()));
    setTtsSupported(hasSpeechSynthesis());
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore teardown errors
      }
      if (hasSpeechSynthesis()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  }, []);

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
    if (hasSpeechSynthesis()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    setSpeakingMessageId(null);
  }, []);

  const speakMessage = useCallback(
    (messageId: string, text: string) => {
      if (speakingMessageId === messageId) {
        stopSpeaking();
        return;
      }
      if (!hasSpeechSynthesis() || typeof SpeechSynthesisUtterance === 'undefined') {
        setVoiceError(messages.ttsUnsupported);
        onNotify(messages.ttsUnsupported);
        return;
      }
      const clean = text.trim();
      if (!clean) return;
      try {
        setVoiceError(null);
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(clean.slice(0, 3000));
        utterance.lang = langToBcp47(lang);
        utterance.onend = () => setSpeakingMessageId((cur) => (cur === messageId ? null : cur));
        utterance.onerror = () => setSpeakingMessageId((cur) => (cur === messageId ? null : cur));
        setSpeakingMessageId(messageId);
        window.speechSynthesis.speak(utterance);
      } catch {
        setSpeakingMessageId(null);
        setVoiceError(messages.ttsUnsupported);
        onNotify(messages.ttsUnsupported);
      }
    },
    [lang, messages.ttsUnsupported, onNotify, speakingMessageId, stopSpeaking],
  );

  return {
    sttSupported,
    ttsSupported,
    isListening,
    speakingMessageId,
    voiceError,
    toggleListening,
    stopListening,
    speakMessage,
    stopSpeaking,
  };
}
