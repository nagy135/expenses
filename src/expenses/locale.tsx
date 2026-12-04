import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

import languagesIcon from './languages.svg?url'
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

const menuOrder = ['sk', 'en', 'de'] as const

export function LanguageSelector({ className }: { className?: string }) {
  const { language, setLanguage, t } = useLocale()
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const firstFocus = useRef<Language>(language)

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLButtonElement>(`[data-language="${firstFocus.current}"]`)?.focus()

    function handleOutside(event: PointerEvent) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false)
    }

    document.addEventListener('pointerdown', handleOutside)
    return () => document.removeEventListener('pointerdown', handleOutside)
  }, [open])

  function show(focus: Language) {
    firstFocus.current = focus
    setOpen(true)
  }

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        show(event.key === 'ArrowDown' ? 'sk' : 'de')
      }
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

    const options = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    const current = options.findIndex((option) => option === document.activeElement)
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? options.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
    event.preventDefault()
    options[next]?.focus()
  }

  return (
    <div ref={wrapper} className={'language-selector' + (className ? ' ' + className : '')}
      onKeyDown={onKeyDown} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}>
      <button ref={trigger} className="language-trigger" type="button" aria-label={t('language')}
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => open ? close() : show(language)}>
        <span className="language-icon" aria-hidden="true" style={{ maskImage: `url("${languagesIcon}")` }} />
      </button>
      {open && (
        <div ref={menu} className="language-menu" id={menuId} role="menu" aria-label={t('language')}>
          {menuOrder.map((code) => (
            <button type="button" key={code} role="menuitemradio" aria-checked={code === language}
              aria-label={languages[code].name} lang={code} data-language={code} tabIndex={-1}
              onClick={() => { setLanguage(code); close() }}>{code.toUpperCase()}</button>
          ))}
        </div>
      )}
    </div>
  )
}
