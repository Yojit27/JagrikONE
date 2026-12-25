import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

export const BANK_OTHER_VALUE = '__other__';

export const INDIAN_BANKS_AND_APPS: readonly string[] = [
  'State Bank of India (SBI)',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Punjab National Bank (PNB)',
  'Bank of Baroda',
  'Canara Bank',
  'Union Bank of India',
  'Bank of India',
  'Indian Bank',
  'IDFC FIRST Bank',
  'IndusInd Bank',
  'Yes Bank',
  'Federal Bank',
  'Google Pay',
  'PhonePe',
  'Paytm',
  'BHIM UPI',
  'Amazon Pay',
];

/**
 * Resolves the clean bank/payment app label, stripping accidental long digit strings
 * (account/card/OTP-like sequences) so sensitive numbers are never persisted.
 */
export function resolveAffectedBank(selection: string, customName: string): string | undefined {
  const raw = selection === BANK_OTHER_VALUE ? customName.trim() : selection.trim();
  if (!raw) return undefined;
  const sanitized = raw.replace(/\d{6,}/g, '').replace(/\s{2,}/g, ' ').trim();
  return sanitized || undefined;
}

interface BankSelectorFieldProps {
  idPrefix: string;
  selectedBank: string;
  customBank: string;
  onSelectBank: (value: string) => void;
  onCustomBankChange: (value: string) => void;
}

export function BankSelectorField({
  idPrefix,
  selectedBank,
  customBank,
  onSelectBank,
  onCustomBankChange,
}: BankSelectorFieldProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const isOther = selectedBank === BANK_OTHER_VALUE;
  const hasLongDigits = /\d{6,}/.test(customBank);

  const filteredBanks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INDIAN_BANKS_AND_APPS;
    return INDIAN_BANKS_AND_APPS.filter((name) => name.toLowerCase().includes(q));
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const tId = window.setTimeout(() => searchRef.current?.focus(), 30);
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(tId);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const displayValue = isOther
    ? t('bank.otherOption')
    : selectedBank || t('bank.placeholder');

  return (
    <div
      ref={wrapperRef}
      className="view-enter p-gutter-md rounded-sm bg-danger-surface/25 border border-danger/50 flex flex-col gap-2"
    >
      <label
        htmlFor={`${idPrefix}-bank-trigger`}
        className="font-label text-label-sm text-dark-on-surface flex items-center gap-1.5"
      >
        <span className="material-symbols-outlined text-label-md text-danger" aria-hidden="true">
          account_balance
        </span>
        <span>{t('bank.label')}</span>
      </label>

      <div className="relative">
        <button
          id={`${idPrefix}-bank-trigger`}
          type="button"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => {
            setOpen((v) => !v);
            setQuery('');
          }}
          className="w-full min-h-11 px-3 rounded-sm bg-dark-card border border-dark-outline text-left font-body text-body-md flex items-center justify-between gap-2 hover:border-primary focus:border-primary focus:outline-none transition-colors"
        >
          <span className={selectedBank ? 'text-dark-on-card truncate' : 'text-dark-muted truncate'}>
            {displayValue}
          </span>
          <span
            className="material-symbols-outlined text-title-md text-dark-muted shrink-0"
            aria-hidden="true"
          >
            {open ? 'expand_less' : 'expand_more'}
          </span>
        </button>

        {open && (
          <div className="modal-enter absolute left-0 right-0 top-12 z-40 rounded-sm bg-dark-card border border-dark-outline shadow-2xl overflow-hidden flex flex-col">
            <div className="p-2 border-b border-dark-outline bg-dark-surface flex items-center gap-2">
              <span
                className="material-symbols-outlined text-title-md text-dark-muted shrink-0"
                aria-hidden="true"
              >
                search
              </span>
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('bank.searchPlaceholder')}
                aria-label={t('bank.searchPlaceholder')}
                className="w-full bg-transparent text-dark-on-surface font-body text-sm focus:outline-none"
              />
            </div>

            <div role="listbox" className="max-h-56 overflow-y-auto divide-y divide-dark-outline/60">
              {filteredBanks.map((bank) => {
                const selected = selectedBank === bank;
                return (
                  <button
                    key={bank}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onSelectBank(bank);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2.5 text-left font-body text-sm flex items-center justify-between gap-2 transition-colors ${
                      selected
                        ? 'bg-primary text-on-primary font-semibold'
                        : 'text-dark-on-card hover:bg-dark-elevated'
                    }`}
                  >
                    <span className="truncate">{bank}</span>
                    {selected && (
                      <span className="material-symbols-outlined text-label-md shrink-0" aria-hidden="true">
                        check
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                role="option"
                aria-selected={isOther}
                onClick={() => {
                  onSelectBank(BANK_OTHER_VALUE);
                  setOpen(false);
                  setQuery('');
                }}
                className={`w-full px-3 py-2.5 text-left font-body text-sm flex items-center justify-between gap-2 transition-colors ${
                  isOther
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'text-primary hover:bg-dark-elevated'
                }`}
              >
                <span className="truncate">{t('bank.otherOption')}</span>
                <span className="material-symbols-outlined text-label-md shrink-0" aria-hidden="true">
                  edit
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {isOther && (
        <div className="flex flex-col gap-1">
          <input
            id={`${idPrefix}-bank-custom`}
            type="text"
            value={customBank}
            onChange={(e) => onCustomBankChange(e.target.value)}
            placeholder={t('bank.otherPlaceholder')}
            aria-label={t('bank.otherPlaceholder')}
            maxLength={80}
            className="min-h-10 px-3 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-body-md focus:border-primary focus:outline-none"
          />
          {hasLongDigits && (
            <span className="font-mono text-[10px] text-danger">
              {t('bank.digitWarning')}
            </span>
          )}
        </div>
      )}

      <p className="font-label text-[11px] text-dark-on-surface/85 flex items-start gap-1.5 leading-snug">
        <span
          className="material-symbols-outlined text-[15px] text-danger shrink-0 mt-0.5"
          aria-hidden="true"
        >
          shield
        </span>
        <span>{t('bank.safetyNote')}</span>
      </p>
    </div>
  );
}
