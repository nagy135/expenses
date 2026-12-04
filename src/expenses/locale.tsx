import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import { dayLabel, formatMoney, monthLabel, uncategorizedName } from './model'
import { counted, isLanguage, languages, languagePreference, translate } from './translations'
import type { Language, MessageKey } from './translations'

function makeLocale(language: Language, setLanguage: (language: Language) => void) {
  const locale = languages[language].locale
  const t = (key: MessageKey, values?: Record<string, string>) => translate(language, key, values)
  return {
    language, setLanguage, t,
    month: (value: string) => monthLabel(value, locale),
    day: (value: string) => dayLabel(value, locale),
    money: (cents: number, currency: string) => formatMoney(cents, currency, locale),
    amount: (cents?: number | null) => cents == null ? '' : new Intl.NumberFormat(locale, {
      useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(cents / 100),
    count: (kind: Parameters<typeof counted>[1], value: number) => counted(language, kind, value),
    category: (name: string) => name === uncategorizedName ? t('uncategorized') : name,
  }
}

const LocaleContext = createContext<ReturnType<typeof makeLocale> | null>(null)

function writeCookie(language: Language) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${languagePreference}=${language}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
}

export function LocaleProvider({ initialLanguage, children }: { initialLanguage: Language; children: ReactNode }) {
  const [language, setState] = useState(initialLanguage)

  useEffect(() => {
    try {
      const stored = localStorage.getItem(languagePreference)
      if (isLanguage(stored)) {
        setState(stored)
        writeCookie(stored)
      }
    } catch {
      // The cookie still preserves the preference if browser storage is disabled.
    }

    function sync(event: StorageEvent) {
      if (event.key === languagePreference && isLanguage(event.newValue)) {
        setState(event.newValue)
        writeCookie(event.newValue)
      }
    }

    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function select(next: Language) {
    setState(next)
    writeCookie(next)
    try {
      localStorage.setItem(languagePreference, next)
    } catch {
      // The cookie still preserves the preference if browser storage is disabled.
    }
  }

  return <LocaleContext.Provider value={makeLocale(language, select)}>{children}</LocaleContext.Provider>
}

export function useLocale() {
  const locale = useContext(LocaleContext)
  if (!locale) throw new Error('The language provider is missing.')
  return locale
}

export function LanguageSelector({ className }: { className?: string }) {
  const { language, setLanguage, t } = useLocale()
  return (
    <select className={'language-selector' + (className ? ' ' + className : '')}
      aria-label={t('language')} value={language} onChange={(event) => {
        if (isLanguage(event.target.value)) setLanguage(event.target.value)
      }}>
      {Object.entries(languages).map(([code, { name }]) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select>
  )
}
