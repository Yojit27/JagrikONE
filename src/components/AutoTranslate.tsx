import React, { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  isAlreadyInTargetScript,
  readCachedTranslation,
  translateText,
} from '../services/translation';

interface AutoTranslateProps {
  text: string;
  className?: string;
  showToggle?: boolean;
  as?: 'span' | 'p';
}

/**
 * Displays dynamic/seeded/user-generated text in the active app language.
 * Free-Tier optimized:
 * - Never calls /api/translate for 'en' or text already in target script
 * - Reads localStorage cache (j1_tr_v1_*) synchronously first
 * - Shares a 150ms debounced batch queue (max 1 in-flight request)
 */
export function AutoTranslate({
  text,
  className = '',
  showToggle = false,
  as = 'span',
}: AutoTranslateProps) {
  const { lang, t } = useLanguage();
  const [translated, setTranslated] = useState<string | null>(() =>
    readCachedTranslation(text, lang)
  );
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setShowOriginal(false);

    if (!text || lang === 'en' || isAlreadyInTargetScript(text, lang)) {
      setTranslated(null);
      return;
    }

    const cached = readCachedTranslation(text, lang);
    if (cached) {
      setTranslated(cached !== text ? cached : null);
      return;
    }

    translateText(text, lang).then((res) => {
      if (!cancelled && res.translated) {
        setTranslated(res.text);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [text, lang]);

  const display = lang === 'en' || showOriginal || !translated ? text : translated;
  const Tag = as;

  if (!showToggle || !translated || lang === 'en') {
    return <Tag className={className}>{display}</Tag>;
  }

  return (
    <span className="inline-flex flex-wrap items-baseline gap-1.5">
      <Tag className={className}>{display}</Tag>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setShowOriginal((v) => !v);
        }}
        className="font-mono text-[10px] text-primary/80 hover:text-primary underline shrink-0"
      >
        {showOriginal ? t('tr.viewTranslated') : t('tr.viewOriginal')}
      </button>
    </span>
  );
}
