import React, { useState } from 'react';
import { SlidingPillTabs } from './SlidingPillTabs';
import { VoiceFeedback, VoiceInputControl } from './VoiceInputButton';
import type { UseVoiceInputResult } from '../hooks/useVoiceInput';
import {
  detectNonEnglishScript,
  detectScriptLanguageCode,
  getLanguageLabel,
  translateToEnglish,
} from '../services/ai';
import { useLanguage } from '../i18n/LanguageContext';

export interface TranslatableFieldState {
  original: string;
  translated: string;
  confirmed: boolean;
  source: 'gemini' | 'offline-fallback' | null;
  voiceLang: string | null;
}

export function createEmptyTranslatableField(): TranslatableFieldState {
  return {
    original: '',
    translated: '',
    confirmed: false,
    source: null,
    voiceLang: null,
  };
}

export function fieldRequiresTranslation(
  state: TranslatableFieldState,
  activeLangCode: string
): boolean {
  if (!state.original.trim()) return false;
  if (detectNonEnglishScript(state.original)) return true;
  if (state.voiceLang && state.voiceLang !== 'en') return true;
  if (activeLangCode && activeLangCode !== 'en') return true;
  return false;
}

export function getEffectiveFieldEnglish(
  state: TranslatableFieldState,
  activeLangCode: string
): string {
  return fieldRequiresTranslation(state, activeLangCode)
    ? state.translated.trim() || state.original.trim()
    : state.original.trim();
}

interface TranslatableFieldProps {
  id: string;
  label: string;
  placeholder?: string;
  rows?: number;
  multiline?: boolean;
  state: TranslatableFieldState;
  activeLangCode: string;
  onChange: (next: TranslatableFieldState) => void;
  voice?: UseVoiceInputResult;
  onConfirmedToast?: () => void;
}

