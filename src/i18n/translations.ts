import { en, type TranslationKey, type TranslationSchema } from './locales/en';
import { hi } from './locales/hi';
import { bn } from './locales/bn';
import { mr } from './locales/mr';
import { te } from './locales/te';
import { ta } from './locales/ta';
import { gu } from './locales/gu';
import { kn } from './locales/kn';
import { ml } from './locales/ml';
import { pa } from './locales/pa';
import { or } from './locales/or';
import { ur } from './locales/ur';

export type LanguageCode =
  | 'en'
  | 'hi'
  | 'bn'
  | 'mr'
  | 'te'
  | 'ta'
  | 'gu'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'or'
  | 'ur';

export interface LanguageMeta {
  code: LanguageCode;
  shortLabel: string;
  nativeName: string;
  englishName: string;
  dir: 'ltr' | 'rtl';
}

export const LANGUAGE_LIST: LanguageMeta[] = [
  { code: 'en', shortLabel: 'EN', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  { code: 'hi', shortLabel: 'HI', nativeName: 'हिंदी', englishName: 'Hindi', dir: 'ltr' },
  { code: 'bn', shortLabel: 'BN', nativeName: 'বাংলা', englishName: 'Bengali', dir: 'ltr' },
  { code: 'mr', shortLabel: 'MR', nativeName: 'मराठी', englishName: 'Marathi', dir: 'ltr' },
  { code: 'te', shortLabel: 'TE', nativeName: 'తెలుగు', englishName: 'Telugu', dir: 'ltr' },
  { code: 'ta', shortLabel: 'TA', nativeName: 'தமிழ்', englishName: 'Tamil', dir: 'ltr' },
  { code: 'gu', shortLabel: 'GU', nativeName: 'ગુજરાતી', englishName: 'Gujarati', dir: 'ltr' },
  { code: 'kn', shortLabel: 'KN', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', dir: 'ltr' },
  { code: 'ml', shortLabel: 'ML', nativeName: 'മലയാളം', englishName: 'Malayalam', dir: 'ltr' },
  { code: 'pa', shortLabel: 'PA', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', dir: 'ltr' },
  { code: 'or', shortLabel: 'OR', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', dir: 'ltr' },
  { code: 'ur', shortLabel: 'UR', nativeName: 'اردو', englishName: 'Urdu', dir: 'rtl' },
];

export const LOCALES: Record<LanguageCode, TranslationSchema> = {
  en,
  hi,
  bn,
  mr,
  te,
  ta,
  gu,
  kn,
  ml,
  pa,
  or,
  ur,
};

export function getLanguageDir(code?: string): 'ltr' | 'rtl' {
  const c = (code || 'en').toLowerCase().slice(0, 2);
  return c === 'ur' ? 'rtl' : 'ltr';
}

export function translateKey(code: string | undefined, key: TranslationKey): string {
  const c = ((code || 'en').toLowerCase().slice(0, 2) as LanguageCode) || 'en';
  const dict = LOCALES[c] ?? en;
  return dict[key] ?? en[key];
}

export type { TranslationKey, TranslationSchema };
