import React from 'react';
import { getLanguageLabel } from '../services/ai';

interface TranslationGateCardProps {
  requiresTranslation: boolean;
  voiceEnglishReady: boolean;
  detectedLanguageCode: string;
  originalText: string;
  translatedText: string;
  translationConfirmed: boolean;
  translationSource: 'gemini' | 'offline-fallback' | null;
  isTranslating: boolean;
  error: string | null;
  onTranslate: () => void;
  onChangeTranslatedText: (nextText: string) => void;
  onConfirmTranslation: () => void;
}

export function TranslationGateCard({
  requiresTranslation,
  voiceEnglishReady,
  detectedLanguageCode,
  originalText,
  translatedText,
  translationConfirmed,
  translationSource,
  isTranslating,
  error,
  onTranslate,
  onChangeTranslatedText,
  onConfirmTranslation,
}: TranslationGateCardProps) {
  if (!requiresTranslation) {
    if (!voiceEnglishReady) return null;
    return (
      <div className="inline-flex items-center gap-1.5 w-fit px-2.5 py-1 rounded-full bg-safe-surface/50 border border-safe/60 font-mono text-[11px] text-safe uppercase">
        <span className="material-symbols-outlined text-label-md" aria-hidden="true">
          mic
        </span>
        <span>VOICE · ENGLISH READY</span>
      </div>
    );
  }

  const langInfo = getLanguageLabel(detectedLanguageCode);
  const hasTranslation = translatedText.trim().length > 0;

  return (
    <div
      className={`p-gutter-md rounded-sm border flex flex-col gap-gutter-sm transition-colors duration-200 ${
        translationConfirmed
          ? 'border-safe bg-safe-surface/40'
          : 'border-primary/50 bg-dark-elevated'
      }`}
    >
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {translationConfirmed ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-safe text-on-safe font-mono text-[11px] uppercase">
              <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                verified
              </span>
              <span>ENGLISH TRANSLATION CONFIRMED</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm bg-primary/15 border border-primary/50 text-primary font-mono text-[11px] uppercase">
              <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                translate
              </span>
              <span>TRANSLATION REQUIRED BEFORE DISPATCH</span>
            </span>
          )}

          <span className="px-2 py-0.5 rounded-sm bg-dark-card border border-dark-outline font-mono text-[10px] text-dark-on-card uppercase">
            SPOKEN: {langInfo.native} ({langInfo.code.toUpperCase()})
          </span>
        </div>

        {translationSource === 'offline-fallback' && hasTranslation && (
          <span className="font-mono text-[10px] text-warn uppercase">
            Offline demo translation · Review carefully
          </span>
        )}
      </div>

      {/* Read-only original spoken transcript */}
      <div className="p-2.5 rounded-sm bg-dark-surface/80 border border-dark-outline flex flex-col gap-1">
        <span className="font-mono text-[10px] text-dark-muted uppercase">
          Original spoken transcript (saved privately in My Reports / My Cases)
        </span>
        <p className="font-body text-body-md text-dark-on-surface whitespace-pre-wrap break-words">
          {originalText.trim() || 'Speak or type your description above first.'}
        </p>
      </div>

      {!hasTranslation ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-label text-label-sm text-dark-muted">
            Fixed terms (1930, NCRP, Chakshu, TRAI, RBI, SEBI), URLs, phone numbers, and ₹ amounts are preserved exactly.
          </p>
          <button
            type="button"
            onClick={onTranslate}
            disabled={isTranslating || !originalText.trim()}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              translate
            </span>
            <span>{isTranslating ? 'Translating...' : 'Translate to English'}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="translation-gate-english"
              className="font-mono text-[11px] text-primary uppercase"
            >
              ENGLISH VERSION FOR AUTHORITY DISPATCH
            </label>
            <button
              type="button"
              onClick={onTranslate}
              disabled={isTranslating}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-dark-on-card hover:text-primary disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                refresh
              </span>
              <span>{isTranslating ? 'Re-translating...' : 'Re-translate'}</span>
            </button>
          </div>

          <textarea
            id="translation-gate-english"
            rows={3}
            value={translatedText}
            onChange={(e) => onChangeTranslatedText(e.target.value)}
            placeholder="Review and refine the English translation used for authority dispatch..."
            className="w-full p-gutter-sm rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-sm text-dark-muted">
              {translationConfirmed
                ? 'Ready — this English version will be used for the authority draft and redacted summary.'
                : 'Review for accuracy (names, amounts, 1930/NCRP/Chakshu/RBI/TRAI/SEBI, phone numbers), then confirm.'}
            </span>

            <button
              type="button"
              onClick={onConfirmTranslation}
              className={`inline-flex items-center gap-1.5 min-h-10 px-4 py-2 rounded-sm font-label text-label-md transition-colors whitespace-nowrap ${
                translationConfirmed
                  ? 'bg-safe text-on-safe'
                  : 'bg-primary text-on-primary hover:bg-lime-soft'
              }`}
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {translationConfirmed ? 'check_circle' : 'verified'}
              </span>
              <span>
                {translationConfirmed ? 'English translation confirmed' : 'Confirm English translation'}
              </span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="font-mono text-[11px] text-warn" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