export function TranslatableField({
  id,
  label,
  placeholder,
  rows = 4,
  multiline = true,
  state,
  activeLangCode,
  onChange,
  voice,
  onConfirmedToast,
}: TranslatableFieldProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'original' | 'translate'>('original');
  const [isTranslating, setIsTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsTranslation = fieldRequiresTranslation(state, activeLangCode);
  const detectedLang =
    state.voiceLang && state.voiceLang !== 'en'
      ? state.voiceLang
      : detectScriptLanguageCode(state.original, activeLangCode);
  const langInfo = getLanguageLabel(detectedLang);
  const voiceEnglishReady = Boolean(
    state.voiceLang === 'en' && !detectNonEnglishScript(state.original) && state.original.trim()
  );

  const runTranslate = async () => {
    if (!state.original.trim()) return;
    setIsTranslating(true);
    setError(null);
    try {
      const res = await translateToEnglish(state.original, detectedLang);
      onChange({
        ...state,
        translated: res.translatedText,
        source: res.source,
        confirmed: false,
      });
    } catch {
      setError('Translation temporarily unavailable. You can edit the English text manually below.');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleTabSwitch = (nextTab: string) => {
    const target = nextTab === 'translate' ? 'translate' : 'original';
    setTab(target);
    if (target === 'translate' && state.original.trim() && !state.translated.trim() && !isTranslating) {
      void runTranslate();
    }
  };

  const handleOriginalEdit = (value: string) => {
    // Editing original ALWAYS resets translationConfirmed so stale translations cannot be sent
    onChange({
      ...state,
      original: value,
      confirmed: false,
      ...(value.trim() ? {} : { translated: '', source: null, voiceLang: null }),
    });
    setError(null);
  };

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="font-title text-title-md text-dark-on-surface">
          {label}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <SlidingPillTabs
            size="sm"
            ariaLabel={`${label} language view`}
            activeId={tab}
            onChange={handleTabSwitch}
            items={[
              { id: 'original', label: t('tr.originalTab') },
              {
                id: 'translate',
                label: t('tr.translateTab'),
                icon: 'translate',
                accent: needsTranslation && !state.confirmed,
              },
            ]}
          />
          {voice && tab === 'original' && <VoiceInputControl voice={voice} />}
        </div>
      </div>

      {tab === 'original' ? (
        <div className="flex flex-col gap-1.5">
          {multiline ? (
            <textarea
              id={id}
              rows={rows}
              value={state.original}
              onChange={(e) => handleOriginalEdit(e.target.value)}
              placeholder={placeholder}
              className="w-full p-gutter-md rounded-sm bg-dark-card text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none"
            />
          ) : (
            <input
              id={id}
              type="text"
              value={state.original}
              onChange={(e) => handleOriginalEdit(e.target.value)}
              placeholder={placeholder}
              className="w-full min-h-11 px-3 rounded-sm bg-dark-card text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none"
            />
          )}
          {voice && <VoiceFeedback voice={voice} />}
          {voiceEnglishReady && !needsTranslation && (
            <div className="inline-flex items-center gap-1.5 w-fit px-2.5 py-1 rounded-full bg-safe-surface/50 border border-safe/60 font-mono text-[11px] text-safe uppercase">
              <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                mic
              </span>
              <span>{t('tr.voiceReady')}</span>
            </div>
          )}
          {needsTranslation && !state.confirmed && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm bg-dark-elevated border border-primary/50">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-primary uppercase">
                <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                  translate
                </span>
                <span>
                  {t('tr.requiredBadge')} ({langInfo.native})
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleTabSwitch('translate')}
                className="font-mono text-[11px] text-primary underline hover:opacity-80"
              >
                {t('tr.translateBtn')} →
              </button>
            </div>
          )}
          {needsTranslation && state.confirmed && (
            <div className="inline-flex items-center gap-1.5 w-fit px-2.5 py-1 rounded-sm bg-safe-surface/40 border border-safe font-mono text-[11px] text-safe uppercase">
              <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                verified
              </span>
              <span>{t('tr.confirmedBadge')}</span>
            </div>
          )}
        </div>
      ) : (
        <div
          className={`p-gutter-md rounded-sm border flex flex-col gap-gutter-sm transition-colors duration-200 ${
            state.confirmed
              ? 'border-safe bg-safe-surface/40'
              : 'border-primary/50 bg-dark-elevated'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-sm bg-dark-card border border-dark-outline font-mono text-[10px] text-dark-on-card uppercase">
                {langInfo.native} ({langInfo.code.toUpperCase()}) → EN
              </span>
              {state.source === 'offline-fallback' && state.translated.trim() && (
                <span className="font-mono text-[10px] text-warn uppercase">
                  {t('tr.offlineNote')}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void runTranslate()}
              disabled={isTranslating || !state.original.trim()}
              className="inline-flex items-center gap-1 min-h-8 px-3 rounded-sm bg-primary text-on-primary font-mono text-[11px] hover:bg-lime-soft disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                {isTranslating ? 'progress_activity' : 'refresh'}
              </span>
              <span>
                {isTranslating
                  ? t('tr.translating')
                  : state.translated.trim()
                  ? t('tr.retranslate')
                  : t('tr.translateBtn')}
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${id}-en`}
              className="font-mono text-[11px] text-primary uppercase"
            >
              {t('tr.englishLabel')}
            </label>
            <textarea
              id={`${id}-en`}
              rows={Math.max(2, multiline ? rows : 2)}
              value={state.translated}
              onChange={(e) =>
                onChange({
                  ...state,
                  translated: e.target.value,
                  confirmed: false,
                })
              }
              placeholder={t('tr.englishPlaceholder')}
              className="w-full p-gutter-sm rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-sm text-dark-muted">
              {state.confirmed ? t('tr.readyHelper') : state.translated.trim() ? t('tr.confirmHelper') : t('tr.helper')}
            </span>

            <button
              type="button"
              disabled={!state.translated.trim()}
              onClick={() => {
                onChange({ ...state, confirmed: true });
                onConfirmedToast?.();
              }}
              className={`inline-flex items-center gap-1.5 min-h-10 px-4 rounded-sm font-label text-label-md transition-colors disabled:opacity-50 ${
                state.confirmed
                  ? 'bg-safe text-on-safe'
                  : 'bg-primary text-on-primary hover:bg-lime-soft'
              }`}
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {state.confirmed ? 'check_circle' : 'verified'}
              </span>
              <span>{state.confirmed ? t('tr.confirmedBtn') : t('tr.confirmBtn')}</span>
            </button>
          </div>

          {error && (
            <p className="font-mono text-[11px] text-warn" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
