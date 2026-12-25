import React, { useState } from 'react';
import { LANGUAGES } from '../data/i18n';
import { useLanguage } from '../i18n/LanguageContext';

interface LanguageModalProps {
  open: boolean;
  currentCode: string;
  onSelect: (code: string) => void;
  onClose: () => void;
}

export function LanguageModal({ open, currentCode, onSelect, onClose }: LanguageModalProps) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  if (!open) return null;
  const filtered = LANGUAGES.filter(
    (l) =>
      l.nativeName.toLowerCase().includes(query.toLowerCase()) ||
      l.englishName.toLowerCase().includes(query.toLowerCase()) ||
      l.code.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('common.chooseLanguage')}
      onClick={onClose}
      className="backdrop-enter fixed inset-0 z-50 bg-dark-surface/90 flex items-center justify-center p-gutter-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-sm bg-dark-card border border-dark-outline p-4 sm:p-gutter-lg flex flex-col gap-4 sm:gap-gutter-md"
      >
        <div className="flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-headline-md text-dark-on-card">
              {t('common.chooseLanguage')}
            </h2>
            <span className="font-mono text-mono-sm text-primary">
              {t('common.fixedTermsNote')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="w-10 h-10 shrink-0 rounded-full bg-dark-elevated border border-dark-outline text-dark-on-elevated flex items-center justify-center hover:border-primary transition-colors"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('common.searchLanguage')}
          aria-label={t('common.searchLanguage')}
          className="w-full min-h-11 px-4 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-base md:text-body-md focus:border-primary focus:outline-none"
        />

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm">
          {filtered.map((lang) => {
            const active = lang.code === currentCode;
            return (
              <button
                key={lang.code}
                type="button"
                dir={lang.dir}
                onClick={() => {
                  onSelect(lang.code);
                  onClose();
                }}
                className={`p-3 rounded-sm font-label text-label-md border transition-colors flex flex-col gap-0.5 ${
                  lang.dir === 'rtl' ? 'text-right' : 'text-left'
                } ${
                  active
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-dark-elevated text-dark-on-elevated border-dark-outline hover:border-primary'
                }`}
              >
                <span className="font-semibold">{lang.nativeName}</span>
                <span
                  className={`font-mono text-[10px] uppercase ${
                    active ? 'text-on-primary/80' : 'text-dark-muted'
                  }`}
                >
                  {lang.englishName} · {t('common.live')}
                </span>
              </button>
            );
          })}
        </div>

        <p className="font-label text-label-sm text-dark-muted border-t border-dark-outline pt-gutter-sm">
          {t('common.liveAllNote')}
        </p>
      </div>
    </div>
  );
}
