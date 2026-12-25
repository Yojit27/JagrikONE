import { useCallback, useEffect, useRef, useState } from 'react';

export const SPEECH_LOCALE_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  te: 'te-IN',
  ta: 'ta-IN',
  gu: 'gu-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  pa: 'pa-IN',
  or: 'or-IN',
  ur: 'ur-IN',
};

export function resolveSpeechLocale(langCode?: string): string {
  const key = (langCode || 'en').toLowerCase().slice(0, 2);
  return SPEECH_LOCALE_MAP[key] || 'en-IN';
}

interface UseVoiceInputOptions {
  languageCode?: string;
  currentText: string;
  onCommitText: (nextFullText: string) => void;
  onVoiceCommit?: (info: { locale: string; langCode: string; committedText: string }) => void;
  replaceMode?: boolean;
}

export interface UseVoiceInputResult {
  isSupported: boolean;
  isListening: boolean;
  interimText: string;
  error: string | null;
  speechLocale: string;
  toggleListening: () => void;
  stopListening: () => void;
  clearError: () => void;
}

function getSpeechRecognitionCtor(): (new () => any) | null {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export function useVoiceInput({
  languageCode = 'en',
  currentText,
  onCommitText,
  onVoiceCommit,
  replaceMode = false,
}: UseVoiceInputOptions): UseVoiceInputResult {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const baseTextRef = useRef('');
  const finalBufferRef = useRef('');
  const committedRef = useRef(false);
  const currentTextRef = useRef(currentText);
  const onCommitRef = useRef(onCommitText);
  const onVoiceCommitRef = useRef(onVoiceCommit);
  const replaceModeRef = useRef(replaceMode);
  const langCodeRef = useRef(languageCode);

  currentTextRef.current = currentText;
  onCommitRef.current = onCommitText;
  onVoiceCommitRef.current = onVoiceCommit;
  replaceModeRef.current = replaceMode;
  langCodeRef.current = (languageCode || 'en').toLowerCase().slice(0, 2);

  const isSupported = Boolean(getSpeechRecognitionCtor());
  const speechLocale = resolveSpeechLocale(languageCode);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop?.();
    } catch {
      try {
        recognitionRef.current?.abort?.();
      } catch {
        // ignore
      }
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    };
  }, []);

  const toggleListening = useCallback(() => {
    setError(null);

    if (isListening && recognitionRef.current) {
      stopListening();
      return;
    }

    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      setError(
        'Voice input is not supported in this browser (common in Firefox or older Safari). Try Chrome or Edge, or type your message.'
      );
      return;
    }

    // Abort any dangling instance safely
    try {
      recognitionRef.current?.abort?.();
    } catch {
      // ignore
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = speechLocale;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      baseTextRef.current = replaceModeRef.current ? '' : currentTextRef.current.trim();
      finalBufferRef.current = '';
      committedRef.current = false;
      setInterimText('');
      setIsListening(true);

      recognition.onresult = (event: any) => {
        let finalChunk = '';
        let interimChunk = '';

        const results = event?.results;
        if (!results) return;
        for (let i = 0; i < results.length; i++) {
          const res = results[i];
          const transcript = res?.[0]?.transcript || '';
          if (res.isFinal) {
            finalChunk += transcript;
          } else {
            interimChunk += transcript;
          }
        }

        const cleanFinal = finalChunk.trim();
        const cleanInterim = interimChunk.trim();
        finalBufferRef.current = cleanFinal;
        setInterimText(cleanInterim);

        // Commit cleanly ONLY when final result arrives (never double-append interim)
        if (cleanFinal && !committedRef.current) {
          const combined = baseTextRef.current
            ? `${baseTextRef.current} ${cleanFinal}`
            : cleanFinal;
          onCommitRef.current(combined);
          onVoiceCommitRef.current?.({
            locale: speechLocale,
            langCode: langCodeRef.current,
            committedText: cleanFinal,
          });
          committedRef.current = true;
        }
      };

      recognition.onerror = (event: any) => {
        const code = event?.error || '';
        setIsListening(false);
        setInterimText('');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setError(
            'Microphone permission was denied or blocked inside this preview frame. Allow mic access in your browser bar or open the app in a full tab.'
          );
        } else if (code === 'no-speech') {
          setError("Didn't catch anything — tap mic and try again.");
        } else if (code === 'audio-capture') {
          setError('No microphone found. Check your device audio settings or type instead.');
        } else if (code === 'aborted') {
          // User stopped or navigated away — stay quiet
        } else if (code === 'network') {
          setError('Speech service had a network hiccup. Check your connection and retry.');
        } else {
          setError('Could not capture voice right now. Tap mic to try again or type instead.');
        }
      };

      recognition.onend = () => {
        // Fallback commit if browser ended with buffered final text not yet pushed
        if (!committedRef.current && finalBufferRef.current) {
          const combined = baseTextRef.current
            ? `${baseTextRef.current} ${finalBufferRef.current}`
            : finalBufferRef.current;
          onCommitRef.current(combined);
          onVoiceCommitRef.current?.({
            locale: speechLocale,
            langCode: langCodeRef.current,
            committedText: finalBufferRef.current,
          });
          committedRef.current = true;
        }
        setIsListening(false);
        setInterimText('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setInterimText('');
      recognitionRef.current = null;
      setError('Voice recognition could not start. Please allow microphone access or type instead.');
    }
  }, [isListening, speechLocale, stopListening]);

  return {
    isSupported,
    isListening,
    interimText,
    error,
    speechLocale,
    toggleListening,
    stopListening,
    clearError,
  };
}
