import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getLanguageDir,
  LANGUAGE_LIST,
  translateKey,
  type LanguageCode,
  type TranslationKey,
} from './translations';

const LANG_STORAGE_KEY = 'jagrikone_lang';

interface LanguageContextValue {
  lang: LanguageCode;
  dir: 'ltr' | 'rtl';
  setLang: (code: string) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  dir: 'ltr',
  setLang: () => {},
  t: (key) => translateKey('en', key),
});

function normalizeLang(code?: string | null): LanguageCode {
  const c = (code || 'en').toLowerCase().slice(0, 2) as LanguageCode;
  return LANGUAGE_LIST.some((l) => l.code === c) ? c : 'en';
}

export function LanguageProvider({
  children,
  initialCode,
}: {
  children: React.ReactNode;
  initialCode?: string;
}) {
  const [lang, setLangState] = useState<LanguageCode>(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved) return normalizeLang(saved);
    } catch {
      // ignore storage failure
    }
    return normalizeLang(initialCode);
  });

  const dir = getLanguageDir(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang, dir]);

  const setLang = useCallback((code: string) => {
    setLangState(normalizeLang(code));
  }, []);

  const t = useCallback((key: TranslationKey) => translateKey(lang, key), [lang]);

  return (
    <LanguageContext.Provider value={{ lang, dir, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
