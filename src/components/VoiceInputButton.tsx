import React from 'react';
import type { UseVoiceInputResult } from '../hooks/useVoiceInput';

interface VoiceInputControlProps {
  voice: UseVoiceInputResult;
  disabled?: boolean;
  label?: string;
}

/**
 * Architectural mic button wired directly to the shared useVoiceInput hook.
 * Shows clear Idle, Listening (pulsing border + mono status), and Stop states.
 */
export function VoiceInputControl({
  voice,
  disabled = false,
  label = 'Start voice input',
}: VoiceInputControlProps) {
  const { isListening, toggleListening, speechLocale } = voice;

  return (
    <button
      type="button"
      onClick={toggleListening}
      disabled={disabled}
      aria-pressed={isListening}
      aria-label={isListening ? 'Stop voice input' : label}
      title={`${isListening ? 'Stop listening' : label} (${speechLocale})`}
      className={`inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full border font-mono text-mono-sm transition-all whitespace-nowrap ${
        isListening
          ? 'bg-danger-surface text-on-danger-surface border-danger ring-1 ring-primary animate-pulse'
          : 'bg-dark-elevated text-dark-on-elevated border-dark-outline hover:border-primary hover:text-primary'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span
        className={`material-symbols-outlined text-title-md ${
          isListening ? 'text-danger' : ''
        }`}
        aria-hidden="true"
      >
        {isListening ? 'stop_circle' : 'mic'}
      </span>
      <span className="hidden sm:inline">
        {isListening ? 'LISTENING... SPEAK NOW' : label}
      </span>
      <span className="sm:hidden">{isListening ? 'STOP' : 'MIC'}</span>
    </button>
  );
}

interface VoiceFeedbackProps {
  voice: UseVoiceInputResult;
}

/**
 * Live interim preview chip + granular error/unsupported message directly under inputs.
 */
export function VoiceFeedback({ voice }: VoiceFeedbackProps) {
  const { isListening, interimText, error, clearError, speechLocale } = voice;

  if (!isListening && !interimText && !error) return null;

  return (
    <div className="flex flex-col gap-1.5 pt-1">
      {isListening && (
        <div className="px-3 py-1.5 rounded-sm bg-dark-elevated border border-primary/50 flex flex-wrap items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-danger animate-ping shrink-0" aria-hidden="true" />
          <span className="font-mono text-[11px] text-primary uppercase">
            LISTENING ({speechLocale})...
          </span>
          <span className="font-body text-label-sm text-dark-on-surface italic">
            {interimText || 'Speak clearly into your microphone'}
          </span>
        </div>
      )}

      {error && (
        <div className="px-3 py-1.5 rounded-sm bg-warn-surface/80 border border-warn flex items-start justify-between gap-2">
          <span className="font-label text-label-sm text-on-warn-surface">{error}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss voice notice"
            className="font-mono text-[11px] text-on-warn-surface underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
