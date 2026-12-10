import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './en'
import { zh } from './zh'

export type Locale = 'zh' | 'en'

export const LOCALES: ReadonlyArray<Locale> = ['zh', 'en']
export const DEFAULT_LOCALE: Locale = 'zh'
const STORAGE_KEY = 'three-gods:locale'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof zh }
    strictKeyChecks: true
  }
}

function detectLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (saved === 'zh' || saved === 'en') {
    return saved
  }
  return navigator.language.toLowerCase().startsWith('en') ? 'en' : DEFAULT_LOCALE
}

export function changeLocale(locale: Locale): void {
  localStorage.setItem(STORAGE_KEY, locale)
  void i18n.changeLanguage(locale)
}

export function currentLocale(): Locale {
  return i18n.language === 'en' ? 'en' : 'zh'
}

void i18n.use(initReactI18next).init({
  resources: { zh: { translation: zh }, en: { translation: en } },
  lng: detectLocale(),
  fallbackLng: DEFAULT_LOCALE,
  interpolation: { escapeValue: false },
  returnEmptyString: false,
})

export default i18n
